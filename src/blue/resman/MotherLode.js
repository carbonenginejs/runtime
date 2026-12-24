import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { meta, type } from "#schema";
import * as CcpLog from "#logging";
import { blue as blueService } from "../blue.js";

import { assertNonNegativeInteger, assertNonNegativeNumber } from "#utils/validation";

// Source: blue/include/IMotherLode.h
// Source: blue/src/MotherLode.h
// Source: blue/src/MotherLode.cpp
import { normalizeResourcePath } from "#utils/path";
import { ICacheable } from "../interfaces/ICacheable.js";
import { IBlueResource } from "../interfaces/IBlueResource.js";
import { IRoot } from "#exposure/IRoot";
import { IBlueEvents } from "../interfaces/IBlueEvents.js";
import { IMotherLode } from "../interfaces/IMotherLode.js";
import { BlueResMan } from "./BlueResMan.js";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { BlueStatistics } from "../services/BlueStatistics.js";

/**
 * `s_ml = CCP_LOG_DEFINE_CHANNEL( "MotherLode" )` (MotherLode.cpp:36): the cache's log channel. Its messages are
 * Carbon's, with the entry's key where Carbon prints the object's address (`%p`), as JavaScript has no address.
 */
const s_ml = CcpLog.CCP_LOG_DEFINE_CHANNEL("MotherLode", "blue");

/** Bytes in one megabyte, for the cache sizes below. */
const MEGABYTE = 1024 * 1024;

/**
 * The initial cache budget: 256 MB, where Carbon's `mMaxMemUsage` starts at
 * 32 MB (MotherLode.cpp:44). Adapted: Carbon counts native memory with
 * textures on the GPU, while ours counts resources whose CPU-side copies are
 * far larger, so 32 MB held only a handful of entries and purged the rest.
 */
const DEFAULT_CACHE_SIZE = 256 * MEGABYTE;

/**
 * `BlueClasses.BLUEQIOPT.BEQI_SILENT`, written out because importing
 * BlueClasses reaches CjsBlue, which builds the resMan that owns this registry.
 */
const BEQI_SILENT = 0x1;

/**
 * Construction options for {@link MotherLode}.
 *
 * @typedef {object} CjsMotherLodeOptions
 * @property {() => number} [now] Returns a non-negative timestamp for activity diagnostics.
 * @property {number} [cacheSize] Initial byte budget for cached entries.
 */

/**
 * Canonical insertion and record-metadata options.
 *
 * @typedef {object} CjsMotherLodeInsertOptions
 * @property {boolean} [replace=true] Whether an existing different resource may be displaced.
 * @property {boolean} [cacheable=true] Carbon's `allowCaching` (`IMotherLode::CACHING_ALLOWED`):
 *   whether the entry may enter the cache once unused, if its class is `ICacheable`.
 * @property {number} [frame] Explicit non-negative activity frame; otherwise the counter advances.
 * @property {number} [time] Explicit non-negative activity timestamp; otherwise `now()` is called.
 */

/**
 * Explicit inactivity-sweep policy for {@link MotherLode#PurgeInactive}.
 * At least one identity or payload limit must be supplied for work to occur.
 * When both frame and time limits exist, reaching either limit is sufficient.
 *
 * @typedef {object} CjsMotherLodePurgeOptions
 * @property {number} [frame] Current non-negative activity frame; otherwise the registry advances once.
 * @property {number} [time] Current non-negative timestamp in milliseconds; otherwise `now()` is called.
 * @property {number} [maxIdleFrames] Frames after which an unlocked identity is removed and cleaned.
 * @property {number} [maxIdleMilliseconds] Milliseconds after which an unlocked identity is removed and cleaned.
 * @property {number} [payloadMaxIdleFrames] Frames after which an unlocked CPU payload is released.
 * @property {number} [payloadMaxIdleMilliseconds] Milliseconds after which an unlocked CPU payload is released.
 */

/**
 * Result from one explicit inactivity sweep.
 *
 * @typedef {object} CjsMotherLodePurgeResult
 * @property {number} frame Sweep activity frame.
 * @property {number} time Sweep timestamp in milliseconds.
 * @property {number} purged Number of canonical identities removed and cleaned.
 * @property {number} payloadsReleased Number of payloads released while retaining their identities.
 * @property {number} cached Number of expired identities that entered the cache instead of being purged.
 * @property {number} locked Number of locked identities skipped by the sweep.
 * @property {readonly string[]} purgedKeys Canonical identities removed by the sweep.
 * @property {readonly string[]} payloadKeys Canonical identities whose payload lease expired.
 * @property {readonly string[]} cachedKeys Canonical identities that entered the cache.
 */

/**
 * Result from one cache housekeeping pass (`MotherLode::Housekeeping`).
 *
 * Cached entries count their `ICacheable.GetMemoryUsage`; an entry whose size
 * is still pending counts nothing until it is known.
 *
 * @typedef {object} CjsMotherLodeCacheTrimResult
 * @property {number} cacheSize Configured byte budget.
 * @property {number} beforeBytes Cached bytes once pending sizes were settled, before trimming.
 * @property {number} afterBytes Cached bytes after housekeeping.
 * @property {number} evictedBytes Cached bytes removed successfully.
 * @property {boolean} overBudget Whether retained cached records still exceed the budget.
 * @property {number} evicted Number of complete canonical identities removed, including
 *   pending entries whose known size could not be cached.
 * @property {number} failed Number of candidate identities that reported cleanup or purge-state failure.
 * @property {readonly string[]} evictedKeys Canonical identities removed oldest-first.
 * @property {readonly string[]} failedKeys Canonical identities that reported a failure.
 */

/**
 * What one housekeeping pass did, while it runs.
 * @typedef {object} CjsMotherLodeHousekeeping
 * @property {string[]} evictedKeys Canonical identities removed oldest-first.
 * @property {string[]} failedKeys Canonical identities that reported a failure.
 * @property {Error[]} errors The failures.
 * @property {number} beforeBytes Cached bytes once pending sizes were settled, before trimming.
 * @property {number} evictedBytes Cached bytes removed successfully.
 */

/**
 * Activity-update options accepted by {@link MotherLode#KeepAlive}.
 *
 * @typedef {object} CjsMotherLodeActivityOptions
 * @property {number} [frame] Explicit non-negative activity frame; otherwise the counter advances.
 * @property {number} [time] Explicit non-negative activity timestamp; otherwise `now()` is called.
 */

/**
 * Result returned by {@link MotherLode#Insert}.
 *
 * @typedef {object} CjsMotherLodeInsertResult
 * @property {string} key Canonical resolved identity key.
 * @property {object|Function} resource Resource that owns the canonical identity after the call.
 * @property {boolean} inserted Whether the supplied resource was newly registered.
 * @property {boolean} replaced Whether a different registered resource was displaced.
 * @property {object|Function|null} displaced Previous resource returned after successful cleanup or retention.
 */

/**
 * Diagnostic snapshot returned by {@link MotherLode#GetStats}.
 *
 * @typedef {object} CjsMotherLodeStats
 * @property {number} count Compatibility identity count.
 * @property {number} size Canonical identity count.
 * @property {number} live Carbon's n_live: the cached entries, pending ones included (MotherLode.cpp:195-196; CE-387).
 * @property {number} cached Carbon's n_cached: the entries in use (MotherLode.cpp:197-198; CE-387).
 * @property {number} locked Number of entries with at least one eviction lock.
 * @property {number} payloads Number of entries currently retaining a CPU payload.
 * @property {number} bytes Memory use reported by cached entries (Carbon's `c_mem`).
 * @property {number} cacheBytes The same total, kept under its former name.
 * @property {number} cacheSize Configured byte budget.
 * @property {number} activityFrame Highest activity frame observed by this registry.
 * @property {Readonly<Record<string, number>>} states Resource count grouped by state name.
 * @property {readonly string[]} paths Unique resource paths in encounter order.
 */

/**
 * Strong, deterministic JavaScript resource registry.
 *
 * Carbon moves a resource from weak live registration into a strong LRU cache
 * when its last reference goes (`WeakRefNotify`, MotherLode.cpp:329-401).
 * JavaScript cannot see references go, so an inactivity sweep's expiry stands
 * in for it: an expired entry whose class maps `ICacheable` enters the cache,
 * sized by its own `GetMemoryUsage`, and `TrimCache` drops the oldest while the
 * total is over budget. Every other expired entry is purged. Use takes an
 * entry back out of the cache, as Carbon's `Lookup` does (:149-157).
 *
 * Carbon: MotherLode (blue/src/MotherLode.h:50)
 */
export class MotherLode extends IMotherLode
{

  /** Whether the cache is started, between Startup and Shutdown. */
  _active = false;
  /** The latest activity frame a purge was told of. */
  _activityFrame = 0;
  /**
   * The cache sizes a settings UI offers, in bytes, stepping by a factor of 4.
   * Any non-negative
   * integer is still accepted by `SetCacheSize`.
   *
   * Carbon has a single budget and no presets.
   */
  static cacheSizePresets = [ 16 * MEGABYTE, 64 * MEGABYTE, 256 * MEGABYTE, 1024 * MEGABYTE, 4096 * MEGABYTE ];

  /** The byte budget a purge trims the cache to. */
  _cacheSize = DEFAULT_CACHE_SIZE;
  /** The cached resources by key. */
  _entries = new Map();
  /** The next cache sequence number, which orders entries by when they were cached. */
  _nextCacheSequence = 1;
  /** Carbon's `mLRU` (MotherLode.h:173): the cached entries whose size is known, oldest first. */
  _lru = new Set();
  /** Carbon's `mPending` (MotherLode.h:177): the cached entries whose size is not known yet. */
  _pending = new Set();
  /** Carbon's `mMemUsage` (MotherLode.h:180): the bytes the entries in the LRU hold. */
  _memUsage = 0;
  /** The clock the cache reads activity time from. */
  _now = defaultNow;

  /**
   * `mVerbose` [READWRITE] (MotherLode.cpp:47): logs what the cache does to its channel, where Carbon does: inserts,
   * lookups, entries offered to the cache and their sizes, and trimming. The key stands in for the object's address
   * Carbon prints.
   */
  verbose = false;

  /**
   * Create an active deterministic resource registry.
   *
   * @param {CjsMotherLodeOptions} [options={}] Clock and recorded-byte cache configuration.
   * @throws {TypeError} If options, the clock, or the cache byte budget are invalid.
   */
  constructor(options = {})
  {
    super();
    if (!options || typeof options !== "object" || Array.isArray(options))
    {
      throw new TypeError("MotherLode options must be an object.");
    }
    if (options.now !== undefined)
    {
      if (typeof options.now !== "function")
      {
        throw new TypeError("MotherLode now must be a function.");
      }
      this._now = options.now;
    }
    if (options.cacheSize !== undefined)
    {
      this.SetCacheSize(options.cacheSize);
    }
    this.Startup();
  }

  /**
   * `~MotherLode` (MotherLode.cpp:51-54): clears every object.
   *
   * Carbon: ~MotherLode (blue/src/MotherLode.cpp:51-54)
   *
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this.Clear();
  }

  /**
   * Activate resource registration without changing existing entries.
   * Repeated calls are idempotent.
   *
   * @adapted registers for no ticks, where Carbon's registers with `BeOS`: resMan's `Update` runs `TrimCache`; returns the registry
   * @returns {MotherLode} This registry.
   */
  Startup()
  {
    this._active = true;
    return this;
  }

  /**
   * Stop registration and deterministically remove every owned entry.
   * Default cleanup destroys attached adapter allocations and releases CPU
   * payloads. Repeated calls are idempotent after a successful cleanup.
   *
   * @adapted unregisters no ticks, as `Startup` registers none; clears even when not started, where Carbon's acts only while active; returns the registry
   * @returns {MotherLode} This inactive registry.
   * @throws {AggregateError} If cleanup fails for one or more entries; registration is still stopped.
   */
  Shutdown()
  {
    try
    {
      this.Clear();
    }
    finally
    {
      this._active = false;
    }
    return this;
  }

  /**
   * Return whether new resources may currently be inserted.
   *
   * @returns {boolean} `true` between `Startup()` and `Shutdown()`.
   */
  IsStarted()
  {
    return this._active;
  }

  /**
   * Insert a canonical key and report whether an existing owner was displaced.
   *
   * Carbon's one form, key first (`IMotherLode::Insert( key, object, ... )`,
   * IMotherLode.h:60-65). Cleanup completes before canonical ownership changes, so a cleanup error
   * leaves the previous resource registered and the supplied resource owned by
   * its caller.
   *
   * @adapted an options object and a result replace Carbon's `replace`, `inserted` and `allowCaching` parameters and bool; an inactive registry throws where Carbon's returns true, and a displaced resource is cleaned up
   * @param {string} key Canonical resolved key.
   * @param {object|Function} resource Resource object.
   * @param {CjsMotherLodeInsertOptions} [insertOptions={}] Insertion options.
   * @returns {CjsMotherLodeInsertResult} Canonical ownership result.
   * @throws {TypeError} If the key, resource, metadata, or activity values are invalid.
   * @throws {Error} If the registry is inactive or displaced-resource cleanup fails.
   */
  Insert(key, resource, insertOptions = {})
  {
    // BLUE_STATS_ZONE (MotherLode.cpp:65).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "MotherLode::Insert");
    try
    {
      if (!this._active)
      {
        throw MotherLode._motherLodeInactiveError();
      }

      key = MotherLode._normalizeResolvedKey(key);
      const options = MotherLode._normalizeOptions(insertOptions, "insert");
      MotherLode._assertResource(resource);

      const existing = this._entries.get(key) || null;
      if (existing && existing.resource === resource)
      {
        // The activity is checked on a copy, so a refused value leaves the entry as it was; the cache's lists
        // hold the entry itself, so the update applies to it.
        const updated = { ...existing };
        this._TouchRecord(updated, options);
        Object.assign(existing, updated);
        this._UpdateRecord(existing, options);
        if (this.verbose) CcpLog.CCP_LOG_CH(s_ml, "Object %S, inserted at %S", key, key);
        return MotherLode._createInsertResult(key, resource, false, false, null);
      }
      if (existing && options.replace === false)
      {
        return MotherLode._createInsertResult(key, existing.resource, false, false, null);
      }

      const record = this._CreateRecord(key, resource, options);

      if (existing)
      {
        this._Uncache(existing);
        this._CleanupRecord(existing, "replace");
      }
      this._entries.set(key, record);
      if (this.verbose) CcpLog.CCP_LOG_CH(s_ml, "Object %S, inserted at %S", key, key);

      return MotherLode._createInsertResult(key, resource, true, Boolean(existing), existing === null ? null : existing.resource);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Test a canonical identity without loading or renewing its activity.
   * Supplying `variant` retains compatibility with the former path-first API.
   *
   * @adapted normalizes the key and takes an optional `variant`, where Carbon looks the key up as given
   * @param {string} key Canonical resolved key, or normalized source path with `variant`.
   * @param {string} [variant] Optional promised-output variant.
   * @returns {boolean} Whether the resolved identity is registered.
   * @throws {TypeError} If the identity cannot be normalized.
   */
  HasKey(key, variant = undefined)
  {
    return this._entries.has(MotherLode._normalizeLookupKey(key, variant));
  }

  /**
   * Return a canonical resource without loading or renewing its activity.
   * Supplying `variant` retains compatibility with the former path-first API.
   *
   * @adapted leaves a cached entry cached, where Carbon's `LookupFromScript` goes through `Lookup`, which uncaches it (see `Lookup__Result`); returns the entry or null, and takes an optional `variant`
   * @param {string} key Canonical resolved key, or normalized source path with `variant`.
   * @param {string} [variant] Optional promised-output variant.
   * @returns {object|Function|null} Registered resource, or `null` when absent.
   * @throws {TypeError} If the identity cannot be normalized.
   */
  Lookup(key, variant = undefined)
  {
    // BLUE_STATS_ZONE (MotherLode.cpp:129).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "MotherLode::Lookup");
    const record = this._entries.get(MotherLode._normalizeLookupKey(key, variant));
    TelemetryZone.end(zone);
    return record === undefined ? null : record.resource;
  }

  /**
   * Carbon's `MotherLode::Lookup` (MotherLode.cpp:122-165): the entry under the key, through `ppv`, and whether it
   * came from the cache. An entry found in the cache is in use again: it leaves the cache, as Carbon's strong
   * reference becomes a weak one (`Uncache`, `Register`, :150-158). A missing key answers LOOKUP_SUCCESS with null,
   * as Carbon's does (:132-140).
   *
   * @adapted no riid or LOOKUP_FAILED: while a file is read, resMan's loadObjectCache holds the loading object, which maps no IBlueObjectBuilder; the found entry's activity is renewed, our stand-in for the reference Carbon's caller takes.
   * @param {string} key Canonical resolved key.
   * @param {{value: (object|Function|null)}} ppv Carbon's out-parameter: receives the entry, or null when absent.
   * @returns {number} `IMotherLode.LookupResult`: LOOKUP_CACHED for an entry found in the cache, else LOOKUP_SUCCESS.
   * @throws {TypeError} If the key cannot be normalized.
   */
  Lookup__Result(key, ppv)
  {
    // BLUE_STATS_ZONE (MotherLode.cpp:129).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "MotherLode::Lookup");
    const record = this._entries.get(MotherLode._normalizeLookupKey(key)) || null;
    ppv.value = record === null ? null : record.resource;

    const fromCache = record !== null && record.cached;
    if (record !== null)
    {
      this._Uncache(record);
      this._TouchRecord(record, EMPTY_ACTIVITY);
      if (this.verbose) CcpLog.CCP_LOG_CH(s_ml, "Object %S, Lookup succeeded %s at %S", key, fromCache ? "from cache " : "", key);
    }
    else if (this.verbose)
    {
      CcpLog.CCP_LOG_CH(s_ml, "Lookup failed for %S", key);
    }
    TelemetryZone.end(zone);
    return fromCache ? IMotherLode.LookupResult.LOOKUP_CACHED : IMotherLode.LookupResult.LOOKUP_SUCCESS;
  }

  /**
   * Remove one canonical identity and clean its manager-owned payloads.
   *
   * `Delete(path, variant)` remains accepted for compatibility.
   *
   * @adapted has resMan clean the removed resource up and throws on failure, where Carbon's `CCP_DELETE value` only drops the entry's references; takes an optional `variant`
   * @param {string} key Canonical resolved key, or normalized source path with a variant.
   * @param {string} [variant] Optional promised-output variant.
   * @returns {boolean} Whether an entry was removed.
   * @throws {TypeError} If the identity is invalid.
   * @throws {Error} If resource cleanup fails after the identity is removed.
   */
  Delete(key, variant = undefined)
  {
    const resolvedKey = MotherLode._normalizeLookupKey(key, variant);
    const record = this._entries.get(resolvedKey);
    if (!record) return false;

    this._entries.delete(resolvedKey);
    this._Uncache(record);
    this._CleanupRecord(record, "delete");
    return true;
  }

  /**
   * Remove every promised-output variant for one normalized source path.
   * All matching identities are forgotten before cleanup begins.
   *
   * @param {string} path Source resource path whose canonical variants are removed.
   * @returns {boolean} Whether at least one variant was removed.
   * @throws {TypeError} If the path is invalid.
   * @throws {AggregateError} If cleanup fails for one or more removed resources.
   */
  DeleteAllVariants(path)
  {
    const normalizedPath = MotherLode._normalizePath(path);
    const prefix = `${normalizedPath}\u0000`;
    const records = [];

    for (const [ key, record ] of this._entries)
    {
      if (key === normalizedPath || key.startsWith(prefix))
      {
        records.push(record);
        this._entries.delete(key);
        this._Uncache(record);
      }
    }

    this._CleanupRecords(records, "delete variants");
    return records.length > 0;
  }

  /**
   * Deterministically remove and clean every owned identity while preserving
   * the registry's active/inactive lifecycle state.
   *
   * @adapted empties the map, then has resMan clean up each removed resource and throws an `AggregateError` for failures, where Carbon's `CCP_DELETE` only drops references; returns the registry
   * @returns {MotherLode} This empty registry.
   * @throws {AggregateError} If cleanup fails for one or more removed resources.
   */
  Clear()
  {
    const records = [ ...this._entries.values() ];
    this._entries.clear();
    for (const record of records) this._Uncache(record);
    this._CleanupRecords(records, "clear");
    return this;
  }

  /**
   * Remove every cached entry, pending ones included (`MotherLode::ClearCached`,
   * MotherLode.cpp:433-449).
   *
   * @adapted skips locked entries, has resMan clean up each removed resource and returns the count, where Carbon deletes every cached entry and returns nothing
   * @returns {number} Number of entries removed before cleanup.
   * @throws {AggregateError} If cleanup fails for one or more removed resources.
   */
  ClearCached()
  {
    const records = [];
    for (const [ key, record ] of this._entries)
    {
      if (record.cached && record.lockCount === 0)
      {
        records.push(record);
        this._entries.delete(key);
        this._Uncache(record);
      }
    }
    this._CleanupRecords(records, "clear cached");
    return records.length;
  }

  /**
   * Record explicit use and promote an explicitly cached entry to live.
   * The overload `KeepAlive(path, variant, options)` remains available while
   * callers migrate to canonical keys.
   *
   * @param {string} key Canonical resolved key, or normalized source path with a variant.
   * @param {string|CjsMotherLodeActivityOptions} [variantOrOptions] Compatibility variant or activity values.
   * @param {CjsMotherLodeActivityOptions} [maybeOptions] Activity values when a variant is supplied.
   * @returns {object|Function|null} Renewed resource, or `null` when absent.
   * @throws {TypeError} If identity or activity values are invalid.
   */
  KeepAlive(key, variantOrOptions = undefined, maybeOptions = undefined)
  {
    const { resolvedKey, options } = MotherLode._normalizeActivityArguments(key, variantOrOptions, maybeOptions);
    const record = this._entries.get(resolvedKey);
    if (!record) return null;
    this._Uncache(record);
    this._TouchRecord(record, options);
    return record.resource;
  }

  /**
   * The registry clock's current time, which the manager stamps once per tick
   * for resources to renew with (`BlueAsyncRes.activityTime`).
   *
   * @returns {number} Milliseconds on this registry's clock.
   */
  GetActivityTime()
  {
    return this._now();
  }

  /**
   * Fold renewals that resources stamped on themselves into their records,
   * exactly as `KeepAlive` would have applied them at the time: the record's
   * last-used time advances and the entry is promoted out of the byte cache.
   * Runs before anything decides on activity - the inactivity sweep and an
   * over-budget cache trim - so those see every renewal. Frame counts are not
   * advanced: the manager configures time limits only.
   *
   * Ours: see `BlueAsyncRes.KeepAlive`.
   */
  _SettleRenewals()
  {
    for (const record of this._entries.values()) this._SettleRenewal(record);
  }

  /**
   * Folds one entry's renewal into its record, as `_SettleRenewals` does for every entry.
   *
   * Ours: see `BlueAsyncRes.KeepAlive`.
   * @param {object} record Internal ownership record.
   * @returns {void}
   */
  _SettleRenewal(record)
  {
    const resource = record.resource;
    const renewed = resource ? resource._lastUsedTime : undefined;
    if (!(renewed > record.lastUsedTime)) return;
    record.lastUsedTime = renewed;
    this._Uncache(record);
  }

  /**
   * `KeepAlive` for a key this registry produced, without normalizing it again.
   *
   * Ours: the global manager renews resources through this
   * on every `BlueAsyncRes.IsGood()`, which every draw path calls each frame.
   * A direct lookup avoids normalizing an already canonical key on every
   * renewal. A miss falls back to `KeepAlive`, which normalizes the key.
   *
   * @param {string} key Canonical resolved key.
   * @param {CjsMotherLodeActivityOptions} [options] Activity values.
   * @returns {object|Function|null} Renewed resource, or `null` when absent.
   */
  _KeepAliveCanonical(key, options)
  {
    const record = this._entries.get(key);
    if (!record) return this.KeepAlive(key, options);
    this._Uncache(record);
    this._TouchRecord(record, options ?? EMPTY_ACTIVITY);
    return record.resource;
  }

  /**
   * `Lookup` for a key this registry produced, without normalizing it again;
   * a miss falls back to `Lookup`. See `_KeepAliveCanonical`.
   *
   * @param {string} key Canonical resolved key.
   * @returns {object|Function|null} The resource, or `null` when absent.
   */
  _LookupCanonical(key)
  {
    const record = this._entries.get(key);
    return record ? record.resource || null : this.Lookup(key);
  }

  /**
   * Explicitly renew both canonical identity activity and the attached CPU
   * payload lease. The resource-facing `KeepPayloadAlive()` method delegates
   * here when BlueResMan owns the handle. No payload is read or created.
   *
   * @param {string} key Canonical resolved key, or normalized source path with a variant.
   * @param {string|CjsMotherLodeActivityOptions} [variantOrOptions] Compatibility variant or activity values.
   * @param {CjsMotherLodeActivityOptions} [maybeOptions] Activity values when a variant is supplied.
   * @returns {object|Function|null} Renewed resource, or `null` when absent.
   * @throws {TypeError} If identity or activity values are invalid.
   */
  KeepPayloadAlive(key, variantOrOptions = undefined, maybeOptions = undefined)
  {
    const { resolvedKey, options } = MotherLode._normalizeActivityArguments(key, variantOrOptions, maybeOptions);
    const record = this._entries.get(resolvedKey);
    if (!record) return null;
    this._Uncache(record);
    this._TouchRecord(record, options);
    record.payloadLastUsedFrame = record.lastUsedFrame;
    record.payloadLastUsedTime = record.lastUsedTime;
    return record.resource;
  }

  /**
   * Add one eviction pin and promote the identity from cached to live.
   * Pinning an absent identity is a no-op.
   *
   * Ours: Carbon's MotherLode has no eviction pin, in C++ (MotherLode.h:60-104)
   * or in its Python exposure (MotherLode_Blue.cpp:14-151). Not
   * `Lock`, which is IRoot's reference lock (BlueClass.h:85-89) and which
   * generic code calls with no arguments on every IRoot.
   *
   * @param {string} key Canonical resolved key, or normalized source path with `variant`.
   * @param {string} [variant] Optional promised-output variant.
   * @returns {number} New pin count, or `0` when the identity is absent.
   * @throws {TypeError} If the identity cannot be normalized.
   */
  Pin(key, variant = undefined)
  {
    const record = this._entries.get(MotherLode._normalizeLookupKey(key, variant));
    if (!record) return 0;
    record.lockCount += 1;
    this._Uncache(record);
    this._TouchRecord(record, {});
    return record.lockCount;
  }

  /**
   * Release one eviction pin without allowing the count to underflow.
   * Unpinning does not itself classify an entry as cached or evict it.
   *
   * Ours, as `Pin`; not `Unlock`, which is IRoot's (BlueClass.h:91-98).
   *
   * @param {string} key Canonical resolved key, or normalized source path with `variant`.
   * @param {string} [variant] Optional promised-output variant.
   * @returns {number} Remaining pin count, or `0` when absent or already unpinned.
   * @throws {TypeError} If the identity cannot be normalized.
   */
  Unpin(key, variant = undefined)
  {
    const record = this._entries.get(MotherLode._normalizeLookupKey(key, variant));
    if (!record) return 0;
    if (record.lockCount > 0) record.lockCount -= 1;
    return record.lockCount;
  }

  /**
   * Run one explicit deterministic inactivity sweep.
   *
   * Identity limits remove unlocked canonical entries, destroy their adapter
   * allocations, release payloads, detach resource-facing lifecycle callbacks,
   * and mark BlueAsyncRes-compatible handles purged. Payload limits release only
   * the CPU payload while retaining identity and adapters. Textures retain their
   * bitmap until full purge because rebinding needs it. Geometry retains its
   * meshes for the same reason: Carbon has no prepared-but-empty geometry tier
   * (TriGeometryRes.cpp:496-509). Custom: the two-tier
   * inactivity policy replaces Carbon's reference-counted ownership. The sweep never
   * fetches, reloads, prepares, or infers external JavaScript ownership.
   *
   * An expired identity is Carbon's object losing its last reference: when its
   * class maps `ICacheable` and the cache allows it, it enters the cache instead
   * of being purged (`WeakRefNotify`, MotherLode.cpp:329-401). Cached entries are
   * no longer in use, so the sweep leaves them to `TrimCache`.
   *
   * Cleanup is transactional per identity: a failed cleanup leaves that record
   * canonical and reports a contextual error after all candidates are visited.
   * Successful candidates are still purged when another candidate fails.
   *
   * @implemented
   * @param {CjsMotherLodePurgeOptions} [options={}] Explicit sweep point and inactivity limits.
   * @returns {CjsMotherLodePurgeResult} Counts and affected canonical keys.
   * @throws {TypeError} If the sweep point or limits are invalid.
   * @throws {AggregateError} If one or more cleanup, payload-release, or purge-state operations fail.
   */
  PurgeInactive(options = {})
  {
    this._SettleRenewals();
    const policy = MotherLode._normalizePurgeOptions(options, this._activityFrame, this._now);
    this._activityFrame = Math.max(this._activityFrame, policy.frame);

    const purgedKeys = [];
    const payloadKeys = [];
    const cachedKeys = [];
    const errors = [];
    let locked = 0;

    for (const [ key, record ] of [ ...this._entries ])
    {
      if (record.lockCount > 0)
      {
        locked += 1;
        continue;
      }
      if (record.cached) continue;

      if (MotherLode._isUnusedFailure(record, policy.time))
      {
        this._entries.delete(key);
        purgedKeys.push(key);
        continue;
      }

      if (MotherLode._isInactive(
        record.lastUsedFrame,
        record.lastUsedTime,
        policy.frame,
        policy.time,
        policy.maxIdleFrames,
        policy.maxIdleMilliseconds
      ))
      {
        let admitted;
        try
        {
          admitted = this._WeakRefNotify(record);
        }
        catch (cause)
        {
          errors.push(MotherLode._motherLodeCleanupError("cache", key, record.resource, cause));
          continue;
        }
        if (admitted)
        {
          cachedKeys.push(key);
          continue;
        }

        try
        {
          this._CleanupRecord(record, "purge inactive");
        }
        catch (error)
        {
          errors.push(error);
          continue;
        }

        this._entries.delete(key);
        purgedKeys.push(key);
        try
        {
          if (MotherLode._CastResource(record.resource)) blueService.resMan._MarkResourcePurged(record.resource);
        }
        catch (cause)
        {
          errors.push(MotherLode._motherLodeCleanupError("mark purged", key, record.resource, cause));
        }
        continue;
      }

      if (MotherLode._hasOwnedPayload(record.resource)
        && MotherLode._isInactive(
          record.payloadLastUsedFrame,
          record.payloadLastUsedTime,
          policy.frame,
          policy.time,
          policy.payloadMaxIdleFrames,
          policy.payloadMaxIdleMilliseconds
        ))
      {
        try
        {
          blueService.resMan.ReleaseResourcePayload(record.resource);
          payloadKeys.push(key);
        }
        catch (cause)
        {
          errors.push(MotherLode._motherLodeCleanupError("release inactive payload", key, record.resource, cause));
        }
      }
    }

    const result = MotherLode._createPurgeResult(policy.frame, policy.time, purgedKeys, payloadKeys, cachedKeys, locked);
    if (errors.length)
    {
      const error = new AggregateError(errors, "MotherLode inactivity purge failed.");
      error.code = "CJS_MOTHERLODE_PURGE_FAILED";
      error.result = result;
      throw error;
    }
    return result;
  }

  /**
   * One cache housekeeping pass (`MotherLode::Housekeeping`, MotherLode.cpp:203-296), reporting what it did.
   *
   * Each entry whose size was pending is asked again: once known, it joins the
   * end of the LRU, or is dropped when the size is zero or larger than the whole
   * budget (:208-249). Then the oldest cached entries are dropped while the
   * total is over budget (:251-291). An entry renewed while cached has already
   * left the cache (`_SettleRenewal`), as Carbon's Lookup uncaches it
   * (MotherLode.cpp:150-157).
   *
   * Cleanup is transactional per candidate. A failure leaves that candidate
   * canonical, later candidates are still attempted, and the final aggregate
   * error carries the partial result. A dropped entry has its adapters
   * destroyed, its payload released and its lifecycle callbacks detached, and
   * is marked `PURGED` by default; nothing is fetched or rebuilt. Explicit
   * cleanup overrides retain their documented ownership.
   *
   * @adapted a dropped entry is cleaned up and marked purged where Carbon only deletes its value; returns a result
   * @renamed Housekeeping
   * @returns {CjsMotherLodeCacheTrimResult} Byte totals and affected canonical keys.
   * @throws {AggregateError} If sizing, cleanup or purge-state publication fails for one or more candidates.
   */
  TrimCache()
  {
    const report = this._Housekeeping(MotherLode._createHousekeeping());
    return MotherLode._createCacheTrimResult(this._cacheSize, report.beforeBytes, this._memUsage, report.evictedBytes,
      report.evictedKeys, report.failedKeys);
  }

  /**
   * The body of a housekeeping pass (`MotherLode::Housekeeping`, MotherLode.cpp:203-296). It walks the pending list
   * only while it holds entries, and the LRU only while the cache is over budget. Given no report, it makes one only
   * once an entry is dropped or fails, so a pass with nothing to do makes nothing.
   *
   * @param {?CjsMotherLodeHousekeeping} report Where to record what the pass does, or null.
   * @returns {?CjsMotherLodeHousekeeping} The report; null when none was given and nothing was dropped or failed.
   * @throws {AggregateError} If sizing, cleanup or purge-state publication fails for one or more candidates; its
   *   `result` is the pass's trim result.
   */
  _Housekeeping(report)
  {
    let unwanted = null;

    if (this._pending.size !== 0)
    {
      for (const record of this._pending)
      {
        let size;
        try
        {
          const cacheable = MotherLode._QueryCacheable(record.resource);
          if (!cacheable.IsMemoryUsageKnown()) continue;
          const reported = cacheable.GetMemoryUsage();
          if (this.verbose) CcpLog.CCP_LOG_CH(s_ml, "Object %S, size=%u", record.key, reported);
          size = this._AcceptedSize(reported);
          if (this.verbose && this._cacheSize && reported > this._cacheSize)
          {
            CcpLog.CCP_LOG_CH(s_ml, "Object %S, size %u larger than MaxMemUsage of %d", record.key, reported, this._cacheSize);
            CcpLog.CCP_LOG_CH(s_ml, "key = %S", record.key);
          }
        }
        catch (cause)
        {
          report ??= MotherLode._createHousekeeping();
          report.errors.push(MotherLode._motherLodeCleanupError("size cached entry", record.key, record.resource, cause));
          report.failedKeys.push(record.key);
          continue;
        }

        if (size)
        {
          // Value::Unlink, then Value::Link: to the end of the LRU.
          this._pending.delete(record);
          record.bytes = size;
          record.pending = false;
          this._Link(record);
        }
        else (unwanted ??= []).push(record);
      }
    }

    const beforeBytes = this._memUsage;
    let evictedBytes = 0;

    if (unwanted !== null)
    {
      report ??= MotherLode._createHousekeeping();
      for (let i = 0; i < unwanted.length; i++)
      {
        this._EvictCached(unwanted[i], report.evictedKeys, report.failedKeys, report.errors);
      }
    }

    if (beforeBytes > this._cacheSize)
    {
      if (this.verbose && this._lru.size)
      {
        CcpLog.CCP_LOG_CH(s_ml, "Trimming memory usage from %d to %d", beforeBytes, this._cacheSize);
      }

      let bytes = beforeBytes;
      for (const record of this._lru)
      {
        if (bytes <= this._cacheSize) break;
        const recordBytes = record.bytes;
        if (this.verbose) CcpLog.CCP_LOG_CH(s_ml, "Object %S, clearing object with mem %u", record.key, recordBytes);
        report ??= MotherLode._createHousekeeping();
        if (!this._EvictCached(record, report.evictedKeys, report.failedKeys, report.errors)) continue;
        bytes -= recordBytes;
        evictedBytes += recordBytes;
        if (this.verbose && bytes <= this._cacheSize) CcpLog.CCP_LOG_CH(s_ml, "Done trimming at %d bytes", bytes);
      }
    }

    if (report === null) return null;
    report.beforeBytes = beforeBytes;
    report.evictedBytes = evictedBytes;
    if (report.errors.length)
    {
      const error = new AggregateError(report.errors, "MotherLode cache trim failed.");
      error.code = "CJS_MOTHERLODE_CACHE_TRIM_FAILED";
      error.result = MotherLode._createCacheTrimResult(this._cacheSize, beforeBytes, this._memUsage, evictedBytes,
        report.evictedKeys, report.failedKeys);
      throw error;
    }
    return report;
  }

  /**
   * An empty housekeeping report.
   *
   * @returns {CjsMotherLodeHousekeeping} The report.
   */
  static _createHousekeeping()
  {
    return { evictedKeys: [], failedKeys: [], errors: [], beforeBytes: 0, evictedBytes: 0 };
  }

  /**
   * `MotherLode::WeakRefNotify` (MotherLode.cpp:329-401): an entry nothing uses
   * any more enters the cache when it may be cached, the cache has a budget and
   * its class maps `ICacheable`. A known size is counted now; an unknown one
   * leaves the entry pending until `TrimCache` can ask again.
   *
   * @adapted called when an inactivity sweep expires the entry, as JavaScript cannot see the last reference go; returns whether it cached, and its caller drops the entry where Carbon's erases and deletes it here
   * @renamed WeakRefNotify
   * @param {object} record Internal ownership record that just expired.
   * @returns {boolean} Whether the entry was cached; false means drop it.
   * @throws {TypeError} If the resource reports an invalid size.
   */
  _WeakRefNotify(record)
  {
    if (this.verbose) CcpLog.CCP_LOG_CH(s_ml, "Object %S at %S, attempting to cache", record.key, record.key);

    const cacheable = record.cacheable && this._cacheSize ? MotherLode._QueryCacheable(record.resource) : null;
    if (!cacheable)
    {
      if (this.verbose) CcpLog.CCP_LOG_CH(s_ml, this._cacheSize ? "Object %S, not cacheable" : "Caching disabled", record.key);
      return false;
    }

    if (cacheable.IsMemoryUsageKnown())
    {
      const reported = cacheable.GetMemoryUsage();
      if (this.verbose) CcpLog.CCP_LOG_CH(s_ml, "Object %S, size = %u", record.key, reported);
      const size = this._AcceptedSize(reported);
      if (!size)
      {
        if (this.verbose && reported > this._cacheSize)
        {
          CcpLog.CCP_LOG_CH(s_ml, "Object %S, size %u larger than MaxMemUsage of %d", record.key, reported, this._cacheSize);
          CcpLog.CCP_LOG_CH(s_ml, "key = %S", record.key);
        }
        return false;
      }
      record.bytes = size;
      record.pending = false;
    }
    else
    {
      if (this.verbose) CcpLog.CCP_LOG_CH(s_ml, "Object %S size pending", record.key);
      record.bytes = 0;
      record.pending = true;
    }

    // Value::Link: to the end of the LRU, or of the pending list.
    record.cached = true;
    this._Link(record);
    if (MotherLode._CastResource(record.resource)) record.resource._cacheRecord = record;
    return true;
  }

  /**
   * A reported size as the cache counts it: zero, meaning "do not cache", when
   * the one object is larger than the whole budget (MotherLode.cpp:229-238,
   * :371-380). Carbon also refuses a size that would overflow its running
   * total; a JavaScript number cannot overflow at any size a budget allows.
   *
   * An expired resource with a known size of zero is purged instead of cached.
   * `TriGeometryRes` counts LOD buffers when they are built, so geometry used
   * without being drawn directly can remain at zero. The cache uses the size
   * reported by the resource and does not estimate it from a backing file.
   *
   * @param {number} size `ICacheable.GetMemoryUsage`.
   * @returns {number} The size to count, or 0.
   * @throws {TypeError} If the size is not a non-negative safe integer.
   */
  _AcceptedSize(size)
  {
    assertNonNegativeInteger(size, "ICacheable.GetMemoryUsage");
    return size > this._cacheSize ? 0 : size;
  }

  /**
   * Drops one cached entry: `CCP_DELETE value` in Housekeeping.
   *
   * @adapted has resMan clean the resource up and mark it purged, collecting failures, where Carbon's `CCP_DELETE value` only drops the cache's reference
   * @param {object} record Cached record.
   * @param {string[]} evictedKeys Receives the key on success.
   * @param {string[]} failedKeys Receives the key on failure.
   * @param {Error[]} errors Receives any failure.
   * @returns {boolean} Whether the entry was removed.
   */
  _EvictCached(record, evictedKeys, failedKeys, errors)
  {
    try
    {
      this._CleanupRecord(record, "trim cache");
    }
    catch (error)
    {
      errors.push(error);
      failedKeys.push(record.key);
      return false;
    }

    if (this._entries.get(record.key) === record) this._entries.delete(record.key);
    this._Uncache(record);
    evictedKeys.push(record.key);

    try
    {
      if (MotherLode._CastResource(record.resource)) blueService.resMan._MarkResourcePurged(record.resource);
    }
    catch (cause)
    {
      errors.push(MotherLode._motherLodeCleanupError("mark cache eviction purged", record.key, record.resource, cause));
      failedKeys.push(record.key);
    }
    return true;
  }

  /**
   * Configure the cache's byte budget and run housekeeping at once
   * (MotherLode.cpp:179-183). Zero turns caching off: nothing new is cached and
   * everything cached is dropped. The new budget remains installed if partial
   * cleanup fails.
   *
   * @adapted returns the registry, where Carbon's returns nothing, and throws when housekeeping cannot clean an entry
   * @param {number} bytes Non-negative safe-integer byte budget.
   * @returns {MotherLode} This registry.
   * @throws {TypeError} If `bytes` is invalid.
   * @throws {AggregateError} If enforcing the new budget cannot clean one or more cached entries.
   */
  SetCacheSize(bytes)
  {
    assertNonNegativeInteger(bytes, "MotherLode cache size");
    this._cacheSize = bytes;
    this.TrimCache();
    return this;
  }

  /**
   * Return the configured cache byte budget.
   *
   * @implemented
   * @returns {number} Non-negative safe-integer byte budget.
   */
  GetCacheSize()
  {
    return this._cacheSize;
  }

  /**
   * Return an immutable snapshot of canonical identity keys.
   *
   * @implemented
   * @returns {readonly string[]} Canonical keys in insertion order.
   */
  GetKeys()
  {
    return [ ...this._entries.keys() ];
  }

  /**
   * Return an immutable snapshot of canonical resources.
   *
   * @implemented
   * @returns {readonly (object|Function)[]} Resources in insertion order.
   */
  GetValues()
  {
    return [ ...this._entries.values() ].map(record => record.resource);
  }

  /**
   * Return the number of canonical identities currently registered.
   *
   * @implemented
   * @returns {number} Registry entry count.
   */
  GetSize()
  {
    return this._entries.size;
  }

  /**
   * maxMemUsage (MAP_PROPERTY over GetCacheSize, SetCacheSize; MotherLode_Blue.cpp:19-26): the cache's byte budget.
   *
   * @implemented
   * @returns {number} Bytes.
   */
  get maxMemUsage()
  {
    return this.GetCacheSize();
  }

  /**
   * Sets maxMemUsage through SetCacheSize.
   *
   * @implemented
   * @param {number} value Bytes.
   */
  set maxMemUsage(value)
  {
    this.SetCacheSize(value);
  }

  /**
   * memUsage (`mMemUsage` [READ], MotherLode_Blue.cpp:27-35): the bytes the cached entries hold. Entries that are
   * registered but in use count nothing, nor do cached ones whose size is pending.
   *
   * @returns {number} Bytes.
   */
  get memUsage()
  {
    return this._memUsage;
  }

  /**
   * Carbon `Pyitems` (MotherLode.cpp:458-476), exposed as items: every entry, cached or not, as a key and its
   * object.
   *
   * @implemented
   * @returns {Array<[string, object]>} The entries.
   */
  items()
  {
    return [ ...this._entries.values() ].map(record => [ record.key, record.resource ]);
  }

  /**
   * Carbon `PynWeak` (MotherLode.cpp:478-484), exposed as nWeak: how many entries are not cached (in use elsewhere):
   * every entry but those in the LRU and the pending list.
   *
   * @implemented
   * @returns {number} The count.
   */
  nWeak()
  {
    let count = 0;
    for (const record of this._entries.values()) if (!record.cached) count++;
    return count;
  }

  /**
   * Carbon `PyGetCachedKeys` (MotherLode.cpp:526-540), exposed as GetCachedKeys: the keys in the LRU, the cached
   * entries with a known size, oldest first. Nothing outside the cache holds them.
   *
   * @implemented
   * @returns {string[]} The keys.
   */
  GetCachedKeys()
  {
    const keys = [];
    for (const record of this._lru) keys.push(record.key);
    return keys;
  }

  /**
   * Carbon `PyGetNonCachedKeys` (MotherLode.cpp:542-566), exposed as GetNonCachedKeys: the keys of the entries that
   * are registered but not cached, which other objects hold.
   *
   * @implemented
   * @returns {string[]} The keys.
   */
  GetNonCachedKeys()
  {
    const keys = [];
    for (const record of this._entries.values()) if (!record.cached) keys.push(record.key);
    return keys;
  }

  /**
   * Return an immutable diagnostic snapshot without renewing activity.
   * Byte totals include only caller-supplied estimates and do not measure
   * JavaScript reachability or trigger cache policy.
   *
   * Bug (MotherLode.cpp:195-198; Carbon known defect CE-387): `n_live` counts the cached entries, pending ones
   * included, and `n_cached` the entries in use, the two names swapped. Reproduced as `live` and `cached`.
   *
   * @adapted returns a snapshot object, where Carbon fills three out-parameters
   * @returns {CjsMotherLodeStats} Current identity, activity, state, and byte totals.
   */
  GetStats()
  {
    let bytes = 0;
    let cacheBytes = 0;
    let cachedEntries = 0;
    let locked = 0;
    let payloads = 0;
    const paths = new Set();
    const states = {};

    for (const record of this._entries.values())
    {
      bytes += record.bytes;
      if (record.cached)
      {
        cachedEntries += 1;
        cacheBytes += record.bytes;
      }
      if (record.lockCount > 0) locked += 1;
      if (MotherLode._hasOwnedPayload(record.resource)) payloads += 1;

      const resource = MotherLode._CastResource(record.resource);
      const path = (resource !== null && resource.GetPath()) || MotherLode._getKeyPath(record.key);
      if (path) paths.add(path);

      const state = resource === null ? "unknown" : blueService.resMan.GetResourceStatus(resource).phase;
      states[state] = (states[state] || 0) + 1;
    }

    return {
      count: this._entries.size,
      size: this._entries.size,
      live: cachedEntries,
      cached: this._entries.size - cachedEntries,
      locked,
      payloads,
      bytes,
      cacheBytes,
      cacheSize: this._cacheSize,
      activityFrame: this._activityFrame,
      states: states,
      paths: [ ...paths ]
    };
  }

  /**
   * Return a snapshot iterator of canonical key/resource pairs.
   * Later registry mutations do not change the captured key list.
   *
   * @returns {IterableIterator<[string, object|Function]>} Insertion-ordered entry iterator.
   */
  Entries()
  {
    return this.GetKeys().map(key => [ key, this._entries.get(key).resource ])[Symbol.iterator]();
  }

  /**
   * Test a path and optional variant through the temporary legacy API.
   *
   * @deprecated Use `HasKey(getMotherLodeKey(path, variant))`.
   * @param {string} path Source resource path.
   * @param {string} [variant] Optional promised-output variant.
   * @returns {boolean} Whether the resolved identity is registered.
   */
  Has(path, variant = undefined)
  {
    return this.HasKey(path, variant);
  }

  /**
   * Return the registry count through the temporary legacy API.
   *
   * @deprecated Use `GetSize()`.
   * @returns {number} Registry entry count.
   */
  GetCount()
  {
    return this.GetSize();
  }

  /**
   * Remove all variants through the temporary legacy API.
   *
   * @deprecated Use `DeleteAllVariants(path)`.
   * @param {string} path Source resource path.
   * @returns {boolean} Whether at least one variant was removed.
   */
  DeleteAll(path)
  {
    return this.DeleteAllVariants(path);
  }

  /**
   * Create and validate an internal ownership record before it is registered.
   *
   * @param {string} key Canonical resolved identity key.
   * @param {object|Function} resource Caller-supplied resource owner.
   * @param {CjsMotherLodeInsertOptions} options Validated insertion options.
   * @returns {object} Mutable internal ownership record.
   */
  _CreateRecord(key, resource, options)
  {
    const record = {
      key,
      resource,
      bytes: 0,
      cacheable: true,
      cached: false,
      pending: false,
      cacheSequence: 0,
      lockCount: 0,
      lastUsedFrame: 0,
      lastUsedTime: 0,
      payloadLastUsedFrame: 0,
      payloadLastUsedTime: 0
    };
    this._UpdateRecord(record, options);
    this._TouchRecord(record, options);
    record.payloadLastUsedFrame = record.lastUsedFrame;
    record.payloadLastUsedTime = record.lastUsedTime;
    return record;
  }

  /**
   * Apply `cacheable` (Carbon's `allowCaching`); an entry that may no longer be
   * cached, or is locked, leaves the cache.
   *
   * @param {object} record Mutable internal ownership record.
   * @param {CjsMotherLodeInsertOptions} options Metadata updates.
   * @returns {object} The updated record.
   */
  _UpdateRecord(record, options)
  {
    if (options.cacheable !== undefined) record.cacheable = Boolean(options.cacheable);
    if (!record.cacheable || record.lockCount > 0) this._Uncache(record);
    return record;
  }

  /**
   * Record one explicit activity observation for an internal entry.
   *
   * @param {object} record Mutable internal ownership record.
   * @param {CjsMotherLodeActivityOptions} options Optional frame/time override.
   * @returns {object} The updated record.
   * @throws {TypeError} If frame or time is invalid.
   */
  _TouchRecord(record, options)
  {
    const frame = options.frame === undefined ? this._activityFrame + 1 : options.frame;
    assertNonNegativeInteger(frame, "MotherLode activity frame");
    this._activityFrame = Math.max(this._activityFrame, frame);
    record.lastUsedFrame = frame;

    const time = options.time === undefined ? this._now() : options.time;
    if (typeof time !== "number" || !Number.isFinite(time) || time < 0)
    {
      throw new TypeError("MotherLode activity time must be a non-negative finite number.");
    }
    record.lastUsedTime = time;
    return record;
  }

  /**
   * Whether an entry holds a failed resource that nothing uses any more. Carbon frees a failed geometry or texture, or an
   * effect whose file did not open, with its last reference, as its size is zero (MotherLode.cpp:360-390), so the next
   * request loads the file afresh; an effect whose bytes arrived keeps their size (Tr2EffectRes.cpp:379-384) and stays.
   * Only the entry goes: the handle stays failed, so a holder without a link never reloads it.
   *
   * @adapted no last reference to see: unused is no owner link, and no use for resMan's `failedResourceTime`; every failed resource goes.
   * @param {object} record Unpinned record.
   * @param {number} time Sweep time in milliseconds.
   * @returns {boolean} Whether to forget it.
   */
  static _isUnusedFailure(record, time)
  {
    const { failedResourceTime, notify } = blueService.resMan;
    if (failedResourceTime <= 0) return false;

    const resource = MotherLode._CastResource(record.resource);
    return resource !== null && BlueResMan._GetResourcePhase(resource) === "failed" && !notify.HasOwner(resource)
      && time - record.lastUsedTime >= failedResourceTime * 1000;
  }

  /**
   * Clean one record, preserving the existing contextual error contract.
   *
   * @implemented
   * @param {object} record Removed cache record.
   * @param {string} operation Operation name for contextual cleanup errors.
   * @returns {void}
   */
  _CleanupRecord(record, operation)
  {
    try
    {
      MotherLode._cleanupOwnedResource(record.resource);
    }
    catch (cause)
    {
      throw MotherLode._motherLodeCleanupError(operation, record.key, record.resource, cause);
    }
  }

  /**
   * Clean every removed record and report failures without skipping later entries.
   *
   * @implemented
   * @param {object[]} records Removed cache records.
   * @param {string} operation Operation name for contextual cleanup errors.
   * @returns {void}
   */
  _CleanupRecords(records, operation)
  {
    const errors = [];
    for (const record of records)
    {
      try
      {
        MotherLode._cleanupOwnedResource(record.resource);
      }
      catch (cause)
      {
        errors.push(MotherLode._motherLodeCleanupError(operation, record.key, record.resource, cause));
      }
    }
    if (errors.length) throw new AggregateError(errors, "MotherLode " + operation + " cleanup failed.");
  }

  /**
   * Resolves the key, optional variant and options forms accepted by activity operations.
   *
   * @param {string} key Canonical key, or resource path when a variant is supplied.
   * @param {*} [variantOrOptions] Variant value, or a non-array activity-options object.
   * @param {object|null} [maybeOptions] Activity options used with the variant form.
   * @returns {{resolvedKey: string, options: object}} Canonical key and normalized activity options.
   */
  static _normalizeActivityArguments(key, variantOrOptions, maybeOptions)
  {
    if (variantOrOptions && typeof variantOrOptions === "object" && !Array.isArray(variantOrOptions))
    {
      return {
        resolvedKey: MotherLode._normalizeResolvedKey(key),
        options: MotherLode._normalizeOptions(variantOrOptions, "activity")
      };
    }
    return {
      resolvedKey: MotherLode._normalizeLookupKey(key, variantOrOptions),
      options: MotherLode._normalizeOptions(maybeOptions || {}, "activity")
    };
  }

  /**
   * Canonicalizes a lookup key with an optional variant.
   *
   * @param {string} key Canonical key, or resource path when a variant is supplied.
   * @param {*} [variant] Variant converted to a string by getMotherLodeKey.
   * @returns {string} Canonical resolved key.
   */
  static _normalizeLookupKey(key, variant)
  {
    return variant === undefined ? MotherLode._normalizeResolvedKey(key) : getMotherLodeKey(key, variant);
  }

  /**
   * Splits and rebuilds a canonical path and variant key.
   *
   * @param {string} key Non-empty canonical key, optionally containing the null-byte variant separator.
   * @returns {string} Key rebuilt from its normalized path and variant.
   */
  static _normalizeResolvedKey(key)
  {
    if (typeof key !== "string" || !key)
    {
      throw new TypeError("MotherLode requires a canonical string key.");
    }
    const separator = key.indexOf("\u0000");
    return separator === -1
      ? getMotherLodeKey(key)
      : getMotherLodeKey(key.slice(0, separator), key.slice(separator + 1));
  }

  /**
   * Normalizes a resource path and rejects an empty result.
   *
   * @param {string} path Resource path.
   * @returns {string} Normalized non-empty resource path.
   */
  static _normalizePath(path)
  {
    const normalizedPath = normalizeResourcePath(path);
    if (!normalizedPath) throw new TypeError("MotherLode requires a resource path.");
    return normalizedPath;
  }

  /**
   * `Value::Uncache` (MotherLode.cpp:702-713): the entry is back in use. It leaves the LRU or the pending list
   * (`Value::Unlink`, :690-699), and its size no longer counts against the cache.
   *
   * @param {object} record Internal ownership record.
   * @returns {void}
   */
  _Uncache(record)
  {
    if (!record.cached) return;
    if (record.resource._cacheRecord === record) record.resource._cacheRecord = null;
    if (record.pending) this._pending.delete(record);
    else
    {
      this._lru.delete(record);
      this._memUsage -= record.bytes;
    }
    record.cached = false;
    record.pending = false;
    record.bytes = 0;
    record.cacheSequence = 0;
  }

  /**
   * `Value::Link` (MotherLode.cpp:681-687): a cached entry joins the end of the pending list while its size is
   * unknown, else the end of the LRU, where its size counts against the cache.
   *
   * @param {object} record Cached internal ownership record.
   * @returns {void}
   */
  _Link(record)
  {
    record.cacheSequence = this._nextCacheSequence++;
    if (record.pending) this._pending.add(record);
    else
    {
      this._lru.add(record);
      this._memUsage += record.bytes;
    }
  }

  /**
   * Carbon's `QueryInterface(GetICacheableIID(), ..., BEQI_SILENT)`
   * (MotherLode.cpp:340): the resource when its class maps `ICacheable`.
   *
   * @param {object|Function} resource Registered resource.
   * @returns {ICacheable|null} The resource, or null.
   */
  static _QueryCacheable(resource)
  {
    return IRoot.prototype.QueryInterface.call(resource, ICacheable, BEQI_SILENT);
  }

  /**
   * Accepts an options object or substitutes an empty object for absent options.
   *
   * @param {object|null|undefined} options Optional non-array options object.
   * @param {string} operation Operation label used in validation errors.
   * @returns {object} The original options object, or a new empty object.
   */
  static _normalizeOptions(options, operation)
  {
    if (options === null || options === undefined) return {};
    if (!options || typeof options !== "object" || Array.isArray(options))
    {
      throw new TypeError(`MotherLode ${operation} options must be an object.`);
    }
    return options;
  }

  /**
   * Normalize one explicit inactivity sweep without mutating registry entries.
   *
   * @param {CjsMotherLodePurgeOptions} options Caller policy.
   * @param {number} activityFrame Current registry frame.
   * @param {() => number} now Registry clock.
   * @returns {CjsMotherLodePurgeOptions & {frame: number, time: number}} Validated sweep policy.
   */
  static _normalizePurgeOptions(options, activityFrame, now)
  {
    const policy = MotherLode._normalizeOptions(options, "purge");
    const frame = policy.frame === undefined ? activityFrame + 1 : policy.frame;
    assertNonNegativeInteger(frame, "MotherLode purge frame");

    const time = policy.time === undefined ? now() : policy.time;
    assertNonNegativeNumber(time, "MotherLode purge time");

    for (const name of [ "maxIdleFrames", "payloadMaxIdleFrames" ])
    {
      if (policy[name] !== undefined)
      {
        assertNonNegativeInteger(policy[name], `MotherLode ${name}`);
      }
    }
    for (const name of [ "maxIdleMilliseconds", "payloadMaxIdleMilliseconds" ])
    {
      if (policy[name] !== undefined)
      {
        assertNonNegativeNumber(policy[name], `MotherLode ${name}`);
      }
    }

    return { ...policy, frame, time };
  }

  /**
   * Test whether either configured frame/time limit has elapsed.
   *
   * @param {number} lastFrame Last explicit lease frame.
   * @param {number} lastTime Last explicit lease timestamp.
   * @param {number} frame Current sweep frame.
   * @param {number} time Current sweep timestamp.
   * @param {number|undefined} maxFrames Optional frame limit.
   * @param {number|undefined} maxMilliseconds Optional millisecond limit.
   * @returns {boolean} Whether at least one configured limit has elapsed.
   */
  static _isInactive(lastFrame, lastTime, frame, time, maxFrames, maxMilliseconds)
  {
    const frameExpired = maxFrames !== undefined
      && frame >= lastFrame
      && frame - lastFrame >= maxFrames;
    const timeExpired = maxMilliseconds !== undefined
      && time >= lastTime
      && time - lastTime >= maxMilliseconds;
    return frameExpired || timeExpired;
  }

  /**
   * The registered object as a {@link BlueAsyncRes}, or null. Carbon's registry
   * holds any `IRoot` (IMotherLode.h:60) and reaches a narrower interface by
   * cast (MotherLode.cpp:77, 340); payload, adapter and lifecycle ownership are
   * BlueAsyncRes's, so they are reached the same way.
   *
   * @param {object|Function} resource Registered object.
   * @returns {BlueAsyncRes|null} The resource, or null.
   */
  static _CastResource(resource)
  {
    return BeClasses.DynamicCast(resource, IBlueResource);
  }

  /**
   * Return whether a resource currently holds a releasable CPU payload.
   *
   * @param {object|Function} resource Candidate resource.
   * @returns {boolean} Whether the manager retains releasable plain or object data.
   */
  static _hasOwnedPayload(resource)
  {
    const owned = MotherLode._CastResource(resource);
    return owned !== null && blueService.resMan.HasResourcePayload(owned);
  }

  /**
   * Clean an owned native resource through the global manager.
   * A value that is not a resource is left alone.
   *
   * @param {object|Function} resource Candidate resource.
   */
  static _cleanupOwnedResource(resource)
  {
    if (MotherLode._CastResource(resource)) blueService.resMan._CleanupResource(resource);
  }

  /**
   * Requires a non-null object or function as the resource.
   *
   * @param {object|Function} resource Candidate non-null resource object or function.
   * @returns {void}
   */
  static _assertResource(resource)
  {
    if ((typeof resource !== "object" && typeof resource !== "function") || resource === null)
    {
      throw new TypeError("MotherLode requires a resource object.");
    }
  }

  /**
   * Create one Insert result.
   *
   * @param {string} key Canonical resolved identity key.
   * @param {object|Function} resource Canonical owner after the insert.
   * @param {boolean} inserted Whether the supplied resource was published.
   * @param {boolean} replaced Whether a previous owner was displaced.
   * @param {object|Function|null} displaced Former owner when replaced.
   * @returns {CjsMotherLodeInsertResult} Canonical ownership result.
   */
  static _createInsertResult(key, resource, inserted, replaced, displaced)
  {
    return { key, resource, inserted, replaced, displaced };
  }

  /**
   * Create one exact-owner compare-and-swap result.
   *
   * @param {string} key Canonical resolved identity key.
   * @param {boolean} committed Whether publication replaced the expected owner.
   * @param {object|Function|null} resource Canonical owner after the attempt.
   * @param {object|Function|null} displaced Former owner when committed.
   * @returns {CjsMotherLodeConditionalReplaceResult} Replacement result.
   */
  static _createConditionalReplaceResult(key, committed, resource, displaced)
  {
    return { key, committed, resource, displaced };
  }

  /**
   * Create one inactivity-sweep result and its affected-key snapshots.
   *
   * @param {number} frame Sweep frame.
   * @param {number} time Sweep timestamp.
   * @param {string[]} purgedKeys Removed canonical keys.
   * @param {string[]} payloadKeys Keys whose payloads were released.
   * @param {string[]} cachedKeys Keys that entered the cache instead of being purged.
   * @param {number} locked Number of locked entries skipped.
   * @returns {CjsMotherLodePurgeResult} Sweep result.
   */
  static _createPurgeResult(frame, time, purgedKeys, payloadKeys, cachedKeys, locked)
  {
    return {
      frame,
      time,
      purged: purgedKeys.length,
      payloadsReleased: payloadKeys.length,
      cached: cachedKeys.length,
      locked,
      purgedKeys: purgedKeys,
      payloadKeys: payloadKeys,
      cachedKeys: cachedKeys
    };
  }

  /**
   * Create one byte-budget housekeeping result and its affected-key snapshots.
   *
   * @param {number} cacheSize Configured cache budget.
   * @param {number} beforeBytes Cached bytes before housekeeping.
   * @param {number} afterBytes Cached bytes after housekeeping.
   * @param {number} evictedBytes Successfully removed cached bytes.
   * @param {string[]} evictedKeys Successfully removed canonical identities.
   * @param {string[]} failedKeys Candidate identities that reported failure.
   * @returns {CjsMotherLodeCacheTrimResult} Cache-housekeeping result.
   */
  static _createCacheTrimResult(cacheSize, beforeBytes, afterBytes, evictedBytes, evictedKeys, failedKeys)
  {
    return {
      cacheSize,
      beforeBytes,
      afterBytes,
      evictedBytes,
      overBudget: afterBytes > cacheSize,
      evicted: evictedKeys.length,
      failed: failedKeys.length,
      evictedKeys: evictedKeys,
      failedKeys: failedKeys
    };
  }

  /**
   * Creates the error for operations requiring an active manager.
   *
   * @returns {Error} Error with code CJS_MOTHERLODE_INACTIVE.
   */
  static _motherLodeInactiveError()
  {
    const error = new Error("MotherLode is shut down. Call Startup() before inserting resources.");
    error.code = "CJS_MOTHERLODE_INACTIVE";
    return error;
  }

  /**
   * Creates a cleanup failure carrying the operation, key, resource and cause.
   *
   * @param {string} operation Cleanup operation label.
   * @param {string} key Canonical resource key.
   * @param {object|Function} resource Resource whose cleanup failed.
   * @param {*} cause Original cleanup failure.
   * @returns {Error} Error with code CJS_MOTHERLODE_CLEANUP_FAILED, operation, key, resource and cause.
   */
  static _motherLodeCleanupError(operation, key, resource, cause)
  {
    const error = new Error(`MotherLode ${operation} cleanup failed for ${key}.`, { cause });
    error.code = "CJS_MOTHERLODE_CLEANUP_FAILED";
    error.operation = operation;
    error.key = key;
    error.resource = resource;
    return error;
  }

  /**
   * Returns the part of a key before its variant delimiter.
   *
   * @param {string} key Canonical key, optionally containing a null-byte variant separator.
   * @returns {string} Path portion before the first separator, or the whole key.
   */
  static _getKeyPath(key)
  {
    const separator = key.indexOf("\u0000");
    return separator === -1 ? key : key.slice(0, separator);
  }

  /**
   * Runs cache housekeeping for this callback tick.
   *
   * Carbon: MotherLode::OnTick (blue/src/MotherLode.cpp:320-323).
   *
   * @adapted Housekeeping is TrimCache's body here (`_Housekeeping`), which makes nothing while there is nothing to do.
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {*} _cookie Registration cookie; unused.
   * @returns {void}
   * @carbon
   */
  OnTick(_realTime, _simTime, _cookie)
  {
    this._Housekeeping(null);
  }
}

/**
 * Build the canonical normalized identity shared by BlueResMan and MotherLode.
 * The source path and promised-output variant are separated with an internal null byte;
 * variants therefore may not contain that delimiter.
 *
 * Carbon: BlueResMan::GetResourceHelper's cache key (blue/src/BlueResMan.cpp:180-182).
 *
 * @adapted Carbon appends `ex` to the normalized path with no separator, so MotherLode can never take a key
 * apart. The null byte keeps the path recoverable, which `DeleteAllVariants`, `normalizeResolvedKey` and
 * `getKeyPath` rely on, and stops a path plus `ex` from colliding with a longer path.
 *
 * @param {string} path Source resource path normalized with Carbon path rules.
 * @param {*} [variant=""] Stable build/outcome variant; empty values use the path alone.
 * @returns {string} Canonical resolved MotherLode identity.
 * @throws {TypeError} If the path is empty/invalid or the variant contains a null byte.
 */
export function getMotherLodeKey(path, variant = "")
{
  const normalizedPath = MotherLode._normalizePath(path);
  if (variant === null || variant === undefined || variant === "") return normalizedPath;

  const normalizedVariant = String(variant);
  if (normalizedVariant.includes("\u0000"))
  {
    throw new TypeError("MotherLode variant may not contain a null character.");
  }
  return `${normalizedPath}\u0000${normalizedVariant}`;
}

/** Shared empty activity options for the canonical fast path; never mutated. */
const EMPTY_ACTIVITY = {};

/** Purge timers are ours (MotherLode.cpp has none); shared active-frame milliseconds exclude suspension. */
function defaultNow()
{
  return blueService.resMan.activityTime;
}

// The method rows: MotherLode_Blue.cpp:45-125 (the MAP_METHOD_AS_METHOD rows are not ported).
meta.decorateField(MotherLode, "verbose", type.boolean);
meta.decorateField(MotherLode, "memUsage", type.int64);
meta.decorateField(MotherLode, "maxMemUsage", type.uint64);
be.define({
  name: "MotherLode",
  // MotherLode.h:50-52: the C++ base list, in Carbon's order.
  inherit: [ IMotherLode, IBlueEvents ],
  // MotherLode_Blue.cpp:17.
  interfaces: [ IMotherLode ],
  // LookupAsWeakRef (MotherLode_Blue.cpp:101-108) is left out: it returns a BluePythonWeakRef, which is not ported.
  members: [
    [ be.PROP, "maxMemUsage" ],
    [ be.ATTR, "memUsage", be.READ ],
    [ be.ATTR, "verbose", be.READWRITE ],
    [ be.METHOD, "keys", be.WRAP, "GetKeys" ],
    [ be.METHOD, "values", be.WRAP, "GetValues" ],
    [ be.METHOD, "items", be.AS_METHOD ],
    [ be.METHOD, "size", be.WRAP, "GetSize" ],
    [ be.METHOD, "nWeak", be.AS_METHOD ],
    [ be.METHOD, "Insert", be.WRAP ],
    [ be.METHOD, "Lookup", be.WRAP ],
    [ be.METHOD, "clear", be.WRAP, "Clear" ],
    [ be.METHOD, "ClearCached", be.WRAP ],
    [ be.METHOD, "Delete", be.WRAP ],
    [ be.METHOD, "GetCachedKeys", be.AS_METHOD ],
    [ be.METHOD, "GetNonCachedKeys", be.AS_METHOD ]
  ]
})(MotherLode);

