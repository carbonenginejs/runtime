// CarbonEngineJS original: descriptor projection for prepared SFX selections.
// This module performs no acquisition, program resolution or lifetime management.

/**
 * Forms voice descriptors from aligned selections and loaded buffers.
 * Evaluator closures retain the original engine, selection and control references.
 * @param {object[]} selections Resolved playable selections in authored order.
 * @param {Array<AudioBuffer|null|undefined>} buffers Corresponding media results.
 * @param {CjsSfxEngine} engine Owner of gain, pitch, filter and effect evaluation.
 * @param {ICjsSfxControls} controls Live controls forwarded to the evaluators.
 * @param {boolean} eventSpatial Default spatial flag for this event.
 * @returns {object[]} Descriptors for selections with loaded buffers.
 */
export function buildSfxVoiceDescriptors(selections, buffers, engine, controls, eventSpatial)
{
    return selections.flatMap((selection, index) =>
        buffers[index]
            ? [ {
                buffer: buffers[index],
                ...(selection.silenceDurationMs === undefined
                    ? {}
                    : {
                        silenceDurationSeconds:
                            selection.silenceDurationMs / 1000,
                    }),
                loop: selection.loop,
                ...(selection.playCount === undefined
                    ? {}
                    : { playCount: selection.playCount }),
                playbackRate: selection.playbackRate,
                programSlotId: selection.programSlotId
                    ?? `${selection.actionIndex}:${selection.leafIndex}`,
                ...(selection.programBatchId === undefined
                    ? {}
                    : {
                        programBatchId:
                            selection.programBatchId,
                    }),
                actionIndex: selection.actionIndex,
                leafIndex: selection.leafIndex,
                busRouteNodeId: selection.busRouteNodeId,
                matchIds: selection.matchIds,
                objectRtpcNames: ObjectRtpcNames(selection),
                busPathIds: selection.busPathIds,
                busVoiceVolumeActionControlled:
                    selection.busVoiceVolumeActionControlled,
                sourceEffects: selection.sourceEffects,
                ...(HasSourceEffectRtpc(selection.sourceEffects)
                    ? {
                        getSourceEffectRtpc: (
                            curve,
                            at = undefined,
                            readControl = false,
                        ) => engine.EvaluateSourceEffectRTPC(
                            curve,
                            controls,
                            at,
                            readControl,
                        ),
                    }
                    : {}),
                authoredBusVolumeDb:
                    selection.authoredBusVolumeDb,
                authoredBusMakeUpGainDb:
                    selection.authoredBusMakeUpGainDb,
                authoredOutputBusVolumeDb:
                    selection.authoredOutputBusVolumeDb,
                voiceLimitReservationId:
                    selection.voiceLimitReservationId,
                getPlaybackRate: (at = undefined) =>
                    engine.EvaluatePlaybackRate(
                        selection,
                        controls,
                        undefined,
                        at,
                    ),
                getPlaybackRateAtVoicePitchCents: (
                    value,
                    at = undefined,
                ) =>
                    engine.EvaluatePlaybackRate(
                        selection,
                        controls,
                        value,
                        at,
                    ),
                spatial: selection.spatial ?? eventSpatial,
                ...(selection.dryVolumeCurve === undefined
                    ? {}
                    : {
                        dryVolumeCurve:
                            selection.dryVolumeCurve,
                    }),
                ...(selection.delayMs === undefined
                    ? {}
                    : { delayMs: selection.delayMs }),
                ...(selection.fadeInMs === undefined
                    ? {}
                    : {
                        fadeInMs: selection.fadeInMs,
                        fadeCurve: selection.fadeCurve,
                    }),
                ...(selection.switchFadeInMs === undefined
                    ? {}
                    : {
                        switchFadeInMs:
                            selection.switchFadeInMs,
                    }),
                getGain: (at = undefined) => engine.EvaluateGain(
                    selection,
                    controls,
                    undefined,
                    at,
                ),
                getGainAtVoiceVolumeDb: (
                    voiceVolumeDb,
                    at = undefined,
                ) =>
                    engine.EvaluateGain(
                        selection,
                        controls,
                        voiceVolumeDb,
                        at,
                    ),
                ...(selection.lowPass === undefined
                    ? {}
                    : {
                        getLowPass: (at = undefined) =>
                            engine.EvaluateLowPass(
                                selection,
                                controls,
                                at,
                            ),
                        getLowPassAtAdditionalPercent: (
                            additionalPercent = 0,
                            at = undefined,
                        ) =>
                            engine.EvaluateLowPass(
                                selection,
                                controls,
                                at,
                                additionalPercent,
                            ),
                    }),
                ...(selection.highPass === undefined
                    ? {}
                    : {
                        getHighPass: (at = undefined) =>
                            engine.EvaluateHighPass(
                                selection,
                                controls,
                                at,
                            ),
                        getHighPassAtAdditionalPercent: (
                            additionalPercent = 0,
                            at = undefined,
                        ) =>
                            engine.EvaluateHighPass(
                                selection,
                                controls,
                                at,
                                additionalPercent,
                            ),
                    }),
            } ]
            : []);
}

/**
 * Names the game-object RTPCs a selection's live curves read: its gain and RTPC-property curves and its source
 * effects' curves, all but the global ones. A game-object RTPC set refreshes only the voices that read it.
 *
 * @param {object} selection A resolved sound leaf.
 * @returns {string[]} The RTPC names, each once.
 */
function ObjectRtpcNames(selection)
{
    const names = [];

    AddObjectRtpcNames(names, selection.gainCurves);
    AddObjectRtpcNames(names, selection.rtpcCurves);
    if (selection.sourceEffects !== undefined)
    {
        for (let i = 0; i < selection.sourceEffects.length; i++)
        {
            const effect = selection.sourceEffects[i];

            AddObjectRtpcNames(names, effect.rtpcCurves);
            if (effect.driveRtpcCurve !== undefined) AddObjectRtpcName(names, effect.driveRtpcCurve);
        }
    }
    return names;
}

/** Adds the game-object RTPC each curve of a list reads. */
function AddObjectRtpcNames(names, curves)
{
    if (curves === undefined) return;
    for (let i = 0; i < curves.length; i++) AddObjectRtpcName(names, curves[i]);
}

/** Adds the game-object RTPC one curve reads; a global curve reads none. */
function AddObjectRtpcName(names, curve)
{
    if (curve.scope === "global") return;
    const name = String(curve.rtpc);

    if (!names.includes(name)) names.push(name);
}

/** Whether a selection's source effects, when it has any, hold a live curve the voice must follow. */
function HasSourceEffectRtpc(sourceEffects)
{
    return sourceEffects !== undefined && sourceEffects.some(effect =>
        (effect.rtpcCurves !== undefined && effect.rtpcCurves.length > 0)
        || effect.driveRtpcCurve);
}
