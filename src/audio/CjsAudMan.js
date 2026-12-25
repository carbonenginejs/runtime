import { buildSfxVoiceDescriptors } from "./internal/sfxVoiceDescriptors.js";
import { random as carbonRandom } from "#math/random";
import { meta } from "#schema";

import { coerceNonNegativeInteger, coercePositiveInteger } from "#utils/validation";
import { throwIfAborted } from "#utils/errors";
import { normalizeResourcePath } from "#utils/path";
import { AudioIO } from "#audioio";

// CarbonEngineJS original (no Carbon counterpart). Browser-only audio
// composition root that installs one complete semantic library and owns
// media selection, delivery, preparation, and decoded-buffer retention.
import { CjsAudioSystem } from "./CjsAudioSystem.js";
import { CjsJukebox } from "./CjsJukebox.js";
import { CjsSfxEngine } from "./CjsSfxEngine.js";
import { AudListener } from "./trinity/audio/AudListener.js";
import { AudMusicPlayer } from "./trinity/audio/AudMusicPlayer.js";
import { AudGameObjResource } from "./trinity/audio/AudGameObjResource.js";
import {
    installAudioLibraryDocument,
} from "./library/audioLibraryDocument.js";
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
    CjsAudManSharedAcquisition,
} from "./internal/CjsAudManSharedAcquisition.js";
import {
    normalizeWwiseObstructionOcclusionMode,
} from "./internal/obstructionOcclusion.js";

/** The events a user gesture is heard by. */
const GESTURES = [ "pointerdown", "keydown" ];
const DELIVERY_MODES = new Set([ "auto", "individual", "whole", "range" ]);
const PROVIDER_RESULT_ERROR = "Audio provider results must contain bytes or an AudioBuffer";
const ORIGINAL_MEDIA_TYPES = new Set([
    "",
    "application/octet-stream",
    "bnk",
    "wem",
]);

/**
 * Installs one complete audio-library document and owns media selection,
 * delivery, preparation, decode retention, and the composed audio system.
 *
 * Lifecycle: construct with a document and provider (or `InstallLibrary()`),
 * call `Enable(soundBanks)` from a browser gesture, create or adopt emitters
 * and drive Blue ticks, then release emitters/media or
 * `Dispose()`. Playback is scheduled on the AudioContext clock, not the host
 * update context.
 *
 * Failure signals: `InstallLibrary()` throws for anything but a current
 * schema-v2 document; `Enable()` returns `false` when no AudioContext could
 * be created (requested banks stay pending); `ResolveMedia()` throws when no
 * representation/provider route exists; `LoadMedia()` rejects on acquisition,
 * range, preparation or decode failure.
 *
 * Changing the effective provider, delivery mode or languages clears decoded
 * media and the music engine's retained media. `ReleaseMedia()`,
 * `ClearMedia()` and `ClearSourceData()` drop retained data without
 * cancelling active callers; provider replacement and disposal abort every
 * pending acquisition.
 */
export class CjsAudMan
{
    /** Whether decoded media is kept after its callers let go. */
    _cacheDecoded = true;

    /** Whether whole bank bytes are kept after their callers let go. */
    _cacheWholeBanks = true;

    /** The AudioContext, made on first use, or null. */
    _context = null;

    /** Makes the AudioContext, given at construction. */
    _createContext = null;

    /** The decoded media acquisitions, by selection key. */
    _decodedMedia = new Map();

    /** The banks loaded with every library. */
    _defaultSoundBanks = new Set();

    /** How media is delivered (a normalized mode). */
    _delivery = "auto";

    /** The media languages in preference order. */
    _languages = [];

    /** Whether the languages were set by the caller rather than taken from the library. */
    _languagesExplicit = false;

    /** The installed audio library, or null. */
    _library = null;

    /** The CjsJukebox the manager owns. */
    _jukebox = null;

    /** The AudListener, made with the system, or null. */
    _listener = null;

    /** The AudMusicPlayer emitter, or null. */
    _musicPlayer = null;

    /** Fetches media bytes, or null when none is set. */
    _mediaProvider = null;

    /** Loads a library file by path, or null when none is set. */
    _resourceLoader = null;

    /** The library loads in flight, by path. */
    _loadOperations = new Map();

    /** Counts library installs, so a superseded install is dropped. */
    _installGeneration = 0;

    /** The banks asked for before the system was ready. */
    _banksWaitingToLoad = new Set();

    /** Picks an event's media id, or null for the default choice. */
    _selectEventMedia = null;

    /** The CjsSfxEngine of the installed library, or null. */
    _sfxEngine = null;

    /** The CjsAudioSystem, made on first use, or null. */
    _system = null;

    /** The options the CjsAudioSystem is made with. */
    _systemOptions = null;

    /** A short silent buffer for timed silences, made on first use, or null. */
    _timedSilenceBuffer = null;

    /** The whole bank acquisitions, by key. */
    _wholeBanks = new Map();

    /** The random source the engines use, given at construction. */
    _random = null;

    /** The value of `audioEnabled`. */
    _audioEnabled = false;

    /** The last failure enabling audio, until `audioEnabled` goes off; null when none. */
    _enableFailure = null;

    /** The gesture listener Initialize installs, with the windows it is on; null when none. Shutdown removes it. */
    _gesture = null;

    /**
     * Creates an uninstalled manager or installs the supplied complete
     * audio-library document immediately.
     *
     * Construction never creates an AudioContext or performs media I/O.
     * `mediaProvider` and `resourceLoader` are forwarded to
     * `SetMediaProvider()` and `SetResourceLoader()`. `defaultSoundBanks`
     * names banks that are requested on every `Enable()` and cannot be
     * unloaded through the bank-intent methods. `musicLibrary`,
     * `loadMusicTrack` and `isMusicTrackAvailable` opt into `jukebox`; the
     * manager never fetches a song's `url` or `path` itself.
     *
     * Effect policies are host runtime options, never stored in the library
     * document. Each defaults to `"strict"`; any value other than `"strict"`
     * or its one opt-in value throws synchronously, and one policy never
     * enables another. `CjsAudioSystem` forwards them to the backend; only
     * `wwiseDynamics`, `wwiseMeterFeedback` and `wwiseVoiceLimits` reach the
     * shared bus mixer. Opt-in admission is a bounded browser approximation,
     * not Wwise DSP equivalence.
     *
     * | Option | Opt-in value | Admits | Strict outcome |
     * | --- | --- | --- | --- |
     * | `wwiseDynamics` | `"approximate-web-audio"` | static linked Compressor/Peak Limiter, shared bus and source-local | shared route blocked; source chain omitted, voice dry |
     * | `wwiseModulation` | `"approximate-web-audio"` | source-local Flanger/Tremolo static and qualified dynamic forms | source chain omitted, voice dry |
     * | `wwiseReverb` | `"approximate-web-audio"` | source-local Matrix Reverb default-delay subset | source chain omitted, voice dry |
     * | `wwiseRoomVerb` | `"approximate-web-audio"` | source-local static v150 RoomVerb | source chain omitted, voice dry |
     * | `wwiseDistortion` | `"approximate-web-audio"` | fully-wet v150 Guitar Distortion and its qualified Drive RTPC form | source chain omitted, voice dry |
     * | `wwiseObstructionOcclusion` | `"approximate-web-audio"` | fixed blockage filter/attenuation on emitter routes | backend accepts updates without DSP; `AudManager` state still runs |
     * | `wwiseMeterFeedback` | `"omit-telemetry"` | static target-bearing Meter; no Game Parameter feedback produced | shared route blocked or source chain dry |
     * | `wwiseVoiceLimits` | `"ignore"` | routes whose only barrier is a dynamic Audio Bus `MaxNumInstances` RTPC; count is not enforced | route stays outside shared routing |
     *
     * @param {object|null} [library=null] A complete audio-library document to install now.
     * @param {object} [options={}] Host runtime options.
     * @param {object|null} [options.mediaProvider=null] Forwarded to `SetMediaProvider()`.
     * @param {Function|null} [options.resourceLoader=null] Forwarded to `SetResourceLoader()`.
     * @param {Function} [options.createContext=CreateBrowserAudioContext] Makes the AudioContext at enable time.
     * @param {string} [options.delivery="auto"] The delivery constraint; see `SetDelivery()`.
     * @param {string[]|null} [options.languages=null] Ordered language preferences; null takes the library's
     *   event-media language.
     * @param {string[]} [options.defaultSoundBanks=[]] Protected banks requested on every `Enable()`.
     * @param {boolean} [options.cacheDecoded=true] Whether decoded media is retained after its last lease.
     * @param {boolean} [options.cacheWholeBanks=true] Whether whole-bank bytes are retained after their last lease.
     * @param {Function|null} [options.selectEventMedia=null] Called with `{ eventID, eventName, mediaIDs }` to choose
     *   an event's media ID.
     * @param {Function} [options.random=carbonRandom.host] Returns a random number for SFX container selection.
     * @param {number} [options.distanceScale=1] Scales emitter distances for attenuation.
     * @param {object|null} [options.musicEngine=null] A host music engine used in place of the built-in one.
     * @param {Function|null} [options.createMusicEngine=null] Makes the music engine at enable time.
     * @param {Function|null} [options.applyRTPC=null] Called when an RTPC is applied.
     * @param {object|null} [options.musicLibrary=null] The jukebox's music-library catalog.
     * @param {Function|null} [options.loadMusicTrack=null] The jukebox's track loader.
     * @param {Function|null} [options.isMusicTrackAvailable=null] The jukebox's track-availability probe.
     * @param {string} [options.wwiseDynamics="strict"] Dynamics effect policy.
     * @param {string} [options.wwiseDistortion="strict"] Distortion effect policy.
     * @param {string} [options.wwiseModulation="strict"] Modulation effect policy.
     * @param {string} [options.wwiseReverb="strict"] Matrix Reverb effect policy.
     * @param {string} [options.wwiseRoomVerb="strict"] RoomVerb effect policy.
     * @param {string} [options.wwiseMeterFeedback="strict"] Meter feedback policy.
     * @param {string} [options.wwiseObstructionOcclusion="strict"] Obstruction and occlusion policy.
     * @param {string} [options.wwiseVoiceLimits="strict"] Voice-limit policy.
     * @throws {TypeError} When a policy is neither `"strict"` nor its opt-in value.
     */
    constructor(library = null, {
        mediaProvider = null,
        resourceLoader = null,
        createContext = CreateBrowserAudioContext,
        delivery = "auto",
        languages = null,
        defaultSoundBanks = [],
        cacheDecoded = true,
        cacheWholeBanks = true,
        selectEventMedia = null,
        random = carbonRandom.host,
        distanceScale = 1,
        musicEngine = null,
        createMusicEngine = null,
        applyRTPC = null,
        musicLibrary = null,
        loadMusicTrack = null,
        isMusicTrackAvailable = null,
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
        this._createContext = createContext;
        this._delivery = NormalizeDelivery(delivery);
        this._languagesExplicit = languages !== null;
        this._languages = NormalizeLanguages(languages ?? []);
        this._defaultSoundBanks = new Set(
            NormalizeBankNames(defaultSoundBanks),
        );
        this._cacheDecoded = Boolean(cacheDecoded);
        this._cacheWholeBanks = Boolean(cacheWholeBanks);
        this._selectEventMedia = selectEventMedia;
        this._random = random;
        this._systemOptions = {
            distanceScale,
            musicEngine,
            createMusicEngine,
            applyRTPC,
            wwiseDynamics: normalizeWwiseDynamicsMode(wwiseDynamics),
            wwiseDistortion: normalizeWwiseDistortionMode(
                wwiseDistortion,
            ),
            wwiseModulation: normalizeWwiseModulationMode(
                wwiseModulation,
            ),
            wwiseReverb: normalizeWwiseReverbMode(wwiseReverb),
            wwiseRoomVerb: normalizeWwiseRoomVerbMode(wwiseRoomVerb),
            wwiseMeterFeedback: normalizeWwiseMeterFeedbackMode(
                wwiseMeterFeedback,
            ),
            wwiseObstructionOcclusion:
                normalizeWwiseObstructionOcclusionMode(
                    wwiseObstructionOcclusion,
                ),
            wwiseVoiceLimits: normalizeWwiseVoiceLimitMode(
                wwiseVoiceLimits,
            ),
        };

        if (musicLibrary !== null
            || loadMusicTrack !== null
            || isMusicTrackAvailable !== null)
        {
            this._jukebox = new CjsJukebox({
                library: musicLibrary,
                loadTrack: loadMusicTrack,
                isTrackAvailable: isMusicTrackAvailable,
            });
        }

        if (mediaProvider !== null)
        {
            this.SetMediaProvider(mediaProvider);
        }
        if (resourceLoader !== null)
        {
            this.SetResourceLoader(resourceLoader);
        }
        if (library !== null)
        {
            this.InstallLibrary(library);
        }
    }

    /**
     * Whether the application wants audio: the library's `audioEnabled` setting, for the manager it holds. Ours, with
     * no Carbon counterpart. Available in a browser with Web Audio. While it is on, this manager is enabled once it
     * has a library installed and the page has had a user gesture (an AudioContext needs one); turning it off disables
     * it. Each of the three is followed when it happens: a change here, the gesture, and `InstallLibrary`.
     *
     * @type {boolean}
     * @returns {boolean} Whether the application wants audio.
     */
    get audioEnabled()
    {
        return this._audioEnabled;
    }

    /**
     * Stores the value and starts or stops audio to follow it.
     *
     * @param {boolean} value Whether the application wants audio.
     */
    set audioEnabled(value)
    {
        this._audioEnabled = value;
        this.ApplyAudioEnabled(false);
    }

    /**
     * Returns the installed immutable audio-library document.
     *
     * @returns {object|null} The document, or null when none is installed.
     */
    get library()
    {
        return this._library;
    }

    /**
     * Returns the active low-level audio system, when a library is installed.
     *
     * @returns {CjsAudioSystem|null} The system, or null.
     */
    get system()
    {
        return this._system;
    }

    /**
     * Returns the Carbon audio manager, when a library is installed.
     *
     * @returns {AudManager|null} The manager, or null.
     */
    get manager()
    {
        return this._system === null ? null : this._system.manager;
    }

    /**
     * Returns the installed static-data repository.
     *
     * @returns {AudStaticDataRepository|null} The repository, or null.
     */
    get repository()
    {
        return this._system === null ? null : this._system.repository;
    }

    /**
     * Returns the manager-owned fixed Carbon listener.
     *
     * @returns {AudListener|null} The listener, or null when no library is installed.
     */
    get listener()
    {
        return this._listener;
    }

    /**
     * Returns Carbon's manager-owned, lazily created fixed music emitter.
     *
     * @returns {AudMusicPlayer} The music emitter.
     */
    get musicPlayer()
    {
        return this.GetMusicPlayer();
    }

    /**
     * Returns the realized Web Audio backend after successful enablement.
     *
     * @returns {CjsWebAudioSoundEngine|null} The backend, or null.
     */
    get backend()
    {
        return this._system === null ? null : this._system.backend;
    }

    /**
     * Returns the active built-in or injected music engine.
     *
     * @returns {object|null} The music engine, or null.
     */
    get musicEngine()
    {
        return this._system === null ? null : this._system.musicEngine;
    }

    /**
     * Returns the optional neutral playlist player.
     *
     * @returns {CjsJukebox|null} The jukebox, or null when none was configured.
     */
    get jukebox()
    {
        return this._jukebox;
    }

    /**
     * Returns the active authored SFX interpreter, when installed.
     *
     * @returns {CjsSfxEngine|null} The SFX engine, or null.
     */
    get sfxEngine()
    {
        return this._sfxEngine;
    }

    /**
     * Returns the browser audio context after successful enablement.
     *
     * @returns {AudioContext|null} The context, or null.
     */
    get context()
    {
        return this._context;
    }


    /**
     * Returns the protected default bank names in deterministic order.
     *
     * @returns {string[]} The bank names, sorted.
     */
    get defaultSoundBanks()
    {
        return [ ...this._defaultSoundBanks ].sort();
    }

    /**
     * Returns bank intents retained for the next successful enable.
     *
     * @returns {string[]} The bank names, sorted.
     */
    get banksWaitingToLoad()
    {
        return [ ...this._banksWaitingToLoad ].sort();
    }

    /**
     * Validates, detaches, and freezes one complete audio-library document.
     *
     * Replacing an installed library is allowed only while audio is disabled;
     * the old system and its adopted emitters are disposed.
     *
     * @param {object} library The complete audio-library document.
     * @throws {Error} When audio is enabled.
     * @returns {object} The installed, frozen document.
     */
    InstallLibrary(library)
    {
        if (this._system !== null && this._system.manager.enabled)
        {
            throw new Error(
                "CjsAudMan cannot replace its library while enabled",
            );
        }

        this._installGeneration += 1;
        const installed = installAudioLibraryDocument(library);
        const stateTransitions = MergeStateTransitions(
            installed.sfx ? installed.sfx.stateTransitions : null,
            installed.busStates ? installed.busStates.stateTransitions : null,
        );

        if (this._jukebox !== null) this._jukebox.Detach();
        if (this._system !== null) this._system.Dispose();
        this._listener = null;
        this._musicPlayer = null;
        if (this._sfxEngine !== null) this._sfxEngine.Reset();
        this._InvalidateAcquisitions(
            "Audio library replaced during media acquisition",
        );
        this._library = installed;
        this._sfxEngine = installed.sfx
            ? new CjsSfxEngine({
                graph: installed.sfx,
                random: this._random,
            })
            : null;
        this._system = new CjsAudioSystem({
            ...this._systemOptions,
            createContext: () =>
            {
                const context = this._context ?? this._createContext();

                this._context = context ?? null;
                return this._context;
            },
            audioMetadata: installed.metadata,
            musicGraph: installed.music ?? null,
            busRtpcs: installed.busRtpcs ?? null,
            busStates: installed.busStates ?? null,
            busDucking: installed.busDucking ?? null,
            busEffects: installed.busEffects ?? null,
            busGraph: installed.busGraph ?? null,
            loadBuffer: (
                eventID,
                eventName,
                controls,
                resolvedProgram,
            ) =>
                this._LoadEventBuffer(
                    eventID,
                    eventName,
                    controls,
                    resolvedProgram,
                ),
            resolveSfxProgram: (_eventID, eventName, controls) =>
                this._HandlesSfxEvent(eventName)
                    ? this._sfxEngine.ResolveProgram(
                        eventName,
                        controls,
                    ) ?? []
                    : null,
            continueSfxProgram: (token, controls) =>
                this._sfxEngine === null
                    ? []
                    : this._sfxEngine.ContinueProgram(token, controls),
            prepareSfxProgram: (token, controls) =>
                this._sfxEngine === null
                    ? { program: [], commit() {}, rollback() {} }
                    : this._sfxEngine.PrepareProgram(token, controls),
            stateTransitions,
            hasEventStops: eventName =>
                this._sfxEngine !== null
                && this._sfxEngine.HasStopAction(eventName),
            hasSfxEvent: eventName =>
                this._HandlesSfxEvent(eventName)
                || (installed.eventMedia !== undefined
                    && Array.isArray(installed.eventMedia[eventName])),
            loadMedia: sourceID => this.LoadMedia(sourceID),
            releaseGameObj: gameObjID =>
            {
                if (this._sfxEngine !== null) this._sfxEngine.ReleaseGameObj(gameObjID);
            },
        });
        this._listener = new AudListener();
        this._listener.SetPosition(
            [ 0, 0, 1 ],
            [ 0, 1, 0 ],
            [ 0, 0, 0 ],
        );
        // Our composition adopts the listener into culling, so it must count as placed
        // for Wake (Carbon sets the flag only in AudEmitter::SetPosition).
        this._listener._hasReceivedPosition = true;
        this._system.AdoptEmitter(this._listener);

        if (!this._languagesExplicit)
        {
            this._languages = installed.eventMediaLanguage
                ? NormalizeLanguages([ installed.eventMediaLanguage ])
                : [];
        }

        // Audio asked for before its library was here starts now.
        this.ApplyAudioEnabled(false);
        return installed;
    }

    /**
     * Supplies the object loader used to obtain a complete library document.
     *
     * @param {Function|null} loader Called with the normalized library path; returns the document, a promise of it for
     *   `LoadLibraryAsync()`, or a falsy value when there is none.
     * @returns {CjsAudMan} This manager.
     */
    SetResourceLoader(loader)
    {
        this._resourceLoader = loader;
        return this;
    }

    /**
     * Loads and installs a complete library through the configured synchronous loader.
     *
     * @param {string} filePath Library path.
     * @throws {TypeError} When the loader returns a promise.
     * @returns {boolean} Whether a library was installed.
     */
    LoadLibrary(filePath)
    {
        if (!this._resourceLoader)
        {
            return false;
        }

        const path = NormalizeLibraryPath(filePath);
        const value = this._resourceLoader(path);

        if (value && value.then)
        {
            throw new TypeError(
                "CjsAudMan.LoadLibrary requires a synchronous loader",
            );
        }

        if (!value)
        {
            return false;
        }

        this.InstallLibrary(value);
        return true;
    }

    /**
     * Loads and installs one complete library while deduplicating equivalent in-flight paths.
     *
     * @param {string} filePath Library path.
     * @returns {Promise<boolean>} Whether a library was installed; false when there is no loader, no document, or a
     *   newer install superseded this one.
     */
    async LoadLibraryAsync(filePath)
    {
        const loader = this._resourceLoader;

        if (!loader)
        {
            return false;
        }

        const path = NormalizeLibraryPath(filePath);
        const existing = this._loadOperations.get(path);

        if (existing)
        {
            return existing;
        }

        const generation = ++this._installGeneration;
        const operation = Promise.resolve()
            .then(() => loader(path))
            .then(value =>
            {
                if (!value)
                {
                    return false;
                }
                if (this._installGeneration !== generation)
                {
                    return false;
                }

                this.InstallLibrary(value);
                return true;
            });
        this._loadOperations.set(path, operation);

        const clear = () =>
        {
            if (this._loadOperations.get(path) === operation)
            {
                this._loadOperations.delete(path);
            }
        };

        operation.then(clear, clear);
        return operation;
    }

    /**
     * Builds and installs a library from raw resources through the domain
     * builder, defaulting its byte source to the installed media provider.
     *
     * Raw builds open every selected bank on the client and decode the FSD
     * metadata only when `options.audioMetadataReader` supplies a reader; a
     * prepared document through LoadLibraryAsync stays the fast path for
     * applications.
     *
     * @param {object} [options={}] Options for `CjsAudioLibraryBuilder.buildFromResources()`; without `source` or
     *   `read`, the media provider's `Read` is the byte source.
     * @returns {Promise<boolean>} Whether the library was installed; false when a newer install superseded this build.
     */
    async BuildLibraryFromResources(options = {})
    {
        const { CjsAudioLibraryBuilder } = await import(
            "#audio/library-builder"
        );
        const provider = this._mediaProvider;
        const hasSource = options.source !== undefined
            || options.read !== undefined;
        const generation = ++this._installGeneration;
        const library = await CjsAudioLibraryBuilder.buildFromResources(
            !hasSource && provider !== null && provider.Read
                ? {
                    ...options,
                    source: (path, context = {}) =>
                        provider.Read(path, context),
                }
                : options,
        );

        if (this._installGeneration !== generation)
        {
            return false;
        }

        this.InstallLibrary(library.GetData());
        return true;
    }

    /**
     * Installs or replaces the optional neutral music-library catalog.
     *
     * @param {object} library The music-library catalog.
     * @returns {object} The installed catalog.
     */
    InstallMusicLibrary(library)
    {
        this._jukebox ??= new CjsJukebox();
        const installed = this._jukebox.InstallLibrary(library);

        if (this._context !== null && this._system.backend !== null)
        {
            this._jukebox.Attach(
                this._context,
                this._system.backend.masterGain,
            );
        }
        return installed;
    }

    /**
     * Installs the caller-owned music-track acquisition function.
     *
     * @param {Function|null} loadTrack The jukebox's track loader.
     * @returns {CjsJukebox} The jukebox.
     */
    SetMusicTrackLoader(loadTrack)
    {
        this._jukebox ??= new CjsJukebox();
        this._jukebox.SetTrackLoader(loadTrack);
        return this._jukebox;
    }

    /**
     * Installs the caller-owned music-track availability probe.
     *
     * @param {Function|null} isTrackAvailable The jukebox's track-availability probe.
     * @returns {CjsJukebox} The jukebox.
     */
    SetMusicTrackAvailabilityChecker(isTrackAvailable)
    {
        this._jukebox ??= new CjsJukebox();
        this._jukebox.SetTrackAvailabilityChecker(isTrackAvailable);
        return this._jukebox;
    }

    /**
     * Returns Carbon's fixed-id music emitter, creating and adopting it once.
     *
     * This emitter remains the authored Wwise event/switch/RTPC facade. The
     * neutral `jukebox` property is a separate direct-track player.
     *
     * @returns {AudMusicPlayer} The music emitter.
     */
    GetMusicPlayer()
    {
        const system = this._RequireSystem();
        const existing = system.manager.GetAudioEmitter(3);

        if (existing)
        {
            this._musicPlayer = existing;
            return existing;
        }

        this._musicPlayer = system.AdoptEmitter(new AudMusicPlayer());
        return this._musicPlayer;
    }

    /**
     * Installs the structural provider used for future individual, whole-file,
     * and ranged reads. Providers perform acquisition only; they do not select
     * audio-library records.
     *
     * The provider receives exact document records, never filenames:
     * - `Read(record, { signal, kind, mediaID, ... })` reads an individual
     *   `media` record (`kind: "media"`) or a whole original bank
     *   (`kind: "bank"`) that the manager slices locally;
     * - `ReadRange?(bankRecord, { signal, kind, mediaID, offset, byteLength })`
     *   returns exactly `byteLength` bytes, or a complete original file
     *   (`complete: true`, or long enough) that is sliced locally;
     * - `CanRead?(record, context)` and `CanReadRange?(bankRecord, context)`
     *   exclude a candidate route when they return `false`.
     *
     * A read may return bytes, `{ bytes, mediaType }`, `{ audioBuffer }`, an
     * AudioBuffer-like value, or `{ channelData, sampleRate }` PCM. The
     * provider cannot change while audio is enabled; replacing it aborts every
     * pending acquisition and clears retained music media.
     *
     * @param {object} provider An object with `Read`, `ReadRange` or both.
     * @returns {CjsAudMan} This manager.
     */
    SetMediaProvider(provider)
    {
        // The provider is the host's, and may leave out either method.
        if (!provider || (!provider.Read && !provider.ReadRange))
        {
            throw new TypeError(
                "CjsAudMan mediaProvider must provide Read or ReadRange",
            );
        }
        if (this._system !== null && this._system.manager.enabled)
        {
            throw new Error(
                "CjsAudMan cannot replace its media provider while enabled",
            );
        }

        this._InvalidateAcquisitions(
            "Audio media provider replaced during acquisition",
        );
        if (this._system !== null) this._system.ClearMusicMedia();
        this._mediaProvider = provider;
        return this;
    }

    /**
     * Sets the delivery constraint used for future selections.
     *
     * `auto` prefers individual prepared/original media, then embedded range
     * reads, then whole-bank reads. `individual` excludes embedded media,
     * `whole` disables ranges, and `range` requires ranges for embedded media.
     * A change clears the decoded-media cache and retained music media.
     *
     * @param {string} delivery `"auto"`, `"individual"`, `"whole"` or `"range"`.
     * @returns {CjsAudMan} This manager.
     */
    SetDelivery(delivery)
    {
        const value = NormalizeDelivery(delivery);

        if (value !== this._delivery)
        {
            this._delivery = value;
            this._decodedMedia.clear();
            if (this._system !== null) this._system.ClearMusicMedia();
        }
        return this;
    }

    /**
     * Sets the ordered language preferences used for future selections. A
     * change clears the decoded-media cache and retained music media.
     *
     * @param {string|string[]|null} languages Language tags in preference order.
     * @returns {CjsAudMan} This manager.
     */
    SetLanguages(languages)
    {
        const values = NormalizeLanguages(languages);

        this._languagesExplicit = true;
        if (values.join("\0") !== this._languages.join("\0"))
        {
            this._languages = values;
            this._decodedMedia.clear();
            if (this._system !== null) this._system.ClearMusicMedia();
        }
        return this;
    }

    /**
     * Resolves one playable representation without reading or decoding it.
     *
     * The returned descriptor identifies the exact provider operation:
     * individual file, whole bank plus a local slice, or bank range.
     *
     * @param {number|string} mediaID Positive unsigned 32-bit media ID.
     * @param {object} [options={}] Selection options.
     * @param {string|string[]} [options.mediaTypes=[]] Accepted media types in preference order.
     * @param {string|string[]|null} [options.languages] Language preferences; defaults to the manager's.
     * @param {string} [options.delivery] Delivery constraint; defaults to the manager's.
     * @throws {Error} When no library or provider is installed, or no representation matches.
     * @returns {object} The best-ranked candidate, naming its `route` and the records to read.
     */
    ResolveMedia(mediaID, {
        mediaTypes = [],
        languages = this._languages,
        delivery = this._delivery,
    } = {})
    {
        if (!this._library)
        {
            throw new Error("CjsAudMan has no installed audio library");
        }
        if (!this._mediaProvider)
        {
            throw new Error("CjsAudMan has no media provider");
        }

        const id = NormalizeMediaID(mediaID);
        const acceptedTypes = NormalizeMediaTypes(mediaTypes);
        const acceptedLanguages = NormalizeLanguages(languages);
        const mode = NormalizeDelivery(delivery);
        const candidates = this._CreateCandidates(id, mode)
            .map(candidate => ({
                candidate,
                mediaTypeRank: MediaTypeRank(
                    candidate.mediaType,
                    acceptedTypes,
                ),
                languageRank: LanguageRank(
                    candidate.language,
                    acceptedLanguages,
                ),
            }))
            .filter(item =>
                Number.isFinite(item.mediaTypeRank)
                && Number.isFinite(item.languageRank))
            .sort((left, right) =>
                left.mediaTypeRank - right.mediaTypeRank
                || left.languageRank - right.languageRank
                || left.candidate.sourceRank - right.candidate.sourceRank
                || left.candidate.sourceID.localeCompare(
                    right.candidate.sourceID,
                    "en",
                ));

        if (!candidates.length)
        {
            throw new Error(
                `No ${mode} representation is available for audio media ${id}`,
            );
        }

        return candidates[0].candidate;
    }

    /**
     * Reads, prepares, decodes, and optionally retains one audio media ID.
     *
     * Concurrent requests for the same selected representation share one
     * pending operation. `options.signal` cancels only the caller's lease;
     * the provider is aborted after its final pending lease ends. Failed and
     * orphaned operations are always evicted for retry.
     *
     * @param {number|string} mediaID Positive unsigned 32-bit media ID.
     * @param {object} [options={}] `ResolveMedia()` options plus `signal`, an AbortSignal for this caller's lease.
     * @returns {Promise<AudioBuffer|object>} The decoded media, or the AudioBuffer-like value the provider returned;
     *   rejects when the manager is not enabled or selection fails.
     */
    LoadMedia(mediaID, options = {})
    {
        if (!this._context)
        {
            return Promise.reject(new Error(
                "CjsAudMan must be enabled before media can be decoded",
            ));
        }

        let selection;

        try
        {
            selection = this.ResolveMedia(mediaID, options);
            throwIfAborted(options.signal, "Aborted");
        }
        catch (error)
        {
            return Promise.reject(error);
        }

        let entry = this._decodedMedia.get(selection.selectionKey);

        if (!entry)
        {
            entry = new CjsAudManSharedAcquisition({
                start: signal => this._ReadAndDecode(selection, signal),
                evict: () =>
                {
                    if (this._decodedMedia.get(selection.selectionKey)
                        === entry)
                    {
                        this._decodedMedia.delete(selection.selectionKey);
                    }
                },
                retain: () => this._cacheDecoded,
            });

            this._decodedMedia.set(selection.selectionKey, entry);
        }
        return entry.Subscribe(options.signal);
    }

    /**
     * Releases every retained decode variant for one media ID.
     *
     * @param {number|string} mediaID Positive unsigned 32-bit media ID.
     * @returns {number} How many retained variants were released.
     */
    ReleaseMedia(mediaID)
    {
        const id = NormalizeMediaID(mediaID);
        let count = 0;

        for (const key of [ ...this._decodedMedia.keys() ])
        {
            if (key.startsWith(`${id}\0`))
            {
                this._decodedMedia.delete(key);
                count++;
            }
        }

        if (this._system !== null) this._system.ReleaseMusicMedia(id);
        return count;
    }

    /**
     * Releases all decoded media retained by the manager and music engine.
     *
     * @returns {number} How many manager-retained entries were released.
     */
    ClearMedia()
    {
        const count = this._decodedMedia.size;

        this._decodedMedia.clear();
        if (this._system !== null) this._system.ClearMusicMedia();
        return count;
    }

    /**
     * Releases whole-bank byte buffers retained for local embedded slicing.
     *
     * @returns {number} How many bank buffers were released.
     */
    ClearSourceData()
    {
        const count = this._wholeBanks.size;

        this._wholeBanks.clear();
        return count;
    }

    /**
     * Aborts every pending acquisition owned by an invalidated manager setup.
     *
     * @param {string} message The abort reason's message.
     */
    _InvalidateAcquisitions(message)
    {
        const entries = new Set([
            ...this._decodedMedia.values(),
            ...this._wholeBanks.values(),
        ]);
        const reason = new DOMException(message, "AbortError");

        this._decodedMedia.clear();
        this._wholeBanks.clear();

        for (const entry of entries)
        {
            entry.Abort(reason);
        }
    }

    /**
     * Acquires shared complete-bank bytes under the caller's own lease.
     *
     * @param {object} selection The selected media representation.
     * @param {AbortSignal} [signal] Aborts this caller's lease.
     * @returns {Promise<Uint8Array>} The complete bank bytes.
     */
    _LoadWholeBank(selection, signal)
    {
        const bankKey = String(
            selection.bank.sourceID
            ?? selection.source.bank
            ?? selection.bank.resPath
            ?? selection.bank.storagePath,
        );
        let entry = this._wholeBanks.get(bankKey);

        if (!entry)
        {
            entry = new CjsAudManSharedAcquisition({
                start: operationSignal => Promise.resolve()
                    .then(() => this._mediaProvider.Read(
                        selection.bank,
                        {
                            signal: operationSignal,
                            kind: "bank",
                            mediaID: selection.mediaID,
                        },
                    ))
                    .then(ToDetachedBytes),
                evict: () =>
                {
                    if (this._wholeBanks.get(bankKey) === entry)
                    {
                        this._wholeBanks.delete(bankKey);
                    }
                },
                retain: () => this._cacheWholeBanks,
            });
            this._wholeBanks.set(bankKey, entry);
        }

        return entry.Subscribe(signal);
    }

    /**
     * Attaches this manager to the static Carbon audio graph seams.
     *
     * @returns {CjsAudioSystem} The system.
     */
    Attach()
    {
        return this._RequireSystem().Attach();
    }

    /**
     * Attaches, realizes Web Audio, and enables Carbon audio.
     *
     * Call this from a browser user gesture. The default context factory uses
     * global AudioContext only at this point.
     *
     * @param {string[]} [soundBanksToLoad=[]] Bank names to load with the defaults and pending intents.
     * @returns {boolean} Whether audio enabled.
     */
    Enable(soundBanksToLoad = [])
    {
        const system = this._RequireSystem();
        const requested = new Set([
            ...this._defaultSoundBanks,
            ...this._banksWaitingToLoad,
            ...NormalizeBankNames(soundBanksToLoad),
        ]);

        system.Attach();
        const enabled = system.Enable([ ...requested ]);

        if (enabled)
        {
            if (this._jukebox !== null)
            {
                this._jukebox.Attach(this._context, system.backend.masterGain);
            }
            this._banksWaitingToLoad.clear();
        }
        else if (!enabled)
        {
            for (const bank of requested)
            {
                this._banksWaitingToLoad.add(bank);
            }
        }
        return enabled;
    }

    /**
     * Disables Carbon audio without destroying the reusable AudioContext.
     *
     * The loaded and in-flight bank set is kept as pending intent for the
     * next `Enable()`, and the jukebox stops.
     */
    Disable()
    {
        if (this.GetState() === 2)
        {
            this._banksWaitingToLoad = new Set(
                this._system.manager.GetLoadedSoundBanks(),
            );
        }
        if (this._jukebox !== null) this._jukebox.Stop();
        if (this._system !== null) this._system.Disable();
    }

    /**
     * Starts the library's audio: listens for the user gesture `audioEnabled` waits for (an AudioContext may start
     * inside a gesture handler on every browser) and applies the setting once. Native AudManager owns sound-engine
     * Init when enabled. Ours, as the library's audio root.
     * @param {Window|typeof globalThis} [view=globalThis] The top-level window. A host that runs the library in a frame
     *   passes its own: the page's gestures land there, and the frame's window does not hear them.
     * @returns {Promise<CjsAudMan>} This manager.
     */
    async Initialize(view = globalThis)
    {
        if (globalThis.addEventListener)
        {
            const listener = () => this.ApplyAudioEnabled(true);
            const windows = new Set([ globalThis, view ]);
            for (const target of windows)
            {
                for (const type of GESTURES) target.addEventListener(type, listener, true);
            }
            this._gesture = { listener, windows };
        }
        this.ApplyAudioEnabled(false);
        return this;
    }

    /**
     * Ends the library's audio: removes the gesture listeners, disables audio and disposes of this
     * manager. A host's own AudioContext stays the host's. Ours, as the library's audio root.
     * @returns {void}
     */
    Shutdown()
    {
        if (this._gesture !== null)
        {
            for (const target of this._gesture.windows)
            {
                for (const type of GESTURES) target.removeEventListener(type, this._gesture.listener, true);
            }
            this._gesture = null;
        }
        if (this.GetState() === 2) this.Disable();
        this._enableFailure = null;
        this.Dispose();
    }

    /**
     * Whether `audioEnabled` can take effect, and why not: it needs a browser with Web Audio.
     * The UI asks this through the library's `GetSettingAvailability`. Ours.
     * @returns {{available: boolean, reason: string|null}} The availability.
     */
    GetEnableAvailability()
    {
        if (!globalThis.AudioContext && !globalThis.webkitAudioContext)
            return { available: false, reason: "Web Audio is not supported in this browser" };
        return { available: true, reason: null };
    }

    /**
     * The last failure enabling audio, for display, until `audioEnabled` goes off. Ours.
     * @returns {string|null} Its message, or null when none.
     */
    GetEnableFailure()
    {
        return this._enableFailure === null ? null : String(this._enableFailure.message ?? this._enableFailure);
    }

    /**
     * Starts or stops audio to follow `audioEnabled`. Runs when the setting changes, when a library is installed, at
     * `Initialize`, and inside a user gesture; `gesture` says whether it is the last. Outside a gesture, audio starts
     * only once the page has had one (`navigator.userActivation.hasBeenActive`). A failed start is kept, and not
     * retried, until the setting goes off. Ours.
     * @param {boolean} gesture Whether this runs inside a user gesture handler.
     * @returns {void}
     */
    ApplyAudioEnabled(gesture)
    {
        const wanted = this._audioEnabled && this.GetEnableAvailability().available;
        const enabled = this.GetState() === 2;
        if (!wanted)
        {
            this._enableFailure = null;
            if (enabled) this.Disable();
            return;
        }
        if (enabled || this._enableFailure !== null || this._library === null) return;
        // A browser without userActivation cannot say, so audio waits for the gesture itself.
        const { userActivation } = globalThis.navigator;
        if (!gesture && (!userActivation || !userActivation.hasBeenActive)) return;
        try
        {
            if (!this.Enable()) this._enableFailure = new Error("Audio could not start (no audio device)");
        }
        catch (error)
        {
            this._enableFailure = error;
        }
    }

    /**
     * Adds and loads one protected default soundbank.
     *
     * @param {string} soundBankName Bank name.
     * @returns {string} The normalized bank name.
     */
    AddAndLoadDefaultSoundBank(soundBankName)
    {
        const bank = NormalizeBankName(soundBankName);

        this._defaultSoundBanks.add(bank);
        this.LoadSoundBank(bank);
        return bank;
    }

    /**
     * Removes and unloads one protected default soundbank.
     *
     * @param {string} soundBankName Bank name.
     * @returns {boolean} Whether the bank was a default and is now unloaded.
     */
    RemoveAndUnloadDefaultSoundBank(soundBankName)
    {
        const bank = NormalizeBankName(soundBankName);

        if (!this._defaultSoundBanks.delete(bank))
        {
            return false;
        }
        return this.UnloadSoundBank(bank);
    }

    /**
     * Loads now when enabled, otherwise retains one bank intent for the next
     * successful `Enable()`.
     *
     * The bank-intent methods (`LoadSoundBank(s)`, `UnloadSoundBank(s)`,
     * `SwapSoundBanks()`, `ReloadSoundBanks()` and the default-bank helpers)
     * change desired state only. Backend banks are virtual, so none of them
     * reads library or media bytes; media is acquired per event.
     *
     * @param {string} soundBankName Bank name.
     * @returns {string} The normalized bank name.
     */
    LoadSoundBank(soundBankName)
    {
        const bank = NormalizeBankName(soundBankName);

        if (this.GetState() === 2)
        {
            this._system.manager.LoadBank(bank);
        }
        else
        {
            this._banksWaitingToLoad.add(bank);
        }
        return bank;
    }

    /**
     * Loads several banks through the same desired-state facade.
     *
     * @param {Iterable<string>} soundBanks Bank names.
     * @returns {string[]} The normalized bank names.
     */
    LoadSoundBanks(soundBanks)
    {
        return NormalizeBankNames(soundBanks).map(bank =>
            this.LoadSoundBank(bank));
    }

    /**
     * Unloads one non-default bank or removes its pending load intent.
     *
     * @param {string} soundBankName Bank name.
     * @returns {boolean} Whether the bank was unloaded; false for `Init.bnk` and defaults.
     */
    UnloadSoundBank(soundBankName)
    {
        const bank = NormalizeBankName(soundBankName);

        if (bank.toLowerCase() === "init.bnk"
            || this._defaultSoundBanks.has(bank))
        {
            return false;
        }

        this._banksWaitingToLoad.delete(bank);
        if (this._system !== null) this._system.manager.UnloadBank(bank);
        return true;
    }

    /**
     * Unloads several non-default banks.
     *
     * @param {Iterable<string>} soundBanks Bank names.
     * @returns {string[]} The names that were unloaded.
     */
    UnloadSoundBanks(soundBanks)
    {
        return NormalizeBankNames(soundBanks).filter(bank =>
            this.UnloadSoundBank(bank));
    }

    /**
     * Reconciles non-default banks with one caller-owned desired set.
     *
     * @param {Iterable<string>} soundBanks The desired non-default bank names.
     * @returns {{loaded: string[], unloaded: string[]}} The banks loaded and unloaded, sorted.
     */
    SwapSoundBanks(soundBanks)
    {
        const requested = new Set(NormalizeBankNames(soundBanks));
        const loaded = new Set(
            this.GetState() === 2
                ? this._system.manager.GetLoadedSoundBanks()
                : this._banksWaitingToLoad,
        );
        const keep = new Set([
            "Init.bnk",
            ...this._defaultSoundBanks,
            ...requested,
        ]);
        const toLoad = [ ...requested ].filter(bank => !loaded.has(bank));
        const toUnload = [ ...loaded ].filter(bank => !keep.has(bank));

        this.LoadSoundBanks(toLoad);
        this.UnloadSoundBanks(toUnload);
        return {
            loaded: toLoad.sort(),
            unloaded: toUnload.sort(),
        };
    }

    /**
     * Disables and re-enables while preserving the current desired banks.
     *
     * @returns {boolean} Whether audio enabled again.
     */
    ReloadSoundBanks()
    {
        const banks = this.GetLoadedSoundBanks();

        this.Disable();
        return this.Enable(banks);
    }

    /**
     * Returns loaded and in-flight bank names from the Carbon manager.
     *
     * @returns {string[]} The bank names.
     */
    GetLoadedSoundBanks()
    {
        return this._system === null ? [] : this._system.manager.GetLoadedSoundBanks();
    }

    /**
     * Returns Carbon's numeric uninitialized/disabled/enabled state.
     *
     * @returns {number} 0 uninitialized, 1 disabled or 2 enabled.
     */
    GetState()
    {
        return this._system === null ? 0 : this._system.manager.GetStateValue();
    }

    /**
     * Sets one global RTPC when the audio manager is enabled.
     *
     * @param {string} rtpcName RTPC name.
     * @param {number} value Value.
     * @returns {boolean} Whether the manager applied it.
     */
    SetGlobalRTPC(rtpcName, value)
    {
        if (rtpcName === "menu_main_music_level" && this._jukebox !== null)
        {
            this._jukebox.SetVolume(value);
        }
        return this._system === null ? false : this._system.manager.SetGlobalRTPC(rtpcName, value);
    }

    /**
     * Sets one global authored state when the audio manager is enabled.
     *
     * @param {string} stateGroup State group name.
     * @param {string} stateName State name.
     * @returns {boolean} Whether the manager applied it.
     */
    SetState(stateGroup, stateName)
    {
        return this._system === null ? false : this._system.manager.SetState(stateGroup, stateName);
    }

    /**
     * Stops emitter-routed and directly posted backend playback.
     */
    StopAllPlayingSounds()
    {
        if (this._system !== null)
        {
            this._system.manager.StopAll();
            if (this._system.backend !== null) this._system.backend.StopAll();
        }
        if (this._jukebox !== null) this._jukebox.Stop();
    }

    /**
     * Drives culling, backend rendering, music, and log flushing.
     * @returns {void}
     */
    Process()
    {
        if (this._system !== null) this._system.Process();
    }

    /**
     * Creates and adopts one Carbon audio emitter.
     *
     * @param {object} [descriptor={}] Emitter values; see `CjsAudioSystem.CreateEmitter()`.
     * @returns {AudEmitter} The adopted emitter.
     */
    CreateEmitter(descriptor = {})
    {
        return this._RequireSystem().CreateEmitter(descriptor);
    }

    /**
     * Adopts one existing Carbon audio game object.
     *
     * @param {AudGameObjResource} emitter The game object to adopt.
     * @returns {AudGameObjResource} The emitter.
     */
    AdoptEmitter(emitter)
    {
        return this._RequireSystem().AdoptEmitter(emitter);
    }

    /**
     * Adopts every audio game object reachable from a schema graph.
     *
     * @param {object|null} root The graph root.
     * @returns {object[]} The adopted objects, in visit order.
     */
    AdoptGraph(root)
    {
        return this._RequireSystem().AdoptGraph(root);
    }

    /**
     * Stops and unregisters one adopted Carbon audio game object.
     *
     * @param {AudGameObjResource} emitter The game object to release.
     * @returns {boolean} Whether it was adopted and is now released.
     */
    ReleaseEmitter(emitter)
    {
        const released = this._system !== null
            && this._system.ReleaseEmitter(emitter);

        if (released && emitter === this._musicPlayer)
        {
            this._musicPlayer = null;
        }
        return released;
    }

    /**
     * Releases every adopted audio game object reachable from a graph.
     *
     * @param {object|null} root The graph root.
     * @returns {object[]} The released objects, in visit order.
     */
    ReleaseGraph(root)
    {
        return this._system === null ? [] : this._system.ReleaseGraph(root);
    }

    /**
     * Replaces the optional host or built-in music engine.
     *
     * @param {object|null} engine The new music engine, or null for none.
     * @param {object} [options] `{ disposePrevious }`; see `CjsAudioSystem.SetMusicEngine()`.
     * @returns {object|null} The installed engine.
     */
    SetMusicEngine(engine, options)
    {
        return this._RequireSystem().SetMusicEngine(engine, options);
    }

    /**
     * Posts an event directly to the active music engine.
     *
     * @param {string} eventName Event name.
     * @param {Function} [onFinished] Called with the playing ID when the event ends.
     * @returns {number} The playing ID, or 0 when nothing was posted.
     */
    PostMusicEvent(eventName, onFinished)
    {
        return this._system === null ? 0 : this._system.PostMusicEvent(eventName, onFinished);
    }

    /**
     * Stops one directly posted or emitter-routed music event.
     *
     * @param {number} playingID Playing ID.
     * @param {number} [fadeOutDuration=1000] Fade in milliseconds.
     * @returns {boolean} Whether a music event was stopped.
     */
    StopMusicEvent(playingID, fadeOutDuration = 1000)
    {
        return this._system !== null
            && this._system.StopMusicEvent(playingID, fadeOutDuration);
    }

    /**
     * Stops playback and releases graph, decode, and source-byte state.
     */
    Dispose()
    {
        if (this._jukebox !== null) this._jukebox.Dispose();
        this._jukebox = null;
        if (this._system !== null) this._system.Dispose();
        this._system = null;
        this._library = null;
        this._listener = null;
        this._musicPlayer = null;
        if (this._sfxEngine !== null) this._sfxEngine.Reset();
        this._sfxEngine = null;
        this._context = null;
        this._timedSilenceBuffer = null;
        this._banksWaitingToLoad.clear();
        this._InvalidateAcquisitions(
            "Audio manager disposed during media acquisition",
        );
    }

    /**
     * Whether the installed library has an SFX graph that owns an event.
     *
     * @param {string} eventName Event name.
     * @returns {boolean} Whether the SFX engine owns the event.
     */
    _HandlesSfxEvent(eventName)
    {
        return this._sfxEngine !== null && this._sfxEngine.HandlesEvent(eventName);
    }

    /**
     * Returns the installed lower-level system or rejects an uninstalled use.
     *
     * @throws {Error} When no library is installed.
     * @returns {CjsAudioSystem} The system.
     */
    _RequireSystem()
    {
        if (!this._system)
        {
            throw new Error("CjsAudMan has no installed audio library");
        }
        return this._system;
    }

    /**
     * Creates deterministic delivery candidates for one media identity.
     *
     * @param {string} mediaID Normalized media ID.
     * @param {string} delivery Normalized delivery constraint.
     * @returns {object[]} The candidates.
     */
    _CreateCandidates(mediaID, delivery)
    {
        const candidates = [];
        const direct = NormalizeSourceRecords(this._library.media[mediaID]);
        const { embeddedMedia } = this._library;
        const embedded = embeddedMedia === undefined
            ? []
            : NormalizeSourceRecords(embeddedMedia[mediaID]);

        if (this._mediaProvider.Read)
        {
            for (let index = 0; index < direct.length; index++)
            {
                const source = direct[index];

                if (!ProviderAllows(
                    this._mediaProvider,
                    "CanRead",
                    source,
                    { kind: "media", mediaID },
                ))
                {
                    continue;
                }

                const mediaType = SourceMediaType(source);
                const sourceID = String(
                    source.sourceID ?? `media:${mediaID}:${index}`,
                );

                candidates.push({
                    mediaID,
                    sourceID,
                    selectionKey: SelectionKey(
                        mediaID,
                        sourceID,
                        "individual",
                    ),
                    sourceRank: IsPreparedMedia(source, mediaType) ? 0 : 1,
                    route: "individual",
                    mediaType,
                    language: NormalizeLanguage(source.language ?? ""),
                    offset: 0,
                    byteLength: NormalizeOptionalByteLength(
                        source.byteLength,
                    ),
                    source,
                    bank: null,
                });
            }
        }

        if (delivery === "individual")
        {
            return candidates;
        }

        for (let index = 0; index < embedded.length; index++)
        {
            const source = embedded[index];
            const bank = this._library.banks[String(source.bank ?? "")];

            if (!bank)
            {
                continue;
            }

            const offset = coerceNonNegativeInteger(
                source.offset,
                `Audio media ${mediaID} embedded offset`,
            );
            const byteLength = coercePositiveInteger(
                source.byteLength,
                `Audio media ${mediaID} embedded byteLength`,
            );
            const context = {
                kind: "bank-range",
                mediaID,
                offset,
                byteLength,
            };
            let route = null;

            if ((delivery === "auto" || delivery === "range")
                && this._mediaProvider.ReadRange
                && ProviderAllows(
                    this._mediaProvider,
                    "CanReadRange",
                    bank,
                    context,
                ))
            {
                route = "range";
            }
            else if (delivery !== "range"
                && this._mediaProvider.Read
                && ProviderAllows(
                    this._mediaProvider,
                    "CanRead",
                    bank,
                    { ...context, kind: "bank" },
                ))
            {
                route = "whole";
            }

            if (!route)
            {
                continue;
            }

            const sourceID = String(
                source.sourceID
                ?? `embedded:${mediaID}:${String(source.bank)}:${index}`,
            );

            candidates.push({
                mediaID,
                sourceID,
                selectionKey: SelectionKey(mediaID, sourceID, route),
                sourceRank: 2,
                route,
                mediaType: SourceMediaType(source, "wem"),
                language: NormalizeLanguage(
                    source.language ?? bank.language ?? "",
                ),
                offset,
                byteLength,
                source,
                bank,
            });
        }

        return candidates;
    }

    /**
     * Returns one constant-memory silent carrier for this audio context.
     *
     * @returns {AudioBuffer} The silent buffer.
     */
    _GetTimedSilenceAudioBuffer()
    {
        this._timedSilenceBuffer ??=
            CreateTimedSilenceAudioBuffer(this._context);
        return this._timedSilenceBuffer;
    }

    /**
     * Selects and loads one media buffer for an event.
     *
     * @param {number} eventID Event ID.
     * @param {string} eventName Event name.
     * @param {object} controls The backend's per-post controls, including `signal`.
     * @param {Array<object>|null} [resolvedProgram=null] An SFX program already resolved and installed for this post.
     * @returns {Promise<{voices: object[]}>} The voice descriptors to play.
     */
    async _LoadEventBuffer(
        eventID,
        eventName,
        controls,
        resolvedProgram = null,
    )
    {
        const event = this._library.metadata.Events[eventName];
        const eventSpatial = event === undefined || !event.is2D;

        if (this._HandlesSfxEvent(eventName))
        {
            const engine = this._sfxEngine;
            let program = Array.isArray(resolvedProgram)
                ? resolvedProgram
                : engine.ResolveProgram(eventName, controls) ?? [];

            if (!Array.isArray(resolvedProgram))
            {
                program = controls.installSfxProgram(program) ?? program;
            }

            const selections = program.flatMap(operation =>
                operation.kind === "play"
                    ? operation.selections
                    : []);

            if (!selections.length)
            {
                return { voices: [] };
            }

            const buffers = await Promise.all(
                selections.map(selection =>
                {
                    if (selection.voiceLimitRejected === true)
                    {
                        return Promise.resolve(null);
                    }
                    const programSlotId = selection.programSlotId
                        ?? `${selection.actionIndex}:${selection.leafIndex}`;
                    const selectionSignal =
                        controls.getSfxProgramSignal(
                            programSlotId,
                            selection.actionIndex,
                            selection.leafIndex,
                            selection.programBatchId,
                        )
                        ?? controls.signal;

                    if (selectionSignal.aborted)
                    {
                        return Promise.resolve(null);
                    }

                    if (selection.silenceDurationMs !== undefined)
                    {
                        return Promise.resolve(
                            this._GetTimedSilenceAudioBuffer(),
                        );
                    }

                    return this.LoadMedia(selection.mediaID, {
                        signal: selectionSignal,
                    }).catch(error =>
                    {
                        if (controls.signal.aborted)
                        {
                            throw error;
                        }
                        if (selectionSignal.aborted)
                        {
                            return null;
                        }
                        if (IsAbortError(error))
                        {
                            throw error;
                        }
                        return null;
                    });
                }),
            );

            return {
                voices: buildSfxVoiceDescriptors(
                    selections,
                    buffers,
                    engine,
                    controls,
                    eventSpatial,
                ),
            };
        }

        const { eventMedia } = this._library;
        const values = eventMedia === undefined ? [] : eventMedia[eventName] ?? [];

        if (!values.length)
        {
            throw new Error(
                `Audio event has no resolved media: ${eventName}`,
            );
        }

        let mediaID = values[0];

        if (this._selectEventMedia)
        {
            mediaID = this._selectEventMedia({
                eventID,
                eventName,
                mediaIDs: [ ...values ],
            });
        }

        const id = NormalizeMediaID(mediaID);

        if (!values.some(value => String(value) === id))
        {
            throw new Error(
                `Audio event selector returned unrelated media ${id} for ${eventName}`,
            );
        }

        return {
            voices: [
                {
                    buffer: await this.LoadMedia(id, {
                        signal: controls.signal,
                    }),
                    spatial: eventSpatial,
                },
            ],
        };
    }

    /**
     * Reads and decodes one selected media representation.
     *
     * @param {object} selection The selected media representation.
     * @param {AbortSignal} signal Aborts the read.
     * @returns {Promise<AudioBuffer|object>} The decoded media, or the AudioBuffer-like value the provider returned.
     */
    async _ReadAndDecode(selection, signal)
    {
        throwIfAborted(signal, "Aborted");

        let result;

        if (selection.route === "individual")
        {
            result = await this._mediaProvider.Read(selection.source, {
                signal,
                kind: "media",
                mediaID: selection.mediaID,
                mediaType: selection.mediaType,
                language: selection.language,
            });
        }
        else if (selection.route === "range")
        {
            result = await this._mediaProvider.ReadRange(selection.bank, {
                signal,
                kind: "bank-range",
                mediaID: selection.mediaID,
                offset: selection.offset,
                byteLength: selection.byteLength,
            });
            result = await NormalizeRangeResult(result, selection);
        }
        else
        {
            const bytes = await this._LoadWholeBank(selection, signal);
            const end = selection.offset + selection.byteLength;

            if (end > bytes.byteLength)
            {
                throw new RangeError(
                    `Audio media ${selection.mediaID} exceeds bank bytes`,
                );
            }

            result = bytes.slice(selection.offset, end);
        }

        throwIfAborted(signal, "Aborted");
        const decoded = await this._DecodeResult(
            result,
            selection.mediaType,
        );

        throwIfAborted(signal, "Aborted");
        return decoded;
    }

    /**
     * Normalizes provider output and decodes it into an AudioBuffer-like value.
     *
     * @param {*} result The provider's read result.
     * @param {string} mediaType The selected media type.
     * @returns {Promise<AudioBuffer|object>} The decoded media, or the AudioBuffer-like value the provider returned.
     */
    async _DecodeResult(result, mediaType)
    {
        RequireProviderResult(result);
        if (result.audioBuffer)
        {
            return result.audioBuffer;
        }
        if (IsAudioBufferLike(result))
        {
            return result;
        }
        if (Array.isArray(result.channelData)
            && Number(result.sampleRate) > 0)
        {
            return CreatePcmAudioBuffer(this._context, result);
        }

        const returnedType = NormalizeMediaType(result.mediaType ?? "");
        const type = !returnedType
            || returnedType === "application/octet-stream"
            ? NormalizeMediaType(mediaType)
            : returnedType;
        const bytes = await ToDetachedBytes(result);

        if (type === "wem")
        {
            // A host that registers no wem reader has none, and the media fails as PTADPCM does below.
            const Wem = AudioIO.getAudioHandler("wem");
            if (Wem === null)
            {
                const error = new Error("Audio media is WEM and no WEM reader is registered");
                error.code = "CJS_FORMAT_OUTPUT_NOT_SUPPORTED";
                throw error;
            }
            const metadata = Wem.inspect(bytes);

            if (metadata.codec === "wwise-vorbis")
            {
                const ogg = Wem.toOgg(bytes);

                return DecodeAudioData(this._context, ogg.bytes);
            }
            if (Wem.canDecodePcm(metadata.codec))
            {
                return CreatePcmAudioBuffer(
                    this._context,
                    Wem.toPcm(bytes),
                );
            }
            // PTADPCM without a registered decoder: fail this media here, so
            // the voice resolves to no buffer, rather than handing raw Wwise
            // bytes to the browser decoder.
            if (metadata.codec === "wwise-ptadpcm")
            {
                const error = new Error("Audio media uses PTADPCM and no PTADPCM decoder is registered");
                error.code = "CJS_FORMAT_OUTPUT_NOT_SUPPORTED";
                throw error;
            }
        }

        return DecodeAudioData(this._context, bytes);
    }
}

function NormalizeLibraryPath(value)
{
    if (typeof value !== "string" || !value.trim())
    {
        throw new TypeError("Audio library path must be a non-empty string");
    }

    const path = normalizeResourcePath(value);

    if (!path)
    {
        throw new TypeError("Audio library path must be a non-empty string");
    }

    return path;
}

/** Creates the browser's supported AudioContext without touching it at import time. */
function CreateBrowserAudioContext()
{
    const Constructor = globalThis.AudioContext
        ?? globalThis.webkitAudioContext
        ?? null;

    return Constructor ? new Constructor() : null;
}

function NormalizeDelivery(value)
{
    const delivery = String(value ?? "auto").trim().toLowerCase();

    if (!DELIVERY_MODES.has(delivery))
    {
        throw new TypeError(`Unsupported audio delivery mode: ${value}`);
    }
    return delivery;
}

function NormalizeMediaID(value)
{
    const number = Number(value);

    if (!Number.isSafeInteger(number)
        || number <= 0
        || number > 0xffffffff)
    {
        throw new TypeError(
            "Audio media ID must be a positive unsigned 32-bit integer",
        );
    }
    return String(number >>> 0);
}

function NormalizeSourceRecords(value)
{
    if (value === undefined)
    {
        return [];
    }
    return Array.isArray(value) ? value : [ value ];
}

function NormalizeLanguages(values)
{
    const input = Array.isArray(values)
        ? values
        : values === null || values === undefined
            ? []
            : [ values ];
    return [ ...new Set(input.map(NormalizeLanguage).filter(Boolean)) ];
}

function NormalizeBankNames(values)
{
    if (typeof values === "string" || !values[Symbol.iterator])
    {
        throw new TypeError("Audio soundbanks must be an iterable of names");
    }

    return [ ...new Set([ ...values ].map(NormalizeBankName)) ];
}

function NormalizeBankName(value)
{
    const bank = String(value ?? "").trim();

    if (!bank)
    {
        throw new TypeError("Audio soundbank names must be non-empty strings");
    }
    return bank;
}

function NormalizeLanguage(value)
{
    const language = String(value ?? "")
        .trim()
        .replaceAll("_", "-")
        .toLowerCase();

    if (language
        && !/^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/u.test(language))
    {
        throw new TypeError(`Invalid audio language tag: ${value}`);
    }
    return language;
}

function NormalizeMediaTypes(values)
{
    const input = Array.isArray(values)
        ? values
        : values === null || values === undefined
            ? []
            : [ values ];
    return [ ...new Set(input.map(NormalizeMediaType).filter(Boolean)) ];
}

function NormalizeMediaType(value)
{
    const type = String(value ?? "").trim().toLowerCase();
    const aliases = {
        "audio/mpeg": "mp3",
        "audio/mp3": "mp3",
        "audio/mp4": "mp4",
        "audio/ogg": "ogg",
        "audio/wav": "wav",
        "audio/wave": "wav",
        "audio/webm": "webm",
        "audio/x-wem": "wem",
        "audio/x-wav": "wav",
        "application/x-wwise-wem": "wem",
    };

    return aliases[type] ?? type.replace(/^\./u, "");
}

function SourceMediaType(record, fallback = "")
{
    const explicit = NormalizeMediaType(
        record.mediaType ?? record.mimeType ?? "",
    );

    if (explicit)
    {
        return explicit;
    }

    const path = String(
        record.resPath
        ?? record.logicalPath
        ?? record.path
        ?? record.storagePath
        ?? "",
    ).split(/[?#]/u, 1)[0];
    const extension = path.match(/\.([a-z0-9]+)$/iu);

    return NormalizeMediaType(extension === null ? fallback : extension[1]);
}

function IsPreparedMedia(record, mediaType)
{
    return record.prepared === true || !ORIGINAL_MEDIA_TYPES.has(mediaType);
}

function LanguageRank(language, accepted)
{
    if (!accepted.length)
    {
        return language ? 1 : 0;
    }

    const exact = accepted.indexOf(language);

    if (exact >= 0)
    {
        return exact;
    }
    return language ? Number.POSITIVE_INFINITY : accepted.length;
}

function MediaTypeRank(mediaType, accepted)
{
    if (!accepted.length)
    {
        return 0;
    }

    const index = accepted.indexOf(mediaType);

    return index >= 0 ? index : Number.POSITIVE_INFINITY;
}

function ProviderAllows(provider, method, source, context)
{
    return !provider[method] || provider[method](source, context) !== false;
}

function SelectionKey(mediaID, sourceID, route)
{
    return `${mediaID}\0${sourceID}\0${route}`;
}

function NormalizeOptionalByteLength(value)
{
    if (value === undefined || value === null || value === "")
    {
        return null;
    }
    return coerceNonNegativeInteger(value, "Audio media byteLength");
}
function IsAbortError(error)
{
    return error.name === "AbortError";
}

async function NormalizeRangeResult(result, selection)
{
    const bytes = await ToDetachedBytes(result);

    if (bytes.byteLength === selection.byteLength)
    {
        return bytes;
    }

    const end = selection.offset + selection.byteLength;

    if ((result.complete === true || bytes.byteLength >= end)
        && end <= bytes.byteLength)
    {
        return bytes.slice(selection.offset, end);
    }

    throw new RangeError(
        `Audio range for media ${selection.mediaID} returned `
        + `${bytes.byteLength} bytes; expected ${selection.byteLength}`,
    );
}

/** A provider's answer, refusing a missing one: the provider is the host's. */
function RequireProviderResult(value)
{
    if (!value) throw new TypeError(PROVIDER_RESULT_ERROR);
    return value;
}

async function ToDetachedBytes(value)
{
    const result = RequireProviderResult(value);
    const input = result.bytes ?? result;

    if (input instanceof ArrayBuffer)
    {
        return new Uint8Array(input.slice(0));
    }
    if (ArrayBuffer.isView(input))
    {
        return new Uint8Array(
            input.buffer,
            input.byteOffset,
            input.byteLength,
        ).slice();
    }
    if (input.arrayBuffer)
    {
        return new Uint8Array(await input.arrayBuffer()).slice();
    }

    throw new TypeError(PROVIDER_RESULT_ERROR);
}

function IsAudioBufferLike(value)
{
    return Boolean(value
        && typeof value === "object"
        && value.getChannelData
        && Number.isFinite(Number(value.sampleRate)));
}

function MergeStateTransitions(...catalogs)
{
    const result = new Map();

    for (const catalog of catalogs)
    {
        for (const group of catalog ?? [])
        {
            const key = String(group.groupId);
            const signature = StateTransitionSignature(group);
            const existing = result.get(key);

            if (existing && existing.signature !== signature)
            {
                throw new TypeError(
                    `Conflicting audio State transition group ${key}`,
                );
            }
            result.set(key, { group, signature });
        }
    }
    const values = [ ...result.values() ]
        .map(entry => entry.group)
        .sort((left, right) => Number(left.groupId) - Number(right.groupId));

    return values.length ? values : null;
}

function StateTransitionSignature(group)
{
    const normalizeName = value => value === undefined
        ? null
        : String(value).trim().toLowerCase();

    return JSON.stringify({
        groupId: String(group.groupId),
        group: normalizeName(group.group),
        defaultTransitionMs: Number(group.defaultTransitionMs),
        states: [ ...(group.states ?? []) ]
            .map(state => ({
                stateId: String(state.stateId),
                state: normalizeName(state.state),
            }))
            .sort((left, right) => Number(left.stateId) - Number(right.stateId)),
        transitions: [ ...(group.transitions ?? []) ]
            .map(transition => ({
                fromId: String(transition.fromId),
                from: normalizeName(transition.from),
                toId: String(transition.toId),
                to: normalizeName(transition.to),
                transitionMs: Number(transition.transitionMs),
            }))
            .sort((left, right) =>
                Number(left.fromId) - Number(right.fromId)
                || Number(left.toId) - Number(right.toId)),
    });
}

function CreatePcmAudioBuffer(context, payload)
{
    if (!context)
    {
        throw new TypeError("An enabled AudioContext is required for decoded WEM PCM");
    }

    const channelData = payload.channelData;
    const channels = Number(payload.channels ?? channelData.length);
    const sampleRate = Number(payload.sampleRate);
    const sampleCount = Number(
        payload.sampleCount ?? channelData[0].length,
    );
    const buffer = context.createBuffer(channels, sampleCount, sampleRate);

    for (let channel = 0; channel < channels; channel++)
    {
        buffer.copyToChannel(channelData[channel], channel);
    }

    return buffer;
}

/**
 * Creates a one-frame silent carrier for an authored timed-silence voice.
 * The backend loops this frame and owns the exact logical stop time, avoiding
 * a duration-sized PCM allocation for long Wwise Silence sources.
 */
function CreateTimedSilenceAudioBuffer(context)
{
    if (!context)
    {
        throw new TypeError("An enabled AudioContext is required for timed silence");
    }
    const sampleRate = Number(context.sampleRate) > 0
        ? Number(context.sampleRate)
        : 48000;
    return context.createBuffer(1, 1, sampleRate);
}

function DecodeAudioData(context, bytes)
{
    if (!context)
    {
        return Promise.reject(new TypeError(
            "An enabled AudioContext is required for encoded media",
        ));
    }

    // Decoding detaches the buffer, so it gets its own copy.
    return context.decodeAudioData(bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
    ));
}

meta.define("CjsAudMan")(CjsAudMan);
