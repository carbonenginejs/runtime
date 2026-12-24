import { meta } from "#schema";

// CarbonEngineJS original (no Carbon counterpart). Internal realized-voice
// state owner for CjsWebAudioSoundEngine's authored SFX playback.

/** Owns one realized SFX voice's authored, runtime, and Web Audio state. */
export class CjsAudioBackendSfxVoice
{
    /** The emitter generation the voice plays on; its retired RTPC transitions stop closed-form pitch. */
    emitterNodes = null;

    /** The game-object RTPCs the voice's curves read, or null when its resolver did not name them (read all). */
    objectRtpcNames = null;

    /** The engine's last Bus State evaluation for this voice; current while `busStateRevision` matches the engine's. */
    busState = null;

    /** The State revision `busState` was evaluated at; -1 before the first. */
    busStateRevision = -1;

    /**
     * Initializes one voice from its resolved descriptor and owned nodes.
     *
     * Copies the descriptor's playback, gain, filter, timing and identity
     * fields, the emitter's control-state maps and the voice's nodes onto the
     * voice, and resets its runtime playback state.
     *
     * @param {object} options Voice inputs.
     * @param {number} options.gameObjID Game object the voice plays on.
     * @param {object} options.descriptor Resolved voice descriptor.
     * @param {object} options.emitterNodes Emitter generation the voice plays on, holding the `voiceVolumes`, `busVoiceVolumes`, `voicePitches`, `voiceLowPasses`, `voiceHighPasses` and `busVolumes` control states and, once retired, its RTPC transitions.
     * @param {object|null} options.busGraphRoute Route handle from the Bus graph runtime, or null when unrouted.
     * @param {object|null} options.emitterRouteBranch Emitter route branch; its `sharedBusFaders` and `sharedBusDucking` flags are copied.
     * @param {boolean} options.sharedBusFilters True when the shared Bus mixer applies the Bus State filters.
     * @param {boolean} options.usesBusPitch True when the voice's Bus path authors a State pitch.
     * @param {function(number): object} options.getBusStateProperties Returns the Bus State properties at a context time.
     * @param {number} options.rtpcTransitionEnd Last relevant control-transition boundary at creation.
     * @param {Array<number>} options.controlTransitionBoundaries Future State and RTPC transition boundaries at creation, ascending.
     * @param {object} options.nodes The voice's Web Audio nodes: gains, filters, source-effect and Bus-effect nodes.
     */
    constructor({
        gameObjID,
        descriptor,
        emitterNodes,
        busGraphRoute,
        emitterRouteBranch,
        sharedBusFilters,
        usesBusPitch,
        getBusStateProperties,
        rtpcTransitionEnd,
        controlTransitionBoundaries,
        nodes,
    })
    {
        this.gameObjID = gameObjID;
        this.emitterNodes = emitterNodes;
        this.busGraphRoute = busGraphRoute;
        this.emitterRouteBranch = emitterRouteBranch;
        this.sharedBusFaders = emitterRouteBranch !== null
            && emitterRouteBranch.sharedBusFaders === true;
        this.sharedBusFilters = sharedBusFilters;
        this.sharedBusDucking = emitterRouteBranch !== null
            && emitterRouteBranch.sharedBusDucking === true;
        this.buffer = descriptor.buffer;
        this.silenceDurationSeconds = descriptor.silenceDurationSeconds;
        this.loop = descriptor.loop;
        this.playCount = descriptor.playCount;
        this.playbackRate = descriptor.playbackRate;
        this.getPlaybackRate = descriptor.getPlaybackRate;
        this.getPlaybackRateAtVoicePitchCents =
            descriptor.getPlaybackRateAtVoicePitchCents;
        this.spatial = descriptor.spatial;
        this.dryVolumeCurve = descriptor.dryVolumeCurve;
        this.distanceGainValue = 1;
        this.getGain = descriptor.getGain;
        this.getGainAtVoiceVolumeDb = descriptor.getGainAtVoiceVolumeDb;
        this.voiceVolumeStates = emitterNodes.voiceVolumes;
        this.busVoiceVolumeStates = emitterNodes.busVoiceVolumes;
        this.voicePitchStates = emitterNodes.voicePitches;
        this.voiceLowPassStates = emitterNodes.voiceLowPasses;
        this.voiceHighPassStates = emitterNodes.voiceHighPasses;
        this.busVolumeStates = emitterNodes.busVolumes;
        this.usesBusPitch = usesBusPitch;
        this.getBusStateProperties = getBusStateProperties;
        this.authoredBusVolumeDb = descriptor.authoredBusVolumeDb;
        this.authoredBusMakeUpGainDb = descriptor.authoredBusMakeUpGainDb;
        this.authoredOutputBusVolumeDb =
            descriptor.authoredOutputBusVolumeDb;
        this.rtpcTransitionEnd = rtpcTransitionEnd;
        this.controlTransitionBoundaries = controlTransitionBoundaries;
        this.getLowPass = descriptor.getLowPass;
        this.getHighPass = descriptor.getHighPass;
        this.getLowPassAtAdditionalPercent =
            descriptor.getLowPassAtAdditionalPercent;
        this.getHighPassAtAdditionalPercent =
            descriptor.getHighPassAtAdditionalPercent;
        this.delayMs = descriptor.delayMs;
        this.fadeInMs = descriptor.fadeInMs;
        this.switchFadeInMs = descriptor.switchFadeInMs;
        this.fadeCurve = descriptor.fadeCurve;
        this.actionIndex = descriptor.actionIndex;
        this.leafIndex = descriptor.leafIndex;
        this.actionTime = descriptor.actionTime;
        this.matchIds = descriptor.matchIds;
        this.objectRtpcNames = descriptor.objectRtpcNames;
        this.busPathIds = descriptor.busPathIds;
        this.switchPath = descriptor.switchPath ?? [];
        this.switchGeneration = Math.max(
            0,
            Number(descriptor.switchGeneration) || 0,
        );
        this.programBatchId = descriptor.programBatchId;
        this.voiceLimitReservationId = descriptor.voiceLimitReservationId;
        this.crossfadeMode = descriptor.crossfadeMode ?? null;
        this.gain = nodes.gain;
        this.busVoiceActionGain = nodes.busVoiceActionGain;
        this.busVoiceGain = nodes.busVoiceGain;
        this.busGain = nodes.busGain;
        this.fadeGain = nodes.fadeGain;
        this.transitionGain = nodes.transitionGain;
        this.stopGain = nodes.stopGain;
        this.lowPassFilter = nodes.lowPassFilter;
        this.highPassFilter = nodes.highPassFilter;
        this.sourceEffectInput = nodes.sourceEffectInput;
        this.sourceEffectNodes = nodes.sourceEffectNodes;
        this.sourceEffectRtpcLane = nodes.sourceEffectRtpcLane;
        this.sourceEffectsStarted = false;
        this.sourceEffectsStopped = false;
        this.busEffectNodes = nodes.busEffectNodes;
        this.fadeScheduled = false;
        this.fadeStartContextTime = null;
        this.transitionFadeScheduled = false;
        this.transitionFadeStartContextTime = null;
        this.transitionFadeDuration = 0;
        this.transitionFadeFrom = 1;
        this.transitionFadeTo = 1;
        this.transitionFadeMode = null;
        this.switchFadeScheduled = false;
        this.source = null;
        this.sourceStarted = false;
        this.cancelledBeforeStart = false;
        this.ended = false;
        this.stopping = false;
        this.pauseDepth = 0;
        this.paused = false;
        this.pausing = false;
        this.pauseContextTime = null;
        this.pauseSource = null;
        this.startContextTime = null;
        this.positionAnchorContextTime = null;
        this.scheduledEndContextTime = null;
        this.repeatRemainingSeconds = null;
        this.repeatAnchorContextTime = null;
        this.stopContextTime = null;
        this.duckActivity = null;
        this.offsetSeconds = 0;
    }

    /**
     * Starts voice-owned scheduled effect nodes at the first physical start.
     *
     * Flanger and Tremolo oscillators start once here and keep running, and
     * so keep their phase, through pause and source recreation until
     * `StopSourceEffects()`.
     *
     * @param {number} at Context time passed to each scheduled node's `start`.
     */
    StartSourceEffects(at)
    {
        if (this.sourceEffectsStarted) return;
        const sources = this.sourceEffectNodes.filter(node => node.start);

        if (!sources.length) return;
        // Mark first so partial start failure remains safely disposable.
        this.sourceEffectsStarted = true;
        for (const source of sources) source.start(at);
    }

    /**
     * Stops voice-owned scheduled effect nodes once at final disposal.
     *
     * Does nothing when they were never started or are already stopped; a
     * node that throws on `stop` is skipped.
     */
    StopSourceEffects()
    {
        if (!this.sourceEffectsStarted || this.sourceEffectsStopped) return;
        this.sourceEffectsStopped = true;
        for (const node of this.sourceEffectNodes)
        {
            if (!node.start) continue;
            try
            {
                node.stop();
            }
            catch
            {
                // An already-ended scheduled source remains disposable.
            }
        }
    }

    /**
     * Stops and disconnects the source-local effect chain once.
     *
     * Also disposes the source-effect RTPC lane and empties the effect node
     * list.
     */
    DisconnectSourceEffects()
    {
        this.StopSourceEffects();
        if (this.sourceEffectRtpcLane !== null) this.sourceEffectRtpcLane.Dispose();
        this.sourceEffectRtpcLane = null;
        for (const node of this.sourceEffectNodes ?? [])
        {
            node.disconnect();
        }
        this.sourceEffectNodes = [];
    }

    /**
     * Disconnects every disposable Web Audio node owned by this voice.
     *
     * Disconnects the source-effect chain first, then the source, filters,
     * gains and Bus-effect nodes.
     */
    DisconnectNodes()
    {
        this.DisconnectSourceEffects();
        if (this.source !== null) this.source.disconnect();
        if (this.lowPassFilter !== null) this.lowPassFilter.disconnect();
        if (this.highPassFilter !== null) this.highPassFilter.disconnect();
        this.gain.disconnect();
        if (this.busVoiceActionGain !== null) this.busVoiceActionGain.disconnect();
        if (this.busVoiceGain !== null) this.busVoiceGain.disconnect();
        if (this.fadeGain !== null) this.fadeGain.disconnect();
        if (this.transitionGain !== null) this.transitionGain.disconnect();
        if (this.busGain !== null) this.busGain.disconnect();
        for (const node of this.busEffectNodes ?? [])
        {
            node.disconnect();
        }
        this.stopGain.disconnect();
    }
}

meta.define("CjsAudioBackendSfxVoice")(CjsAudioBackendSfxVoice);
