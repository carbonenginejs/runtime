import { meta } from "#schema";

// CarbonEngineJS original (no Carbon counterpart).
import { evaluateWwiseInterpolation } from "./wwiseCurve.js";

export const LINEAR_FADE_CURVE = 4;
export const FADE_CURVE_SAMPLES = 65;

/** Shared fade scheduling for the music engine and its scheduled segments. */
export class CjsMusicEngineFade
{
    /**
     * Wwise AkCurveInterpolation sampled over normalized time.
     *
     * @param {number} curve Wwise interpolation id.
     * @param {number} progress Normalized time, 0 to 1.
     * @returns {number} The curve's normalized value at `progress`.
     */
    static fadeCurveValue(curve, progress)
    {
        return evaluateWwiseInterpolation(curve, progress);
    }

    /**
     * Schedules one linear or sampled Wwise interpolation on an AudioParam.
     *
     * A non-positive duration sets `to` at `when`. A linear or non-integer
     * curve uses a linear ramp; any other curve is sampled into a value
     * curve of FADE_CURVE_SAMPLES points from `progress` to the end.
     *
     * @param {AudioParam} param Parameter to schedule.
     * @param {number} from Value at the start of the whole fade.
     * @param {number} to Value at the end of the fade.
     * @param {number} when Context time the schedule starts.
     * @param {number} duration Seconds the remaining fade takes.
     * @param {number} curve Wwise interpolation id.
     * @param {number} [progress=0] Normalized point of the fade already passed, clamped to 0..1.
     * @returns {number} The value scheduled at `when`.
     */
    static scheduleFade(
        param,
        from,
        to,
        when,
        duration,
        curve,
        progress = 0,
    )
    {
        const startProgress = Math.max(0, Math.min(1, progress));
        const curveId = Number(curve);
        const startValue = from
            + (to - from) * CjsMusicEngineFade.fadeCurveValue(curveId, startProgress);

        if (!(duration > 0))
        {
            param.setValueAtTime(to, when);
            return to;
        }
        if (!Number.isInteger(curveId) || curveId === LINEAR_FADE_CURVE)
        {
            param.setValueAtTime(startValue, when);
            param.linearRampToValueAtTime(to, when + duration);
            return startValue;
        }

        const values = new Float32Array(FADE_CURVE_SAMPLES);

        for (let index = 0; index < values.length; index++)
        {
            const ratio = index / (values.length - 1);
            const sampleProgress = startProgress
                + (1 - startProgress) * ratio;

            values[index] = from
                + (to - from) * CjsMusicEngineFade.fadeCurveValue(curveId, sampleProgress);
        }
        param.setValueCurveAtTime(values, when, duration);
        return startValue;
    }
}

meta.define("CjsMusicEngineFade")(CjsMusicEngineFade);
