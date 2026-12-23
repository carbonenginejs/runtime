import { meta } from "#schema";

import { throwIfAborted } from "#utils/errors";

// CarbonEngineJS original (no Carbon counterpart). Internal lease owner for
// one deduplicated CjsAudMan media or whole-bank acquisition.

/** Owns one shared acquisition, its caller leases, and orphan cancellation. */
export class CjsAudManSharedAcquisition
{
    /** The AbortController whose signal the shared acquisition runs under. */
    _controller = new AbortController();

    /** Removes this acquisition from its owner's cache, given at construction. */
    _evict = null;

    /** The callers still waiting on the acquisition. */
    _leases = 0;

    /** Whether the acquisition is still running. */
    _pending = true;

    /** The acquisition's result, shared by every caller. */
    _promise = null;

    /**
     * Starts one acquisition and installs its retention/eviction policy.
     *
     * The acquisition is evicted when it fails, or when it succeeds and
     * `retain` returns false.
     *
     * @param {object} options Acquisition inputs.
     * @param {function(AbortSignal): *} options.start Starts the work under the shared signal and returns its result or a promise of it; a throw becomes a rejection.
     * @param {function(): void} options.evict Removes this acquisition from its owner's cache.
     * @param {function(): boolean} options.retain Returns whether a successful result stays cached.
     */
    constructor({ start, evict, retain })
    {
        this._evict = evict;
        let operation;

        try
        {
            operation = start(this._controller.signal);
        }
        catch (error)
        {
            operation = Promise.reject(error);
        }

        this._promise = Promise.resolve(operation)
            .then(value =>
            {
                if (!retain())
                {
                    this.Evict();
                }
                return value;
            })
            .catch(error =>
            {
                this.Evict();
                throw error;
            })
            .finally(() =>
            {
                this._pending = false;
            });
    }

    /**
     * Returns one independently abortable lease over the shared result.
     *
     * Throws at once when the caller's or the shared signal is already
     * aborted. Settling the lease releases it; the last release while the
     * work is pending evicts and aborts the shared work.
     *
     * @param {AbortSignal|null|undefined} signal Caller's abort signal.
     * @returns {Promise<*>} The shared result, or a rejection when either signal aborts first or the work fails.
     */
    Subscribe(signal)
    {
        throwIfAborted(signal, "Audio media load aborted");
        throwIfAborted(this._controller.signal, "Audio media load aborted");
        this._leases++;

        return new Promise((resolve, reject) =>
        {
            let settled = false;
            const sharedSignal = this._controller.signal;
            const finish = (callback, value) =>
            {
                if (settled)
                {
                    return;
                }
                settled = true;
                if (signal) signal.removeEventListener("abort", onCallerAbort);
                sharedSignal.removeEventListener("abort", onSharedAbort);
                this._Release(value);
                callback(value);
            };
            const onCallerAbort = () =>
                finish(reject, AbortReason(signal));
            const onSharedAbort = () =>
                finish(reject, AbortReason(sharedSignal));

            if (signal)
            {
                signal.addEventListener("abort", onCallerAbort, { once: true });
            }
            sharedSignal.addEventListener(
                "abort",
                onSharedAbort,
                { once: true },
            );
            if (signal && signal.aborted)
            {
                onCallerAbort();
                return;
            }
            if (sharedSignal.aborted)
            {
                onSharedAbort();
                return;
            }
            this._promise.then(
                value => finish(resolve, value),
                error => finish(reject, error),
            );
        });
    }

    /**
     * Aborts pending shared work without affecting an already settled result.
     *
     * @param {*} [reason=undefined] Abort reason passed to the shared controller.
     * @returns {boolean} True when pending work was aborted by this call.
     */
    Abort(reason = undefined)
    {
        if (this._pending && !this._controller.signal.aborted)
        {
            this._controller.abort(reason);
            return true;
        }
        return false;
    }

    /**
     * Removes this entry from its owning cache when it is still current.
     *
     * Calls the eviction callback given at construction.
     */
    Evict()
    {
        this._evict();
    }

    /**
     * Releases one lease and cancels shared work after the final orphan.
     *
     * @param {*} reason Abort reason used when the last lease leaves pending work.
     */
    _Release(reason)
    {
        this._leases = Math.max(0, this._leases - 1);
        if (this._pending && this._leases === 0)
        {
            this.Evict();
            this.Abort(reason);
        }
    }
}

function AbortReason(signal)
{
    return signal.reason instanceof Error
        ? signal.reason
        : new DOMException("Audio media load aborted", "AbortError");
}

meta.define("CjsAudManSharedAcquisition")(CjsAudManSharedAcquisition);
