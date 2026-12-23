import { blue } from "#blue";
import { BeClasses } from "#exposure/registry";
// CarbonEngineJS original (no Carbon counterpart). The audio system
// composition root: owns the AudManager + AudStaticDataRepository + WebAudio
// backend and wires them into the AudGameObjResource realization seams.
// Implements the ICjsAudioSystem contract shape consumed by core composition.
//
// Headless-first: constructing the system does NOT require an AudioContext -
// pass one (or a factory) only when sound should actually be realized. Without
// it, the graph runs in Carbon's null-manager/headless mode untouched.
import { AudGameObjResource } from "./trinity/audio/AudGameObjResource.js";
import { CjsWwiseSoundEngineStub } from "./CjsWwiseSoundEngineStub.js";
import { AudEmitter } from "./trinity/audio/AudEmitter.js";
import { AudManager } from "./trinity/audio/AudManager.js";
import { AudStaticDataRepository } from "./trinity/audio/AudStaticDataRepository.js";
import { AudioCurveSetDriver } from "./trinity/audio/AudioCurveSetDriver.js";
import { CjsWebAudioSoundEngine } from "./CjsWebAudioSoundEngine.js";
import { CjsMusicEngine } from "./CjsMusicEngine.js";
import { ICjsMusicEngine } from "./ICjsMusicEngine.js";
import { CjsAudioBackendGlobalReaders } from "./internal/CjsAudioBackendGlobalReaders.js";
import { CjsBusDuckingController } from "./internal/CjsBusDuckingController.js";
import { CjsBusGraphRuntime } from "./internal/CjsBusGraphRuntime.js";
import { CjsSharedBusMixer } from "./internal/CjsSharedBusMixer.js";
import {
    normalizeWwiseDynamicsMode,
    normalizeWwiseDistortionMode,
    normalizeWwiseModulationMode,
    normalizeWwiseMeterFeedbackMode,
    normalizeWwiseReverbMode,
    normalizeWwiseRoomVerbMode,
    normalizeWwiseVoiceLimitMode,
} from "./internal/busEffects.js";
import {
    normalizeWwiseObstructionOcclusionMode,
} from "./internal/obstructionOcclusion.js";
import { meta } from "#schema";

/** Audio system composition root: repository + manager + backend, attached to the graph seams. */
export class CjsAudioSystem
{
    /**
     * Validates the small host-owned music-engine contract.
     *
     * An engine implements `HandlesEvent(name)`, `PostEvent(...)`,
     * `ExecuteAction(action, playingID, fadeOutDuration)`, `Process()` and
     * `Dispose()`; switch, state, volume, play-position, seek and media-cache
     * methods are optional. `PostEvent` must call its completion callback
     * exactly once. A `createMusicEngine(options)` factory is called
     * synchronously at `Enable()` with `{ context, destination, graph,
     * loadMedia, ... }` and must return the engine, not a promise. Without a
     * factory or injected engine, a `musicGraph` selects the built-in
     * `CjsMusicEngine`.
     *
     * @param {object|null|undefined} engine The engine to check.
     * @throws {TypeError} When the engine is a promise or lacks a required method.
     * @returns {object|null} The engine, or null when none is given.
     */
    static ValidateMusicEngine(engine)
    {
        if (engine === null || engine === undefined)
        {
            return null;
        }
        if (engine.then)
        {
            throw new TypeError("A music-engine factory must return an engine synchronously.");
        }
        // A host-injected engine is the one boundary here: it must declare
        // every ICjsMusicEngine method, so a gap fails at injection instead of
        // at the first call.
        const required = Object.getOwnPropertyNames(ICjsMusicEngine.prototype)
            .filter(name => name !== "constructor");
        const missing = required.filter(name => !engine[name]);
        if (missing.length)
        {
            throw new TypeError(`A music engine must implement ICjsMusicEngine. Missing: ${missing.join(", ")}.`);
        }
        return engine;
    }

    /** The AudManager installed as the graph's audio manager. */
    manager = new AudManager();

    /** The static data repository the manager reads event metadata from. */
    repository = new AudStaticDataRepository();

    /** The sound engine: a CjsWebAudioSoundEngine once a context exists, or null. */
    backend = null;

    /** The music engine, made with the backend, or null. */
    musicEngine = null;

    /** Whether the system is attached to the graph's audio seams. */
    _attached = false;

    /** Loads an SFX source's decoded buffer, or null. */
    _loadBuffer = null;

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

    /** The State transition catalog, or null. */
    _stateTransitions = null;

    /** Makes the AudioContext, or null when none is given. */
    _createContext = null;

    /** Scales emitter distances for attenuation. */
    _distanceScale = 1;

    /** The music graph the music engine plays, or null. */
    _musicGraph = null;

    /** Loads music media, or null. */
    _loadMedia = null;

    /** Makes the music engine, or null for the default one. */
    _createMusicEngine = null;

    /** A music engine given at construction, used in place of making one, or null. */
    _providedMusicEngine = null;

    /** Called when an RTPC is applied, or null. */
    _applyRTPC = null;

    /** Called when an emitter's game object leaves the manager, or null. */
    _releaseGameObj = null;

    /** The buses' RTPC catalog, or null. */
    _busRtpcs = null;

    /** The buses' State catalog, or null. */
    _busStates = null;

    /** The buses' ducking catalog, or null. */
    _busDucking = null;

    /** The buses' effect catalog, or null. */
    _busEffects = null;

    /** The bus graph catalog, or null. */
    _busGraph = null;

    /** The CjsBusDuckingController made from the ducking catalog. */
    _busDuckingController = null;

    /** The CjsBusGraphRuntime made from the bus graph, or null. */
    _busGraphRuntime = null;

    /** The CjsSharedBusMixer, made with the backend, or null. */
    _busMixer = null;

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

    /** How Wwise voice limits are treated (a normalized mode). */
    _wwiseVoiceLimits = "strict";

    /** The emitters adopted into the system, by game object ID. */
    _adoptedEmitters = new Map();

    /** The curve set drivers adopted into the system. */
    _adoptedCurveSetDrivers = new Set();

    /**
     * Creates a headless-first audio composition with optional realization inputs.
     *
     * @param {object} [options={}] Construction options; every one is optional.
     * @param {Function} [options.createContext] Makes the AudioContext at `Enable()`.
     * @param {Function} [options.loadBuffer] Loads an SFX source's decoded buffer.
     * @param {Function} [options.hasEventStops] Answers whether an event has stop actions.
     * @param {Function} [options.hasSfxEvent] Answers whether an event is an SFX event.
     * @param {Function} [options.resolveSfxProgram] Resolves an SFX event's program.
     * @param {Function} [options.continueSfxProgram] Continues a continuous SFX program.
     * @param {Function} [options.prepareSfxProgram] Prepares an SFX program's selections.
     * @param {object} [options.stateTransitions] The State transition catalog.
     * @param {object} [options.audioMetadata] Event metadata the repository is initialized from.
     * @param {number} [options.distanceScale] Scales emitter distances for attenuation; 1 when absent or zero.
     * @param {object} [options.musicGraph] The music graph the built-in music engine plays.
     * @param {Function} [options.loadMedia] Loads music media.
     * @param {object} [options.musicEngine] A music engine used in place of making one.
     * @param {Function} [options.createMusicEngine] Makes the music engine from the backend's options.
     * @param {Function} [options.applyRTPC] Called when an RTPC is applied.
     * @param {Function} [options.releaseGameObj] Called with the game object ID when an emitter's game object leaves
     *   the manager.
     * @param {object} [options.busRtpcs] The buses' RTPC catalog.
     * @param {object} [options.busStates] The buses' State catalog.
     * @param {object} [options.busDucking] The buses' ducking catalog.
     * @param {object} [options.busEffects] The buses' effect catalog.
     * @param {object} [options.busGraph] The bus graph catalog.
     * @param {string} [options.wwiseDynamics="strict"] How Wwise dynamics effects are treated.
     * @param {string} [options.wwiseDistortion="strict"] How Wwise distortion effects are treated.
     * @param {string} [options.wwiseModulation="strict"] How Wwise modulation effects are treated.
     * @param {string} [options.wwiseReverb="strict"] How Wwise reverb effects are treated.
     * @param {string} [options.wwiseRoomVerb="strict"] How Wwise RoomVerb effects are treated.
     * @param {string} [options.wwiseMeterFeedback="strict"] How Wwise Meter feedback is treated.
     * @param {string} [options.wwiseObstructionOcclusion="strict"] How Wwise obstruction and occlusion are treated.
     * @param {string} [options.wwiseVoiceLimits="strict"] How Wwise voice limits are treated.
     */
    constructor({
        createContext,
        loadBuffer,
        hasEventStops,
        hasSfxEvent,
        resolveSfxProgram,
        continueSfxProgram,
        prepareSfxProgram,
        stateTransitions,
        audioMetadata,
        distanceScale,
        musicGraph,
        loadMedia,
        musicEngine,
        createMusicEngine,
        applyRTPC,
        releaseGameObj,
        busRtpcs,
        busStates,
        busDucking,
        busEffects,
        busGraph,
        wwiseDynamics = "strict",
        wwiseDistortion = "strict",
        wwiseModulation = "strict",
        wwiseReverb = "strict",
        wwiseRoomVerb = "strict",
        wwiseMeterFeedback = "strict",
        wwiseObstructionOcclusion = "strict",
        wwiseVoiceLimits = "strict",
    } = {})
    {
        this._createContext = createContext ?? null;
        this._loadBuffer = loadBuffer ?? null;
        this._hasEventStops = hasEventStops ?? null;
        this._hasSfxEvent = hasSfxEvent ?? null;
        this._resolveSfxProgram = resolveSfxProgram ?? null;
        this._continueSfxProgram = continueSfxProgram ?? null;
        this._prepareSfxProgram = prepareSfxProgram ?? null;
        this._stateTransitions = stateTransitions ?? null;
        this._distanceScale = Number(distanceScale) || 1;
        this._musicGraph = musicGraph ?? null;
        this._loadMedia = loadMedia ?? null;
        this._providedMusicEngine = musicEngine ?? null;
        this._createMusicEngine = createMusicEngine ?? null;
        this._applyRTPC = applyRTPC ?? null;
        this._releaseGameObj = releaseGameObj ?? null;
        this.manager.onGameObjectUnregistered = gameObjID =>
        {
            this._adoptedEmitters.delete(gameObjID);
            if (this._releaseGameObj !== null) this._releaseGameObj(gameObjID);
        };
        this._busRtpcs = busRtpcs ?? null;
        this._busStates = busStates ?? null;
        this._busDucking = busDucking ?? null;
        this._busEffects = busEffects ?? null;
        this._busGraph = busGraph ?? null;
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
        this._wwiseVoiceLimits = normalizeWwiseVoiceLimitMode(
            wwiseVoiceLimits,
        );
        if (audioMetadata)
        {
            this.repository.Initialize(audioMetadata);
        }
    }

    /**
     * Wires the three AudGameObjResource seams to this system; a different owner must be disposed first.
     *
     * @throws {Error} When another audio system is attached.
     * @returns {CjsAudioSystem} This system.
     */
    Attach()
    {
        if (AudGameObjResource.manager && AudGameObjResource.manager !== this.manager)
        {
            throw new Error("Another audio system is attached; dispose it before attaching this system");
        }
        AudGameObjResource.manager = this.manager;
        AudGameObjResource.staticDataRepository = this.repository;
        AudGameObjResource.backend = this.backend ?? new CjsWwiseSoundEngineStub();
        this._attached = true;
        return this;
    }

    /**
     * Creates the WebAudio backend (browser-gesture time) and enables the engine.
     * Returns whether the engine actually enabled. Without a context the manager
     * stays a true null manager (Carbon Init-failure semantics): banks are never
     * tracked, posts return 0 and queue emitter-side for replay on a later
     * successful Enable's wake pass. This system must be attached before enabling;
     * engine Init belongs to its native manager and runs before JS music/bus composition.
     *
     * @param {string[]} [soundBanksToLoad=[]] Bank names to load on enable.
     * @returns {boolean} Whether the engine enabled.
     */
    Enable(soundBanksToLoad = [])
    {
        if (!this._attached || AudGameObjResource.manager !== this.manager) return false;
        if (!this.backend && this._createContext)
        {
            const context = this._createContext();
            if (context)
            {
                this._busGraphRuntime = this._busGraph
                    ? new CjsBusGraphRuntime(this._busGraph)
                    : null;
                this._busDuckingController = new CjsBusDuckingController(
                    this._busDucking,
                );
                this.backend = new CjsWebAudioSoundEngine({
                    context,
                    loadBuffer: this._loadBuffer,
                    isLoop: eventName => this.repository.EventIsLoop(eventName),
                    hasEventStops: this._hasEventStops,
                    hasSfxEvent: this._hasSfxEvent,
                    resolveSfxProgram: this._resolveSfxProgram,
                    continueSfxProgram: this._continueSfxProgram,
                    prepareSfxProgram: this._prepareSfxProgram,
                    stateTransitions: this._stateTransitions,
                    distanceScale: this._distanceScale,
                    applyRTPC: this._applyRTPC,
                    busRtpcs: this._busRtpcs,
                    busStates: this._busStates,
                    busDuckingController: this._busDuckingController,
                    busEffects: this._busEffects,
                    wwiseDynamics: this._wwiseDynamics,
                    wwiseDistortion: this._wwiseDistortion,
                    wwiseModulation: this._wwiseModulation,
                    wwiseReverb: this._wwiseReverb,
                    wwiseRoomVerb: this._wwiseRoomVerb,
                    wwiseMeterFeedback: this._wwiseMeterFeedback,
                    wwiseObstructionOcclusion:
                        this._wwiseObstructionOcclusion,
                    busGraphRuntime: this._busGraphRuntime,
                });

            }
        }
        if (this._attached)
        {
            AudGameObjResource.backend = this.backend ?? new CjsWwiseSoundEngineStub();
        }
        // Audio's slot always holds a silent engine. That is not evidence that
        // this playback system acquired its own requested audio context.
        if (!this.backend)
        {
            this.manager.Disable();
            return false;
        }
        if (this.manager.GetState() === "uninitialized" && !this.manager._Init()) return false;
        if (this._busGraphRuntime && !this._busMixer)
        {
            this._busMixer = new CjsSharedBusMixer({
                context: this.backend._context,
                runtime: this._busGraphRuntime,
                destination: this.backend.masterGain,
                busRtpcs: this._busRtpcs,
                busStates: this._busStates,
                busDuckingController: this._busDuckingController,
                globalReaders: this._CreateGlobalControlReaders(),
                wwiseDynamics: this._wwiseDynamics,
                wwiseMeterFeedback: this._wwiseMeterFeedback,
                wwiseVoiceLimits: this._wwiseVoiceLimits,
            });
        }
        this.backend.SetBusMixer(this._busMixer);
        if (!this.musicEngine)
        {
            this.musicEngine = this._CreateMusicEngine(this.backend._context);
        }
        this.backend.SetMusicEngine(this.musicEngine);
        for (const emitter of this._adoptedEmitters.values())
        {
            this._RecoverInitialEvent(emitter);
        }
        this.manager.Enable(soundBanksToLoad);
        if (this.manager.enabled)
        {
            for (const emitter of this._adoptedEmitters.values())
            {
                emitter.RealizePlacement();
            }
            for (const driver of this._adoptedCurveSetDrivers)
            {
                driver.Initialize();
            }
        }
        return this.manager.enabled;
    }

    /**
     * Creates the backend's global RTPC and State readers once per enable.
     *
     * @returns {CjsAudioBackendGlobalReaders} Readers over the backend.
     */
    _CreateGlobalControlReaders()
    {
        return new CjsAudioBackendGlobalReaders(this.backend);
    }

    /**
     * Creates or validates the configured music engine for one backend.
     *
     * @param {AudioContext} context The backend's AudioContext.
     * @returns {object|null} The music engine, or null when neither an engine, a factory nor a music graph is
     *   configured.
     */
    _CreateMusicEngine(context)
    {
        if (this._providedMusicEngine)
        {
            return CjsAudioSystem.ValidateMusicEngine(
                this._providedMusicEngine,
            );
        }

        const options = {
            context,
            destination: this.backend.masterGain ?? context.destination,
            graph: this._musicGraph,
            loadMedia: this._loadMedia,
            busRtpcs: this._busRtpcs,
            busStates: this._busStates,
            busDuckingController: this._busDuckingController,
            busEffects: this._busEffects,
            busGraphRuntime: this._busGraphRuntime,
            busMixer: this._busMixer,
            globalReaders: this._CreateGlobalControlReaders(),
        };

        if (this._createMusicEngine)
        {
            return CjsAudioSystem.ValidateMusicEngine(
                this._createMusicEngine(options),
            );
        }
        return this._musicGraph
            ? new CjsMusicEngine(options)
            : null;
    }

    /**
     * Culls, clears banks, drops the engine to disabled.
     */
    Disable()
    {
        this.manager.Disable();
        if (this.backend !== null) this.backend.StopAll();
    }

    /**
     * Explicitly processes audio once. Normal hosts drive Blue's tick instead;
     * the enabled native manager is its registered recipient.
     */
    Process()
    {
        this.manager.Process();
    }

    /**
     * Replaces the optional music engine. Applications can inject an engine
     * backed by WebAudio buffers, HTMLMediaElement streaming, or another host
     * source as long as it implements the documented music-engine contract.
     *
     * @param {object|null} engine The new music engine, or null for none.
     * @param {object} [options={}] Replacement options.
     * @param {boolean} [options.disposePrevious=true] Whether the replaced engine is disposed.
     * @returns {object|null} The installed engine.
     */
    SetMusicEngine(engine, { disposePrevious = true } = {})
    {
        const next = CjsAudioSystem.ValidateMusicEngine(engine);
        const previous = this.musicEngine;
        if (previous === next)
        {
            return next;
        }
        if (this.backend !== null) this.backend.SetMusicEngine(null);
        if (disposePrevious && previous !== null)
        {
            previous.Dispose();
        }
        this.musicEngine = next;
        this._providedMusicEngine = next;
        if (this.backend !== null) this.backend.SetMusicEngine(next);
        return next;
    }

    /**
     * Posts an event directly to the injected/built-in music engine.
     *
     * Bypasses the Carbon event catalog, so application-owned event names need
     * no Wwise metadata. Returns 0 when the engine does not handle the event.
     *
     * @param {string} eventName Event name.
     * @param {Function} [onFinished] Called with the playing ID when the event ends.
     * @returns {number} The playing ID, or 0 when nothing was posted.
     */
    PostMusicEvent(eventName, onFinished)
    {
        return this.backend === null ? 0 : this.backend.PostMusicEvent(eventName, onFinished);
    }

    /**
     * Stops a directly posted or emitter-routed music event.
     *
     * @param {number} playingID Playing ID.
     * @param {number} [fadeOutDuration=1000] Fade in milliseconds.
     * @returns {boolean} Whether a music event was stopped.
     */
    StopMusicEvent(playingID, fadeOutDuration = 1000)
    {
        return this.backend !== null && this.backend.StopMusicEvent(playingID, fadeOutDuration);
    }

    /**
     * Releases one decoded source from the built-in music cache. Sources that
     * are still playing keep their buffer until they finish.
     *
     * @param {string} sourceId Music source ID.
     * @returns {boolean} Whether a cached source was released.
     */
    ReleaseMusicMedia(sourceId)
    {
        return this.musicEngine !== null && this.musicEngine.ReleaseMedia(sourceId);
    }

    /**
     * Releases all inactive decoded sources retained by the music engine.
     *
     * @returns {number} How many sources were released.
     */
    ClearMusicMedia()
    {
        return this.musicEngine === null ? 0 : this.musicEngine.ClearMedia();
    }

    /**
     * Creates and adopts one Carbon AudEmitter from a plain descriptor. A
     * descriptor position places the emitter through SetPosition, the one call
     * that marks a Carbon game object as placed; `position` itself is READ.
     *
     * @param {object} [descriptor={}] AudEmitter values plus an optional `position`; `prefix` and
     *   `attenuationScalingFactor` stand in for `eventPrefix` and `scalingFactor`.
     * @returns {AudEmitter} The adopted emitter.
     */
    CreateEmitter(descriptor = {})
    {
        const { position, ...values } = descriptor;
        if (values.eventPrefix === undefined && values.prefix !== undefined)
        {
            values.eventPrefix = values.prefix;
        }
        if (values.scalingFactor === undefined && values.attenuationScalingFactor !== undefined)
        {
            values.scalingFactor = values.attenuationScalingFactor;
        }
        delete values.prefix;
        delete values.attenuationScalingFactor;
        const emitter = AudEmitter.from(values);
        if (position !== undefined) emitter.SetPosition([ 0, 0, 1 ], [ 0, 1, 0 ], position);
        return this.AdoptEmitter(emitter);
    }

    /**
     * Registers an emitter constructed before system attachment. Idempotent
     * for the same object and rejects a different object reusing its ID.
     *
     * @param {AudGameObjResource} emitter The emitter to register.
     * @throws {TypeError} When the argument is not an AudGameObjResource.
     * @throws {Error} When a different object holds the emitter's ID.
     * @returns {AudGameObjResource} The emitter.
     */
    AdoptEmitter(emitter)
    {
        if (!(emitter instanceof AudGameObjResource))
        {
            throw new TypeError("CjsAudioSystem.AdoptEmitter requires an AudGameObjResource.");
        }
        const existing = this.manager.GetAudioEmitter(emitter.ID);
        if (existing && existing !== emitter)
        {
            throw new Error(`Audio game-object ID ${emitter.ID} is already registered.`);
        }
        if (!existing)
        {
            this.manager.RegisterGameObject(emitter.ID, emitter);
        }
        this._adoptedEmitters.set(emitter.ID, emitter);
        if (this.manager.enabled)
        {
            this._RecoverInitialEvent(emitter);
            emitter.Wake();
            emitter.RealizePlacement();
        }
        return emitter;
    }

    /**
     * Recovers one persisted Initialize-time event lost before graph seams existed.
     *
     * @param {AudGameObjResource} emitter The adopted emitter.
     */
    _RecoverInitialEvent(emitter)
    {
        if (!emitter.isUsed && emitter.eventName)
        {
            emitter.PostEvent(emitter.eventName);
        }
    }

    /**
     * Registers a preconstructed audio curve-set driver.
     *
     * @param {AudioCurveSetDriver} driver The driver to register.
     * @throws {TypeError} When the argument is not an AudioCurveSetDriver.
     * @returns {AudioCurveSetDriver} The driver.
     */
    AdoptCurveSetDriver(driver)
    {
        if (!(driver instanceof AudioCurveSetDriver))
        {
            throw new TypeError(
                "CjsAudioSystem.AdoptCurveSetDriver requires an AudioCurveSetDriver.",
            );
        }
        if (!this._adoptedCurveSetDrivers.has(driver))
        {
            driver.Initialize();
            this._adoptedCurveSetDrivers.add(driver);
        }
        return driver;
    }

    /**
     * Adopts every audio game object and curve driver in a declared graph. Ours: the root's `Traverse` walks the graph
     * over every kind of row, our members included, and visits each object it reaches once; the walk follows owned
     * members only, does not enter a resource and stops at an ended or indestructible object. Carbon has no such walk:
     * each emitter registers itself with the audio manager when made (AudGameObjResource.cpp:54-61, the call at :60).
     *
     * @param {object|null} root Root, including plain classes with Blue definitions.
     * @returns {object[]} Adopted objects, in visit order.
     */
    AdoptGraph(root)
    {
        const adopted = [];
        if (!root) return adopted;

        root.Traverse(value =>
        {
            if (BeClasses.DynamicCast(value, AudGameObjResource))
            {
                adopted.push(this.AdoptEmitter(value));
            }
            else if (BeClasses.DynamicCast(value, AudioCurveSetDriver))
            {
                adopted.push(this.AdoptCurveSetDriver(value));
            }
        });
        return adopted;
    }

    /**
     * Stops and unregisters an adopted emitter.
     *
     * @param {AudGameObjResource} emitter The emitter to release.
     * @returns {boolean} Whether the emitter was adopted and is now released.
     */
    ReleaseEmitter(emitter)
    {
        if (!(emitter instanceof AudGameObjResource)
            || this._adoptedEmitters.get(emitter.ID) !== emitter
            || this.manager.GetAudioEmitter(emitter.ID) !== emitter)
        {
            return false;
        }
        emitter.StopAll();
        emitter.UnregisterWwiseObject();
        if (this.backend !== null) this.backend.ReleaseGameObj(emitter.ID);
        this.manager.RemoveCallbackGameObject(emitter.ID);
        this.manager.UnregisterGameObject(emitter.ID);
        return true;
    }

    /**
     * Releases one adopted audio curve-set driver's monitored watcher.
     *
     * @param {AudioCurveSetDriver} driver The driver to release.
     * @returns {boolean} Whether the driver was adopted and is now released.
     */
    ReleaseCurveSetDriver(driver)
    {
        if (!(driver instanceof AudioCurveSetDriver)
            || !this._adoptedCurveSetDrivers.has(driver))
        {
            return false;
        }
        driver.Dispose();
        this._adoptedCurveSetDrivers.delete(driver);
        return true;
    }

    /**
     * Releases every adopted audio game object and curve driver in a declared graph, over the same walk as
     * `AdoptGraph`. Carbon has no such walk: each emitter unregisters itself from the audio manager in its destructor
     * (~AudGameObjResource, AudGameObjResource.cpp:105-111, UnregisterGameObject at :110).
     *
     * @param {object|null} root Root whose reachable audio objects are released.
     * @returns {object[]} Objects actually released, once each in visit order.
     */
    ReleaseGraph(root)
    {
        const released = [];
        if (!root) return released;

        root.Traverse(value =>
        {
            if (BeClasses.DynamicCast(value, AudGameObjResource) && this.ReleaseEmitter(value))
            {
                released.push(value);
            }
            else if (BeClasses.DynamicCast(value, AudioCurveSetDriver) && this.ReleaseCurveSetDriver(value))
            {
                released.push(value);
            }
        });
        return released;
    }

    /**
     * Ends the native manager/engine, releases system-owned music/buses and detaches graph seams.
     */
    Dispose()
    {
        this.manager.Disable();
        for (const emitter of [ ...this._adoptedEmitters.values() ])
        {
            this.ReleaseEmitter(emitter);
        }
        for (const driver of [ ...this._adoptedCurveSetDrivers ])
        {
            this.ReleaseCurveSetDriver(driver);
        }
        if (this.backend !== null) this.backend.SetMusicEngine(null);
        if (this.musicEngine !== null) this.musicEngine.Dispose();
        this.musicEngine = null;
        this._providedMusicEngine = null;
        blue.desMan.FinalDelete(this.manager);
        this.backend = null;
        if (this._busMixer !== null) this._busMixer.Dispose();
        this._busMixer = null;
        if (this._busGraphRuntime !== null) this._busGraphRuntime.Dispose();
        this._busGraphRuntime = null;
        if (this._busDuckingController !== null) this._busDuckingController.Dispose();
        this._busDuckingController = null;
        if (AudGameObjResource.manager === this.manager)
        {
            AudGameObjResource.manager = null;
            AudGameObjResource.staticDataRepository = null;
            AudGameObjResource.backend = new CjsWwiseSoundEngineStub();
        }
        this._attached = false;
    }
}

meta.define("CjsAudioSystem")(CjsAudioSystem);
