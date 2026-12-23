import { CjsAudioParamSchedule } from "./CjsAudioParamSchedule.js";

/**
 * Schedules one route leg's complete Bus-Volume duck contribution.
 *
 * The gain is the linear value of the controller's `bus-volume` duck in dB,
 * scheduled now and at each of its transition boundaries.
 *
 * @param {object} [options={}] Schedule inputs.
 * @param {AudioParam|null} options.param Gain parameter to schedule; nothing is done without one.
 * @param {Array<string|number>} options.busPathIds Bus ids of the route leg, output Bus first, then its parents.
 * @param {BaseAudioContext} options.context Audio context whose current time starts the schedule.
 * @param {CjsBusDuckingController} options.busDuckingController Controller that evaluates the duck.
 */
export function scheduleSharedBusDuckGain({
    param,
    busPathIds,
    context,
    busDuckingController,
} = {})
{
    if (!param) return;
    const path = (busPathIds ?? []).map(String);
    const now = context.currentTime;
    const evaluate = at => 10 ** (
        busDuckingController.EvaluateGainDb(path, at, "bus-volume") / 20
    );
    const boundaries = busDuckingController.TransitionBoundaries(
        path,
        now,
        "bus-volume",
    );

    CjsAudioParamSchedule.scheduleAudioParam(param, context, now, boundaries, evaluate);
}
