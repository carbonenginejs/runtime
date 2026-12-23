import { evaluateBusRtpcGainDb } from "./busRtpc.js";
import { evaluateBusStateGainDb } from "./busState.js";
import { CjsAudioParamSchedule } from "./CjsAudioParamSchedule.js";

/**
 * Schedules one physical Audio Bus fader from its static, RTPC, and State gain.
 *
 * The gain is scheduled now and at every future global RTPC and State
 * transition boundary.
 *
 * @param {object} [options={}] Schedule inputs.
 * @param {AudioParam|null} options.param Gain parameter to schedule; nothing is done without one.
 * @param {string|number} options.busId Bus id.
 * @param {number} [options.staticGainDb=0] Static gain in dB.
 * @param {BaseAudioContext} options.context Audio context whose current time starts the schedule.
 * @param {object} options.busRtpcs Bus RTPC catalog.
 * @param {Function} options.readGlobalRtpc Reads a global RTPC value at a time.
 * @param {Function|null} options.readGlobalRtpcTransitionBoundaries Returns global RTPC transition times from a time, or null for none.
 * @param {object} options.busStates Bus State catalog.
 * @param {Function} options.readGlobalStateWeights Reads a State group's weights at a time.
 * @param {Function|null} options.readGlobalStateTransitionBoundaries Returns global State transition times from a time, or null for none.
 */
export function scheduleSharedBusFader({
    param,
    busId,
    staticGainDb = 0,
    context,
    busRtpcs,
    readGlobalRtpc,
    readGlobalRtpcTransitionBoundaries,
    busStates,
    readGlobalStateWeights,
    readGlobalStateTransitionBoundaries,
} = {})
{
    if (!param) return;
    const id = String(busId);
    const now = context.currentTime;
    const evaluate = at => 10 ** ((
        (Number(staticGainDb) || 0)
        + evaluateBusRtpcGainDb(
            busRtpcs,
            [ id ],
            readGlobalRtpc,
            at,
        )
        + evaluateBusStateGainDb(
            busStates,
            [ id ],
            readGlobalStateWeights,
            at,
        )
    ) / 20);
    // A mixer without global readers has none to follow.
    const boundaries = [
        ...(readGlobalRtpcTransitionBoundaries === null
            ? []
            : readGlobalRtpcTransitionBoundaries(now)),
        ...(readGlobalStateTransitionBoundaries === null
            ? []
            : readGlobalStateTransitionBoundaries(now)),
    ].map(Number).filter(value => Number.isFinite(value) && value > now);
    const uniqueBoundaries = [ ...new Set(boundaries) ]
        .sort((left, right) => left - right);

    CjsAudioParamSchedule.scheduleAudioParam(param, context, now, uniqueBoundaries, evaluate);
}
