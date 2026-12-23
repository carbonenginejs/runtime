import { meta } from "#schema";

// CarbonEngineJS original (no Carbon counterpart).
import { CjsAudioParamSchedule } from "./CjsAudioParamSchedule.js";
import { CjsMusicEngineScheduledClip } from "./CjsMusicEngineScheduledClip.js";
import { CjsMusicEngineFade, LINEAR_FADE_CURVE } from "./CjsMusicEngineFade.js";

/**
 * Owns the Web Audio sources, fade state, and route nodes for one scheduled
 * music segment.
 */
export class CjsMusicEngineScheduledSegment
{
    /** The AudioContext the segment plays in. */
    _context = null;

    /**
     * Initializes one scheduled segment around its connected gain lane.
     *
     * @param {object} options Segment inputs.
     * @param {BaseAudioContext} options.context Audio context the segment plays in.
     * @param {GainNode} options.gain Segment gain node the clips feed by default.
     * @param {string|number} options.segmentId Music segment id.
     * @param {number} options.scheduleId Serial number of this scheduling.
     * @param {number|null} options.targetId The target the segment plays for.
     * @param {number} options.startCtx Context time the segment starts.
     * @param {number} options.endCtx Context time the segment ends.
     * @param {object|null} options.timeline Musical timeline, with `startCtx` (context time of segment position 0) and `meter`.
     */
    constructor({
        context,
        gain,
        segmentId,
        scheduleId,
        targetId,
        startCtx,
        endCtx,
        timeline,
    })
    {
        this._context = context;
        this.sources = [];
        this.routeGains = new Map();
        this.subTracks = new Map();
        this.segmentId = segmentId;
        this.scheduleId = scheduleId;
        this.targetId = targetId;
        this.gain = gain;
        this.startCtx = startCtx;
        this.endCtx = endCtx;
        this.audibleEndCtx = endCtx;
        this.timeline = timeline;
        this.envelopes = [];
        this.fading = false;
        this.fadeEndCtx = null;
        this.disposed = false;
    }

    /**
     * Retains and asynchronously realizes one already-windowed clip.
     *
     * The clip's end is its start plus the audible window left after the
     * offset; the segment's audible end grows to cover it.
     *
     * @param {object} options Clip inputs.
     * @param {string|number} options.sourceId Media id of the clip.
     * @param {number} options.startCtx Context time the clip starts.
     * @param {number} options.offsetMs Offset into the media at the start, in milliseconds.
     * @param {number} options.initialOffsetMs Authored offset the audible window is measured from, in milliseconds.
     * @param {number} options.audibleStartMs Start of the audible window, in milliseconds.
     * @param {number} options.audibleEndMs End of the audible window, in milliseconds.
     * @param {boolean} options.isPrepared True when the acquired buffer is ready rather than a promise.
     * @param {function(): (AudioNode|null)} options.resolveDestination Returns the clip's destination, or null for the segment gain.
     * @param {function(): {prepared: *, isLive: function(): boolean}} options.acquireBuffer Returns the buffer or its promise, and the liveness check.
     * @param {Function} options.scheduleDuck Schedules ducking for the clip's start and end time.
     * @returns {CjsMusicEngineScheduledClip} The retained clip.
     */
    ScheduleClip({
        sourceId,
        startCtx,
        offsetMs,
        initialOffsetMs,
        audibleStartMs,
        audibleEndMs,
        isPrepared,
        resolveDestination,
        acquireBuffer,
        scheduleDuck,
    })
    {
        const endCtx = startCtx
            + (audibleEndMs - audibleStartMs
                - (offsetMs - initialOffsetMs)) / 1000;
        // Route resolution deliberately follows insertion: callers may inspect
        // the retained failed scheduling attempt when a dependency throws.
        const destination = resolveDestination() ?? this.gain;
        const { prepared, isLive } = acquireBuffer();
        const entry = new CjsMusicEngineScheduledClip({
            context: this._context,
            sourceId,
            startCtx,
            endCtx,
            offsetSeconds: Math.max(0, offsetMs) / 1000,
            destination,
            acquireBuffer: () => prepared,
            isPrepared,
            isLive,
            getStopAt: () => this.fading ? this.fadeEndCtx : null,
            scheduleDuck,
        });

        this.sources.push(entry);
        this.audibleEndCtx = Math.max(this.audibleEndCtx, endCtx);
        return entry;
    }

    /**
     * Arms audio-clock stops for a future authored pause boundary.
     *
     * @param {number} pauseAt Context time of the pause boundary.
     */
    SchedulePauseAt(pauseAt)
    {
        for (const entry of this.sources)
        {
            entry.SchedulePauseAt(pauseAt);
        }
    }

    /**
     * Cancels a future freeze when Resume arrives during the Pause fade.
     *
     * Cancels the armed pause on every clip.
     */
    CancelScheduledPause()
    {
        for (const entry of this.sources)
        {
            entry.CancelScheduledPause();
        }
    }

    /**
     * Freezes every clip at one authored musical boundary.
     *
     * Envelopes still running at `pauseAt` hold their value there and keep
     * their remaining delay, duration and progress for ResumeAt.
     *
     * @param {number} pauseAt Context time of the pause boundary.
     */
    PauseAt(pauseAt)
    {
        for (const envelope of this.envelopes)
        {
            const end = envelope.start + envelope.duration;

            if (envelope.duration <= 0 || end <= pauseAt)
            {
                continue;
            }
            const ratio = pauseAt <= envelope.start
                ? 0
                : Math.min(1, (pauseAt - envelope.start) / envelope.duration);
            const progress = envelope.progress
                + (1 - envelope.progress) * ratio;
            const value = envelope.from + (envelope.to - envelope.from)
                * CjsMusicEngineFade.fadeCurveValue(envelope.curve, progress);

            CjsAudioParamSchedule.holdAudioParam(envelope.param, pauseAt, value);
            envelope.paused = {
                delay: Math.max(0, envelope.start - pauseAt),
                duration: end - Math.max(pauseAt, envelope.start),
                progress,
            };
        }
        for (const entry of this.sources)
        {
            entry.PauseAt(pauseAt);
        }
    }

    /**
     * Shifts this segment and resumes each retained clip together.
     *
     * The segment times, timeline and fade end move by `resumeAt - pauseAt`;
     * paused envelopes are rescheduled from where they stopped.
     *
     * @param {number} resumeAt Context time playback resumes.
     * @param {number} pauseAt Context time playback paused.
     */
    ResumeAt(resumeAt, pauseAt)
    {
        const delta = resumeAt - pauseAt;

        this.startCtx += delta;
        this.endCtx += delta;
        this.audibleEndCtx += delta;
        if (this.timeline)
        {
            this.timeline.startCtx += delta;
        }
        if (this.fadeEndCtx !== null)
        {
            this.fadeEndCtx += delta;
        }
        for (const envelope of this.envelopes)
        {
            if (!envelope.paused) continue;
            envelope.start = resumeAt + envelope.paused.delay;
            envelope.duration = envelope.paused.duration;
            envelope.progress = envelope.paused.progress;
            envelope.paused = null;
            CjsMusicEngineFade.scheduleFade(
                envelope.param,
                envelope.from,
                envelope.to,
                envelope.start,
                envelope.duration,
                envelope.curve,
                envelope.progress,
            );
        }
        for (const entry of this.sources)
        {
            entry.ResumeAt(resumeAt);
        }
    }

    /**
     * Returns each gain parameter participating in synchronized fades.
     *
     * @returns {Array<AudioParam>} The segment gain, then each route's transition gain.
     */
    GetGainParams()
    {
        const params = [ this.gain.gain ];

        for (const route of this.routeGains.values())
        {
            if (route.transitionGain !== null) params.push(route.transitionGain.gain);
        }
        return params;
    }

    /**
     * Retains and schedules one musical gain envelope.
     *
     * Every fade gain is set silent, then ramps from 0 to 1.
     *
     * @param {object} options Fade inputs.
     * @param {number} options.when Context time the fade starts.
     * @param {number} options.duration Fade length in seconds.
     * @param {number} options.curve Wwise interpolation id.
     * @param {number} [options.progress=0] Normalized point of the fade already passed.
     */
    FadeIn({ when, duration, curve, progress = 0 })
    {
        for (const param of this.GetGainParams())
        {
            // Silent until the fade starts.
            param.value = 0;
            this._ScheduleEnvelope({
                param,
                from: 0,
                to: 1,
                start: when,
                duration,
                curve,
                progress,
            });
        }
    }

    /**
     * Records and schedules one authored music automation envelope.
     *
     * @param {object} options Envelope inputs.
     * @param {AudioParam} options.param Parameter to automate.
     * @param {number} options.from Value at the start of the whole envelope.
     * @param {number} options.to Value at the end.
     * @param {number} options.start Context time the envelope starts.
     * @param {number} options.duration Envelope length in seconds.
     * @param {number} options.curve Wwise interpolation id.
     * @param {number} [options.progress=0] Normalized point of the envelope already passed.
     */
    _ScheduleEnvelope({
        param,
        from,
        to,
        start,
        duration,
        curve,
        progress = 0,
    })
    {
        this.envelopes.push({
            param,
            from,
            to,
            start,
            duration,
            curve,
            progress,
            paused: null,
        });
        CjsMusicEngineFade.scheduleFade(
            param,
            from,
            to,
            start,
            duration,
            curve,
            progress,
        );
    }

    /**
     * Fades this segment and stops loaded or future sources.
     *
     * A second fade does nothing unless `override` is set, and an override
     * can only end sooner. Realized clips stop at the fade end; unrealized
     * clips are cancelled when the fade has already ended.
     *
     * @param {object} options Fade inputs.
     * @param {number} options.when Context time the fade starts.
     * @param {number} options.duration Fade length in seconds.
     * @param {number|null} [options.startValue=null] Non-null for an authored fade, which starts from 1 with `fadeCurve` and `progress`; otherwise a linear fade.
     * @param {number} [options.fadeCurve=LINEAR_FADE_CURVE] Wwise interpolation id of an authored fade.
     * @param {number} [options.progress=0] Normalized point of an authored fade already passed.
     * @param {boolean} [options.override=false] Replace a fade already running.
     */
    FadeOut({
        when,
        duration,
        startValue = null,
        fadeCurve = LINEAR_FADE_CURVE,
        progress = 0,
        override = false,
    })
    {
        // Authored fades are first-wins. Explicit browser transport may only
        // shorten one, never extend its already scheduled audible lifetime.
        if (this.fading && !override) return;
        if (override && this.fadeEndCtx !== null)
        {
            duration = Math.max(
                0,
                Math.min(when + duration, this.fadeEndCtx) - when,
            );
        }
        // A fade that starts now replaces the one still playing.
        if (when <= this._context.currentTime)
        {
            for (const param of this.GetGainParams())
            {
                CjsAudioParamSchedule.holdAudioParam(param, when);
            }
        }
        this.fading = true;
        this.fadeEndCtx = when + duration;
        if (duration > 0)
        {
            for (const param of this.GetGainParams())
            {
                const authored = startValue !== null;

                this._ScheduleEnvelope({
                    param,
                    // A later fade-out starts once any fade-in has arrived.
                    from: authored || when > this._context.currentTime ? 1 : param.value,
                    to: 0,
                    start: when,
                    duration,
                    curve: authored ? fadeCurve : LINEAR_FADE_CURVE,
                    progress: authored ? progress : 0,
                });
            }
        }
        for (const entry of this.sources)
        {
            if (entry.source)
            {
                const stopAt = when + duration;

                if (entry.duckActivity !== null)
                {
                    if (stopAt <= entry.startCtx)
                    {
                        entry.duckActivity.Cancel(stopAt);
                        entry.duckActivity = null;
                    }
                    else
                    {
                        entry.duckActivity.End(stopAt);
                    }
                }
                entry.ScheduleStopAt(stopAt);
            }
            else if (when + duration <= this._context.currentTime)
            {
                entry.cancelled = true;
            }
        }
    }

    /**
     * Cancels and disconnects every Web Audio node owned by this segment.
     *
     * Disposes every clip, disconnects the route nodes and the segment gain,
     * and does nothing on later calls.
     */
    Dispose()
    {
        if (this.disposed) return;
        this.disposed = true;
        for (const entry of this.sources)
        {
            entry.Dispose();
        }
        for (const route of this.routeGains.values())
        {
            if (route.lowPassFilter !== null) route.lowPassFilter.disconnect();
            if (route.highPassFilter !== null) route.highPassFilter.disconnect();
            route.gain.disconnect();
            if (route.transitionGain !== null) route.transitionGain.disconnect();
            for (const node of route.busEffectNodes ?? [])
            {
                node.disconnect();
            }
        }
        this.routeGains.clear();
        this.gain.disconnect();
    }
}

meta.define("CjsMusicEngineScheduledSegment")(CjsMusicEngineScheduledSegment);
