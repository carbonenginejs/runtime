import { meta } from "#schema";

// CarbonEngineJS original (no Carbon counterpart).

/** One retained music clip whose disposable Web Audio source may be resumed. */
export class CjsMusicEngineScheduledClip
{
    /** Fetches the clip's decoded buffer, given at construction. */
    _acquireBuffer = null;

    /** The clip's decoded AudioBuffer, or null until acquired. */
    _buffer = null;

    /** The AudioContext the clip plays in. */
    _context = null;

    /** The node the clip's source connects to. */
    _destination = null;

    /** Answers whether the clip's segment is still playing, given at construction. */
    _isLive = null;

    /** Answers the authored stop time, given at construction. */
    _getStopAt = null;

    /** Where in the buffer the clip starts, in seconds. */
    _offsetSeconds = 0;

    /** The context time the clip was paused at, or null while playing. */
    _pausedAt = null;

    /** The time left before the clip's start when it was paused. */
    _pausedDelay = 0;

    /** The clip's remaining length when it was paused. */
    _pausedDuration = 0;

    /** The context time a pause is scheduled for, or null. */
    _scheduledPauseAt = null;

    /** Schedules the clip's ducking activity, given at construction. */
    _scheduleDuck = null;

    /**
     * Retains one already-windowed clip and begins asynchronous realization.
     *
     * @param {object} options Clip inputs.
     * @param {BaseAudioContext} options.context Audio context the clip plays in.
     * @param {string|number} options.sourceId Media id of the clip.
     * @param {number} options.startCtx Context time the clip starts.
     * @param {number} options.endCtx Context time the clip ends.
     * @param {number} options.offsetSeconds Offset into the buffer at `startCtx`, in seconds.
     * @param {AudioNode} options.destination Node the clip's source connects to.
     * @param {function(): (AudioBuffer|Promise<AudioBuffer>)} options.acquireBuffer Returns the decoded buffer, or a promise of it.
     * @param {boolean} options.isPrepared True when `acquireBuffer` returns the buffer itself rather than a promise.
     * @param {function(): boolean} options.isLive Returns whether the clip's segment is still playing.
     * @param {function(): (number|null)} options.getStopAt Returns the authored stop time, or null.
     * @param {function(number, number): (object|null)} options.scheduleDuck Schedules ducking for a start and end time and returns its activity.
     */
    constructor({
        context,
        sourceId,
        startCtx,
        endCtx,
        offsetSeconds,
        destination,
        acquireBuffer,
        isPrepared,
        isLive,
        getStopAt,
        scheduleDuck,
    })
    {
        this._context = context;
        this._destination = destination;
        this._acquireBuffer = acquireBuffer;
        this._isLive = isLive;
        this._getStopAt = getStopAt;
        this._scheduleDuck = scheduleDuck;
        this._offsetSeconds = offsetSeconds;
        this.sourceId = sourceId;
        this.source = null;
        this.startCtx = startCtx;
        this.endCtx = endCtx;
        this.cancelled = false;
        this.failed = false;
        this.missed = false;
        this.ended = false;
        this.duckActivity = null;
        this._BeginLoad(isPrepared);
    }

    /**
     * Acquires the clip buffer and realizes it when playback is active.
     *
     * A throw or rejection from the acquisition marks the clip cancelled and
     * failed.
     *
     * @param {boolean} isPrepared True to accept the acquired value at once instead of awaiting it.
     */
    _BeginLoad(isPrepared)
    {
        let acquired;

        try
        {
            acquired = this._acquireBuffer();
        }
        catch
        {
            this.cancelled = true;
            this.failed = true;
            return;
        }
        if (isPrepared)
        {
            this._AcceptBuffer(acquired);
            return;
        }
        Promise.resolve(acquired).then(buffer =>
            this._AcceptBuffer(buffer)).catch(() =>
        {
            this.cancelled = true;
            this.failed = true;
        });
    }

    /**
     * Retains an acquired buffer or marks the clip as failed.
     *
     * The clip is realized at once unless it is paused.
     *
     * @param {AudioBuffer|null|undefined} buffer Decoded buffer; a falsy value marks the clip cancelled and failed.
     */
    _AcceptBuffer(buffer)
    {
        if (!buffer)
        {
            this.cancelled = true;
            this.failed = true;
            return;
        }
        this._buffer = buffer;
        if (this._pausedAt === null)
        {
            this._Realize();
        }
    }

    /**
     * Creates the Web Audio source for the clip's remaining schedule.
     *
     * Does nothing without a buffer, once cancelled, ended or paused, or when
     * the segment is no longer live. A late start skips into the buffer; a
     * pause already due retains the clip instead, and a stop already due or
     * an empty remaining window cancels it. The source stops at the earlier
     * of the authored stop and any scheduled pause.
     */
    _Realize()
    {
        if (!this._buffer || this.cancelled || this.ended
            || this._pausedAt !== null || !this._isLive())
        {
            return;
        }
        let when = this.startCtx;
        let offset = this._offsetSeconds;
        const now = this._context.currentTime;
        const stopAt = this._getStopAt();
        const carrierStopAt = [ stopAt, this._scheduledPauseAt ]
            .filter(value => value !== null)
            .reduce((minimum, value) => Math.min(minimum, value), Infinity);

        if (this._scheduledPauseAt !== null
            && this._scheduledPauseAt <= now)
        {
            this._RetainAt(this._scheduledPauseAt);
            return;
        }

        if (stopAt !== null && stopAt <= now)
        {
            this.cancelled = true;
            return;
        }

        if (when < now)
        {
            offset += now - when;
            when = now;
        }
        const duration = this.endCtx - when;

        if (!(duration > 0))
        {
            this.cancelled = true;
            this.missed = true;
            return;
        }
        const source = this._context.createBufferSource();

        source.buffer = this._buffer;
        source.connect(this._destination);
        source.onended = () =>
        {
            const endedAt = Number(this._context.currentTime)
                || this.endCtx;
            const authoredStopAt = this._getStopAt();

            if (this._scheduledPauseAt !== null
                && this._scheduledPauseAt < this.endCtx
                && (authoredStopAt === null
                    || this._scheduledPauseAt < authoredStopAt)
                && endedAt >= this._scheduledPauseAt)
            {
                source.onended = null;
                this._RetainAt(this._scheduledPauseAt);
                return;
            }

            this._SettleDuck(endedAt);
            this.ended = true;
            source.onended = null;
            source.disconnect();
        };
        try
        {
            source.start(when, Math.max(0, offset), duration);
        }
        catch
        {
            source.onended = null;
            source.disconnect();
            this.cancelled = true;
            this.failed = true;
            return;
        }
        this.source = source;
        this.startCtx = when;
        this.endCtx = when + duration;
        this._offsetSeconds = offset;
        this.duckActivity = this._scheduleDuck(
            this.startCtx,
            this.endCtx,
        );
        if (Number.isFinite(carrierStopAt))
        {
            source.stop(carrierStopAt);
        }
    }

    /**
     * Arms an audio-clock stop without freezing the logical clip early.
     *
     * Does nothing for a clip that is finished, paused, or ends by `pauseAt`.
     *
     * @param {number} pauseAt Context time of the pause boundary.
     */
    SchedulePauseAt(pauseAt)
    {
        if (this.cancelled || this.failed || this.missed || this.ended
            || this._pausedAt !== null || this.endCtx <= pauseAt)
        {
            return;
        }
        this._scheduledPauseAt = pauseAt;
        if (this.source)
        {
            const stopAt = this._getStopAt();

            try
            {
                this.source.stop(stopAt === null
                    ? pauseAt
                    : Math.min(stopAt, pauseAt));
            }
            catch
            {
                // already stopped
            }
        }
    }

    /**
     * Replaces a scheduled pause stop with the clip's authored end.
     *
     * Does nothing when no pause is armed or the clip is already paused.
     */
    CancelScheduledPause()
    {
        if (this._scheduledPauseAt === null || this._pausedAt !== null)
        {
            return;
        }
        this._scheduledPauseAt = null;
        if (this.source)
        {
            const stopAt = this._getStopAt();

            try
            {
                this.source.stop(stopAt ?? this.endCtx);
            }
            catch
            {
                // already stopped
            }
        }
    }

    /**
     * Schedules an authored clip end without moving an armed Pause stop.
     *
     * @param {number} stopAt Context time the clip stops; an earlier armed pause still wins.
     */
    ScheduleStopAt(stopAt)
    {
        if (!this.source) return;
        const carrierStopAt = this._scheduledPauseAt === null
            ? stopAt
            : Math.min(stopAt, this._scheduledPauseAt);

        try
        {
            this.source.stop(carrierStopAt);
        }
        catch
        {
            // already stopped
        }
    }

    /**
     * Retains the clip's playback position at an authored pause boundary.
     *
     * A clip whose effective end is at or before `pauseAt` ends instead.
     * Otherwise the remaining delay, offset and duration are kept, the source
     * is stopped and dropped, and ducking is settled.
     *
     * @param {number} pauseAt Context time of the pause boundary.
     */
    _RetainAt(pauseAt)
    {
        if (this._pausedAt !== null || this.cancelled || this.ended)
        {
            return;
        }
        const stopAt = this._getStopAt();
        const effectiveEnd = stopAt === null
            ? this.endCtx
            : Math.min(this.endCtx, stopAt);

        if (effectiveEnd <= pauseAt)
        {
            if (this.source)
            {
                this.source.onended = null;
                this.source.disconnect();
                this.source = null;
            }
            if (this.duckActivity !== null) this.duckActivity.End(effectiveEnd);
            this.duckActivity = null;
            this.ended = true;
            return;
        }
        this._pausedAt = pauseAt;
        this._pausedDelay = Math.max(0, this.startCtx - pauseAt);
        const elapsed = Math.max(0, pauseAt - this.startCtx);

        this._offsetSeconds += elapsed;
        this._pausedDuration = effectiveEnd
            - Math.max(this.startCtx, pauseAt);
        if (this.source)
        {
            const source = this.source;

            source.onended = null;
            try
            {
                source.stop(pauseAt);
            }
            catch
            {
                // already stopped
            }
            source.disconnect();
            this.source = null;
        }
        this._SettleDuck(pauseAt);
    }

    /**
     * Ends the clip's ducking at one time, or cancels it when the clip had not started by then.
     *
     * @param {number} at Context time.
     */
    _SettleDuck(at)
    {
        if (this.duckActivity === null) return;
        if (at <= this.startCtx) this.duckActivity.Cancel(at);
        else this.duckActivity.End(at);
        this.duckActivity = null;
    }

    /**
     * Stops the carrier at a musical boundary and retains its logical window.
     *
     * @param {number} pauseAt Context time of the pause boundary.
     */
    PauseAt(pauseAt)
    {
        if (this.cancelled || this.failed || this.missed || this.ended
            || this._pausedAt !== null)
        {
            return;
        }
        this._RetainAt(pauseAt);
    }

    /**
     * Recreates the carrier at its retained offset on a shifted timeline.
     *
     * @param {number} resumeAt Context time playback resumes; the retained delay and duration are laid out from it.
     */
    ResumeAt(resumeAt)
    {
        if (this._pausedAt === null || this.cancelled || this.ended)
        {
            return;
        }
        this.startCtx = resumeAt + this._pausedDelay;
        this.endCtx = this.startCtx + this._pausedDuration;
        this._pausedAt = null;
        this._scheduledPauseAt = null;
        this._Realize();
    }

    /**
     * Stops and disconnects this clip permanently.
     *
     * Marks the clip cancelled, settles its ducking now and disconnects its
     * source.
     */
    Dispose()
    {
        this.cancelled = true;
        const now = this._context.currentTime;

        this._SettleDuck(now);
        if (this.source)
        {
            this.source.onended = null;
            this.source.disconnect();
            this.source = null;
        }
    }
}

meta.define("CjsMusicEngineScheduledClip")(CjsMusicEngineScheduledClip);
