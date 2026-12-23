import { meta } from "#schema";

// CarbonEngineJS original (no Carbon counterpart). Per-voice Web Audio
// realization of already-qualified Wwise source-effect RTPC curves.
const FILTER_SETTLE_MULTIPLIER = 2;
const FILTER_REMAINING_AT_AUTHORED_TIME = 0.005;

/** Owns one voice-local approximation of a filtered Wwise control timeline. */
export class CjsWwiseFilteredControl
{
    /** The value the current transition starts from. */
    _from = 0;

    /** The value the current transition moves to. */
    _to = 0;

    /** The context time the current transition started. */
    _startTime = 0;

    /** The exponential filter's time constant, in seconds; zero or less jumps. */
    _timeConstant = 0;

    /** The context time the transition counts as settled. */
    _settleTime = 0;

    /**
     * Creates a settled control at one initial value and context time.
     *
     * @param {number} value Initial value.
     * @param {number} at Context time the control starts settled.
     */
    constructor(value, at)
    {
        this._from = value;
        this._to = value;
        this._startTime = at;
        this._settleTime = at;
    }

    /**
     * Returns the context time at which the current filter settles exactly.
     *
     * @returns {number} Settle time in context seconds.
     */
    GetSettleTime()
    {
        return this._settleTime;
    }

    /**
     * Rebases the filter toward a new target using authored ramp timing.
     *
     * The transition starts from the current value at `at`. Its time constant
     * leaves 0.5 percent of the change at the authored ramp time, and it
     * counts as settled after twice that time. A non-finite or unchanged
     * target does nothing.
     *
     * @param {number} value New target.
     * @param {number} at Context time the transition starts.
     * @param {{rampUpSeconds: number, rampDownSeconds: number}} transition Authored ramp times for rising and falling targets.
     */
    SetTarget(value, at, transition)
    {
        if (!Number.isFinite(value) || value === this._to) return;
        const current = this.Evaluate(at);
        const duration = value > current
            ? transition.rampUpSeconds
            : transition.rampDownSeconds;

        this._from = current;
        this._to = value;
        this._startTime = at;
        this._timeConstant = duration
            / -Math.log(FILTER_REMAINING_AT_AUTHORED_TIME);
        this._settleTime = at + duration * FILTER_SETTLE_MULTIPLIER;
    }

    /**
     * Evaluates the filtered control at one context time.
     *
     * @param {number} at Context time.
     * @returns {number} The exponentially approached value, or the target once settled, for a non-finite time, or with no time constant.
     */
    Evaluate(at)
    {
        const time = Number(at);

        if (!Number.isFinite(time)
            || this._timeConstant <= 0
            || time >= this._settleTime)
        {
            return this._to;
        }
        const elapsed = Math.max(0, time - this._startTime);

        return this._to
            + (this._from - this._to)
                * Math.exp(-elapsed / this._timeConstant);
    }
}

meta.define("CjsWwiseFilteredControl")(CjsWwiseFilteredControl);
