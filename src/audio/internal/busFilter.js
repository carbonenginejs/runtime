import { evaluateBusStateProperties } from "./busState.js";
import { wwiseFilterPercentToHz } from "./wwiseFilter.js";
import { CjsAudioParamSchedule } from "./CjsAudioParamSchedule.js";

/**
 * Schedules one complete Audio Bus ancestry's additive State LPF or HPF.
 *
 * The filter frequency is scheduled now and at every future global State
 * transition boundary.
 *
 * @param {object} [options={}] Schedule inputs.
 * @param {BiquadFilterNode|null} options.node Filter whose `frequency` is scheduled; nothing is done without one.
 * @param {Array<string|number>} options.busPathIds Bus ids of the ancestry, output Bus first, then its parents.
 * @param {string} options.property State property to read, such as `lowPass` or `highPass`.
 * @param {boolean} [options.highPass=false] Map the percentage as a high-pass cutoff.
 * @param {BaseAudioContext} options.context Audio context whose current time starts the schedule.
 * @param {object} options.busStates Bus State catalog.
 * @param {Function} options.readGlobalStateWeights Reads a State group's weights at a time.
 * @param {Function|null} [options.readGlobalStateTransitionBoundaries] Returns global State transition times from a time; a falsy value schedules no boundaries.
 */
export function scheduleSharedBusFilter({
    node,
    busPathIds,
    property,
    highPass = false,
    context,
    busStates,
    readGlobalStateWeights,
    readGlobalStateTransitionBoundaries,
} = {})
{
    if (!node) return;
    const now = context.currentTime;
    const evaluate = at => wwiseFilterPercentToHz(
        evaluateBusStateProperties(
            busStates,
            busPathIds,
            readGlobalStateWeights,
            at,
        )[property],
        highPass,
    );
    const boundaries = readGlobalStateTransitionBoundaries
        ? [ ...new Set(readGlobalStateTransitionBoundaries(now)) ]
            .map(Number)
            .filter(value => Number.isFinite(value) && value > now)
            .sort((left, right) => left - right)
        : [];

    CjsAudioParamSchedule.scheduleAudioParam(node.frequency, context, now, boundaries, evaluate);
}
