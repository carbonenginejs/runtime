import { BeClasses, createInstance } from "#exposure/registry";
// The readers GetReaderForStream makes through Blue's class factory (BlueResMan.cpp:802-803, :827-828).
import "../formats/black/BlackReader.js";
import "../formats/yaml/YamlReader.js";
import "../formats/yaml/YamlWriter.js";
import { StreamType } from "#consts/media";
// Source: blue/src/BlueResMan.h
// Source: blue/src/BlueResMan.cpp
// Consumer interface: blue/include/IBlueResMan.h (see IBlueResMan.js).
import { assertNonNegativeInteger, assertNonNegativeNumber } from "#utils/validation";
import { MotherLode, getMotherLodeKey } from "./MotherLode.js";
import { IMotherLode } from "../interfaces/IMotherLode.js";
import { BlueOS } from "../services/BlueOS.js";
import { blue as blueService } from "../blue.js";
import { CjsBlueResManNotify } from "./CjsBlueResManNotify.js";
import { CjsLoadingObject } from "./CjsLoadingObject.js";
import { BluePythonDynamicResourceConstructor } from "./BluePythonDynamicResourceConstructor.js";
import { IBlueCallbackMan } from "../interfaces/IBlueCallbackMan.js";
import { meta, type } from "#schema";
import { setSettingValue } from "#exposure/meta";
import { BlueResManQueue, IBlueResMan } from "../interfaces/IBlueResMan.js";
import { IBlueEvents } from "../interfaces/IBlueEvents.js";
import { IRoot } from "#exposure/IRoot";
import { IRootReader } from "../format/IRootReader.js";
import { IRootReaderException } from "../format/IRootReaderException.js";
import { BLUEERROR, LOADOBJECT_INIT_FLAG } from "#consts/blue";
import { IBlueResource } from "../interfaces/IBlueResource.js";
import * as CcpLog from "#logging";
import { CcpStaticStatisticsEntry } from "../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsStopwatch } from "../../global/statistics/CcpStatisticsStopwatch.js";
import { CcpStatisticsType_t } from "../../global/consts/ccpStatistics.js";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { BlueStatistics } from "../services/BlueStatistics.js";
import { hasOwnThen } from "#utils/object";
import {
  getResourceExtension,
  normalizePath,
  normalizeResourceExtension,
  normalizeResourcePath
} from "#utils/path";

import { BlueCallbackMan } from "../services/BlueCallbackMan.js";
import {
  CjsResManMainThreadLoader
} from "../worker/CjsResManMainThreadLoader.js";
import {
  CjsResManWorkerLoader
} from "../worker/CjsResManWorkerLoader.js";
import { exposure as be } from "#be";
/** @type {WeakMap<object, CjsResourceReadContext>} */
const READ_CONTEXTS = new WeakMap();

/** `s_ch = CCP_LOG_DEFINE_CHANNEL( "ResMan" )` (BlueResMan.cpp:32): resMan's log channel. */
const s_ch = CcpLog.CCP_LOG_DEFINE_CHANNEL("ResMan", "blue");

// BlueResMan.cpp:34-43: resMan's statistics.
const resManCancelCount = new CcpStaticStatisticsEntry("Blue/resMan/CancelCount", true, CcpStatisticsType_t.CST_COUNTER_LOW, "Count of calls per frame to the resource manager CancelFromQueue function");
const resManPendingLoads = new CcpStaticStatisticsEntry("Blue/resMan/PendingLoads", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Pending loads in the resource manager");
const resManPendingPrepares = new CcpStaticStatisticsEntry("Blue/resMan/PendingPrepares", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Pending prepares in the resource manager");
const resManLoadObjectCalls = new CcpStaticStatisticsEntry("Blue/resMan/LoadObjectCalls", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of calls to LoadObject");
const resManLoadObjectCacheHit = new CcpStaticStatisticsEntry("Blue/resMan/LoadObjectCacheHit", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of cache hits in LoadObject");
const resManLoadObjectShared = new CcpStaticStatisticsEntry("Blue/resMan/LoadObjectShared", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of times LoadObject results in a shared builder");
const resManGetResourceCalls = new CcpStaticStatisticsEntry("Blue/resMan/GetResourceCalls", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of calls to GetResource");
// @notImplemented resManGetResourceCacheHit and resManGetResourceShared count LOOKUP_CACHED and LOOKUP_SUCCESS (:189-211); GetResource still looks up with Lookup, which cannot tell them apart (Lookup__Result can), so they read 0.
new CcpStaticStatisticsEntry("Blue/resMan/GetResourceCacheHit", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of cache hits in GetResource");
new CcpStaticStatisticsEntry("Blue/resMan/GetResourceShared", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of times GetResource results in a shared resource");
const resManLoadObject = new CcpStaticStatisticsEntry("Blue/resMan/LoadObject", false, CcpStatisticsType_t.CST_TIME, "Accumulated time in LoadObject");
// Ours (a load readout counter): each frame's prepares and their time, which Carbon keeps only as
// a total and a maximum (BlueResMan.cpp:466-475), and the loads the workers have pending and the resources MotherLode
// holds.
const resManPreparesHandled = new CcpStaticStatisticsEntry("Blue/resMan/PreparesHandled", true, CcpStatisticsType_t.CST_COUNTER_LOW, "Prepares run by resMan's Update");
const resManPrepareTime = new CcpStaticStatisticsEntry("Blue/resMan/PrepareTime", true, CcpStatisticsType_t.CST_TIME, "Time resMan's Update spent preparing resources");
const resManPendingWorkers = new CcpStaticStatisticsEntry("Blue/resMan/PendingWorkers", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Loads resMan's workers have pending");
const resManResourcesHeld = new CcpStaticStatisticsEntry("Blue/resMan/ResourcesHeld", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Resources resMan's MotherLode holds");

/** BLUEQIOPT::BEQI_SILENT (BlueTypes.h); avoids the BlueClasses service import cycle. */
const BEQI_SILENT = 1;

/** Small request fields retained only so a released payload can be rebuilt. */
const RESOURCE_REQUEST_OPTION_KEYS = [
  "ex",
  "variant",
  "emit",
  "outputStreams",
  "format",
  "formatOptions",
  "textureRole"
];

/** Requested-output fields pinned by a bound resource handle. */
const RESOURCE_OUTPUT_OPTION_KEYS = [
  "ex",
  "outputStreams",
  "variant",
  "emit",
  "textureRole"
];

/** Source provenance retained by a bound resource handle when present. */
const RESOURCE_PROVENANCE_OPTION_KEYS = [
  "source",
  "sourceRevision",
  "ext"
];

/** Process-local tokens used only by parsed-format operation caching. */
const LOCAL_VALUE_IDENTITIES = new WeakMap();
let nextLocalValueIdentity = 1;

/**
 * Immutable source provenance used by one read/format operation chain.
 *
 * `sourceRevision` is caller/source-provided opaque content identity. It scopes
 * read caches only and never becomes part of MotherLode resource identity.
 *
 * @typedef {object} CjsResourceReadContext
 * @property {BlueResMan} resMan Owning manager.
 * @property {object|Function} source Selected source implementation.
 * @property {string} path Normalized Carbon-style source path.
 * @property {string} resFilePath Normalized lowercase Carbon-style source path.
 * @property {string} ext Normalized lowercase resource extension.
 * @property {string} fileName Normalized lowercase final path component.
 * @property {string|null} url Exact URL passed to a URL-backed source, otherwise `null`.
 * @property {string} sourcePath Resource path or URL passed to the selected source.
 * @property {string|number|undefined} sourceRevision Caller content token.
 * @property {string} revisionKey Type-stable internal form of the content token.
 */

/**
 * Mutable record retained in a source or format operation ledger.
 *
 * @typedef {object} CjsResourceReadOperationRecord
 * @property {Promise<*>} promise Shared operation promise.
 * @property {string} path Normalized source path used for explicit invalidation.
 * @property {string} revisionKey Type-stable source revision key.
 * @property {boolean} retain Whether any joined caller requested settled retention.
 */

/**
 * Source provenance and tri-state read-cache controls.
 *
 * Omitted cache flags share in-flight or explicitly retained work but do not
 * retain a newly completed operation. `true` retains success, while `false`
 * bypasses sharing and retention. Failures are never retained.
 *
 * @typedef {object} CjsResManReadCacheOptions
 * @property {object|Function} [source] Source override providing `Read(path, options)`.
 * @property {string|number} [sourceRevision] Opaque caller/source content token; finite numbers only.
 * @property {boolean} [reload=false] Invalidate this source/path and begin fresh work once.
 * @property {boolean} [cacheSource] Source operation sharing/retention policy.
 * @property {boolean} [cacheFormat] Parsed-format operation sharing/retention policy.
 */

/**
 * Time-based inactivity policy for the sweep the scheduler runs ({@link BlueResMan#RunAutoPurge}).
 *
 * Automatic policy deliberately uses elapsed milliseconds rather than
 * MotherLode activity frames: the latter count explicit activity observations
 * and are not guaranteed to match renderer frames. The policy is on by
 * default, from the manager's {@link BlueResMan#autoPurgeMaxIdleMilliseconds};
 * how often it runs is the scheduler's setting `resManPurgeInterval`. A policy
 * that omits the limit leaves that member as it is; it resets the payload limit
 * and the clock back to none and the default. A limit of 0 or less turns the
 * sweep off: the fields a caller names are validated as non-negative, so 0 is
 * accepted and means off.
 *
 * @typedef {object} CjsResManAutoPurgePolicy
 * @property {number} [maxIdleMilliseconds] Elapsed milliseconds after which an unlocked canonical identity is removed and cleaned; 0 is off. Omitted keeps the member (30000 by default).
 * @property {number} [payloadMaxIdleMilliseconds] Elapsed milliseconds after which an unlocked CPU payload is released.
 * @property {() => number} [now] The sweep's clock, which the scheduler's cadence reads; defaults to this manager's MotherLode activity clock. Use the MotherLode activity clock when supplying a custom clock.
 */

/**
 * A watch's counts, one record per watch, updated in place.
 *
 * @typedef {object} CjsResManWatchCounts
 * @property {number} total Resources gathered.
 * @property {number} pending Those not yet finished.
 * @property {number} failed Those that finished and failed.
 */

/**
 * Told of a watch's counts on its first update and whenever they change. The record is reused: copy what you keep.
 *
 * @callback CjsResManWatchProgress
 * @param {CjsResManWatchCounts} progress The watch's counts.
 * @param {object} root The watched object.
 * @returns {void}
 */

/**
 * Controls accepted by {@link BlueResMan#Wait}.
 *
 * By default `Wait` pumps both queues, honouring their pause state.
 * `pump: false` leaves all progress to an external driver. The yield callback
 * runs between checks and may return either a promise or an immediate value.
 *
 * @typedef {object} CjsResManWaitOptions
 * @property {boolean} [pump=true] Whether this call pumps the two queues while it waits.
 * @property {() => (*|Promise<*>)} [yield] Cooperative wait between checks.
 */

// `dynamic:` protocol (BlueResMan.cpp:220-224): the name is the segment after
// this prefix, and everything after the following slash is the query. Carbon
// accepts both separators after the scheme (BlueFileUtil.cpp:33), and both are
// nine characters, so the split below is the same either way.
const DYNAMIC_RESOURCE_PREFIXES = [ "dynamic:/", "dynamic:\\" ];
const DYNAMIC_PREFIX_LENGTH = 9;

/**
 * GPU-free resource manager that resolves paths through registered sources and
 * formats, caches handles in MotherLode, and drives native asynchronous loading
 * and preparation. Reload refills the same handle; attempt tokens prevent a
 * cancelled read from publishing late. Plain/object data belongs to this manager,
 * while each resource family owns its native data.
 *
 * Carbon: BlueResMan (blue/src/BlueResMan.h:21)
 */
export class BlueResMan extends IBlueResMan
{
  /**
   * Resource monitoring: while true, `_LogResourceEvent` logs each step of
   * every resource's load. Off by default.
   *
   * Formatting a line per request, read, decode and prepare costs about 250 ms of main thread per 24 s scene load once any echo listens at `LOGTYPE_INFO`, and a log view always does, so the lines are opt-in. A static, as `BlueCallbackMan.CALLBACKMAN_DEBUGGING` is, because the log channel it feeds is process-wide.
   */
  static resourceMonitoring = false;

  /** Seconds an unrenewed owner link lives; null follows the resource inactivity policy. */
  linkExpirySeconds = null;

  /** Browser owner-link tracking; native resource callbacks remain on BlueAsyncRes. */
  notify = new CjsBlueResManNotify(this);

  // The manager is no longer reachable from itself. Carbon's process-wide
  // handle is an extern beside the interface it points at, not a static on
  // the implementation (`blue/include/IBlueResMan.h:135`), and the port of
  // that is `blue.resMan`. The static slot here was never installed by
  // anything in src, so every consumer received null and silently skipped
  // its acquisition.
  //
  // The res-file existence oracle went with it, to `blue.paths`, where
  // Carbon keeps it: FileExistsLocally is IBluePaths.h:38, a different
  // service behind a different extern.

  /**
   * The resource cache: Carbon's process-wide `BeMotherLode`, which
   * `GetResource` looks resources up in and inserts them into
   * (BlueResMan.cpp:184,243,289). Register may replace it.
   */
  motherLode = new MotherLode({ now: () => this._activeTime });

  /**
   * Ours: `motherLode`'s byte budget, the setting `resManCacheSize`. Writing it applies the budget at once
   * (`MotherLode.SetCacheSize`), so the setting takes effect when the manager loads and when it changes.
   *
   * @type {number}
   * @returns {number} Bytes.
   */
  get cacheSize()
  {
    return this.motherLode.GetCacheSize();
  }

  /**
   * Applies a byte budget to `motherLode`.
   *
   * @param {number} value Bytes.
   */
  set cacheSize(value)
  {
    this.motherLode.SetCacheSize(value);
  }

  /**
   * `m_loadObjectCache.SetCacheSize( 1*1024*1024 )` (BlueResMan.cpp:92): the
   * load-object cache's byte budget, counted in the cached builders' own sizes
   * (`ICacheable::GetMemoryUsage`), as Carbon's. The setting `resManLoadObjectCacheSize`; writing it applies the
   * budget at once.
   *
   * @type {number}
   * @returns {number} Bytes.
   */
  get loadObjectCacheSize()
  {
    return this.loadObjectCache.GetCacheSize();
  }

  /**
   * Applies a byte budget to `loadObjectCache`.
   *
   * @param {number} value Bytes.
   */
  set loadObjectCacheSize(value)
  {
    this.loadObjectCache.SetCacheSize(value);
  }

  /**
   * `PMotherLode m_loadObjectCache` (BlueResMan.h:123): LoadObject's own cache,
   * one builder per file, apart from MotherLode, so a resource lookup never
   * finds one (BlueResMan.cpp:723-774). While a file is read its entry is the
   * loading object reading it, which the builder replaces once read. Carbon's
   * is a second MotherLode, and so is ours: its entries keep the same
   * keep-alive, trim and idle sweep as `motherLode`'s, and a loading object
   * the same load lock and revival. It reads
   * `motherLode`'s clock, because the manager stamps one activity time on
   * every handle (`activityTime`). Created in the constructor; null before.
   */
  loadObjectCache = null;

  /** Default source for later requests, or null for blue.paths (SetSource). */
  source = null;


  /** In-flight source reads, deduplicated per resource. Clear() replaces it. */
  sourceOperations = new WeakMap();

  /** In-flight format reads, deduplicated per resource. Clear() replaces it. */
  formatOperations = new WeakMap();

  /** Direct execution strategy (SetMainThreadLoader). */
  mainThreadLoader = new CjsResManMainThreadLoader();

  /** Worker execution strategy, falling back to the main-thread loader; null when removed. Created in the constructor. */
  workerLoader = null;

  /** The selected execution strategy: the worker loader or the main-thread loader. Set in the constructor. */
  resourceLoader = null;

  /**
   * Ours: whether worker-backed execution is selected, the setting `resManUseWorkerLoading`. Writing it selects the
   * strategy at once, through `UseWorkerLoading`.
   *
   * @type {boolean}
   * @returns {boolean} Whether worker-backed execution is selected.
   */
  get useWorkerLoading()
  {
    return this._useWorkerLoading;
  }

  /**
   * Selects worker-backed or main-thread execution (`UseWorkerLoading`).
   *
   * @param {boolean} value Whether worker-backed execution is selected.
   */
  set useWorkerLoading(value)
  {
    this.UseWorkerLoading(value);
  }

  /** The value of `useWorkerLoading`, which `UseWorkerLoading` writes. */
  _useWorkerLoading = true;

  /**
   * Background-queue concurrency, the configuration input for Carbon's
   * `SetLoadingThreadCount` (BlueResMan.cpp:521-529). The setting `resManMaxConcurrentLoads`; writing it applies the
   * count at once, through `SetLoadingThreadCount`.
   *
   * @type {number}
   * @returns {number} The count.
   */
  get maxConcurrentLoads()
  {
    return this._loadingThreadCount;
  }

  /**
   * Gives the background queue a concurrency (`SetLoadingThreadCount`).
   *
   * @param {number} value The count.
   */
  set maxConcurrentLoads(value)
  {
    this.SetLoadingThreadCount(value);
  }

  /**
   * Ours: the count `SetLoadingThreadCount` last gave the background queue. 6 by default, as a browser opens at most
   * six HTTP/1.1 connections to one host, so more loads only queue in the browser.
   *
   * @type {number}
   */
  _loadingThreadCount = 6;

  /**
   * Seconds a LoadObject reader may run before yielding (BlueResMan.cpp:73,781, BlueResMan_Blue.cpp:100-104).
   *
   * @adapted the scheduler converts resManLoadObjectTimeSlice from milliseconds to seconds at frame start
   * @returns {number} Seconds.
   */
  get loadObjectTimeSlice()
  {
    return this._loadObjectTimeSlice;
  }

  /**
   * Changes the reader slice immediately and keeps it for subsequent frames.
   *
   * @adapted the scheduler stores the slice in milliseconds
   * @param {number} value Seconds.
   */
  set loadObjectTimeSlice(value)
  {
    setSettingValue("resManLoadObjectTimeSlice", value * 1000);
    this._loadObjectTimeSlice = value;
  }

  /** Carbon's m_loadObjectTimeSlice starts at 0.005 seconds (BlueResMan.cpp:73). */
  _loadObjectTimeSlice = 0.005;

  /**
   * `m_backgroundLoadMemoryBudget( 256*1024*1024 )` (BlueResMan.cpp:76) [READWRITE]: the bytes background loads may
   * reserve at once; it limits nothing until the scheduler manages it (ReserveBackgroundLoadMemory).
   */
  backgroundLoadMemoryBudget = 256 * 1024 * 1024;

  /** `m_backgroundLoadMemoryInUse( 0 )` (BlueResMan.cpp:77) [READ]: the bytes background loads have reserved. */
  backgroundLoadMemoryInUse = 0;

  /**
   * `m_mainThreadTimeSlice( 0.005f )` (BlueResMan.cpp:78) [READWRITE]: the seconds `Update` spends running the main
   * queue's prepares each frame. The scheduler owns it: its setting `resManMainThreadTimeSlice`, in milliseconds, is
   * written here at each frame start. Writing the member sets it at once and writes that setting, so the value stays,
   * as `BlueClasses.maxTimeForPendingDeletes` does. The configuration's `maxPrepareTime` writes it.
   *
   * @adapted the scheduler writes the slice each frame from its setting, so a write writes the setting too
   * @returns {number} Seconds.
   */
  get mainThreadTimeSlice()
  {
    return this._mainThreadTimeSlice;
  }

  /**
   * Sets `mainThreadTimeSlice`.
   *
   * @adapted the scheduler writes the slice each frame from its setting, so this writes the setting too
   * @param {number} value Seconds.
   */
  set mainThreadTimeSlice(value)
  {
    setSettingValue("resManMainThreadTimeSlice", value * 1000);
    this._mainThreadTimeSlice = value;
  }

  /**
   * Open the budget before the OS calls its first ticker (BlueOS.cpp:731, BlueResMan.cpp:435-465).
   * @adapted A JavaScript callback before the resource tick can already have started object readers inline.
   * @param {number} value The scheduler's slice in seconds.
   */
  set _scheduledMainThreadTimeSlice(value)
  {
    this._mainThreadTimeSlice = value;
    this._mainThreadElapsed = 0;
    this._mainThreadNow = null;
    this._scheduledSlice = true;
  }

  /** The slice `Update` runs the main queue to, in seconds. */
  _mainThreadTimeSlice = 0.005;

  /**
   * `m_maxAllowedInPrepareQueue( 256 )` (BlueResMan.cpp:85): `Update` keeps
   * preparing past its time slice while more than this many are waiting
   * (BlueResMan.cpp:464).
   */
  maxAllowedInPrepareQueue = 256;

  /**
   * `m_pendingLoads` (BlueResMan.cpp:80): the background queue's size at the last `Update`.
   */
  pendingLoads = 0;

  /**
   * `m_pendingPrepares` (BlueResMan.cpp:81): the main queue's size at the last `Update`.
   */
  pendingPrepares = 0;

  /**
   * `m_loadQueueTimeAverage` (BlueResMan.cpp:86): seconds, from the background queue at the last `Update`.
   */
  loadQueueTimeAverage = 0;

  /**
   * `m_loadQueueTimeMax` (BlueResMan.cpp:87): seconds, from the background queue at the last `Update`.
   */
  loadQueueTimeMax = 0;

  /**
   * `m_prepareQueueTimeAverage` (BlueResMan.cpp:88): seconds, from the main queue at the last `Update`.
   */
  prepareQueueTimeAverage = 0;

  /**
   * `m_prepareQueueTimeMax` (BlueResMan.cpp:89): seconds, from the main queue at the last `Update`.
   */
  prepareQueueTimeMax = 0;

  /**
   * `m_preparesHandledLastTick` (BlueResMan.cpp:82): prepares the last `Update` ran.
   */
  preparesHandledLastTick = 0;

  /**
   * `m_preparesHandledPerTickMax` (BlueResMan.cpp:83): the most prepares one `Update` has run.
   */
  preparesHandledPerTickMax = 0;

  /**
   * `m_preparesHandledTotal` (BlueResMan.cpp:84): prepares run by every `Update`.
   */
  preparesHandledTotal = 0;

  /**
   * `m_mainThreadMaxTime` (BlueResMan.cpp:79): the longest prepare loop of one `Update`, in seconds.
   */
  mainThreadMaxTime = 0;

  /**
   * `m_urgentResourceLoads( false )` (BlueResMan.h:128, BlueResMan.cpp:74).
   *
   * @carbon
   */
  urgentResourceLoads = false;

  /**
   * Milliseconds an unlocked identity may go unused before the automatic sweep expires it (into MotherLode's cache
   * when its class maps `ICacheable`, otherwise purged); 0 or less, or Infinity: off, no sweep runs, and links and
   * watches follow no idle limit. Read at each sweep. How often the sweep runs is the scheduler's setting
   * `resManPurgeInterval`. Ours: Carbon has no inactivity sweep.
   *
   * JavaScript cannot see a resource's last reference go, so the inactivity sweep stands in for Carbon's `WeakRefNotify` (MotherLode.cpp:329-401), which needs no configuration.
   *
   * @type {number}
   */
  autoPurgeMaxIdleMilliseconds = 300000;

  /**
   * Seconds a failed resource that nothing uses is kept before the sweep forgets it, so the next request loads its file
   * again; 0 or less: never. An owner link or a pin keeps it however long. The setting `resManFailedResourceTime`.
   * Ours: Carbon frees a failed geometry or texture, or an effect whose file did not open, with its last reference
   * (MotherLode.cpp:360-390), which JavaScript cannot see; an effect whose bytes arrived stays (Tr2EffectRes.cpp:379-384).
   * The default, one sweep without use, is the nearest to that.
   *
   * @type {number}
   */
  failedResourceTime = 1;

  /**
   * The sweep's other two inputs, set by `SetAutoPurgePolicy`: `payloadMaxIdleMilliseconds`, the idle milliseconds
   * after which an unlocked CPU payload is released (undefined releases none), and `now`, the cadence clock (null is
   * MotherLode's activity clock).
   */
  _autoPurgePolicy = { payloadMaxIdleMilliseconds: undefined, now: null };

  /** Ours: the resource operations in progress; Clear refuses while any is. */
  _activeResourceOperations = 0;

  /** Urgent loads, reloads and reads while pending (WaitUrgent). */
  _urgentOperations = new Set();

  /** Ours: the route registered for each resource extension. */
  _extensionRoutes = new Map();
  /** Ours: the extension route each loaded resource came through. */
  _resourceExtensionRoutes = new WeakMap();

  // BlueResMan::m_dynamicConstructors (BlueResMan.h:154-155).
  /** @carbon */
  _dynamicConstructors = new Map();
  /** Ours: the resources a registered dynamic constructor made. */
  _dynamicResources = new WeakSet();
  /** Objects waiting for every resource they reach to finish (`Watch`). */
  _watches = [];
  /** `UpdateWatched`'s reused copy of `_watches`. */
  _watchScan = [];
  // Carbon caches a LoadObject BUILDER and creates a new object per call
  // (BlueResMan.cpp:654-796). This records the loading objects whose payload
  // is such a builder, which each caller builds from.
  /** Ours: the object resources whose payload is an object builder. */
  _objectBuilders = new WeakSet();

  /**
   * Builders running on the current call stack, including outer steps that loaded another file.
   * Carbon's reader refuses its own tasklet (BlackReader.cpp:258-262). A suspended step may
   * have other callers waiting on its reader.
   *
   * @type {Set<object>}
   */
  _stepBuilders = new Set();

  /** Milliseconds used by MAIN and inline starts in this frame. */
  _mainThreadElapsed = 0;

  /** The scheduler opened the slice before the OS tick reached the resource manager. */
  _scheduledSlice = false;

  /** @type {(() => number)|null} Clock override in milliseconds for this pass and its inline starts. */
  _mainThreadNow = null;

  /** @type {number|null} Start of the active MAIN pass, including time already spent before the tick. */
  _mainThreadStartedAt = null;

  /** Object steps queued on MAIN. Carbon's waiting tasklets do not count as prepares. */
  _queuedObjectSteps = 0;

  /**
   * The default source: the file through blue.paths, the bytes Carbon's
   * DoOpenStream gets from BePaths->GetStreamFromPathW.
   */
  _bluePathsSource = { Read: (path, readOptions = {}) => BlueResMan._readThroughBluePaths(blueService.paths, path, readOptions) };

  /**
   * The handles held by `loadObjectCache` rather than `motherLode`.
   * `_GetLoadingObject` adds each one, and `_LodeOf` reads this set, so the
   * lifecycle code both caches share finds the right lode for a handle.
   *
   * @implemented
   */
  _objectLoads = new WeakSet();

  /** Whether a background-queue pump is already scheduled. */
  _backgroundPumpScheduled = false;

  /**
   * `m_threadQueues[BRMQ_COUNT]` (BlueResMan.h:132): the callback managers,
   * indexed by `BlueResManQueue` and used as `m_threadQueues[BRMQ_MAIN]` and
   * `m_threadQueues[BRMQ_BACKGROUND]` (BlueResMan.cpp:101-111).
   *
   * Adapted: Carbon's background slot is the process-wide `BeCallbackMan`
   * (BlueResMan.cpp:110), whose threads block on a quick local read. Ours is
   * resMan's own manager in `Update` mode, whose async slots wait on the
   * network, so loads in flight have their own count (`SetLoadingThreadCount`).
   * Neither runs its own threads. The main queue runs only in `Update`, each
   * frame, as Carbon's (BlueResMan.cpp:440-465). The background queue refills
   * as soon as a slot frees: its slot-free callback, which `Resume` also
   * calls, stands in for its threads' semaphore.
   *
   * @carbon
   */
  _threadQueues = createThreadQueues(
    this._loadingThreadCount,
    () => this.ScheduleBackgroundQueue()
  );

  /**
   * Create a GPU-free resource manager and apply its initial registration.
   *
   * @param {object} [options={}] Configuration forwarded to {@link BlueResMan#Register}.
   * @throws {TypeError} If registration, queue, source, or format options are invalid.
   */
  constructor(options = {}) {
    super();
    // m_loadObjectCache.SetCacheSize( 1*1024*1024 ) (BlueResMan.cpp:92).
    this.loadObjectCache = BlueResMan._createLoadObjectCache(1024 * 1024, () => this.motherLode.GetActivityTime());
    this.workerLoader = new CjsResManWorkerLoader({ fallback: this.mainThreadLoader });
    this.resourceLoader = this.workerLoader;
    this.Register(options);
  }

  /**
   * Registers the resource manager's tick and starts its object cache
   * (BlueResMan.cpp:99-116).
   *
   * @carbon
   * @adapted Async startup receives Blue's services; the constructor already owns the browser's main/network queues.
   * @param {import("../services/CjsBlue.js").CjsBlue} blue Owning Blue services.
   * @returns {Promise<BlueResMan>} This manager after registration.
   */
  async Initialize(blue)
  {
    blue.os.RegisterForTicks(this, "BeResMan");
    this.loadObjectCache.Startup();
    return this;
  }

  /**
   * Shuts down the object cache, unregisters the tick and releases both queues (BlueResMan.cpp:119-129). Nothing in
   * Carbon calls it: its manager is a static instance (ResourceLoading.cpp:21) that is initialized and never shut down.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  Shutdown()
  {
    this.loadObjectCache.Shutdown();
    blueService.os.UnregisterForTicks(this, "BeResMan");

    // Carbon unlocks each smart pointer, which nulls it (BlueSmartPtr.h:199-209).
    this._threadQueues[BlueResManQueue.BRMQ_BACKGROUND] = null;
    this._threadQueues[BlueResManQueue.BRMQ_MAIN] = null;
  }

  /**
   * Add or replace resource-manager configuration.
   *
   * The same options object can be forwarded unchanged by CjsLibrary. Resource
   * classes are selected by the source extension plus Carbon's explicit request suffix.
   * Replacing MotherLode shuts down and cleans the former owner before the new
   * registry is activated. Replacement is rejected while queued or direct
   * resource mutations are active so a synchronous configuration call cannot
   * detach ownership underneath asynchronous publication. Normal `Wait()`
   * drains queued roots only; direct callers must await their own promises.
   *
   * @implemented
   * @param {object} [options={}] Additive source, registry, queue and extension settings.
   * @param {number} [options.cacheSize] Recorded-byte budget immediately installed on the active MotherLode.
   * @param {object} [options.mainThreadLoader] Direct execution strategy.
   * @param {Object<string, Function>} [options.extensions] Resource or object class by extension (plus suffix).
   * @param {CjsResManWorkerLoader|null} [options.workerLoader] Worker loader.
   * @param {boolean} [options.useWorkerLoading=true] Whether worker-backed execution is selected.
   * @returns {BlueResMan} This resource manager.
   * @throws {TypeError} If options or any configured component are invalid.
   * @throws {Error|AggregateError} If resource mutations are active or replacing MotherLode cannot clean its resources.
   */
  Register(options = {})
  {
    if (!options || typeof options !== "object" || Array.isArray(options))
    {
      throw new TypeError("BlueResMan.Register options must be an object.");
    }

    hasOwnThen(options, {
      motherLode: value =>
      {
        const nextMotherLode = value || new MotherLode({ now: () => this._activeTime });
        if (nextMotherLode !== this.motherLode)
        {
          if (this._activeResourceOperations > 0)
          {
            throw BlueResMan._activeResourceOperationsError(this._activeResourceOperations);
          }
          const previousMotherLode = this.motherLode;

          previousMotherLode.Shutdown();
          this.motherLode = nextMotherLode;
          this.motherLode.Startup();
        }
      },
      cacheSize: value =>
      {
        this.cacheSize = value;
      },
      loadObjectCacheSize: value =>
      {
        assertNonNegativeInteger(value, "BlueResMan loadObjectCacheSize");
        this.loadObjectCacheSize = value;
      },
      autoPurgePolicy: this.SetAutoPurgePolicy,
      source: this.SetSource,
      mainThreadLoader: this.SetMainThreadLoader,
      workerLoader: this.SetWorkerLoader,
      useWorkerLoading: this.UseWorkerLoading,
      maxConcurrentLoads: value =>
      {
        if (!Number.isSafeInteger(value) || value < 1)
        {
          throw new TypeError("BlueResMan maxConcurrentLoads must be a positive integer.");
        }

        this.SetLoadingThreadCount(value);
      },
      maxPrepareTime: value =>
      {
        assertNonNegativeNumber(value, "BlueResMan maxPrepareTime");
        this.mainThreadTimeSlice = value;
      },
      maxAllowedInPrepareQueue: value =>
      {
        assertNonNegativeInteger(value, "BlueResMan maxAllowedInPrepareQueue");
        this.maxAllowedInPrepareQueue = value;
      },
      urgentResourceLoads: this.SetUrgentResourceLoads
    }, this);

    for (const [ ext, Handler ] of Object.entries(options.extensions || {})) this.RegisterExtension(ext, Handler);
    return this;
  }

  /**
   * Replace the default source selected by later resource requests.
   * Existing handles retain the effective source captured when they were
   * created, so payload reconstruction does not silently move to this source.
   *
   * @param {object|Function|null} source Source exposing `Read(path, options)`, or a falsey value to clear the default.
   * @returns {BlueResMan} This resource manager.
   */
  SetSource(source) {
    this.source = source || null;
    return this;
  }

  /**
   * Replace the direct execution strategy used by unsupported worker
   * operations and whenever worker loading is not selected.
   *
   * @param {CjsResManMainThreadLoader} loader The main-thread loader.
   * @returns {BlueResMan} This resource manager.
   */
  SetMainThreadLoader(loader) {
    const wasSelected = this.resourceLoader === this.mainThreadLoader;
    this.mainThreadLoader = loader;
    if (this.workerLoader !== null) this.workerLoader.SetFallback(loader);
    if (wasSelected || !this.resourceLoader) this.resourceLoader = loader;
    return this;
  }

  /**
   * Install a worker loader, or remove it with null.
   *
   * Installation does not select worker execution; call
   * `UseWorkerLoading(true)` or pass `useWorkerLoading: true`.
   *
   * @param {CjsResManWorkerLoader|null} loader The worker loader.
   * @returns {BlueResMan} This resource manager.
   */
  SetWorkerLoader(loader) {
    const wasSelected = this.resourceLoader === this.workerLoader;
    if (loader === null || loader === false) {
      this.workerLoader = null;
      if (wasSelected) this.resourceLoader = this.mainThreadLoader;
      return this;
    }

    this.workerLoader = loader;
    if (wasSelected) this.resourceLoader = loader;
    return this;
  }

  /**
   * Select worker-backed execution, lazily creating the default module worker
   * loader when required. Unsupported sources and formats still use the
   * configured main-thread loader.
   *
   * @param {boolean} [value=true] Whether worker execution is selected.
   * @returns {BlueResMan} This resource manager.
   */
  UseWorkerLoading(value = true) {
    this._useWorkerLoading = value;
    if (!value) {
      this.resourceLoader = this.mainThreadLoader;
      return this;
    }
    if (!this.workerLoader) this.SetWorkerLoader(new CjsResManWorkerLoader({ fallback: this.mainThreadLoader }));
    this.workerLoader.Reset();
    this.resourceLoader = this.workerLoader;
    return this;
  }

  /**
   * Report whether worker-backed execution is the selected strategy.
   *
   * @returns {boolean}
   */
  IsWorkerLoading() {
    return Boolean(this.workerLoader && this.resourceLoader === this.workerLoader);
  }

  /**
   * Return unresolved requests owned by the selected/installed worker loader.
   *
   * @returns {number}
   */
  GetPendingWorkers() {
    return this.workerLoader === null ? 0 : this.workerLoader.GetPendingCount();
  }

  /**
   * `AddToQueue` (BlueResMan.cpp:333-345) - queues a callback on one of the
   * manager's queues. The callback is called with the context, as Carbon's
   * `void (*)( void* pContext )` (IBlueCallbackMan.h:12); an async callback
   * returns its promise to the callback manager, which holds the slot until it
   * settles. JavaScript returns the id directly in place of Carbon's output pointer.
   *
   * @adapted Carbon's background threads wake on their semaphore; here a
   *   background entry schedules a pump (`ScheduleBackgroundQueue`). A main
   *   entry waits for `Update`, as Carbon's does.
   * @param {number} queue `BlueResManQueue`.
   * @param {Function} callback Called with the context.
   * @param {*} [context=null] The callback's argument.
   * @param {number} [flags=IBlueCallbackMan.BCBF_NONE] `IBlueCallbackMan` flags.
   * @returns {number} The entry's id.
   * @carbon
   */
  AddToQueue(queue, callback, context = null, flags = IBlueCallbackMan.BCBF_NONE) {
    const id = { value: 0 };
    this._threadQueues[queue].Add(callback, context, flags, id);

    if (queue === BlueResManQueue.BRMQ_BACKGROUND) this.ScheduleBackgroundQueue();
    return id.value;
  }

  /**
   * `CancelFromQueue( q, id )` (BlueResMan.cpp:347-358): cancels one entry of
   * a queue through its callback manager's `Cancel`. Carbon skips a queue
   * that was never created; both of ours exist from construction.
   *
   * @implemented
   * @param {number} queue `BlueResManQueue`.
   * @param {number} id The entry's id, as `AddToQueue` returned it.
   * @returns {void}
   * @carbon
   */
  CancelFromQueue(queue, id) {
    // BLUE_STATS_ZONE (BlueResMan.cpp:349).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlueResMan::CancelFromQueue");
    resManCancelCount.Inc();
    this._threadQueues[queue].Cancel(id);
    TelemetryZone.end(zone);
  }

  /**
   * `GetNextIdForQueue( q )` (BlueResMan.cpp:360-373): the id the queue's
   * next entry will get, from its callback manager's `GetNextId`. Carbon
   * returns 0 for a queue that was never created; both of ours exist from
   * construction.
   *
   * @implemented
   * @param {number} queue `BlueResManQueue`.
   * @returns {number} The next entry's id.
   * @carbon
   */
  GetNextIdForQueue(queue) {
    return this._threadQueues[queue].GetNextId();
  }

  /**
   * `PumpMainThreadQueue` (BlueResMan.cpp:375-380) - one `Update` of the main
   * queue.
   *
   * @implemented
   * @returns {boolean} Whether an entry was started.
   * @carbon
   */
  PumpMainThreadQueue() {
    return this._threadQueues[BlueResManQueue.BRMQ_MAIN].Update();
  }

  /**
   * Starts background entries while the queue has free slots.
   *
   * Ours: Carbon's background queue runs its own threads, which take entries
   * themselves; ours runs in `Update` mode (see `_threadQueues`), so this
   * fills its slots.
   *
   * @returns {boolean} Whether an entry was started.
   */
  PumpBackgroundQueue() {
    const background = this._threadQueues[BlueResManQueue.BRMQ_BACKGROUND];
    let started = false;
    while (background.Update()) started = true;
    return started;
  }

  /**
   * `PauseQueue` (BlueResMan.cpp:382-390) - forwards to the queue's `Pause`.
   *
   * @implemented
   * @param {number} queue `BlueResManQueue`.
   * @carbon
   */
  PauseQueue(queue) {
    this._threadQueues[queue].Pause();
  }

  /**
   * `ResumeQueue` (BlueResMan.cpp:392-400) - forwards to the queue's `Resume`.
   * A resumed background queue refills through its slot-free callback; the main
   * queue runs at the next `Update`.
   *
   * @implemented
   * @param {number} queue `BlueResManQueue`.
   * @carbon
   */
  ResumeQueue(queue) {
    this._threadQueues[queue].Resume();
  }

  /**
   * `GetPendingLoads` (BlueResMan.cpp:506-509) - the background queue's entries, waiting or running.
   *
   * @implemented
   * @returns {number} The background queue's size.
   * @carbon
   */
  GetPendingLoads() {
    return this._threadQueues[BlueResManQueue.BRMQ_BACKGROUND].GetSize();
  }

  /**
   * `GetPendingPrepares` (BlueResMan.cpp:511-514) - the main queue's entries, waiting or running.
   *
   * @implemented
   * @returns {number} The main queue's size.
   * @carbon
   */
  GetPendingPrepares() {
    return this._threadQueues[BlueResManQueue.BRMQ_MAIN].GetSize();
  }

  /**
   * The statistics tail of `BlueResMan::Update` (BlueResMan.cpp:467-501): copies
   * one prepare loop's count and time and both queues' sizes and waiting times
   * into Carbon's members. Our `Update` runs it straight after its prepare
   * loop, before the cache and purge housekeeping Carbon's has no part of.
   *
   * @param {{processed: number, elapsed: number}} prepareResult The prepare loop's count and milliseconds.
   */
  _UpdateStatistics(prepareResult) {
    const main = this._threadQueues[BlueResManQueue.BRMQ_MAIN];
    const background = this._threadQueues[BlueResManQueue.BRMQ_BACKGROUND];
    const timeInUpdate = prepareResult.elapsed / 1000;
    this.preparesHandledLastTick = prepareResult.processed;
    this.preparesHandledTotal += this.preparesHandledLastTick;
    if (this.preparesHandledLastTick > this.preparesHandledPerTickMax) this.preparesHandledPerTickMax = this.preparesHandledLastTick;
    if (timeInUpdate > this.mainThreadMaxTime) this.mainThreadMaxTime = timeInUpdate;

    this.pendingPrepares = main.GetSize();
    this.pendingLoads = background.GetSize();

    this.prepareQueueTimeMax = main.GetTimeInQueueMax();
    this.prepareQueueTimeAverage = main.GetTimeInQueueAverage();

    this.loadQueueTimeMax = background.GetTimeInQueueMax();
    this.loadQueueTimeAverage = background.GetTimeInQueueAverage();

    // BlueResMan.cpp:486-487.
    resManPendingLoads.Set(this.pendingLoads);
    resManPendingPrepares.Set(this.pendingPrepares);

    // Ours, beside Carbon's.
    resManPreparesHandled.Add(this.preparesHandledLastTick);
    resManPrepareTime.Add__double(timeInUpdate);
    resManPendingWorkers.Set(this.GetPendingWorkers());
    resManResourcesHeld.Set(this.motherLode.GetCount());
  }

  /**
   * `ResetQueueStats` (BlueResMan.cpp:500-504): resets the background and main queues' wait statistics.
   *
   * @implemented
   * @returns {void}
   */
  ResetQueueStats()
  {
    this._threadQueues[BlueResManQueue.BRMQ_BACKGROUND].ResetQueueStats();
    this._threadQueues[BlueResManQueue.BRMQ_MAIN].ResetQueueStats();
  }

  /**
   * `SetLoadingThreadPriority` (BlueResMan.cpp:516-519): sets the background queue's priority.
   *
   * @implemented
   * @param {number} prio Positive for higher than normal, negative for lower.
   * @returns {void}
   */
  SetLoadingThreadPriority(prio)
  {
    this._threadQueues[BlueResManQueue.BRMQ_BACKGROUND].SetPriority(prio);
  }

  /**
   * `SetLoadingThreadCount` (BlueResMan.cpp:521-529) - how many loads the
   * background queue runs at once, at least one.
   *
   * @adapted Carbon stops the queue's threads, sets the count and runs them
   *   again. Our background queue is not threaded; its slots are async, so the
   *   count applies to the next loads without a stop, and the queue is pumped
   *   in case the count rose.
   * @param {number} n The count; below 1 becomes 1.
   */
  SetLoadingThreadCount(n) {
    if (n < 1) n = 1;
    this._loadingThreadCount = n;
    this._threadQueues[BlueResManQueue.BRMQ_BACKGROUND].SetThreadCount(n);
    this.ScheduleBackgroundQueue();
  }

  /**
   * One queue's counts and waiting times, for diagnostics panels.
   *
   * Ours: Carbon exposes the same figures as members filled by `Update`
   * (BlueResMan_Blue.cpp:154-230); this reads them from the queue now, plus
   * the running count (`BlueCallbackMan.GetActiveCount`).
   *
   * @param {number} queue `BlueResManQueue`.
   * @returns {{pending: number, active: number, queued: number, paused: boolean, averageWait: number, maxWait: number}}
   *   Entries waiting or running, running, waiting, whether paused, and the waits in seconds.
   */
  GetQueueStats(queue) {
    const manager = this._threadQueues[queue];
    const pending = manager.GetSize();
    const active = manager.GetActiveCount();
    return {
      pending,
      active,
      queued: pending - active,
      paused: manager.IsPaused(),
      averageWait: manager.GetTimeInQueueAverage(),
      maxWait: manager.GetTimeInQueueMax()
    };
  }

  /**
   * Switches resource loading between normal and urgent concurrency policy for
   * the resource manager.
   *
   * @adapted returns the manager, where Carbon's returns nothing
   * @param {boolean} value Whether loads are urgent; the value is converted to a boolean.
   * @returns {BlueResMan} This manager.
   * @carbon
   */
  SetUrgentResourceLoads(value) {
    this.urgentResourceLoads = Boolean(value);
    return this;
  }

  /**
   * Reports whether urgent resource-load scheduling is active for the resource
   * manager.
   *
   * @implemented
   * @returns {boolean} The value last set by `SetUrgentResourceLoads`.
   * @carbon
   */
  IsUrgentResourceLoads() {
    return this.urgentResourceLoads;
  }

  /**
   * `IsOnMainThread` (BlueResMan.cpp:328) - whether the caller is on the thread
   * that ticks the main queue.
   *
   * @adapted Carbon compares thread ids. Here the manager lives only on the
   *   page's main thread and workers hold no manager, so any caller is on it.
   * @returns {boolean} True.
   * @carbon
   */
  IsOnMainThread() {
    return true;
  }

  /**
   * `SaveObject` (BlueResMan.cpp:886-890) - writes an object to a black or
   * red file, through `SaveObjectW`.
   *
   * @implemented
   * @param {object} object The object.
   * @param {string} path File path.
   * @returns {Promise<boolean>} As `SaveObjectW`.
   * @carbon
   */
  SaveObject(object, path) {
    // Carbon (BlueResMan.cpp:886-890): widens the name and calls SaveObjectW; a JS string is both.
    return this.SaveObjectW(object, path);
  }

  /**
   * `SaveObjectW` (BlueResMan.cpp:892-920) - writes an object to a file: a name ending in `.black` with the Black
   * writer, any other with the YAML writer, each through its `WriteObjectToFile`. A missing name, or one with no
   * extension, is reported through `SetError` and writes nothing.
   *
   * @adapted asynchronous, as the writers' `WriteObjectToFile` is: the file goes to Blue's outputs
   * @param {object} object The object.
   * @param {string|null} path File path.
   * @returns {Promise<boolean>} Whether the writer succeeded.
   * @carbon
   */
  async SaveObjectW(object, path) {
    if (path === null) {
      blueService.os.SetError(BLUEERROR.BEDEF, null, "%s: missing filename", "BlueResMan::SaveObjectW");
      return false;
    }

    const dot = path.lastIndexOf(".");
    if (dot === -1) {
      blueService.os.SetError(BLUEERROR.BEDEF, null, "%s: invalid filename, missing extension (\"%ls\")", "BlueResMan::SaveObjectW", path);
      return false;
    }

    const writer = createInstance(path.slice(dot) === ".black" ? "BlackWriter" : "YamlWriter");
    const result = await writer.WriteObjectToFile(object, path);
    return result === null;
  }

  /**
   * Carbon `PySaveObjectToYamlString` (BlueResMan_Blue.cpp:51-81), exposed as SaveObjectToYamlString: the object
   * written as YAML text, the contents of the .red file SaveObject writes. Python's argument check is left out.
   *
   * @implemented
   * @param {object} obj The object.
   * @returns {string} The text.
   */
  SaveObjectToYamlString(obj)
  {
    return createInstance("YamlWriter").WriteObjectToString(obj);
  }

  /**
   * Carbon `LoadObjectWithoutInitializeFromScript` (BlueResMan.cpp:1010-1014), exposed as
   * LoadObjectWithoutInitialize: LoadObject with `LDOBJ_DONT_INITIALIZE`.
   *
   * @implemented
   * @param {string} path Resource path.
   * @returns {Promise<?object>} The object, or null.
   */
  LoadObjectWithoutInitialize(path)
  {
    return this.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE);
  }

  /**
   * Carbon `PyLoadObjectFromYamlString` (BlueResMan.cpp:845-883), exposed as LoadObjectFromYamlString: the object
   * the YAML text describes, read from a memory stream, or null. Python's argument check is left out.
   *
   * @implemented
   * @param {string} yaml YAML text.
   * @returns {?object} The object, or null.
   */
  LoadObjectFromYamlString(yaml)
  {
    return createInstance("YamlReader").ReadFromStream(new TextEncoder().encode(yaml));
  }

  /**
   * `ReserveBackgroundLoadMemory` (BlueResMan.cpp:402-419): adds the size to the memory in use.
   *
   * @adapted the budget limits nothing until the scheduler manages it: no wait while over budget, so no timeout that warns and adds nothing
   * @param {number} size Bytes to reserve.
   * @returns {void}
   * @carbon
   */
  ReserveBackgroundLoadMemory(size)
  {
    this.backgroundLoadMemoryInUse += size;
  }

  /**
   * `ReleaseBackgroundLoadMemory` (BlueResMan.cpp:421-433): takes the size off the memory in use, or sets it to 0 when
   * the size is larger, as the bookkeeping must then be off.
   *
   * @implemented
   * @param {number} size Bytes to release.
   * @returns {void}
   * @carbon
   */
  ReleaseBackgroundLoadMemory(size)
  {
    if (this.backgroundLoadMemoryInUse < size)
    {
      this.backgroundLoadMemoryInUse = 0;
    }
    else
    {
      this.backgroundLoadMemoryInUse -= size;
    }
  }

  /**
   * Reports whether any resource load or preparation remains pending for the
   * resource manager.
   *
   * @returns {boolean} Whether pending loads, prepares and worker jobs add up to more than zero.
   */
  IsLoading() {
    return this.GetPendingLoads() + this.GetPendingPrepares() + this.GetPendingWorkers() > 0;
  }

  /**
   * Runs the main queue within `mainThreadTimeSlice` and records its statistics, as Carbon's does, after pumping the
   * background queue. The byte caches' housekeeping, the inactivity sweep and the file watch are the scheduler's to
   * run (`CjsBlueScheduler.RunWalks`), and settings apply through their setters when written.
   *
   * @adapted also pumps the background queue, as JavaScript has no loader thread, which is where Carbon's background loading runs; returns whether queue work ran
   * @returns {boolean} Whether background or main-queue work ran.
   * @carbon
   */
  Update() {
    // BLUE_STATS_ZONE (BlueResMan.cpp:442).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlueResMan::Update");

    // One clock read per tick: every plain KeepAlive() until the next update
    // renews with this time (BlueAsyncRes.KeepAlive).
    this.activityTime = this.motherLode.GetActivityTime();
    const loaded = this.PumpBackgroundQueue();
    const prepareResult = this._RunMainThreadQueue();
    this._UpdateStatistics(prepareResult);
    TelemetryZone.end(zone);
    return loaded || prepareResult.processed > 0;
  }

  /**
   * Runs both byte caches' housekeeping once: `motherLode`'s and `loadObjectCache`'s `OnTick`, as Carbon's
   * MotherLode housekeeps on its own tick (MotherLode.cpp:320-323). The scheduler runs it each frame.
   *
   * @returns {void}
   */
  HousekeepCaches()
  {
    this.motherLode.OnTick(0, 0, null);
    this.loadObjectCache.OnTick(0, 0, null);
  }

  /**
   * The per-frame tick from `blue.os`, as Carbon's is: `BlueResMan::OnTick`
   * is `Update()` (BlueResMan.cpp:435-438), and the manager registers for it
   * (`BeOS->RegisterForTicks`, BlueResMan.cpp:114). The byte caches' housekeeping
   * runs from the scheduler (`HousekeepCaches`), as Carbon's MotherLode housekeeps
   * on its own tick.
   *
   * The fourth argument selects retention time without changing native clocks.
   *
   * @implemented
   * @param {number} _realTime Real time.
   * @param {number} _simTime Simulation time.
   * @param {*} _cookie Registration cookie.
   * @param {number} [activeTime] Our optional active-frame Blue ticks; omitted freezes retention.
   */
  OnTick(_realTime, _simTime, _cookie, activeTime = undefined)
  {
    if (activeTime !== undefined)
    {
      this._activeTime = activeTime / 10000;
    }

    this.Update();
  }

  /**
   * `Wait` (BlueResMan.cpp:936-983) - returns once both queues are empty:
   * `GetPendingLoads() + GetPendingPrepares()` is zero. Without Stackless,
   * Carbon runs `Update()` until then (`:971-977`), so it also waits for work
   * queued after the call, such as the textures a ship requests while it
   * loads. A failed or cancelled entry has left its queue, so it counts as
   * done.
   *
   * @adapted Carbon blocks; here each pass pumps both queues as `Update` does
   *   (its statistics included). When both queues look empty, even at entry,
   *   give chained handlers a host turn to publish work. A custom yield runs
   *   first and may complete immediately. Paused queues stay paused, and
   *   `Wait` waits for them. With `pump: false` it only checks the count between
   *   yields, leaving the pumping to whoever ticks the manager.
   * @param {CjsResManWaitOptions} [options={}] Pumping and cooperative-yield controls.
   * @returns {Promise<BlueResMan>} This manager, once both queues are empty.
   * @throws {TypeError} If options, `pump`, or `yield` are invalid.
   * @throws {Error} If a queue pump or custom yield callback itself fails.
   * @carbon
   */
  async Wait(options = {})
  {
    // BLUE_STATS_ZONE (BlueResMan.cpp:938).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlueResMan::Wait");
    try
    {
      if (!options || typeof options !== "object" || Array.isArray(options))
      {
        throw new TypeError("BlueResMan.Wait options must be an object.");
      }
      if (options.pump !== undefined && typeof options.pump !== "boolean")
      {
        throw new TypeError("BlueResMan.Wait pump must be a boolean when supplied.");
      }
      if (options.yield !== undefined && typeof options.yield !== "function")
      {
        throw new TypeError("BlueResMan.Wait yield must be a function when supplied.");
      }

      const yieldQueue = options.yield || BlueResMan._defaultQueueYield;
      for (;;)
      {
        if (this.GetPendingLoads() + this.GetPendingPrepares() === 0)
        {
          // A custom yield can resume before the next LoadObject in a chain of async helpers.
          await yieldQueue();
          if (yieldQueue !== BlueResMan._defaultQueueYield) await BlueResMan._defaultQueueYield();
          if (this.GetPendingLoads() + this.GetPendingPrepares() === 0) return this;
        }
        if (options.pump !== false)
        {
          this.PumpBackgroundQueue();
          this._UpdateStatistics(this._RunMainThreadQueue());
        }
        await yieldQueue();
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * `WaitUrgent` (BlueResMan.cpp:985-1001): settles once the urgent loads and
   * reloads pending at the call have finished.
   *
   * @adapted Carbon sends a marker flagged `BCBF_FENCE | BCBF_URGENT` through the
   *   background queue and then the main queue. That works because Carbon queues a
   *   resource's prepare as one main-queue entry before its load entry finishes
   *   (BlueAsyncRes.cpp:108-120). Ours queues the prepare in stages after the load
   *   settles, so a marker could pass between them; the urgent operations pending
   *   at the call are awaited instead.
   * @returns {Promise<BlueResMan>} This manager, once those operations have settled.
   * @carbon
   */
  async WaitUrgent()
  {
    await Promise.allSettled([ ...this._urgentOperations ]);
    return this;
  }

  /**
   * Keeps an urgent load or reload for `WaitUrgent` while it is pending.
   * The operation is forgotten once it settles.
   *
   * @param {Promise<*>} operation The pending load or reload.
   */
  _TrackUrgentOperation(operation)
  {
    this._urgentOperations.add(operation);
    const forget = () => this._urgentOperations.delete(operation);
    operation.then(forget, forget);
  }

  /**
   * Schedules a background pump on a microtask, when entries are waiting and
   * the queue is not paused.
   *
   * Ours: the stand-in for Carbon's background threads waking on their
   * semaphore (see `_threadQueues`).
   *
   * @returns {BlueResMan} This resource manager.
   */
  ScheduleBackgroundQueue() {
    const background = this._threadQueues[BlueResManQueue.BRMQ_BACKGROUND];
    if (this._backgroundPumpScheduled || background.IsPaused() || background.GetSize() === background.GetActiveCount()) return this;
    this._backgroundPumpScheduled = true;
    Promise.resolve().then(() => {
      this._backgroundPumpScheduled = false;
      this.PumpBackgroundQueue();
    });
    return this;
  }

  /**
   * Registers the configured routes except those whose reader is absent.
   * @adapted Browser hosts select the extensions Carbon registers at build time.
   * @param {Object<string, Function|null>} [extensions={}] Resource classes by extension.
   * @param {string[]} [excluded=[]] Extensions without a reader in this configuration.
   */
  RegisterExtensions(extensions = {}, excluded = [])
  {
    for (const [ extension, Handler ] of Object.entries(extensions))
    {
      if (Handler !== null && !excluded.includes(extension)) this.RegisterExtension(extension, Handler);
    }
  }

  /**
   * Maps an extension (plus suffix) to the class that loads it, as `BLUE_REGISTER_RESOURCE_EXTENSION` fills
   * Carbon's factory table (BlueResMan.cpp:45-67). A resource class reads its own bytes in `_DoLoad`, as Carbon's
   * DoLoad does (TriTextureRes.cpp:575-645); an object class (`CjsLoadingObject`) reads through its own table.
   *
   * Re-registration replaces the route for future uncached handles; existing handles keep the route they were made
   * with.
   *
   * @adapted the table also holds object classes, as ours routes LoadObject by extension
   * @param {string} extension Input extension with or without a leading dot.
   * @param {Function} Handler The resource or object class.
   * @returns {BlueResMan} This resource manager.
   * @throws {TypeError} If the extension is empty.
   */
  RegisterExtension(extension, Handler)
  {
    const ext = normalizeResourceExtension(extension);
    if (!ext)
    {
      throw new TypeError("BlueResMan.RegisterExtension requires an extension.");
    }
    this._extensionRoutes.set(ext, { extension: ext, Handler });
    return this;
  }

  /**
   * Return the current immutable explicit route for one extension.
   *
   * @param {string} extension Input extension with or without a leading dot.
   * @returns {object|null} Captured route descriptor, or `null`.
   */
  GetExtensionRoute(extension)
  {
    return this._extensionRoutes.get(normalizeResourceExtension(extension)) || null;
  }

  /**
   * Registers dynamic resources by name.
   * @adapted A host may supply a ready constructor or a class that needs this resource manager.
   * @param {Object<string, Function|object|null>} [constructors={}] Dynamic resource constructors.
   */
  RegisterResourceConstructors(constructors = {})
  {
    for (const [ name, value ] of Object.entries(constructors))
    {
      if (value !== null) this.RegisterResourceConstructor(name, typeof value === "function" ? new value(this) : value);
    }
  }

  /**
   * Registers the constructor that builds `dynamic:/<name>/<query>` resources
   * (BlueResMan.cpp:297-306). The name is lowercased, as Carbon's is; the
   * constructor's `GetResource(query)` returns a resource for that query.
   *
   * @adapted throws on an empty name and returns the manager, where Carbon's takes any name and returns nothing
   * @param {string} name Name following `dynamic:/`.
   * @param {IBlueDynamicResourceConstructor} constructor Resource constructor.
   * @returns {BlueResMan} This resource manager.
   * @throws {TypeError} If the name is empty.
   * @carbon
   */
  RegisterResourceConstructor(name, constructor)
  {
    const key = String(name ?? "").toLowerCase();
    if (!key)
    {
      throw new TypeError("BlueResMan.RegisterResourceConstructor requires a name.");
    }
    this._dynamicConstructors.set(key, constructor);
    return this;
  }

  /**
   * Registers a script callable as the constructor for `dynamic:/<name>` paths, wrapped in a
   * BluePythonDynamicResourceConstructor (BlueResMan.cpp:308-311).
   *
   * @implemented
   * @param {string} name Name following `dynamic:/`.
   * @param {import("../exposure/BlueScriptCallback.js").BlueScriptCallback|Function} constructor The callable, given the query, answering the resource.
   * @returns {void}
   * @carbon
   */
  RegisterScriptResourceConstructor(name, constructor)
  {
    this.RegisterResourceConstructor(name, BluePythonDynamicResourceConstructor.create__Callable(constructor));
  }

  /**
   * Removes a dynamic resource constructor (BlueResMan.cpp:313-326).
   *
   * @adapted returns the manager, where Carbon's returns nothing
   * @param {string} name Name following `dynamic:/`.
   * @returns {BlueResMan} This resource manager.
   * @carbon
   */
  UnregisterResourceConstructor(name)
  {
    this._dynamicConstructors.delete(String(name ?? "").toLowerCase());
    return this;
  }

  /**
   * Return the cached resource selected by source path and Carbon's ex suffix.
   * A new handle is initialized before insertion. Cache hits renew its activity;
   * reload: true explicitly restarts that same handle, releasing its consumers'
   * derived data before loading. Await Ready(resource) for completion. Failure
   * remains prepared but not good until another explicit reload.
   *
   * @adapted JavaScript constructors represent interface identities; the result is
   *   the resource or null rather than a boolean and an output pointer.
   *   Only a Res class registered for the extension (plus `ex`) is served; for
   *   anything else - an object file, plain data - it logs "No factory found for
   *   extension" and returns null, as Carbon's does (BlueResMan.cpp:267-274).
   *   A path that ends in a dot logs "Must have an extension to map to a
   *   factory" instead (:253-258).
   * @param {string} path Carbon-style source resource path.
   * @param {object} [options={}] Factory suffix, source provenance and explicit reload settings.
   * @param {string} [options.ex=""] Carbon factory suffix, appended to the source extension.
   * @param {Function} [options.iid=IBlueResource] Carbon interface identity, checked after factory selection.
   * @param {IBlueResManNotifications|null} [notifications=null] Carbon's
   *   `IBlueResManNotifications* notifications = nullptr` (IBlueResMan.h:50):
   *   told, during this call, whether the resource came from the cache or was
   *   newly created.
   * Carbon: BlueResMan::GetResourceW/GetResourceHelper (blue/src/BlueResMan.cpp:144-291).
   * @returns {BlueAsyncRes|null} Cached or newly initialized handle, or null for an empty path or an unsupported
   *   factory/interface.
   * @throws {TypeError} If the identity settings or resource constructor are invalid.
   * @throws {Error} If MotherLode is inactive or displaced-resource cleanup fails.
   * @carbon
   */
  GetResource(path, options = {}, notifications = null) {
    // BLUE_STATS_ZONE (BlueResMan.cpp:146).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlueResMan::GetResourceW");
    const resource = this._GetResourceHelper(path, options, notifications);
    // Carbon: BlueResMan::GetResourceW (blue/src/BlueResMan.cpp:144-164).
    // The requested interface validates the selected resource; it never selects
    // another factory or changes MotherLode identity.
    const result = resource ? IRoot.prototype.QueryInterface.call(resource, options.iid || IBlueResource, BEQI_SILENT) : null;
    TelemetryZone.end(zone);
    return result;
  }

  /**
   * `GetResourceW` (BlueResMan.cpp:144-161) - `GetResource` for a
   * wide-character path.
   *
   * @adapted a JS string is both kinds, so this calls `GetResource`, where Carbon's `GetResource` widens and calls this; the result is the resource or null, as `GetResource`
   * @param {string} path Carbon-style source resource path.
   * @param {object} [options={}] As `GetResource`.
   * @param {IBlueResManNotifications|null} [notifications=null] As `GetResource`.
   * @returns {BlueAsyncRes} As `GetResource`.
   * @carbon
   */
  GetResourceW(path, options = {}, notifications = null) {
    // BLUE_STATS_ZONE (BlueResMan.cpp:133).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlueResMan::GetResource");
    // Carbon (BlueResMan.cpp:131-142): GetResource widens its strings and calls GetResourceW; a JS string is both.
    const resource = this.GetResource(path, options, notifications);
    TelemetryZone.end(zone);
    return resource;
  }

  /**
   * Resolve extension plus ex to its Res class, initialize, then insert as
   * Carbon does. Object loads have their own path (`_GetLoadingObject`).
   *
   * @implemented
   * @param {string} path
   * @param {object} [options={}]
   * @param {IBlueResManNotifications|null} [notifications=null]
   * @returns {BlueAsyncRes|null}
   */
  _GetResourceHelper(path, options = {}, notifications = null)
  {
    // BLUE_STATS_ZONE (BlueResMan.cpp:169).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlueResMan::GetResourceHelper");
    try
    {
      // Carbon answers no resource for an empty path (BlueResMan.cpp:171-174).
      if (path === "") return null;
      resManGetResourceCalls.Inc();
      const key = normalizeResourcePath(path);
      const ex = this.GetResourceVariant(options);
      const cacheKey = getMotherLodeKey(key, ex);
      const existing = this.motherLode.Lookup(cacheKey);
      if (existing)
      {
        this.motherLode.KeepAlive(cacheKey);
        // Carbon (BlueResMan.cpp:189-211): LOOKUP_CACHED and LOOKUP_SUCCESS both
        // report the hit; our Lookup does not tell them apart.
        if (notifications) notifications.OnResourceFromCache(existing);
        if (options.reload === true)
        {
          existing._request = BlueResMan._mergeResourceLoaderOptions(existing._request, options);

          existing.Reload();
        }
        return existing;
      }
      if (BlueResMan._isDynamicResourcePath(key)) return this._CreateDynamicResource(key, cacheKey, notifications);

      // Carbon: with no dot at all the whole path is the extension, so only a path ending in a dot has none (BlueResMan.cpp:247-258).
      if (!options.ext && /^[^?]*\.(\?|$)/u.test(key))
      {
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "Must have an extension to map to a factory (%s, %s)", path, ex);
        return null;
      }

      const ext = normalizeResourceExtension((options.ext || getResourceExtension(key)) + ex);
      const route = this.GetExtensionRoute(ext);
      if (route === null || route.Handler === CjsLoadingObject)
      {
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "No factory found for extension (%s, %s)", path, ex);
        return null;
      }
      const resource = this.CreateResource(route.Handler, key, ex, options, route, notifications);
      this.motherLode.Insert(cacheKey, resource);
      this._LogResourceEvent(resource, "requested", "Requested %s", path);
      const operation = this._GetResourceLoad(resource);
      if (operation && !operation.locked)
      {
        this.LockResource(resource);
        operation.locked = true;
      }
      this.motherLode.KeepAlive(cacheKey);
      return resource;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Resolve one object outcome for a canonical resource identity. For a
   * registered object builder this is Carbon's `BlueResMan::LoadObject`
   * (blue/src/BlueResMan.cpp:654): the parsed file is cached (`m_loadObjectCache`,
   * one IBlueObjectBuilder per file, :722-773) and every call builds a new
   * object from it (:785). Concurrent callers share one read. A call that finds
   * the builder builds from it without reading and renews it; once the cache has
   * dropped it, the next call reads the file again.
   * `sourceRevision` selects read-cache provenance but does not replace a
   * cached builder by itself—use one-shot `reload: true` to read the file again.
   *
   * This is Carbon's `const char*` overload (BlueResMan.h:82); the
   * `const wchar_t*` one (BlueResMan.h:83) is `LoadObject__WChars`, which
   * differs only in string encoding, which JavaScript strings do not have.
   *
   * @adapted Carbon's LoadObject yields its Stackless tasklet while it reads and builds
   * (`GetFileContentsWithYield`, `CreateObjectWithYield`, BlueResMan.cpp:754,786), so its caller
   * sees a plain return while the program keeps running. A browser cannot block on a read, and
   * `await` suspends only the function it is written in, so this returns a promise and every
   * caller that wants the object awaits it in turn; a caller cannot be made synchronous.
   *
   * `init` is Carbon's: it controls whether `IInitialize::Initialize` is called on the built objects
   * (IBlueResMan.h:98; BlueResMan.cpp:777-781). It belongs to this call: callers sharing one load each
   * build with their own.
   *
   * @param {string} path Carbon-style source resource path.
   * @param {number} [init=LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE] Carbon's `Be::LOADOBJECT_INIT_FLAG`.
   * @param {object} [options={}] Identity, source, format, loader, and queue options (ours, after Carbon's).
   * @returns {Promise<*>} In-flight, resident, or reconstructed object outcome.
   * @throws {TypeError|Error} If path, identity, source, format, or conversion configuration is invalid.
   * @carbon
   */
  LoadObject(path, init = LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE, options = {})
  {
    // BLUE_STATS_SCOPED_TIME (BlueResMan.cpp:656): the time in this call. Carbon's call loads; ours starts the load
    // and returns a promise, so the time is the call's, not the load's.
    const stopwatchStart = CcpStatisticsStopwatch.begin();
    try
    {
      resManLoadObjectCalls.Inc();
      // Carbon (BlueResMan.cpp:659-666): an empty path, a null one included (BlueFileUtil.cpp:27-31), is logged and
      // answers null.
      if (path === "" || path === null || path === undefined)
      {
        CcpLog.CCP_LOGERR_CH(s_ch, "LoadObject called with an empty path");
        return Promise.resolve(null);
      }
      return this._LoadObject(path, options, init);
    }
    finally
    {
      CcpStatisticsStopwatch.end(resManLoadObject, stopwatchStart);
    }
  }

  /**
   * `LoadObject( const wchar_t* name, ... )` (BlueResMan.cpp:654) -
   * `LoadObject` for a wide-character path.
   *
   * @adapted Forwards to LoadObject, the reverse of Carbon's direction: a JavaScript string has no encoding.
   * @param {string} path Carbon-style source resource path.
   * @param {number} [init=LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE] As `LoadObject`.
   * @param {object} [options={}] As `LoadObject`.
   * @returns {Promise<*>} As `LoadObject`.
   * @carbon
   */
  LoadObject__WChars(path, init = LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE, options = {})
  {
    // Carbon (BlueResMan.cpp:548-552): the const char* overload widens and calls this one; a JS string is both.
    return this.LoadObject(path, init, options);
  }

  /**
   * Load shared source data, then build a fresh object for this caller only. A file that cannot be read is
   * logged and answers null, as Carbon's LoadObject does (BlueResMan.cpp:754-759), and so is a file no reader
   * can read (GetReaderForStream logs it and leaves the builder null, :762-768); a stream that gives no builder
   * answers null (:766-769).
   *
   * Once a file is read its builder is the cache entry, as Carbon inserts it (BlueResMan.cpp:770-773), so a later
   * call builds from it without reading the file again.
   *
   * @adapted the read and the reader run inside the resource load, so a file that cannot be read, or a reader that cannot read it (an IRootReaderException), rejects the load, which is logged here.
   * @param {string} path Carbon-style resource path.
   * @param {object} options Source and reader options.
   * @param {number} [init=LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE] This caller's `Be::LOADOBJECT_INIT_FLAG`.
   * @returns {Promise<*>} The caller's new object; null for a file that cannot be read.
   */
  async _LoadObject(path, options, init = LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE)
  {
    const entry = this._GetLoadingObject(path, options);
    if (!this._objectLoads.has(entry))
    {
      const flags = this.IsUrgentResourceLoads() ? IBlueCallbackMan.BCBF_URGENT : IBlueCallbackMan.BCBF_NONE;
      return this._QueueObjectBuild(entry, path, init, flags);
    }

    // Carbon caches a builder only after its file was read and gave one (BlueResMan.cpp:749-776), so a failed call
    // leaves nothing cached and the next call reads the file again.
    const cacheKey = getMotherLodeKey(entry.GetPath(), entry.GetExt());
    let builder;
    try
    {
      builder = await this.Ready(entry);
    }
    catch (error)
    {
      // Carbon's LoadObject logs a file it cannot read and returns null (BlueResMan.cpp:754-759), whatever the read's
      // failure. A file no reader reads is logged by GetReaderForStream and answers null the same way (:762-768,
      // 817-819, 836-838).
      CcpLog.CCP_LOGERR_CH(s_ch, "%s", error.message);
      if (this.loadObjectCache.Lookup(cacheKey) === entry) this.loadObjectCache.Delete(cacheKey);
      return null;
    }
    if (!this._IsObjectBuilderResource(entry)) return this._ObjectOutcome(entry, path, init);

    // Carbon (BlueResMan.cpp:766-769): a stream that gives no builder answers null.
    if (builder === null)
    {
      if (this.loadObjectCache.Lookup(cacheKey) === entry) this.loadObjectCache.Delete(cacheKey);
      return null;
    }

    // Carbon inserts the builder once its file is read (BlueResMan.cpp:770-773). The first caller to resume puts it
    // in the loading object's place; when it is idle, the cache keeps it at its size (MotherLode::WeakRefNotify).
    if (this.loadObjectCache.Lookup(cacheKey) === entry) this.loadObjectCache.Insert(cacheKey, builder);
    return this._QueueObjectBuild(builder, path, init, BlueResMan._urgentFlags(entry));
  }

  /**
   * LoadObject's lookup in `loadObjectCache` (BlueResMan.cpp:723-774): the
   * builder cached for path plus `ex`, or the loading object reading it, or a
   * new loading object for an object route - a registered object builder, or
   * an OBJECT-mode route - initialized and inserted. A registered object builder
   * answers for an extension that also has a resource factory. A reload reads
   * the file again, so a cached builder goes.
   *
   * Adapted: Carbon reads the file inside LoadObject, so its cache only ever
   * holds builders. Ours reads asynchronously, and while it does the entry is
   * the loading object, which callers asking meanwhile share.
   *
   * @param {string} path Carbon-style resource path.
   * @param {object} [options={}] Identity, source, format and reload options.
   * @returns {object} The cached IBlueObjectBuilder, or the loading object (a BlueAsyncRes).
   * @throws {TypeError} If the path is a resource or plain data, not an object.
   * @throws {Error} If no reader is registered for the extension.
   */
  _GetLoadingObject(path, options = {})
  {
    const key = normalizeResourcePath(path);
    const ex = this.GetResourceVariant(options);
    const cacheKey = getMotherLodeKey(key, ex);
    const found = { value: null };
    const lookup = this.loadObjectCache.Lookup__Result(cacheKey, found);
    const existing = found.value;
    if (existing && this._objectLoads.has(existing))
    {
      if (options.reload === true)
      {
        existing._request = BlueResMan._mergeResourceLoaderOptions(existing._request, options);
        existing.Reload();
      }
      return existing;
    }
    if (existing)
    {
      if (options.reload !== true)
      {
        // Carbon (BlueResMan.cpp:732-744): a builder found in the cache is a cache hit; one in use, a shared one.
        if (lookup === IMotherLode.LookupResult.LOOKUP_CACHED) resManLoadObjectCacheHit.Inc();
        else resManLoadObjectShared.Inc();
        return existing;
      }
      this.loadObjectCache.Delete(cacheKey);
    }

    if (BlueResMan._isDynamicResourcePath(key))
    {
      throw new TypeError(`BlueResMan.LoadObject: ${path} is a resource, not an object; get it with GetResource(path).`);
    }

    const ext = normalizeResourceExtension((options.ext || getResourceExtension(key)) + ex);
    const builds = !ex && CjsLoadingObject.isObjectBuilder(CjsLoadingObject.getObjectLoader(ext));
    let route = this.GetExtensionRoute(ext);
    // Carbon's LoadObject reads the file whatever resource factory its extension has (BlueResMan.cpp:748-764): a .ctr
    // is a TriTextureRes to GetResource and a Tr2TexturePipeline to LoadObject (TriTextureRes.cpp:54, :240).
    if (builds && route && route.Handler !== CjsLoadingObject) route = null;
    let Constructor = null;
    if (route)
    {
      if (route.Handler !== CjsLoadingObject)
      {
        throw new TypeError(`BlueResMan.LoadObject: ${path} is a resource, not an object; get it with GetResource(path).`);
      }
      Constructor = route.Handler;
    }
    else if (builds)
    {
      Constructor = CjsLoadingObject;
    }
    else if (CjsLoadingObject.getObjectLoader(ext))
    {
      this._RefusePlainObject(path);
    }
    else
    {
      throw new Error("No resource factory for " + path);
    }

    const resource = this.CreateResource(Constructor, key, ex, options, route);
    this._objectLoads.add(resource);
    this.loadObjectCache.Insert(cacheKey, resource);
    this._LogResourceEvent(resource, "requested", "Requested %s for LoadObject", path);
    const operation = this._GetResourceLoad(resource);
    if (operation && !operation.locked)
    {
      this.LockResource(resource);
      operation.locked = true;
    }
    this.loadObjectCache.KeepAlive(cacheKey);
    return resource;
  }

  /**
   * What a settled load hands one LoadObject caller: a new object built from
   * the builder the load kept. Plain values are refused: LoadObject returns
   * objects only (BlueResMan.cpp:725-786).
   *
   * @param {BlueAsyncRes} resource The loading object.
   * @param {string} path The requested path, for the message.
   * @param {number} [init=LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE] The caller's `Be::LOADOBJECT_INIT_FLAG`.
   * @returns {Promise<object|null>} The caller's object.
   * @throws {TypeError} When the load yielded plain values.
   */
  _ObjectOutcome(resource, path, init = LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE)
  {
    if (this._objectBuilders.has(resource)) return this._BuildObject(resource, init);
    return this._RefusePlainObject(path);
  }

  /**
   * The reader an object file is built from: a BlackReader when the stream has a valid Black header, otherwise a
   * YamlReader, each made through Blue's class factory and reading the file for caching, so every LoadObject builds
   * a new object from it. The reader follows the bytes, not the extension: a .red path normally arrives as compiled
   * Black, since the file system swaps .red for .black (BlueFileUtil.cpp:374-387).
   *
   * Carbon: BlueResMan::GetReaderForStream (blue/src/BlueResMan.cpp:796-842)
   *
   * @adapted the stream is the file's bytes, which both readers take as their stream, so it is not rewound between
   *   them. The reader is returned, not set through an out parameter. A reader that cannot read the file throws Carbon's
   *   "Error reading %S: %s" as an IRootReaderException, which LoadObject logs before it answers null
   *   (BlueResMan.cpp:765-768), as the read runs inside the resource load.
   * @param {string} filename The file's path.
   * @param {Uint8Array} sourceStream The file's bytes.
   * @returns {IRootReader} The reader, holding the file.
   * @throws {IRootReaderException} When the reader the bytes select cannot read them.
   */
  GetReaderForStream(filename, sourceStream)
  {
    const blackReader = createInstance("BlackReader");

    CcpLog.CCP_LOG_CH(s_ch, "Reading %S", filename);
    blackReader.SetFileName(filename);

    if (blackReader.IsHeaderValid(sourceStream))
    {
      if (!blackReader.ReadForCachingFromStream(sourceStream))
        throw new IRootReaderException(`Error reading ${filename}: ${blackReader.GetErrorMessage()}`);
      return blackReader;
    }

    const yamlReader = createInstance("YamlReader");
    yamlReader.SetFileName(filename);

    if (!yamlReader.ReadForCachingFromStream(sourceStream))
      throw new IRootReaderException(`Error reading ${filename}: ${yamlReader.GetErrorMessage()}`);
    return yamlReader;
  }

  /**
   * LoadObject builds from a registered object builder. Plain decoded values
   * are neither a resource nor an object; they are read directly.
   *
   * @implemented
   * @param {string} path The requested path.
   * @returns {never}
   * @throws {TypeError} Always.
   */
  _RefusePlainObject(path)
  {
    throw new TypeError(`BlueResMan.LoadObject: ${path} yields plain data, not an object; read it with ReadResource(path) and its format.`);
  }

  /**
   * Whether a resource loads through a registered object builder
   * (CjsLoadingObject.registerObjectBuilder) rather than a route or a plain loader.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Canonical resource.
   * @returns {boolean} True for a builder-loaded resource.
   */
  _IsObjectBuilderResource(resource)
  {
    return !this._resourceExtensionRoutes.has(resource)
      // Keep the explicit extension aligned with _GetResource and CjsLoadingObject's read.
      && CjsLoadingObject.isObjectBuilder(CjsLoadingObject.getObjectLoader(this._GetResourceRequest(resource).ext || getResourceExtension(resource.GetPath())));
  }

  /**
   * Fetches and hydrates an object graph without retaining a resource handle for
   * the resource manager.
   *
   * @param {string} path Carbon-style source resource path.
   * @param {object} [options={}] Identity, source, format, loader, and queue options, as `LoadObject` takes them.
   * @returns {Promise<*>} The object `LoadObject` builds with `LDOBJ_INITIALIZE`.
   */
  FetchObject(path, options = {})
  {
    return this.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE, options);
  }

  /**
   * Reload the internal builder in place and return a fresh graph.
   *
   * @implemented
   * @param {string} path Carbon-style resource path.
   * @param {object} [options={}] Extension suffix, source and read options.
   * @returns {Promise<*>} The requested graph or resource after the same-handle load settles.
   */
  ReloadObject(path, options = {})
  {
    return this.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE, { ...options, reload: true });
  }

  /**
   * Await the same resource handle returned by GetResource.
   *
   * @implemented
   * @param {string} path Carbon-style resource path.
   * @param {object} [options={}] Extension suffix, source and read options.
   * @returns {Promise<*>} The requested graph or resource after the same-handle load settles.
   */
  async FetchResource(path, options = {})
  {
    const resource = this.GetResource(path, options);
    if (!resource) throw new Error("No resource factory for " + path);
    await this.Ready(resource);
    return resource;
  }

  /**
   * Reload the existing handle in place, as BlueAsyncRes::Reload does.
   *
   * @implemented
   * @param {string} path Carbon-style resource path.
   * @param {object} [options={}] Extension suffix, source and read options.
   * @returns {Promise<*>} The requested graph or resource after the same-handle load settles.
   */
  ReloadResource(path, options = {})
  {
    return this.FetchResource(path, { ...options, reload: true });
  }

  /**
   * Fetches what a path is: an object (a route or builder that yields one,
   * through FetchObject) or otherwise its resource (FetchResource), whose
   * payload holds decoded values.
   *
   * @implemented
   * @param {string} path Carbon-style resource path.
   * @param {object} [options={}] Extension suffix, source and read options.
   * @returns {Promise<*>} The requested graph or resource after the same-handle load settles.
   */
  Fetch(path, options = {})
  {
    if (options.resource === true)
    {
      return this.FetchResource(path, options);
    }

    const normalizedPath = normalizeResourcePath(path);
    const variant = this.GetResourceVariant(options);
    const cacheKey = getMotherLodeKey(normalizedPath, variant);
    if (this.loadObjectCache.Lookup(cacheKey)) return this.FetchObject(path, options);
    const existing = this.motherLode.Lookup(cacheKey);
    const ext = normalizeResourceExtension(
      (options.ext || getResourceExtension(normalizedPath)) + (options.ex ?? "")
    );
    const route = existing
      ? this._resourceExtensionRoutes.get(existing) || null
      : this.GetExtensionRoute(ext);
    const buildsObjects = route
      ? route.Handler === CjsLoadingObject
      : CjsLoadingObject.isObjectBuilder(CjsLoadingObject.getObjectLoader(ext));
    return buildsObjects ? this.FetchObject(path, options) : this.FetchResource(path, options);
  }

  /**
   * Keeps a loading object's read result as its payload. A builder's result is recorded as the resource's builder,
   * so each LoadObject caller builds its own object from it (BlueResMan.cpp:723-786); any other result is kept as it
   * is, and LoadObject refuses it.
   *
   * @implemented
   * @param {BlueAsyncRes} resource The loading object.
   * @param {*} values The read result.
   * @param {boolean} builds Whether the reader was an object builder.
   * @returns {void}
   */
  _RecordObjectBuilder(resource, values, builds)
  {
    this._objectBuilders.delete(resource);
    // An IBlueObjectBuilder: the builder is what is published and kept as
    // the payload. Objects are built in LoadObject, one per caller, the
    // loading caller included - the load may have been started by the
    // resource's own object loader, whose result nobody receives.
    if (builds) this._objectBuilders.add(resource);
    this._GetResourceRecord(resource).payload = values;
  }

  /**
   * @adapted JavaScript resumes readers on MAIN. Mark and count each queued step separately from prepares (BlueResMan.cpp:464,785).
   * @param {Function} step The build's next step.
   * @param {object} builder Cached object reader.
   * @param {number} flags The caller's priority, or none while waiting.
   * @returns {void}
   */
  _EnqueueObjectStep(step, builder, flags)
  {
    step.queuedObjectStep = true;
    ++this._queuedObjectSteps;
    this.AddToQueue(BlueResManQueue.BRMQ_MAIN, step, builder, flags);
  }

  /**
   * LoadObject starts CreateObjectWithYield as soon as it has a builder (BlueResMan.cpp:722-786).
   * A reader yields when it spends its loadObjectTimeSlice or waits for another build on the
   * same reader (BlackReader.cpp:236-275). Once the MAIN slice is spent, new builds also start on MAIN.
   * Each resumes behind work queued meanwhile with the caller's flags, or none while waiting.
   *
   * The promise is the object path's own, LoadObject's stand-in for Carbon's
   * Stackless yield (see `LoadObject`); the queue entries carry none. It
   * settles when the build ends. An entry still queued when `Clear` runs
   * stays queued, as Carbon's queues have no clear, and builds from the builder
   * it holds, as Carbon's LoadObject holds its own.
   *
   * A builder that creates no object is logged with its GetErrorMessage, and
   * the caller receives null (BlueResMan.cpp:788-793).
   *
   * A call made by the step of this builder's own build, an object whose
   * Initialize loads its own file, gets null and is logged, as Carbon's reader
   * refuses the tasklet whose build it is running (BlackReader.cpp:258-262,
   * YamlReader.cpp:285-289); the running step stands for that tasklet.
   *
   * @adapted MAIN also resumes JavaScript generators when their first step or a continuation has to wait.
   * @param {object} builder The IBlueObjectBuilder: the cached one, or the one this call's load read.
   * @param {string} path The requested path, for the message.
   * @param {number} init This caller's `Be::LOADOBJECT_INIT_FLAG`.
   * @param {number} flags The queue entry's `IBlueCallbackMan` flags: `BCBF_URGENT` for an urgent load.
   * @returns {Promise<object|null>} This caller's new object, or null.
   */
  _QueueObjectBuild(builder, path, init, flags)
  {
    if (this._stepBuilders.has(builder))
    {
      CcpLog.CCP_LOGERR("Object from '%S' references itself!", path);
      return Promise.resolve(null);
    }

    return new Promise((resolve, reject) =>
    {
      let build = null;
      const step = queued =>
      {
        if (step.queuedObjectStep) --this._queuedObjectSteps;
        try
        {
          let next;
          this._stepBuilders.add(queued);
          try
          {
            // Fix (BlueResMan.cpp:777-786; Carbon known defect CE-486): this caller's flags go in before every step.
            this._PrepareBuilder(queued, init);
            if (build === null) build = queued.CreateObjectWithYield(0, null);
            next = build.next();
          }
          finally
          {
            this._stepBuilders.delete(queued);
          }
          if (!next.done)
          {
            // A build that yields goes on behind what was queued meanwhile, keeping the caller's priority. One that
            // waits for another build of the same reader yields true and has none, as Carbon's waiting tasklets have
            // none, so an urgent build waiting for a regular one never shuts it out.
            const waiting = next.value === true;
            this._EnqueueObjectStep(step, queued, waiting ? IBlueCallbackMan.BCBF_NONE : flags);
            return;
          }

          if (next.value === null) CcpLog.CCP_LOGERR_CH(s_ch, queued.GetErrorMessage());
          resolve(next.value);
        }
        catch (error)
        {
          reject(error);
        }
      };

      // A nested load stays in the caller's step, preserving the reader cycle check and charging its time once.
      if (this._stepBuilders.size)
      {
        step(builder);
        return;
      }

      // Older queued work gets first use of a scheduled frame. Once spent, a burst needs no more clock reads.
      const timeSlice = this.mainThreadTimeSlice * 1000;
      if (this._mainThreadElapsed < timeSlice && (!this._scheduledSlice || this.GetPendingPrepares() === 0))
      {
        const now = this._mainThreadNow ?? BlueResMan._defaultQueueNow;
        const start = now();
        // A prepare can call LoadObject before the pump has recorded that prepare's cost.
        const elapsed = this._mainThreadStartedAt === null ? this._mainThreadElapsed : start - this._mainThreadStartedAt;
        if (elapsed < timeSlice)
        {
          step(builder);
          this._mainThreadElapsed = elapsed + (now() - start);
          return;
        }
      }
      this._EnqueueObjectStep(step, builder, flags);
    });
  }

  /**
   * Builds a new object from the builder held as the resource payload.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource whose lifecycle belongs to this manager.
   * @param {number} [init=LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE] This caller's `Be::LOADOBJECT_INIT_FLAG`, applied to a
   *   reader payload before it builds.
   * @returns {Promise<object|null>} New object graph owned by this caller.
   */
  _BuildObject(resource, init = LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE)
  {
    return this._QueueObjectBuild(this.GetResourcePayload(resource), resource.GetPath(), init, BlueResMan._urgentFlags(resource));
  }

  /**
   * `dynamic:` branch of BlueResMan::GetResourceHelper (BlueResMan.cpp:220-246).
   *
   * @adapted the constructor decides caching (`IBlueDynamicResourceConstructor.IsCacheable`), where Carbon inserts every dynamic resource `CACHING_NOT_ALLOWED`, because rebuilding costs a network fetch and a decode rather than a disk read
   * @param {string} key Normalized `dynamic:/<name>/<query>` path.
   * @param {string} cacheKey MotherLode key.
   * @param {IBlueResManNotifications|null} [notifications=null] Told of the
   *   new resource before insertion (BlueResMan.cpp:238-241).
   * @returns {BlueAsyncRes|null} Canonical dynamic resource; null, as Carbon's,
   *   when no constructor is registered (logged) or it yields no resource.
   */
  _CreateDynamicResource(key, cacheKey, notifications = null)
  {
    const rest = key.slice(DYNAMIC_PREFIX_LENGTH);
    const slash = rest.indexOf("/");
    const name = slash === -1 ? rest : rest.slice(0, slash);
    const query = slash === -1 ? "" : rest.slice(slash + 1);
    const constructor = this._dynamicConstructors.get(name);
    if (!constructor)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("blue"), "No dynamic constructor found for resource name, %s", key);
      return null;
    }
    const resource = constructor.GetResource(query);
    if (!BeClasses.DynamicCast(resource, IBlueResource)) return null;
    if (notifications) notifications.OnResourceCreated(resource);
    this._dynamicResources.add(resource);

    const insertion = this.motherLode.Insert(cacheKey, resource, { replace: true, cacheable: constructor.IsCacheable() });
    const canonical = insertion.resource;
    const operation = this._GetResourceLoad(canonical);
    if (operation && !operation.locked)
    {
      this.LockResource(canonical);
      operation.locked = true;
    }

    this.motherLode.KeepAlive(cacheKey);
    return canonical;
  }

  /**
   * Loads each path with `LoadObject` (initialized), which warms the resource
   * and its discovered dependencies.
   *
   * @param {string|string[]} paths One path or a list of paths.
   * @param {object} [options={}] Options passed to `LoadObject` for each path.
   * @returns {Promise<Array<*>>} The objects `LoadObject` builds, in path order.
   */
  async Prefetch(paths, options = {}) {
    const entries = Array.isArray(paths) ? paths : [paths];
    return Promise.all(entries.map(path => this.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE, options)));
  }

  /**
   * Invoke one format descriptor using its snapshotted registration defaults and
   * the request's explicit format options. A format class reads through its
   * static `readAsync`, which `CjsFormat` gives every format.
   *
   * Resource-backed calls pass normalized path context as the reader's third
   * argument; direct descriptor reads without a resource pass `null`.
   *
   * @param {object} descriptor Selected immutable registration descriptor.
   * @param {*} bytes Source bytes supplied to the format facade.
   * @param {object} [options={}] Output and `formatOptions` overrides.
   * @param {object|null} [formatOptions=null] Effective options already captured by ReadFormatOnce.
   * @returns {Promise<*>} Parsed format outcome.
   * @throws {TypeError|Error} If the facade lacks a reader or reading fails.
   */
  async ReadFormat(descriptor, bytes, options = {}, formatOptions = null)
  {
    const readContext = READ_CONTEXTS.get(options);
    const context = readContext
      ? BlueResMan._createResourcePathContext(readContext.path, readContext)
      : null;
    return this.resourceLoader.ReadFormat(
      descriptor,
      bytes,
      formatOptions || BlueResMan._createFormatReadOptions(descriptor, options),
      context
    );
  }

  /**
   * Look up a path/ex without changing its native state.
   *
   * @implemented
   * @param {string} path Carbon-style resource path.
   * @param {object} [options={}] Native ex suffix selecting the cached handle.
   * @returns {BlueAsyncRes|null} Cached handle without starting a read.
   */
  Lookup(path, options = {})
  {
    return this.motherLode.Lookup(getMotherLodeKey(normalizeResourcePath(path), this.GetResourceVariant(options)));
  }

  /**
   * Forget the path/ex identity and cancel its pending work through cleanup.
   *
   * @implemented
   * @param {string} path Carbon-style resource path.
   * @param {object|null} [options=null] An ex suffix, or null to remove every suffix.
   * @returns {*} MotherLode deletion result.
   */
  Delete(path, options = null)
  {
    const normalizedPath = normalizeResourcePath(path);
    return options === null
      ? this.motherLode.DeleteAllVariants(normalizedPath)
      : this.motherLode.Delete(getMotherLodeKey(normalizedPath, this.GetResourceVariant(options)));
  }

  /**
   * Run one explicit deterministic identity/payload inactivity sweep.
   * This delegates policy and cleanup to MotherLode; it never fetches or
   * reloads a purged resource.
   *
   * @param {object} [options={}] MotherLode frame/time limits.
   * @returns {object} Immutable purge counts and affected canonical keys.
   * @throws {TypeError} If the configured MotherLode lacks purge support or policy is invalid.
   * @throws {AggregateError} If one or more candidate resources fail cleanup.
   */
  PurgeInactive(options = {})
  {
    this.notify.Update(options.time ?? this.motherLode.GetActivityTime());
    const resources = this.motherLode.PurgeInactive(options);
    const objects = this.loadObjectCache.PurgeInactive(options);
    return Object.freeze({
      frame: resources.frame,
      time: resources.time,
      purged: resources.purged + objects.purged,
      payloadsReleased: resources.payloadsReleased + objects.payloadsReleased,
      cached: resources.cached + objects.cached,
      locked: resources.locked + objects.locked,
      purgedKeys: Object.freeze([ ...resources.purgedKeys, ...objects.purgedKeys ]),
      payloadKeys: Object.freeze([ ...resources.payloadKeys, ...objects.payloadKeys ]),
      cachedKeys: Object.freeze([ ...resources.cachedKeys, ...objects.cachedKeys ])
    });
  }

  /**
   * Replace or disable the automatic inactivity policy, which is on by
   * default. It writes the manager's idle-limit member, which holds the on/off
   * state: `false` or `null` writes 0, and setting it above 0 turns sweeping on
   * again. A field the policy omits leaves its member as it is. How often the
   * sweep runs is the scheduler's setting `resManPurgeInterval`. Frame-based
   * limits are rejected because manager updates are not a reliable
   * renderer-frame clock. Never reloads resources.
   *
   * @param {CjsResManAutoPurgePolicy|false|null} [policy=null] Time-based policy, or `false`/`null` to disable automatic sweeping.
   * @returns {BlueResMan} This resource manager.
   * @throws {TypeError} If the policy, threshold, cleanup control, or clock is invalid.
   */
  SetAutoPurgePolicy(policy = null)
  {
    if (policy === null || policy === undefined || policy === false)
    {
      this.autoPurgeMaxIdleMilliseconds = 0;
    }
    else
    {
      validateAutoPurgePolicy(policy);
      if (policy.maxIdleMilliseconds !== undefined) this.autoPurgeMaxIdleMilliseconds = policy.maxIdleMilliseconds;
      this._autoPurgePolicy = {
        payloadMaxIdleMilliseconds: policy.payloadMaxIdleMilliseconds,
        now: policy.now ?? null
      };
    }
    return this;
  }

  /**
   * Seconds an unrenewed owner link lives: `linkExpirySeconds`, else the
   * idle-limit member, or none when the sweep is off.
   *
   * JavaScript owner links expire because destructors are not guaranteed.
   *
   * @implemented
   * @returns {number} Expiry in seconds; Infinity when the sweep is off (either member 0 or less, or Infinity, as `IsAutoPurgeEnabled` says), so an off manager gives links no expiry.
   */
  GetLinkExpirySeconds()
  {
    if (this.linkExpirySeconds !== null) return this.linkExpirySeconds;

    return this._GetIdleLimitMilliseconds() / 1000;
  }

  /**
   * Return a snapshot of the automatic inactivity policy.
   *
   * @returns {CjsResManAutoPurgePolicy|null} The policy, or `null` when automatic sweeping is off.
   */
  GetAutoPurgePolicy()
  {
    if (!this.IsAutoPurgeEnabled()) return null;
    const snapshot = {
      maxIdleMilliseconds: this.autoPurgeMaxIdleMilliseconds,
      payloadMaxIdleMilliseconds: this._autoPurgePolicy.payloadMaxIdleMilliseconds
    };
    // The default clock is left out, so the snapshot sets back to the same state.
    if (this._autoPurgePolicy.now !== null) snapshot.now = this._autoPurgePolicy.now;
    return snapshot;
  }

  /**
   * Report whether the automatic inactivity sweep is on: the idle limit is neither 0 or less nor Infinity. This is the
   * one place that rule lives. The scheduler asks it before it runs the sweep (`RunAutoPurge`). A pure query.
   *
   * @returns {boolean} Whether the automatic sweep runs.
   */
  IsAutoPurgeEnabled()
  {
    const idle = this.autoPurgeMaxIdleMilliseconds;
    // Infinity is a limit that never comes, so it is off too, as MotherLode takes only finite limits.
    return idle > 0 && idle < Infinity;
  }

  /**
   * Runs the automatic inactivity sweep once, with the configured idle limits, at the sweep's time
   * (`GetAutoPurgeTime`). The scheduler decides when, every `resManPurgeInterval` of that time, while the sweep is on
   * (`IsAutoPurgeEnabled`); the manager keeps no timing. Never creates, fetches, prepares or reloads a resource.
   *
   * @param {number} time The sweep's time in milliseconds.
   * @returns {object} The MotherLode purge result.
   * @throws {TypeError} If the MotherLode purge policy is invalid.
   * @throws {AggregateError} If the sweep cannot clean one or more inactive resources.
   */
  RunAutoPurge(time)
  {
    return this.PurgeInactive({
      time,
      maxIdleMilliseconds: this.autoPurgeMaxIdleMilliseconds,
      payloadMaxIdleMilliseconds: this._autoPurgePolicy.payloadMaxIdleMilliseconds
    });
  }

  /**
   * Resolve once every resource an object reaches has finished loading, so the
   * caller can keep the object hidden until it can be shown whole rather than
   * watch it build in pieces.
   *
   * Ours, not Carbon's. Carbon's nearest mechanism is `Tr2LoadPrepareFence`, a
   * marker in the load and prepare queues that
   * `EveSpaceObject2::PushRenderables` waits on through `Tr2Mesh::IsLoading`;
   * one slow resource then holds back every object queued after it. This is
   * ccpwgl's `Tw2MotherLode.Watch` (fork commit `da5a9786`, 2020)
   * instead, so each object waits on its own resources only.
   *
   * A watch has two jobs. It reports the progress of an object about to be
   * added to a scene. And while that object is in no scene, it is what keeps
   * the object's resources alive until all of them are prepared. ccpwgl's
   * watch did not renew; loads usually finish within the expiry, which hid it.
   *
   * The watch gathers the object's resources with `blue.traversal.GetResources`
   * into one flat array that it reuses. A resource is visited, never entered,
   * so a resource's own resources are not watched. Every manager update (`UpdateWatched`) then reads only
   * their flags:
   *
   * - it gathers again only on the update after a resource finished, since only
   *   a finish reveals more (an effect resolves its textures), and after an
   *   update with nothing pending, as the final gather;
   * - it renews what it gathered on a gather and at most once per half of the
   *   resources' expiry, so nothing that finished early expires while the rest
   *   loads. A PURGED resource is pending, and renewing it starts its reload;
   * - it counts a resource pending until it finishes, PREPARED or FAILED;
   * - it fails a resource still EMPTY after `stallMilliseconds` with
   *   `CJS_RESOURCE_NEVER_STARTED`. A manager request never stays EMPTY, so
   *   such a resource is a stub or hand-built one that nothing will start, and
   *   it would otherwise hold the watch until the timeout.
   *
   * It settles after two consecutive updates with nothing pending, the second
   * of which is the final gather, so a resource revealed by the last finish is
   * still counted. Settling ends the watch: it stops gathering and renewing and
   * holds nothing. A failed resource does not hold it back: the object can be
   * shown, and `failed` lists what failed. After `timeoutMilliseconds` the
   * promise rejects with `CJS_RESOURCE_WATCH_TIMEOUT`, naming what was still
   * pending; `Unwatch`, or the object's destruction, rejects it with
   * `CJS_RESOURCE_WATCH_CANCELLED`.
   *
   * @param {IRoot} root Graph root whose declared graph is watched.
   * @param {?CjsResManWatchProgress} [onProgress=null] Told of the counts on the first update and whenever they change.
   * @param {object} [options={}] Watch limits.
   * @param {number} [options.timeoutMilliseconds=60000] Give up after this long.
   * @param {number} [options.stallMilliseconds=10000] Fail a resource still EMPTY after this long.
   * @returns {Promise<{object: IRoot, failed: BlueAsyncRes[]}>} The root, and the resources that failed.
   * @throws {TypeError} If the root is not an object, onProgress is not a function, or a limit is invalid.
   */
  Watch(root, onProgress = null, options = {})
  {
    if (!root || typeof root !== "object") throw new TypeError("BlueResMan.Watch requires an object.");
    if (onProgress !== null && typeof onProgress !== "function")
    {
      throw new TypeError("BlueResMan.Watch onProgress must be a function or null.");
    }
    const timeoutMilliseconds = options.timeoutMilliseconds === undefined ? 60000 : options.timeoutMilliseconds;
    const stallMilliseconds = options.stallMilliseconds === undefined ? 10000 : options.stallMilliseconds;
    assertNonNegativeNumber(timeoutMilliseconds, "BlueResMan.Watch timeoutMilliseconds");
    assertNonNegativeNumber(stallMilliseconds, "BlueResMan.Watch stallMilliseconds");

    return new Promise((resolve, reject) =>
    {
      this._watches.push({
        root, onProgress, resolve, reject, timeoutMilliseconds, stallMilliseconds,
        started: null, quietUpdates: 0, regather: true, renewedAt: null, ended: false,
        resources: [], finished: [], emptySince: new Map(),
        progress: { total: 0, pending: 0, failed: 0 }, reported: false
      });
    });
  }

  /**
   * Stop watching an object. Its pending promises reject with
   * `CJS_RESOURCE_WATCH_CANCELLED`.
   *
   * @param {object} root The watched object.
   * @returns {boolean} Whether anything was watching it.
   */
  Unwatch(root)
  {
    let found = false;
    for (let i = this._watches.length - 1; i >= 0; i--)
    {
      const watch = this._watches[i];
      if (watch.root !== root) continue;
      found = true;
      this._EndWatch(watch);
      watch.reject(BlueResMan._watchError("CJS_RESOURCE_WATCH_CANCELLED", "watch cancelled", []));
    }
    return found;
  }

  /**
   * Advance every watch by one update (see `Watch`). Runs from `Update`.
   *
   * @param {object} [options={}] Optional deterministic time.
   * @param {number} [options.time] Milliseconds; defaults to the wall clock.
   * @returns {number} How many watches ended.
   */
  UpdateWatched(options = {})
  {
    if (!this._watches.length) return 0;
    const time = options.time === undefined ? BlueResMan._defaultQueueNow() : options.time;
    assertNonNegativeNumber(time, "BlueResMan.UpdateWatched time");

    // A progress callback may Watch or Unwatch, so the update runs over a reused copy.
    const scan = this._watchScan;
    const count = this._watches.length;
    for (let i = 0; i < count; i++) scan[i] = this._watches[i];
    let ended = 0;
    for (let i = 0; i < count; i++)
    {
      const watch = scan[i];
      scan[i] = null;
      if (!watch.ended && this._UpdateWatch(watch, time)) ended += 1;
    }
    return ended;
  }

  /**
   * One update of one watch: gather when due, renew when due, read the flags,
   * report, then settle, time out or wait.
   *
   * @param {object} watch The watch record.
   * @param {number} time Current manager time in milliseconds.
   * @returns {boolean} Whether the watch ended.
   */
  _UpdateWatch(watch, time)
  {
    if (watch.root.IsDestructed())
    {
      this._EndWatch(watch);
      watch.reject(BlueResMan._watchError("CJS_RESOURCE_WATCH_CANCELLED", "watch target destructed", []));
      return true;
    }
    if (watch.started === null) watch.started = time;

    const { resources, finished } = watch;
    const gathered = watch.regather;
    if (gathered)
    {
      blueService.traversal.GetResources(watch.root, resources);
      watch.regather = false;
    }
    if (gathered || time - watch.renewedAt >= this._GetWatchRenewalMilliseconds())
    {
      for (let i = 0; i < resources.length; i++) resources[i].KeepAlive();
      watch.renewedAt = time;
    }

    let pending = 0, failed = 0, finishedNow = false;
    for (let i = 0; i < resources.length; i++)
    {
      const resource = resources[i];
      if (!resource._isPrepared && BlueResMan._GetResourcePhase(resource) === "empty")
      {
        let since = watch.emptySince.get(resource);
        if (since === undefined)
        {
          since = time;
          watch.emptySince.set(resource, since);
        }
        if (time - since >= watch.stallMilliseconds)
        {
          const error = new Error("Resource never started: " + resource.GetPath());
          error.code = "CJS_RESOURCE_NEVER_STARTED";
          this._FailResourceLoad(resource, error);
        }
      }
      const prepared = resource._isPrepared;
      if (!prepared) pending += 1;
      else if (!resource._isGood) failed += 1;
      // A gather sets the baseline; only a later change is a finish.
      if (prepared && !gathered && !finished[i]) finishedNow = true;
      finished[i] = prepared;
    }
    finished.length = resources.length;

    const progress = watch.progress;
    if (!watch.reported || progress.total !== resources.length || progress.pending !== pending
      || progress.failed !== failed)
    {
      progress.total = resources.length;
      progress.pending = pending;
      progress.failed = failed;
      watch.reported = true;
      if (watch.onProgress !== null) watch.onProgress(progress, watch.root);
      if (watch.ended) return false;
    }

    if (pending)
    {
      watch.quietUpdates = 0;
      if (finishedNow) watch.regather = true;
    }
    else
    {
      watch.quietUpdates += 1;
      watch.regather = true;
    }

    if (watch.quietUpdates >= 2)
    {
      const failedResources = resources.filter(resource => !resource._isGood);
      this._EndWatch(watch);
      watch.resolve({ object: watch.root, failed: failedResources });
      return true;
    }
    if (time - watch.started >= watch.timeoutMilliseconds)
    {
      const pendingResources = resources.filter(resource => !resource._isPrepared);
      this._EndWatch(watch);
      watch.reject(BlueResMan._watchError("CJS_RESOURCE_WATCH_TIMEOUT",
        `watch timed out after ${time - watch.started} ms`, pendingResources));
      return true;
    }
    return false;
  }

  /**
   * Remove a watch and drop what it gathered, so it holds nothing.
   *
   * @param {object} watch The watch record.
   */
  _EndWatch(watch)
  {
    watch.ended = true;
    const index = this._watches.indexOf(watch);
    if (index !== -1) this._watches.splice(index, 1);
    watch.resources.length = 0;
    watch.finished.length = 0;
    watch.emptySince.clear();
  }

  /**
   * How often a watch renews what it gathered: half the resources' idle expiry.
   *
   * @returns {number} Milliseconds; Infinity when the idle limit is 0 or less (off).
   */
  _GetWatchRenewalMilliseconds()
  {
    return this._GetIdleLimitMilliseconds() / 2;
  }

  /**
   * The sweep's time, which the scheduler's cadence reads: the policy's clock, else MotherLode's activity clock.
   *
   * @returns {number} Milliseconds.
   */
  GetAutoPurgeTime()
  {
    const now = this._autoPurgePolicy.now;
    return now === null ? this.motherLode.GetActivityTime() : now();
  }

  /**
   * The idle limit that links and watches follow: the idle-limit member, or none when the sweep is off.
   *
   * @returns {number} Milliseconds; Infinity when the sweep is off.
   */
  _GetIdleLimitMilliseconds()
  {
    return this.IsAutoPurgeEnabled() ? this.autoPurgeMaxIdleMilliseconds : Infinity;
  }

  /**
   * Cancel the cached resources' pending loads and clear the owned cache and
   * read ledgers. Each load's queue entries go with it (`CancelPendingLoad`);
   * other entries stay queued, as Carbon's queues have no clear.
   *
   * @implemented
   * @returns {BlueResMan} This resource manager.
   */
  Clear()
  {
    this.notify.Clear();
    for (const lode of [ this.motherLode, this.loadObjectCache ])
    {
      for (const [, resource] of lode.Entries())
      {
        if (BeClasses.DynamicCast(resource, IBlueResource)) resource.CancelPendingLoad();
      }
      lode.Clear();
    }
    this.sourceOperations = new WeakMap();
    this.formatOperations = new WeakMap();
    return this;
  }

  /**
   * Detach reusable source and parsed-format records for one source path.
   * Omitting `sourceRevision` removes every revision for the selected source;
   * supplying it removes only that string/finite-number revision. Existing
   * consumers keep their promises: invalidation does not abort, reject, touch
   * MotherLode/payload ownership, or perform source work.
   *
   * `Delete()` deliberately remains resource-identity-only. Use this method
   * when explicitly retained read caches must also be forgotten; `Clear()`
   * resets every read ledger.
   *
   * @param {string} path Carbon-style source resource path.
   * @param {CjsResManReadCacheOptions} [options={}] Optional `source` and exact `sourceRevision` selection.
   * @returns {{path: string, source: number, format: number}} Detached-record counts.
   * @throws {TypeError} If path, source, revision, or options are invalid.
   */
  InvalidateReadCache(path, options = {})
  {
    if (!options || typeof options !== "object" || Array.isArray(options))
    {
      throw new TypeError("BlueResMan.InvalidateReadCache options must be an object.");
    }
    const normalizedPath = normalizeResourcePath(path);
    const hasRevision = Object.hasOwn(options, "sourceRevision");
    const revisionKey = hasRevision
      ? BlueResMan._normalizeSourceRevision(options.sourceRevision)
      : null;
    const source = options.source || this.source;
    if (!source)
    {
      return {
        path: normalizedPath,
        source: 0,
        format: 0
      };
    }
    return this._InvalidateReadCache(source, normalizedPath, revisionKey);
  }

  /**
   * Read source data under source/path/revision cache identity. Cache policy is
   * tri-state: omitted shares in-flight or explicitly retained work, `true`
   * retains success, and `false` bypasses sharing and retention. Failures are
   * never retained. A joining `true` request upgrades the shared record.
   *
   * `reload: true` invalidates the selected source/path synchronously before
   * beginning fresh work; it does not cancel already detached consumers.
   *
   * @param {string} path Carbon-style source resource path.
   * @param {CjsResManReadCacheOptions} [options={}] Source, revision, reload, and cache controls forwarded to the source.
   * @returns {Promise<*>} Promise for bytes or source-compatible data.
   * @throws {TypeError} If path, source, revision, cache policy, or options are invalid.
   */
  ReadResource(path, options = {})
  {
    const read = this._BeginReadOperation(path, options);
    return this._ReadResource(read.context, read.options);
  }

  /**
   * Normalize one source provenance context and invalidate stale path records
   * once at the outermost reload boundary.
   *
   * @param {string} path Source path.
   * @param {object} options Read options.
   * @returns {{context: Readonly<CjsResourceReadContext>, options: object}} Context and detached operation options.
   * @throws {TypeError} If source provenance or options are invalid.
   */
  _BeginReadOperation(path, options)
  {
    if (!options || typeof options !== "object" || Array.isArray(options))
    {
      throw new TypeError("BlueResMan read options must be an object.");
    }

    const normalizedPath = normalizeResourcePath(path);
    const inherited = READ_CONTEXTS.get(options);
    if (inherited && inherited.resMan === this && inherited.path === normalizedPath)
    {
      return { context: inherited, options };
    }

    // Carbon reads every file through BePaths (BlueAsyncRes::DoOpenStream,
    // BlueAsyncRes.cpp:377-387). An explicit source still overrides it.
    const source = options.source || this.source || this._bluePathsSource;
    const sourceRevision = options.sourceRevision;
    const revisionKey = BlueResMan._normalizeSourceRevision(sourceRevision);
    BlueResMan._normalizeCachePolicy(options.cacheSource, "cacheSource");
    BlueResMan._normalizeCachePolicy(options.cacheFormat, "cacheFormat");

    const operationOptions = { ...options };
    const ext = normalizeResourceExtension(
      options.ext || getResourceExtension(normalizedPath)
    );
    const fileName = BlueResMan._getResourceFileName(normalizedPath);
    const context = {
      resMan: this,
      source,
      path: normalizedPath,
      resFilePath: normalizedPath,
      ext,
      fileName,
      url: null,
      sourcePath: normalizedPath,
      sourceRevision,
      revisionKey
    };
    READ_CONTEXTS.set(operationOptions, context);

    if (options.reload === true)
    {
      this._InvalidateReadCache(source, normalizedPath, null);
    }
    return { context, options: operationOptions };
  }

  /**
   * Run or join one normalized direct source operation.
   *
   * @param {Readonly<CjsResourceReadContext>} context Normalized provenance.
   * @param {object} options Detached read options.
   * @returns {Promise<*>} Promise for source bytes/data.
   */
  _ReadResource(context, options)
  {
    const cachePolicy = BlueResMan._normalizeCachePolicy(options.cacheSource, "cacheSource");
    const operations = BlueResMan._getOwnerOperations(this.sourceOperations, context.source, true);
    const key = BlueResMan._getReadOperationKey(context);
    const bypassExisting = options.reload === true || cachePolicy === false;
    const existing = bypassExisting ? null : operations.get(key);
    if (existing)
    {
      if (cachePolicy === true) existing.retain = true;
      return existing.promise;
    }

    /** @type {CjsResourceReadOperationRecord} */
    const record = {
      promise: null,
      path: context.path,
      revisionKey: context.revisionKey,
      retain: cachePolicy === true
    };
    record.promise = Promise.resolve().then(() =>
      this.resourceLoader.Read(
        context.source,
        context.sourcePath,
        {
          ...options,
          resourcePath: context.path
        }
      )
    );
    if (cachePolicy !== false) operations.set(key, record);
    record.promise.then(() =>
    {
      if (cachePolicy !== false && !record.retain && operations.get(key) === record)
      {
        operations.delete(key);
      }
    }, () =>
    {
      if (cachePolicy !== false && operations.get(key) === record) operations.delete(key);
    });
    return record.promise;
  }

  /**
   * Remove future-reuse records matching one selected source and path.
   * A null revision removes all revisions.
   *
   * @param {object|Function} source Selected source.
   * @param {string} path Normalized source path.
   * @param {string|null} revisionKey Exact revision key or `null` for all.
   * @returns {{path: string, source: number, format: number}} Detached counts.
   */
  _InvalidateReadCache(source, path, revisionKey)
  {
    const sourceCount = BlueResMan._removeOperationRecords(
      BlueResMan._getOwnerOperations(this.sourceOperations, source, false),
      path,
      revisionKey
    );
    let format = 0;
    const descriptors = this.formatOperations.get(source);
    if (descriptors)
    {
      for (const [ descriptor, operations ] of descriptors)
      {
        format += BlueResMan._removeOperationRecords(operations, path, revisionKey);
        if (operations.size === 0) descriptors.delete(descriptor);
      }
      if (descriptors.size === 0) this.formatOperations.delete(source);
    }
    return { path, source: sourceCount, format };
  }

  /**
   * Capture the configured route/request before native Initialize schedules loading.
   * Carbon inserts into MotherLode after Initialize (BlueResMan.cpp:287-289).
   *
   * @implemented
   * @param {Function} Constructor
   * @param {string} path
   * @param {string} ext
   * @param {object} [options={}]
   * @param {object|null} [extensionRoute=null]
   * @param {IBlueResManNotifications|null} [notifications=null] Told of the new
   *   resource before Initialize, as Carbon does (BlueResMan.cpp:282-287).
   * @returns {BlueAsyncRes}
   */
  CreateResource(Constructor, path, ext, options = {}, extensionRoute = null, notifications = null)
  {
    const resource = new Constructor();
    if (!BeClasses.DynamicCast(resource, IBlueResource)) throw new TypeError("Resource factory must implement IBlueResource.");
    if (extensionRoute)
    {
      this._resourceExtensionRoutes.set(resource, extensionRoute);
    }
    resource._request = { ...options, ...BlueResMan._getResourceLoaderOptions(options, options.source || this.source) };
    // Carbon (BlueResMan.cpp:282-287): created, not yet Initialize()'d.
    if (notifications) notifications.OnResourceCreated(resource);
    resource.Initialize(path, ext);
    return resource;
  }

  /**
   * Carbon's cache suffix is ex; it does not encode a semantic output kind.
   *
   * @implemented
   * @param {object} [options={}] Request containing Carbon's ex suffix.
   * @returns {string} Validated suffix; other request options do not select identity.
   */
  GetResourceVariant(options = {})
  {
    if (!options || typeof options !== "object" || Array.isArray(options)) throw new TypeError("Resource options must be an object.");
    const ex = options.ex ?? "";
    if (typeof ex !== "string" || ex.includes("\u0000")) throw new TypeError("Resource ex must be a string without a null character.");
    return ex;
  }

  /**
   * Open one active resource mutation: while any is open, MotherLode cannot be
   * replaced underneath it (`Register`).
   *
   * @returns {() => void} Idempotent completion callback.
   */
  _BeginResourceOperation()
  {
    this._activeResourceOperations += 1;
    let finished = false;
    return () =>
    {
      if (finished) return;
      finished = true;
      this._activeResourceOperations = Math.max(0, this._activeResourceOperations - 1);
    };
  }

  /**
   * Run or join one format read under source/path/revision, registered descriptor,
   * and effective output-option identity. Descriptor identity prevents a
   * re-registration with different defaults from reusing an old parse, while
   * source identity prevents same-path reads from different sources colliding.
   *
   * `cacheFormat` uses the same tri-state policy as source caching: omitted is
   * in-flight by default, `true` retains success, and `false` bypasses sharing
   * and retention. `reload: true` never joins a prior parse. Failures are never
   * retained, and a joining `true` request upgrades a shared record. Requests
   * with option instances that cannot be represented safely bypass format
   * sharing regardless of cache policy.
   *
   * @param {BlueAsyncRes} resource Resource whose normalized path identifies the source data.
   * @param {object} descriptor Registered format descriptor.
   * @param {*} bytes Source bytes or source-compatible reader input.
   * @param {object} [options={}] Source provenance, reload, cacheFormat, emit, and format options.
   * @returns {Promise<*>} Promise for the parsed or converted format result.
   * @throws {TypeError|Error} If resource, source, revision, descriptor, cache policy, or format execution is invalid.
   */
  ReadFormatOnce(resource, descriptor, bytes, options = {})
  {
    const read = this._BeginReadOperation(resource.GetPath(), options);
    const cachePolicy = BlueResMan._normalizeCachePolicy(read.options.cacheFormat, "cacheFormat");
    const key = BlueResMan._getFormatOperationKey(read.context, read.options);
    const cacheableOptions = key !== null && cachePolicy !== false;
    const descriptorOperations = cacheableOptions
      ? BlueResMan._getFormatDescriptorOperations(
        this.formatOperations,
        read.context.source,
        descriptor,
        true
      )
      : null;
    const bypassExisting = read.options.reload === true
      || !cacheableOptions;
    const existing = bypassExisting ? null : descriptorOperations.get(key);
    if (existing)
    {
      if (cachePolicy === true) existing.retain = true;
      return existing.promise;
    }

    // Preserve caller option identities in the cache key, but snapshot construction
    // mappings before deferring dispatch so pending reads cannot observe later edits.
    const formatOptions = !descriptor.Format
      ? BlueResMan._createFormatReadOptions(descriptor, read.options) : null;
    /** @type {CjsResourceReadOperationRecord} */
    const record = {
      promise: Promise.resolve().then(() => this.ReadFormat(descriptor, bytes, read.options, formatOptions)),
      path: read.context.path,
      revisionKey: read.context.revisionKey,
      retain: cachePolicy === true
    };
    if (cacheableOptions) descriptorOperations.set(key, record);
    record.promise.then(() =>
    {
      if (cacheableOptions
        && !record.retain
        && descriptorOperations.get(key) === record)
      {
        descriptorOperations.delete(key);
      }
    }, () =>
    {
      if (cacheableOptions
        && descriptorOperations.get(key) === record)
      {
        descriptorOperations.delete(key);
      }
    });
    return record.promise;
  }

  /**
   * A loading object's retained payload (`_GetResourceRecord`). Request,
   * attempt, error, purge and revival state live on the resource.
   */
  _resourceRecords = new WeakMap();

  /** Current MotherLode time, published once per manager tick for fast renewal. */
  activityTime = 0;

  /** Latest active-frame tick, in milliseconds, for the default retention clock. */
  _activeTime = BlueOS.activeTime / 10000;

  /** Maximum automatic revivals after purge; explicit Reload is never capped. */
  maxReloadAttempts = 3;

  /**
   * The loading object's retained payload record. Everything else about a
   * resource's load lives on the resource itself (BlueAsyncRes `_request`,
   * `_loadAttempt`, `_loadError`, `_isPurged`, `_revivalAttempts`).
   *
   * @implemented
   * @param {BlueAsyncRes} resource @returns {{payload: *}} Mutable manager-only record.
   */
  _GetResourceRecord(resource)
  {
    let record = this._resourceRecords.get(resource);
    if (!record)
    {
      record = { payload: null };
      this._resourceRecords.set(resource, record);
    }
    return record;
  }

  /**
   * @implemented
   * @param {BlueAsyncRes} resource @returns {object} The current attempt's request, else the retained one.
   */
  _GetResourceRequest(resource)
  {
    return resource._loadAttempt === null ? resource._request : resource._loadAttempt.request;
  }

  /**
   * @implemented
   * @param {BlueAsyncRes} resource @returns {object|null} The active attempt token.
   */
  _GetResourceLoad(resource)
  {
    return resource._loadAttempt;
  }

  /**
   * @implemented
   * @param {BlueAsyncRes} resource @param {object|null} attempt @returns {boolean}
   */
  _IsResourceLoadCurrent(resource, attempt)
  {
    return attempt !== null && resource._loadAttempt === attempt;
  }

  /**
   * Reject a cancelled result before a family mutates its owned data.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource whose lifecycle belongs to this manager.
   * @param {object|null} attempt Token captured before asynchronous work.
   * @returns {void}
   * @throws {Error} When the token was cancelled or superseded.
   */
  _AssertResourceLoad(resource, attempt)
  {
    if (!this._IsResourceLoadCurrent(resource, attempt))
    {
      const error = new Error("Cancelled resource load: " + resource.GetPath());
      error.code = "CJS_RESOURCE_LOAD_CANCELLED";
      throw error;
    }
  }

  /**
   * Start one native load attempt and retain its promise only until settlement.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource whose lifecycle belongs to this manager.
   * @returns {object} Attempt token holding its promise and temporary cache pin.
   */
  _StartResourceLoad(resource)
  {
    this._CancelResourceLoad(resource);
    resource._loadError = null;
    resource._isPurged = false;
    this._GetResourceRecord(resource).payload = null;
    this._objectBuilders.delete(resource);
    const operation = { request: resource._request, promise: null, resolve: null, reject: null, locked: false, finish: this._BeginResourceOperation() };
    resource._request = BlueResMan._getResourceLoaderOptions(resource._request, resource._request.source);
    operation.promise = new Promise((resolve, reject) =>
    {
      operation.resolve = resolve;
      operation.reject = reject;
    });
    // GetResource starts the attempt even when nobody awaits it.
    operation.promise.catch(BlueResMan._noop);
    resource._loadAttempt = operation;
    if (resource.GetPath() && this._LodeOf(resource).Lookup(getMotherLodeKey(resource.GetPath(), resource.GetExt())) === resource)
    {
      this.LockResource(resource);
      operation.locked = true;
    }
    if (resource._isUrgent) this._TrackUrgentOperation(operation.promise);
    return operation;
  }

  /**
   * Cancel only this handle's current attempt; no replacement generation exists.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource whose lifecycle belongs to this manager.
   * @returns {void}
   */
  _CancelResourceLoad(resource)
  {
    const operation = resource._loadAttempt;
    if (!operation) return;
    resource._loadAttempt = null;
    const error = new Error("Cancelled resource load: " + resource.GetPath());
    error.code = "CJS_RESOURCE_LOAD_CANCELLED";
    resource._loadError = error;
    operation.reject(error);
    if (operation.locked) this.UnlockResource(resource);
    operation.locked = false;
    operation.finish();
    operation.request = operation.resolve = operation.reject = operation.finish = null;
  }

  /**
   * Store a native attempt's failure for its MAIN-queue completion.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource whose lifecycle belongs to this manager.
   * @param {Error} error Failure retained for explicit inspection and promise rejection.
   * @returns {void}
   */
  _RecordResourceFailure(resource, error)
  {
    resource._loadError = error;
  }

  /**
   * Settle promises before native callbacks, which may synchronously Reload.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource whose lifecycle belongs to this manager.
   * @returns {void}
   */
  _FinishResourceLoad(resource)
  {
    const operation = resource._loadAttempt;
    resource._loadAttempt = null;
    if (resource._isGood)
    {
      resource._loadError = null;
      resource._revivalAttempts = 0;
      this.KeepPayloadAlive(resource);
    }
    else if (!resource._loadError)
    {
      resource._loadError = new Error("Resource preparation failed: " + resource.GetPath());
    }
    if (resource._isGood) this._LogResourceEvent(resource, "prepared", "Prepared %s", resource.GetPath());
    else this._LogResourceEvent(resource, "failed", "Failed %s: %s", resource.GetPath(), resource._loadError.message);
    if (!operation) return;
    if (resource._isGood) operation.resolve(BlueResMan._isResourceResult(resource) ? resource : this._GetResourceRecord(resource).payload);
    else operation.reject(resource._loadError);
    if (operation.locked) this.UnlockResource(resource);
    operation.locked = false;
    operation.finish();
    operation.request = operation.resolve = operation.reject = operation.finish = null;
  }

  /**
   * Fail a never-started or dynamic resource without adding a string-event state machine.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource whose lifecycle belongs to this manager.
   * @param {Error} error Failure retained for explicit inspection and promise rejection.
   * @returns {void}
   */
  _FailResourceLoad(resource, error)
  {
    this._RecordResourceFailure(resource, error);
    resource._isGood = false;
    resource._isPrepared = true;
    resource._isLoading = false;
    this._FinishResourceLoad(resource);
    this.notify.ReleaseCachedData(resource);
  }

  /**
   * Await the existing same-handle attempt. Failure never retries implicitly.
   * Reconstructing explicitly released plain data is an explicit read request.
   *
   * @implemented
   * @param {BlueAsyncRes} resource
   * @returns {Promise<*>} Resource handle or the internal handler's plain result.
   */
  Ready(resource)
  {
    if (resource._isPurged)
    {
      resource.KeepAlive();
    }
    if (resource._loadAttempt) return resource._loadAttempt.promise;
    if (resource._isPrepared && !resource._isGood)
    {
      return Promise.reject(resource._loadError || new Error("Resource failed: " + resource.GetPath()));
    }
    if (resource._isPrepared && resource._isGood)
    {
      const record = this._GetResourceRecord(resource);
      const isResourceResult = BlueResMan._isResourceResult(resource);
      if (isResourceResult || record.payload !== null)
      {
        this.KeepPayloadAlive(resource);
        return Promise.resolve(isResourceResult ? resource : record.payload);
      }
      resource.Reload();
      return resource._loadAttempt.promise;
    }
    if (resource._isLoading) return this._StartResourceLoad(resource).promise;
    return Promise.reject(resource._loadError || new Error("Resource has not been initialized: " + resource.GetPath()));
  }

  /**
   * Pure inspection of the resource's own state. `phase` is derived from it,
   * so it cannot drift: purged; loading (an attempt or Carbon's `m_isLoading`);
   * prepared or failed (Carbon's `m_isPrepared`, `m_isGood`); cancelled (the
   * last attempt was cancelled); otherwise empty.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource whose lifecycle belongs to this manager.
   * @returns {{phase: string, error: Error|null, purged: boolean, loading: boolean, prepared: boolean, good: boolean, reloadAttempts: number}} Detached inspection snapshot; no renewal or retry.
   */
  GetResourceStatus(resource)
  {
    const error = resource._loadError ?? null;
    const phase = BlueResMan._GetResourcePhase(resource);
    return { phase, error, purged: resource._isPurged === true,
      loading: resource._isLoading, prepared: resource._isPrepared, good: resource._isGood,
      reloadAttempts: resource._revivalAttempts ?? 0 };
  }

  /**
   * Pure read of a loading object's retained builder: the decoded values
   * `LoadObject` builds each caller's object from. A resource keeps its data on
   * itself, so it has none.
   *
   * @implemented
   * @param {BlueAsyncRes} resource A loading object in `loadObjectCache`, or a resource.
   * @returns {*} The builder, or null once released and for a resource.
   */
  GetResourcePayload(resource)
  {
    return BlueResMan._isResourceResult(resource) ? null : this._GetResourceRecord(resource).payload;
  }

  /**
   * Whether a loading object's builder is still resident.
   *
   * @implemented
   * @param {BlueAsyncRes} resource A loading object in `loadObjectCache`, or a resource.
   * @returns {boolean} Whether the builder is retained; false for a resource.
   */
  HasResourcePayload(resource)
  {
    return this.GetResourcePayload(resource) !== null;
  }

  /**
   * Release a loading object's builder without changing its identity; the next
   * `LoadObject` reads and parses again. MotherLode's idle sweep calls it. A
   * resource has none, so nothing happens.
   *
   * @implemented
   * @param {BlueAsyncRes} resource A loading object in `loadObjectCache`, or a resource.
   * @returns {void}
   */
  ReleaseResourcePayload(resource)
  {
    if (BlueResMan._isResourceResult(resource)) return;
    this._GetResourceRecord(resource).payload = null;
  }

  /**
   * Renew manager-owned plain/object data, without allocating a resource callback.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource whose lifecycle belongs to this manager.
   * @param {object} [options] Existing MotherLode activity frame/time overrides.
   * @returns {void}
   */
  KeepPayloadAlive(resource, options = {})
  {
    if (!resource.GetPath()) return;
    this._LodeOf(resource).KeepPayloadAlive(getMotherLodeKey(resource.GetPath(), resource.GetExt()), options);
  }

  /**
   * Logs one step of a resource's load on resMan's channel, with the
   * resource's MotherLode key (path plus `ex`) as the saga, so a log view can
   * fold one resource's story into one row: requested, read, decoded,
   * prepared, failed, purged, reloaded.
   *
   * Ours: Carbon logs only its own lines (`No factory found for extension` and
   * the rest), which stay as they are. These are additional, at
   * `LOGTYPE_INFO`, Carbon's lowest severity, and only while
   * `BlueResMan.resourceMonitoring` is on; off, they cost one check.
   *
   * @implemented
   * @param {BlueAsyncRes} resource The resource or loading object.
   * @param {string} event The step.
   * @param {string} format Printf format.
   * @param {...*} args Format arguments.
   * @returns {void}
   */
  _LogResourceEvent(resource, event, format, ...args)
  {
    if (!BlueResMan.resourceMonitoring) return;
    if (!CcpLog.IsLogging(CcpLog.LogType.LOGTYPE_INFO)) return;
    // A resource made directly, with no path, has no MotherLode identity and
    // so no saga; it is not logged, and logging never throws.
    const path = resource.GetPath();
    if (!path) return;
    const data = { subtitle: "resMan", saga: getMotherLodeKey(path, resource.GetExt()), label: path, event };
    CcpLog.LogFuncChannel(s_ch, CcpLog.LogType.LOGTYPE_INFO, data, format, ...args);
  }

  /**
   * The cache a handle belongs to: `loadObjectCache` for an object load,
   * `motherLode` for a resource.
   *
   * @param {BlueAsyncRes} resource Resource or loading object.
   * @returns {MotherLode} Its cache.
   */
  _LodeOf(resource)
  {
    return this._objectLoads.has(resource) ? this.loadObjectCache : this.motherLode;
  }

  /**
   * Pin one resource against inactivity purge.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource whose lifecycle belongs to this manager.
   * @returns {number} Resulting lock count, or zero for an uncached/pathless resource.
   */
  LockResource(resource)
  {
    if (!resource.GetPath()) return 0;
    return this._LodeOf(resource).Pin(getMotherLodeKey(resource.GetPath(), resource.GetExt()));
  }

  /**
   * Release one balanced inactivity pin.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource whose lifecycle belongs to this manager.
   * @returns {number} Resulting lock count, or zero for an uncached/pathless resource.
   */
  UnlockResource(resource)
  {
    if (!resource.GetPath()) return 0;
    return this._LodeOf(resource).Unpin(getMotherLodeKey(resource.GetPath(), resource.GetExt()));
  }

  /**
   * Read the automatic purge-revival count.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource whose lifecycle belongs to this manager.
   * @returns {number} Automatic purge revival count.
   */
  GetReloadAttempts(resource)
  {
    return resource._revivalAttempts;
  }

  /**
   * Explicitly reset the automatic revival budget.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource whose lifecycle belongs to this manager.
   * @returns {void}
   */
  ResetReloadAttempts(resource)
  {
    resource._revivalAttempts = 0;
  }

  /**
   * Renew the timestamp; only policy purge triggers the native same-handle Reload. A purged handle whose key another
   * handle now holds is never revived.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource whose lifecycle belongs to this manager.
   * @returns {void}
   */
  _KeepResourceAlive(resource)
  {
    // Not in resMan's cache, so nothing here to renew; a wrapper renews what it wraps in its own KeepAlive.
    if (!resource.GetPath()) return;
    if (this.activityTime > 0)
    {
      resource._lastUsedTime = this.activityTime;
      // A cached resource used again leaves the cache at once (BlueAsyncRes._cacheRecord).
      if (resource._cacheRecord !== null) this._LodeOf(resource)._SettleRenewal(resource._cacheRecord);
    }
    else this._LodeOf(resource).KeepAlive(getMotherLodeKey(resource.GetPath(), resource.GetExt()), {});
    if (!resource._isPurged || resource._revivalAttempts >= this.maxReloadAttempts) return;

    const lode = this._LodeOf(resource);
    const key = getMotherLodeKey(resource.GetPath(), resource.GetExt());
    const current = lode.Lookup(key);
    if (current && current !== resource) return;
    resource._revivalAttempts += 1;
    resource.Reload();
    // Carbon initializes before insertion. The queued async load begins later.
    if (!current)
    {
      lode.Insert(key, resource);
      const operation = this._GetResourceLoad(resource);
      if (operation && !operation.locked)
      {
        this.LockResource(resource);
        operation.locked = true;
      }
    }
  }

  /**
   * Record data loss due to manager policy, distinct from a sticky load failure.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Resource whose lifecycle belongs to this manager.
   * @returns {void}
   */
  _MarkResourcePurged(resource)
  {
    this._LogResourceEvent(resource, "purged", "Purged %s", resource.GetPath());
    this._CancelResourceLoad(resource);
    resource._isPurged = true;
    resource._loadError = null;
    resource._isGood = false;
    resource._isPrepared = false;
    resource._isLoading = false;
  }

  /**
   * Detach owner slots before releasing native owned data.
   *
   * @implemented
   * @param {BlueAsyncRes} resource Cached resource.
   */
  _CleanupResource(resource)
  {
    resource.CancelPendingLoad();
    this.notify.Clear(resource);
    resource._OnShutdown();
    this.ReleaseResourcePayload(resource);
    resource._isGood = resource._isPrepared = false;
  }

  /**
   * The prepare loop of BlueResMan::Update (BlueResMan.cpp:447-465). A direct pump opens a fresh slice.
   * A scheduled tick includes the inline starts since frame start. A fresh zero slice still runs one entry.
   *
   * @adapted MAIN also carries JavaScript reader steps. Only excess prepares may continue past the slice, in queue order.
   * @param {object} [options={}] Optional maxTime in seconds for the pass and now clock in milliseconds shared with inline starts.
   * @returns {{processed: number, elapsed: number}} Entries run and milliseconds spent.
   */
  _RunMainThreadQueue(options = {})
  {
    const main = this._threadQueues[BlueResManQueue.BRMQ_MAIN];
    const background = this._threadQueues[BlueResManQueue.BRMQ_BACKGROUND];
    this._mainThreadNow = options.now ?? null;
    const now = this._mainThreadNow ?? BlueResMan._defaultQueueNow;
    const timeSlice = (options.maxTime ?? this.mainThreadTimeSlice) * 1000;
    if (!this._scheduledSlice) this._mainThreadElapsed = 0;
    this._scheduledSlice = false;
    const startedAt = now() - this._mainThreadElapsed;
    this._mainThreadStartedAt = startedAt;
    let processed = 0;
    try
    {
      while (true)
      {
        if (this._mainThreadElapsed >= timeSlice && (processed > 0 || this._mainThreadElapsed > 0))
        {
          if (main.GetSize() - this._queuedObjectSteps <= this.maxAllowedInPrepareQueue) break;
          // A reader at the head cannot be skipped or charged to the prepares behind it.
          const next = main.PeekSingleSlotCallback();
          if (next === null || next.queuedObjectStep) break;
        }
        background.Unthrottle();
        const didSomething = main.Update();
        this._mainThreadElapsed = now() - startedAt;
        if (!didSomething) break;
        ++processed;
      }
    }
    finally
    {
      this._mainThreadStartedAt = null;
    }
    return { processed, elapsed: this._mainThreadElapsed };
  }

  /**
   * Whether a normalized path names a dynamic resource.
   *
   * @param {string} key Normalized resource path.
   * @returns {boolean}
   */
  static _isDynamicResourcePath(key)
  {
    return DYNAMIC_RESOURCE_PREFIXES.some(prefix => key.startsWith(prefix));
  }

  /**
   * Carbon logs and returns null for an unknown dynamic name or a constructor that
   * yields nothing (BlueResMan.cpp:226-236). There is no log channel here, and a
   * null handle breaks every caller that composes on GetResource, so the same
   * condition is raised, named.
   *
   * @param {string} path Normalized dynamic path.
   * @param {string} name Constructor name.
   * @param {string} code Error code.
   * @param {string} message Error message.
   * @returns {Error}
   */
  /**
   * A resource's phase, read from its native flags only, without allocating.
   *
   * @param {BlueAsyncRes} resource The resource.
   * @returns {string} "purged", "loading", "prepared", "failed", "cancelled" or "empty".
   */
  static _GetResourcePhase(resource)
  {
    const error = resource._loadError;
    return resource._isPurged ? "purged"
      : resource._loadAttempt || resource._isLoading ? "loading"
        : resource._isPrepared ? (resource._isGood ? "prepared" : "failed")
          : error !== null && error.code === "CJS_RESOURCE_LOAD_CANCELLED" ? "cancelled"
            : "empty";
  }

  /**
   * The error a watch rejects with, naming the resources it still waited on.
   *
   * @param {string} code The error code.
   * @param {string} message The message after "BlueResMan ".
   * @param {BlueAsyncRes[]} pending The unfinished resources.
   * @returns {Error} The error, with `code` and `pending` (their paths).
   */
  static _watchError(code, message, pending)
  {
    const error = new Error(`BlueResMan ${message}`);
    error.code = code;
    error.pending = pending.map(resource => resource.GetPath());
    return error;
  }

  /**
   * Normalize an opaque caller/source revision without interpreting content.
   * String and number tokens remain type-distinct; finite numeric `-0` and `0`
   * intentionally identify the same revision.
   *
   * @param {string|number|undefined} value Caller-provided source content token.
   * @returns {string} Type-stable internal revision key.
   * @throws {TypeError} If the token is neither a string nor finite number.
   */
  static _normalizeSourceRevision(value)
  {
    if (value === undefined) return "undefined";
    if (typeof value === "string") return `string:${value}`;
    if (typeof value === "number" && Number.isFinite(value))
    {
      return `number:${Object.is(value, -0) ? 0 : value}`;
    }
    throw new TypeError("BlueResMan sourceRevision must be a string or finite number.");
  }

  /**
   * Validate tri-state source/format cache policy.
   *
   * @param {boolean|undefined} value Cache policy value.
   * @param {string} name Option name used in failures.
   * @returns {boolean|undefined} The validated policy.
   * @throws {TypeError} If the value is not boolean or omitted.
   */
  static _normalizeCachePolicy(value, name)
  {
    if (value !== undefined && typeof value !== "boolean")
    {
      throw new TypeError(`BlueResMan ${name} must be a boolean when supplied.`);
    }
    return value;
  }

  /**
   * Get the operation map owned by one source object.
   *
   * @param {WeakMap<object|Function, Map<string, CjsResourceReadOperationRecord>>} ledger Source-keyed ledger.
   * @param {object|Function} owner Source owner.
   * @param {boolean} create Whether a missing map should be allocated.
   * @returns {Map<string, CjsResourceReadOperationRecord>|null} Owner map or `null`.
   */
  static _getOwnerOperations(ledger, owner, create)
  {
    let operations = ledger.get(owner);
    if (!operations && create)
    {
      operations = new Map();
      ledger.set(owner, operations);
    }
    return operations || null;
  }

  /**
   * Get the source/path/revision operation key for one normalized read context.
   *
   * @param {Readonly<CjsResourceReadContext>} context Normalized provenance.
   * @returns {string} Internal read-operation key.
   */
  static _getReadOperationKey(context)
  {
    return `${context.path}\u0000${context.revisionKey}`;
  }

  /**
   * Get the descriptor-specific format operation map for a selected source.
   * Descriptor identity isolates changed registration defaults.
   *
   * @param {WeakMap<object|Function, Map<object, Map<string, CjsResourceReadOperationRecord>>>} ledger Format ledger.
   * @param {object|Function} source Selected source owner.
   * @param {object} descriptor Registered descriptor.
   * @param {boolean} create Whether missing maps should be allocated.
   * @returns {Map<string, CjsResourceReadOperationRecord>|null} Descriptor map or `null`.
   */
  static _getFormatDescriptorOperations(ledger, source, descriptor, create)
  {
    let descriptors = ledger.get(source);
    if (!descriptors && create)
    {
      descriptors = new Map();
      ledger.set(source, descriptors);
    }
    if (!descriptors) return null;

    let operations = descriptors.get(descriptor);
    if (!operations && create)
    {
      operations = new Map();
      descriptors.set(descriptor, operations);
    }
    return operations || null;
  }

  /**
   * Build a descriptor-local format cache key from source provenance and the
   * output options that materially affect the format reader result.
   * Requests containing non-canonical mutable option objects bypass format-cache
   * sharing instead of risking a false key match.
   *
   * @param {Readonly<CjsResourceReadContext>} context Normalized provenance.
   * @param {object} options Format request options.
   * @returns {string|null} Internal format-operation key, or `null` to bypass caching.
   */
  static _getFormatOperationKey(context, options)
  {
    const material = [
      options.emit,
      options.outputStreams,
      options.formatOptions
    ];
    if (!material.every(value => BlueResMan._isCanonicalFormatCacheValue(value))) return null;
    return `${BlueResMan._getReadOperationKey(context)}\u0000${material
      .map(value => BlueResMan._serializeFormatCacheValue(value))
      .join("\u0001")}`;
  }

  /**
   * Return true when a format cache option can be represented without guessing
   * hidden mutable state. Plain objects/arrays, functions by identity, and
   * byte-addressable buffers/views are supported. Other class instances bypass
   * format-cache sharing.
   *
   * @param {*} value Candidate material format option.
   * @param {WeakSet<object|Function>} [seen=new WeakSet()] Cycle guard.
   * @returns {boolean} Whether deterministic cache serialization is supported.
   */
  static _isCanonicalFormatCacheValue(value, seen = new WeakSet())
  {
    if (value === null || value === undefined) return true;
    if ([ "string", "number", "boolean", "bigint" ].includes(typeof value)) return true;
    if (typeof value === "function") return true;
    if (typeof value !== "object") return false;
    if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return true;
    if (seen.has(value)) return true;
    seen.add(value);
    if (Array.isArray(value))
    {
      return value.every(entry => BlueResMan._isCanonicalFormatCacheValue(entry, seen));
    }
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return false;
    if (Object.getOwnPropertySymbols(value).length > 0) return false;
    return Object.getOwnPropertyNames(value).every(key =>
    {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return descriptor.enumerable
        && "value" in descriptor
        && BlueResMan._isCanonicalFormatCacheValue(descriptor.value, seen);
    });
  }

  /**
   * Serialize one supported material format option with process-local identity
   * for objects and functions. Identity prevents same-named constructors and
   * separate option graphs from colliding; visible plain-object/array/buffer
   * contents ensure mutation changes the next operation key.
   *
   * @param {*} value Canonically supported format option.
   * @param {WeakSet<object|Function>} [seen=new WeakSet()] Cycle guard.
   * @returns {string} Deterministic cache-local representation.
   */
  static _serializeFormatCacheValue(value, seen = new WeakSet())
  {
    if (value === undefined) return "undefined";
    if (value === null) return "null";
    if (typeof value === "string") return `string:${JSON.stringify(value)}`;
    if (typeof value === "number")
    {
      if (Number.isNaN(value)) return "number:NaN";
      if (Object.is(value, -0)) return "number:-0";
      return `number:${String(value)}`;
    }
    if (typeof value === "boolean") return `boolean:${value}`;
    if (typeof value === "bigint") return `bigint:${value}`;
    if (typeof value === "function") return `function:${BlueResMan._getLocalValueIdentity(value)}`;

    const identity = BlueResMan._getLocalValueIdentity(value);
    if (seen.has(value)) return `reference:${identity}`;
    seen.add(value);
    if (ArrayBuffer.isView(value))
    {
      const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      return `view:${identity}:${[ ...bytes ].join(",")}`;
    }
    if (value instanceof ArrayBuffer)
    {
      return `buffer:${identity}:${[ ...new Uint8Array(value) ].join(",")}`;
    }
    if (Array.isArray(value))
    {
      return `array:${identity}:[${value
        .map(entry => BlueResMan._serializeFormatCacheValue(entry, seen))
        .join(",")}]`;
    }
    return `object:${identity}:{${Object.keys(value)
      .sort()
      .map(key => `${JSON.stringify(key)}:${BlueResMan._serializeFormatCacheValue(value[key], seen)}`)
      .join(",")}}`;
  }

  /**
   * Return a process-local identity for a parsed-format cache object or function.
   *
   * @param {object|Function} value Candidate option identity owner.
   * @returns {number} Stable identity for the life of the value.
   */
  static _getLocalValueIdentity(value)
  {
    let identity = LOCAL_VALUE_IDENTITIES.get(value);
    if (!identity)
    {
      identity = nextLocalValueIdentity++;
      LOCAL_VALUE_IDENTITIES.set(value, identity);
    }
    return identity;
  }

  /**
   * Remove operation records matching a normalized path and optional revision.
   * Detached promises continue for their existing consumers.
   *
   * @param {Map<string, CjsResourceReadOperationRecord>|null} operations Candidate operation map.
   * @param {string} path Normalized source path.
   * @param {string|null} revisionKey Exact revision or `null` for all revisions.
   * @returns {number} Number of detached records.
   */
  static _removeOperationRecords(operations, path, revisionKey)
  {
    if (!operations) return 0;
    let removed = 0;
    for (const [ key, record ] of operations)
    {
      if (record.path !== path) continue;
      if (revisionKey !== null && record.revisionKey !== revisionKey) continue;
      if (operations.delete(key)) removed += 1;
    }
    return removed;
  }

  /**
   * Copy the compact requested-output fields needed for explicit payload
   * reconstruction. This request is retained with the handle but never enters
   * MotherLode identity beyond Carbon's explicit `ex` suffix.
   *
   * @param {object} [options={}] Original resource request.
   * @returns {object} Shallow reconstruction request without cache/reload policy.
   */
  static _getResourceRequestOptions(options = {})
  {
    const request = {};
    for (const key of RESOURCE_REQUEST_OPTION_KEYS)
    {
      if (options[key] !== undefined) request[key] = options[key];
    }
    // Capture the omitted suffix too: reconstruction cannot change a handle's identity.
    if (options.ext === undefined &&
      !RESOURCE_REQUEST_OPTION_KEYS.some(key => key !== "ex" && options[key] !== undefined))
      request.ex = options.ex ?? "";
    return request;
  }

  /**
   * Capture the compact output request plus effective source provenance needed
   * to reconstruct a released resource payload. Cache policy and one-shot reload
   * are intentionally not retained. Retaining the effective source prevents an
   * old revision token from being applied to a later manager default source.
   *
   * @param {object} [options={}] Requested output and source provenance options.
   * @param {object|Function|null} [effectiveSource=null] Source selected when the resource was created.
   * @returns {object} Detached loader options safe to retain with the resource.
   */
  static _getResourceLoaderOptions(options = {}, effectiveSource = null)
  {
    const loaderOptions = BlueResMan._getResourceRequestOptions(options);
    if (effectiveSource) loaderOptions.source = effectiveSource;
    for (const key of [ "sourceRevision", "ext" ])
    {
      if (Object.hasOwn(options, key))
      {
        loaderOptions[key] = options[key];
      }
    }
    return loaderOptions;
  }

  /**
   * Merge per-operation controls with a resource's compact reconstruction
   * request. Once the handle has a promised-output field, all output selectors
   * remain pinned to the retained request so `Ready()` cannot publish a
   * different result under the existing MotherLode identity. Retained source
   * provenance is pinned as well; cache/reload controls remain explicit per-call
   * overrides.
   *
   * @param {object} base Retained reconstruction request.
   * @param {object} [overrides={}] Per-call operation controls.
   * @returns {object} Merged request with stable promised-output fields.
   */
  static _mergeResourceLoaderOptions(base, overrides = {})
  {
    const result = { ...base, ...overrides };
    const pinsOutput = RESOURCE_OUTPUT_OPTION_KEYS.some(key =>
      Object.hasOwn(base, key)
        && base[key] !== undefined
    );
    if (pinsOutput)
    {
      for (const key of RESOURCE_OUTPUT_OPTION_KEYS)
      {
        if (Object.hasOwn(base, key) && base[key] !== undefined)
        {
          result[key] = base[key];
        }
        else
        {
          delete result[key];
        }
      }
    }
    for (const key of RESOURCE_PROVENANCE_OPTION_KEYS)
    {
      if (Object.hasOwn(base, key)) result[key] = base[key];
    }
    return result;
  }

  /**
   * Return one format facade's normal and diagnostic output declarations.
   *
   * @param {Function} Format Registered format facade.
   * @returns {Array<*>} Declared output values in selection order.
   */
  static _getFormatOutputs(Format)
  {
    return Object.keys(Format.outputs || {});
  }

  /**
   * Resolve a case-insensitive output selector to its canonical declared
   * spelling. MotherLode tags stay lowercase while readers receive declarations
   * such as `cmfJson` or `gr2Json` exactly as authored.
   *
   * @param {readonly *[]} outputs Declared output values.
   * @param {*} requested Requested output selector.
   * @returns {string|null} Canonical declaration, or `null` when unsupported.
   */
  static _findDeclaredOutput(outputs, requested)
  {
    const normalized = BlueResMan._normalizeResourceVariant(requested);
    for (const output of outputs)
    {
      if (typeof output !== "string") continue;
      if (BlueResMan._normalizeResourceVariant(output) === normalized) return output;
    }
    return null;
  }

  /**
   * Normalize one human-readable promised output tag.
   *
   * @param {*} value Candidate `variant`, `emit`, requirement, or payload tag.
   * @returns {string} Trimmed lowercase tag, or an empty string.
   * @throws {TypeError} If a non-empty tag is not a string or contains the internal key delimiter.
   */
  static _normalizeResourceVariant(value)
  {
    if (value === null || value === undefined || value === "") return "";
    if (typeof value !== "string")
    {
      throw new TypeError("BlueResMan resource variant must be a string.");
    }
    const normalized = value.trim().toLowerCase();
    if (normalized.includes("\u0000"))
    {
      throw new TypeError("BlueResMan resource variant may not contain a null character.");
    }
    return normalized;
  }

  /**
   * Combines read options and normalized path context with the preparation stage, bytes, resource and manager.
   *
   * @param {BlueResMan} resMan Manager performing the read.
   * @param {BlueAsyncRes} resource Resource supplying the source path.
   * @param {*} bytes Source input passed to the loader.
   * @param {object} options Read options carrying the associated source context.
   * @param {string} stage Preparation stage label.
   * @returns {{path: string, resFilePath: string, ext: string, fileName: string, url: string|null, stage: string, bytes: *, resource: BlueAsyncRes, resMan: BlueResMan}} Read options extended with normalized path and preparation fields.
   */
  static _createPrepareContext(resMan, resource, bytes, options, stage)
  {
    return {
      ...options,
      ...BlueResMan._createResourcePathContext(resource.GetPath(), READ_CONTEXTS.get(options), options.ext),
      stage,
      bytes,
      resource,
      resMan
    };
  }

  /**
   * Create the immutable, source-neutral path context shared by format readers,
   * direct object loaders, target identification, and target hydration.
   *
   * @param {string} path Normalized or caller-supplied resource path.
   * @param {?CjsResourceReadContext} [readContext] Active source read context.
   * @param {string} [extension=undefined] Extension used when there is no read context; when it is omitted too, the path's own extension.
   * @returns {Readonly<{path: string, resFilePath: string, ext: string, fileName: string, url: string|null}>}
   */
  static _createResourcePathContext(path, readContext = null, extension = undefined)
  {
    const resFilePath = normalizeResourcePath(path);
    return {
      path: resFilePath,
      resFilePath,
      ext: readContext === null ? normalizeResourceExtension(extension || getResourceExtension(resFilePath)) : readContext.ext,
      fileName: BlueResMan._getResourceFileName(resFilePath),
      url: readContext === null ? null : readContext.url
    };
  }

  /**
   * Return the normalized final component of a resource path without query or
   * fragment material.
   *
   * @param {string} path Resource path.
   * @returns {string} Lowercase normalized filename, or an empty string.
   */
  static _getResourceFileName(path)
  {
    const normalized = normalizeResourcePath(path);
    const queryIndex = normalized.search(/[?#]/u);
    const cleanPath = queryIndex === -1 ? normalized : normalized.slice(0, queryIndex);
    const slashIndex = cleanPath.lastIndexOf("/");
    return cleanPath.slice(slashIndex + 1);
  }

  /**
   * Create the stable failure used when synchronous MotherLode replacement
   * would detach ownership beneath active asynchronous resource mutation.
   *
   * @param {number} activeOperations Number of queued and direct mutations.
   * @returns {Error} Contextual active-operation error.
   */
  static _activeResourceOperationsError(activeOperations)
  {
    const error = new Error(
      `BlueResMan cannot replace MotherLode while ${activeOperations} resource operation(s) are active.`
    );
    error.code = "CJS_RESMAN_ACTIVE_RESOURCE_OPERATIONS";
    error.activeOperations = activeOperations;
    return error;
  }

  /**
   * Read a resource path for diagnostics without allowing an unusual custom
   * resource getter to hide the primary ownership error.
   *
   * @param {*} resource Candidate resource.
   * @returns {string} Best-effort resource path label.
   */
  static _getResourceDiagnosticPath(resource)
  {
    try
    {
      return String(resource.GetPath() || "<unknown>");
    }
    catch
    {
      return "<unknown>";
    }
  }

  /**
   * Perform no action for lifecycle-compatible optional operations.
   *
   * @returns {void}
   */
  static _noop()
  {}

  /**
   * Merge a descriptor's defaults with one request's format overrides.
   *
   * @param {object} descriptor A format instance, or `{ Format, defaults }`.
   * @param {object} options Resource read options.
   * @returns {object} Effective format reader options.
   */
  static _createFormatReadOptions(descriptor, options)
  {
    const Format = !descriptor.Format ? descriptor.constructor : descriptor.Format;
    const defaults = !descriptor.Format ? descriptor.GetConfiguration() : descriptor.defaults;
    const formatOptions = {
      ...defaults,
      ...(options.formatOptions || {})
    };
    if (options.emit !== undefined)
    {
      formatOptions.emit = BlueResMan._findDeclaredOutput(BlueResMan._getFormatOutputs(Format), options.emit)
        ?? options.emit;
    }
    // Stream flags select a declared output; they are not decoder options.
    delete formatOptions.outputStreams;
    return !descriptor.Format ? descriptor.GetConfiguration(formatOptions) : formatOptions;
  }

  /**
   * Yields to the event loop: the promise resolves on a zero-delay timer.
   *
   * @returns {Promise<void>} Resolves after the timer fires.
   */
  static _defaultQueueYield()
  {
    return new Promise(resolve => setTimeout(resolve, 0));
  }

  /**
   * BeTimer's role in `BlueResMan::Update` (BlueResMan.cpp:447): Blue's host milliseconds.
   *
   * @returns {number} `BlueOS.monotonic()`, in milliseconds.
   */
  static _defaultQueueNow()
  {
    return BlueOS.monotonic();
  }

  /**
   * LoadObject's cache: a second MotherLode, as Carbon's `m_loadObjectCache`
   * (BlueResMan.h:123), sized as `m_loadObjectCache.SetCacheSize` (BlueResMan.cpp:92).
   *
   * @param {number} cacheSize Byte budget.
   * @param {() => number} now The clock, in milliseconds.
   * @returns {MotherLode} The cache.
   */
  static _createLoadObjectCache(cacheSize, now)
  {
    return new MotherLode({ now, cacheSize });
  }

  /**
   * Whether a handle is the load's result (a resource) rather than the carrier
   * of a LoadObject read, whose result is its retained payload.
   *
   * @param {BlueAsyncRes} resource The handle.
   * @returns {boolean} True for any handle but a loading object.
   */
  static _isResourceResult(resource)
  {
    return BeClasses.DynamicCast(resource, CjsLoadingObject) === null;
  }

  /**
   * Reads a file's bytes through `blue.paths`; a file no file system has is an
   * error naming the path (Carbon's DoOpenStream fails the load the same way).
   * The `?query` is the resource's own parameters: the file is opened without
   * it, as `DoOpenStream` opens `m_path.substr(0, query)` (BlueAsyncRes.cpp:380-384).
   *
   * @param {import("../interfaces/IBluePaths.js").IBluePaths} paths The paths service.
   * @param {string} path Resource path.
   * @param {object} options Read options; `signal` aborts the read.
   * @returns {Promise<Uint8Array>} The bytes.
   */
  static async _readThroughBluePaths(paths, path, options)
  {
    const query = path.indexOf("?");
    const filePath = query === -1 ? path : path.slice(0, query);
    const request = { accept: [ "bytes" ], signal: options.signal };
    if (options.offset !== undefined)
    {
      request.offset = options.offset;
      request.byteLength = options.byteLength;
    }
    const result = await paths.GetStreamFromPath(filePath, request);
    if (result === null)
    {
      const error = new Error(`BlueResMan: no file system has ${path}.`);
      error.code = "CJS_RESMAN_FILE_NOT_FOUND";
      error.path = path;
      throw error;
    }
    return options.offset === undefined ? result.data : result;
  }

  /**
   * The callback-manager flags for a resource's tasks: urgent when the resource was
   * created in urgent mode (BlueAsyncRes.cpp:108-111, :217-226).
   *
   * @param {BlueAsyncRes} resource The resource.
   * @returns {number} `BCBF_URGENT` or `BCBF_NONE`.
   */
  static _urgentFlags(resource)
  {
    return resource._isUrgent ? IBlueCallbackMan.BCBF_URGENT : IBlueCallbackMan.BCBF_NONE;
  }

  /**
   * Resolve a request to Carbon StreamType flags.
   * `options.outputStreams` wins over `options.formatOptions.outputStreams`; neither means 0.
   *
   * @param {object} options The request options.
   * @returns {number} The `StreamType` mask.
   * @throws {TypeError} If the mask is not an integer from 0 to `STREAM_AUDIO_VIDEO`.
   */
  static _getRequestedStreams(options)
  {
    const { formatOptions = {} } = options;
    const streams = options.outputStreams ?? formatOptions.outputStreams ?? 0;
    if (!Number.isInteger(streams) || streams < 0 || streams > StreamType.STREAM_AUDIO_VIDEO)
    {
      throw new TypeError("Resource outputStreams requires a valid StreamType mask.");
    }
    return streams;
  }

  /**
   * BlueResMan.cpp:777-781: set a reader's initialization from the caller's flag and its time slice from
   * `loadObjectTimeSlice`, before its build. `BlueCastPtr<IRootReader>` reads the builder's `MAP_INTERFACE` table,
   * so this asks `QueryThisInterface`; a builder that is not a reader is built as it is.
   *
   * Fix (BlueResMan.cpp:777-786; Carbon known defect CE-486): Carbon sets the flag once, before CreateObjectWithYield,
   * which may then wait behind another build of the same reader, so a second caller's flag reaches the build under
   * way and its remaining objects take the wrong Initialize. Ours is called before every step of a build
   * (`_QueueObjectBuild`), so the build that runs always reads its own.
   *
   * @adapted JavaScript has no Stackless tasklets, so MAIN runs deferred starts and yielded steps.
   * @param {IBlueObjectBuilder} builder Parsed object-file builder.
   * @param {number} init The caller's `Be::LOADOBJECT_INIT_FLAG`.
   * @returns {void}
   */
  _PrepareBuilder(builder, init)
  {
    const reader = blueService.classes.QueryThisInterface(builder, IRootReader, builder.constructor, BEQI_SILENT);
    if (reader !== null)
    {
      reader.SetDoInitialize(init === LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE);
      reader.SetTimeSlice(this.loadObjectTimeSlice);
    }
  }
}

/**
 * Validate a caller's automatic purge policy. A field left out is not checked.
 *
 * @param {CjsResManAutoPurgePolicy} policy Caller policy.
 * @returns {void}
 * @throws {TypeError} If it is not an object, or its fields, limits or clock are invalid.
 */
function validateAutoPurgePolicy(policy)
{
  if (!policy || typeof policy !== "object" || Array.isArray(policy))
  {
    throw new TypeError("BlueResMan autoPurgePolicy must be an object, false, or null.");
  }

  const allowed = new Set([
    "maxIdleMilliseconds",
    "payloadMaxIdleMilliseconds",
    "now"
  ]);
  const unsupported = Object.keys(policy).filter(key => !allowed.has(key));
  if (unsupported.length)
  {
    throw new TypeError(`BlueResMan autoPurgePolicy does not support: ${unsupported.join(", ")}.`);
  }

  for (const name of [ "maxIdleMilliseconds", "payloadMaxIdleMilliseconds" ])
  {
    if (policy[name] !== undefined)
    {
      assertNonNegativeNumber(policy[name], `BlueResMan autoPurgePolicy.${name}`);
    }
  }
  if (policy.now !== undefined && typeof policy.now !== "function")
  {
    throw new TypeError("BlueResMan autoPurgePolicy.now must be a function.");
  }
}

/**
 * resMan's two callback managers, indexed by `BlueResManQueue` (see
 * `BlueResMan._threadQueues`): the main queue with one slot, as Carbon's
 * `Update`-mode manager has, and the background queue with one async slot per
 * load in flight.
 *
 * @param {number} loadingThreadCount Background slots.
 * @param {Function} onBackgroundSlotFree Called when a background slot frees or the queue resumes.
 * @returns {BlueCallbackMan[]} The managers.
 */
function createThreadQueues(loadingThreadCount, onBackgroundSlotFree)
{
  const queues = [];

  const main = new BlueCallbackMan();
  main.SetName("resMan main");
  queues[BlueResManQueue.BRMQ_MAIN] = main;

  const background = new BlueCallbackMan();
  background.SetName("resMan background");
  background.SetThreadCount(loadingThreadCount);
  background.SetSlotFreeCallback(onBackgroundSlotFree);
  queues[BlueResManQueue.BRMQ_BACKGROUND] = background;

  return queues;
}

// Carbon: `class BlueResMan : public IBlueResMan, public IBlueEvents`. Declared
// as calls - this folder cannot use decorator syntax (blue/index.js).
// The Cjs prefix identifies browser adaptations (workers, fetch and routes);
// carbon metadata identifies the native service whose responsibility it carries.

// Our two sweep tunables are doubles, so Blue reads their value and accepts a number; an untyped row reads null.
meta.decorateField(BlueResMan, "loadObjectCache", type.object.embed("MotherLode"));
meta.decorateField(BlueResMan, "backgroundLoadMemoryBudget", type.uint64);
meta.decorateField(BlueResMan, "backgroundLoadMemoryInUse", type.uint64);
for (const name of [ "loadObjectTimeSlice", "mainThreadTimeSlice", "mainThreadMaxTime", "loadQueueTimeAverage", "loadQueueTimeMax", "prepareQueueTimeAverage",
  "prepareQueueTimeMax" ]) meta.decorateField(BlueResMan, name, type.float32);
for (const name of [ "pendingLoads", "pendingPrepares", "preparesHandledLastTick", "preparesHandledPerTickMax", "preparesHandledTotal",
  "maxAllowedInPrepareQueue" ]) meta.decorateField(BlueResMan, name, type.uint32);
meta.decorateField(BlueResMan, "autoPurgeMaxIdleMilliseconds", type.float64);
// Carbon's method rows: BlueResMan_Blue.cpp:236-356.
be.define({
  name: "BlueResMan",
  // BlueResMan.h:21-23: the C++ base list, in Carbon's order.
  inherit: [ IBlueResMan, IBlueEvents ],
  interfaces: [ IBlueResMan ],
  // Left out: loadObjectCacheEnabled (BlueResMan_Blue.cpp:90-96), whose behaviour ours does not have.
  members: [
    [ be.ATTR, "loadObjectTimeSlice", be.READWRITE ],
    [ be.ATTR, "loadObjectCache", be.READ ],
    [ be.ATTR, "mainThreadTimeSlice", be.READWRITE ],
    [ be.ATTR, "mainThreadMaxTime", be.READWRITE ],
    [ be.ATTR, "backgroundLoadMemoryBudget", be.READWRITE ],
    [ be.ATTR, "backgroundLoadMemoryInUse", be.READ ],
    [ be.ATTR, "pendingLoads", be.READ ],
    [ be.ATTR, "pendingPrepares", be.READ ],
    [ be.ATTR, "preparesHandledLastTick", be.READ ],
    [ be.ATTR, "preparesHandledPerTickMax", be.READWRITE ],
    [ be.ATTR, "preparesHandledTotal", be.READ ],
    [ be.ATTR, "maxAllowedInPrepareQueue", be.READWRITE ],
    [ be.ATTR, "loadQueueTimeAverage", be.READ ],
    [ be.ATTR, "loadQueueTimeMax", be.READ ],
    [ be.ATTR, "prepareQueueTimeAverage", be.READ ],
    [ be.ATTR, "prepareQueueTimeMax", be.READ ],
    [ be.METHOD, "GetResource", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "GetResourceW", be.WRAP ],
    [ be.METHOD, "LoadObject", be.WRAP ],
    [ be.METHOD, "SaveObject" ],
    [ be.METHOD, "SaveObjectToYamlString" ],
    [ be.METHOD, "LoadObjectWithoutInitialize", be.WRAP ],
    [ be.METHOD, "LoadObjectFromYamlString" ],
    [ be.METHOD, "Wait", be.WRAP ],
    [ be.METHOD, "WaitUrgent", be.WRAP ],
    [ be.METHOD, "SetUrgentResourceLoads", be.WRAP ],
    [ be.METHOD, "ResetQueueStats", be.WRAP ],
    [ be.METHOD, "SetLoadingThreadPriority", be.WRAP ],
    [ be.METHOD, "SetLoadingThreadCount", be.WRAP ],
    // @adapted Carbon maps the exposed name to the script form (BlueResMan_Blue.cpp:346-348) and so does this row, but a
    // JavaScript call by that name reaches the native object form: a JavaScript class has one method namespace.
    [ be.METHOD, "RegisterResourceConstructor", be.WRAP, "RegisterScriptResourceConstructor" ],
    [ be.METHOD, "UnregisterResourceConstructor", be.WRAP ],
    [ meta.ATTR, "autoPurgeMaxIdleMilliseconds", meta.READWRITE ]
  ]
})(BlueResMan);
