// Source: blue/include/BlueAsyncRes.h
// Source: blue/src/BlueAsyncRes.cpp
// Source: blue/src/BlueAsyncRes_Blue.cpp
import { exposure as be } from "#be";
import { type, meta } from "#schema";
import { ResourceHandlerMode } from "../../global/consts/resourceHandlerMode.js";
import { blue } from "../blue.js";
import { getRegisteredClassName } from "#exposure/className";
import { IBlueCallbackMan } from "../interfaces/IBlueCallbackMan.js";
import { BlueResManQueue } from "../interfaces/IBlueResMan.js";
import { IBlueResource } from "../interfaces/IBlueResource.js";
import * as CcpLog from "#logging";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { BlueStatistics } from "../services/BlueStatistics.js";

/**
 * A resource loaded on the manager's background queue and prepared on its main
 * queue, notifying registered targets when it finishes.
 *
 * Carbon: BlueAsyncRes (blue/include/BlueAsyncRes.h:30-191)
 *
 * Subclasses provide `_DoLoad` and `_DoPrepare`. JavaScript is single-threaded,
 * so Carbon's `CcpAtomic<uint32_t>` flags are plain booleans. Carbon's
 * notify targets live on resMan, which dispatches completion and release
 * callbacks through expiring owner links.
 *
 * @abstract
 */
export class BlueAsyncRes extends IBlueResource
{
  /**
   * `LoadingResult` - what `_DoLoad` reports (BlueAsyncRes.h:106-109).
   *
   * @carbon
   */
  static LoadingResult = Object.freeze({
    LR_FAILED: 0,
    LR_SUCCESS: 1,
    LR_SUCCESS_DONTNOTIFY: 2
  });

  /** `m_path` - the resource path, query included. */
  _path = "";

  /** `m_ext` - the requested extension. */
  _ext = "";

  /**
   * `m_queryArguments` - the parsed `?name=value&...` pairs, as `[name, value]`.
   *
   * @carbon
   */
  _queryArguments = [];

  /**
   * `m_dataStream` - the open file during `_LoadAsync`: `{ form, data }` from the paths service.
   *
   * @carbon
   */
  _dataStream = null;

  /**
   * `m_reservedMemory` - background-load memory reserved for the open stream.
   *
   * @carbon
   */
  _reservedMemory = 0;

  /**
   * `m_isLoading` - the resource is being loaded or prepared.
   *
   * @carbon
   */
  _isLoading = false;

  /**
   * `m_isPrepared` - loading and preparing finished, successfully or not.
   *
   * @carbon
   */
  _isPrepared = false;

  /**
   * `m_loadSucceeded` - the load phase succeeded.
   *
   * @carbon
   */
  _loadSucceeded = false;

  /**
   * `m_notify` - notify targets when prepare finishes.
   *
   * @carbon
   */
  _notify = true;

  /**
   * `m_isGood` - load and prepare both succeeded.
   *
   * @carbon
   */
  _isGood = false;

  /**
   * `m_loadCbId` - the background-queue request, while load is scheduled.
   *
   * @carbon
   */
  _loadCbId = 0;

  /**
   * `m_prepareCbId` - the main-queue request, while prepare is scheduled.
   *
   * @carbon
   */
  _prepareCbId = 0;

  /**
   * `m_isUrgent` - urgent loads were on when this resource was queued.
   *
   * @carbon
   */
  _isUrgent = false;

  /**
   * `m_isForcedSynchronous` - load starts at `Initialize` instead of on the queue.
   *
   * @carbon
   */
  _isForcedSynchronous = false;

  /**
   * The browser request options beside Carbon's `m_path`, `m_ext`,
   * `m_queryArguments`, `m_isUrgent` and `m_isForcedSynchronous`: source,
   * format options and loader options, as resMan captured them.
   *
   * Carbon reads from its file system by path alone; a browser read also names its source and decoding options, and a released or purged resource needs them to load again.
   *
   * @type {object}
   */
  _request = {};

  /**
   * The current load attempt, while load or prepare is scheduled: the browser
   * form of Carbon's `m_loadCbId`/`m_prepareCbId`, or null.
   *
   * The promise behind `Ready` and the token late asynchronous results are checked against; Carbon's callback ids cancel a queued call, but a browser read is already in flight and can only be ignored.
   *
   * @type {object|null}
   */
  _loadAttempt = null;

  /**
   * Why the last attempt failed or was cancelled, or null.
   *
   * Carbon logs a failure and keeps only `m_isGood`; callers here await `Ready` and need the reason it rejects with.
   *
   * @type {Error|null}
   */
  _loadError = null;

  /**
   * resMan's purge dropped this resource's data; the next renewal revives it.
   *
   * Carbon's purge releases the object itself; ours keeps the handle its owners hold and reloads it in place.
   *
   * @type {boolean}
   */
  _isPurged = false;

  /**
   * Automatic revivals since the last good load, capped by
   * `BlueResMan.maxReloadAttempts`.
   *
   * Belongs with `_isPurged`; Carbon has no revival.
   *
   * @type {number}
   */
  _revivalAttempts = 0;

  /**
   * `isGood` (MAP_PROPERTY_READONLY, _Blue.cpp:15-23).
   *
   * @implemented
   * @returns {boolean} The value of `IsGood`, called with no owner.
   */
  get isGood()
  {
    return this.IsGood();
  }

  /**
   * `isPrepared` (MAP_PROPERTY_READONLY, _Blue.cpp:24-29).
   *
   * @implemented
   * @returns {boolean} The value of `IsPrepared`.
   */
  get isPrepared()
  {
    return this.IsPrepared();
  }

  /**
   * `isLoading` (MAP_PROPERTY_READONLY, _Blue.cpp:30-35).
   *
   * @implemented
   * @returns {boolean} The value of `IsLoading`.
   */
  get isLoading()
  {
    return this.IsLoading();
  }

  /**
   * Carbon: BlueAsyncRes::Shutdown (blue/src/BlueAsyncRes.cpp:47-58)
   *
   * Cancels a pending load, then gives the subclass its `_OnShutdown`.
   *
   * @implemented
   * @carbon
   */
  Shutdown()
  {
    // BLUE_STATS_ZONE (BlueAsyncRes.cpp:50).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlueAsyncRes::Shutdown");
    if (this._isLoading)
    {
      this.CancelPendingLoad();
    }

    this._OnShutdown();
    TelemetryZone.end(zone);
  }

  /**
   * Carbon: BlueAsyncRes::ForceSynchronousLoad (blue/src/BlueAsyncRes.cpp:349-352)
   *
   * @implemented
   * @carbon
   */
  ForceSynchronousLoad()
  {
    this._isForcedSynchronous = true;
  }

  /**
   * Cancel this attempt; late asynchronous results cannot mutate the next one.
   *
   * @implemented
   * @carbon
   */
  CancelPendingLoad()
  {
    // BLUE_STATS_ZONE (BlueAsyncRes.cpp:236).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlueAsyncRes/CancelPendingLoad");
    blue.resMan._CancelResourceLoad(this);
    if (this._loadCbId)
    {
      blue.resMan.CancelFromQueue(BlueResManQueue.BRMQ_BACKGROUND, this._loadCbId);
      this._loadCbId = 0;
    }
    if (this._prepareCbId)
    {
      blue.resMan.CancelFromQueue(BlueResManQueue.BRMQ_MAIN, this._prepareCbId);
      this._prepareCbId = 0;
    }
    this._isLoading = false;
    this._CleanupLoadData();
    this._CloseStream();
    TelemetryZone.end(zone);
  }

  /**
   * Carbon: BlueAsyncRes::Reload (blue/src/BlueAsyncRes.cpp:370-375)
   *
   * @implemented
   */
  Reload()
  {
    blue.resMan._LogResourceEvent(this, "reloaded", "Reloading %s", this.GetPath());
    // Carbon opens the file afresh. Browser source/format caches must not join
    // the cancelled read or return its retained bytes for this explicit reload.
    blue.resMan.InvalidateReadCache(this.GetFilePath(), blue.resMan._GetResourceRequest(this));
    this.CancelPendingLoad();
    this._NotifyReleaseCachedData();
    this.Initialize(this._path, this._ext);
  }

  /**
   * Carbon: BlueAsyncRes::Initialize (blue/include/BlueAsyncRes.h:67-70)
   *
   * @implemented
   * @param {string} name Resource path, optionally with a `?query`.
   * @param {string} ext Requested extension.
   * @carbon
   */
  Initialize(name, ext)
  {
    this._InitializeImpl(name, ext);
  }

  /**
   * Carbon: BlueAsyncRes::GetPath (blue/include/BlueAsyncRes.h:72-75)
   *
   * @implemented
   * @returns {string}
   * @carbon
   */
  GetPath()
  {
    return this._path;
  }

  /**
   * Carbon: BlueAsyncRes::GetExt (blue/include/BlueAsyncRes.h:77-80)
   *
   * @implemented
   * @returns {string}
   * @carbon
   */
  GetExt()
  {
    return this._ext;
  }

  /**
   * Carbon: BlueAsyncRes::IsLoading (blue/include/BlueAsyncRes.h:82-85)
   *
   * @implemented
   * @returns {boolean}
   */
  IsLoading()
  {
    return this._isLoading;
  }

  /**
   * Carbon: BlueAsyncRes::IsPrepared (blue/include/BlueAsyncRes.h:87-90)
   *
   * @implemented
   * @returns {boolean}
   */
  IsPrepared()
  {
    return this._isPrepared;
  }

  /**
   * Registers an owner for this resource's cached-data notifications.
   * Carbon: BlueAsyncRes::AddNotifyTarget (blue/src/BlueAsyncRes.cpp:261-290).
   * @carbon
   * @adapted Expiring JavaScript links live in resMan.notify; repeated Add renews the link rather than asserting as Carbon does.
   * @param {IBlueAsyncResNotifyTarget} owner The owner receiving resource callbacks.
   * @returns {void}
   */
  AddNotifyTarget(owner)
  {
    blue.resMan.notify.Add(owner, this);
  }

  /**
   * Removes this resource's cached-data notification link to an owner.
   * Carbon: BlueAsyncRes::RemoveNotifyTarget (blue/src/BlueAsyncRes.cpp:292-347).
   * @carbon
   * @adapted Expiring JavaScript links live in resMan.notify; an unregistered owner is ignored rather than logged as Carbon does.
   * @param {IBlueAsyncResNotifyTarget} owner The previously registered owner.
   * @returns {void}
   */
  RemoveNotifyTarget(owner)
  {
    blue.resMan.notify.Remove(owner, this);
  }

  /**
   * Carbon: BlueAsyncRes::IsGood (blue/include/BlueAsyncRes.h:92-95)
   *
   * Renews this resource and the calling owner's link before answering. A failed
   * load stays failed until an explicit Reload.
   *
   * @adapted Native references guarantee lifetime; manager links expire without use
   *   to renew both the resource and its owner links in JavaScript.
   * @param {object} [owner] Registered owner using derived resource data.
   * @returns {boolean}
   * @throws {Error} When the owner holds this resource without a notify link: it never registered, or kept the
   *   resource after RemoveCachedData.
   */
  IsGood(owner)
  {
    this.KeepAlive();
    if (owner !== undefined && !blue.resMan.notify.KeepAlive(owner, this))
    {
      const name = getRegisteredClassName(owner.constructor) ?? "<unregistered>";
      throw new Error(`${name} holds ${this.GetPath()} without a notify link: it never registered, or kept it after RemoveCachedData.`);
    }
    return this._isGood;
  }

  /**
   * Carbon: BlueAsyncRes::GetFilePath (blue/src/BlueAsyncRes.cpp:444-455)
   *
   * @implemented
   * @returns {string} The path without its query.
   * @carbon
   */
  GetFilePath()
  {
    const query = this._path.indexOf("?");
    return query !== -1 ? this._path.substring(0, query) : this._path;
  }

  /**
   * Carbon: BlueAsyncRes::GetQuery (blue/src/BlueAsyncRes.cpp:457-468)
   *
   * @implemented
   * @returns {string} The query after `?`, or an empty string.
   * @carbon
   */
  GetQuery()
  {
    const query = this._path.indexOf("?");
    return query !== -1 ? this._path.substring(query + 1) : "";
  }

  /**
   * Carbon InitializeImpl (BlueAsyncRes.cpp:191-230), including its urgent-mode read.
   *
   * @adapted resMan retains the promise and cancellation token for asynchronous I/O.
   * @param {string} name
   * @param {string} ext
   * @carbon
   */
  _InitializeImpl(name, ext)
  {
    // BLUE_STATS_ZONE (BlueAsyncRes.cpp:194).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlueAsyncRes/Initialize");
    try
    {
      this._queryArguments = [];
      const query = name.indexOf("?");
      if (query !== -1) this._ParseQuery(name.substring(query + 1));
      this._path = name;
      this._ext = ext;
      this._isPrepared = false;
      this._isGood = false;
      if (!name.length) return;

      this._isLoading = true;
      this._loadSucceeded = false;
      if (!this._isForcedSynchronous) this._isUrgent = blue.resMan.IsUrgentResourceLoads();
      blue.resMan._StartResourceLoad(this);
      if (this._isForcedSynchronous)
      {
        this._LoadAsync();
      }
      else
      {
        const flags = this._isUrgent ? IBlueCallbackMan.BCBF_URGENT : 0;
        this._loadCbId = blue.resMan.AddToQueue(BlueResManQueue.BRMQ_BACKGROUND, BlueAsyncRes._staticLoadAsync, this, flags);
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon: BlueAsyncRes::DoLoad (blue/include/BlueAsyncRes.h:112)
   *
   * Subclasses read `_dataStream` here.
   *
   * @implemented
   * @returns {number|Promise<number>} A `BlueAsyncRes.LoadingResult`.
   * @carbon
   */
  _DoLoad()
  {
    return BlueAsyncRes.LoadingResult.LR_FAILED;
  }

  /**
   * Carbon: BlueAsyncRes::DoPrepare (blue/include/BlueAsyncRes.h:113)
   *
   * @implemented
   * @returns {boolean} Whether preparation succeeded.
   * @carbon
   */
  _DoPrepare()
  {
    return false;
  }

  /**
   * Open the query-free path through Blue's configured source.
   *
   * @adapted the existing manager read cache preserves worker/source execution;
   *   this already-queued callback must not enqueue a second background read.
   * @returns {Promise<boolean>}
   * @carbon
   */
  async _DoOpenStream()
  {
    const attempt = blue.resMan._GetResourceLoad(this);
    // Share one read context with decoding: a reload invalidates prior bytes
    // once, rather than invalidating its newly retained source at format read.
    const read = blue.resMan._BeginReadOperation(this.GetFilePath(), blue.resMan._GetResourceRequest(this));
    attempt.request = read.options;
    const data = await blue.resMan.ReadResource(this.GetFilePath(), read.options);
    blue.resMan._AssertResourceLoad(this, attempt);
    blue.resMan._LogResourceEvent(this, "read", "Read %s (%d bytes)", this.GetPath(), data === null ? 0 : data.byteLength ?? 0);
    this._dataStream = data === null ? null : { form: "bytes", data };
    return this._dataStream !== null;
  }

  /**
   * Carbon: BlueAsyncRes::OnShutdown (blue/include/BlueAsyncRes.h:123)
   *
   * @implemented
   * @carbon
   */
  _OnShutdown() {}

  /**
   * resMan ends resources; the graph never does.
   *
   * @returns {boolean} False, always.
   */
  Destruct()
  {
    return false;
  }

  /**
   * Carbon: BlueAsyncRes::CleanupLoadData (blue/include/BlueAsyncRes.h:127)
   *
   * @implemented
   * @carbon
   */
  _CleanupLoadData() {}

  /**
   * Carbon: BlueAsyncRes::StaticLoadAsync (blue/src/BlueAsyncRes.cpp:71-75)
   *
   * The load is asynchronous; its promise goes back to the callback manager,
   * which holds the queue slot until it settles.
   *
   * @implemented
   * @param {BlueAsyncRes} context The resource, the queue entry's context.
   * @returns {Promise<void>}
   * @carbon
   */
  static _staticLoadAsync(context)
  {
    return context._LoadAsync();
  }

  /**
   * Native load phase, with asynchronous reads and attempt cancellation guards.
   *
   * @adapted logical background work queues prepare on MAIN even on the same
   *   JavaScript thread, so the existing main-thread time slice remains effective.
   * @adapted the warning of a failed load (BlueAsyncRes.cpp:131) ends with the reason, which Carbon does not have here.
   * @returns {Promise<void>}
   * @carbon
   */
  async _LoadAsync()
  {
    // BLUE_STATS_ZONE (BlueAsyncRes.cpp:81).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlueAsyncRes/LoadAsync");
    try
    {
      const attempt = blue.resMan._GetResourceLoad(this);
      let result = BlueAsyncRes.LoadingResult.LR_FAILED;
      let failure = null;
      try
      {
        if (await this._DoOpenStream())
        {
          blue.resMan._AssertResourceLoad(this, attempt);
          // A class that opens its own source holds no stream here.
          this._reservedMemory = this._dataStream === null ? 0 : this._dataStream.data.byteLength || 0;
          blue.resMan.ReserveBackgroundLoadMemory(this._reservedMemory);
          result = await this._DoLoad();
          blue.resMan._AssertResourceLoad(this, attempt);
        }
      }
      catch (error)
      {
        failure = error;
      }
      if (!blue.resMan._IsResourceLoadCurrent(this, attempt)) return;

      this._CloseStream();
      this._loadCbId = 0;
      this._loadSucceeded = result !== BlueAsyncRes.LoadingResult.LR_FAILED && !failure;
      this._notify = result !== BlueAsyncRes.LoadingResult.LR_SUCCESS_DONTNOTIFY;
      if (this._loadSucceeded)
      {
        blue.resMan._LogResourceEvent(this, "decoded", "Decoded %s", this.GetPath());
      }
      else
      {
        const reason = failure || new Error("Failed to load resource: " + this.GetPath());
        blue.resMan._RecordResourceFailure(this, reason);
        CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("blue"), "BlueAsyncRes::LoadAsync: Failed to load '%S': %s", this.GetPath(), reason.message);
      }
      const flags = this._isUrgent ? IBlueCallbackMan.BCBF_URGENT : 0;
      this._prepareCbId = blue.resMan.AddToQueue(BlueResManQueue.BRMQ_MAIN,
        this._loadSucceeded ? BlueAsyncRes._staticPrepareAsync : BlueAsyncRes._staticFailedLoadNotify,
        this, flags);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon: BlueAsyncRes::StaticPrepareAsync (blue/src/BlueAsyncRes.cpp:138-142)
   *
   * @implemented
   * @param {BlueAsyncRes} context The resource, the queue entry's context.
   * @carbon
   */
  static _staticPrepareAsync(context)
  {
    context._PrepareAsync();
  }

  /**
   * Complete the native prepare phase and settle the manager operation before notifying owners.
   *
   * @implemented
   * @carbon
   */
  _PrepareAsync()
  {
    // BLUE_STATS_ZONE (BlueAsyncRes.cpp:148).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlueAsyncRes/PrepareAsync");
    try
    {
      const attempt = blue.resMan._GetResourceLoad(this);
      if (!blue.resMan._IsResourceLoadCurrent(this, attempt)) return;
      let good = false;
      try
      {
        good = this._DoPrepare();
        if (typeof good !== "boolean") throw new TypeError("Resource prepare must return a boolean.");
        this._CleanupLoadData();
      }
      catch (error)
      {
        blue.resMan._RecordResourceFailure(this, error);
        good = false;
      }
      if (!blue.resMan._IsResourceLoadCurrent(this, attempt)) return;
      this._prepareCbId = 0;
      this._isPrepared = true;
      this._isLoading = false;
      this._isGood = good;
      blue.resMan._FinishResourceLoad(this);
      if (!good) blue.resMan.notify.ReleaseCachedData(this);
      else if (this._notify) this._NotifyRebuildCachedData();
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

    /**
   * Carbon StaticFailedLoadNotify (BlueAsyncRes.cpp:160-189).
   *
   * @adapted the resource also clears its queue id, records itself bad and
   *   settles resMan's load operation, so a waiting caller learns of the
   *   failure; it stays prepared but bad until an explicit Reload. Carbon's
   *   null-context check is dropped: the entry is always queued with its
   *   resource.
   * @param {BlueAsyncRes} context The resource, the queue entry's context.
   * @returns {void}
     * @carbon
   */
  static _staticFailedLoadNotify(context)
  {
    const resource = context;
    resource._prepareCbId = 0;
    resource._isPrepared = true;
    resource._loadSucceeded = false;
    resource._isLoading = false;
    resource._isGood = false;
    resource._CleanupLoadData();
    blue.resMan._FinishResourceLoad(resource);
    blue.resMan.notify.ReleaseCachedData(resource);
  }

  /**
   * Carbon: BlueAsyncRes::CloseStream (blue/src/BlueAsyncRes.cpp:392-404)
   *
   * Releases the reserved background-load memory and drops the stream.
   *
   * @implemented
   * @carbon
   */
  _CloseStream()
  {
    if (this._reservedMemory)
    {
      blue.resMan.ReleaseBackgroundLoadMemory(this._reservedMemory);
      this._reservedMemory = 0;
    }

    if (this._dataStream)
    {
      this._dataStream = null;
    }
  }

  /**
   * Carbon: BlueAsyncRes::NotifyRebuildCachedData (blue/src/BlueAsyncRes.cpp:354-360)
   *
   * @adapted resMan owns expiring links instead of a per-resource target list.
   * @carbon
   */
  _NotifyRebuildCachedData()
  {
    blue.resMan.notify.RebuildCachedData(this);
  }

  /**
   * Carbon: BlueAsyncRes::NotifyReleaseCachedData (blue/src/BlueAsyncRes.cpp:362-368)
   *
   * @adapted resMan owns expiring links because JavaScript cannot guarantee
   *   destructor unregistration. The resource retains no target list.
   * @carbon
   */
  _NotifyReleaseCachedData()
  {
    blue.resMan.notify.ReleaseCachedData(this);
  }

  /**
   * Carbon: BlueAsyncRes::SetPrepared (blue/src/BlueAsyncRes.cpp:60-63)
   *
   * @implemented
   * @param {boolean} prepared
   * @carbon
   */
  _SetPrepared(prepared)
  {
    this._isPrepared = !!prepared;
  }

  /**
   * Carbon: BlueAsyncRes::SetGood (blue/src/BlueAsyncRes.cpp:66-69)
   *
   * @implemented
   * @param {boolean} good
   * @carbon
   */
  _SetGood(good)
  {
    this._isGood = !!good;
  }

  /**
   * Carbon: BlueAsyncRes::ParseQuery (blue/src/BlueAsyncRes.cpp:406-430)
   *
   * Splits `name=value&name&...` into `[name, value]` pairs; a bare name has an
   * empty value.
   *
   * @implemented
   * @param {string} query The text after `?`.
   * @carbon
   */
  _ParseQuery(query)
  {
    const end = query.length;
    let start = 0;
    while (start < end)
    {
      let amp = query.indexOf("&", start);
      if (amp === -1)
      {
        amp = end;
      }
      const eq = query.indexOf("=", start);
      const argument = eq !== -1 && eq < amp
        ? [ query.substring(start, eq), query.substring(eq + 1, amp) ]
        : [ query.substring(start, amp), "" ];
      this._queryArguments.push(argument);
      start = amp + 1;
    }
  }

  /**
   * Carbon: BlueAsyncRes::FindFirstQueryArgumentByName (blue/src/BlueAsyncRes.cpp:432-442)
   *
   * @implemented
   * @param {string} name Argument name.
   * @returns {Array<string>|null} The first `[name, value]` pair with that name.
   * @carbon
   */
  _FindFirstQueryArgumentByName(name)
  {
    for (const argument of this._queryArguments)
    {
      if (argument[0] === name)
      {
        return argument;
      }
    }
    return null;
  }


  /**
   * Whether a BlueAsyncRes is the result (RESOURCE) or carries one (OBJECT).
   * Carbon's LoadObject blocks and returns the built object. Ours is
   * asynchronous, so the in-flight object read is carried by CjsLoadingObject,
   * which extends BlueAsyncRes to reuse resMan's pipeline and overrides this
   * with OBJECT. Resource discovery (GetResources, the schema's resources
   * bucket) and resMan's handle-or-payload choice read it from the class.
   *
   * Forced divergence: an asynchronous LoadObject needs a carrier that Carbon's blocking read does not.
   *
   * @type {string}
   */
  static resourceHandlerMode = ResourceHandlerMode.RESOURCE;

  /** Browser renewal timestamp, read by MotherLode without allocating per frame. */
  _lastUsedTime = 0;

  /**
   * Ours, not a Carbon method: renew use; only a policy-purged resource revives, through its native Reload.
   *
   * @implemented
   */
  KeepAlive()
  {
    blue.resMan._KeepResourceAlive(this);
  }
}

// Field order follows BlueAsyncRes_Blue.cpp.
meta.decorateField(BlueAsyncRes, "_path", type.wstring);
meta.decorateField(BlueAsyncRes, "_ext", type.wstring);
meta.decorateField(BlueAsyncRes, "isGood", type.boolean);
meta.decorateField(BlueAsyncRes, "isPrepared", type.boolean);
meta.decorateField(BlueAsyncRes, "isLoading", type.boolean);
// Carbon: BLUE_DEFINE_ABSTRACT( BlueAsyncRes ) (BlueAsyncRes_Blue.cpp:6).
be.define({
  name: "BlueAsyncRes",
  abstract: true,
  interfaces: [ IBlueResource ],
  members: [
    [ be.ATTR, "path", be.READ, "_path" ],
    [ be.ATTR, "ext", be.READ, "_ext" ],
    [ be.PROP_RO, "isGood" ],
    [ be.PROP_RO, "isPrepared" ],
    [ be.PROP_RO, "isLoading" ],
    [ be.METHOD, "Reload", be.WRAP ],
    [ be.METHOD, "IsLoading", be.WRAP ],
    [ be.METHOD, "IsPrepared", be.WRAP ],
    [ be.METHOD, "IsGood", be.WRAP ]
  ],
  // BlueAsyncRes.h:30-31: the C++ base list, in Carbon's order.
  inherit: [ IBlueResource ],
})(BlueAsyncRes);




