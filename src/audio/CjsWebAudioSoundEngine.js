// CarbonEngineJS original (no Carbon counterpart). WebAudio realization of the
// AudGameObjResource.backend seam. Signal chain:
// source -> authored source effects -> voice/bus filters -> source/distance and Bus gains
// -> emitter gain -> PannerNode(HRTF direction only) -> qualified shared Bus effects
// -> master gain -> destination. Blocked/graphless routes retain their legacy
// distributed Bus-effect chain before the emitter. Each playing source owns
// the source gain so
// stop-fades and replays cannot bleed across concurrent events on one emitter.
//
// Injectables keep this node-testable and decode-agnostic:
// - context: an AudioContext (or compatible fake); never created here.
// - resolveSfxProgram(eventID, eventName, controls) -> program|null
//   - runs synchronously so authored controls and Stops exist before rendering.
// - loadBuffer(eventID, eventName, controls, resolvedProgram)
//   -> Promise<AudioBuffer|voice set>
//   - the app wires the resource layer's wem->ogg->decode chain behind this.
// - isLoop(eventName) - loop flag source (usually the static data repository).
import * as CcpLog from "#logging";
import { meta } from "#schema";
import { ICjsWwiseSoundEngine } from "./ICjsWwiseSoundEngine.js";
import { CjsAudioBackendSfxControls } from "./internal/CjsAudioBackendSfxControls.js";
import { CjsAudioParamSchedule } from "./internal/CjsAudioParamSchedule.js";
import { evaluateWwiseInterpolation } from "./internal/wwiseCurve.js";
import {
    evaluateWwiseRtpcCurve,
    wwiseDbRtpcValueToDb,
} from "./internal/wwiseRtpc.js";
import {
    busRtpcCatalogUsesControl,
    busRtpcPathUses,
    evaluateBusRtpcGainDb,
    evaluateBusVoiceRtpcGainDb,
    indexBusRtpcCatalog,
} from "./internal/busRtpc.js";
import {
    busStatePathUses,
    evaluateBusStateProperties,
    evaluateBusStateGainDb,
    indexBusStateCatalog,
} from "./internal/busState.js";
import { wwiseFilterPercentToHz } from "./internal/wwiseFilter.js";
import {
    createBusEffectChain,
    createWwiseEffectChain,
    indexBusEffectCatalog,
    normalizeStaticSourceEffectChain,
    normalizeWwiseDynamicsMode,
    normalizeWwiseDistortionMode,
    normalizeWwiseMeterFeedbackMode,
    normalizeWwiseModulationMode,
    normalizeWwiseReverbMode,
    normalizeWwiseRoomVerbMode,
} from "./internal/busEffects.js";
import {
    CjsAudioBackendSfxProgramSlot,
} from "./internal/CjsAudioBackendSfxProgramSlot.js";
import {
    CjsAudioBackendSfxVoiceLimitLedger,
} from "./internal/CjsAudioBackendSfxVoiceLimitLedger.js";
import {
    CjsAudioBackendSfxVoice,
} from "./internal/CjsAudioBackendSfxVoice.js";
import {
    applyWwiseObstructionOcclusionStage,
    createWwiseObstructionOcclusionStage,
    disconnectWwiseObstructionOcclusionStage,
    normalizeWwiseObstructionOcclusionMode,
} from "./internal/obstructionOcclusion.js";

const DEFAULT_FADE_SECONDS = 1;
const DEFAULT_RENDER_QUANTUM_SECONDS = 128 / 48000;
const LINEAR_FADE_CURVE = 4;
const FADE_CURVE_SAMPLES = 65;
// The shared empty boundary list; nothing writes to it.
const NO_BOUNDARIES = [];
// Collects transition boundaries; filled and emptied within one call, by TakeBoundaries.
const BOUNDARY_SCRATCH = [];
// Reaches 95% of a new pose in about 15 ms without repeatedly cancelling an
// in-flight automation ramp during high-rate pointer or scene updates.
const SPATIAL_POSE_TIME_CONSTANT_SECONDS = 0.005;

/**
 * WebAudio backend for the audio graph: emitter nodes, playing sources, listener pose.
 *
 * Spatial emitters use an HRTF PannerNode for direction only; its native
 * distance rolloff is disabled. Each spatial Sound leaf gets its distance
 * gain from its retained Wwise dry-volume curve, so parallel leaves on one
 * emitter keep different curves. That gain is multiplied into the voice
 * gain AudioParam shared with Voice Volume, State and RTPC automation; a
 * move during an active gain transition reschedules the remainder with the
 * new distance factor, which is close to but not a sample-exact Wwise
 * envelope. The first pose is immediate; later pose and distance changes
 * use target automation with a 5 ms time constant. Cone attenuation,
 * distance-driven filters, spread/focus, diffraction and transmission are
 * not realized.
 *
 * Shared-bus route qualification is all-or-nothing.
 */
export class CjsWebAudioSoundEngine extends ICjsWwiseSoundEngine
{
    /** The AudioContext the engine plays in, or null. */
    _context = null;

    /** Whether the output graph has been built. */
    _initialized = false;

    /** The output DynamicsCompressorNode, or null. */
    _limiter = null;

    /** Loads an SFX source's decoded buffer, or null. */
    _loadBuffer = null;

    /** Answers whether an event loops, given at construction. */
    _isLoop = null;

    /** Answers whether an event has stop actions, given at construction. */
    _hasEventStops = null;

    /** Answers whether an event is an SFX event, given at construction. */
    _hasSfxEvent = null;

    /** Resolves an SFX event's program, given at construction. */
    _resolveSfxProgram = null;

    /** Continues a continuous SFX program, given at construction. */
    _continueSfxProgram = null;

    /** Prepares an SFX program's selections, given at construction. */
    _prepareSfxProgram = null;

    /** The master GainNode, or null until the output graph is built. */
    _masterGain = null;

    /** The SFX GainNode, or null until the output graph is built. */
    _sfxGain = null;

    /** Each game object's emitter nodes, by game object id. */
    _emitterNodes = new Map();

    /** The playing records, by playing id. */
    _playing = new Map();

    /** The CjsAudioBackendSfxVoiceLimitLedger that reserves voices. */
    _voiceLimitLedger = new CjsAudioBackendSfxVoiceLimitLedger({
        isOwnerActive: owner =>
            this._playing.get(owner.playingID) === owner,
    });

    /** The scheduled SFX actions, in time order. */
    _scheduledSfxActions = [];

    /** The global RTPC values, by name. */
    _globalRtpcValues = new Map();

    /** The global State values, by group. */
    _globalStateValues = new Map();

    /** Counts changes to the global State values; a voice's kept Bus State is current while it matches. */
    _stateRevision = 0;

    /** Reads one State group's weighted mix at a context time, for the Bus State evaluators. */
    _readStatePropertyWeights = (group, at) => this._ReadStatePropertyWeights(group, at);

    /** Reads one global RTPC at a context time, for the Bus RTPC evaluators. */
    _readGlobalRtpc = (name, at) => this._ReadRtpcValue("global", name, undefined, at);

    /** The global voice high-pass values, by target. */
    _globalVoiceHighPasses = new Map();

    /** The global voice low-pass values, by target. */
    _globalVoiceLowPasses = new Map();

    /** The global bus volumes, by bus. */
    _globalBusVolumes = new Map();

    /** The State groups' transitions, indexed from the catalog. */
    _stateTransitionCatalog = new Map();

    /** The State property transitions in progress. */
    _statePropertyTransitions = new Map();

    /** Each game object's RTPC values. */
    _objectRtpcValues = new Map();

    /** Each game object's switch values. */
    _objectSwitchValues = new Map();

    /** The RTPC transitions in progress. */
    _rtpcTransitions = new Map();

    /** Whether SFX control refreshes are held until a batch of changes ends. */
    _deferSfxControlRefresh = false;

    /** Whether a held refresh covered every playing sound. */
    _deferredRefreshAll = false;

    /** The game objects whose refresh was held, in order. */
    _deferredRefreshObjects = [];

    /** For each held game object, the RTPC its refresh is limited to, or null for every voice. */
    _deferredRefreshNames = [];

    /** Called when an RTPC is applied, or null. */
    _applyRTPC = null;

    /** The buses' RTPC bindings, indexed from the catalog. */
    _busRtpcCatalog = new Map();

    /** The buses' State bindings, indexed from the catalog. */
    _busStateCatalog = new Map();

    /** The CjsBusDuckingController the SFX duck through, or null. */
    _busDuckingController = null;

    /** The buses' effects, indexed from the catalog. */
    _busEffectCatalog = new Map();

    /** How Wwise dynamics effects are treated (a normalized mode). */
    _wwiseDynamics = "strict";

    /** How Wwise distortion effects are treated (a normalized mode). */
    _wwiseDistortion = "strict";

    /** How Wwise modulation effects are treated (a normalized mode). */
    _wwiseModulation = "strict";

    /** How Wwise reverb effects are treated (a normalized mode). */
    _wwiseReverb = "strict";
    /** How Wwise RoomVerb effects are treated (a normalized mode). */
    _wwiseRoomVerb = "strict";

    /** How Wwise Meter feedback is treated (a normalized mode). */
    _wwiseMeterFeedback = "strict";

    /** How Wwise obstruction and occlusion are treated (a normalized mode). */
    _wwiseObstructionOcclusion = "strict";

    /** The CjsBusGraphRuntime the SFX routes resolve through, or null. */
    _busGraphRuntime = null;

    /** The CjsSharedBusMixer the SFX mix through, or null. */
    _busMixer = null;

    /** Ends the ducking subscription, or null. */
    _unsubscribeBusDucking = null;

    /** The id the next playing record takes. */
    _nextPlayingID = 1;

    // Application world units -> WebAudio HRTF position units. Authored Wwise
    // curves remain in unscaled world units; this scale is used only by the
    // compatibility inverse fallback when a graph has no retained curve.
    /** Scales emitter distances for attenuation. */
    _distanceScale = 1;

    /** Whether the listener pose has been set once, so later poses are smoothed. */
    _listenerPoseInitialized = false;

    /** The listener's position. */
    _listenerPosition = null;

    // Optional interactive-music engine (CjsMusicEngine); owns events found
    // in its graph and plays through its own gain into the master gain.
    /** The music engine the backend drives, or null. */
    _musicEngine = null;

    /**
     * Creates the Web Audio realization over an optional context and loaders.
     *
     * @param {object} [options={}] Construction options; every one is optional.
     * @param {AudioContext} [options.context] The Web Audio context; without one no voice realizes.
     * @param {Function} [options.loadBuffer] Loads an SFX source's decoded buffer.
     * @param {Function} [options.isLoop] Answers whether an event loops; false for every event when absent.
     * @param {Function} [options.hasEventStops] Answers whether an event has authored Stop actions; false for every
     *   event when absent.
     * @param {Function} [options.hasSfxEvent] Answers whether an event is an SFX event.
     * @param {Function} [options.resolveSfxProgram] Resolves an SFX event's program.
     * @param {Function} [options.continueSfxProgram] Continues a continuous SFX program.
     * @param {Function} [options.prepareSfxProgram] Prepares an SFX program's selections.
     * @param {object} [options.stateTransitions] The State transition catalog.
     * @param {number} [options.distanceScale] Scales emitter distances for attenuation; 1 when absent or zero.
     * @param {object} [options.musicEngine] The music engine.
     * @param {Function} [options.applyRTPC] Called when an RTPC is applied.
     * @param {object} [options.busRtpcs] The buses' RTPC catalog.
     * @param {object} [options.busStates] The buses' State catalog.
     * @param {CjsBusDuckingController} [options.busDuckingController] The ducking controller.
     * @param {object} [options.busEffects] The buses' effect catalog.
     * @param {string} [options.wwiseDynamics="strict"] How Wwise dynamics effects are treated.
     * @param {string} [options.wwiseDistortion="strict"] How Wwise distortion effects are treated.
     * @param {string} [options.wwiseModulation="strict"] How Wwise modulation effects are treated.
     * @param {string} [options.wwiseReverb="strict"] How Wwise reverb effects are treated.
     * @param {string} [options.wwiseRoomVerb="strict"] How Wwise RoomVerb effects are treated.
     * @param {string} [options.wwiseMeterFeedback="strict"] How Wwise Meter feedback is treated.
     * @param {string} [options.wwiseObstructionOcclusion="strict"] How Wwise obstruction and occlusion are treated.
     * @param {CjsBusGraphRuntime} [options.busGraphRuntime] The bus graph runtime.
     * @param {CjsSharedBusMixer} [options.busMixer] The shared bus mixer.
     */
    constructor({
        context,
        loadBuffer,
        isLoop,
        hasEventStops,
        hasSfxEvent,
        resolveSfxProgram,
        continueSfxProgram,
        prepareSfxProgram,
        stateTransitions,
        distanceScale,
        musicEngine,
        applyRTPC,
        busRtpcs,
        busStates,
        busDuckingController,
        busEffects,
        wwiseDynamics = "strict",
        wwiseDistortion = "strict",
        wwiseModulation = "strict",
        wwiseReverb = "strict",
        wwiseRoomVerb = "strict",
        wwiseMeterFeedback = "strict",
        wwiseObstructionOcclusion = "strict",
        busGraphRuntime,
        busMixer,
    } = {})
    {
        super();
        this._context = context ?? null;
        this._loadBuffer = loadBuffer ?? null;
        this._isLoop = isLoop ?? (() => false);
        this._hasEventStops = hasEventStops ?? (() => false);
        this._hasSfxEvent = hasSfxEvent ?? null;
        this._resolveSfxProgram = resolveSfxProgram ?? null;
        this._continueSfxProgram = continueSfxProgram ?? null;
        this._prepareSfxProgram = prepareSfxProgram ?? null;
        this._stateTransitionCatalog = IndexStateTransitionCatalog(
            stateTransitions,
        );
        this._distanceScale = Number(distanceScale) || 1;
        this._applyRTPC = applyRTPC ?? null;
        this._busRtpcCatalog = indexBusRtpcCatalog(busRtpcs);
        this._busStateCatalog = indexBusStateCatalog(busStates);
        this._busDuckingController = busDuckingController ?? null;
        this._busEffectCatalog = indexBusEffectCatalog(busEffects);
        this._wwiseDynamics = normalizeWwiseDynamicsMode(wwiseDynamics);
        this._wwiseDistortion = normalizeWwiseDistortionMode(
            wwiseDistortion,
        );
        this._wwiseModulation = normalizeWwiseModulationMode(
            wwiseModulation,
        );
        this._wwiseReverb = normalizeWwiseReverbMode(wwiseReverb);
        this._wwiseRoomVerb = normalizeWwiseRoomVerbMode(wwiseRoomVerb);
        this._wwiseMeterFeedback = normalizeWwiseMeterFeedbackMode(
            wwiseMeterFeedback,
        );
        this._wwiseObstructionOcclusion =
            normalizeWwiseObstructionOcclusionMode(
                wwiseObstructionOcclusion,
            );
        this._busGraphRuntime = busGraphRuntime ?? null;
        this._busMixer = busMixer ?? null;
        this._musicEngine = musicEngine ?? null;
    }

    /**
     * Returns the mix bus new output chains should connect into (music engine, meters).
     *
     * @returns {GainNode} The master gain.
     */
    get masterGain()
    {
        return this._masterGain;
    }

    /**
     * Returns the effect-only bus feeding the master output.
     *
     * @returns {GainNode} The effect gain.
     */
    get sfxGain()
    {
        return this._sfxGain;
    }

    /**
     * Sets the effect-bus volume (0..1); music is unaffected.
     *
     * @param {number} value Volume, clamped to 0..1.
     */
    SetSfxVolume(value)
    {
        const volume = Math.max(0, Math.min(1, Number(value) || 0));

        SetAudioParam(this._sfxGain.gain, volume, this._context);
        if (this._busMixer !== null) this._busMixer.SetCategoryVolume("sfx", volume);
    }

    /**
     * Attaches the system-owned shared Bus mixer before any voices realize.
     *
     * @param {CjsSharedBusMixer|null} mixer The mixer, or null for none.
     */
    SetBusMixer(mixer)
    {
        this._busMixer = mixer ?? null;
    }

    /**
     * Returns the currently attached built-in or application music engine.
     *
     * @returns {object|null} The music engine, or null.
     */
    get musicEngine()
    {
        return this._musicEngine;
    }

    /**
     * Attaches the music engine late: the engine needs the master gain, which needs the context.
     *
     * @param {object|null} engine The music engine, or null for none.
     */
    set musicEngine(engine)
    {
        this.SetMusicEngine(engine);
    }

    /**
     * Replaces the music engine without leaving voices owned by the previous
     * engine in backend bookkeeping. Disposal remains the composition root's
     * responsibility so an injected engine can choose its own lifecycle.
     *
     * @param {object|null} engine The new music engine, or null for none.
     */
    SetMusicEngine(engine)
    {
        const next = engine ?? null;
        if (next === this._musicEngine)
        {
            return;
        }
        const previous = this._musicEngine;
        for (const [playingID, record] of [ ...this._playing ])
        {
            if (record.music && record.musicEngine === previous)
            {
                previous.ExecuteAction("stop", playingID, 0);
                this._FinishMusicPlaying(playingID);
            }
        }
        this._musicEngine = next;
    }

    /**
     * Initializes WebAudio engine nodes when the native manager starts the engine.
     * Construction only retains inputs; the host owns the AudioContext.
     * @returns {boolean} Whether engine nodes are initialized.
     */
    Init()
    {
        if (this._initialized) return true;
        if (!this._context) return false;
        if (this._busDuckingController !== null)
        {
            this._unsubscribeBusDucking = this._busDuckingController.Subscribe(
                () => this._RefreshBusDucking(),
            );
        }

        this._masterGain = this._context.createGain();
        // Safety limiter: many concurrent one-shots (weapon volleys) sum
        // well past 0 dBFS and hard-clip audibly without it. Wwise
        // projects carry a master-bus limiter for the same reason.
        // It is a browser workaround, not an authored Wwise effect, and
        // sits downstream of any admitted authored dynamics stage.
        const limiter = this._limiter = this._context.createDynamicsCompressor();
        limiter.threshold.value = -6;
        limiter.knee.value = 6;
        limiter.ratio.value = 12;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.25;
        this._masterGain.connect(limiter);
        limiter.connect(this._context.destination);
        // SFX bus: every emitter chain routes through it so effect volume
        // is controllable independently of music (which feeds the master
        // gain directly through the music engine's own output gain).
        this._sfxGain = this._context.createGain();
        this._sfxGain.connect(this._masterGain);
        this._initialized = true;
        return true;
    }

    /**
     * Reports whether engine node initialization completed.
     * @returns {boolean} Whether engine node initialization completed.
     */
    IsInitialized()
    {
        return this._initialized;
    }

    /**
     * Registers the legacy emitter chain and storage for lazy exact-route branches.
     *
     * @param {number} gameObjID Game object.
     */
    RegisterGameObj(gameObjID)
    {
        if (!this._context || this._emitterNodes.has(gameObjID))
        {
            return;
        }
        const panner = this._context.createPanner();
        panner.panningModel = "HRTF";
        panner.distanceModel = "inverse";
        panner.rolloffFactor = 0;
        const gain = this._context.createGain();
        gain.connect(panner);
        // Per-emitter level tap (post-panner, so it reflects what is
        // actually heard incl. distance attenuation).
        const analyser = this._context.createAnalyser();
        analyser.fftSize = 256;
        analyser.connect(this._sfxGain);
        const destination = analyser;
        const obstructionOcclusionStage =
            createWwiseObstructionOcclusionStage(
                this._context,
                destination,
                this._wwiseObstructionOcclusion,
            );

        panner.connect(obstructionOcclusionStage === null
            ? destination
            : obstructionOcclusionStage.input);
        this._emitterNodes.set(gameObjID, {
            gain,
            flatGain: null,
            panner,
            analyser,
            obstruction: 0,
            occlusion: 0,
            obstructionOcclusionStage,
            routeBranches: new Map(),
            front: null,
            position: null,
            scalingFactor: 1,
            voiceHighPasses: new Map(this._globalVoiceHighPasses),
            voiceLowPasses: new Map(this._globalVoiceLowPasses),
            voicePitches: new Map(),
            voiceVolumes: new Map(),
            busVoiceVolumes: new Map(),
            busVolumes: new Map(this._globalBusVolumes),
            // The RTPC values and transitions its voices keep once the object is unregistered.
            retiredRtpcValues: null,
            retiredRtpcTransitions: null,
        });
    }

    /**
     * Logically unregisters an emitter while allowing already-posted sounds to
     * finish on their retired node generation, matching Wwise.
     *
     * @param {number} gameObjID Game object.
     */
    UnregisterGameObj(gameObjID)
    {
        const nodes = this._emitterNodes.get(gameObjID);
        if (nodes)
        {
            nodes.retiredRtpcValues = new Map(
                this._objectRtpcValues.get(gameObjID) ?? [],
            );
            nodes.retiredRtpcTransitions = new Map();
            for (const transition of this._rtpcTransitions.values())
            {
                if (transition.scope === "game-object"
                    && String(transition.gameObjID)
                        === String(gameObjID))
                {
                    nodes.retiredRtpcTransitions.set(
                        transition.name,
                        { ...transition },
                    );
                }
            }
            this._emitterNodes.delete(gameObjID);
            this._ReleaseRetiredEmitterNodes(gameObjID, nodes);
        }
        this._CancelObjectRtpcTransitions(gameObjID);
        this._objectRtpcValues.delete(gameObjID);
        this._objectSwitchValues.delete(gameObjID);
    }

    /** Whether the spatial-geometry warning has been logged for this backend. */
    _spatialGeometryWarned = false;

    /**
     * Initializes Wwise Spatial Audio for geometry (`AK::SpatialAudio::Init`,
     * reached from AudManager::InitSpatialAudioGeometry, AudManager.cpp:448-466).
     *
     * Not implemented: spatial-audio geometry is not ported. Reports failure,
     * as a failed
     * `AK::SpatialAudio::Init` does, so the manager treats geometry as
     * unavailable.
     *
     * @notImplemented Wwise spatial-audio geometry is not ported to WebAudio
     * @param {object} _settings - AkSpatialAudioInitSettings values.
     * @returns {boolean} Always false.
     */
    InitSpatialAudioGeometry(_settings)
    {
        this._WarnSpatialGeometryNotPorted();
        return false;
    }

    /**
     * Registers a geometry set (`AK::SpatialAudio::SetGeometry`,
     * AudGeometry.cpp:76-118). Not implemented: spatial-audio geometry is not
     * ported.
     *
     * @notImplemented Wwise spatial-audio geometry is not ported to WebAudio
     * @param {number} _geometrySetId - AkGeometrySetID.
     * @param {object} _params - AkGeometryParams values.
     * @returns {boolean} Always false: the set is not registered.
     */
    SetGeometry(_geometrySetId, _params)
    {
        this._WarnSpatialGeometryNotPorted();
        return false;
    }

    /**
     * Places an instance of a geometry set (`AK::SpatialAudio::SetGeometryInstance`,
     * AudGeometry.cpp:127, :151). Not implemented: spatial-audio geometry is not
     * ported.
     *
     * @notImplemented Wwise spatial-audio geometry is not ported to WebAudio
     * @param {number} _geometryInstanceId - AkGeometryInstanceID.
     * @param {object} _params - AkGeometryInstanceParams values.
     * @returns {boolean} Always false: the instance is not placed.
     */
    SetGeometryInstance(_geometryInstanceId, _params)
    {
        this._WarnSpatialGeometryNotPorted();
        return false;
    }

    /**
     * Removes a geometry set (`AK::SpatialAudio::RemoveGeometry`,
     * AudGeometry.cpp:160-175). Not implemented: spatial-audio geometry is not
     * ported. Nothing was
     * registered, so there is nothing to remove.
     *
     * @notImplemented Wwise spatial-audio geometry is not ported to WebAudio
     * @param {number} _geometrySetId - AkGeometrySetID.
     */
    RemoveGeometry(_geometrySetId)
    {
        this._WarnSpatialGeometryNotPorted();
    }

    /**
     * Removes a geometry instance (`AK::SpatialAudio::RemoveGeometryInstance`,
     * AudGeometry.cpp:170). Not implemented: spatial-audio geometry is not
     * ported.
     *
     * @notImplemented Wwise spatial-audio geometry is not ported to WebAudio
     * @param {number} _geometryInstanceId - AkGeometryInstanceID.
     */
    RemoveGeometryInstance(_geometryInstanceId)
    {
        this._WarnSpatialGeometryNotPorted();
    }

    /**
     * Logs, once per backend, that spatial-audio geometry is not ported.
     */
    _WarnSpatialGeometryNotPorted()
    {
        if (this._spatialGeometryWarned) return;
        this._spatialGeometryWarned = true;
        CcpLog.CCP_LOGWARN_CH(
            CcpLog.GetModuleChannel("audio"),
            "%s",
            "CjsWebAudioSoundEngine: spatial-audio geometry is not ported yet; geometry is ignored"
        );
    }

    /**
     * Permanently releases an emitter and every loaded or pending sound it owns.
     *
     * @param {number} gameObjID Game object.
     */
    ReleaseGameObj(gameObjID)
    {
        this._CancelObjectRtpcTransitions(gameObjID);
        for (const [playingID, record] of [ ...this._playing ])
        {
            if (record.gameObjID !== gameObjID)
            {
                continue;
            }
            record.stopped = true;
            if (record.music)
            {
                record.musicEngine.ExecuteAction("stop", playingID, 0);
            }
            for (const voice of record.voices)
            {
                if (voice.source)
                {
                    voice.source.onended = null;
                    voice.source.stop(this._context.currentTime);
                }
            }
            this._FinishPlaying(playingID);
        }
        const nodes = this._emitterNodes.get(gameObjID);
        if (nodes)
        {
            this._emitterNodes.delete(gameObjID);
            this._DisconnectEmitterNodes(nodes);
        }
        this._objectRtpcValues.delete(gameObjID);
        this._objectSwitchValues.delete(gameObjID);
    }

    /**
     * Cancels external completion delivery for this object's current records,
     * including pending media and music. Internal completion and cleanup continue;
     * playback and control state are unchanged and later posts deliver normally.
     * Already delivered callbacks and caller-queued work cannot be retracted.
     *
     * @param {number} gameObjID - Game object whose current callbacks are cancelled.
     * @returns {void}
     */
    CancelEventCallbackGameObject(gameObjID)
    {
        for (const record of this._playing.values())
        {
            if (record.gameObjID === gameObjID) record.callbacksCancelled = true;
        }
    }

    /**
     * Returns whether an installed authored program owns Stop execution.
     *
     * @param {string} eventName Event name.
     * @returns {boolean} Whether the backend owns the event's Stop execution.
     */
    HandlesEventStops(eventName)
    {
        return this._hasEventStops(String(eventName)) === true;
    }

    /**
     * Starts an event: allocates the playing id synchronously, starts when the media resolves.
     *
     * An event owned by both the music engine and the SFX program starts both
     * sides under one playing ID and completes after both have ended.
     *
     * @param {number} eventID Event.
     * @param {number} gameObjID Game object.
     * @param {number} [additionalFlags] AkCallbackType flags.
     * @param {object} [emitter] Receives `EventFinishedCallback(playingID)`.
     * @param {string} [eventName] Event name.
     * @returns {number} The playing ID, or 0 when nothing was posted.
     */
    PostEvent(eventID, gameObjID, additionalFlags, emitter, eventName)
    {
        this._CommitHeardCrossfadeTransactions();
        this._ProcessScheduledSfxActions();
        const music = this._musicEngine !== null
            && this._musicEngine.HandlesEvent(eventName);
        const sfx = this._hasSfxEvent
            ? this._hasSfxEvent(String(eventName)) === true
            : true;

        if (music && !sfx)
        {
            return this._PostMusicEvent(eventName, { gameObjID, emitter });
        }
        if (!sfx)
        {
            return 0;
        }
        const nodes = this._emitterNodes.get(gameObjID);
        if (!this._context || !this._loadBuffer || !nodes)
        {
            return 0;
        }
        const playingID = this._nextPlayingID++;
        const controller = new AbortController();
        const record = {
            playingID,
            eventID,
            gameObjID,
            emitter,
            callbacksCancelled: false,
            emitterNodes: nodes,
            eventName,
            controller,
            voices: [],
            sfx: true,
            sfxFinished: false,
            music,
            musicFinished: !music,
            musicEngine: music ? this._musicEngine : null,
            loaded: false,
            stopped: false,
            pendingBreak: false,
            pendingSeek: null,
            postContextTime: Number(this._context.currentTime) || 0,
            sfxProgram: false,
            programSlots: new Map(),
            pendingProgramActions: 0,
            planningProgram: false,
            loading: false,
            posting: true,
            sfxControls: null,
            onFinished: null,
        };
        this._playing.set(playingID, record);

        if (music)
        {
            this._StartMusicComponent(playingID, record);
        }

        const controls = this._CreateSfxControls(
            gameObjID,
            controller.signal,
            playingID,
            record,
        );
        record.sfxControls = controls;

        let resolvedProgram = null;

        try
        {
            if (this._resolveSfxProgram)
            {
                resolvedProgram = this._resolveSfxProgram(
                    eventID,
                    eventName,
                    controls,
                );
                if (resolvedProgram !== null
                    && resolvedProgram !== undefined)
                {
                    resolvedProgram = this._InstallSfxProgram(
                        playingID,
                        record,
                        resolvedProgram,
                    );
                }
            }
        }
        catch
        {
            record.loading = false;
            record.posting = false;
            Promise.resolve().then(() =>
                this._FinishSfxPlaying(playingID));
            return playingID;
        }

        record.posting = false;
        Promise.resolve().then(() =>
        {
            this._MaybeFinishSfxProgram(playingID, record);
            if (record.stopped
                || record.sfxFinished
                || !this._playing.has(playingID))
            {
                return null;
            }

            record.loading = true;
            return this._loadBuffer(
                eventID,
                eventName,
                controls,
                resolvedProgram,
            );
        }).then(result =>
        {
            record.loading = false;
            // Rendering may have paused while media was pending. Apply every
            // now-overdue Stop before a cancelled slot can become a voice.
            this._ProcessScheduledSfxActions();
            if (record.stopped || !this._playing.has(playingID))
            {
                this._FinishSfxPlaying(playingID);
                return;
            }
            if (!result)
            {
                const dormantSwitch = record.sfxProgram
                    && [ ...record.programSlots.values() ].some(slot =>
                        slot.advanceMode === "switch"
                        && slot.continuation
                        && !slot.broken);

                if (!dormantSwitch)
                {
                    this._FinishSfxPlaying(playingID);
                    return;
                }
                result = { voices: [] };
            }

            const descriptors = NormalizeVoiceDescriptors(
                result,
                () => !!this._isLoop(record.eventName),
            );

            const realizedSlots = new Set();
            const initialVoices = [];

            for (const descriptor of descriptors)
            {
                const slot = record.sfxProgram
                    ? record.programSlots.get(descriptor.programSlotId)
                    : null;

                if (record.sfxProgram
                    && (!slot
                        || (slot.advanceMode === "switch"
                            ? slot.generation !== 0
                            : !IsOverlappingAdvanceMode(slot.advanceMode)
                                && slot.state !== "pending"
                                && !(slot.continuation
                                    && slot.state === "voice"))))
                {
                    continue;
                }
                const batch = slot !== null
                    && IsOverlappingAdvanceMode(slot.advanceMode)
                    ? slot.batches.get(
                        String(descriptor.programBatchId ?? ""),
                    ) ?? slot.currentBatch
                    : null;
                // An overlapping slot keeps its selections per batch; an
                // event without a program has none.
                const owner = batch ?? slot;

                if ((slot !== null && slot.broken)
                    || (batch !== null && batch.state === "cancelled")
                    || (owner !== null && owner.cancelledSelectionKeys.has(
                        ProgramSelectionKey(descriptor),
                    )))
                {
                    continue;
                }
                const candidateSelections = owner === null
                    ? []
                    : owner.selections;
                const selectionMetadata = candidateSelections.find(
                    selection => ProgramSelectionKey(selection)
                        === ProgramSelectionKey(descriptor),
                ) ?? (candidateSelections.length === 1
                    ? candidateSelections[0]
                    : null);

                if (record.sfxProgram && !selectionMetadata)
                {
                    continue;
                }

                const voice = this._CreateVoice(
                    selectionMetadata
                        ? {
                            ...descriptor,
                            actionIndex: selectionMetadata.actionIndex,
                            leafIndex: selectionMetadata.leafIndex,
                            actionTime: selectionMetadata.actionTime,
                            busRouteNodeId:
                                selectionMetadata.busRouteNodeId,
                            matchIds: selectionMetadata.matchIds,
                            busPathIds: selectionMetadata.busPathIds,
                            authoredBusVolumeDb:
                                selectionMetadata.authoredBusVolumeDb,
                            authoredBusMakeUpGainDb:
                                selectionMetadata.authoredBusMakeUpGainDb,
                            authoredOutputBusVolumeDb:
                                selectionMetadata.authoredOutputBusVolumeDb,
                            voiceLimitReservationId:
                                selectionMetadata.voiceLimitReservationId,
                            switchPath: selectionMetadata.switchPath,
                            switchFadeInMs:
                                selectionMetadata.switchFadeInMs,
                            ...(slot.advanceMode === "crossfade"
                                ? {
                                    crossfadeMode:
                                        slot.crossfadeMode,
                                }
                                : {}),
                        }
                        : descriptor,
                    nodes,
                    record.gameObjID,
                );

                record.voices.push(voice);
                initialVoices.push(voice);
                if (slot)
                {
                    slot.state = slot.advanceMode === "switch"
                        ? "active"
                        : "voice";
                    slot.voice = voice;
                    slot.voices.add(voice);
                    voice.programSlotId = slot.id;
                    if (slot.advanceMode === "switch")
                    {
                        voice.switchGeneration = slot.switchGeneration;
                    }
                    if (IsOverlappingAdvanceMode(slot.advanceMode))
                    {
                        if (batch)
                        {
                            voice.programBatchId = batch.id;
                            batch.voices.add(voice);
                            batch.state = "voice";
                        }
                    }
                    ApplySlotPauseDepth(voice, slot);
                    realizedSlots.add(slot.id);
                }
            }
            for (const slot of record.programSlots.values())
            {
                if (!IsOverlappingAdvanceMode(slot.advanceMode))
                {
                    continue;
                }
                for (const batch of slot.batches.values())
                {
                    if (batch.state === "pending")
                    {
                        batch.state = "ended";
                    }
                }
                const initialBatch = [ ...slot.batches.values() ][0];
                const realizedKeys = new Set(
                    [ ...initialBatch.voices ].map(
                        ProgramSelectionKey,
                    ),
                );
                const missingInitialSelection =
                    initialBatch.selections.some(selection =>
                        !initialBatch.cancelledSelectionKeys.has(
                            ProgramSelectionKey(selection),
                        )
                        && !realizedKeys.has(
                            ProgramSelectionKey(selection),
                        ));

                if (missingInitialSelection)
                {
                    this._FailOverlappingSlot(slot);
                }
                this._UpdateOverlappingSlotState(slot);
            }
            record.loaded = true;
            if (record.sfxProgram)
            {
                for (const slot of record.programSlots.values())
                {
                    if (slot.state !== "pending"
                        || realizedSlots.has(slot.id))
                    {
                        continue;
                    }
                    if (slot.continuation)
                    {
                        if (slot.advanceMode === "switch")
                        {
                            slot.state = "active";
                        }
                        else
                        {
                            this._AdvanceSfxProgramSlot(
                                playingID,
                                record,
                                slot,
                                Number(this._context.currentTime) || 0,
                            );
                        }
                    }
                    else
                    {
                        slot.state = "ended";
                    }
                }
            }

            if (!record.voices.length)
            {
                if (record.sfxProgram)
                {
                    for (const slot of record.programSlots.values())
                    {
                        if (IsOverlappingAdvanceMode(slot.advanceMode))
                        {
                            this._UpdateOverlappingSlotState(slot);
                        }
                    }
                    this._MaybeFinishSfxProgram(playingID, record);
                }
                else
                {
                    this._FinishSfxPlaying(playingID);
                }
                return;
            }

            this._StartVoices(
                playingID,
                record,
                initialVoices,
            );
        }).catch(() =>
        {
            record.loading = false;
            const dormantSwitch = record.sfxProgram
                && [ ...record.programSlots.values() ].some(slot =>
                    slot.advanceMode === "switch"
                    && slot.continuation
                    && !slot.broken);

            if (dormantSwitch
                && !record.stopped
                && this._playing.get(playingID) === record)
            {
                record.loaded = true;
                for (const slot of record.programSlots.values())
                {
                    if (slot.advanceMode === "switch"
                        && slot.continuation
                        && !slot.broken)
                    {
                        slot.state = "active";
                    }
                    else if (slot.state === "pending")
                    {
                        slot.state = "ended";
                    }
                }
                this._MaybeFinishSfxProgram(playingID, record);
                return;
            }
            this._FinishSfxPlaying(playingID);
        }).finally(() =>
        {
            this._ReleasePendingSfxVoiceLimitReservations(
                record,
                resolvedProgram,
            );
        });

        return playingID;
    }

    /**
     * Direct host-facing music route. This intentionally bypasses Carbon's
     * event catalog so injected music engines can own arbitrary event names.
     *
     * @param {string} eventName Event name.
     * @param {Function} [onFinished] Called with the playing ID when the event ends.
     * @returns {number} The playing ID, or 0 when the music engine does not handle the event.
     */
    PostMusicEvent(eventName, onFinished)
    {
        if (this._musicEngine === null
            || !this._musicEngine.HandlesEvent(eventName))
        {
            return 0;
        }
        return this._PostMusicEvent(eventName, {
            gameObjID: 3,
            emitter: null,
            onFinished: onFinished ?? null
        });
    }

    /**
     * Stops a direct or emitter-routed music event.
     *
     * @param {number} playingID Playing ID.
     * @param {number} [fadeOutDuration=1000] Fade in milliseconds.
     * @returns {boolean} Whether a music event was stopped.
     */
    StopMusicEvent(playingID, fadeOutDuration = 1000)
    {
        const record = this._playing.get(playingID);
        if (record === undefined || !record.music)
        {
            return false;
        }
        this.ExecuteActionOnPlayingID("stop", playingID, fadeOutDuration);
        return true;
    }

    /**
     * AK::SoundEngine::ExecuteActionOnPlayingID for the actions Carbon issues (AudGameObjResource.h:164-168): stop
     * ("stop") fades then halts; break ("break") lets non-loops finish, halts loops at the fade.
     *
     * @adapted Stop and Break only, the actions Carbon issues; Wwise's pause and resume need a paused voice this backend does not hold
     * @param {string} action `"stop"` or `"break"`.
     * @param {number} playingID Playing ID.
     * @param {number} [fadeOutDuration=1000] Fade in milliseconds.
     */
    ExecuteActionOnPlayingID(action, playingID, fadeOutDuration = 1000)
    {
        this._CommitHeardCrossfadeTransactions();
        const record = this._playing.get(playingID);
        if (!record)
        {
            return;
        }
        if (record.music)
        {
            record.musicEngine.ExecuteAction(action, playingID, fadeOutDuration);
            if (!record.sfx)
            {
                return;
            }
        }
        if (action === "break")
        {
            this._BreakContinuousSlots(record);
        }
        if (action === "break" && !record.loaded)
        {
            // Authored SFX leaves may override the event-level loop flag.
            // Keep the pending record until its descriptors resolve, then
            // discard only looping leaves and let one-shots play out.
            record.pendingBreak = true;
            return;
        }
        const breaking = action === "break";

        if (!breaking)
        {
            record.stopped = true;
            for (const slot of record.programSlots.values())
            {
                if (!slot.continuation)
                {
                    continue;
                }
                slot.continuation = null;
                slot.broken = true;
                slot.generation++;
                this._AbortSfxProgramSlot(record, slot);
                for (const batch of slot.batches.values())
                {
                    if (batch.state === "loading"
                        || batch.state === "pending")
                    {
                        batch.state = "cancelled";
                        this._AbortSfxProgramBatch(record, batch);
                    }
                }
                if (slot.state === "pending"
                    || slot.state === "loading")
                {
                    slot.state = "cancelled";
                }
            }
            record.pendingProgramActions = 0;
            this._scheduledSfxActions = this._scheduledSfxActions
                .filter(value => value.ownerPlayingID !== playingID);
        }
        const active = record.voices.filter(voice =>
            voice.source
            && !voice.ended
            && (!breaking
                || (!this._IsContinuousProgramVoice(record, voice)
                    && (voice.loop || voice.playCount > 1))));

        if (active.length)
        {
            // An explicit 0 means an immediate stop; only a missing/invalid
            // duration falls back to the default fade.
            const ms = Number(fadeOutDuration);
            const seconds = Number.isFinite(ms) ? Math.max(0, ms) / 1000 : DEFAULT_FADE_SECONDS;
            const actionTime = this._context.currentTime;

            for (const voice of active)
            {
                if (breaking && !voice.loop && voice.playCount > 1)
                {
                    voice.stopping = true;
                    voice.pausing = false;
                    voice.pauseContextTime = null;
                    voice.pauseSource = null;
                    const duration = Number(voice.buffer.duration);
                    const rate = voice.playbackRate;

                    if (Number.isFinite(duration)
                        && duration > 0
                        && Number.isFinite(rate)
                        && rate > 0)
                    {
                        const now = actionTime;
                        const elapsed = voice.offsetSeconds
                            + Math.max(
                                0,
                                now - voice.positionAnchorContextTime,
                            ) * rate;
                        const position = elapsed % duration;
                        const remaining = position === 0 && elapsed > 0
                            ? duration
                            : duration - position;
                        const boundaryBase = Math.max(
                            now,
                            voice.startContextTime,
                        );
                        const boundary = boundaryBase + remaining / rate;
                        const stopAt = voice.scheduledEndContextTime === null
                            ? boundary
                            : Math.max(
                                now,
                                Math.min(
                                    boundary,
                                    voice.scheduledEndContextTime,
                                ),
                            );

                        voice.source.stop(stopAt);
                        continue;
                    }
                }
                voice.stopping = true;
                voice.pausing = false;
                voice.pauseContextTime = null;
                voice.pauseSource = null;
                if (voice.startContextTime > actionTime)
                {
                    voice.cancelledBeforeStart = true;
                    this._EndVoiceDucking(voice, actionTime, true);
                    CjsAudioParamSchedule.holdAudioParam(voice.stopGain.gain, actionTime, 0);
                    voice.source.stop(actionTime);
                    continue;
                }
                this._HoldVoiceTransitionFade(voice, actionTime);
                this._HoldVoiceFade(voice, actionTime);
                if (seconds > 0)
                {
                    const param = voice.stopGain.gain;

                    CjsAudioParamSchedule.holdAudioParam(param, actionTime);
                    param.linearRampToValueAtTime(0, actionTime + seconds);
                }
                else
                {
                    CjsAudioParamSchedule.holdAudioParam(voice.stopGain.gain, actionTime, 0);
                }
                const fadeStopTime = actionTime + seconds;
                const sourceStopTime =
                    voice.scheduledEndContextTime === null
                        ? fadeStopTime
                        : Math.max(
                            actionTime,
                            Math.min(
                                fadeStopTime,
                                voice.scheduledEndContextTime,
                            ),
                        );

                voice.source.stop(sourceStopTime);
            }
        }
        else if (!breaking)
        {
            this._FinishSfxPlaying(playingID);
        }
        if (breaking)
        {
            this._MaybeFinishSfxProgram(playingID, record);
        }
    }

    /**
     * Maps emitter placement to the panner. WebAudio is right-handed like Carbon's scene; Wwise's RH->LH flip does not
     * apply.
     *
     * @param {number} gameObjID Game object.
     * @param {vec3} front Forward direction.
     * @param {vec3} top Up direction.
     * @param {vec3} position Position.
     */
    SetPosition(gameObjID, front, top, position)
    {
        const nodes = this._emitterNodes.get(gameObjID);

        if (nodes)
        {
            const smooth = nodes.position !== null;

            nodes.front = [ ...front ];
            nodes.position = [ ...position ];
            SetPannerPose(
                nodes.panner,
                nodes.front,
                nodes.position,
                this._distanceScale,
                this._context,
                smooth,
            );
            for (const modes of nodes.routeBranches.values())
            {
                const branch = modes.get(true);

                if (branch)
                {
                    SetPannerPose(
                        branch.panner,
                        nodes.front,
                        nodes.position,
                        this._distanceScale,
                        this._context,
                        smooth,
                    );
                }
            }
            this._RefreshDistanceGains(nodes, smooth);
        }
    }

    /**
     * Returns the current source play position in milliseconds; -1 when invalid or finished.
     *
     * @param {number} playingID Playing ID.
     * @returns {number} Milliseconds, or -1.
     */
    GetSourcePlayPosition(playingID)
    {
        const record = this._playing.get(playingID);
        if (!record || record.stopped)
        {
            return -1;
        }
        if (record.music && !record.sfx)
        {
            return record.musicEngine.GetSourcePlayPosition(playingID);
        }
        const voice = record.voices.find(value =>
            !value.ended
            && (value.source || value.paused || value.pausing));

        if (!voice || voice.startContextTime === null)
        {
            return 0;
        }
        const silenceDuration = Number(voice.silenceDurationSeconds);
        if (Number.isFinite(silenceDuration)
            && silenceDuration > 0
            && voice.repeatRemainingSeconds !== null)
        {
            let remaining = Math.max(
                0,
                Number(voice.repeatRemainingSeconds) || 0,
            );

            if (!voice.paused
                && voice.repeatAnchorContextTime !== null)
            {
                const from = Number(voice.repeatAnchorContextTime);
                const to = Number(this._context.currentTime);
                const elapsed = to > from
                    ? UsesVoicePitchAutomation(voice)
                        ? IntegrateVoicePitchPlaybackRate(voice, from, to)
                        : (to - from) * voice.playbackRate
                    : 0;

                remaining = Math.max(0, remaining - elapsed);
            }
            return Math.max(0, Math.round(
                Math.min(
                    silenceDuration,
                    silenceDuration - remaining,
                ) * 1000,
            ));
        }
        let seconds = voice.offsetSeconds;

        if (!voice.paused
            && voice.positionAnchorContextTime !== null)
        {
            const from = Number(voice.positionAnchorContextTime);
            const to = Number(this._context.currentTime);

            seconds += UsesVoicePitchAutomation(voice)
                ? IntegrateVoicePitchPlaybackRate(voice, from, to)
                : Math.max(0, to - from) * voice.playbackRate;
        }
        const duration = Number(voice.buffer.duration);
        if (Number.isFinite(duration) && duration > 0)
        {
            seconds = ((voice.source !== null && voice.source.loop)
                || voice.loop
                || voice.playCount > 1)
                ? seconds % duration
                : Math.min(seconds, duration);
        }
        return Math.max(0, Math.round(seconds * 1000));
    }

    /**
     * Seeks one playing source by normalized duration.
     *
     * @param {number} playingID Playing ID.
     * @param {number} percentToSeek Position as a fraction of the duration.
     * @returns {boolean} Whether the seek applied.
     */
    SeekOnEventPercent(playingID, percentToSeek)
    {
        const value = Number(percentToSeek);
        if (!Number.isFinite(value) || value < 0)
        {
            return false;
        }
        return this._Seek(playingID, { kind: "percent", value });
    }

    /**
     * Seeks one playing source by elapsed milliseconds.
     *
     * @param {number} playingID Playing ID.
     * @param {number} msToSeek Position in milliseconds.
     * @returns {boolean} Whether the seek applied.
     */
    SeekOnEventMs(playingID, msToSeek)
    {
        const value = Number(msToSeek);
        if (!Number.isFinite(value) || value < 0)
        {
            return false;
        }
        return this._Seek(playingID, { kind: "ms", value });
    }

    /**
     * Maps the listener pose to context.listener.
     *
     * @param {number} gameObjID Listener game object; unused.
     * @param {vec3} front Forward direction.
     * @param {vec3} top Up direction.
     * @param {vec3} position Position.
     * @returns {boolean} Whether the pose was applied: false when the context has no listener.
     */
    SetListenerPosition(gameObjID, front, top, position)
    {
        const { listener } = this._context;
        if (listener)
        {
            const smooth = this._listenerPoseInitialized;

            this._listenerPosition = [ ...position ];

            const set = (param, value) => SetSpatialAudioParam(
                param,
                value,
                this._context,
                smooth,
            );

            set(listener.positionX, position[0] * this._distanceScale);
            set(listener.positionY, position[1] * this._distanceScale);
            set(listener.positionZ, position[2] * this._distanceScale);
            set(listener.forwardX, front[0]);
            set(listener.forwardY, front[1]);
            set(listener.forwardZ, front[2]);
            set(listener.upX, top[0]);
            set(listener.upY, top[1]);
            set(listener.upZ, top[2]);
            this._listenerPoseInitialized = true;
            this._RefreshDistanceGains(null, smooth);
            return true;
        }
        return false;
    }

    /**
     * Maps attenuation scaling to panner distance scaling.
     *
     * @param {number} gameObjID Game object.
     * @param {number} value Scaling factor; must be finite and positive.
     * @returns {boolean} Whether the emitter is registered and the factor applied.
     */
    SetScalingFactor(gameObjID, value)
    {
        const numeric = Number(value);
        if (!Number.isFinite(numeric) || numeric <= 0)
        {
            return false;
        }
        const nodes = this._emitterNodes.get(gameObjID);
        if (!nodes)
        {
            return false;
        }
        nodes.scalingFactor = numeric;
        SetPannerScalingFactor(nodes.panner, numeric);
        for (const modes of nodes.routeBranches.values())
        {
            const spatial = modes.get(true);

            if (spatial !== undefined) SetPannerScalingFactor(spatial.panner, numeric);
        }
        this._RefreshDistanceGains(nodes, true);
        return true;
    }

    /**
     * Per-object RTPC store. Installed SFX gain curves update active voices;
     * applications may also inject applyRTPC for project-specific mappings
     * that are outside the portable SFX graph.
     *
     * @param {string} rtpcName RTPC name.
     * @param {number} value Value; must be finite.
     * @param {number} gameObjID Game object.
     * @returns {boolean} Whether the value was stored.
     */
    SetRTPCValue(rtpcName, value, gameObjID)
    {
        const name = String(rtpcName);
        const numeric = Number(value);
        if (!Number.isFinite(numeric))
        {
            return false;
        }
        this._deferSfxControlRefresh = true;
        let result;

        try
        {
            this._ProcessScheduledSfxActions();
            this._AdvanceRtpcVoices(
                "game-object",
                gameObjID,
                this._context.currentTime,
                name,
            );
            this._CancelRtpcTransition("game-object", name, gameObjID);
            result = this._WriteObjectRtpcValue(
                name,
                numeric,
                gameObjID,
            );
        }
        finally
        {
            this._deferSfxControlRefresh = false;
        }
        // Processing overdue actions above may have changed global RTPCs or
        // another emitter. Flush every held refresh before returning.
        this._FlushDeferredSfxControlRefresh();
        return result;
    }

    /**
     * Returns a per-object RTPC value for adapters, diagnostics, and tests.
     *
     * @param {string} rtpcName RTPC name.
     * @param {number} gameObjID Game object.
     * @returns {number|undefined} The current value, or undefined when never set.
     */
    GetRTPCValue(rtpcName, gameObjID)
    {
        const name = String(rtpcName);

        return this._ReadRtpcValue(
            "game-object",
            name,
            gameObjID,
            this._context.currentTime,
        );
    }

    /**
     * Per-object switch store. Only the fixed music object steers the built-in
     * global music tree; ordinary scene emitters remain isolated.
     *
     * @param {string} switchGroup Switch group name.
     * @param {string} switchState Switch state name.
     * @param {number} gameObjID Game object.
     */
    SetSwitch(switchGroup, switchState, gameObjID)
    {
        const group = String(switchGroup);
        const state = String(switchState);
        let values = this._objectSwitchValues.get(gameObjID);
        if (!values)
        {
            values = new Map();
            this._objectSwitchValues.set(gameObjID, values);
        }
        const changed = values.get(group) !== state;

        values.set(group, state);
        if (changed)
        {
            this._AdvanceContinuousSwitchSlots(
                "switch",
                group,
                gameObjID,
            );
        }
        if (gameObjID === 3)
        {
            if (this._musicEngine !== null) this._musicEngine.SetSwitch(group, state, gameObjID);
        }
    }

    /**
     * Returns a per-object switch value for adapters, diagnostics, and tests.
     *
     * @param {string} switchGroup Switch group name.
     * @param {number} gameObjID Game object.
     * @returns {string|undefined} The switch state, or undefined when never set.
     */
    GetSwitchValue(switchGroup, gameObjID)
    {
        const values = this._objectSwitchValues.get(gameObjID);

        return values === undefined ? undefined : values.get(String(switchGroup));
    }

    /**
     * Global RTPC store (feeds GetGlobalRTPCValue / monitored parameters).
     * Carbon's volume control groups are RTPCs (menu_main_master_level,
     * menu_main_music_level, ... - all 0..1 user settings); the known volume
     * levels are applied through authored Bus Volume curves when present,
     * with legacy master/music fallbacks for older library documents.
     *
     * @param {string} rtpcName RTPC name.
     * @param {number} value Value; must be finite.
     * @returns {boolean} Whether the value was stored.
     */
    SetGlobalRTPCValue(rtpcName, value)
    {
        const name = String(rtpcName);
        const numeric = Number(value);
        if (!Number.isFinite(numeric))
        {
            return false;
        }
        this._deferSfxControlRefresh = true;
        let result;

        try
        {
            this._ProcessScheduledSfxActions();
            this._AdvanceRtpcVoices(
                "global",
                undefined,
                this._context.currentTime,
            );
            this._CancelRtpcTransition("global", name);
            result = this._WriteGlobalRtpcValue(name, numeric);
        }
        finally
        {
            this._deferSfxControlRefresh = false;
        }
        this._FlushDeferredSfxControlRefresh();
        return result;
    }

    /**
     * Sets a global state group, which feeds authored SFX and music tree arguments.
     *
     * @param {string} stateGroup State group name.
     * @param {string} stateName State name.
     */
    SetGlobalState(stateGroup, stateName)
    {
        const catalogGroup = this._stateTransitionCatalog.get(
            NormalizeStateIdentity(stateGroup),
        );
        const group = CanonicalStateGroup(catalogGroup, stateGroup);
        const state = CanonicalStateValue(catalogGroup, stateName);
        const previous = this._globalStateValues.get(group);
        const changed = previous !== state;

        if (changed)
        {
            const now = this._context.currentTime;

            // Pitch is a transport control. Capture elapsed media under the
            // old State-property blend before rebasing an interrupted change.
            this._AdvanceRtpcVoices("global", undefined, now);
            const fromWeights = this._ReadStatePropertyWeights(group, now);
            const duration = this._StateTransitionDuration(
                group,
                previous,
                state,
            ) / 1000;

            if (duration > 0
                && !StateWeightsEqualTarget(fromWeights, state))
            {
                this._statePropertyTransitions.set(
                    NormalizeStateIdentity(group),
                    {
                        fromWeights,
                        toState: state,
                        startTime: now,
                        duration,
                    },
                );
            }
            else
            {
                this._statePropertyTransitions.delete(
                    NormalizeStateIdentity(group),
                );
            }
        }
        this._globalStateValues.set(group, state);
        this._stateRevision++;
        const transition = this._statePropertyTransitions.get(
            NormalizeStateIdentity(group),
        );

        this._RefreshSfxControls(
            null,
            transition
                ? transition.startTime + transition.duration
                : null,
        );
        if (changed)
        {
            this._AdvanceContinuousSwitchSlots("state", group);
        }
        if (this._musicEngine !== null)
        {
            this._musicEngine.SetState(stateGroup, stateName);
            this._musicEngine.RefreshBusStates();
        }
    }

    /**
     * Returns a global state for authored SFX selection.
     *
     * @param {string} stateGroup State group name.
     * @returns {string|null|undefined} The state, or undefined when never set.
     */
    GetGlobalState(stateGroup)
    {
        const catalogGroup = this._stateTransitionCatalog.get(
            NormalizeStateIdentity(stateGroup),
        );

        return this._globalStateValues.get(
            CanonicalStateGroup(catalogGroup, stateGroup),
        );
    }

    /**
     * Returns the current weighted property mix for one global State group.
     *
     * @param {string} stateGroup State group name.
     * @param {number} [at] Context time to read at, in seconds; the current time when omitted.
     * @returns {Array<{state: string, weight: number}>} The states and their weights; empty when the group has no
     *   state.
     */
    GetGlobalStatePropertyWeights(stateGroup, at = undefined)
    {
        return this._ReadStatePropertyWeights(
            stateGroup,
            at === undefined
                ? this._context.currentTime
                : Number(at) || 0,
        );
    }

    /**
     * Returns future global State-property transition boundaries.
     *
     * @param {number} [from] Context time to look from, in seconds; the current time when omitted.
     * @returns {number[]} The boundary times, ascending and without duplicates.
     */
    GetGlobalStateTransitionBoundaries(from = undefined)
    {
        const now = from === undefined
            ? this._context.currentTime
            : Number(from) || 0;
        const result = [];

        for (const transition of this._statePropertyTransitions.values())
        {
            const start = Number(transition.startTime);
            const end = start + Math.max(0, Number(transition.duration) || 0);

            if (Number.isFinite(start) && start > now) result.push(start);
            if (Number.isFinite(end) && end > now) result.push(end);
        }
        return [ ...new Set(result) ].sort((left, right) => left - right);
    }

    /**
     * Returns the current weighted State-property mix for one State group.
     *
     * @param {string} stateGroup State group name.
     * @param {number} at Context time to read at, in seconds.
     * @returns {Array<{state: string, weight: number}>} The states and their weights; empty when the group has no
     *   state.
     */
    _ReadStatePropertyWeights(stateGroup, at)
    {
        const group = String(stateGroup);
        const transition = this._statePropertyTransitions.get(
            NormalizeStateIdentity(group),
        );

        if (transition)
        {
            return EvaluateStatePropertyTransition(transition, at);
        }
        const state = this.GetGlobalState(group);

        return state === undefined || state === null
            ? []
            : [ { state, weight: 1 } ];
    }

    /**
     * Resolves one directed custom State duration, then the group default.
     *
     * @param {string} stateGroup State group name.
     * @param {string|null} fromState The current state, or null for the group's none state.
     * @param {string} toState The new state.
     * @returns {number} The transition duration in milliseconds; 0 for a group with no catalog entry.
     */
    _StateTransitionDuration(stateGroup, fromState, toState)
    {
        const group = this._stateTransitionCatalog.get(
            NormalizeStateIdentity(stateGroup),
        );

        if (!group)
        {
            return 0;
        }
        const custom = group.transitions.find(transition =>
            StateTransitionEndpointMatches(
                transition.from,
                transition.fromId,
                fromState ?? group.noneState,
            )
            && StateTransitionEndpointMatches(
                transition.to,
                transition.toId,
                toState,
            ));

        return custom === undefined
            ? group.defaultTransitionMs
            : custom.transitionMs;
    }

    /**
     * Returns a voice's Bus State properties at a context time. While no State transition runs they change only when
     * a State is set, so the voice keeps its last evaluation until the State revision moves.
     *
     * @param {object} voice The voice.
     * @param {number} at Context time, in seconds.
     * @returns {{gainDb: number, pitchCents: number, lowPass: number, highPass: number}} The properties; read them,
     *   do not keep the record.
     */
    _ReadVoiceBusState(voice, at)
    {
        if (this._statePropertyTransitions.size !== 0)
        {
            return evaluateBusStateProperties(
                this._busStateCatalog,
                voice.busPathIds,
                this._readStatePropertyWeights,
                at,
            );
        }
        if (voice.busStateRevision !== this._stateRevision)
        {
            voice.busState = evaluateBusStateProperties(
                this._busStateCatalog,
                voice.busPathIds,
                this._readStatePropertyWeights,
                at,
            );
            voice.busStateRevision = this._stateRevision;
        }
        return voice.busState;
    }

    /**
     * Collapses completed State-property blends onto their logical target.
     */
    _ProcessStatePropertyTransitions()
    {
        const now = this._context.currentTime;

        for (const [ key, transition ] of this._statePropertyTransitions)
        {
            if (transition.startTime + transition.duration <= now)
            {
                // Preserve pitch-controlled media position before discarding
                // the historical blend that the transport integrator reads.
                this._AdvanceRtpcVoices("global", undefined, now);
                this._statePropertyTransitions.delete(key);
            }
        }
    }

    /**
     * Returns a global RTPC value; the monitored-parameter query source.
     *
     * @param {string} rtpcName RTPC name.
     * @param {number} [at] Context time to read at, in seconds; the current time when omitted.
     * @returns {number|undefined} The value, or undefined when never set.
     */
    GetGlobalRTPCValue(rtpcName, at = undefined)
    {
        const name = String(rtpcName);

        return this._ReadRtpcValue(
            "global",
            name,
            undefined,
            at === undefined
                ? this._context.currentTime
                : Number(at) || 0,
        );
    }

    /**
     * Returns future global Game Parameter transition boundaries.
     *
     * @param {number} [from] Context time to look from, in seconds; the current time when omitted.
     * @returns {number[]} The boundary times, ascending and without duplicates.
     */
    GetGlobalRTPCTransitionBoundaries(from = undefined)
    {
        const now = from === undefined
            ? this._context.currentTime
            : Number(from) || 0;
        const result = [];

        for (const transition of this._rtpcTransitions.values())
        {
            if (transition.scope !== "global") continue;

            const start = Number(transition.startTime);
            const end = start + Math.max(0, Number(transition.duration) || 0);

            if (Number.isFinite(start) && start > now) result.push(start);
            if (Number.isFinite(end) && end > now) result.push(end);
        }
        return [ ...new Set(result) ].sort((left, right) => left - right);
    }

    /**
     * Banks are virtual on the catalog route: media resolves per event, so loads complete immediately.
     *
     * @param {string} name Bank name; unused.
     * @param {Function} callback Called with true.
     */
    LoadBank(name, callback)
    {
        callback(true);
    }

    /**
     * Unloads a bank virtually.
     *
     * @param {string} name Bank name; unused.
     * @param {Function} callback Called with no arguments.
     */
    UnloadBank(name, callback)
    {
        callback();
    }

    /**
     * Clears banks virtually; there is nothing to clear.
     */
    ClearBanks()
    {
    }

    /**
     * WebAudio renders continuously; the tick drives music-engine lookahead scheduling.
     */
    RenderAudio()
    {
        if (this._busDuckingController !== null)
        {
            this._busDuckingController.Prune(this._context.currentTime);
        }
        this._ProcessScheduledSfxActions();
        this._ProcessRtpcTransitions();
        this._ProcessStatePropertyTransitions();
        this._FinalizeDueSfxPauses();
        this._ProcessTriggerRateSlots();
        this._ProcessCrossfadeSlots();
        if (this._musicEngine !== null) this._musicEngine.Process();
    }

    /**
     * Issues due Trigger Rate children from the Web Audio clock.
     */
    _ProcessTriggerRateSlots()
    {
        const now = this._context.currentTime;

        for (const [ playingID, record ] of this._playing)
        {
            if (!record.sfxProgram || record.stopped)
            {
                continue;
            }
            for (const slot of record.programSlots.values())
            {
                if (slot.advanceMode !== "trigger-rate"
                    || slot.state === "ended"
                    || slot.state === "cancelled"
                    || !slot.continuation
                    || slot.broken
                    || slot.exhausted
                    || !Number.isFinite(slot.nextTriggerContextTime)
                    || slot.nextTriggerContextTime > now)
                {
                    continue;
                }
                const deadline = slot.nextTriggerContextTime;

                slot.nextTriggerContextTime = null;
                this._AdvanceSfxProgramSlot(
                    playingID,
                    record,
                    slot,
                    Math.max(deadline, now),
                );
                this._MaybeFinishSfxProgram(
                    playingID,
                    record,
                );
            }
        }
    }

    /**
     * Arms the next Trigger Rate deadline from this batch's first action.
     *
     * @param {object} slot The program slot.
     */
    _ArmTriggerRateSlot(slot)
    {
        if (slot.advanceMode !== "trigger-rate"
            || !slot.continuation
            || slot.completionBarrier
            || slot.broken
            || slot.exhausted)
        {
            slot.nextTriggerContextTime = null;
            return;
        }
        const actionTime = Number(slot.currentBatch.actionTime);

        slot.nextTriggerContextTime = actionTime
            + slot.transitionDelayMs / 1000;
    }

    /**
     * Promotes due Crossfade successors and begins one-batch lookahead.
     */
    _ProcessCrossfadeSlots()
    {
        const now = this._context.currentTime;

        for (const [ playingID, record ] of this._playing)
        {
            if (!record.sfxProgram || record.stopped)
            {
                continue;
            }
            for (const slot of record.programSlots.values())
            {
                if (slot.advanceMode !== "crossfade"
                    || slot.state === "ended"
                    || slot.state === "cancelled"
                    || slot.broken
                    || !slot.preparedBatch
                    || !Number.isFinite(slot.nextTriggerContextTime)
                    || slot.nextTriggerContextTime > now)
                {
                    continue;
                }

                const batch = slot.preparedBatch;

                this._SettleCrossfadeBatchTransaction(
                    batch,
                    now,
                );
                slot.currentBatch = batch;
                slot.preparedBatch = null;
                slot.nextTriggerContextTime = null;
                slot.continuation = batch.continuation;
                slot.exhausted = batch.exhausted;
                slot.completionBarrier = batch.completionBarrier;
                slot.transitionDelayMs = batch.transitionDelayMs;
                slot.crossfadeMode = batch.crossfadeMode;
                this._UpdateOverlappingSlotState(slot);
                if (this._MaybeAdvanceNestedCompletionBarrier(
                    playingID,
                    record,
                    slot,
                ))
                {
                    this._MaybeFinishSfxProgram(playingID, record);
                    continue;
                }

                if (!slot.exhausted
                    && slot.continuation
                    && !slot.completionBarrier
                    && batch.state !== "cancelled")
                {
                    this._PrepareCrossfadeSuccessor(
                        playingID,
                        record,
                        slot,
                    );
                }
                this._MaybeFinishSfxProgram(playingID, record);
            }
        }
    }

    /**
     * Returns the count of active playing IDs (introspection/tests).
     *
     * @returns {number} The count.
     */
    GetPlayingCount()
    {
        return this._playing.size;
    }

    /**
     * Stops every backend-owned event, including direct music posts.
     */
    StopAll()
    {
        for (const [ playingID, record ] of [ ...this._playing ])
        {
            record.stopped = true;

            if (record.music)
            {
                record.musicEngine.ExecuteAction("stop", playingID, 0);
            }
            if (record.sfx)
            {
                for (const voice of record.voices)
                {
                    if (voice.source)
                    {
                        voice.source.onended = null;
                        try
                        {
                            voice.source.stop(this._context.currentTime);
                        }
                        catch
                        {
                            // already stopped
                        }
                    }
                }
            }

            if (this._playing.has(playingID))
            {
                this._FinishPlaying(playingID);
            }
        }
    }

    /**
     * Prevents another Continuous batch while the current object loops out.
     *
     * @param {object} record The playing record.
     */
    _BreakContinuousSlots(record)
    {
        const now = Number(this._context.currentTime) || 0;
        const currentBoundary = now
            + RenderQuantumSeconds(this._context);

        for (const slot of record.programSlots.values())
        {
            if (!slot.continuation)
            {
                continue;
            }
            slot.broken = true;
            slot.exhausted = true;
            slot.nextTriggerContextTime = null;
            slot.preparingCrossfade = false;
            if (slot.preparedBatch)
            {
                this._DiscardTriggerRateBatch(
                    record,
                    slot,
                    slot.preparedBatch,
                );
            }
            slot.preparedBatch = null;
            for (const batch of slot.batches.values())
            {
                if (batch.state === "loading"
                    || batch.state === "pending")
                {
                    batch.state = "cancelled";
                    this._AbortSfxProgramBatch(record, batch);
                }
            }
            if (slot.state === "loading")
            {
                slot.generation++;
                this._AbortSfxProgramSlot(record, slot);
            }

            for (const voice of slot.voices)
            {
                if (!voice.ended
                    && voice.startContextTime > currentBoundary)
                {
                    voice.ended = true;
                    voice.stopping = true;
                    voice.cancelledBeforeStart = true;
                    this._EndVoiceDucking(voice, now, true);
                    this._voiceLimitLedger.Release(
                        record,
                        voice.voiceLimitReservationId,
                    );
                    if (voice.source)
                    {
                        voice.source.onended = null;
                        try
                        {
                            voice.source.stop(now);
                        }
                        catch
                        {
                            // already stopped
                        }
                        voice.source.disconnect();
                    }
                    continue;
                }
                if (!voice.ended
                    && !voice.loop
                    && voice.playCount > 1)
                {
                    StopFiniteRepeatAtBoundary(
                        voice,
                        now,
                    );
                    continue;
                }
                if (!voice.ended && voice.loop)
                {
                    voice.loop = false;
                    if (voice.source)
                    {
                        voice.source.loop = false;
                    }
                }
            }
            const active = [ ...slot.voices ].filter(voice =>
                !voice.ended);

            slot.voice = active[0] ?? null;
            slot.state = active.length ? "voice" : "ended";
        }
    }

    /**
     * Returns whether a physical voice belongs to a Continuous batch slot.
     *
     * @param {object} record The playing record.
     * @param {object} voice The physical voice.
     * @returns {boolean} Whether the voice's slot has a continuation.
     */
    _IsContinuousProgramVoice(record, voice)
    {
        const slot = record.programSlots.get(voice.programSlotId);

        return slot !== undefined && Boolean(slot.continuation);
    }

    /**
     * Returns whether Wwise ignores Seek for this Continuous transition.
     *
     * @param {object} record The playing record.
     * @param {object} voice The physical voice.
     * @returns {boolean} Whether the voice's slot uses an overlapping advance mode.
     */
    _IsRestrictedContinuousProgramVoice(record, voice)
    {
        const slot = record.programSlots.get(voice.programSlotId);

        return slot !== undefined && IsOverlappingAdvanceMode(slot.advanceMode);
    }

    /**
     * Stops owned voices and disconnects WebAudio nodes. The AudioContext is
     * host-owned and is deliberately not closed here.
     */
    Term()
    {
        this.StopAll();
        this.SetMusicEngine(null);
        for (const gameObjID of [ ...this._emitterNodes.keys() ])
        {
            this.UnregisterGameObj(gameObjID);
        }
        this._objectRtpcValues.clear();
        this._objectSwitchValues.clear();
        this._rtpcTransitions.clear();
        this._statePropertyTransitions.clear();
        this._globalRtpcValues.clear();
        this._globalStateValues.clear();
        this._stateRevision++;
        this._globalVoiceHighPasses.clear();
        this._globalVoiceLowPasses.clear();
        this._globalBusVolumes.clear();
        if (this._unsubscribeBusDucking !== null) this._unsubscribeBusDucking();
        this._unsubscribeBusDucking = null;
        this._busDuckingController = null;
        this._busGraphRuntime = null;
        this._busMixer = null;
        // Init makes the three together; a backend that never started has none.
        if (this._initialized)
        {
            this._sfxGain.disconnect();
            this._masterGain.disconnect();
            this._limiter.disconnect();
        }
        this._sfxGain = null;
        this._masterGain = null;
        this._limiter = null;
        this._initialized = false;
    }

    /**
     * Current output level (RMS, 0..~0.7) across one emitter's route signals.
     * 0 when the context has no analyser support or the emitter is unknown.
     * A UI/debug reading from main-thread analyser frames, not Wwise Meter
     * telemetry.
     *
     * @param {number} gameObjID Game object.
     * @returns {number} The RMS level, or 0.
     */
    GetGameObjLevel(gameObjID)
    {
        const nodes = this._emitterNodes.get(gameObjID);

        if (nodes === undefined)
        {
            return 0;
        }
        // A branch off the shared mixer has no analyser of its own, and an
        // old browser's analyser may not read floats.
        const analysers = [
            nodes.analyser,
            ...[ ...nodes.routeBranches.values() ]
                .flatMap(modes => [ ...modes.values() ])
                .map(branch => branch.analyser),
        ].filter(analyser => analyser !== null
            && analyser.getFloatTimeDomainData);

        if (!analysers.length)
        {
            return 0;
        }
        const sampleCount = Math.max(...analysers.map(analyser =>
            Number(analyser.fftSize) || 0));

        if (sampleCount <= 0)
        {
            return 0;
        }
        const mixed = new Float32Array(sampleCount);

        for (const analyser of analysers)
        {
            const samples = new Float32Array(analyser.fftSize);

            analyser.getFloatTimeDomainData(samples);
            for (let index = 0; index < samples.length; index++)
            {
                mixed[index] += samples[index];
            }
        }
        let sum = 0;
        for (let index = 0; index < mixed.length; index++)
        {
            sum += mixed[index] * mixed[index];
        }
        return Math.sqrt(sum / mixed.length);
    }

    /**
     * Applies the optional browser obstruction/occlusion approximation.
     *
     * Accepts only registered emitter IDs and the fixed listener ID 4;
     * anything else returns `false` so the manager retries. Values are
     * retained for routes created later. Under the default `"strict"` policy
     * the values are accepted without DSP.
     *
     * @param {number} gameObjID Game object.
     * @param {number} listenerID Listener game object; only 4 is accepted.
     * @param {number} obstruction Obstruction level.
     * @param {number} occlusion Occlusion level.
     * @returns {boolean} Whether the values were accepted.
     */
    SetObjectObstructionAndOcclusion(
        gameObjID,
        listenerID,
        obstruction,
        occlusion,
    )
    {
        const nodes = this._emitterNodes.get(gameObjID);

        if (!nodes || Number(listenerID) !== 4)
        {
            return false;
        }
        nodes.obstruction = obstruction;
        nodes.occlusion = occlusion;
        applyWwiseObstructionOcclusionStage(
            nodes.obstructionOcclusionStage,
            obstruction,
            occlusion,
            this._context,
        );
        for (const modes of nodes.routeBranches.values())
        {
            for (const branch of modes.values())
            {
                applyWwiseObstructionOcclusionStage(
                    branch.obstructionOcclusionStage,
                    obstruction,
                    occlusion,
                    this._context,
                );
            }
        }
        return true;
    }

    /**
     * Allocates and posts one event the active music engine handles.
     *
     * @param {string} eventName Event name.
     * @param {object} [options={}] Post options.
     * @param {number} [options.gameObjID=3] The posting game object.
     * @param {object|null} [options.emitter=null] Receives `EventFinishedCallback(playingID)`.
     * @param {Function|null} [options.onFinished=null] Called with the playing ID when the event ends.
     * @returns {number} The playing ID.
     */
    _PostMusicEvent(eventName, { gameObjID = 3, emitter = null, onFinished = null } = {})
    {
        const playingID = this._nextPlayingID++;
        const record = {
            gameObjID,
            emitter,
            callbacksCancelled: false,
            emitterNodes: this._emitterNodes.get(gameObjID) ?? null,
            eventName: String(eventName),
            controller: null,
            voices: [],
            programSlots: new Map(),
            stopped: false,
            sfx: false,
            sfxFinished: true,
            music: true,
            musicFinished: false,
            musicEngine: this._musicEngine,
            onFinished
        };
        this._playing.set(playingID, record);
        this._StartMusicComponent(playingID, record);
        return playingID;
    }

    /**
     * Starts one music side of an authored event and defers a synchronous
     * custom-engine completion until the posting caller can retain its id.
     *
     * @param {number} playingID Playing ID.
     * @param {object} record The playing record.
     */
    _StartMusicComponent(playingID, record)
    {
        let posting = true;
        let finished = false;
        const complete = () =>
        {
            if (posting)
            {
                finished = true;
                return;
            }
            this._FinishMusicPlaying(playingID);
        };

        try
        {
            record.musicEngine.PostEvent(
                record.eventName,
                playingID,
                complete,
                {
                    busVolumeStates: record.emitterNodes === null
                        ? this._globalBusVolumes
                        : record.emitterNodes.busVolumes,
                    gameObjID: record.gameObjID,
                },
            );
        }
        catch
        {
            finished = true;
        }
        finally
        {
            posting = false;
        }

        if (finished)
        {
            Promise.resolve().then(() =>
                this._FinishMusicPlaying(playingID));
        }
    }

    /**
     * Applies or defers a millisecond/percentage seek for one playing id.
     *
     * @param {number} playingID Playing ID.
     * @param {{kind: string, value: number}} seek `kind` `"ms"` or `"percent"`, and the position.
     * @returns {boolean} Whether the seek applied or was deferred.
     */
    _Seek(playingID, seek)
    {
        const record = this._playing.get(playingID);
        if (!record || record.stopped)
        {
            return false;
        }

        // @notImplemented AK::SoundEngine::SeekOnEvent on music: ICjsMusicEngine has no seek, so only SFX voices move.
        if (!record.sfx)
        {
            return false;
        }
        const hasRestrictedContinuous = [
            ...record.programSlots.values(),
        ].some(slot =>
            slot.advanceMode === "trigger-rate"
            || slot.advanceMode === "crossfade");
        const canSeekSfx = !record.sfxProgram
            || [ ...record.programSlots.values() ]
                .some(slot =>
                    slot.advanceMode !== "trigger-rate"
                    && slot.advanceMode !== "crossfade");

        if (!canSeekSfx)
        {
            return false;
        }
        if (record.loaded)
        {
            const now = Number(this._context.currentTime) || 0;
            const renderQuantum = RenderQuantumSeconds(this._context);
            const started = record.voices.filter(voice =>
                voice.source
                && !voice.ended
                && (!hasRestrictedContinuous
                    || !this._IsRestrictedContinuousProgramVoice(
                        record,
                        voice,
                    ))
                && voice.startContextTime <= now + renderQuantum);

            if (!started.length)
            {
                return false;
            }

            record.pendingSeek = seek;
            this._StartVoices(playingID, record, started);
            return true;
        }
        record.pendingSeek = seek;
        return true;
    }

    /**
     * Reserves supported Sound caps before any asynchronous media request.
     *
     * @param {object} record The playing record.
     * @param {object[]} program The resolved operations.
     * @throws {TypeError} When the program is not an array or names an unsupported voice limit.
     * @returns {object[]} The operations, each Play selection marked with its reservation ID or as rejected.
     */
    _ReserveSfxProgram(record, program)
    {
        if (!Array.isArray(program))
        {
            throw new TypeError("Resolved SFX program is invalid");
        }
        const created = [];

        try
        {
            return program.map(operation =>
            {
                if (operation.kind !== "play")
                {
                    return operation;
                }
                const originalSelections = operation.selections ?? [];
                const selections = [];

                for (const selection of originalSelections)
                {
                    const limit = selection.voiceLimit;

                    if (limit === undefined)
                    {
                        selections.push(selection);
                        continue;
                    }
                    const counterNumber = Number(limit.counterId);

                    if (typeof limit !== "object"
                        || Array.isArray(limit)
                        || limit.scope !== "game-object"
                        || Number(limit.maxInstances) !== 1
                        || limit.behavior !== "reject-newest"
                        || !Number.isSafeInteger(counterNumber)
                        || counterNumber <= 0
                        || counterNumber > 0xffffffff
                        || String(counterNumber) !== String(limit.counterId)
                        || Number(selection.delayMs) > 0)
                    {
                        throw new TypeError(
                            "Resolved SFX voice limit is unsupported",
                        );
                    }

                    const reservationID = this._voiceLimitLedger.Reserve(
                        record,
                        String(counterNumber),
                    );

                    if (reservationID === null)
                    {
                        selections.push({
                            ...selection,
                            voiceLimitRejected: true,
                        });
                        continue;
                    }
                    created.push(reservationID);
                    selections.push({
                        ...selection,
                        voiceLimitReservationId: reservationID,
                    });
                }

                return {
                    ...operation,
                    selections: selections,
                };
            });
        }
        catch (error)
        {
            for (const reservationID of created)
            {
                this._voiceLimitLedger.Release(
                    record,
                    reservationID,
                );
            }
            throw error;
        }
    }

    /**
     * Releases reservations whose selected media never became a voice.
     *
     * @param {object} record The playing record.
     * @param {object[]} program The installed operations.
     */
    _ReleasePendingSfxVoiceLimitReservations(record, program)
    {
        for (const operation of Array.isArray(program) ? program : [])
        {
            for (const selection of operation.kind === "play"
                ? operation.selections ?? []
                : [])
            {
                this._voiceLimitLedger.ReleasePending(
                    record,
                    [ selection ],
                );
            }
        }
    }

    /**
     * Aborts one slot and releases only tokens not yet bound to a voice.
     *
     * @param {object} record The playing record.
     * @param {object} slot The program slot.
     */
    _AbortSfxProgramSlot(record, slot)
    {
        this._voiceLimitLedger.ReleasePending(
            record,
            slot.selections,
        );
        for (const batch of slot.batches.values())
        {
            this._voiceLimitLedger.ReleasePending(
                record,
                batch.selections,
            );
        }
        slot.Abort();
    }

    /**
     * Aborts one overlapping batch without retaining an unclaimed cap.
     *
     * @param {object} record The playing record.
     * @param {object} batch The program batch.
     */
    _AbortSfxProgramBatch(record, batch)
    {
        this._voiceLimitLedger.ReleasePending(
            record,
            batch.selections,
        );
        batch.Abort();
    }

    /**
     * Installs one synchronously resolved authored SFX program.
     *
     * @param {number} playingID Playing ID.
     * @param {object} record The playing record.
     * @param {object[]} program The resolved operations.
     * @throws {TypeError} When the record is not live or the program is not an array.
     * @returns {object[]} The installed operations.
     */
    _InstallSfxProgram(playingID, record, program)
    {
        if (!record
            || this._playing.get(playingID) !== record
            || !Array.isArray(program))
        {
            throw new TypeError("Resolved SFX program is invalid");
        }
        if (record.sfxProgram)
        {
            throw new Error("Resolved SFX program was installed twice");
        }

        record.sfxProgram = true;
        record.programSlots = new Map();
        record.planningProgram = true;
        const installedProgram = [];

        try
        {
            for (const rawOperation of program)
            {
                const operation = rawOperation.kind === "play"
                    ? this._ReserveSfxProgram(
                        record,
                        [ rawOperation ],
                    )[0]
                    : rawOperation;

                installedProgram.push(operation);
                if (operation.kind === "play")
                {
                    const continuations = new Map();

                    for (const continuation
                        of operation.continuations ?? [])
                    {
                        const id = String(
                            continuation.programSlotId ?? "",
                        );

                        if (!id || continuations.has(id)
                            || record.programSlots.has(id))
                        {
                            throw new Error(
                                `Invalid SFX continuation slot ${id}`,
                            );
                        }
                        const selections =
                            operation.selections.filter(selection =>
                                selection.programSlotId === id);
                        const selectionMetadata = selections.map(selection =>
                            CreateProgramSelectionMetadata(
                                selection,
                                record.postContextTime,
                            ));
                        const leafIndex = selections.length
                            ? Math.min(...selections.map(selection =>
                                Number(selection.leafIndex)))
                            : 0;
                        const matchIds = [ ...new Set([
                                ...(continuation.matchIds ?? [])
                                    .map(String),
                                ...selections.flatMap(selection =>
                                    (selection.matchIds ?? [])
                                        .map(String)),
                            ]) ];
                        const slot = new CjsAudioBackendSfxProgramSlot({
                            id,
                            playingID,
                            actionIndex: Number(
                                operation.actionIndex,
                            ),
                            leafIndex,
                            actionTime: selectionMetadata.length
                                ? Math.min(...selectionMetadata.map(
                                    selection => selection.actionTime,
                                ))
                                : record.postContextTime,
                            continuousMatchIds: (continuation.matchIds ?? []).map(String),
                            matchIds,
                            selections: selectionMetadata,
                            cancelledSelectionKeys:
                                CreateProgramCancelledSelectionKeys(
                                    selectionMetadata,
                                ),
                            selectionControllers:
                                CreateProgramSelectionControllers(
                                    selectionMetadata,
                                ),
                            continuation: continuation.token,
                            continuousNodeId: String(
                                continuation.containerId ?? "",
                            ),
                            advanceMode:
                                continuation.advance === "trigger-rate"
                                    ? "trigger-rate"
                                    : continuation.advance === "crossfade"
                                        ? "crossfade"
                                        : continuation.advance === "switch"
                                            ? "switch"
                                            : "completion",
                            switchGroups: NormalizeContinuousSwitchGroups(
                                continuation.switchGroups,
                            ),
                            crossfadeMode:
                                continuation.crossfadeMode ?? null,
                            completionBarrier:
                                continuation.completionBarrier === true,
                            transitionDelayMs: Math.max(
                                0,
                                Number(continuation.delayMs) || 0,
                            ),
                            exhausted:
                                continuation.doneAfterBatch === true,
                        });

                        if (IsOverlappingAdvanceMode(slot.advanceMode))
                        {
                            slot.batches = new Map();
                            const batch = slot.CreateBatch({
                                id: continuation.programBatchId,
                                continuation: continuation.token,
                                exhausted:
                                    continuation.doneAfterBatch === true,
                                completionBarrier:
                                    continuation.completionBarrier === true,
                                transitionDelayMs:
                                    slot.transitionDelayMs,
                                crossfadeMode:
                                    slot.crossfadeMode,
                            });

                            slot.batches.set(batch.id, batch);
                            slot.currentBatch = batch;
                            slot.state = "active";
                            if (slot.advanceMode === "trigger-rate")
                            {
                                this._ArmTriggerRateSlot(slot);
                            }
                        }
                        continuations.set(id, slot);
                        record.programSlots.set(id, slot);
                    }

                    for (const selection of operation.selections ?? [])
                    {
                        const actionIndex = Number(
                            selection.actionIndex
                            ?? operation.actionIndex,
                        );
                        const leafIndex = Number(selection.leafIndex);
                        const selectionMetadata =
                            CreateProgramSelectionMetadata(
                                selection,
                                record.postContextTime,
                            );
                        const id = selection.programSlotId
                            ?? `${actionIndex}:${leafIndex}`;
                        const existing = record.programSlots.get(id);

                        if (existing)
                        {
                            if (!continuations.has(id))
                            {
                                throw new Error(
                                    `Duplicate SFX program slot ${id}`,
                                );
                            }
                            existing.matchIds = [ ...new Set([
                                    ...existing.matchIds,
                                    ...(selection.matchIds ?? [])
                                        .map(String),
                                ]) ];
                            continue;
                        }

                        record.programSlots.set(
                            id,
                            new CjsAudioBackendSfxProgramSlot({
                                id,
                                playingID,
                                actionIndex,
                                leafIndex,
                                actionTime: selectionMetadata.actionTime,
                                matchIds: (selection.matchIds ?? [])
                                        .map(String),
                                selections: [
                                    selectionMetadata,
                                ],
                                cancelledSelectionKeys:
                                    CreateProgramCancelledSelectionKeys([
                                        selectionMetadata,
                                    ]),
                                selectionControllers:
                                    CreateProgramSelectionControllers([
                                        selectionMetadata,
                                    ]),
                            }),
                        );
                    }
                    continue;
                }
                if (operation.kind !== "stop"
                    && operation.kind !== "pause"
                    && operation.kind !== "resume"
                    && operation.kind !== "set-voice-pitch"
                    && operation.kind !== "reset-voice-pitch"
                    && operation.kind !== "set-voice-volume"
                    && operation.kind !== "reset-voice-volume"
                    && operation.kind !== "set-bus-voice-volume"
                    && operation.kind !== "set-bus-volume"
                    && operation.kind !== "reset-bus-volume"
                    && operation.kind !== "set-voice-low-pass"
                    && operation.kind !== "reset-voice-low-pass"
                    && operation.kind !== "set-voice-high-pass"
                    && operation.kind !== "reset-voice-high-pass"
                    && operation.kind !== "set-game-parameter"
                    && operation.kind !== "reset-game-parameter"
                    && operation.kind !== "switch"
                    && operation.kind !== "state")
                {
                    throw new TypeError(
                        `Unsupported resolved SFX operation ${operation.kind}`,
                    );
                }

                const action = {
                    ...operation,
                    ownerPlayingID: playingID,
                    gameObjID: record.gameObjID,
                    emitterNodes: record.emitterNodes,
                    actionTime: record.postContextTime
                        + Math.max(
                            0,
                            Number(operation.delayMs) || 0,
                        ) / 1000,
                };
                const now = Number(this._context.currentTime) || 0;

                if (action.actionTime <= now)
                {
                    this._ApplySfxProgramAction(action, now);
                }
                else
                {
                    record.pendingProgramActions++;
                    this._scheduledSfxActions.push(action);
                }
            }

            this._scheduledSfxActions.sort(CompareSfxActions);
        }
        finally
        {
            record.planningProgram = false;
        }
        this._MaybeFinishSfxProgram(playingID, record);
        return installedProgram;
    }

    /**
     * Executes every authored SFX action whose absolute time has arrived.
     */
    _ProcessScheduledSfxActions()
    {
        const now = this._context.currentTime;

        while (this._scheduledSfxActions.length
            && this._scheduledSfxActions[0].actionTime <= now)
        {
            const action = this._scheduledSfxActions.shift();
            const owner = this._playing.get(action.ownerPlayingID);

            if (!owner || owner.stopped)
            {
                continue;
            }

            owner.pendingProgramActions = Math.max(
                0,
                owner.pendingProgramActions - 1,
            );
            this._ApplySfxProgramAction(action, now);
            this._MaybeFinishSfxProgram(
                action.ownerPlayingID,
                owner,
            );
        }
    }

    /**
     * Dispatches one due authored SFX operation.
     *
     * @param {object} action The scheduled operation.
     * @param {number} now Context time, in seconds.
     */
    _ApplySfxProgramAction(action, now)
    {
        if (action.kind === "stop")
        {
            this._ApplySfxStop(action, now);
        }
        else if (action.kind === "pause"
            || action.kind === "resume")
        {
            this._ApplySfxPlaybackControl(action, now);
        }
        else if (action.kind === "set-voice-pitch"
            || action.kind === "reset-voice-pitch")
        {
            this._ApplySfxVoicePitch(action, now);
        }
        else if (action.kind === "set-game-parameter"
            || action.kind === "reset-game-parameter")
        {
            this._ApplySfxGameParameter(action, now);
        }
        else if (action.kind === "switch")
        {
            this.SetSwitch(action.group, action.value, action.gameObjID);
        }
        else if (action.kind === "state")
        {
            this.SetGlobalState(action.group, action.value);
        }
        else if (action.kind === "set-voice-low-pass"
            || action.kind === "reset-voice-low-pass"
            || action.kind === "set-voice-high-pass"
            || action.kind === "reset-voice-high-pass")
        {
            this._ApplySfxVoiceFilter(action);
        }
        else if (action.kind === "set-bus-volume"
            || action.kind === "reset-bus-volume")
        {
            this._ApplySfxBusVolume(action);
        }
        else if (action.kind === "set-bus-voice-volume")
        {
            this._ApplySfxBusVoiceVolume(action);
        }
        else
        {
            this._ApplySfxVoiceVolume(action, now);
        }
    }

    /**
     * Applies one persistent Voice Volume property mutation.
     *
     * @param {object} action The Voice Volume operation.
     */
    _ApplySfxVoiceVolume(action)
    {
        const targetId = String(action.targetId);
        const apply = nodes =>
        {
            ApplyVoiceVolumeAction(
                nodes.voiceVolumes,
                targetId,
                action,
            );
        };

        if (action.scope === "global")
        {
            for (const nodes of this._emitterNodes.values())
            {
                apply(nodes);
            }
            this._RefreshSfxVoiceVolumes();
            return;
        }

        if (this._emitterNodes.get(action.gameObjID)
            !== action.emitterNodes)
        {
            return;
        }
        apply(action.emitterNodes);
        this._RefreshSfxVoiceVolumes(action.gameObjID);
    }

    /**
     * Applies one persistent Wwise Bus Volume property mutation.
     *
     * @param {object} action The Bus Volume operation.
     */
    _ApplySfxBusVolume(action)
    {
        if (action.scope === "global")
        {
            ApplyBusVolumeAction(this._globalBusVolumes, action);
            const generations = new Set(this._emitterNodes.values());

            for (const record of this._playing.values())
            {
                if (record.emitterNodes)
                {
                    generations.add(record.emitterNodes);
                }
            }
            for (const nodes of generations)
            {
                ApplyBusVolumeAction(nodes.busVolumes, action);
            }
            this._RefreshSfxBusVolumes();
            if (this._musicEngine !== null) this._musicEngine.RefreshBusVolumeGains();
            return;
        }

        if (this._emitterNodes.get(action.gameObjID)
            !== action.emitterNodes)
        {
            return;
        }
        ApplyBusVolumeAction(action.emitterNodes.busVolumes, action);
        this._RefreshSfxBusVolumes(action.gameObjID);
        if (this._musicEngine !== null) this._musicEngine.RefreshBusVolumeGains();
    }

    /**
     * Applies one game-object Bus-target Voice Volume mutation.
     *
     * The value is stored on the posting emitter, keyed by target Bus, and
     * every voice of that emitter reads the same map, including voices posted
     * by a later event. Each voice applies it on its own gain before the
     * route's Bus processing; it is Voice Volume, never Bus Volume.
     *
     * @param {object} action The Bus-target Voice Volume operation.
     */
    _ApplySfxBusVoiceVolume(action)
    {
        if (action.scope !== "game-object"
            || this._emitterNodes.get(action.gameObjID)
                !== action.emitterNodes)
        {
            return;
        }
        ApplyVoiceVolumeAction(
            action.emitterNodes.busVoiceVolumes,
            String(action.targetId),
            action,
        );
        this._RefreshSfxBusVoiceVolumes(action.gameObjID);
    }

    /**
     * Applies one persistent Voice Pitch property mutation.
     *
     * @param {object} action The Voice Pitch operation.
     * @param {number} now Context time, in seconds.
     */
    _ApplySfxVoicePitch(action, now)
    {
        const targetId = String(action.targetId);
        const apply = nodes =>
        {
            this._AdvanceMatchingSfxVoices(
                nodes,
                targetId,
                now,
            );
            ApplyVoicePitchAction(
                nodes.voicePitches,
                targetId,
                action,
            );
        };

        if (action.scope === "global")
        {
            for (const nodes of this._emitterNodes.values())
            {
                apply(nodes);
            }
            this._RefreshSfxVoicePitches();
            return;
        }

        if (this._emitterNodes.get(action.gameObjID)
            !== action.emitterNodes)
        {
            return;
        }
        apply(action.emitterNodes);
        this._RefreshSfxVoicePitches(action.gameObjID);
    }

    /**
     * Applies one persistent Voice LPF or HPF property mutation.
     *
     * @param {object} action The Voice LPF or HPF operation.
     */
    _ApplySfxVoiceFilter(action)
    {
        const lowPass = action.kind.endsWith("low-pass");
        const apply = nodes =>
        {
            ApplyVoiceFilterAction(
                lowPass ? nodes.voiceLowPasses : nodes.voiceHighPasses,
                action,
                lowPass ? "lowPass" : "highPass",
            );
        };

        if (action.scope === "global")
        {
            ApplyVoiceFilterAction(
                lowPass
                    ? this._globalVoiceLowPasses
                    : this._globalVoiceHighPasses,
                action,
                lowPass ? "lowPass" : "highPass",
            );
            for (const nodes of this._emitterNodes.values())
            {
                apply(nodes);
            }
            this._RefreshSfxVoiceFilters();
            return;
        }

        if (this._emitterNodes.get(action.gameObjID)
            !== action.emitterNodes)
        {
            return;
        }
        apply(action.emitterNodes);
        this._RefreshSfxVoiceFilters(action.gameObjID);
    }

    /**
     * Applies one persistent Set or Reset Game Parameter mutation.
     *
     * @param {object} action The Set or Reset Game Parameter operation.
     * @param {number} now Context time, in seconds.
     * @returns {boolean} Whether the value was written or a transition started; false when the emitter changed or the
     *   target is not finite.
     */
    _ApplySfxGameParameter(action, now)
    {
        const scope = action.scope;
        const name = String(action.rtpc);
        const gameObjID = action.gameObjID;

        if (scope === "game-object"
            && this._emitterNodes.get(gameObjID)
                !== action.emitterNodes)
        {
            return false;
        }

        const currentTime = Number(now) || 0;
        const at = Math.min(
            currentTime,
            Math.max(0, Number(action.actionTime) || 0),
        );
        const key = this._RtpcTransitionKey(scope, name, gameObjID);

        this._AdvanceRtpcVoices(scope, gameObjID, currentTime);

        const defaultValue = Number(action.defaultValue);
        const fallback = scope === "game-object"
            ? this._ReadRtpcValue("global", name, undefined, at)
                ?? (Number.isFinite(defaultValue)
                    ? defaultValue
                    : undefined)
            : Number.isFinite(defaultValue)
                ? defaultValue
                : undefined;
        const stored = this._ReadRtpcValue(
            scope,
            name,
            gameObjID,
            at,
        );
        const current = stored ?? fallback ?? 0;
        const resetting = action.kind === "reset-game-parameter";
        const authoredValue = Number(action.gameParameterValue);
        const target = resetting
            ? defaultValue
            : action.valueMode === "relative"
                ? current + authoredValue
                : authoredValue;

        this._rtpcTransitions.delete(key);
        if (!Number.isFinite(target))
        {
            return false;
        }

        const transitionMs = Math.max(
            0,
            Number(action.transitionMs) || 0,
        );

        if (transitionMs === 0
            || current === target
            || at + transitionMs / 1000 <= currentTime)
        {
            this._WriteRtpcValue(scope, name, target, gameObjID);
            return true;
        }

        this._rtpcTransitions.set(key, {
            key,
            scope,
            name,
            gameObjID,
            emitterNodes: action.emitterNodes ?? null,
            from: current,
            to: target,
            startTime: at,
            duration: transitionMs / 1000,
            curve: Number(action.curve ?? LINEAR_FADE_CURVE),
            resetting,
            // The action's bypass flag addresses Wwise's separate internal
            // Game Parameter interpolation. Qualified source-effect curves
            // may project that STMG policy independently; the generic RTPC
            // store retains this flag for future whole-parameter realization.
            bypassTransition: action.bypassTransition === true,
        });
        this._RefreshSfxControls(
            scope === "game-object" ? gameObjID : null,
            at + transitionMs / 1000,
        );
        if (scope === "global")
        {
            if (this._musicEngine !== null) this._musicEngine.RefreshBusRtpcs();
        }
        return true;
    }

    /**
     * Advances every live authored Game Parameter transition.
     */
    _ProcessRtpcTransitions()
    {
        const now = this._context.currentTime;

        for (const [ key, transition ] of [ ...this._rtpcTransitions ])
        {
            if (transition.startTime + transition.duration <= now)
            {
                this._AdvanceRtpcVoices(
                    transition.scope,
                    transition.gameObjID,
                    now,
                );
                this._AdvanceRtpcTransition(key, now);
            }
        }
    }

    /**
     * Advances one transition and returns its current effective value.
     *
     * @param {string} key The transition's map key.
     * @param {number} now Context time, in seconds.
     * @returns {number|undefined} The value, or undefined when no transition has the key.
     */
    _AdvanceRtpcTransition(key, now)
    {
        const transition = this._rtpcTransitions.get(key);

        if (!transition)
        {
            return undefined;
        }
        if (transition.scope === "game-object"
            && this._emitterNodes.get(transition.gameObjID)
                !== transition.emitterNodes)
        {
            this._rtpcTransitions.delete(key);
            return undefined;
        }

        const progress = transition.duration <= 0
            ? 1
            : Math.max(0, Math.min(
                1,
                (Number(now) - transition.startTime)
                    / transition.duration,
            ));
        const amount = evaluateWwiseInterpolation(
            transition.curve,
            progress,
        );
        const value = transition.from
            + (transition.to - transition.from) * amount;

        if (progress >= 1)
        {
            this._rtpcTransitions.delete(key);
            this._WriteRtpcValue(
                transition.scope,
                transition.name,
                transition.to,
                transition.gameObjID,
            );
        }
        return value;
    }

    /**
     * Reads one RTPC value at a requested point on its active timeline.
     *
     * @param {string} scope `"global"` or `"game-object"`.
     * @param {string} name RTPC name.
     * @param {number|undefined} gameObjID Game object, for the game-object scope.
     * @param {number} at Context time to read at, in seconds.
     * @returns {number|undefined} The value, or undefined when never set.
     */
    _ReadRtpcValue(scope, name, gameObjID, at)
    {
        const transition = this._rtpcTransitions.get(
            this._RtpcTransitionKey(scope, name, gameObjID),
        );

        if (transition)
        {
            return EvaluateRtpcTransition(transition, at);
        }
        if (scope === "global")
        {
            return this._globalRtpcValues.get(name);
        }
        const values = this._objectRtpcValues.get(gameObjID);

        return values === undefined ? undefined : values.get(name);
    }

    /**
     * Advances affected SFX voice transport before an RTPC mutation.
     *
     * @param {string} scope `"global"` or `"game-object"`.
     * @param {number|undefined} gameObjID Game object, for the game-object scope.
     * @param {number} at Context time, in seconds.
     * @param {string|null} [rtpcName=null] The game-object RTPC about to change, which limits the advance to the
     *   voices that read it; null advances every voice in scope.
     */
    _AdvanceRtpcVoices(scope, gameObjID, at, rtpcName = null)
    {
        for (const record of this._playing.values())
        {
            if (!record.sfx
                || (scope === "game-object"
                    && (record.gameObjID !== gameObjID
                        || record.emitterNodes
                            !== this._emitterNodes.get(gameObjID))))
            {
                continue;
            }
            const voices = record.voices;

            for (let i = 0; i < voices.length; i++)
            {
                const voice = voices[i];

                if (!voice.ended && VoiceReadsObjectRtpc(voice, rtpcName))
                {
                    this._AdvanceSfxVoiceTransport(voice, at);
                }
            }
        }
    }

    /**
     * Returns the last relevant control-transition boundary for a record.
     *
     * @param {object} record The playing record.
     * @param {number} from Context time to look from, in seconds.
     * @returns {number} The last boundary, or `from` when there is none.
     */
    _RtpcTransitionEndForRecord(record, from)
    {
        return this._ControlTransitionBoundariesForRecord(
            record,
            from,
        ).at(-1) ?? (Number(from) || 0);
    }

    /**
     * Collects future State and RTPC transition boundaries for a record.
     *
     * @param {object} record The playing record.
     * @param {number} from Context time to look from, in seconds.
     * @returns {number[]} The boundary times, ascending.
     */
    _ControlTransitionBoundariesForRecord(record, from)
    {
        const start = Number(from) || 0;
        const retired = record.emitterNodes.retiredRtpcTransitions;

        if (this._statePropertyTransitions.size !== 0)
        {
            for (const transition of this._statePropertyTransitions.values())
            {
                CollectTransitionEnd(transition, start);
            }
        }
        if (this._rtpcTransitions.size !== 0)
        {
            for (const transition of this._rtpcTransitions.values())
            {
                if (transition.scope === "global"
                    || (transition.scope === "game-object"
                        && record.gameObjID === transition.gameObjID
                        && record.emitterNodes
                            === this._emitterNodes.get(record.gameObjID)))
                {
                    CollectTransitionEnd(transition, start);
                }
            }
        }
        if (retired !== null && retired.size !== 0)
        {
            for (const transition of retired.values())
            {
                CollectTransitionEnd(transition, start);
            }
        }
        return TakeBoundaries();
    }

    /**
     * Creates the stable map key for one scoped RTPC transition.
     *
     * @param {string} scope `"global"` or `"game-object"`.
     * @param {string} name RTPC name.
     * @param {number|string} [gameObjID=""] Game object, for the game-object scope.
     * @returns {string} The key.
     */
    _RtpcTransitionKey(scope, name, gameObjID = "")
    {
        return scope === "global"
            ? `g\0${name}`
            : `o\0${String(gameObjID)}\0${name}`;
    }

    /**
     * Cancels one active scoped RTPC transition.
     *
     * @param {string} scope `"global"` or `"game-object"`.
     * @param {string} name RTPC name.
     * @param {number|string} [gameObjID=""] Game object, for the game-object scope.
     */
    _CancelRtpcTransition(scope, name, gameObjID = "")
    {
        this._rtpcTransitions.delete(
            this._RtpcTransitionKey(scope, name, gameObjID),
        );
    }

    /**
     * Cancels every active RTPC transition for one game object.
     *
     * @param {number} gameObjID Game object.
     */
    _CancelObjectRtpcTransitions(gameObjID)
    {
        const objectID = String(gameObjID);

        for (const [ key, transition ] of this._rtpcTransitions)
        {
            if (transition.scope === "game-object"
                && String(transition.gameObjID) === objectID)
            {
                this._rtpcTransitions.delete(key);
            }
        }
    }

    /**
     * Writes one resolved RTPC value through its selected scope.
     *
     * @param {string} scope `"global"` or `"game-object"`.
     * @param {string} name RTPC name.
     * @param {number} value Value.
     * @param {number} gameObjID Game object, for the game-object scope.
     * @returns {boolean} Always true.
     */
    _WriteRtpcValue(scope, name, value, gameObjID)
    {
        return scope === "global"
            ? this._WriteGlobalRtpcValue(name, value)
            : this._WriteObjectRtpcValue(name, value, gameObjID);
    }

    /**
     * Stores one object RTPC value and refreshes affected realization.
     *
     * @param {string} name RTPC name.
     * @param {number} value Value.
     * @param {number} gameObjID Game object.
     * @returns {boolean} Always true.
     */
    _WriteObjectRtpcValue(name, value, gameObjID)
    {
        let values = this._objectRtpcValues.get(gameObjID);

        if (!values)
        {
            values = new Map();
            this._objectRtpcValues.set(gameObjID, values);
        }
        values.set(name, value);
        this._RefreshSfxControls(gameObjID, null, name);
        const nodes = this._emitterNodes.get(gameObjID) ?? null;

        this._ApplyRTPCToEmitterNodes(nodes, gameObjID, name, value);
        return true;
    }

    /**
     * Stores one global RTPC value and refreshes affected realization.
     *
     * @param {string} name RTPC name.
     * @param {number} value Value.
     * @returns {boolean} Always true.
     */
    _WriteGlobalRtpcValue(name, value)
    {
        this._globalRtpcValues.set(name, value);
        this._RefreshSfxControls();
        const authoredBusControl = busRtpcCatalogUsesControl(
            this._busRtpcCatalog,
            name,
        );

        if (!authoredBusControl && name === "menu_main_master_level")
        {
            SetAudioParam(
                this._masterGain.gain,
                Math.max(0, Math.min(1, value || 0)),
                this._context,
            );
        }
        else if (!authoredBusControl && name === "menu_main_music_level"
            && this._musicEngine !== null)
        {
            this._musicEngine.SetMusicVolume(value);
        }
        if (this._musicEngine !== null) this._musicEngine.RefreshBusRtpcs();
        return true;
    }

    /**
     * Advances matching voices before replacing their active pitch curve.
     *
     * @param {object} nodes The emitter node generation.
     * @param {string} targetId The pitch action's target id.
     * @param {number} at Context time, in seconds.
     */
    _AdvanceMatchingSfxVoices(nodes, targetId, at)
    {
        for (const record of this._playing.values())
        {
            if (!record.sfx || record.emitterNodes !== nodes)
            {
                continue;
            }
            for (const voice of record.voices)
            {
                if (!voice.ended
                    && voice.matchIds.map(String).includes(targetId))
                {
                    this._AdvanceSfxVoiceTransport(voice, at);
                }
            }
        }
    }

    /**
     * Applies one authored Pause or Resume to matching live SFX instances.
     *
     * @param {object} action The Pause or Resume operation.
     * @param {number} now Context time, in seconds.
     */
    _ApplySfxPlaybackControl(action, now)
    {
        const pausing = action.kind === "pause";

        for (const [ playingID, record ] of this._playing)
        {
            if (!record.sfx
                || (action.scope === "game-object"
                    && record.gameObjID !== action.gameObjID))
            {
                continue;
            }

            if (!record.sfxProgram)
            {
                if (CompareFallbackOrder(
                    record,
                    playingID,
                    action,
                ) > 0)
                {
                    continue;
                }
                for (const voice of record.voices)
                {
                    if (!voice.ended
                        && PlaybackControlMatchesValue(action, voice))
                    {
                        this._ApplySfxVoicePauseDepth(
                            playingID,
                            record,
                            voice,
                            action,
                            now,
                            pausing,
                        );
                    }
                }
                continue;
            }

            for (const slot of record.programSlots.values())
            {
                if (slot.state === "ended"
                    || slot.state === "cancelled")
                {
                    continue;
                }

                for (const selection of ProgramSlotSelections(slot))
                {
                    if (CompareProgramOrder(
                        selection,
                        slot,
                        action,
                    ) > 0
                        || !PlaybackControlMatchesValue(
                            action,
                            selection,
                        ))
                    {
                        continue;
                    }
                    AdjustPauseDepth(
                        slot.pauseDepths,
                        ProgramSelectionKey(selection),
                        pausing,
                    );
                }

                for (const voice of slot.voices)
                {
                    if (voice.ended
                        || CompareProgramOrder(
                            voice,
                            slot,
                            action,
                        ) > 0
                        || !PlaybackControlMatchesValue(action, voice))
                    {
                        continue;
                    }
                    this._ApplySfxVoicePauseDepth(
                        playingID,
                        record,
                        voice,
                        action,
                        now,
                        pausing,
                    );
                }
            }
        }
    }

    /**
     * Adjusts one logical voice's stacked Wwise pause depth.
     *
     * @param {number} playingID Playing ID.
     * @param {object} record The playing record.
     * @param {object} voice The logical voice.
     * @param {object} action The Pause or Resume operation.
     * @param {number} now Context time, in seconds.
     * @param {boolean} pausing Whether the action pauses, rather than resumes.
     */
    _ApplySfxVoicePauseDepth(
        playingID,
        record,
        voice,
        action,
        now,
        pausing,
    )
    {
        const previous = Math.max(0, Number(voice.pauseDepth) || 0);
        const next = pausing
            ? previous + 1
            : Math.max(0, previous - 1);

        voice.pauseDepth = next;
        if (previous === 0 && next === 1)
        {
            this._PauseSfxVoice(voice, action, now);
        }
        else if (previous === 1 && next === 0)
        {
            this._ResumeSfxVoice(
                playingID,
                record,
                voice,
                action,
                now,
            );
        }
    }

    /**
     * Stops one disposable WebAudio source while retaining its logical voice.
     *
     * @param {object} voice The logical voice.
     * @param {object} action The Pause operation.
     * @param {number} now Context time, in seconds.
     */
    _PauseSfxVoice(voice, action, now)
    {
        if (voice.stopping || voice.ended)
        {
            return;
        }

        const actionTime = Number(action.actionTime) || 0;
        const seconds = Math.max(
            0,
            Number(action.transitionMs) || 0,
        ) / 1000;
        const pauseTime = actionTime + seconds;
        const currentTime = Math.max(actionTime, Number(now) || 0);

        if (!voice.source || pauseTime <= currentTime)
        {
            this._FinalizeSfxVoicePause(
                voice,
                Math.min(pauseTime, currentTime),
            );
            return;
        }

        const progress = seconds > 0
            ? Math.max(
                0,
                Math.min(1, (currentTime - actionTime) / seconds),
            )
            : 1;
        const remaining = Math.max(0, pauseTime - currentTime);
        const param = voice.stopGain.gain;

        CjsAudioParamSchedule.holdAudioParam(param, currentTime);
        ScheduleWwiseFade(
            param,
            1,
            0,
            currentTime,
            remaining,
            Number(action.curve ?? LINEAR_FADE_CURVE),
            progress,
        );
        voice.pausing = true;
        voice.pauseContextTime = pauseTime;
        const naturalEnd = SfxVoiceNaturalEndContextTime(voice);

        if (!Number.isFinite(naturalEnd) || pauseTime < naturalEnd)
        {
            voice.pauseSource = voice.source;
            voice.source.stop(pauseTime);
        }
        else
        {
            // Let an earlier authored/natural ending win. Its onended callback
            // closes the logical voice instead of retaining a dead pause.
            voice.pauseSource = null;
        }
    }

    /**
     * Finalizes a due pause without reporting EndOfEvent.
     *
     * @param {object} voice The logical voice.
     * @param {number} pauseTime Context time of the pause, in seconds.
     */
    _FinalizeSfxVoicePause(voice, pauseTime)
    {
        if (voice.ended || voice.stopping || voice.paused)
        {
            return;
        }

        const now = Number(this._context.currentTime) || 0;

        this._AdvanceSfxVoiceTransport(
            voice,
            Number.isFinite(Number(pauseTime))
                ? Number(pauseTime)
                : now,
        );

        const source = voice.source;

        if (source)
        {
            this._EndVoiceDucking(
                voice,
                pauseTime,
                pauseTime <= voice.startContextTime,
            );
            source.onended = null;
            try
            {
                source.stop(now);
            }
            catch
            {
                // already stopped
            }
            source.disconnect();
        }
        voice.source = null;
        voice.sourceStarted = false;
        voice.positionAnchorContextTime = null;
        voice.repeatAnchorContextTime = null;
        voice.pausing = false;
        voice.paused = true;
        voice.pauseContextTime = null;
        voice.pauseSource = null;
        // The Pause fade can still run its last blocks.
        CjsAudioParamSchedule.holdAudioParam(voice.stopGain.gain, now, 0);
    }

    /**
     * Restarts one paused logical voice at its preserved media position.
     *
     * @param {number} playingID Playing ID.
     * @param {object} record The playing record.
     * @param {object} voice The logical voice.
     * @param {object} action The Resume operation.
     * @param {number} now Context time, in seconds.
     */
    _ResumeSfxVoice(playingID, record, voice, action, now)
    {
        if (voice.stopping || voice.ended || voice.pauseDepth > 0)
        {
            return;
        }

        const currentTime = Number(now) || 0;

        if (voice.pausing && voice.source)
        {
            this._AdvanceSfxVoiceTransport(voice, currentTime);
            const source = voice.source;

            this._EndVoiceDucking(voice, currentTime);
            source.onended = null;
            try
            {
                source.stop(currentTime);
            }
            catch
            {
                // already stopped
            }
            source.disconnect();
            voice.source = null;
        }

        // The replacement source fades back in from silence.
        CjsAudioParamSchedule.holdAudioParam(voice.stopGain.gain, currentTime, 0);

        const repeatRemaining = voice.repeatRemainingSeconds;

        if (repeatRemaining !== null && repeatRemaining <= 0)
        {
            voice.paused = false;
            voice.pausing = false;
            voice.ended = true;
            this._SetSfxProgramSlotEnded(playingID, record, voice);
            this._MaybeFinishSfxProgram(playingID, record);
            return;
        }

        voice.paused = false;
        voice.pausing = false;
        voice.pauseContextTime = null;
        voice.pauseSource = null;
        const startTime = currentTime
            + RenderQuantumSeconds(this._context);

        this._StartVoice(
            playingID,
            record,
            voice,
            {
                kind: "resume",
                offsetSeconds: voice.offsetSeconds,
                repeatRemainingSeconds: repeatRemaining,
            },
            startTime,
        );

        const seconds = Math.max(
            0,
            Number(action.transitionMs) || 0,
        ) / 1000;

        if (seconds > 0)
        {
            ScheduleWwiseFade(
                voice.stopGain.gain,
                0,
                1,
                startTime,
                seconds,
                Number(action.curve ?? LINEAR_FADE_CURVE),
            );
        }
        else
        {
            SetAudioParam(voice.stopGain.gain, 1, this._context);
        }
    }

    /**
     * Finalizes scheduled Pause transitions even if a host delays onended.
     */
    _FinalizeDueSfxPauses()
    {
        const now = this._context.currentTime;

        for (const record of this._playing.values())
        {
            for (const voice of record.voices)
            {
                if (voice.pausing
                    && voice.pauseSource === voice.source
                    && Number(voice.pauseContextTime) <= now)
                {
                    this._FinalizeSfxVoicePause(
                        voice,
                        voice.pauseContextTime,
                    );
                }
            }
        }
    }

    /**
     * Advances every live Continuous Switch session reading one game sync.
     *
     * @param {string} scope `"state"`, or anything else for `"switch"`.
     * @param {string} group The game sync group.
     * @param {number|null} [gameObjID=null] Game object whose sessions are advanced, for a switch.
     */
    _AdvanceContinuousSwitchSlots(scope, group, gameObjID = null)
    {
        const normalizedScope = scope === "state" ? "state" : "switch";
        const normalizedGroup = String(group);

        for (const [ playingID, record ] of this._playing)
        {
            if (!record.sfxProgram
                || record.stopped
                || record.planningProgram
                || (normalizedScope === "switch"
                    && record.gameObjID !== gameObjID))
            {
                continue;
            }

            for (const slot of record.programSlots.values())
            {
                if (slot.advanceMode !== "switch"
                    || !slot.continuation
                    || slot.broken
                    || !slot.switchGroups.some(value =>
                        value.scope === normalizedScope
                        && value.group === normalizedGroup))
                {
                    continue;
                }
                this._AdvanceContinuousSwitchSlot(
                    playingID,
                    record,
                    slot,
                );
            }
        }
    }

    /**
     * Re-routes one live Continuous Switch without discarding fade tails.
     *
     * @param {number} playingID Playing ID.
     * @param {object} record The playing record.
     * @param {object} slot The program slot.
     */
    _AdvanceContinuousSwitchSlot(playingID, record, slot)
    {
        if (!slot.continuation
            || slot.broken
            || record.stopped
            || this._playing.get(playingID) !== record)
        {
            return;
        }

        let program;

        try
        {
            program = this._continueSfxProgram(
                slot.continuation,
                record.sfxControls,
            );
        }
        catch
        {
            slot.continuation = null;
            slot.broken = true;
            slot.exhausted = true;
            slot.state = [ ...slot.voices ].some(voice => !voice.ended)
                ? "voice"
                : "ended";
            this._MaybeFinishSfxProgram(playingID, record);
            return;
        }

        if (!Array.isArray(program))
        {
            slot.continuation = null;
            slot.broken = true;
            slot.exhausted = true;
            slot.state = [ ...slot.voices ].some(voice => !voice.ended)
                ? "voice"
                : "ended";
            this._MaybeFinishSfxProgram(playingID, record);
            return;
        }
        if (!program.length)
        {
            return;
        }

        let { play, continuation } = FindSlotPlay(program, slot.id);

        if (continuation === undefined
            || continuation.advance !== "switch"
            || !continuation.token)
        {
            slot.continuation = null;
            slot.broken = true;
            slot.exhausted = true;
            slot.state = [ ...slot.voices ].some(voice => !voice.ended)
                ? "voice"
                : "ended";
            this._MaybeFinishSfxProgram(playingID, record);
            return;
        }
        try
        {
            this._voiceLimitLedger.ReleasePending(
                record,
                slot.selections,
            );
            program = this._ReserveSfxProgram(record, program);
        }
        catch
        {
            slot.continuation = null;
            slot.broken = true;
            slot.exhausted = true;
            slot.state = [ ...slot.voices ].some(voice => !voice.ended)
                ? "voice"
                : "ended";
            this._MaybeFinishSfxProgram(playingID, record);
            return;
        }
        ({ play, continuation } = FindSlotPlay(program, slot.id));

        const now = Number(this._context.currentTime) || 0;
        const previousSwitchGeneration = slot.switchGeneration;
        const generation = ++slot.generation;
        const switchGeneration = ++slot.switchGeneration;
        const changedContainerId = String(
            continuation.changedContainerId ?? slot.continuousNodeId,
        );
        const selections = (play.selections ?? []).filter(selection =>
            selection.programSlotId === slot.id);
        const selectionMetadata = selections.map(selection =>
            CreateProgramSelectionMetadata(selection, now));

        this._AbortSfxProgramSlot(record, slot);
        slot.controller = new AbortController();
        slot.continuation = continuation.token;
        slot.exhausted = false;
        slot.switchGroups = NormalizeContinuousSwitchGroups(
            continuation.switchGroups,
        );
        slot.selections = selectionMetadata;
        slot.cancelledSelectionKeys =
            CreateProgramCancelledSelectionKeys(selectionMetadata);
        slot.selectionControllers = CreateProgramSelectionControllers(
            selectionMetadata,
        );
        slot.leafIndex = selectionMetadata.length
            ? Math.min(...selectionMetadata.map(selection =>
                selection.leafIndex))
            : 0;
        slot.actionTime = selectionMetadata.length
            ? Math.min(...selectionMetadata.map(selection =>
                selection.actionTime))
            : now;
        slot.matchIds = [ ...new Set([
            ...(continuation.matchIds ?? []).map(String),
            ...selectionMetadata.flatMap(selection =>
                selection.matchIds),
        ]) ];
        slot.continuousMatchIds = (continuation.matchIds ?? []).map(String);
        slot.state = "active";

        for (const voice of slot.voices)
        {
            if (voice.ended
                || voice.switchGeneration !== previousSwitchGeneration)
            {
                continue;
            }
            const transition = voice.switchPath.find(value =>
                value.containerId === changedContainerId);

            this._StopSfxProgramVoice(
                voice,
                now,
                transition === undefined ? 0 : transition.fadeOutMs,
                LINEAR_FADE_CURVE,
                now,
            );
        }
        this._DisposeEndedSlotVoices(record, slot);

        if (!selectionMetadata.length)
        {
            slot.voice = [ ...slot.voices ].find(voice =>
                !voice.ended
                && voice.switchGeneration === switchGeneration) ?? null;
            return;
        }

        Promise.resolve().then(() => this._loadBuffer(
            record.eventID,
            record.eventName,
            record.sfxControls,
            program,
        )).then(result =>
        {
            this._ProcessScheduledSfxActions();
            if (generation !== slot.generation
                || slot.broken
                || record.stopped
                || this._playing.get(playingID) !== record)
            {
                return;
            }

            const descriptors = NormalizeVoiceDescriptors(
                result ?? { voices: [] },
                () => !!this._isLoop(record.eventName),
            ).filter(descriptor =>
                descriptor.programSlotId === slot.id
                && !slot.cancelledSelectionKeys.has(
                    ProgramSelectionKey(descriptor),
                ));
            const voices = descriptors.flatMap(descriptor =>
            {
                const selection = slot.selections.find(value =>
                    ProgramSelectionKey(value)
                        === ProgramSelectionKey(descriptor));

                if (!selection)
                {
                    return [];
                }
                const voice = this._CreateVoice(
                    {
                        ...descriptor,
                        actionIndex: selection.actionIndex,
                        leafIndex: selection.leafIndex,
                        actionTime: selection.actionTime,
                        busRouteNodeId: selection.busRouteNodeId,
                        matchIds: selection.matchIds,
                        busPathIds: selection.busPathIds,
                        sourceEffects: selection.sourceEffects,
                        authoredBusVolumeDb:
                            selection.authoredBusVolumeDb,
                        authoredBusMakeUpGainDb:
                            selection.authoredBusMakeUpGainDb,
                        authoredOutputBusVolumeDb:
                            selection.authoredOutputBusVolumeDb,
                        voiceLimitReservationId:
                            selection.voiceLimitReservationId,
                        switchPath: selection.switchPath,
                        switchFadeInMs: selection.switchFadeInMs,
                        switchGeneration,
                    },
                    record.emitterNodes,
                    record.gameObjID,
                );

                voice.programSlotId = slot.id;
                ApplySlotPauseDepth(voice, slot);
                return [ voice ];
            });

            for (const voice of voices)
            {
                slot.voices.add(voice);
                record.voices.push(voice);
            }
            slot.voice = voices[0] ?? null;
            slot.state = "active";
            this._DisposeEndedSlotVoices(record, slot);

            if (voices.length)
            {
                try
                {
                    this._StartVoices(
                        playingID,
                        record,
                        voices,
                        now,
                    );
                }
                catch
                {
                    const failureTime = Number(
                        this._context.currentTime,
                    ) || 0;

                    for (const voice of voices)
                    {
                        this._EndVoiceDucking(
                            voice,
                            failureTime,
                            voice.sourceStarted !== true
                                || voice.startContextTime > failureTime,
                        );
                        if (voice.source)
                        {
                            voice.source.onended = null;
                            try
                            {
                                voice.source.stop(
                                    failureTime,
                                );
                            }
                            catch
                            {
                                // already stopped
                            }
                        }
                        voice.ended = true;
                    }
                    slot.voice = null;
                    slot.state = "active";
                    this._DisposeEndedSlotVoices(record, slot);
                }
            }
        }).catch(() =>
        {
            if (generation === slot.generation
                && !slot.broken
                && this._playing.get(playingID) === record)
            {
                slot.voice = [ ...slot.voices ].find(voice =>
                    !voice.ended
                    && voice.switchGeneration === switchGeneration)
                    ?? null;
                slot.state = "active";
                this._DisposeEndedSlotVoices(record, slot);
            }
        }).finally(() =>
        {
            this._ReleasePendingSfxVoiceLimitReservations(record, program);
        });
    }

    /**
     * Applies one due Stop to eligible pending slots and live SFX voices.
     *
     * @param {object} stop The Stop operation.
     * @param {number} now Context time, in seconds.
     */
    _ApplySfxStop(stop, now)
    {
        const actionTime = Math.max(
            Number(stop.actionTime) || 0,
            Number(now) || 0,
        );

        for (const [ playingID, record ] of this._playing)
        {
            if (!record.sfx
                || (stop.scope === "game-object"
                    && record.gameObjID !== stop.gameObjID))
            {
                continue;
            }
            if (!record.sfxProgram)
            {
                if ((stop.mode === "all"
                        || stop.mode === "all-except")
                    && stop.exceptions.length === 0
                    && CompareFallbackOrder(
                        record,
                        playingID,
                        stop,
                    ) <= 0)
                {
                    this._StopFallbackRecord(
                        playingID,
                        record,
                        stop,
                        now,
                    );
                }
                continue;
            }

            for (const slot of record.programSlots.values())
            {
                if (slot.advanceMode === "switch")
                {
                    this._ApplyContinuousSwitchStop(
                        playingID,
                        record,
                        slot,
                        stop,
                        actionTime,
                    );
                    continue;
                }
                if (slot.state !== "pending"
                    && slot.state !== "loading"
                    && slot.state !== "voice")
                {
                    if (!IsOverlappingAdvanceMode(slot.advanceMode)
                        || slot.state === "ended"
                        || slot.state === "cancelled")
                    {
                        continue;
                    }
                }
                if (IsOverlappingAdvanceMode(slot.advanceMode))
                {
                    this._ApplyTriggerRateStop(
                        record,
                        slot,
                        stop,
                        actionTime,
                    );
                    continue;
                }
                const { selections } = slot;
                const matchingSelections = selections.filter(selection =>
                    CompareProgramOrder(selection, slot, stop) <= 0
                    && PlaybackControlMatchesValue(stop, selection));
                const matchingVoices = [ ...slot.voices ].filter(voice =>
                    !voice.ended
                    && CompareProgramOrder(voice, slot, stop) <= 0
                    && PlaybackControlMatchesValue(stop, voice));

                if (!matchingSelections.length
                    && !matchingVoices.length)
                {
                    continue;
                }
                const stopsWholeSlot =
                    slot.advanceMode === "trigger-rate"
                        && stop.mode === "element"
                        ? String(stop.targetId)
                            === slot.continuousNodeId
                        : matchingSelections.length === selections.length;

                for (const selection of matchingSelections)
                {
                    const key = ProgramSelectionKey(selection);

                    slot.cancelledSelectionKeys.add(key);
                    slot.selectionControllers.get(key).abort();
                    this._voiceLimitLedger.ReleasePending(
                        record,
                        [ selection ],
                    );
                }

                if (slot.state === "pending"
                    || slot.state === "loading")
                {
                    if (stopsWholeSlot)
                    {
                        slot.continuation = null;
                        slot.broken = true;
                        slot.exhausted = true;
                        slot.nextTriggerContextTime = null;
                        slot.generation++;
                        this._AbortSfxProgramSlot(record, slot);
                        if (slot.currentBatch)
                        {
                            slot.currentBatch.state = "cancelled";
                        }
                        slot.state = matchingVoices.length
                            ? "voice"
                            : "cancelled";
                    }
                    if (!IsOverlappingAdvanceMode(slot.advanceMode))
                    {
                        continue;
                    }
                }
                for (const voice of matchingVoices)
                {
                    this._StopSfxProgramVoice(
                        voice,
                        stop.actionTime,
                        stop.transitionMs,
                        stop.curve,
                        actionTime,
                    );
                    if (voice.ended)
                    {
                        this._SetSfxProgramSlotEnded(
                            playingID,
                            record,
                            voice,
                        );
                    }
                }
                if (stopsWholeSlot)
                {
                    slot.continuation = null;
                    slot.broken = true;
                    slot.exhausted = true;
                    slot.nextTriggerContextTime = null;
                    slot.generation++;
                    this._AbortSfxProgramSlot(record, slot);
                }
            }

            this._MaybeFinishSfxProgram(playingID, record);
        }
    }

    /**
     * Applies an authored Stop to a live or dormant Continuous Switch.
     *
     * @param {number} playingID Playing ID.
     * @param {object} record The playing record.
     * @param {object} slot The program slot.
     * @param {object} stop The Stop operation.
     * @param {number} actionTime Context time of the Stop, in seconds.
     */
    _ApplyContinuousSwitchStop(
        playingID,
        record,
        slot,
        stop,
        actionTime,
    )
    {
        if ((slot.state === "ended" || slot.state === "cancelled")
            || CompareProgramOrder(slot, slot, stop) > 0)
        {
            return;
        }

        const sessionMatchIds = new Set(
            slot.continuousMatchIds.map(String),
        );
        const protectedMatchIds = new Set(
            slot.matchIds.map(String),
        );
        const sessionProtected = stop.exceptions.some(exception =>
            protectedMatchIds.has(String(exception.targetId)));
        const stopsWholeSlot = stop.mode === "element"
            ? sessionMatchIds.has(String(stop.targetId))
            : stop.mode === "all"
                || (stop.mode === "all-except" && !sessionProtected);
        const matchingSelections = slot.selections.filter(selection =>
            CompareProgramOrder(selection, slot, stop) <= 0
            && PlaybackControlMatchesValue(stop, selection));
        const matchingVoices = [ ...slot.voices ].filter(voice =>
            !voice.ended
            && CompareProgramOrder(voice, slot, stop) <= 0
            && PlaybackControlMatchesValue(stop, voice));

        if (!stopsWholeSlot
            && !matchingSelections.length
            && !matchingVoices.length)
        {
            return;
        }

        if (stopsWholeSlot)
        {
            slot.continuation = null;
            slot.broken = true;
            slot.exhausted = true;
            slot.generation++;
            slot.switchGeneration++;
            this._AbortSfxProgramSlot(record, slot);
        }
        else
        {
            for (const selection of matchingSelections)
            {
                const key = ProgramSelectionKey(selection);

                slot.cancelledSelectionKeys.add(key);
                slot.selectionControllers.get(key).abort();
                this._voiceLimitLedger.ReleasePending(
                    record,
                    [ selection ],
                );
            }
        }

        const voices = stopsWholeSlot
            ? [ ...slot.voices ].filter(voice => !voice.ended)
            : matchingVoices;

        for (const voice of voices)
        {
            this._StopSfxProgramVoice(
                voice,
                stop.actionTime,
                stop.transitionMs,
                stop.curve,
                actionTime,
            );
            if (voice.ended)
            {
                this._SetSfxProgramSlotEnded(
                    playingID,
                    record,
                    voice,
                );
            }
        }

        if (stopsWholeSlot)
        {
            slot.voice = [ ...slot.voices ].find(voice => !voice.ended)
                ?? null;
            slot.state = slot.voice ? "voice" : "ended";
        }
    }

    /**
     * Applies one Stop across every overlapping Trigger Rate batch.
     *
     * @param {object} record The playing record.
     * @param {object} slot The program slot.
     * @param {object} stop The Stop operation.
     * @param {number} actionTime Context time of the Stop, in seconds.
     */
    _ApplyTriggerRateStop(record, slot, stop, actionTime)
    {
        const batches = [ ...slot.batches.values() ];
        const eligibleSelections = [];
        const matchingSelections = [];
        const eligibleBatches = batches.filter(batch =>
            CompareProgramOrder(
                {
                    actionTime: batch.actionTime,
                    actionIndex: slot.actionIndex,
                    leafIndex: slot.leafIndex,
                },
                slot,
                stop,
            ) <= 0);

        for (const batch of batches)
        {
            for (const selection of batch.selections)
            {
                if (CompareProgramOrder(selection, slot, stop) > 0)
                {
                    continue;
                }
                eligibleSelections.push(selection);
                if (PlaybackControlMatchesValue(stop, selection))
                {
                    matchingSelections.push({ batch, selection });
                }
            }
        }
        const matchingVoices = [ ...slot.voices ].filter(voice =>
            !voice.ended
            && CompareProgramOrder(voice, slot, stop) <= 0
            && PlaybackControlMatchesValue(stop, voice));
        const containerProtected = stop.exceptions.some(exception =>
            String(exception.targetId) === slot.continuousNodeId);
        const stopsWholeSlot = stop.mode === "element"
            ? eligibleBatches.length > 0
                && String(stop.targetId) === slot.continuousNodeId
            : eligibleBatches.length > 0
                && !containerProtected
                && matchingSelections.length === eligibleSelections.length;

        if (!matchingSelections.length
            && !matchingVoices.length
            && !stopsWholeSlot)
        {
            return;
        }

        for (const { batch, selection } of matchingSelections)
        {
            const key = ProgramSelectionKey(selection);

            batch.cancelledSelectionKeys.add(key);
            batch.selectionControllers.get(key).abort();
            this._voiceLimitLedger.ReleasePending(
                record,
                [ selection ],
            );
        }
        for (const batch of batches)
        {
            if ((batch.state === "loading"
                    || batch.state === "pending")
                && batch.selections.length > 0
                && batch.selections.every(selection =>
                    batch.cancelledSelectionKeys.has(
                        ProgramSelectionKey(selection),
                    )))
            {
                batch.state = "cancelled";
                this._AbortSfxProgramBatch(record, batch);
            }
        }
        for (const voice of matchingVoices)
        {
            this._StopSfxProgramVoice(
                voice,
                stop.actionTime,
                stop.transitionMs,
                stop.curve,
                actionTime,
            );
            if (voice.ended)
            {
                this._SetSfxProgramSlotEnded(
                    slot.playingID,
                    record,
                    voice,
                );
            }
        }
        if (stopsWholeSlot)
        {
            slot.continuation = null;
            slot.broken = true;
            slot.exhausted = true;
            slot.nextTriggerContextTime = null;
            slot.preparingCrossfade = false;
            if (slot.preparedBatch)
            {
                this._DiscardTriggerRateBatch(
                    record,
                    slot,
                    slot.preparedBatch,
                );
                slot.preparedBatch = null;
            }
            for (const batch of batches)
            {
                if (batch.state === "loading"
                    || batch.state === "pending")
                {
                    batch.state = "cancelled";
                    this._AbortSfxProgramBatch(record, batch);
                }
            }
        }
        this._UpdateOverlappingSlotState(slot);
    }

    /**
     * Applies one authored fade/stop without changing live RTPC controls.
     *
     * @param {object} voice The logical voice.
     * @param {number} actionTime Context time of the Stop, in seconds.
     * @param {number} transitionMs Fade duration in milliseconds.
     * @param {number} curve Wwise curve index.
     * @param {number} [now=actionTime] Context time the fade is scheduled from, in seconds.
     */
    _StopSfxProgramVoice(
        voice,
        actionTime,
        transitionMs,
        curve,
        now = actionTime,
    )
    {
        if (!voice.source)
        {
            if (voice.paused || voice.pauseDepth > 0)
            {
                voice.pauseDepth = 0;
                voice.paused = false;
                voice.pausing = false;
                voice.pauseContextTime = null;
                voice.stopping = true;
                voice.ended = true;
            }
            return;
        }

        const authoredActionTime = Number(actionTime) || 0;
        const currentTime = Math.max(
            authoredActionTime,
            Number(now) || 0,
        );
        const seconds = Math.max(
            0,
            Number(transitionMs) || 0,
        ) / 1000;
        const authoredStopTime = authoredActionTime + seconds;
        const fadeStopTime = voice.startContextTime > authoredActionTime
            || authoredStopTime <= currentTime
            ? currentTime
            : authoredStopTime;
        const sourceStopTime = voice.scheduledEndContextTime === null
            ? fadeStopTime
            : Math.max(
                currentTime,
                Math.min(
                    fadeStopTime,
                    voice.scheduledEndContextTime,
                ),
            );

        if (voice.stopping
            && Number.isFinite(voice.stopContextTime)
            && voice.stopContextTime <= sourceStopTime)
        {
            return;
        }

        voice.stopping = true;
        voice.stopContextTime = sourceStopTime;
        voice.pausing = false;
        voice.pauseContextTime = null;
        voice.pauseSource = null;

        if (voice.startContextTime > authoredActionTime
            || authoredStopTime <= currentTime)
        {
            if (voice.startContextTime > currentTime)
            {
                voice.cancelledBeforeStart = true;
                this._EndVoiceDucking(voice, currentTime, true);
            }
            CjsAudioParamSchedule.holdAudioParam(voice.stopGain.gain, currentTime, 0);
            voice.source.stop(currentTime);
            return;
        }

        this._HoldVoiceTransitionFade(voice, currentTime);
        this._HoldVoiceFade(voice, currentTime);

        const param = voice.stopGain.gain;
        const progress = seconds > 0
            ? Math.max(
                0,
                Math.min(
                    1,
                    (currentTime - authoredActionTime) / seconds,
                ),
            )
            : 1;
        const remaining = Math.max(0, fadeStopTime - currentTime);

        if (remaining > 0)
        {
            CjsAudioParamSchedule.holdAudioParam(param, currentTime);
            ScheduleWwiseFade(
                param,
                Number(param.value) || 0,
                0,
                currentTime,
                remaining,
                Number(curve ?? LINEAR_FADE_CURVE),
                progress,
            );
        }
        else
        {
            CjsAudioParamSchedule.holdAudioParam(param, currentTime, 0);
        }
        voice.source.stop(sourceStopTime);
    }

    /**
     * Applies a hierarchy-free Stop-All to one flat eventMedia record.
     *
     * @param {number} playingID Playing ID.
     * @param {object} record The playing record.
     * @param {object} stop The Stop operation.
     * @param {number} now Context time, in seconds.
     */
    _StopFallbackRecord(playingID, record, stop, now)
    {
        if (!record.loaded)
        {
            this._FinishSfxPlaying(playingID);
            return;
        }

        for (const voice of record.voices)
        {
            if (!voice.ended)
            {
                this._StopSfxProgramVoice(
                    voice,
                    stop.actionTime,
                    stop.transitionMs,
                    stop.curve,
                    now,
                );
            }
        }
    }

    /**
     * Closes a program record only after slots and delayed actions settle.
     *
     * @param {number} playingID Playing ID.
     * @param {object} record The playing record.
     */
    _MaybeFinishSfxProgram(playingID, record)
    {
        if (!record.sfxProgram
            || record.posting
            || record.planningProgram
            || record.pendingProgramActions > 0)
        {
            return;
        }

        const settled = [ ...record.programSlots.values() ]
            .every(slot =>
                slot.state === "cancelled"
                || slot.state === "ended");

        if (settled)
        {
            this._FinishSfxPlaying(playingID);
        }
    }

    /**
     * Creates live control readers for one emitter's authored SFX post.
     *
     * @param {number} gameObjID Game object.
     * @param {AbortSignal|null} [signal=null] Aborts the post.
     * @param {number} [playingID=0] Playing ID.
     * @param {object|null} [record=null] The playing record.
     * @returns {CjsAudioBackendSfxControls} The controls.
     */
    _CreateSfxControls(
        gameObjID,
        signal = null,
        playingID = 0,
        record = null,
    )
    {
        return new CjsAudioBackendSfxControls(
            this,
            gameObjID,
            signal,
            playingID,
            record,
        );
    }

    /**
     * Returns an SFX post's object RTPC: its retired emitter's value once retired, else live.
     *
     * @param {object} record The playing record.
     * @param {number} gameObjID Game object.
     * @param {string} name RTPC name.
     * @param {number} at Context time to read at, in seconds.
     * @returns {number|undefined} The value, or undefined when never set.
     */
    _ReadSfxObjectRtpc(record, gameObjID, name, at)
    {
        return record.emitterNodes.retiredRtpcValues !== null
            ? ReadRetiredRtpcValue(record.emitterNodes, String(name), at)
            : this._ReadRtpcValue("game-object", String(name), gameObjID, at);
    }

    /**
     * An SFX post's live Voice property offset for the matched voices:
     * `volume` (dB), `pitch` (cents), `lowPass` or `highPass`.
     *
     * @param {string} property `"volume"`, `"pitch"`, `"lowPass"` or `"highPass"`.
     * @param {object} record The playing record.
     * @param {Array<string|number>|undefined} matchIds The ids the voice matches; undefined matches none.
     * @param {number} at Context time to read at, in seconds.
     * @throws {TypeError} When the property is unknown.
     * @returns {number} The offset.
     */
    _EvaluateSfxVoiceTargets(property, record, matchIds, at)
    {
        const nodes = record.emitterNodes;

        // A selection from CjsSfxEngine.ResolveEvent carries no matchIds, so it matches no target.
        if (matchIds === undefined) return 0;
        switch (property)
        {
            case "volume":
                return EvaluateVoiceVolumeTargets(nodes.voiceVolumes, matchIds, at);
            case "pitch":
                return EvaluateVoicePitchTargets(nodes.voicePitches, matchIds, at);
            case "lowPass":
                return EvaluateVoiceFilterTargets(nodes.voiceLowPasses, matchIds, at);
            case "highPass":
                return EvaluateVoiceFilterTargets(nodes.voiceHighPasses, matchIds, at);
            default:
                throw new TypeError(`Unknown SFX voice property: ${property}`);
        }
    }

    /**
     * Returns the AbortSignal ending one program leaf: its selection's, else its slot's, else `signal`.
     *
     * @param {object} record The playing record.
     * @param {AbortSignal} signal The fallback signal.
     * @param {string} programSlotId The program slot id.
     * @param {number} actionIndex The action's position in the program.
     * @param {number} leafIndex The leaf's position in the action.
     * @param {string} [programBatchId] The batch id, for an overlapping slot.
     * @returns {AbortSignal} The signal.
     */
    _ReadSfxProgramSignal(
        record,
        signal,
        programSlotId,
        actionIndex,
        leafIndex,
        programBatchId,
    )
    {
        const slot = record.programSlots.get(String(programSlotId));

        if (slot === undefined)
        {
            return signal;
        }
        // Only an overlapping slot has batches, each with its own selections.
        const batch = programBatchId === undefined
            ? undefined
            : slot.batches.get(String(programBatchId));
        const controller = (batch ?? slot).selectionControllers.get(
            ProgramSelectionKey({
                actionIndex,
                leafIndex,
                programBatchId,
            }),
        );

        return (controller ?? slot.controller).signal;
    }

    /**
     * Gets or creates one graph-backed route branch within an emitter generation.
     *
     * Branches are keyed by exact route handle and spatial mode: 3D voices on
     * the same route share one panner, other routes get their own, and 2D
     * uses a separate flat branch. A qualified branch feeds its own analyser
     * and then the shared mixer entry; a blocked one feeds the emitter/SFX
     * destination.
     *
     * @param {object} emitterNodes The emitter node generation.
     * @param {number} gameObjID Game object.
     * @param {boolean} spatial Whether the voice is 3D.
     * @param {object|null} busGraphRoute The resolved bus-graph route.
     * @returns {object|null} The branch, or null when there is no route.
     */
    _GetEmitterRouteBranch(
        emitterNodes,
        gameObjID,
        spatial,
        busGraphRoute,
    )
    {
        if (!busGraphRoute)
        {
            return null;
        }
        let modes = emitterNodes.routeBranches.get(busGraphRoute);

        if (!modes)
        {
            modes = new Map();
            emitterNodes.routeBranches.set(busGraphRoute, modes);
        }
        const mode = Boolean(spatial);
        let branch = modes.get(mode);

        if (branch)
        {
            return branch;
        }
        const mixerInput = this._busMixer === null
            ? null
            : this._busMixer.GetInput(busGraphRoute, "sfx");
        const sharedBusFilters = mixerInput !== null
            && this._busMixer.OwnsRouteStateFilters(busGraphRoute);
        const sharedBusDucking = sharedBusFilters;
        const analyser = mixerInput
            ? this._context.createAnalyser()
            : null;

        if (analyser)
        {
            analyser.fftSize = 256;
            analyser.connect(mixerInput);
        }
        const destination = analyser
            ?? mixerInput
            ?? emitterNodes.analyser
            ?? this._sfxGain;
        const obstructionOcclusionStage =
            createWwiseObstructionOcclusionStage(
                this._context,
                destination,
                this._wwiseObstructionOcclusion,
            );
        const routeDestination = obstructionOcclusionStage === null
            ? destination
            : obstructionOcclusionStage.input;

        applyWwiseObstructionOcclusionStage(
            obstructionOcclusionStage,
            emitterNodes.obstruction,
            emitterNodes.occlusion,
            this._context,
        );

        if (spatial)
        {
            const gain = this._context.createGain();
            const panner = this._context.createPanner();

            panner.panningModel = "HRTF";
            panner.distanceModel = "inverse";
            panner.rolloffFactor = 0;
            SetPannerScalingFactor(panner, emitterNodes.scalingFactor);
            if (emitterNodes.front && emitterNodes.position)
            {
                SetPannerPose(
                    panner,
                    emitterNodes.front,
                    emitterNodes.position,
                    this._distanceScale,
                    this._context,
                );
            }
            gain.connect(panner);
            panner.connect(routeDestination);
            branch = {
                busGraphRoute,
                gain,
                flatGain: null,
                panner,
                analyser,
                obstructionOcclusionStage,
                mixerInput,
                sharedBusFaders: Boolean(mixerInput),
                sharedBusFilters,
                sharedBusDucking,
            };
        }
        else
        {
            const flatGain = this._context.createGain();

            flatGain.connect(routeDestination);
            branch = {
                busGraphRoute,
                gain: null,
                flatGain,
                panner: null,
                analyser,
                obstructionOcclusionStage,
                mixerInput,
                sharedBusFaders: Boolean(mixerInput),
                sharedBusFilters,
                sharedBusDucking,
            };
        }
        modes.set(mode, branch);
        for (const [ rtpcName, value ] of
            emitterNodes.retiredRtpcValues
                ?? this._objectRtpcValues.get(gameObjID)
                ?? [])
        {
            this._ApplyRTPCToRouteBranch(
                branch,
                gameObjID,
                rtpcName,
                value,
            );
        }
        return branch;
    }

    /**
     * Applies one host RTPC adapter update to the legacy and graph-backed routes.
     *
     * @param {object|null} nodes The emitter node generation; nothing happens for null.
     * @param {number} gameObjID Game object.
     * @param {string} rtpcName RTPC name.
     * @param {number} value Value.
     */
    _ApplyRTPCToEmitterNodes(nodes, gameObjID, rtpcName, value)
    {
        if (!nodes)
        {
            return;
        }
        this._ApplyRTPCToLegacyEmitterNodes(
            nodes,
            gameObjID,
            rtpcName,
            value,
        );
        for (const modes of nodes.routeBranches.values())
        {
            for (const branch of modes.values())
            {
                this._ApplyRTPCToRouteBranch(
                    branch,
                    gameObjID,
                    rtpcName,
                    value,
                );
            }
        }
    }

    /**
     * Applies one host RTPC adapter update to the legacy emitter route.
     *
     * @param {object} nodes The emitter node generation.
     * @param {number} gameObjID Game object.
     * @param {string} rtpcName RTPC name.
     * @param {number} value Value.
     */
    _ApplyRTPCToLegacyEmitterNodes(nodes, gameObjID, rtpcName, value)
    {
        if (this._applyRTPC === null) return;
        this._applyRTPC({
            gameObjID,
            rtpcName,
            value,
            context: this._context,
            gain: nodes.gain.gain,
            flatGain: nodes.flatGain === null ? null : nodes.flatGain.gain,
            panner: nodes.panner,
        });
    }

    /**
     * Applies one host RTPC adapter update to one exact graph route branch.
     *
     * @param {object} branch The route branch.
     * @param {number} gameObjID Game object.
     * @param {string} rtpcName RTPC name.
     * @param {number} value Value.
     */
    _ApplyRTPCToRouteBranch(branch, gameObjID, rtpcName, value)
    {
        if (this._applyRTPC === null) return;
        this._applyRTPC({
            gameObjID,
            rtpcName,
            value,
            context: this._context,
            gain: branch.gain === null ? null : branch.gain.gain,
            flatGain: branch.flatGain === null ? null : branch.flatGain.gain,
            panner: branch.panner,
            busGraphRoute: branch.busGraphRoute,
        });
    }

    /**
     * Creates one decoded SFX voice and its independent gain stage.
     *
     * @param {object} descriptor The voice descriptor: its `buffer`, `spatial` mode, bus route and path, fades, source
     *   effects and filter readers.
     * @param {object} emitterNodes The emitter node generation.
     * @param {number} gameObjID Game object.
     * @returns {object} The voice.
     */
    _CreateVoice(descriptor, emitterNodes, gameObjID)
    {
        const busGraphRoute = this._busGraphRuntime === null
            ? null
            : this._busGraphRuntime.ResolveSfxRoute(
                descriptor.busRouteNodeId,
                {
                    ...descriptor,
                    outputBusId: descriptor.busPathIds[0],
                },
            );
        const allowAudibleAux = !descriptor.getLowPass
            && !descriptor.getLowPassAtAdditionalPercent
            && !descriptor.getHighPass
            && !descriptor.getHighPassAtAdditionalPercent;
        const mixerOwnsRouteFilters = this._busMixer !== null
            && this._busMixer.OwnsRouteStateFilters(busGraphRoute);
        const emitterRouteBranch = mixerOwnsRouteFilters && !allowAudibleAux
            ? null
            : this._GetEmitterRouteBranch(
                emitterNodes,
                gameObjID,
                descriptor.spatial,
                busGraphRoute,
            );
        const gain = this._context.createGain();
        const busVoiceActionGain =
            descriptor.busVoiceVolumeActionControlled
                ? this._context.createGain()
                : null;
        const busVoiceGain = busRtpcPathUses(
            this._busRtpcCatalog,
            descriptor.busPathIds,
            "voice-volume",
        ) ? this._context.createGain() : null;
        const busGain = descriptor.busPathIds.length
            ? this._context.createGain()
            : null;
        const fadeGain = descriptor.fadeInMs > 0
            ? this._context.createGain()
            : null;
        const transitionGain = descriptor.crossfadeMode
            || descriptor.switchFadeInMs > 0
            ? this._context.createGain()
            : null;
        const stopGain = this._context.createGain();
        const usesBusPitch = busStatePathUses(
            this._busStateCatalog,
            descriptor.busPathIds,
            "pitchCents",
        );
        const usesBusLowPass = busStatePathUses(
            this._busStateCatalog,
            descriptor.busPathIds,
            "lowPass",
        );
        const usesBusHighPass = busStatePathUses(
            this._busStateCatalog,
            descriptor.busPathIds,
            "highPass",
        );
        const sharedBusFilters = emitterRouteBranch !== null
            && emitterRouteBranch.sharedBusFilters;
        const lowPassFilter = (descriptor.getLowPass
            || descriptor.getLowPassAtAdditionalPercent
            || (usesBusLowPass && !sharedBusFilters))
            ? this._context.createBiquadFilter()
            : null;
        const highPassFilter = (descriptor.getHighPass
            || descriptor.getHighPassAtAdditionalPercent
            || (usesBusHighPass && !sharedBusFilters))
            ? this._context.createBiquadFilter()
            : null;
        const busEffectChain = emitterRouteBranch !== null
            && emitterRouteBranch.mixerInput !== null
            ? null
            : createBusEffectChain(
                this._context,
                this._busEffectCatalog,
                descriptor.busPathIds,
            );
        const sourceEffects = descriptor.sourceEffects ?? [];
        const hasBuiltInDistanceEffect = sourceEffects.some(effect =>
            effect.wetDryMixRtpcCurve !== undefined
            && effect.wetDryMixRtpcCurve.controlSource === "built-in-distance");
        const needsExternalEffectControl = sourceEffects.some(effect =>
            (effect.rtpcCurves !== undefined && effect.rtpcCurves.length > 0)
            || effect.driveRtpcCurve !== undefined);
        const canReadAllSourceEffects = !needsExternalEffectControl
            || descriptor.getSourceEffectRtpc !== null;
        const readSourceEffectRtpc = hasBuiltInDistanceEffect
            && canReadAllSourceEffects
            ? (curve, at = undefined, readControl = false) =>
            {
                if (curve.controlSource === "built-in-distance")
                {
                    const distance = EvaluateSfxBuiltInDistance(
                        emitterNodes.position,
                        this._listenerPosition,
                        emitterNodes.scalingFactor,
                    );

                    return readControl
                        ? distance
                        : evaluateWwiseRtpcCurve(curve.points, distance);
                }
                return descriptor.getSourceEffectRtpc(
                    curve,
                    at,
                    readControl,
                );
            }
            : descriptor.getSourceEffectRtpc;
        const sourceEffectChain = createWwiseEffectChain(
            this._context,
            sourceEffects,
            {
                wwiseDynamics: this._wwiseDynamics,
                wwiseDistortion: this._wwiseDistortion,
                wwiseModulation: this._wwiseModulation,
                wwiseReverb: this._wwiseReverb,
                wwiseRoomVerb: this._wwiseRoomVerb,
                wwiseMeterFeedback: this._wwiseMeterFeedback,
                sourceChannelCount:
                    descriptor.buffer.numberOfChannels ?? 1,
                readSourceEffectRtpc,
            },
        );

        if (lowPassFilter)
        {
            lowPassFilter.type = "lowpass";
            SetAudioParam(
                lowPassFilter.frequency,
                wwiseFilterPercentToHz(0),
                this._context,
            );
            SetAudioParam(
                lowPassFilter.Q,
                Math.SQRT1_2,
                this._context,
            );
        }
        if (highPassFilter)
        {
            highPassFilter.type = "highpass";
            SetAudioParam(
                highPassFilter.frequency,
                wwiseFilterPercentToHz(0, true),
                this._context,
            );
            SetAudioParam(
                highPassFilter.Q,
                Math.SQRT1_2,
                this._context,
            );
        }

        if (emitterRouteBranch)
        {
            stopGain.connect(
                emitterRouteBranch.gain
                    ?? emitterRouteBranch.flatGain,
            );
        }
        else if (descriptor.spatial)
        {
            stopGain.connect(emitterNodes.gain);
        }
        else
        {
            if (!emitterNodes.flatGain)
            {
                emitterNodes.flatGain = this._context.createGain();
                emitterNodes.flatGain.connect(
                    emitterNodes.obstructionOcclusionStage === null
                        ? emitterNodes.analyser
                        : emitterNodes.obstructionOcclusionStage.input,
                );
                // A 2D route is allocated lazily. Replay previously stored
                // object RTPCs now that adapters can finally see flatGain.
                for (const [ rtpcName, value ] of
                    emitterNodes.retiredRtpcValues
                        ?? this._objectRtpcValues.get(gameObjID)
                        ?? [])
                {
                    this._ApplyRTPCToLegacyEmitterNodes(
                        emitterNodes,
                        gameObjID,
                        rtpcName,
                        value,
                    );
                }
            }
            stopGain.connect(emitterNodes.flatGain);
        }
        const busEffectInput = busEffectChain === null
            ? stopGain
            : busEffectChain.input;

        gain.connect(
            busVoiceActionGain
                ?? busVoiceGain
                ?? transitionGain
                ?? busGain
                ?? busEffectInput,
        );
        if (busVoiceActionGain !== null)
        {
            busVoiceActionGain.connect(
                busVoiceGain ?? transitionGain ?? busGain ?? busEffectInput,
            );
        }
        if (busVoiceGain !== null)
        {
            busVoiceGain.connect(transitionGain ?? busGain ?? busEffectInput);
        }
        if (transitionGain !== null) transitionGain.connect(busGain ?? busEffectInput);
        if (busGain !== null) busGain.connect(busEffectInput);
        if (busEffectChain !== null) busEffectChain.output.connect(stopGain);
        if (transitionGain && descriptor.switchFadeInMs > 0)
        {
            SetAudioParam(
                transitionGain.gain,
                0,
                this._context,
            );
        }
        if (fadeGain)
        {
            SetAudioParam(fadeGain.gain, 0, this._context);
            fadeGain.connect(gain);
        }
        if (highPassFilter)
        {
            highPassFilter.connect(fadeGain ?? gain);
        }
        if (lowPassFilter)
        {
            lowPassFilter.connect(highPassFilter ?? fadeGain ?? gain);
        }
        if (sourceEffectChain !== null)
        {
            sourceEffectChain.output.connect(
                lowPassFilter ?? highPassFilter ?? fadeGain ?? gain,
            );
        }

        const voice = new CjsAudioBackendSfxVoice({
            gameObjID,
            descriptor,
            emitterNodes,
            busGraphRoute,
            emitterRouteBranch,
            sharedBusFilters,
            usesBusPitch,
            getBusStateProperties: at => this._ReadVoiceBusState(voice, at),
            rtpcTransitionEnd: this._RtpcTransitionEndForRecord(
                { gameObjID, emitterNodes },
                this._context.currentTime,
            ),
            controlTransitionBoundaries:
                this._ControlTransitionBoundariesForRecord(
                    { gameObjID, emitterNodes },
                    this._context.currentTime,
                ),
            nodes: {
                gain,
                busVoiceActionGain,
                busVoiceGain,
                busGain,
                fadeGain,
                transitionGain,
                stopGain,
                lowPassFilter,
                highPassFilter,
                sourceEffectInput: sourceEffectChain === null
                    ? null
                    : sourceEffectChain.input,
                sourceEffectNodes: sourceEffectChain === null
                    ? []
                    : sourceEffectChain.nodes,
                sourceEffectRtpcLane: sourceEffectChain === null
                    ? null
                    : sourceEffectChain.sourceEffectRtpcLane,
                busEffectNodes: busEffectChain === null
                    ? []
                    : busEffectChain.nodes,
            },
        });

        this._ApplyVoiceDistanceGain(voice, emitterNodes);
        this._ApplyVoiceBusActionGain(voice);
        this._ApplyVoiceBusRtpcGain(voice);
        this._ApplyVoiceBusGain(voice);
        this._ApplyVoiceFilters(voice);
        this._ApplyVoiceSourceEffects(voice);
        this._ApplyVoicePlaybackRate(voice);
        this._voiceLimitLedger.Bind(
            voice,
            descriptor.voiceLimitReservationId,
        );
        return voice;
    }

    /**
     * Starts or restarts every decoded voice owned by one logical event.
     *
     * @param {number} playingID Playing ID.
     * @param {object} record The playing record.
     * @param {object[]|null} [selectedVoices=null] The voices to start, or null for all of the record's voices.
     * @param {number|null} [batchStartContextTime=null] Context time a Continuous batch starts at, or null to use the
     *   post time.
     */
    _StartVoices(
        playingID,
        record,
        selectedVoices = null,
        batchStartContextTime = null,
    )
    {
        if (record.stopped
            || (!record.loaded && selectedVoices === null)
            || this._playing.get(playingID) !== record)
        {
            return;
        }

        const voices = selectedVoices ?? record.voices;
        const hasOrdinaryVoice = voices.some(voice =>
            !this._IsRestrictedContinuousProgramVoice(record, voice));
        const seek = hasOrdinaryVoice
            ? record.pendingSeek
            : null;
        const pendingBreak = hasOrdinaryVoice
            ? record.pendingBreak
            : false;
        const now = Number(this._context.currentTime) || 0;
        const renderQuantum = RenderQuantumSeconds(this._context);
        // Scheduling one render quantum ahead keeps every leaf of a parallel
        // event on the same still-future sample boundary.
        const startContextTime = now + renderQuantum;

        if (hasOrdinaryVoice)
        {
            record.pendingSeek = null;
            record.pendingBreak = false;
        }

        for (const voice of voices)
        {
            const programSlot = record.programSlots.get(voice.programSlotId);
            const continuous = programSlot !== undefined
                && Boolean(programSlot.continuation);

            if (pendingBreak && voice.loop && !continuous)
            {
                voice.ended = true;
                voice.stopping = true;
                this._SetSfxProgramSlotEnded(
                    playingID,
                    record,
                    voice,
                );
                continue;
            }
            if (pendingBreak && voice.loop && continuous)
            {
                voice.loop = false;
            }
            if (pendingBreak && voice.playCount > 1 && !continuous)
            {
                voice.playCount = 1;
            }
            if (voice.stopping
                || voice.pauseDepth > 0
                || voice.paused
                || voice.pausing)
            {
                continue;
            }
            const voiceStartContextTime = voice.source === null
                ? Math.max(
                    startContextTime,
                    (
                        Number.isFinite(batchStartContextTime)
                            ? batchStartContextTime
                            : record.postContextTime
                    ) + voice.delayMs / 1000,
                )
                : startContextTime;

            this._StartVoice(
                playingID,
                record,
                voice,
                this._IsRestrictedContinuousProgramVoice(record, voice)
                    ? null
                    : seek,
                voiceStartContextTime,
            );
            if (voice.ended)
            {
                this._SetSfxProgramSlotEnded(
                    playingID,
                    record,
                    voice,
                );
            }
        }

        if (batchStartContextTime === null)
        {
            const crossfadeSlots = new Set(
                voices.map(voice =>
                    record.programSlots.get(
                        voice.programSlotId,
                    ))
                    .filter(slot => slot !== undefined
                        && slot.advanceMode === "crossfade"),
            );

            for (const slot of crossfadeSlots)
            {
                if (!slot.exhausted && slot.continuation)
                {
                    this._PrepareCrossfadeSuccessor(
                        playingID,
                        record,
                        slot,
                    );
                }
            }
        }

        if (record.voices.every(voice => voice.ended))
        {
            if (record.sfxProgram)
            {
                this._MaybeFinishSfxProgram(playingID, record);
            }
            else
            {
                this._FinishSfxPlaying(playingID);
            }
        }
    }

    /**
     * Creates or replaces one Web Audio buffer source.
     *
     * @param {number} playingID Playing ID.
     * @param {object} record The playing record.
     * @param {object} voice The logical voice.
     * @param {{kind: string, value: number}|null} seek A pending seek to start at, or null.
     * @param {number} startContextTime Context time to start at, in seconds.
     */
    _StartVoice(
        playingID,
        record,
        voice,
        seek,
        startContextTime,
    )
    {
        const duration = Number(voice.buffer.duration);
        const silenceDuration = Number(voice.silenceDurationSeconds);
        // Timed Silence is a finite logical voice over one physically looping
        // zero sample. Keep its authored clock separate from buffer duration
        // so long gaps consume constant memory and transport remains seekable.
        const timedSilence = Number.isFinite(silenceDuration)
            && silenceDuration > 0;
        const effectiveDuration = timedSilence
            ? silenceDuration
            : duration;
        let logicalOffsetSeconds = 0;
        const resumed = seek !== null && seek.kind === "resume";
        const resumeRepeatRemaining = resumed
            && Number.isFinite(seek.repeatRemainingSeconds)
                ? Math.max(0, Number(seek.repeatRemainingSeconds))
                : null;

        if (resumed)
        {
            logicalOffsetSeconds = Number(seek.offsetSeconds) || 0;
        }
        else if (seek !== null && seek.kind === "ms")
        {
            logicalOffsetSeconds = seek.value / 1000;
        }
        else if (seek !== null && seek.kind === "percent"
            && Number.isFinite(effectiveDuration))
        {
            logicalOffsetSeconds = seek.value * effectiveDuration;
        }

        const loops = voice.loop;
        if (Number.isFinite(effectiveDuration) && effectiveDuration > 0)
        {
            if (loops)
            {
                logicalOffsetSeconds %= effectiveDuration;
            }
            else if (resumeRepeatRemaining === null
                && logicalOffsetSeconds >= effectiveDuration)
            {
                voice.ended = true;
                return;
            }
        }
        const offsetSeconds = timedSilence
            && Number.isFinite(duration)
            && duration > 0
                ? logicalOffsetSeconds % duration
                : logicalOffsetSeconds;

        const previous = voice.source;
        if (previous)
        {
            this._EndVoiceDucking(
                voice,
                startContextTime,
                startContextTime <= voice.startContextTime,
            );
            previous.onended = null;
            try
            {
                previous.stop(startContextTime);
            }
            catch
            {
                // already stopped
            }
            previous.disconnect();
        }

        const source = this._context.createBufferSource();
        source.buffer = voice.buffer;
        const finiteRepeats = !loops
            && (timedSilence
                || resumeRepeatRemaining !== null
                || voice.playCount > 1)
            && Number.isFinite(duration)
            && duration > 0;

        source.loop = loops || finiteRepeats;
        if (source.playbackRate
            && typeof source.playbackRate === "object"
            && "value" in source.playbackRate)
        {
            source.playbackRate.value = voice.playbackRate;
        }
        source.connect(
            voice.sourceEffectInput
                ?? voice.lowPassFilter
                ?? voice.highPassFilter
                ?? voice.fadeGain
                ?? voice.gain,
        );
        source.onended = () =>
        {
            if (voice.source === source)
            {
                if (voice.stopping)
                {
                    this._VoiceEnded(playingID, record, voice);
                }
                else if (voice.pausing
                    && voice.pauseSource === source)
                {
                    this._FinalizeSfxVoicePause(
                        voice,
                        voice.pauseContextTime,
                    );
                }
                else
                {
                    this._VoiceEnded(playingID, record, voice);
                }
            }
        };
        voice.source = source;
        voice.ended = false;
        voice.paused = false;
        voice.pausing = false;
        voice.pauseContextTime = null;
        voice.pauseSource = null;
        voice.offsetSeconds = Math.max(0, offsetSeconds);
        voice.startContextTime = startContextTime;
        voice.positionAnchorContextTime = startContextTime;
        if (!voice.fadeScheduled && voice.fadeGain)
        {
            ScheduleWwiseFade(
                voice.fadeGain.gain,
                0,
                1,
                startContextTime,
                voice.fadeInMs / 1000,
                voice.fadeCurve,
            );
            voice.fadeScheduled = true;
            voice.fadeStartContextTime = startContextTime;
        }
        if (!voice.switchFadeScheduled
            && voice.switchFadeInMs > 0
            && voice.transitionGain)
        {
            this._ScheduleVoiceCrossfade(
                voice,
                0,
                1,
                startContextTime,
                voice.switchFadeInMs / 1000,
                "crossfade-amplitude",
            );
            voice.switchFadeScheduled = true;
        }
        voice.scheduledEndContextTime = null;
        voice.repeatRemainingSeconds = null;
        voice.repeatAnchorContextTime = null;
        this._ApplyVoiceGain(voice);
        voice.sourceStarted = false;
        voice.cancelledBeforeStart = false;
        source.start(startContextTime, voice.offsetSeconds);
        voice.StartSourceEffects(startContextTime);
        voice.sourceStarted = true;
        if (finiteRepeats)
        {
            const remaining = resumeRepeatRemaining
                ?? (timedSilence
                    ? effectiveDuration - logicalOffsetSeconds
                    : duration - voice.offsetSeconds
                        + duration * (voice.playCount - 1));

            voice.repeatRemainingSeconds = remaining;
            voice.repeatAnchorContextTime = startContextTime;
            voice.scheduledEndContextTime = startContextTime
                + remaining / voice.playbackRate;
            source.stop(voice.scheduledEndContextTime);
        }
        this._ApplyVoicePlaybackRate(voice);
        voice.duckActivity = this._busDuckingController === null
            ? null
            : this._busDuckingController.ScheduleActivity(
                voice.busPathIds,
                startContextTime,
            );
    }

    /**
     * Marks one physical voice complete and closes its logical event at zero.
     *
     * @param {number} playingID Playing ID.
     * @param {object} record The playing record.
     * @param {object} voice The physical voice.
     */
    _VoiceEnded(playingID, record, voice)
    {
        // Source-owned effects share the disposable voice lifetime. In
        // particular, Web Audio's DelayNode exposes no Wwise tail-completion
        // signal, so natural completion remains the decoded dry-source
        // boundary and #FinishPlaying disconnects any residual feedback.
        this._EndVoiceDucking(
            voice,
            this._context.currentTime,
            voice.cancelledBeforeStart === true,
        );
        voice.ended = true;
        voice.DisconnectNodes();
        this._voiceLimitLedger.Release(
            record,
            voice.voiceLimitReservationId,
        );

        if (record.sfxProgram)
        {
            this._SetSfxProgramSlotEnded(
                playingID,
                record,
                voice,
            );
            this._MaybeFinishSfxProgram(playingID, record);
        }
        else if (record.voices.every(value => value.ended))
        {
            this._FinishSfxPlaying(playingID);
        }
    }

    /**
     * Marks the logical slot behind one realized program voice complete.
     *
     * @param {number} playingID Playing ID.
     * @param {object} record The playing record.
     * @param {object} voice The realized program voice.
     */
    _SetSfxProgramSlotEnded(playingID, record, voice)
    {
        this._voiceLimitLedger.Release(
            record,
            voice.voiceLimitReservationId,
        );
        if (!record.sfxProgram)
        {
            return;
        }
        const slot = record.programSlots.get(voice.programSlotId);

        if (slot)
        {
            if (slot.advanceMode === "switch")
            {
                const active = [ ...slot.voices ].filter(value =>
                    !value.ended);

                slot.voice = active.find(value =>
                    value.switchGeneration === slot.switchGeneration)
                    ?? active[0]
                    ?? null;
                slot.state = slot.continuation
                    && !slot.broken
                    && !record.stopped
                    ? "active"
                    : active.length
                        ? "voice"
                        : "ended";
                this._DisposeEndedSlotVoices(record, slot);
                return;
            }
            if (IsOverlappingAdvanceMode(slot.advanceMode))
            {
                const batch = slot.batches.get(
                    String(voice.programBatchId ?? ""),
                );

                if (batch
                    && [ ...batch.voices ].every(value => value.ended))
                {
                    batch.state = "ended";
                }
                const active = [ ...slot.voices ].filter(value =>
                    !value.ended);

                slot.voice = active[0] ?? null;
                if (this._MaybeAdvanceNestedCompletionBarrier(
                    playingID,
                    record,
                    slot,
                ))
                {
                    return;
                }
                this._UpdateOverlappingSlotState(slot);
                return;
            }
            if ([ ...slot.voices ].some(value => !value.ended))
            {
                slot.voice = [ ...slot.voices ]
                    .find(value => !value.ended) ?? null;
                return;
            }

            slot.voice = null;
            if (slot.continuation
                && !slot.broken
                && !slot.exhausted
                && !record.stopped)
            {
                this._AdvanceSfxProgramSlot(
                    playingID,
                    record,
                    slot,
                    Number(this._context.currentTime) || 0,
                );
            }
            else
            {
                slot.state = "ended";
            }
        }
    }

    /**
     * Loads and starts the next child batch of one Continuous slot.
     *
     * @param {number} playingID Playing ID.
     * @param {object} record The playing record.
     * @param {object} slot The program slot.
     * @param {number} boundaryContextTime Context time the next batch starts at, in seconds.
     * @param {boolean} [forceCompletionDelay=false] Whether a Trigger Rate or Crossfade slot advances on completion
     *   delay here instead of through its own scheduler.
     */
    _AdvanceSfxProgramSlot(
        playingID,
        record,
        slot,
        boundaryContextTime,
        forceCompletionDelay = false,
    )
    {
        const triggerRate = slot.advanceMode === "trigger-rate";

        if (triggerRate && !forceCompletionDelay)
        {
            this._AdvanceTriggerRateSlot(
                playingID,
                record,
                slot,
                boundaryContextTime,
            );
            return;
        }
        if (slot.advanceMode === "crossfade" && !forceCompletionDelay)
        {
            this._PrepareCrossfadeSuccessor(
                playingID,
                record,
                slot,
            );
            return;
        }
        if (!slot.continuation
            || slot.broken
            || record.stopped
            || this._playing.get(playingID) !== record)
        {
            slot.state = "ended";
            return;
        }

        let program;

        try
        {
            program = this._continueSfxProgram(
                slot.continuation,
                record.sfxControls,
            );
        }
        catch
        {
            slot.state = "ended";
            return;
        }

        if (!Array.isArray(program) || !program.length)
        {
            this._ExhaustSfxProgramSlot(slot);
            return;
        }

        let { play, continuation } = FindSlotPlay(program, slot.id);

        if (!play || !continuation)
        {
            this._ExhaustSfxProgramSlot(slot);
            return;
        }
        const continuationDelayMs = Math.max(
            0,
            Number(continuation.delayMs) || 0,
        );
        const pendingTransitionDelayMs = forceCompletionDelay
            ? 0
            : continuationDelayMs;
        const pendingSelections = (play.selections ?? [])
            .filter(selection =>
                selection.programSlotId === slot.id);

        if (pendingTransitionDelayMs > 0
            && pendingSelections.some(selection =>
                selection.voiceLimit !== undefined))
        {
            this._ExhaustSfxProgramSlot(slot);
            return;
        }
        try
        {
            program = this._ReserveSfxProgram(record, program);
        }
        catch
        {
            this._ExhaustSfxProgramSlot(slot);
            return;
        }
        ({ play, continuation } = FindSlotPlay(program, slot.id));
        const generation = ++slot.generation;

        slot.state = "loading";
        this._AbortSfxProgramSlot(record, slot);
        slot.controller = new AbortController();
        slot.continuation = continuation.token;
        slot.exhausted = continuation.doneAfterBatch === true;
        slot.completionBarrier =
            continuation.completionBarrier === true;
        slot.advanceMode = continuation.advance === "trigger-rate"
            ? "trigger-rate"
            : continuation.advance === "crossfade"
                ? "crossfade"
                : "completion";
        slot.crossfadeMode = continuation.crossfadeMode ?? null;
        slot.transitionDelayMs = continuationDelayMs;
        const batchSelections = (play.selections ?? [])
            .filter(selection =>
                selection.programSlotId === slot.id);
        const batchStartContextTime = boundaryContextTime
            + pendingTransitionDelayMs / 1000;
        const selectionMetadata = batchSelections.map(selection =>
            CreateProgramSelectionMetadata(
                selection,
                batchStartContextTime,
            ));

        slot.selections = selectionMetadata;
        slot.cancelledSelectionKeys =
            CreateProgramCancelledSelectionKeys(selectionMetadata);
        slot.selectionControllers = CreateProgramSelectionControllers(
            selectionMetadata,
        );
        slot.leafIndex = selectionMetadata.length
            ? Math.min(...selectionMetadata.map(selection =>
                selection.leafIndex))
            : 0;
        slot.actionTime = selectionMetadata.length
            ? Math.min(...selectionMetadata.map(selection =>
                selection.actionTime))
            : batchStartContextTime;
        slot.matchIds = [ ...new Set(selectionMetadata.flatMap(selection =>
                selection.matchIds)) ];
        this._DisposeEndedSlotVoices(record, slot);
        const overlappingBatch = IsOverlappingAdvanceMode(
            slot.advanceMode,
        ) ? slot.CreateBatch({
                id: continuation.programBatchId,
                actionTime: slot.actionTime,
                selections: slot.selections,
                selectionControllers: slot.selectionControllers,
                cancelledSelectionKeys: slot.cancelledSelectionKeys,
                controller: slot.controller,
                state: "loading",
                continuation: slot.continuation,
                exhausted: slot.exhausted,
                completionBarrier: slot.completionBarrier,
                transitionDelayMs: slot.transitionDelayMs,
                crossfadeMode: slot.crossfadeMode,
            }) : null;

        if (overlappingBatch)
        {
            if (slot.batches.has(overlappingBatch.id))
            {
                this._FailOverlappingSlot(slot);
                return;
            }
            slot.batches.set(overlappingBatch.id, overlappingBatch);
            slot.currentBatch = overlappingBatch;
        }

        Promise.resolve().then(() => this._loadBuffer(
                record.eventID,
                record.eventName,
                record.sfxControls,
                program,
            )).then(result =>
        {
            // Rendering may have paused while this boundary was acquiring.
            // Apply every now-overdue Stop before the new batch can realize.
            this._ProcessScheduledSfxActions();
            if (generation !== slot.generation
                || slot.state !== "loading"
                || record.stopped
                || this._playing.get(playingID) !== record)
            {
                return;
            }

            const descriptors = NormalizeVoiceDescriptors(
                result,
                () => !!this._isLoop(record.eventName),
            ).filter(descriptor =>
                descriptor.programSlotId === slot.id
                && !slot.cancelledSelectionKeys.has(
                    ProgramSelectionKey(descriptor),
                ));
            const voices = descriptors.map(descriptor =>
            {
                const selection = slot.selections.find(value =>
                    ProgramSelectionKey(value)
                        === ProgramSelectionKey(descriptor));

                return this._CreateVoice(
                    selection
                        ? {
                            ...descriptor,
                            actionIndex: selection.actionIndex,
                            leafIndex: selection.leafIndex,
                            actionTime: selection.actionTime,
                            busRouteNodeId: selection.busRouteNodeId,
                            matchIds: selection.matchIds,
                            busPathIds: selection.busPathIds,
                            sourceEffects: selection.sourceEffects,
                            authoredBusVolumeDb:
                                selection.authoredBusVolumeDb,
                            authoredBusMakeUpGainDb:
                                selection.authoredBusMakeUpGainDb,
                            authoredOutputBusVolumeDb:
                                selection.authoredOutputBusVolumeDb,
                            voiceLimitReservationId:
                                selection.voiceLimitReservationId,
                            crossfadeMode: slot.crossfadeMode,
                        }
                        : descriptor,
                    record.emitterNodes,
                    record.gameObjID,
                );
            });

            slot.voices.clear();
            for (const voice of voices)
            {
                voice.programSlotId = slot.id;
                ApplySlotPauseDepth(voice, slot);
                if (slot.broken && voice.loop)
                {
                    voice.loop = false;
                }
                slot.voices.add(voice);
                if (overlappingBatch !== null) overlappingBatch.voices.add(voice);
                record.voices.push(voice);
            }
            if (overlappingBatch)
            {
                overlappingBatch.state = voices.length
                    ? "voice"
                    : "ended";
            }
            slot.voice = voices[0] ?? null;

            if (!voices.length)
            {
                // A missing or aborted child made no audible progress. End
                // fail-closed instead of hot-looping an infinite container.
                slot.continuation = null;
                slot.exhausted = true;
                slot.nextTriggerContextTime = null;
                slot.completionBarrier = false;
                slot.state = [ ...slot.voices ]
                    .some(voice => !voice.ended)
                    ? "voice"
                    : "ended";
                this._MaybeFinishSfxProgram(playingID, record);
                return;
            }

            slot.state = "voice";
            this._StartVoices(
                playingID,
                record,
                voices,
                batchStartContextTime,
            );
            if (slot.advanceMode === "crossfade"
                && !slot.exhausted
                && !slot.completionBarrier
                && slot.continuation)
            {
                this._PrepareCrossfadeSuccessor(
                    playingID,
                    record,
                    slot,
                );
            }
        }).catch(() =>
        {
            if (generation === slot.generation
                && this._playing.get(playingID) === record)
            {
                slot.continuation = null;
                slot.exhausted = true;
                slot.completionBarrier = false;
                slot.nextTriggerContextTime = null;
                if (overlappingBatch)
                {
                    overlappingBatch.state = "ended";
                }
                slot.state = [ ...slot.voices ]
                    .some(voice => !voice.ended)
                    ? "voice"
                    : "ended";
                this._MaybeFinishSfxProgram(playingID, record);
            }
        }).finally(() =>
        {
            this._ReleasePendingSfxVoiceLimitReservations(record, program);
        });
    }

    /**
     * Loads one Trigger Rate child without serializing the authored clock.
     *
     * @param {number} playingID Playing ID.
     * @param {object} record The playing record.
     * @param {object} slot The program slot.
     * @param {number} boundaryContextTime Context time the child starts at, in seconds.
     */
    _AdvanceTriggerRateSlot(
        playingID,
        record,
        slot,
        boundaryContextTime,
    )
    {
        if (!slot.continuation
            || slot.broken
            || slot.exhausted
            || record.stopped
            || this._playing.get(playingID) !== record)
        {
            this._UpdateOverlappingSlotState(slot);
            return;
        }

        let program;

        try
        {
            program = this._continueSfxProgram(
                slot.continuation,
                record.sfxControls,
            );
        }
        catch
        {
            this._FailOverlappingSlot(slot);
            return;
        }

        if (!Array.isArray(program) || !program.length)
        {
            this._ExhaustSfxProgramSlot(slot);
            return;
        }

        let { play, continuation } = FindSlotPlay(program, slot.id);

        if (!play
            || (continuation
                && continuation.advance !== "trigger-rate"))
        {
            this._FailOverlappingSlot(slot);
            return;
        }
        try
        {
            program = this._ReserveSfxProgram(record, program);
        }
        catch
        {
            this._FailOverlappingSlot(slot);
            return;
        }
        ({ play, continuation } = FindSlotPlay(program, slot.id));
        // A batch without a continuation is the slot's last.
        continuation ??= { doneAfterBatch: true };

        const batchStartContextTime = Number(boundaryContextTime) || 0;
        const batchSelections = (play.selections ?? [])
            .filter(selection =>
                selection.programSlotId === slot.id);
        const selectionMetadata = batchSelections.map(selection =>
            CreateProgramSelectionMetadata(
                selection,
                batchStartContextTime,
            ));
        const selectionControllers =
            CreateProgramSelectionControllers(selectionMetadata);
        const cancelledSelectionKeys =
            CreateProgramCancelledSelectionKeys(selectionMetadata);
        const controller = new AbortController();
        const batch = slot.CreateBatch({
            id: continuation.programBatchId,
            actionTime: selectionMetadata.length
                ? Math.min(...selectionMetadata.map(selection =>
                    selection.actionTime))
                : batchStartContextTime,
            selections: selectionMetadata,
            selectionControllers,
            cancelledSelectionKeys,
            controller,
            state: "loading",
        });

        if (slot.batches.has(batch.id))
        {
            this._ReleasePendingSfxVoiceLimitReservations(
                record,
                program,
            );
            this._FailOverlappingSlot(slot);
            return;
        }
        slot.batches.set(batch.id, batch);
        slot.currentBatch = batch;
        slot.selections = batch.selections;
        slot.selectionControllers = batch.selectionControllers;
        slot.cancelledSelectionKeys = batch.cancelledSelectionKeys;
        slot.controller = batch.controller;
        slot.actionTime = batch.actionTime;
        slot.leafIndex = selectionMetadata.length
            ? Math.min(...selectionMetadata.map(selection =>
                selection.leafIndex))
            : 0;
        slot.matchIds = [ ...new Set(selectionMetadata.flatMap(selection =>
                selection.matchIds)) ];
        slot.continuation = continuation.token ?? null;
        slot.exhausted = continuation.doneAfterBatch === true;
        slot.completionBarrier =
            continuation.completionBarrier === true;
        slot.transitionDelayMs = Math.max(
            0,
            Number(continuation.delayMs) || 0,
        );
        slot.state = "active";
        this._ArmTriggerRateSlot(slot);
        this._DisposeEndedSlotVoices(record, slot);

        if (!selectionMetadata.length)
        {
            this._ReleasePendingSfxVoiceLimitReservations(
                record,
                program,
            );
            batch.state = "ended";
            this._UpdateOverlappingSlotState(slot);
            this._MaybeAdvanceNestedCompletionBarrier(
                playingID,
                record,
                slot,
            );
            this._MaybeFinishSfxProgram(playingID, record);
            return;
        }

        Promise.resolve().then(() => this._loadBuffer(
                record.eventID,
                record.eventName,
                record.sfxControls,
                program,
            )).then(result =>
        {
            this._ProcessScheduledSfxActions();
            if (batch.state !== "loading"
                || slot.broken
                || record.stopped
                || this._playing.get(playingID) !== record)
            {
                return;
            }

            const descriptors = NormalizeVoiceDescriptors(
                result,
                () => !!this._isLoop(record.eventName),
            ).filter(descriptor =>
                descriptor.programSlotId === slot.id
                && descriptor.programBatchId === batch.id
                && !batch.cancelledSelectionKeys.has(
                    ProgramSelectionKey(descriptor),
                ));
            const voices = descriptors.map(descriptor =>
            {
                const selection = batch.selections.find(value =>
                    ProgramSelectionKey(value)
                        === ProgramSelectionKey(descriptor));

                return this._CreateVoice(
                    selection
                        ? {
                            ...descriptor,
                            actionIndex: selection.actionIndex,
                            leafIndex: selection.leafIndex,
                            actionTime: selection.actionTime,
                            busRouteNodeId: selection.busRouteNodeId,
                            matchIds: selection.matchIds,
                            busPathIds: selection.busPathIds,
                            sourceEffects: selection.sourceEffects,
                            authoredBusVolumeDb:
                                selection.authoredBusVolumeDb,
                            authoredBusMakeUpGainDb:
                                selection.authoredBusMakeUpGainDb,
                            authoredOutputBusVolumeDb:
                                selection.authoredOutputBusVolumeDb,
                            voiceLimitReservationId:
                                selection.voiceLimitReservationId,
                        }
                        : descriptor,
                    record.emitterNodes,
                    record.gameObjID,
                );
            });

            for (const voice of voices)
            {
                voice.programSlotId = slot.id;
                voice.programBatchId = batch.id;
                ApplySlotPauseDepth(voice, slot);
                batch.voices.add(voice);
                slot.voices.add(voice);
                record.voices.push(voice);
            }
            slot.voice = voices[0]
                ?? [ ...slot.voices ].find(voice => !voice.ended)
                ?? null;

            if (!voices.length)
            {
                const intentionallyCancelled = batch.selections.every(
                    selection => batch.cancelledSelectionKeys.has(
                        ProgramSelectionKey(selection),
                    ),
                );

                batch.state = intentionallyCancelled
                    ? "cancelled"
                    : "ended";
                if (!intentionallyCancelled)
                {
                    this._FailOverlappingSlot(slot);
                }
                else
                {
                    this._UpdateOverlappingSlotState(slot);
                    this._MaybeAdvanceNestedCompletionBarrier(
                        playingID,
                        record,
                        slot,
                    );
                }
                this._MaybeFinishSfxProgram(playingID, record);
                return;
            }

            batch.state = "voice";
            this._UpdateOverlappingSlotState(slot);
            this._StartVoices(
                playingID,
                record,
                voices,
                batchStartContextTime,
            );
        }).catch(() =>
        {
            if ((batch.state === "loading"
                    || batch.state === "voice")
                && this._playing.get(playingID) === record)
            {
                this._DiscardTriggerRateBatch(
                    record,
                    slot,
                    batch,
                );
                this._FailOverlappingSlot(slot);
                this._MaybeFinishSfxProgram(playingID, record);
            }
        }).finally(() =>
        {
            this._ReleasePendingSfxVoiceLimitReservations(record, program);
        });
    }

    /**
     * Prefetches and schedules one duration-clamped Crossfade successor.
     *
     * @param {number} playingID Playing ID.
     * @param {object} record The playing record.
     * @param {object} slot The program slot.
     */
    _PrepareCrossfadeSuccessor(
        playingID,
        record,
        slot,
    )
    {
        if (slot.advanceMode !== "crossfade"
            || slot.preparingCrossfade
            || slot.preparedBatch
            || slot.completionBarrier
            || !slot.continuation
            || slot.broken
            || slot.exhausted
            || record.stopped
            || this._playing.get(playingID) !== record)
        {
            this._UpdateOverlappingSlotState(slot);
            return;
        }

        const outgoingBatch = slot.currentBatch;
        const outgoingVoices = [
            ...outgoingBatch.voices,
        ];

        if (outgoingVoices.length !== 1)
        {
            this._FailOverlappingSlot(slot);
            return;
        }
        const outgoingVoice = outgoingVoices[0];
        const now = Number(this._context.currentTime) || 0;
        const timing = outgoingVoice.ended
            ? {
                boundary:
                    now + RenderQuantumSeconds(this._context),
                duration: 0,
                naturalEnd:
                    now + RenderQuantumSeconds(this._context),
            }
            : CrossfadeTiming(
                outgoingVoice,
                slot.transitionDelayMs,
            );

        if (!timing)
        {
            this._FailOverlappingSlot(slot);
            return;
        }

        let program;
        let transaction = null;

        try
        {
            if (!this._prepareSfxProgram)
            {
                this._FailOverlappingSlot(slot);
                return;
            }
            transaction = this._prepareSfxProgram(
                slot.continuation,
                record.sfxControls,
            );
            program = transaction.program;
        }
        catch
        {
            this._FailOverlappingSlot(slot);
            return;
        }

        if (!Array.isArray(program) || !program.length)
        {
            transaction.rollback();
            this._ExhaustSfxProgramSlot(slot);
            return;
        }

        let { play, continuation } = FindSlotPlay(program, slot.id);

        if (!play
            || !continuation
            || continuation.advance !== "crossfade"
            || (continuation.crossfadeMode !== "crossfade-amplitude"
                && continuation.crossfadeMode !== "crossfade-power"))
        {
            transaction.rollback();
            this._FailOverlappingSlot(slot);
            return;
        }

        let batchSelections = (play.selections ?? [])
            .filter(selection =>
                selection.programSlotId === slot.id);

        if (batchSelections.length !== 1)
        {
            transaction.rollback();
            this._FailOverlappingSlot(slot);
            return;
        }
        if (batchSelections[0].voiceLimit !== undefined)
        {
            transaction.rollback();
            this._FailOverlappingSlot(slot);
            return;
        }

        try
        {
            program = this._ReserveSfxProgram(record, program);
        }
        catch
        {
            transaction.rollback();
            this._FailOverlappingSlot(slot);
            return;
        }
        ({ play, continuation } = FindSlotPlay(program, slot.id));
        batchSelections = (play.selections ?? []).filter(selection =>
            selection.programSlotId === slot.id);

        const selectionMetadata = batchSelections.map(selection =>
            CreateProgramSelectionMetadata(
                selection,
                timing.boundary,
            ));
        const selectionControllers =
            CreateProgramSelectionControllers(selectionMetadata);
        const cancelledSelectionKeys =
            CreateProgramCancelledSelectionKeys(selectionMetadata);
        const controller = new AbortController();
        const batch = slot.CreateBatch({
            id: continuation.programBatchId,
            actionTime: selectionMetadata[0].actionTime,
            selections: selectionMetadata,
            selectionControllers,
            cancelledSelectionKeys,
            controller,
            state: "loading",
            continuation: continuation.token,
            exhausted: continuation.doneAfterBatch === true,
            completionBarrier:
                continuation.completionBarrier === true,
            transitionDelayMs: Math.max(
                0,
                Number(continuation.delayMs) || 0,
            ),
            crossfadeMode: continuation.crossfadeMode,
            transaction,
        });

        if (slot.batches.has(batch.id))
        {
            transaction.rollback();
            this._FailOverlappingSlot(slot);
            return;
        }

        slot.preparingCrossfade = true;
        slot.batches.set(batch.id, batch);
        slot.state = "active";

        Promise.resolve().then(() => this._loadBuffer(
                record.eventID,
                record.eventName,
                record.sfxControls,
                program,
            )).then(result =>
        {
            this._ProcessScheduledSfxActions();
            if (batch.state !== "loading"
                || slot.broken
                || record.stopped
                || this._playing.get(playingID) !== record)
            {
                return;
            }

            const descriptors = NormalizeVoiceDescriptors(
                result,
                () => !!this._isLoop(record.eventName),
            ).filter(descriptor =>
                descriptor.programSlotId === slot.id
                && descriptor.programBatchId === batch.id
                && !batch.cancelledSelectionKeys.has(
                    ProgramSelectionKey(descriptor),
                ));

            if (descriptors.length !== 1)
            {
                batch.state = "ended";
                this._FailOverlappingSlot(slot);
                this._MaybeFinishSfxProgram(playingID, record);
                return;
            }

            const now = Number(this._context.currentTime) || 0;
            const boundary = outgoingVoice.ended
                ? now + RenderQuantumSeconds(this._context)
                : Math.max(
                    timing.boundary,
                    now + RenderQuantumSeconds(this._context),
                );
            const selection = batch.selections[0];
            const actionTime = boundary
                + Math.max(
                    0,
                    Number(descriptors[0].delayMs) || 0,
                ) / 1000;
            const voice = this._CreateVoice(
                {
                    ...descriptors[0],
                    actionIndex: selection.actionIndex,
                    leafIndex: selection.leafIndex,
                    actionTime,
                    busRouteNodeId: selection.busRouteNodeId,
                    matchIds: selection.matchIds,
                    busPathIds: selection.busPathIds,
                    sourceEffects: selection.sourceEffects,
                    authoredBusVolumeDb:
                        selection.authoredBusVolumeDb,
                    authoredBusMakeUpGainDb:
                        selection.authoredBusMakeUpGainDb,
                    authoredOutputBusVolumeDb:
                        selection.authoredOutputBusVolumeDb,
                    voiceLimitReservationId:
                        selection.voiceLimitReservationId,
                    crossfadeMode:
                        continuation.crossfadeMode,
                },
                record.emitterNodes,
                record.gameObjID,
            );

            voice.programSlotId = slot.id;
            voice.programBatchId = batch.id;
            ApplySlotPauseDepth(voice, slot);
            SetAudioParam(
                voice.transitionGain.gain,
                0,
                this._context,
            );
            batch.actionTime = actionTime;
            batch.voices.add(voice);
            slot.voices.add(voice);
            record.voices.push(voice);
            batch.state = "voice";
            slot.preparingCrossfade = false;
            slot.preparedBatch = batch;
            slot.nextTriggerContextTime = actionTime;
            slot.voice = outgoingVoice.ended
                ? voice
                : outgoingVoice;

            this._StartVoices(
                playingID,
                record,
                [ voice ],
                boundary,
            );

            const overlap = outgoingVoice.ended
                ? 0
                : Math.max(
                    0,
                    Math.min(
                        timing.duration,
                        timing.naturalEnd
                            - voice.startContextTime,
                    ),
                );

            if (overlap > 0)
            {
                this._ScheduleVoiceCrossfade(
                    outgoingVoice,
                    1,
                    0,
                    voice.startContextTime,
                    overlap,
                    slot.crossfadeMode,
                );
                this._ScheduleVoiceCrossfade(
                    voice,
                    0,
                    1,
                    voice.startContextTime,
                    overlap,
                    slot.crossfadeMode,
                );
            }
            else
            {
                SetAudioParam(
                    voice.transitionGain.gain,
                    1,
                    this._context,
                );
            }

            this._DisposeEndedSlotVoices(record, slot);
            this._UpdateOverlappingSlotState(slot);
        }).catch(() =>
        {
            if (this._playing.get(playingID) === record)
            {
                slot.preparingCrossfade = false;
                if (batch.voices.size)
                {
                    this._DiscardTriggerRateBatch(
                        record,
                        slot,
                        batch,
                    );
                }
                else
                {
                    batch.state = "ended";
                }
                this._FailOverlappingSlot(slot);
                this._MaybeFinishSfxProgram(playingID, record);
            }
        }).finally(() =>
        {
            this._ReleasePendingSfxVoiceLimitReservations(record, program);
        });
    }

    /**
     * Removes a failed physical batch without touching earlier overlap tails.
     *
     * @param {object} record The playing record.
     * @param {object} slot The program slot.
     * @param {object} batch The failed batch.
     */
    _DiscardTriggerRateBatch(record, slot, batch)
    {
        const now = Number(this._context.currentTime) || 0;

        for (const voice of batch.voices)
        {
            this._EndVoiceDucking(
                voice,
                now,
                voice.sourceStarted !== true
                    || voice.startContextTime > now
                    || voice.cancelledBeforeStart === true,
            );
            this._voiceLimitLedger.Release(
                record,
                voice.voiceLimitReservationId,
            );
            if (voice.source && !voice.ended)
            {
                voice.source.onended = null;
                try
                {
                    voice.source.stop(now);
                }
                catch
                {
                    // already stopped
                }
            }
            voice.ended = true;
        }
        this._SettleCrossfadeBatchTransaction(batch, now);
        batch.state = "ended";
        this._DisposeEndedSlotVoices(record, slot);
    }

    /**
     * Cancels one Trigger Rate traversal after an acquisition failure.
     *
     * @param {object} slot The program slot.
     */
    _FailOverlappingSlot(slot)
    {
        const record = this._playing.get(slot.playingID);

        slot.continuation = null;
        slot.exhausted = true;
        slot.completionBarrier = false;
        slot.nextTriggerContextTime = null;
        slot.preparingCrossfade = false;
        this._SettleCrossfadeBatchTransaction(
            slot.preparedBatch,
        );
        slot.preparedBatch = null;
        for (const batch of slot.batches.values())
        {
            this._SettleCrossfadeBatchTransaction(batch);
            if (batch.state === "loading"
                || batch.state === "pending")
            {
                batch.state = "cancelled";
                if (record)
                {
                    this._AbortSfxProgramBatch(record, batch);
                }
                else
                {
                    batch.Abort();
                }
            }
        }
        this._UpdateOverlappingSlotState(slot);
    }

    /**
     * Derives logical Trigger Rate activity from cadence, loads, and tails.
     *
     * @param {object} slot The program slot.
     */
    _UpdateOverlappingSlotState(slot)
    {
        const activeVoices = [ ...slot.voices ]
            .filter(voice => !voice.ended);
        const acquiring = [ ...slot.batches.values() ]
            .some(batch =>
                batch.state === "loading"
                || batch.state === "pending");
        const scheduled = Boolean(
            slot.continuation
            && !slot.broken
            && !slot.exhausted
            && (Number.isFinite(slot.nextTriggerContextTime)
                || slot.completionBarrier),
        );

        slot.voice = activeVoices[0] ?? null;
        slot.state = activeVoices.length || acquiring || scheduled
            ? "active"
            : "ended";
    }

    /**
     * Restarts one qualified nested scheduler after every dry voice tail.
     *
     * @param {number} playingID Playing ID.
     * @param {object} record The playing record.
     * @param {object} slot The program slot.
     * @returns {boolean} Whether the scheduler restarted.
     */
    _MaybeAdvanceNestedCompletionBarrier(playingID, record, slot)
    {
        if (!IsOverlappingAdvanceMode(slot.advanceMode)
            || !slot.completionBarrier
            || !slot.continuation
            || slot.broken
            || slot.exhausted
            || record.stopped
            || this._playing.get(playingID) !== record
            || [ ...slot.voices ].some(voice => !voice.ended)
            || [ ...slot.batches.values() ].some(batch =>
                batch.state === "loading" || batch.state === "pending"))
        {
            return false;
        }

        const forceCompletionDelay = slot.advanceMode === "crossfade";

        slot.completionBarrier = false;
        this._AdvanceSfxProgramSlot(
            playingID,
            record,
            slot,
            Number(this._context.currentTime) || 0,
            forceCompletionDelay,
        );
        return true;
    }

    /**
     * Commits prefetched choices already heard by the Web Audio clock.
     */
    _CommitHeardCrossfadeTransactions()
    {
        const now = this._context.currentTime;

        for (const record of this._playing.values())
        {
            for (const slot of record.programSlots.values())
            {
                this._SettleCrossfadeBatchTransaction(
                    slot.preparedBatch,
                    now,
                    false,
                );
            }
        }
    }

    /**
     * Commits a heard Crossfade choice or rolls back an unheard discard.
     *
     * @param {object|null} batch The Crossfade batch; nothing happens without a transaction.
     * @param {number} [now] Context time, in seconds; the current time when omitted.
     * @param {boolean} [rollbackUnheard=true] Whether an unheard choice is rolled back.
     */
    _SettleCrossfadeBatchTransaction(
        batch,
        now = this._context.currentTime,
        rollbackUnheard = true,
    )
    {
        if (batch === null || batch.transaction === null)
        {
            return;
        }
        const heard = [ ...batch.voices ].some(voice =>
            voice.sourceStarted === true
            && voice.cancelledBeforeStart !== true
            && Number.isFinite(voice.startContextTime)
            && voice.startContextTime <= now);

        if (heard)
        {
            batch.transaction.commit();
            batch.transaction = null;
        }
        else if (rollbackUnheard)
        {
            batch.transaction.rollback();
            batch.transaction = null;
        }
    }

    /**
     * Stops scheduling one traversal while preserving audible overlap tails.
     *
     * @param {object} slot The program slot.
     */
    _ExhaustSfxProgramSlot(slot)
    {
        slot.continuation = null;
        slot.exhausted = true;
        slot.completionBarrier = false;
        slot.nextTriggerContextTime = null;
        if (IsOverlappingAdvanceMode(slot.advanceMode))
        {
            this._UpdateOverlappingSlotState(slot);
        }
        else
        {
            slot.state = [ ...slot.voices ].some(voice => !voice.ended)
                ? "voice"
                : "ended";
        }
    }

    /**
     * Disconnects completed voices before a long-running slot advances.
     *
     * @param {object} record The playing record.
     * @param {object} slot The program slot.
     */
    _DisposeEndedSlotVoices(record, slot)
    {
        for (const voice of [ ...slot.voices ])
        {
            if (!voice.ended)
            {
                continue;
            }
            const now = Number(this._context.currentTime) || 0;

            this._EndVoiceDucking(
                voice,
                now,
                voice.sourceStarted !== true
                    || voice.startContextTime > now
                    || voice.cancelledBeforeStart === true,
            );
            this._voiceLimitLedger.Release(
                record,
                voice.voiceLimitReservationId,
            );
            voice.DisconnectNodes();
            slot.voices.delete(voice);
            const index = record.voices.indexOf(voice);

            if (index !== -1)
            {
                record.voices.splice(index, 1);
            }
        }
        for (const [ id, batch ] of slot.batches)
        {
            if (batch !== slot.currentBatch
                && batch !== slot.preparedBatch
                && (batch.state === "ended"
                    || batch.state === "cancelled")
                && [ ...batch.voices ].every(voice => voice.ended))
            {
                slot.batches.delete(id);
            }
        }
    }

    /**
     * Re-evaluates authored live gain and playback-rate controls.
     *
     * @param {number|null} [gameObjID=null] Game object whose voices are refreshed, or null for all.
     * @param {number|null} [transitionEnd=null] An extra future transition boundary, in context seconds, or null.
     * @param {string|null} [rtpcName=null] The game-object RTPC that changed, which limits the refresh to the voices
     *   that read it; null refreshes every voice in scope.
     */
    _RefreshSfxControls(gameObjID = null, transitionEnd = null, rtpcName = null)
    {
        if (this._deferSfxControlRefresh)
        {
            this._DeferSfxControlRefresh(gameObjID, rtpcName);
            return;
        }
        const now = this._context.currentTime;
        const explicit = Number(transitionEnd);
        const addExplicit = Number.isFinite(explicit) && explicit > now;

        for (const record of this._playing.values())
        {
            if (!record.sfx
                || (gameObjID !== null && record.gameObjID !== gameObjID)
                || (gameObjID !== null
                    && record.emitterNodes
                        !== this._emitterNodes.get(record.gameObjID)))
            {
                continue;
            }
            const voices = record.voices;
            // The record's boundaries, made for its first refreshed voice and shared by the rest; nothing writes to them.
            let boundaries = null;

            for (let i = 0; i < voices.length; i++)
            {
                const voice = voices[i];

                if (voice.ended || !VoiceReadsObjectRtpc(voice, rtpcName))
                {
                    continue;
                }
                if (boundaries === null)
                {
                    boundaries = this._ControlTransitionBoundariesForRecord(record, now);
                    if (addExplicit && !boundaries.includes(explicit))
                    {
                        boundaries = boundaries.concat(explicit).sort(CompareNumbers);
                    }
                }
                voice.controlTransitionBoundaries = boundaries;
                voice.rtpcTransitionEnd = boundaries.length === 0
                    ? now
                    : boundaries[boundaries.length - 1];
                this._ApplyVoiceGain(voice);
                // Bus controls read global RTPCs, States and Bus targets, which a game-object RTPC never moves.
                if (rtpcName === null)
                {
                    this._ApplyVoiceBusRtpcGain(voice);
                    this._ApplyVoiceBusGain(voice);
                }
                this._ApplyVoiceFilters(voice);
                this._ApplyVoiceSourceEffects(voice);
                this._ApplyVoicePlaybackRate(voice);
            }
        }
        if (this._busMixer !== null) this._busMixer.RefreshBusControls();
    }

    /**
     * Records a refresh held while a batch of changes runs, for the flush that ends the batch.
     *
     * @param {number|null} gameObjID Game object whose voices are refreshed, or null for all.
     * @param {string|null} rtpcName The game-object RTPC that changed, or null for every voice in scope.
     */
    _DeferSfxControlRefresh(gameObjID, rtpcName)
    {
        if (gameObjID === null)
        {
            this._deferredRefreshAll = true;
            return;
        }
        this._deferredRefreshObjects.push(gameObjID);
        this._deferredRefreshNames.push(rtpcName);
    }

    /**
     * Runs the refreshes held while a batch of changes ran: every playing sound once when any of them covered all,
     * otherwise each held game object, limited to the RTPC it wrote.
     */
    _FlushDeferredSfxControlRefresh()
    {
        const objects = this._deferredRefreshObjects;
        const names = this._deferredRefreshNames;

        if (this._deferredRefreshAll)
        {
            this._deferredRefreshAll = false;
            objects.length = 0;
            names.length = 0;
            this._RefreshSfxControls();
            return;
        }
        for (let i = 0; i < objects.length; i++)
        {
            this._RefreshSfxControls(objects[i], null, names[i]);
        }
        objects.length = 0;
        names.length = 0;
    }

    /**
     * Re-evaluates the live Voice Volume contribution during transitions.
     *
     * @param {number|null} [gameObjID=null] Game object whose voices are refreshed, or null for all.
     */
    _RefreshSfxVoiceVolumes(gameObjID = null)
    {
        if (this._deferSfxControlRefresh)
        {
            this._deferredRefreshAll = true;
            return;
        }
        for (const record of this._playing.values())
        {
            if (!record.sfx
                || (gameObjID !== null
                    && record.gameObjID !== gameObjID))
            {
                continue;
            }
            for (const voice of record.voices)
            {
                if (!voice.ended)
                {
                    this._ApplyVoiceGain(voice);
                }
            }
        }
    }

    /**
     * Re-evaluates Bus-target Voice Volume before shared Bus processing.
     *
     * @param {number|null} [gameObjID=null] Game object whose voices are refreshed, or null for all.
     */
    _RefreshSfxBusVoiceVolumes(gameObjID = null)
    {
        if (this._deferSfxControlRefresh)
        {
            this._deferredRefreshAll = true;
            return;
        }
        for (const record of this._playing.values())
        {
            if (!record.sfx
                || (gameObjID !== null
                    && record.gameObjID !== gameObjID))
            {
                continue;
            }
            for (const voice of record.voices)
            {
                if (!voice.ended)
                {
                    this._ApplyVoiceBusActionGain(voice);
                }
            }
        }
    }

    /**
     * Re-evaluates live Wwise Bus Volume contributions.
     *
     * @param {number|null} [gameObjID=null] Game object whose voices are refreshed, or null for all.
     */
    _RefreshSfxBusVolumes(gameObjID = null)
    {
        if (this._deferSfxControlRefresh)
        {
            this._deferredRefreshAll = true;
            return;
        }
        for (const record of this._playing.values())
        {
            if (!record.sfx
                || (gameObjID !== null
                    && record.gameObjID !== gameObjID))
            {
                continue;
            }
            for (const voice of record.voices)
            {
                if (!voice.ended)
                {
                    this._ApplyVoiceBusGain(voice);
                }
            }
        }
    }

    /**
     * Re-evaluates the live Voice Pitch contribution during transitions.
     *
     * @param {number|null} [gameObjID=null] Game object whose voices are refreshed, or null for all.
     */
    _RefreshSfxVoicePitches(gameObjID = null)
    {
        if (this._deferSfxControlRefresh)
        {
            this._deferredRefreshAll = true;
            return;
        }
        for (const record of this._playing.values())
        {
            if (!record.sfx
                || (gameObjID !== null
                    && record.gameObjID !== gameObjID))
            {
                continue;
            }
            for (const voice of record.voices)
            {
                if (!voice.ended)
                {
                    this._ApplyVoicePlaybackRate(voice);
                }
            }
        }
    }

    /**
     * Re-evaluates live Voice LPF and HPF action contributions.
     *
     * @param {number|null} [gameObjID=null] Game object whose voices are refreshed, or null for all.
     */
    _RefreshSfxVoiceFilters(gameObjID = null)
    {
        if (this._deferSfxControlRefresh)
        {
            this._deferredRefreshAll = true;
            return;
        }
        for (const record of this._playing.values())
        {
            if (!record.sfx
                || (gameObjID !== null
                    && record.gameObjID !== gameObjID))
            {
                continue;
            }
            for (const voice of record.voices)
            {
                if (!voice.ended)
                {
                    this._ApplyVoiceFilters(voice);
                }
            }
        }
    }

    /**
     * Applies one voice descriptor's current safe linear gain.
     *
     * @param {object} voice The voice.
     * @param {boolean} [smoothDistance=false] Whether the distance gain change is smoothed.
     */
    _ApplyVoiceGain(voice, smoothDistance = false)
    {
        const param = voice.gain.gain;

        if (voice.getGainAtVoiceVolumeDb
            && voice.voiceVolumeStates instanceof Map)
        {
            ScheduleVoiceVolumeGain(
                param,
                voice,
                this._context,
                smoothDistance,
            );
            return;
        }

        let value = 1;

        try
        {
            value = voice.getGain(
                this._context.currentTime,
            );
        }
        catch
        {
            value = 1;
        }

        const gain = Number(value);
        const authored = Number.isFinite(gain) ? Math.max(0, gain) : 1;
        const target = authored * (
            Number.isFinite(voice.distanceGainValue)
                ? Math.max(0, voice.distanceGainValue)
                : 1
        );

        if (smoothDistance)
        {
            SetSpatialAudioParam(
                param,
                target,
                this._context,
                true,
            );
        }
        else
        {
            SetAudioParam(
                param,
                target,
                this._context,
            );
        }
    }

    /**
     * Re-evaluates per-voice distance gains after listener/emitter changes.
     *
     * @param {object|null} [emitterNodes=null] The emitter node generation whose voices are refreshed, or null for all.
     * @param {boolean} [smooth=true] Whether the change is smoothed.
     */
    _RefreshDistanceGains(emitterNodes = null, smooth = true)
    {
        for (const record of this._playing.values())
        {
            if (!record.sfx
                || (emitterNodes !== null
                    && record.emitterNodes !== emitterNodes))
            {
                continue;
            }
            for (const voice of record.voices)
            {
                if (!voice.ended)
                {
                    this._ApplyVoiceDistanceGain(
                        voice,
                        record.emitterNodes,
                        smooth,
                    );
                    this._ApplyVoiceSourceEffects(voice, smooth);
                }
            }
        }
    }

    /**
     * Applies one spatial voice's authored or compatibility distance gain.
     *
     * @param {object} voice The voice.
     * @param {object} emitterNodes The voice's emitter node generation.
     * @param {boolean} [smooth=false] Whether the change is smoothed.
     */
    _ApplyVoiceDistanceGain(voice, emitterNodes, smooth = false)
    {
        if (!voice.spatial)
        {
            return;
        }
        voice.distanceGainValue = EvaluateSfxDistanceGain({
            curve: voice.dryVolumeCurve,
            emitterPosition: emitterNodes.position,
            listenerPosition: this._listenerPosition,
            scalingFactor: emitterNodes.scalingFactor,
            distanceScale: this._distanceScale,
        });

        this._ApplyVoiceGain(voice, smooth);
    }

    /**
     * Applies the current authored Wwise bus contribution to one voice.
     *
     * @param {object} voice The voice.
     */
    _ApplyVoiceBusGain(voice)
    {
        if (!voice.busGain)
        {
            return;
        }
        ScheduleBusVolumeGain(
            voice.busGain.gain,
            voice,
            this._context,
            this._busRtpcCatalog,
            this._readGlobalRtpc,
            this._busStateCatalog,
            this._readStatePropertyWeights,
            this._busDuckingController,
        );
    }

    /**
     * Applies Bus-target Voice Volume before Bus effects and faders.
     *
     * @param {object} voice The voice.
     */
    _ApplyVoiceBusActionGain(voice)
    {
        if (!voice.busVoiceActionGain)
        {
            return;
        }
        ScheduleBusVoiceActionGain(
            voice.busVoiceActionGain.gain,
            voice,
            this._context,
        );
    }

    /**
     * Applies Audio Bus Voice Volume RTPCs before Bus Volume/effects.
     *
     * @param {object} voice The voice.
     */
    _ApplyVoiceBusRtpcGain(voice)
    {
        if (!voice.busVoiceGain)
        {
            return;
        }
        ScheduleBusVoiceRtpcGain(
            voice.busVoiceGain.gain,
            voice,
            this._context,
            this._busRtpcCatalog,
            this._readGlobalRtpc,
        );
    }

    /**
     * Reapplies duck envelopes after either engine changes bus activity.
     */
    _RefreshBusDucking()
    {
        for (const record of this._playing.values())
        {
            for (const voice of record.voices)
            {
                if (!voice.ended) this._ApplyVoiceBusGain(voice);
            }
        }
        if (this._musicEngine !== null) this._musicEngine.RefreshBusDucking();
        if (this._busMixer !== null) this._busMixer.RefreshBusControls();
    }

    /**
     * Settles one disposable source's bus activity exactly once.
     *
     * @param {object} voice The voice.
     * @param {number} at Context time, in seconds.
     * @param {boolean} [cancel=false] Whether the activity is cancelled instead of ended.
     * @returns {boolean} Whether the activity settled now; false when the voice had none or it had already settled.
     */
    _EndVoiceDucking(voice, at, cancel = false)
    {
        const activity = voice.duckActivity;

        if (!activity) return false;
        voice.duckActivity = null;
        return cancel ? activity.Cancel(at) : activity.End(at);
    }

    /**
     * Applies live Wwise LPF/HPF percentages to per-voice WebAudio filters.
     *
     * @param {object} voice The voice.
     */
    _ApplyVoiceFilters(voice)
    {
        const now = this._context.currentTime;

        if (voice.lowPassFilter !== null)
        {
            CollectFutureBoundaries(voice.controlTransitionBoundaries, now);
            CollectTargetBoundaries(voice.voiceLowPassStates, voice.matchIds, now);
            ApplyVoiceFilter(
                voice.lowPassFilter,
                (additional, at) => ReadVoiceFilterPercent(
                    voice.getLowPassAtAdditionalPercent,
                    voice.getLowPass,
                    additional,
                    at,
                ),
                at => voice.sharedBusFilters ? 0 : voice.getBusStateProperties(at).lowPass,
                false,
                this._context,
                TakeBoundaries(),
            );
        }
        if (voice.highPassFilter !== null)
        {
            CollectFutureBoundaries(voice.controlTransitionBoundaries, now);
            CollectTargetBoundaries(voice.voiceHighPassStates, voice.matchIds, now);
            ApplyVoiceFilter(
                voice.highPassFilter,
                (additional, at) => ReadVoiceFilterPercent(
                    voice.getHighPassAtAdditionalPercent,
                    voice.getHighPass,
                    additional,
                    at,
                ),
                at => voice.sharedBusFilters ? 0 : voice.getBusStateProperties(at).highPass,
                true,
                this._context,
                TakeBoundaries(),
            );
        }
    }

    /**
     * Applies live RTPC automation to qualified source-effect parameters.
     *
     * @param {object} voice The voice.
     * @param {boolean} [smooth=false] Whether the change is smoothed.
     */
    _ApplyVoiceSourceEffects(voice, smooth = false)
    {
        if (voice.sourceEffectRtpcLane !== null)
        {
            voice.sourceEffectRtpcLane.Apply(
                voice.controlTransitionBoundaries ?? [],
                smooth,
            );
        }
    }

    /**
     * Advances one live voice's media and finite-repeat clocks to a context time.
     *
     * @param {object} voice The voice.
     * @param {number} contextTime Context time, in seconds.
     */
    _AdvanceSfxVoiceTransport(voice, contextTime)
    {
        const anchor = Number(voice.positionAnchorContextTime);
        const time = Number(contextTime);
        const rate = Number(voice.playbackRate);
        const variablePitch = UsesVoicePitchAutomation(voice);

        if (!voice.source
            || voice.positionAnchorContextTime === null
            || !Number.isFinite(anchor)
            || !Number.isFinite(time)
            || (!variablePitch
                && (!Number.isFinite(rate) || rate <= 0))
            || time <= anchor)
        {
            return;
        }

        const endRate = variablePitch
            ? EvaluateVoicePitchPlaybackRate(voice, time)
            : rate;
        // When one rate holds over the whole interval, the media advance is that rate times the interval.
        const elapsedMedia = !variablePitch
            || this._VoicePitchHolds(voice, anchor, time)
            ? (time - anchor) * endRate
            : IntegrateVoicePitchPlaybackRate(voice, anchor, time);
        const duration = Number(voice.buffer.duration);
        let offset = Math.max(0, Number(voice.offsetSeconds) || 0)
            + elapsedMedia;

        if (Number.isFinite(duration) && duration > 0)
        {
            if (voice.loop || voice.repeatRemainingSeconds !== null)
            {
                offset %= duration;
            }
            else
            {
                offset = Math.min(offset, duration);
            }
        }
        voice.offsetSeconds = offset;
        voice.positionAnchorContextTime = time;
        if (variablePitch)
        {
            voice.playbackRate = endRate;
        }

        if (voice.repeatRemainingSeconds !== null)
        {
            voice.repeatRemainingSeconds = Math.max(
                0,
                voice.repeatRemainingSeconds - elapsedMedia,
            );
            voice.repeatAnchorContextTime = time;
        }
    }

    /**
     * Whether a voice's playback rate holds one value between two context times: no RTPC or State transition is in
     * progress, and none of the voice's Voice Pitch targets ramps inside the interval. Values set directly change only
     * after the voices that read them were advanced to the change.
     *
     * @param {object} voice The voice.
     * @param {number} from Context time, in seconds.
     * @param {number} to A later context time, in seconds.
     * @returns {boolean} True when the rate cannot change between the two times.
     */
    _VoicePitchHolds(voice, from, to)
    {
        const retired = voice.emitterNodes.retiredRtpcTransitions;

        if (this._rtpcTransitions.size !== 0
            || this._statePropertyTransitions.size !== 0
            || (retired !== null && retired.size !== 0))
        {
            return false;
        }

        const states = voice.voicePitchStates;
        const ids = voice.matchIds;

        for (let i = 0; i < ids.length; i++)
        {
            const state = states.get(ids[i]);

            if (state !== undefined
                && state.duration > 0
                && state.startTime < to
                && state.startTime + state.duration > from)
            {
                return false;
            }
        }
        return true;
    }

    /**
     * Applies one voice descriptor's current safe playback rate in place.
     *
     * @param {object} voice The voice.
     */
    _ApplyVoicePlaybackRate(voice)
    {
        if (!voice.getPlaybackRate)
        {
            return;
        }

        const source = voice.source;
        const now = Number(this._context.currentTime) || 0;
        const variablePitch = UsesVoicePitchAutomation(voice);

        this._AdvanceSfxVoiceTransport(voice, now);

        if (variablePitch)
        {
            const value = EvaluateVoicePitchPlaybackRate(voice, now);

            if (!Number.isFinite(value) || value <= 0)
            {
                return;
            }

            voice.playbackRate = value;
            if (source !== null)
            {
                ScheduleVoicePitchPlaybackRate(
                    source.playbackRate,
                    voice,
                    this._context,
                );
            }
            if (source
                && !voice.stopping
                && voice.repeatRemainingSeconds !== null
                && voice.repeatAnchorContextTime !== null)
            {
                voice.scheduledEndContextTime =
                    SolveVoicePitchRepeatEnd(voice, now);
                try
                {
                    source.stop(voice.scheduledEndContextTime);
                }
                catch
                {
                    // already stopped
                }
            }
            return;
        }

        let value;

        try
        {
            value = Number(voice.getPlaybackRate(now));
        }
        catch
        {
            return;
        }
        if (!Number.isFinite(value) || value <= 0)
        {
            return;
        }

        const previous = Number(voice.playbackRate);

        if (source
            && !voice.stopping
            && Number.isFinite(previous)
            && previous > 0
            && voice.repeatRemainingSeconds !== null
            && voice.repeatAnchorContextTime !== null)
        {
            voice.scheduledEndContextTime =
                voice.repeatAnchorContextTime
                + voice.repeatRemainingSeconds / value;
            try
            {
                source.stop(voice.scheduledEndContextTime);
            }
            catch
            {
                // already stopped
            }
        }

        voice.playbackRate = value;
        if (source !== null) SetAudioParam(source.playbackRate, value, this._context);
    }

    /**
     * Freezes an in-progress authored Play fade before a Stop fade begins.
     * Otherwise the rising Play envelope would multiply the falling Stop
     * envelope and could become louder after the stop action.
     *
     * @param {object} voice The voice.
     * @param {number} actionTime Context time of the Stop, in seconds.
     */
    _HoldVoiceFade(voice, actionTime)
    {
        if (voice.fadeGain === null) return;
        const param = voice.fadeGain.gain;
        const start = voice.fadeStartContextTime;
        const duration = voice.fadeInMs / 1000;

        if (!voice.fadeScheduled
            || !Number.isFinite(start)
            || !Number.isFinite(duration)
            || duration <= 0
            || actionTime < start
            || actionTime >= start + duration)
        {
            return;
        }

        const progress = (actionTime - start) / duration;
        const value = evaluateWwiseInterpolation(
            voice.fadeCurve,
            progress,
        );

        CjsAudioParamSchedule.holdAudioParam(param, actionTime, value);
    }

    /**
     * Freezes one active Crossfade envelope before applying a Stop fade.
     *
     * @param {object} voice The voice.
     * @param {number} actionTime Context time of the Stop, in seconds.
     */
    _HoldVoiceTransitionFade(voice, actionTime)
    {
        if (voice.transitionGain === null) return;
        const param = voice.transitionGain.gain;
        const start = voice.transitionFadeStartContextTime;
        const duration = voice.transitionFadeDuration;

        if (!voice.transitionFadeScheduled
            || !Number.isFinite(start)
            || !Number.isFinite(duration)
            || duration <= 0
            || actionTime < start
            || actionTime >= start + duration)
        {
            return;
        }

        const progress = (actionTime - start) / duration;
        const value = EvaluateCrossfadeGain(
            voice.transitionFadeFrom,
            voice.transitionFadeTo,
            progress,
            voice.transitionFadeMode,
        );

        CjsAudioParamSchedule.holdAudioParam(param, actionTime, value);
        voice.transitionFadeScheduled = false;
    }

    /**
     * Schedules and records one Crossfade envelope for later Stop holds.
     *
     * @param {object} voice The voice.
     * @param {number} from Starting gain.
     * @param {number} to Ending gain.
     * @param {number} when Context time the envelope starts, in seconds.
     * @param {number} duration Duration in seconds.
     * @param {string} mode The Crossfade mode.
     */
    _ScheduleVoiceCrossfade(
        voice,
        from,
        to,
        when,
        duration,
        mode,
    )
    {
        voice.transitionFadeScheduled = duration > 0;
        voice.transitionFadeStartContextTime = when;
        voice.transitionFadeDuration = duration;
        voice.transitionFadeFrom = from;
        voice.transitionFadeTo = to;
        voice.transitionFadeMode = mode;
        if (voice.transitionGain !== null)
        {
            ScheduleCrossfadeGain(
                voice.transitionGain.gain,
                from,
                to,
                when,
                duration,
                mode,
            );
        }
    }

    /**
     * Marks the SFX side complete and closes the shared id when music agrees.
     *
     * @param {number} playingID Playing ID.
     */
    _FinishSfxPlaying(playingID)
    {
        const record = this._playing.get(playingID);

        if (!record || record.sfxFinished)
        {
            return;
        }
        this._voiceLimitLedger.ReleaseAll(record);
        record.sfxFinished = true;
        if (!record.music || record.musicFinished)
        {
            this._FinishPlaying(playingID);
        }
    }

    /**
     * Marks the music side complete and closes the shared id when SFX agrees.
     *
     * @param {number} playingID Playing ID.
     */
    _FinishMusicPlaying(playingID)
    {
        const record = this._playing.get(playingID);

        if (!record || record.musicFinished)
        {
            return;
        }
        record.musicFinished = true;
        if (!record.sfx || record.sfxFinished)
        {
            this._FinishPlaying(playingID);
        }
    }

    /**
     * Finalizes one playing record and delivers external callbacks unless cancelled.
     *
     * @param {number} playingID Playing ID.
     */
    _FinishPlaying(playingID)
    {
        const record = this._playing.get(playingID);
        if (record)
        {
            this._voiceLimitLedger.ReleaseAll(record);
            this._playing.delete(playingID);
            this._scheduledSfxActions = this._scheduledSfxActions
                .filter(value => value.ownerPlayingID !== playingID);
            record.stopped = true;
            if (record.controller !== null) record.controller.abort();
            for (const slot of record.programSlots.values())
            {
                slot.Abort();
                for (const batch of slot.batches.values())
                {
                    this._SettleCrossfadeBatchTransaction(batch);
                    batch.Abort();
                }
            }

            const now = this._context.currentTime;

            for (const voice of record.voices)
            {
                this._EndVoiceDucking(
                    voice,
                    now,
                    voice.sourceStarted !== true
                        || voice.startContextTime > now
                        || voice.cancelledBeforeStart === true,
                );
                if (voice.source)
                {
                    voice.source.onended = null;
                }
                if (voice.source && !voice.ended)
                {
                    try
                    {
                        voice.source.stop(now);
                    }
                    catch
                    {
                        // already stopped
                    }
                }
                voice.DisconnectNodes();
            }

            if (!record.callbacksCancelled)
            {
                if (record.emitter !== null) record.emitter.EventFinishedCallback(playingID);
                if (record.onFinished !== null) record.onFinished(playingID);
            }
            this._ReleaseRetiredEmitterNodes(
                record.gameObjID,
                record.emitterNodes,
            );
        }
    }

    /**
     * Disconnects one emitter generation once no current or playing record owns it.
     *
     * @param {number} gameObjID Game object.
     * @param {object|null} nodes The emitter node generation.
     */
    _ReleaseRetiredEmitterNodes(gameObjID, nodes)
    {
        if (!nodes
            || this._emitterNodes.get(gameObjID) === nodes
            || [ ...this._playing.values() ]
                .some(record => record.emitterNodes === nodes))
        {
            return;
        }
        this._DisconnectEmitterNodes(nodes);
    }

    /**
     * Disconnects a no-longer-used emitter node generation.
     *
     * @param {object} nodes The emitter node generation.
     */
    _DisconnectEmitterNodes(nodes)
    {
        for (const modes of nodes.routeBranches.values())
        {
            for (const branch of modes.values())
            {
                // A 3D branch has the gain and panner, a 2D branch the flat gain.
                if (branch.gain !== null) branch.gain.disconnect();
                if (branch.flatGain !== null) branch.flatGain.disconnect();
                if (branch.panner !== null) branch.panner.disconnect();
                if (branch.analyser !== null) branch.analyser.disconnect();
                disconnectWwiseObstructionOcclusionStage(
                    branch.obstructionOcclusionStage,
                );
            }
            modes.clear();
        }
        nodes.routeBranches.clear();
        nodes.gain.disconnect();
        if (nodes.flatGain !== null) nodes.flatGain.disconnect();
        nodes.panner.disconnect();
        nodes.analyser.disconnect();
        disconnectWwiseObstructionOcclusionStage(
            nodes.obstructionOcclusionStage,
        );
    }
}

function SetPannerPose(
    panner,
    front,
    position,
    distanceScale,
    context,
    smooth = false,
)
{
    if (!panner)
    {
        return;
    }
    SetSpatialAudioParam(
        panner.positionX,
        position[0] * distanceScale,
        context,
        smooth,
    );
    SetSpatialAudioParam(
        panner.positionY,
        position[1] * distanceScale,
        context,
        smooth,
    );
    SetSpatialAudioParam(
        panner.positionZ,
        position[2] * distanceScale,
        context,
        smooth,
    );
    if (panner.orientationX)
    {
        SetSpatialAudioParam(panner.orientationX, front[0], context, smooth);
        SetSpatialAudioParam(panner.orientationY, front[1], context, smooth);
        SetSpatialAudioParam(panner.orientationZ, front[2], context, smooth);
    }
    else
    {
        // Browser boundary, not a hedge: the orientation AudioParams are the
        // current API and setOrientation the deprecated one, and a target
        // browser may ship only one of them.
        if (panner.setOrientation) panner.setOrientation(front[0], front[1], front[2]);
    }
}

function SetPannerScalingFactor(panner, value)
{
    if (panner && panner.refDistance !== undefined)
    {
        panner.refDistance = value;
    }
}

/**
 * Resolves Wwise distance attenuation in authored world units. Older/custom
 * graphs without a retained curve preserve the prior Web Audio inverse model.
 *
 * The curve is interpolated in raw Wwise space, converted from scaling type 2
 * to dB, clamped at its endpoints and then made linear; it is evaluated at
 * `distance / scalingFactor`, so a factor of 2 doubles the playback range.
 * A missing curve (including an unresolved Wwise "Use Project" assignment,
 * whose project default the document does not carry) uses the inverse
 * fallback, which is not Wwise-equivalent.
 */
function EvaluateSfxDistanceGain({
    curve,
    emitterPosition,
    listenerPosition,
    scalingFactor,
    distanceScale,
})
{
    // Either position is null until its first SetPosition / SetListenerPosition.
    if (emitterPosition === null || listenerPosition === null)
    {
        return 1;
    }
    const dx = emitterPosition[0] - listenerPosition[0];
    const dy = emitterPosition[1] - listenerPosition[1];
    const dz = emitterPosition[2] - listenerPosition[2];
    const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const factor = scalingFactor;

    if (curve !== undefined)
    {
        // Wwise playback scales the authored range linearly, as Carbon's culling
        // radius does (radius² * factor², AudGameObjResource.cpp:1173-1176).
        const raw = evaluateWwiseRtpcCurve(
            curve.points,
            distance / factor,
        );
        const gainDb = wwiseDbRtpcValueToDb(raw);

        return 10 ** (gainDb / 20);
    }

    const acousticDistance = distance * Math.abs(distanceScale);

    return acousticDistance <= factor
        ? 1
        : factor / acousticDistance;
}

/** Resolves one Wwise built-in Distance value in authored/scaled units. */
function EvaluateSfxBuiltInDistance(
    emitterPosition,
    listenerPosition,
    scalingFactor,
)
{
    // Either position is null until its first SetPosition / SetListenerPosition.
    if (emitterPosition === null || listenerPosition === null)
    {
        return 0;
    }
    const dx = emitterPosition[0] - listenerPosition[0];
    const dy = emitterPosition[1] - listenerPosition[1];
    const dz = emitterPosition[2] - listenerPosition[2];

    return Math.sqrt(dx * dx + dy * dy + dz * dz) / scalingFactor;
}

function SetAudioParam(param, value, context)
{
    if (param && typeof param === "object" && "value" in param)
    {
        param.value = value;
    }
}

/**
 * Smooths live HRTF pose changes so pointer or scene updates do not become
 * audible discontinuities. Web Audio explicitly recommends a low-time-
 * constant target for de-zippering AudioParams. Unlike cancelling and
 * replacing a short linear ramp on every input event, consecutive target
 * events continue from the computed value of the preceding event. The first
 * pose remains immediate so a newly posted source never approaches from Web
 * Audio's default origin.
 */
function SetSpatialAudioParam(param, value, context, smooth)
{
    if (!param || typeof param !== "object" || !("value" in param))
    {
        return;
    }
    const now = Number(context.currentTime);

    if (!smooth
        || !Number.isFinite(now))
    {
        param.value = value;
        return;
    }
    param.setTargetAtTime(value, now, SPATIAL_POSE_TIME_CONSTANT_SECONDS);
}

function IndexStateTransitionCatalog(value)
{
    const result = new Map();

    if (value === null || value === undefined)
    {
        return result;
    }
    if (!Array.isArray(value))
    {
        throw new TypeError("State transition catalog must be an array");
    }

    for (const rawGroup of value)
    {
        if (!rawGroup
            || typeof rawGroup !== "object"
            || Array.isArray(rawGroup)
            || !Array.isArray(rawGroup.transitions))
        {
            throw new TypeError(
                "State transition group must contain transitions",
            );
        }
        const defaultTransitionMs = Number(
            rawGroup.defaultTransitionMs,
        );

        if (!Number.isSafeInteger(defaultTransitionMs)
            || defaultTransitionMs < 0)
        {
            throw new TypeError(
                "State transition defaultTransitionMs"
                + " must be a non-negative integer",
            );
        }
        const group = {
            groupId: String(rawGroup.groupId),
            ...(rawGroup.group === undefined
                ? {}
                : { group: String(rawGroup.group).trim() }),
            defaultTransitionMs,
            stateAliases: new Map(),
            transitions: rawGroup.transitions.map(raw =>
            {
                const transitionMs = Number(raw.transitionMs);

                if (typeof raw !== "object"
                    || Array.isArray(raw)
                    || !Number.isSafeInteger(transitionMs)
                    || transitionMs < 0)
                {
                    throw new TypeError(
                        "State transition must define a non-negative"
                        + " integer transitionMs",
                    );
                }
                return {
                    fromId: String(raw.fromId),
                    ...(raw.from === undefined
                        ? {}
                        : { from: String(raw.from) }),
                    toId: String(raw.toId),
                    ...(raw.to === undefined
                        ? {}
                        : { to: String(raw.to) }),
                    transitionMs,
                };
            }),
        };
        const stateIdentities = new Map();

        if (rawGroup.states !== undefined)
        {
            if (!Array.isArray(rawGroup.states))
            {
                throw new TypeError(
                    "State transition states must be an array",
                );
            }
            for (const state of rawGroup.states)
            {
                AddRuntimeStateAlias(
                    group.stateAliases,
                    stateIdentities,
                    state.stateId,
                    state.state,
                );
            }
        }
        for (const transition of group.transitions)
        {
            ReserveRuntimeStateIdentity(
                stateIdentities,
                transition.fromId,
                transition.fromId,
            );
            ReserveRuntimeStateIdentity(
                stateIdentities,
                transition.toId,
                transition.toId,
            );
            if (transition.from !== undefined)
            {
                AddRuntimeStateAlias(
                    group.stateAliases,
                    stateIdentities,
                    transition.fromId,
                    transition.from,
                );
            }
            if (transition.to !== undefined)
            {
                AddRuntimeStateAlias(
                    group.stateAliases,
                    stateIdentities,
                    transition.toId,
                    transition.to,
                );
            }
        }
        for (const transition of group.transitions)
        {
            for (const [ nameField, idField ] of [
                [ "from", "fromId" ],
                [ "to", "toId" ],
            ])
            {
                if (transition[nameField] !== undefined)
                {
                    continue;
                }
                const alias = group.stateAliases.get(
                    NormalizeStateIdentity(transition[idField]),
                );

                if (alias !== undefined)
                {
                    transition[nameField] = alias;
                }
            }
        }
        group.noneState = group.stateAliases.get("none");

        for (const identity of [ group.groupId, group.group ])
        {
            if (identity === undefined)
            {
                continue;
            }
            const key = NormalizeStateIdentity(identity);

            if (result.has(key) && result.get(key) !== group)
            {
                throw new TypeError(
                    `Duplicate State transition group ${identity}`,
                );
            }
            result.set(key, group);
        }
    }
    return result;
}

function NormalizeStateIdentity(value)
{
    return String(value).trim().toLowerCase();
}

function AddRuntimeStateAlias(aliases, identities, id, name)
{
    const stateId = String(id);
    const state = String(name ?? "").trim();

    if (!state)
    {
        throw new TypeError("State transition alias must be non-empty");
    }
    ReserveRuntimeStateIdentity(identities, stateId, stateId);
    ReserveRuntimeStateIdentity(identities, state, stateId);
    const canonical = state;

    for (const alias of [ stateId, state ])
    {
        const key = NormalizeStateIdentity(alias);
        const existing = aliases.get(key);

        if (existing !== undefined && existing !== canonical)
        {
            throw new TypeError(
                `Conflicting State transition alias ${alias}`,
            );
        }
        aliases.set(key, canonical);
    }
}

function ReserveRuntimeStateIdentity(identities, alias, stateId)
{
    const key = NormalizeStateIdentity(alias);
    const canonical = String(stateId);
    const existing = identities.get(key);

    if (existing !== undefined && existing !== canonical)
    {
        throw new TypeError(
            `Conflicting State transition identity ${alias}`,
        );
    }
    identities.set(key, canonical);
}

function CanonicalStateGroup(group, fallback)
{
    return group === undefined
        ? String(fallback)
        : group.group ?? group.groupId;
}

function CanonicalStateValue(group, fallback)
{
    return group === undefined
        ? String(fallback)
        : group.stateAliases.get(NormalizeStateIdentity(fallback))
            ?? String(fallback);
}

function StateTransitionEndpointMatches(name, id, value)
{
    if (name !== undefined)
    {
        return value !== undefined
            && value !== null
            && (NormalizeStateIdentity(name)
                    === NormalizeStateIdentity(value)
                || String(id) === String(value));
    }
    return value !== undefined
        && value !== null
        && String(id) === String(value);
}

function EvaluateStatePropertyTransition(transition, at)
{
    const duration = Math.max(0, Number(transition.duration) || 0);
    const progress = duration === 0
        ? 1
        : Math.max(0, Math.min(
            1,
            ((Number(at) || 0) - Number(transition.startTime))
                / duration,
        ));
    const weights = new Map();

    for (const entry of transition.fromWeights ?? [])
    {
        const weight = (Number(entry.weight) || 0) * (1 - progress);

        if (weight > 0) AddStateWeight(weights, entry.state, weight);
    }
    if (progress > 0) AddStateWeight(weights, transition.toState, progress);
    return [ ...weights.values() ];
}

/** Adds a State's weight to a blend; two spellings of one State share an entry. */
function AddStateWeight(weights, state, weight)
{
    const key = NormalizeStateIdentity(state);
    const existing = weights.get(key);

    if (existing === undefined) weights.set(key, { state: String(state), weight });
    else existing.weight += weight;
}

function StateWeightsEqualTarget(weights, target)
{
    return weights.length === 1
        && NormalizeStateIdentity(weights[0].state)
            === NormalizeStateIdentity(target)
        && Math.abs(Number(weights[0].weight) - 1) < 1e-12;
}

function EvaluateRtpcTransition(transition, at)
{
    const duration = Math.max(0, Number(transition.duration) || 0);
    const progress = duration === 0
        ? 1
        : Math.max(0, Math.min(
            1,
            ((Number(at) || 0) - Number(transition.startTime))
                / duration,
        ));

    return Number(transition.from)
        + (Number(transition.to) - Number(transition.from))
            * evaluateWwiseInterpolation(transition.curve, progress);
}

/** A resolved program's Play for one slot, and the slot's continuation in it; either is undefined when missing. */
function FindSlotPlay(program, slotId)
{
    const play = program.find(operation => operation.kind === "play");
    const continuation = play === undefined || play.continuations === undefined
        ? undefined
        : play.continuations.find(value => value.programSlotId === slotId);

    return { play, continuation };
}

/** Adds the start and end of one target's last mutation; a target nothing has set has neither. */
/**
 * Adds the boundaries of a list that lie after a context time to the boundary scratch.
 *
 * @param {number[]} boundaries Context times, in seconds.
 * @param {number} from Context time, in seconds.
 */
function CollectFutureBoundaries(boundaries, from)
{
    for (let i = 0; i < boundaries.length; i++)
    {
        const boundary = boundaries[i];

        if (Number.isFinite(boundary) && boundary > from) BOUNDARY_SCRATCH.push(boundary);
    }
}

/**
 * Adds a transition's end, where it lies after a context time, to the boundary scratch.
 *
 * @param {{startTime: number, duration: number}} transition The transition.
 * @param {number} from Context time, in seconds.
 */
function CollectTransitionEnd(transition, from)
{
    const end = Number(transition.startTime) + Math.max(0, Number(transition.duration) || 0);

    if (Number.isFinite(end) && end > from) BOUNDARY_SCRATCH.push(end);
}

/**
 * Adds the transition start and end of each target state a list of ids names, where they lie after a context time,
 * to the boundary scratch. An id named twice adds its boundaries twice; TakeBoundaries drops the repeats.
 *
 * @param {Map<string, {startTime: number, duration: number}>} states Target states, by id.
 * @param {Array<string|number>} ids The ids.
 * @param {number} from Context time, in seconds.
 */
function CollectTargetBoundaries(states, ids, from)
{
    for (let i = 0; i < ids.length; i++)
    {
        const state = states.get(String(ids[i]));

        if (state === undefined) continue;
        const start = Number(state.startTime);
        const end = start + Math.max(0, Number(state.duration) || 0);

        if (Number.isFinite(start) && start > from) BOUNDARY_SCRATCH.push(start);
        if (Number.isFinite(end) && end > from) BOUNDARY_SCRATCH.push(end);
    }
}

/**
 * Takes the boundary scratch as an ascending list without repeats and empties it. With nothing collected it returns
 * the shared empty list, which nothing writes to.
 *
 * @returns {number[]} The boundaries.
 */
function TakeBoundaries()
{
    if (BOUNDARY_SCRATCH.length === 0) return NO_BOUNDARIES;
    const result = BOUNDARY_SCRATCH.slice().sort(CompareNumbers);
    let count = 1;

    BOUNDARY_SCRATCH.length = 0;
    for (let i = 1; i < result.length; i++)
    {
        if (result[i] !== result[count - 1]) result[count++] = result[i];
    }
    result.length = count;
    return result;
}

function CompareNumbers(left, right)
{
    return left - right;
}

/**
 * One voice's LPF or HPF percent with its Bus contribution added. The voice's own evaluator clamps the whole sum
 * once, so a negative value on one side offsets the other; a voice without one adds its plain percent, when it has it.
 */
function ReadVoiceFilterPercent(readAtAdditional, readOwn, additional, at)
{
    if (readAtAdditional !== null) return readAtAdditional(additional, at);
    return (readOwn === null ? 0 : Number(readOwn(at)) || 0) + additional;
}

function ReadRetiredRtpcValue(nodes, name, at)
{
    const transition = nodes.retiredRtpcTransitions.get(name);

    return transition
        ? EvaluateRtpcTransition(transition, at)
        : nodes.retiredRtpcValues.get(name);
}

function ApplyVoiceFilter(
    node,
    readPercent,
    readAdditionalPercent,
    highPass,
    context,
    boundaries,
)
{
    if (!readPercent)
    {
        return;
    }

    const now = context.currentTime;
    const cutoffAt = at =>
    {
        const additional = Number(readAdditionalPercent(at)) || 0;
        const value = Number(readPercent(additional, at));

        if (!Number.isFinite(value))
        {
            return null;
        }
        return wwiseFilterPercentToHz(value, highPass);
    };
    let cutoff;

    try
    {
        cutoff = cutoffAt(now);
    }
    catch
    {
        return;
    }
    if (!Number.isFinite(cutoff))
    {
        return;
    }

    CjsAudioParamSchedule.scheduleAudioParam(
        node.frequency,
        context,
        now,
        boundaries,
        at => cutoffAt(at) ?? cutoff,
    );
}

function RenderQuantumSeconds(context)
{
    const sampleRate = Number(context.sampleRate);

    return Number.isFinite(sampleRate) && sampleRate > 0
        ? 128 / sampleRate
        : DEFAULT_RENDER_QUANTUM_SECONDS;
}

function IsOverlappingAdvanceMode(value)
{
    return value === "crossfade" || value === "trigger-rate";
}

function CompareSfxActions(left, right)
{
    return CompareOrderTuples(
        [
            left.actionTime,
            left.ownerPlayingID,
            left.actionIndex,
            Number.MAX_SAFE_INTEGER,
        ],
        [
            right.actionTime,
            right.ownerPlayingID,
            right.actionIndex,
            Number.MAX_SAFE_INTEGER,
        ],
    );
}

function CompareProgramOrder(value, slot, stop)
{
    return CompareOrderTuples(
        [
            value.actionTime ?? slot.actionTime,
            slot.playingID,
            value.actionIndex ?? slot.actionIndex,
            value.leafIndex ?? slot.leafIndex,
        ],
        [
            stop.actionTime,
            stop.ownerPlayingID,
            stop.actionIndex,
            Number.MAX_SAFE_INTEGER,
        ],
    );
}

function CompareFallbackOrder(record, playingID, stop)
{
    return CompareOrderTuples(
        [
            record.postContextTime,
            playingID,
            Number.MAX_SAFE_INTEGER,
            Number.MAX_SAFE_INTEGER,
        ],
        [
            stop.actionTime,
            stop.ownerPlayingID,
            stop.actionIndex,
            Number.MAX_SAFE_INTEGER,
        ],
    );
}

function CompareOrderTuples(left, right)
{
    for (let index = 0; index < left.length; index++)
    {
        const result = Number(left[index]) - Number(right[index]);

        if (result !== 0)
        {
            return result;
        }
    }
    return 0;
}

/** Returns the current disposable source's authored/natural end time. */
function SfxVoiceNaturalEndContextTime(voice)
{
    if (voice.scheduledEndContextTime !== null)
    {
        const scheduled = Number(voice.scheduledEndContextTime);

        if (Number.isFinite(scheduled))
        {
            return scheduled;
        }
    }
    if (voice.loop)
    {
        return Infinity;
    }

    const duration = Number(voice.buffer.duration);
    const rate = Number(voice.playbackRate);
    const start = Number(voice.startContextTime);
    const offset = Math.max(0, Number(voice.offsetSeconds) || 0);

    if (!Number.isFinite(duration)
        || duration <= 0
        || !Number.isFinite(rate)
        || rate <= 0
        || !Number.isFinite(start))
    {
        return Infinity;
    }
    return start + Math.max(0, duration - offset) / rate;
}

function PlaybackControlMatchesValue(action, value)
{
    const matchIds = new Set(
        (value.matchIds ?? []).map(String),
    );
    const protectedByException = action.exceptions
        .some(exception =>
            matchIds.has(String(exception.targetId)));

    if (protectedByException)
    {
        return false;
    }
    if (action.mode === "all" || action.mode === "all-except")
    {
        return true;
    }
    return action.mode === "element"
        && matchIds.has(String(action.targetId));
}

function ProgramSlotSelections(slot)
{
    if (!IsOverlappingAdvanceMode(slot.advanceMode))
    {
        return slot.selections;
    }
    return [ ...slot.batches.values() ]
        .flatMap(batch => batch.selections);
}

function AdjustPauseDepth(depths, key, pausing)
{
    const previous = Math.max(0, Number(depths.get(key)) || 0);
    const next = pausing
        ? previous + 1
        : Math.max(0, previous - 1);

    if (next > 0)
    {
        depths.set(key, next);
    }
    else
    {
        depths.delete(key);
    }
    return next;
}

function ApplySlotPauseDepth(voice, slot)
{
    const depth = Math.max(
        0,
        Number(slot.pauseDepths.get(ProgramSelectionKey(voice))) || 0,
    );

    voice.pauseDepth = depth;
    voice.paused = depth > 0;
}

function CreateProgramSelectionMetadata(selection, baseContextTime)
{
    return {
        actionIndex: Number(selection.actionIndex),
        leafIndex: Number(selection.leafIndex),
        ...(selection.programBatchId === undefined
            ? {}
            : { programBatchId: String(selection.programBatchId) }),
        ...(selection.voiceLimitReservationId === undefined
            ? {}
            : {
                voiceLimitReservationId: Number(
                    selection.voiceLimitReservationId,
                ),
            }),
        ...(selection.voiceLimitRejected === true
            ? { voiceLimitRejected: true }
            : {}),
        actionTime: Number(baseContextTime)
            + Math.max(
                0,
                Number(selection.delayMs) || 0,
            ) / 1000,
        matchIds: (selection.matchIds ?? []).map(String),
        ...(selection.busRouteNodeId === undefined
            ? {}
            : { busRouteNodeId: String(selection.busRouteNodeId) }),
        busPathIds: (selection.busPathIds ?? []).map(String),
        ...(selection.sourceEffects === undefined
            ? {}
            : { sourceEffects: selection.sourceEffects }),
        ...(selection.authoredBusVolumeDb === undefined
            ? {}
            : {
                authoredBusVolumeDb: Number(
                    selection.authoredBusVolumeDb,
                ),
            }),
        ...(selection.authoredBusMakeUpGainDb === undefined
            ? {}
            : {
                authoredBusMakeUpGainDb: Number(
                    selection.authoredBusMakeUpGainDb,
                ),
            }),
        ...(selection.authoredOutputBusVolumeDb === undefined
            ? {}
            : {
                authoredOutputBusVolumeDb: Number(
                    selection.authoredOutputBusVolumeDb,
                ),
            }),
        switchPath: NormalizeSwitchPath(selection.switchPath),
        switchFadeInMs: Math.max(
            0,
            Number(selection.switchFadeInMs) || 0,
        ),
    };
}

function NormalizeContinuousSwitchGroups(value)
{
    if (!Array.isArray(value))
    {
        return [];
    }
    return value.map(item => ({
        scope: item.scope === "state" ? "state" : "switch",
        group: String(item.group ?? ""),
    })).filter(item => item.group);
}

function NormalizeSwitchPath(value)
{
    if (!Array.isArray(value))
    {
        return [];
    }
    return value.map(item => ({
        containerId: String(item.containerId),
        scope: item.scope === "state" ? "state" : "switch",
        group: String(item.group),
        value: item.value === null ? null : String(item.value),
        childId: String(item.childId),
        fadeOutMs: Math.max(0, Number(item.fadeOutMs) || 0),
        fadeInMs: Math.max(0, Number(item.fadeInMs) || 0),
    }));
}

function CreateProgramSelectionControllers(selections)
{
    return new Map(selections.map(selection => [
        ProgramSelectionKey(selection),
        new AbortController(),
    ]));
}

function CreateProgramCancelledSelectionKeys(selections)
{
    return new Set(selections
        .filter(selection => selection.voiceLimitRejected === true)
        .map(ProgramSelectionKey));
}

function StopFiniteRepeatAtBoundary(voice, now)
{
    const duration = Number(voice.buffer.duration);
    const rate = Number(voice.playbackRate);

    if (!voice.source
        || !Number.isFinite(duration)
        || duration <= 0
        || !Number.isFinite(rate)
        || rate <= 0)
    {
        return;
    }
    voice.stopping = true;
    const elapsed = voice.offsetSeconds
        + Math.max(
            0,
            now - voice.positionAnchorContextTime,
        ) * rate;
    const position = elapsed % duration;
    const remaining = position === 0 && elapsed > 0
        ? duration
        : duration - position;
    const boundaryBase = Math.max(now, voice.startContextTime);
    const boundary = boundaryBase + remaining / rate;
    const stopAt = voice.scheduledEndContextTime === null
        ? boundary
        : Math.max(
            now,
            Math.min(boundary, voice.scheduledEndContextTime),
        );

    voice.source.stop(stopAt);
    voice.scheduledEndContextTime = stopAt;
}

function ProgramSelectionKey(value)
{
    return `${value.programBatchId ?? ""}:`
        + `${Number(value.actionIndex)}:${Number(value.leafIndex)}`;
}

function NormalizeVoiceDescriptors(result, eventLoop)
{
    const values = Array.isArray(result.voices)
        ? result.voices
        : [ { buffer: result } ];

    return values.map((value, index) =>
    {
        if (!value.buffer)
        {
            throw new TypeError(
                `Audio voice ${index} has no decoded buffer`,
            );
        }

        const playbackRate = Number(value.playbackRate ?? 1);

        if (!Number.isFinite(playbackRate) || playbackRate <= 0)
        {
            throw new TypeError(
                `Audio voice ${index} playbackRate must be positive`,
            );
        }

        const constantGain = Number(value.gain ?? 1);
        const constantLowPass = Number(value.lowPass ?? 0);
        const constantHighPass = Number(value.highPass ?? 0);
        const playCount = Number(value.playCount ?? 1);
        const delayMs = Number(value.delayMs ?? 0);
        const fadeInMs = Number(value.fadeInMs ?? 0);
        const switchFadeInMs = Number(value.switchFadeInMs ?? 0);
        const fadeCurve = Number(value.fadeCurve ?? LINEAR_FADE_CURVE);
        const dryVolumeCurve = NormalizeVoiceDryVolumeCurve(
            value.dryVolumeCurve,
            index,
        );
        const sourceEffects = value.sourceEffects === undefined
            ? undefined
            : normalizeStaticSourceEffectChain(
                value.sourceEffects,
                `Audio voice ${index} sourceEffects`,
            );
        const silenceDurationSeconds =
            value.silenceDurationSeconds === undefined
                ? undefined
                : Number(value.silenceDurationSeconds);

        if (!Number.isSafeInteger(playCount) || playCount <= 0)
        {
            throw new TypeError(
                `Audio voice ${index} playCount must be a positive integer`,
            );
        }
        if (silenceDurationSeconds !== undefined
            && (!Number.isFinite(silenceDurationSeconds)
                || silenceDurationSeconds <= 0))
        {
            throw new TypeError(
                `Audio voice ${index} silenceDurationSeconds must be positive`,
            );
        }
        if (value.loop === true && value.playCount !== undefined)
        {
            throw new TypeError(
                `Audio voice ${index} cannot combine loop and playCount`,
            );
        }
        if (!Number.isFinite(delayMs) || delayMs < 0)
        {
            throw new TypeError(
                `Audio voice ${index} delayMs must be non-negative`,
            );
        }
        if (!Number.isFinite(fadeInMs) || fadeInMs < 0)
        {
            throw new TypeError(
                `Audio voice ${index} fadeInMs must be non-negative`,
            );
        }
        if (!Number.isFinite(switchFadeInMs)
            || switchFadeInMs < 0)
        {
            throw new TypeError(
                `Audio voice ${index} switchFadeInMs must be non-negative`,
            );
        }
        if (!Number.isSafeInteger(fadeCurve)
            || fadeCurve < 0
            || fadeCurve > 9)
        {
            throw new TypeError(
                `Audio voice ${index} fadeCurve must be a Wwise curve value from 0 to 9`,
            );
        }
        if (value.programSlotId !== undefined
            && (typeof value.programSlotId !== "string"
                || value.programSlotId.length === 0))
        {
            throw new TypeError(
                `Audio voice ${index} programSlotId must be a non-empty string`,
            );
        }
        if (value.programBatchId !== undefined
            && (typeof value.programBatchId !== "string"
                || value.programBatchId.length === 0))
        {
            throw new TypeError(
                `Audio voice ${index} programBatchId must be a non-empty string`,
            );
        }
        const actionIndex = Number(value.actionIndex ?? 0);
        const leafIndex = Number(value.leafIndex ?? index);
        const voiceLimitReservationId =
            value.voiceLimitReservationId === undefined
                ? undefined
                : Number(value.voiceLimitReservationId);

        if (!Number.isSafeInteger(actionIndex) || actionIndex < 0)
        {
            throw new TypeError(
                `Audio voice ${index} actionIndex must be a non-negative integer`,
            );
        }
        if (!Number.isSafeInteger(leafIndex) || leafIndex < 0)
        {
            throw new TypeError(
                `Audio voice ${index} leafIndex must be a non-negative integer`,
            );
        }
        if (voiceLimitReservationId !== undefined
            && (!Number.isSafeInteger(voiceLimitReservationId)
                || voiceLimitReservationId <= 0))
        {
            throw new TypeError(
                `Audio voice ${index} voiceLimitReservationId must be a positive integer`,
            );
        }
        if (value.matchIds !== undefined
            && (!Array.isArray(value.matchIds)
                || value.matchIds.some(matchID =>
                    typeof matchID !== "string"
                    && typeof matchID !== "number")))
        {
            throw new TypeError(
                `Audio voice ${index} matchIds must be an array of ids`,
            );
        }
        const busRouteNodeId = value.busRouteNodeId === undefined
            ? undefined
            : String(value.busRouteNodeId);

        if (busRouteNodeId !== undefined
            && (!Number.isSafeInteger(Number(busRouteNodeId))
                || Number(busRouteNodeId) <= 0
                || Number(busRouteNodeId) > 0xffffffff
                || String(Number(busRouteNodeId)) !== busRouteNodeId))
        {
            throw new TypeError(
                `Audio voice ${index} busRouteNodeId must be a canonical positive id`,
            );
        }
        if (value.busPathIds !== undefined
            && (!Array.isArray(value.busPathIds)
                || !value.busPathIds.length
                || value.busPathIds.some(busID =>
                {
                    const normalized = Number(busID);

                    return !Number.isSafeInteger(normalized)
                        || normalized <= 0
                        || normalized > 0xffffffff;
                })))
        {
            throw new TypeError(
                `Audio voice ${index} busPathIds must be a non-empty array of positive ids`,
            );
        }
        const busPathIds = (value.busPathIds ?? []).map(busID =>
            String(Number(busID) >>> 0));
        if (value.busVoiceVolumeActionControlled !== undefined
            && typeof value.busVoiceVolumeActionControlled !== "boolean")
        {
            throw new TypeError(
                `Audio voice ${index} busVoiceVolumeActionControlled must be boolean`,
            );
        }
        if (value.busVoiceVolumeActionControlled === true
            && !busPathIds.length)
        {
            throw new TypeError(
                `Audio voice ${index} busVoiceVolumeActionControlled requires a bus route`,
            );
        }
        const hasAuthoredBusVolume =
            value.authoredBusVolumeDb !== undefined;
        const authoredBusVolumeDb = Number(value.authoredBusVolumeDb);
        const hasAuthoredBusMakeUpGain =
            value.authoredBusMakeUpGainDb !== undefined;
        const authoredBusMakeUpGainDb = Number(
            value.authoredBusMakeUpGainDb,
        );
        const hasAuthoredOutputBusVolume =
            value.authoredOutputBusVolumeDb !== undefined;
        const authoredOutputBusVolumeDb = Number(
            value.authoredOutputBusVolumeDb,
        );

        if (hasAuthoredBusVolume
            && (!busPathIds.length
                || !Number.isFinite(authoredBusVolumeDb)))
        {
            throw new TypeError(
                `Audio voice ${index} authoredBusVolumeDb requires a bus route and must be finite`,
            );
        }
        if (hasAuthoredBusMakeUpGain
            && (!busPathIds.length
                || !Number.isFinite(authoredBusMakeUpGainDb)))
        {
            throw new TypeError(
                `Audio voice ${index} authoredBusMakeUpGainDb requires a bus route and must be finite`,
            );
        }
        if (hasAuthoredOutputBusVolume
            && (!busPathIds.length
                || !Number.isFinite(authoredOutputBusVolumeDb)))
        {
            throw new TypeError(
                `Audio voice ${index} authoredOutputBusVolumeDb requires a bus route and must be finite`,
            );
        }

        if (new Set(busPathIds).size !== busPathIds.length)
        {
            throw new TypeError(
                `Audio voice ${index} busPathIds must not contain duplicates`,
            );
        }

        const loop = value.loop === undefined
            ? value.playCount === undefined && Boolean(eventLoop())
            : Boolean(value.loop);

        return {
            buffer: value.buffer,
            ...(silenceDurationSeconds === undefined
                ? {}
                : { silenceDurationSeconds }),
            loop,
            playCount,
            playbackRate,
            spatial: value.spatial === undefined
                ? true
                : Boolean(value.spatial),
            ...(dryVolumeCurve === undefined ? {} : { dryVolumeCurve }),
            ...(sourceEffects === undefined ? {} : { sourceEffects }),
            getSourceEffectRtpc: value.getSourceEffectRtpc ?? null,
            delayMs,
            fadeInMs,
            switchFadeInMs,
            fadeCurve,
            actionIndex,
            leafIndex,
            matchIds: (value.matchIds ?? []).map(String),
            // A resolver that does not name the RTPCs its evaluators read leaves the voice refreshed by every set.
            objectRtpcNames: value.objectRtpcNames ?? null,
            ...(busRouteNodeId === undefined ? {} : { busRouteNodeId }),
            busPathIds: busPathIds,
            ...(value.busVoiceVolumeActionControlled === true
                ? { busVoiceVolumeActionControlled: true }
                : {}),
            ...(hasAuthoredBusVolume ? { authoredBusVolumeDb } : {}),
            ...(hasAuthoredBusMakeUpGain
                ? { authoredBusMakeUpGainDb }
                : {}),
            ...(hasAuthoredOutputBusVolume
                ? { authoredOutputBusVolumeDb }
                : {}),
            ...(value.programSlotId === undefined
                ? {}
                : { programSlotId: value.programSlotId }),
            ...(value.programBatchId === undefined
                ? {}
                : { programBatchId: value.programBatchId }),
            ...(voiceLimitReservationId === undefined
                ? {}
                : { voiceLimitReservationId }),
            getGain: value.getGain ?? (() => (
                Number.isFinite(constantGain)
                    ? Math.max(0, constantGain)
                    : 1
            )),
            getGainAtVoiceVolumeDb: value.getGainAtVoiceVolumeDb ?? null,
            getPlaybackRate: value.getPlaybackRate ?? null,
            getPlaybackRateAtVoicePitchCents: value.getPlaybackRateAtVoicePitchCents ?? null,
            getLowPassAtAdditionalPercent: value.getLowPassAtAdditionalPercent ?? null,
            getHighPassAtAdditionalPercent: value.getHighPassAtAdditionalPercent ?? null,
            getLowPass: value.getLowPass
                ?? (value.lowPass === undefined
                    ? null
                    : () => constantLowPass),
            getHighPass: value.getHighPass
                ?? (value.highPass === undefined
                    ? null
                    : () => constantHighPass),
        };
    });
}

function NormalizeVoiceDryVolumeCurve(value, index)
{
    if (value === undefined)
    {
        return undefined;
    }
    if (!value || Number(value.scaling) !== 2
        || !Array.isArray(value.points)
        || !value.points.length)
    {
        throw new TypeError(
            `Audio voice ${index} dryVolumeCurve must be a non-empty Wwise scaling-2 curve`,
        );
    }
    let previous = -Infinity;
    const points = value.points.map((point, pointIndex) =>
    {
        const x = Number(point.x);
        const curveValue = Number(point.value);
        const interpolation = Number(point.interpolation ?? 4);

        if (!Number.isFinite(x) || x < 0 || x < previous
            || !Number.isFinite(curveValue)
            || !Number.isSafeInteger(interpolation)
            || interpolation < 0
            || interpolation > 9)
        {
            throw new TypeError(
                `Audio voice ${index} dryVolumeCurve point ${pointIndex} is invalid`,
            );
        }
        previous = x;
        return { x, value: curveValue, interpolation };
    });

    return {
        scaling: 2,
        points: points,
    };
}

function ApplyVoiceVolumeAction(states, targetId, action)
{
    const actionTime = Number(action.actionTime) || 0;
    const fromDb = EvaluateVoiceVolumeState(
        states.get(targetId),
        actionTime,
    );
    const requested = action.kind === "reset-voice-volume"
        ? 0
        : action.valueMode === "relative"
            ? fromDb + Number(action.volumeDb)
            : Number(action.volumeDb);
    const toDb = Math.max(
        -200,
        Math.min(200, Number.isFinite(requested) ? requested : 0),
    );

    states.set(targetId, {
        fromDb,
        toDb,
        startTime: actionTime,
        duration: Math.max(
            0,
            Number(action.transitionMs) || 0,
        ) / 1000,
        curve: Number(action.curve ?? LINEAR_FADE_CURVE),
    });
}

function ApplyBusVolumeAction(states, action)
{
    if (!(states instanceof Map))
    {
        return;
    }
    // All/All-Except operate on the exact bus identities represented in the
    // current property map. The serialized exceptions carry no descendant
    // expansion, and EVE currently exercises Element only.
    const excluded = new Set(
        (action.exceptions ?? []).map(value => String(value.targetId)),
    );
    const targets = action.mode === "element"
        ? [ String(action.targetId) ]
        : [ ...states.keys() ].filter(targetId =>
            action.mode !== "all-except" || !excluded.has(targetId));

    for (const targetId of targets)
    {
        const actionTime = Number(action.actionTime) || 0;
        const fromDb = EvaluateVoiceVolumeState(
            states.get(targetId),
            actionTime,
        );
        const requested = action.kind === "reset-bus-volume"
            ? 0
            : action.valueMode === "relative"
                ? fromDb + Number(action.busVolumeDb)
                : Number(action.busVolumeDb);
        const toDb = Math.max(
            -200,
            Math.min(
                200,
                Number.isFinite(requested) ? requested : 0,
            ),
        );

        states.set(targetId, {
            fromDb,
            toDb,
            startTime: actionTime,
            duration: Math.max(
                0,
                Number(action.transitionMs) || 0,
            ) / 1000,
            curve: Number(action.curve ?? LINEAR_FADE_CURVE),
        });
    }
}

function ApplyVoiceFilterAction(states, action, property)
{
    if (!(states instanceof Map))
    {
        return;
    }
    const resetting = action.kind.startsWith("reset-");
    // Voice-property state is stored on exact Wwise object identities. Because
    // the serialized exception contains only an object ID/flags, the current
    // qualified interpretation excludes exact keys rather than hierarchy
    // branches; EVE does not exercise this broader mode.
    const excluded = new Set(
        (action.exceptions ?? []).map(value => String(value.targetId)),
    );
    const targets = action.mode === "element"
        ? [ String(action.targetId) ]
        : [ ...states.keys() ].filter(targetId =>
            action.mode !== "all-except" || !excluded.has(targetId));

    for (const targetId of targets)
    {
        const actionTime = Number(action.actionTime) || 0;
        const fromPercent = EvaluateVoiceFilterState(
            states.get(targetId),
            actionTime,
        );
        const authored = Number(action[property]);
        const requested = resetting
            ? 0
            : action.valueMode === "relative"
                ? fromPercent + authored
                : authored;
        const toPercent = Math.max(
            -100,
            Math.min(
                100,
                Number.isFinite(requested) ? requested : 0,
            ),
        );

        states.set(targetId, {
            fromPercent,
            toPercent,
            startTime: actionTime,
            duration: Math.max(
                0,
                Number(action.transitionMs) || 0,
            ) / 1000,
            curve: Number(action.curve ?? LINEAR_FADE_CURVE),
        });
    }
}

function EvaluateVoiceFilterTargets(states, matchIds, at)
{
    let result = 0;

    for (let i = 0; i < matchIds.length; i++)
    {
        if (RepeatsEarlierId(matchIds, i)) continue;
        result += EvaluateVoiceFilterState(states.get(String(matchIds[i])), at);
    }
    return result;
}

/**
 * Whether an id in a list repeats one before it, compared as strings; a target counts once.
 *
 * @param {Array<string|number>} ids The ids.
 * @param {number} index The position of the id.
 * @returns {boolean} True when an earlier position holds the same id.
 */
function RepeatsEarlierId(ids, index)
{
    const id = String(ids[index]);

    for (let i = 0; i < index; i++)
    {
        if (String(ids[i]) === id) return true;
    }
    return false;
}

function EvaluateVoiceFilterState(state, at)
{
    if (!state)
    {
        return 0;
    }

    const duration = Number(state.duration) || 0;
    const progress = duration <= 0
        ? 1
        : Math.max(0, Math.min(
            1,
            ((Number(at) || 0) - state.startTime) / duration,
        ));

    if (progress <= 0)
    {
        return state.fromPercent;
    }
    if (progress >= 1)
    {
        return state.toPercent;
    }
    return state.fromPercent
        + (state.toPercent - state.fromPercent)
            * evaluateWwiseInterpolation(state.curve, progress);
}

function VoiceTargetTransitionBoundaries(states, matchIds, from)
{
    CollectTargetBoundaries(states, matchIds, from);
    return TakeBoundaries();
}

function ScheduleVoiceVolumeGain(
    param,
    voice,
    context,
    smoothDistance = false,
)
{
    if (!param)
    {
        return;
    }

    const now = context.currentTime;
    const states = voice.voiceVolumeStates;
    const matchIds = voice.matchIds;

    CollectFutureBoundaries(voice.controlTransitionBoundaries, now);
    CollectTargetBoundaries(states, matchIds, now);
    const boundaries = TakeBoundaries();

    const evaluate = at =>
    {
        let value = 1;

        try
        {
            value = voice.getGainAtVoiceVolumeDb(
                EvaluateVoiceVolumeTargets(states, matchIds, at),
                at,
            );
        }
        catch
        {
            value = 1;
        }

        const gain = Number(value);

        const authored = Number.isFinite(gain) ? Math.max(0, gain) : 1;
        const distance = Number(voice.distanceGainValue);

        return authored * (
            Number.isFinite(distance) ? Math.max(0, distance) : 1
        );
    };

    if (smoothDistance && !boundaries.length)
    {
        CjsAudioParamSchedule.holdAudioParam(param, now);
        SetSpatialAudioParam(param, evaluate(now), context, true);
        return;
    }

    CjsAudioParamSchedule.scheduleAudioParam(param, context, now, boundaries, evaluate);
}

function ScheduleBusVoiceRtpcGain(
    param,
    voice,
    context,
    busRtpcCatalog,
    readGlobalRtpc,
)
{
    if (!param)
    {
        return;
    }
    const now = context.currentTime;
    const busPathIds = voice.busPathIds;

    CollectFutureBoundaries(voice.controlTransitionBoundaries, now);
    const boundaries = TakeBoundaries();
    const evaluate = at => 10 ** (
        evaluateBusVoiceRtpcGainDb(
            busRtpcCatalog,
            busPathIds,
            readGlobalRtpc,
            at,
        ) / 20
    );

    CjsAudioParamSchedule.scheduleAudioParam(param, context, now, boundaries, evaluate);
}

function ScheduleBusVoiceActionGain(param, voice, context)
{
    if (!param)
    {
        return;
    }
    const now = context.currentTime;
    const states = voice.busVoiceVolumeStates;
    const busPathIds = Array.isArray(voice.busPathIds)
        ? voice.busPathIds
        : [];
    const boundaries = VoiceTargetTransitionBoundaries(
        states,
        busPathIds,
        now,
    );
    const evaluate = at => 10 ** (
        EvaluateVoiceVolumeTargets(states, busPathIds, at) / 20
    );

    CjsAudioParamSchedule.scheduleAudioParam(param, context, now, boundaries, evaluate);
}

function ScheduleBusVolumeGain(
    param,
    voice,
    context,
    busRtpcCatalog,
    readGlobalRtpc,
    busStateCatalog,
    readGlobalStateWeights,
    busDuckingController,
)
{
    if (!param)
    {
        return;
    }
    const now = context.currentTime;
    const states = voice.busVolumeStates;
    const busPathIds = voice.busPathIds;

    CollectTargetBoundaries(states, busPathIds, now);
    CollectFutureBoundaries(voice.controlTransitionBoundaries, now);
    if (busDuckingController !== null)
    {
        CollectFutureBoundaries(
            busDuckingController.TransitionBoundaries(
                busPathIds,
                now,
                voice.sharedBusDucking ? "voice-volume" : null,
            ),
            now,
        );
    }
    const boundaries = TakeBoundaries();
    const authoredBusVolumeDb = Number(voice.authoredBusVolumeDb) || 0;
    const authoredBusMakeUpGainDb =
        Number(voice.authoredBusMakeUpGainDb) || 0;
    const authoredOutputBusVolumeDb =
        Number(voice.authoredOutputBusVolumeDb) || 0;
    const evaluate = at => 10 ** ((
        (voice.sharedBusFaders ? 0 : authoredBusVolumeDb)
        + authoredBusMakeUpGainDb
        + authoredOutputBusVolumeDb
        + EvaluateVoiceVolumeTargets(states, busPathIds, at)
        + (voice.sharedBusFaders ? 0 : evaluateBusRtpcGainDb(
            busRtpcCatalog,
            busPathIds,
            readGlobalRtpc,
            at,
        ))
        + (voice.sharedBusFaders ? 0 : evaluateBusStateGainDb(
            busStateCatalog,
            busPathIds,
            readGlobalStateWeights,
            at,
        ))
        + (busDuckingController === null
            ? 0
            : busDuckingController.EvaluateGainDb(
                busPathIds,
                at,
                voice.sharedBusDucking ? "voice-volume" : null,
            ))
    ) / 20);

    CjsAudioParamSchedule.scheduleAudioParam(param, context, now, boundaries, evaluate);
}

function EvaluateVoiceVolumeTargets(states, matchIds, at)
{
    let result = 0;

    for (let i = 0; i < matchIds.length; i++)
    {
        if (RepeatsEarlierId(matchIds, i)) continue;
        result += EvaluateVoiceVolumeState(
            states.get(String(matchIds[i])),
            at,
        );
    }
    return result;
}

function EvaluateVoiceVolumeState(state, at)
{
    if (!state)
    {
        return 0;
    }

    const duration = Number(state.duration) || 0;
    const progress = duration <= 0
        ? 1
        : Math.max(
            0,
            Math.min(
                1,
                ((Number(at) || 0) - state.startTime) / duration,
            ),
        );

    if (progress <= 0)
    {
        return state.fromDb;
    }
    if (progress >= 1)
    {
        return state.toDb;
    }

    const from = 10 ** (state.fromDb / 20);
    const to = 10 ** (state.toDb / 20);
    const gain = from + (to - from) * evaluateWwiseInterpolation(
        state.curve,
        progress,
    );

    return 20 * Math.log10(Math.max(1e-10, gain));
}

function ApplyVoicePitchAction(states, targetId, action)
{
    const actionTime = Number(action.actionTime) || 0;
    const fromCents = EvaluateVoicePitchState(
        states.get(targetId),
        actionTime,
    );
    const requested = action.kind === "reset-voice-pitch"
        ? 0
        : action.valueMode === "relative"
            ? fromCents + Number(action.pitchCents)
            : Number(action.pitchCents);
    const toCents = Math.max(
        -2400,
        Math.min(
            2400,
            Number.isFinite(requested) ? requested : 0,
        ),
    );

    states.set(targetId, {
        fromCents,
        toCents,
        startTime: actionTime,
        duration: Math.max(
            0,
            Number(action.transitionMs) || 0,
        ) / 1000,
        curve: Number(action.curve ?? LINEAR_FADE_CURVE),
    });
}

/**
 * Whether a voice reads a game-object RTPC. A null name stands for any change, and a voice whose resolver did not
 * name the RTPCs it reads counts as reading all of them.
 *
 * @param {object} voice The voice.
 * @param {string|null} rtpcName The RTPC name, or null.
 * @returns {boolean} True when a change to the RTPC can change the voice.
 */
function VoiceReadsObjectRtpc(voice, rtpcName)
{
    return rtpcName === null
        || voice.objectRtpcNames === null
        || voice.objectRtpcNames.includes(rtpcName);
}

function UsesVoicePitchAutomation(voice)
{
    return Boolean(voice.getPlaybackRateAtVoicePitchCents)
        && (voice.voicePitchStates instanceof Map || voice.usesBusPitch);
}

function EvaluateVoicePitchTargets(states, matchIds, at)
{
    let result = 0;

    for (let i = 0; i < matchIds.length; i++)
    {
        if (RepeatsEarlierId(matchIds, i)) continue;
        result += EvaluateVoicePitchState(
            states.get(String(matchIds[i])),
            at,
        );
    }
    return result;
}

function EvaluateVoicePitchState(state, at)
{
    if (!state)
    {
        return 0;
    }

    const duration = Number(state.duration) || 0;
    const progress = duration <= 0
        ? 1
        : Math.max(
            0,
            Math.min(
                1,
                ((Number(at) || 0) - state.startTime) / duration,
            ),
        );

    if (progress <= 0)
    {
        return state.fromCents;
    }
    if (progress >= 1)
    {
        return state.toCents;
    }
    return state.fromCents
        + (state.toCents - state.fromCents)
            * evaluateWwiseInterpolation(state.curve, progress);
}

function VoicePitchTransitionEnd(voice, from)
{
    return VoicePitchTransitionBoundaries(voice, from).at(-1)
        ?? (Number(from) || 0);
}

function VoicePitchTransitionBoundaries(voice, from)
{
    CollectFutureBoundaries(voice.controlTransitionBoundaries, from);
    CollectTargetBoundaries(voice.voicePitchStates, voice.matchIds, from);
    return TakeBoundaries();
}

function EvaluateVoicePitchPlaybackRate(voice, at)
{
    let value = 1;

    try
    {
        const busPitchCents = Number(
            voice.getBusStateProperties(at).pitchCents,
        ) || 0;

        value = voice.getPlaybackRateAtVoicePitchCents(
            EvaluateVoicePitchTargets(
                voice.voicePitchStates,
                voice.matchIds,
                at,
            ) + busPitchCents,
            at,
        );
    }
    catch
    {
        value = 1;
    }

    const rate = Number(value);

    return Number.isFinite(rate) && rate > 0 ? rate : 1;
}

function IntegrateVoicePitchPlaybackRate(voice, from, to)
{
    const start = Number(from);
    const end = Number(to);

    if (!Number.isFinite(start)
        || !Number.isFinite(end)
        || end <= start)
    {
        return 0;
    }

    // The voice's boundaries after the start hold its Voice Pitch targets' starts and ends; the ones before the end
    // split the interval into segments.
    const boundaries = VoicePitchTransitionBoundaries(voice, start);
    let result = 0;
    let segmentStart = start;

    for (let segment = 0; segmentStart < end; segment++)
    {
        const segmentEnd = segment < boundaries.length && boundaries[segment] < end
            ? boundaries[segment]
            : end;
        const step = (segmentEnd - segmentStart) / FADE_CURVE_SAMPLES;

        for (let index = 0; index < FADE_CURVE_SAMPLES; index++)
        {
            result += EvaluateVoicePitchPlaybackRate(
                voice,
                segmentStart + (index + 0.5) * step,
            ) * step;
        }
        segmentStart = segmentEnd;
    }
    return result;
}

function ScheduleVoicePitchPlaybackRate(param, voice, context)
{
    if (!param)
    {
        return;
    }

    const now = context.currentTime;
    const boundaries = VoicePitchTransitionBoundaries(voice, now);

    CjsAudioParamSchedule.scheduleAudioParam(
        param,
        context,
        now,
        boundaries,
        at => EvaluateVoicePitchPlaybackRate(voice, at),
    );
}

function SolveVoicePitchRepeatEnd(voice, now)
{
    const start = Math.max(
        Number(now) || 0,
        Number(voice.repeatAnchorContextTime) || 0,
    );
    const remaining = Math.max(
        0,
        Number(voice.repeatRemainingSeconds) || 0,
    );
    const transitionEnd = VoicePitchTransitionEnd(voice, start);
    const duringTransition = IntegrateVoicePitchPlaybackRate(
        voice,
        start,
        transitionEnd,
    );

    if (remaining <= duringTransition && transitionEnd > start)
    {
        let low = start;
        let high = transitionEnd;

        for (let index = 0; index < 32; index++)
        {
            const middle = (low + high) * 0.5;

            if (IntegrateVoicePitchPlaybackRate(
                voice,
                start,
                middle,
            ) < remaining)
            {
                low = middle;
            }
            else
            {
                high = middle;
            }
        }
        return high;
    }

    const finalRate = EvaluateVoicePitchPlaybackRate(
        voice,
        transitionEnd,
    );

    return transitionEnd
        + Math.max(0, remaining - duringTransition) / finalRate;
}

function ScheduleWwiseFade(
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
    const curveID = Number(curve);
    const startValue = from
        + (to - from) * evaluateWwiseInterpolation(
            curveID,
            startProgress,
        );

    if ("value" in param)
    {
        param.value = startValue;
    }
    if (curveID === LINEAR_FADE_CURVE)
    {
        param.setValueAtTime(startValue, when);
        param.linearRampToValueAtTime(to, when + duration);
        return;
    }

    const values = new Float32Array(FADE_CURVE_SAMPLES);

    for (let index = 0; index < values.length; index++)
    {
        const ratio = index / (values.length - 1);
        const sampleProgress = startProgress
            + (1 - startProgress) * ratio;

        values[index] = from
            + (to - from) * evaluateWwiseInterpolation(
                curveID,
                sampleProgress,
            );
    }
    param.setValueCurveAtTime(values, when, duration);
}

function CrossfadeTiming(voice, transitionMs)
{
    const duration = Number(voice.buffer.duration);
    const rate = Number(voice.playbackRate);
    const start = Number(voice.startContextTime);
    const offset = Math.max(0, Number(voice.offsetSeconds) || 0);
    const playCount = Math.max(
        1,
        Number(voice.playCount) || 1,
    );

    if (voice.loop
        || !Number.isFinite(duration)
        || duration <= 0
        || !Number.isFinite(rate)
        || rate <= 0
        || !Number.isFinite(start))
    {
        return null;
    }

    const remaining = Math.max(0, duration - offset)
        + duration * (playCount - 1);
    const naturalEnd = start + remaining / rate;
    const authored = Math.max(
        0,
        Number(transitionMs) || 0,
    ) / 1000;
    const crossfadeDuration = Math.min(
        authored,
        duration / rate / 2,
        remaining / rate,
    );

    return {
        boundary: naturalEnd - crossfadeDuration,
        duration: crossfadeDuration,
        naturalEnd,
    };
}

function ScheduleCrossfadeGain(
    param,
    from,
    to,
    when,
    duration,
    mode,
)
{
    if (!param)
    {
        return;
    }
    if (!(duration > 0))
    {
        param.setValueAtTime(to, when);
        if ("value" in param)
        {
            param.value = to;
        }
        return;
    }
    if (mode !== "crossfade-power")
    {
        param.setValueAtTime(from, when);
        param.linearRampToValueAtTime(to, when + duration);
        return;
    }

    const values = new Float32Array(FADE_CURVE_SAMPLES);
    const incoming = to > from;

    for (let index = 0; index < values.length; index++)
    {
        const ratio = index / (values.length - 1);

        values[index] = incoming
            ? Math.sin(ratio * Math.PI / 2)
            : Math.cos(ratio * Math.PI / 2);
    }
    param.setValueCurveAtTime(values, when, duration);
}

function EvaluateCrossfadeGain(from, to, progress, mode)
{
    const ratio = Math.max(0, Math.min(1, Number(progress) || 0));

    if (mode === "crossfade-power")
    {
        return to > from
            ? Math.sin(ratio * Math.PI / 2)
            : Math.cos(ratio * Math.PI / 2);
    }
    return from + (to - from) * ratio;
}

meta.define({
    name: "CjsWebAudioSoundEngine",
    interfaces: [ ICjsWwiseSoundEngine ]
})(CjsWebAudioSoundEngine);
