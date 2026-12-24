import assert from "node:assert/strict";
import {test, beforeEach, afterEach} from "node:test";
import { meta } from "../../../npm/dist/blue/exposure/index.js";
import {blue, BlueAsyncRes, BlueResMan, MotherLode, ICacheable, getMotherLodeKey} from "../../../npm/dist/blue/index.js";
import { TriTextureRes } from "../../../npm/dist/trinity/resources/index.js";
import {normalizeResourcePath} from "../../../npm/dist/blue/services/path.js";
import * as CcpLog from "../../../npm/dist/global/logging/index.js";

/** Carbon-stamped legacy decorators; #schema no longer exports them. */

/** A device-resource fixture owning a small value; onShutdown lets a test count or fail its cleanup. */
class CacheFixture extends TriTextureRes
{
  value = null;
  onShutdown = () => {};
  _OnShutdown() { super._OnShutdown(); this.value = null; this.onShutdown(); }
}
/** Report a controlled allocation size through Carbon's ICacheable contract. */
class SizedResource extends CacheFixture
{
  size = 0;
  known = true;
  IsMemoryUsageKnown() { return this.known; }
  GetMemoryUsage() { return this.size; }
}
meta.define(SizedResource, { name: "MotherLodeLifetimeSizedResource", inherit: [ ICacheable ], interfaces: [ ICacheable ] });

/** Build a cache-policy fixture without scheduling a source load. */
function cacheResource(path, Resource = CacheFixture)
{
  const resource = new Resource();
  resource.path = normalizeResourcePath(path);
  return resource;
}
function insertSized(motherLode, name, size)
{
  const key = getMotherLodeKey("res:/data/" + name + ".bin");
  const resource = cacheResource(key, SizedResource);
  resource.size = size;
  resource.value = {name};
  motherLode.Insert(key, resource, {time: 0});
  return {key, resource};
}
function expire(motherLode) { return motherLode.PurgeInactive({time: 10, maxIdleMilliseconds: 5}); }
let previous;
beforeEach(() => { previous = blue.resMan; blue.resMan = new BlueResMan(); });
afterEach(() => { try { blue.resMan.Clear(); } finally { blue.resMan = previous; } });



/**
 * Removes an entry whose cleanup is rigged to fail, so a test leaves nothing behind. Delete removes
 * the identity before it cleans, and reports a failed cleanup by throwing.
 */
function forget(motherLode, key)
{
  try { motherLode.Delete(key); }
  catch (error) { assert.equal(error.code, "CJS_MOTHERLODE_CLEANUP_FAILED"); }
  assert.equal(motherLode.Lookup(key), null);
}

test("MotherLode exposes canonical identity and activity diagnostics", () =>
{
  let time = 100;
  const motherLode = new MotherLode({
    cacheSize: 4096,
    now: () => time++
  });
  const resource = cacheResource("RES:/Texture/Ship.DDS");
  const key = getMotherLodeKey(resource.GetPath(), "texture/native@1");
  const result = motherLode.Insert(key, resource);

  assert.equal(result.key, key);
  assert.equal(result.resource, resource);
  assert.equal(result.inserted, true);
  assert.equal(result.replaced, false);
  assert.equal(result.displaced, null);
  assert.equal(motherLode.IsStarted(), true);
  assert.equal(motherLode.HasKey(key), true);
  assert.equal(motherLode.Has(resource.GetPath(), "texture/native@1"), true);
  assert.equal(motherLode.Lookup(key), resource);
  assert.equal(motherLode.GetSize(), 1);
  assert.equal(motherLode.GetCount(), 1);
  assert.equal(motherLode.GetCacheSize(), 4096);
  assert.deepEqual(motherLode.GetKeys(), [ key ]);
  assert.deepEqual(motherLode.GetValues(), [ resource ]);
  assert.deepEqual([ ...motherLode.Entries() ], [ [ key, resource ] ]);

  assert.equal(motherLode.Pin(key), 1);
  assert.equal(motherLode.Pin(key), 2);
  assert.equal(motherLode.Unpin(key), 1);
  assert.equal(motherLode.KeepAlive(key), resource);

  const stats = motherLode.GetStats();
  assert.equal(stats.count, 1);
  assert.equal(stats.size, 1);
  // Carbon's names swap the counts (MotherLode.cpp:195-198; CE-387): cached is the one in use, live the cached ones.
  assert.equal(stats.cached, 1);
  assert.equal(stats.live, 0);
  assert.equal(stats.locked, 1);
  assert.equal(stats.bytes, 0);
  assert.equal(stats.cacheSize, 4096);
  assert.equal(stats.states.empty, 1);
  assert.deepEqual(stats.paths, [ "res:/texture/ship.dds" ]);
  assert.ok(stats.activityFrame >= 4);
});

test("MotherLode replacement and removal clean displaced resource ownership", () =>
{
  const motherLode = new MotherLode();
  const key = getMotherLodeKey("res:/data/value.bin", "raw@1");
  const first = cacheResource("res:/data/value.bin");
  const blocked = cacheResource("res:/data/value.bin");
  const replacement = cacheResource("res:/data/value.bin");
  let firstDestroyed = 0;
  let replacementDestroyed = 0;

  first.value = { value: 1 };
  first.onShutdown = () => { firstDestroyed += 1; };
  replacement.value = { value: 2 };
  replacement.onShutdown = () => { replacementDestroyed += 1; };

  motherLode.Insert(key, first);
  const refused = motherLode.Insert(key, blocked, { replace: false });

  assert.equal(refused.resource, first);
  assert.equal(refused.inserted, false);
  assert.equal(refused.replaced, false);
  assert.equal(motherLode.Lookup(key), first);
  assert.equal((first.value !== null), true);

  const replaced = motherLode.Insert(key, replacement);

  assert.equal(replaced.resource, replacement);
  assert.equal(replaced.inserted, true);
  assert.equal(replaced.replaced, true);
  assert.equal(replaced.displaced, first);
  assert.equal(firstDestroyed, 1);
  assert.equal((first.value !== null), false);
  assert.equal(motherLode.Lookup(key), replacement);

  assert.equal(motherLode.Delete(key), true);
  assert.equal(replacementDestroyed, 1);
  assert.equal((replacement.value !== null), false);
  assert.equal(motherLode.Delete(key), false);

  const failingKey = getMotherLodeKey("res:/data/failing-cleanup.bin");
  const failingOwner = cacheResource("res:/data/failing-cleanup.bin");
  failingOwner._OnShutdown = () =>
  {
    throw new Error("expected cleanup failure");
  };
  const rejectedReplacement = cacheResource("res:/data/failing-cleanup.bin");
  motherLode.Insert(failingKey, failingOwner);

  assert.throws(
    () => motherLode.Insert(failingKey, rejectedReplacement),
    error => error.code === "CJS_MOTHERLODE_CLEANUP_FAILED"
      && error.operation === "replace"
      && error.resource === failingOwner
  );
  assert.equal(motherLode.Lookup(failingKey), failingOwner);
  forget(motherLode, failingKey);
});

test("MotherLode clears cached entries and shuts down idempotently", () =>
{
  const motherLode = new MotherLode();
  const live = cacheResource("res:/data/live.bin");
  const { resource: cached } = insertSized(motherLode, "cached", 64);
  let cachedDestroyed = 0;

  cached.onShutdown = () => { cachedDestroyed += 1; };
  motherLode.Insert(getMotherLodeKey(live.GetPath()), live, { time: 10 });
  assert.deepEqual(expire(motherLode).cachedKeys, [ getMotherLodeKey(cached.GetPath()) ]);

  assert.equal(motherLode.GetStats().live, 1);
  assert.equal(motherLode.GetStats().bytes, 64);
  assert.equal(motherLode.ClearCached(), 1);
  assert.equal(cachedDestroyed, 1);
  assert.equal((cached.value !== null), false);
  assert.equal(motherLode.GetSize(), 1);

  motherLode.Shutdown();
  motherLode.Shutdown();

  assert.equal(motherLode.IsStarted(), false);
  assert.equal(motherLode.GetSize(), 0);
  assert.throws(
    () => motherLode.Insert(getMotherLodeKey("res:/data/rejected.bin"), {}),
    error => error.code === "CJS_MOTHERLODE_INACTIVE"
  );

  motherLode.Startup();
  const restarted = cacheResource("res:/data/restarted.bin");
  const restartedResult = motherLode.Insert(getMotherLodeKey(restarted.GetPath(), "legacy"), restarted);
  assert.equal(restartedResult.inserted, true);
  assert.equal(restartedResult.key, getMotherLodeKey(restarted.GetPath(), "legacy"));
  assert.equal(motherLode.Has(restarted.GetPath(), "legacy"), true);
});

test("MotherLode trims cached identities oldest-first by reported memory use", () =>
{
  const motherLode = new MotherLode({ cacheSize: 128 });
  const destroyed = [];

  const createCached = name =>
  {
    const entry = insertSized(motherLode, name, 64);
    entry.resource.onShutdown = () => { destroyed.push(name); };
    return entry;
  };

  const first = createCached("first");
  const second = createCached("second");
  const third = createCached("third");
  const sweep = expire(motherLode);

  assert.equal(sweep.purged, 0);
  assert.deepEqual(sweep.cachedKeys, [ first.key, second.key, third.key ]);

  const trim = motherLode.TrimCache();

  assert.deepEqual(trim, {
    cacheSize: 128,
    beforeBytes: 192,
    afterBytes: 128,
    evictedBytes: 64,
    overBudget: false,
    evicted: 1,
    failed: 0,
    evictedKeys: [ first.key ],
    failedKeys: []
  });
  assert.deepEqual(destroyed, [ "first" ]);
  assert.equal((first.resource.value !== null), false);
  assert.equal(blue.resMan.GetResourceStatus(first.resource).purged, true);
  assert.equal(motherLode.Lookup(first.key), null);
  assert.equal(motherLode.Lookup(second.key), second.resource);
  assert.equal(motherLode.Lookup(third.key), third.resource);
  assert.equal(motherLode.TrimCache().evicted, 0);

  assert.equal(motherLode.SetCacheSize(64), motherLode);
  assert.deepEqual(destroyed, [ "first", "second" ]);
  assert.equal(blue.resMan.GetResourceStatus(second.resource).purged, true);
  assert.equal(motherLode.Lookup(third.key), third.resource);

  motherLode.SetCacheSize(0);
  assert.deepEqual(destroyed, [ "first", "second", "third" ]);
  assert.equal(blue.resMan.GetResourceStatus(third.resource).purged, true);
  assert.equal(motherLode.GetSize(), 0);
});

test("MotherLode validates the cache size before changing policy", () =>
{
  const motherLode = new MotherLode({ cacheSize: 128 });

  assert.throws(() => motherLode.SetCacheSize(-1), /MotherLode cache size/u);
  assert.throws(() => motherLode.SetCacheSize(1.5), /MotherLode cache size/u);
  assert.equal(motherLode.GetCacheSize(), 128);
});

test("MotherLode caches only expired ICacheable entries that fit, and use takes them back out", () =>
{
  const motherLode = new MotherLode({ cacheSize: 30, now: () => 10 });
  const plainKey = getMotherLodeKey("res:/data/plain.bin");
  const plain = cacheResource(plainKey, BlueAsyncRes);
  motherLode.Insert(plainKey, plain, { time: 0 });
  const live = insertSized(motherLode, "live", 1000);
  motherLode.KeepAlive(live.key, { time: 10 });
  const zero = insertSized(motherLode, "zero", 0);
  const tooBig = insertSized(motherLode, "too-big", 31);
  const locked = insertSized(motherLode, "locked", 20);
  motherLode.Pin(locked.key);
  const notAllowed = insertSized(motherLode, "not-allowed", 5);
  motherLode.Insert(notAllowed.key, notAllowed.resource, { cacheable: false, time: 0 });
  const renewed = insertSized(motherLode, "renewed", 20);
  const older = insertSized(motherLode, "older", 20);
  const newer = insertSized(motherLode, "newer", 10);

  const sweep = expire(motherLode);

  // MotherLode.cpp:339-387: no ICacheable, zero size, larger than the whole
  // budget, or caching not allowed - each is dropped rather than cached.
  assert.deepEqual(sweep.purgedKeys, [ plainKey, zero.key, tooBig.key, notAllowed.key ]);
  assert.deepEqual(sweep.cachedKeys, [ renewed.key, older.key, newer.key ]);
  assert.equal(sweep.locked, 1);
  assert.equal(motherLode.GetStats().bytes, 50);

  // Use takes an entry back out of the cache (MotherLode.cpp:149-157).
  assert.equal(motherLode.KeepAlive(renewed.key), renewed.resource);
  assert.equal(motherLode.GetStats().bytes, 30);
  assert.equal(motherLode.TrimCache().evicted, 0);

  const pressure = insertSized(motherLode, "pressure", 10);
  assert.deepEqual(expire(motherLode).cachedKeys, [ pressure.key ]);

  const trim = motherLode.TrimCache();

  assert.deepEqual(trim.evictedKeys, [ older.key ]);
  assert.equal(trim.afterBytes, 20);
  for (const kept of [ live, locked, renewed, newer, pressure ])
  {
    assert.equal(motherLode.Lookup(kept.key), kept.resource);
  }
  assert.equal(motherLode.ClearCached(), 2);
  assert.equal(motherLode.Lookup(newer.key), null);
  assert.equal(motherLode.Lookup(renewed.key), renewed.resource);
});

test("Lookup__Result answers Carbon's LookupResult and takes a cached entry back out (MotherLode.cpp:122-165)", () =>
{
  const motherLode = new MotherLode({ cacheSize: 30, now: () => 10 });
  const { LOOKUP_SUCCESS, LOOKUP_CACHED } = MotherLode.LookupResult;
  const found = { value: "stale" };

  // A missing key is LOOKUP_SUCCESS with nothing (MotherLode.cpp:132-140).
  assert.equal(motherLode.Lookup__Result(getMotherLodeKey("res:/data/absent.bin"), found), LOOKUP_SUCCESS);
  assert.equal(found.value, null);

  // In use, an entry is shared, and the lookup renews it.
  const entry = insertSized(motherLode, "found", 20);
  assert.equal(motherLode.Lookup__Result(entry.key, found), LOOKUP_SUCCESS);
  assert.equal(found.value, entry.resource);
  assert.deepEqual(expire(motherLode).cachedKeys, []);

  // Found in the cache, it is LOOKUP_CACHED and in use again (MotherLode.cpp:150-158, :164).
  assert.deepEqual(motherLode.PurgeInactive({ time: 100, maxIdleMilliseconds: 5 }).cachedKeys, [ entry.key ]);
  assert.equal(motherLode.GetStats().cacheBytes, 20);
  assert.equal(motherLode.Lookup__Result(entry.key, found), LOOKUP_CACHED);
  assert.equal(found.value, entry.resource);
  assert.deepEqual([ motherLode.GetStats().live, motherLode.GetStats().cacheBytes ], [ 0, 0 ]);
  assert.equal(motherLode.Lookup__Result(entry.key, found), LOOKUP_SUCCESS);
});

test("MotherLode keeps an entry whose size is unknown pending until it is known", () =>
{
  const motherLode = new MotherLode({ cacheSize: 100 });
  const pending = insertSized(motherLode, "pending", 0);
  pending.resource.known = false;
  const unwanted = insertSized(motherLode, "unwanted", 0);
  unwanted.resource.known = false;

  assert.deepEqual(expire(motherLode).cachedKeys, [ pending.key, unwanted.key ]);
  assert.equal(motherLode.GetStats().live, 2);
  assert.equal(motherLode.GetStats().bytes, 0);
  assert.equal(motherLode.TrimCache().evicted, 0);

  // MotherLode.cpp:208-249: once known, a size joins the LRU; zero is dropped.
  pending.resource.known = true;
  pending.resource.size = 40;
  unwanted.resource.known = true;
  const trim = motherLode.TrimCache();

  assert.deepEqual(trim.evictedKeys, [ unwanted.key ]);
  assert.equal(trim.afterBytes, 40);
  assert.equal(blue.resMan.GetResourceStatus(unwanted.resource).purged, true);
  assert.equal(motherLode.Lookup(pending.key), pending.resource);
});

test("MotherLode cache trim preserves failed owners and reports partial pressure relief", () =>
{
  const motherLode = new MotherLode({ cacheSize: 100 });
  const { key: failingKey, resource: failing } = insertSized(motherLode, "failing-cache", 60);
  const { key: stuckKey, resource: stuck } = insertSized(motherLode, "stuck-cache", 60);
  const { key: goodKey, resource: good } = insertSized(motherLode, "good-cache", 60);
  for (const resource of [ failing, stuck ])
  {
    resource.onShutdown = () => { throw new Error("expected cache cleanup failure"); };
  }
  expire(motherLode);

  assert.throws(
    () => motherLode.TrimCache(),
    error => error instanceof AggregateError
      && error.code === "CJS_MOTHERLODE_CACHE_TRIM_FAILED"
      && error.result.beforeBytes === 180
      && error.result.afterBytes === 120
      && error.result.overBudget === true
      && error.result.evicted === 1
      && error.result.failed === 2
      && error.result.evictedKeys[0] === goodKey
      && error.result.failedKeys[0] === failingKey
      && error.result.failedKeys[1] === stuckKey
  );
  assert.equal(motherLode.Lookup(failingKey), failing);
  assert.equal(motherLode.Lookup(stuckKey), stuck);
  assert.equal(motherLode.Lookup(goodKey), null);
  assert.equal(blue.resMan.GetResourceStatus(failing).purged, false);
  assert.equal(blue.resMan.GetResourceStatus(good).purged, true);
  forget(motherLode, failingKey);
  forget(motherLode, stuckKey);
});

test("BlueResMan's cache housekeeping, which the scheduler runs each frame, enforces cache pressure; Update does not", async () =>
{
  const motherLode = new MotherLode({ cacheSize: 16 });
  const resMan = new BlueResMan({ motherLode });
  const { key, resource } = insertSized(motherLode, "update-cache", 8);
  const later = insertSized(motherLode, "update-cache-later", 12);
  expire(motherLode);

  assert.equal(resMan.Update(), false, "Update runs the queues only");
  assert.equal(motherLode.Lookup(key), resource);
  resMan.HousekeepCaches();
  assert.equal(motherLode.Lookup(key), null);
  assert.equal(motherLode.Lookup(later.key), later.resource);
  assert.equal((resource.value !== null), false);
  assert.equal(blue.resMan.GetResourceStatus(resource).purged, true);
});

test("MotherLode inactivity purge preserves failed owners and continues", () =>
{
  let time = 0;
  const motherLode = new MotherLode({ now: () => time });
  const failingKey = getMotherLodeKey("res:/data/failing-purge.bin");
  const goodKey = getMotherLodeKey("res:/data/good-purge.bin");
  const failing = cacheResource("res:/data/failing-purge.bin");
  const good = cacheResource("res:/data/good-purge.bin");
  failing.onShutdown = () => { throw new Error("expected purge failure"); };
  good.value = { good: true };
  motherLode.Insert(failingKey, failing);
  motherLode.Insert(goodKey, good);

  time = 10;
  assert.throws(
    () => motherLode.PurgeInactive({ time, maxIdleMilliseconds: 1 }),
    error => error instanceof AggregateError
      && error.code === "CJS_MOTHERLODE_PURGE_FAILED"
      && error.result.purged === 1
      && error.result.purgedKeys[0] === goodKey
      && error.errors[0].code === "CJS_MOTHERLODE_CLEANUP_FAILED"
  );

  assert.equal(motherLode.Lookup(failingKey), failing);
  assert.equal(motherLode.Lookup(goodKey), null);
  assert.equal(blue.resMan.GetResourceStatus(failing).purged, false);
  assert.equal(blue.resMan.GetResourceStatus(good).purged, true);
  forget(motherLode, failingKey);
});

test("the cache's exposed rows: maxMemUsage, memUsage, items, nWeak, GetCachedKeys, GetNonCachedKeys (MotherLode_Blue.cpp:19-150)", () =>
{
  const motherLode = new MotherLode({ cacheSize: 1000, now: () => 0 });
  const a = insertSized(motherLode, "a", 100);
  const b = insertSized(motherLode, "b", 200);
  const pending = insertSized(motherLode, "pending", 300);
  pending.resource.known = false;
  expire(motherLode);
  const inUse = cacheResource("res:/data/in-use.bin");
  const inUseKey = getMotherLodeKey("res:/data/in-use.bin");
  motherLode.Insert(inUseKey, inUse, { time: 10 });

  assert.equal(motherLode.maxMemUsage, 1000);
  motherLode.maxMemUsage = 2000;
  assert.equal(motherLode.GetCacheSize(), 2000, "the property is GetCacheSize and SetCacheSize");

  // MotherLode.cpp:458-566: the cached entries with a known size, oldest first; the pending one counts nothing.
  assert.equal(motherLode.memUsage, 300);
  assert.deepEqual(motherLode.GetCachedKeys(), [ a.key, b.key ]);
  assert.deepEqual(motherLode.GetNonCachedKeys(), [ inUseKey ]);
  assert.equal(motherLode.nWeak(), 1);
  assert.deepEqual(motherLode.items(), [ [ a.key, a.resource ], [ b.key, b.resource ], [ pending.key, pending.resource ], [ inUseKey, inUse ] ]);
});

test("verbose logs what the cache does to the MotherLode channel (MotherLode.cpp:104-394)", t =>
{
  const messages = [];
  const sink = (channel, _type, _userData, message) => { if (channel.object === "MotherLode") messages.push(message); };
  CcpLog.RegisterLogEcho(sink, CcpLog.LogType.LOGTYPE_INFO);
  t.after(() => CcpLog.UnregisterLogEcho(sink));

  const motherLode = new MotherLode({ cacheSize: 1000, now: () => 0 });
  const quiet = insertSized(motherLode, "quiet", 100);
  assert.deepEqual(messages, [], "off by default");

  motherLode.verbose = true;
  const loud = insertSized(motherLode, "loud", 200);
  motherLode.Lookup__Result("res:/data/missing.bin", { value: null });
  expire(motherLode);
  motherLode.Lookup__Result(loud.key, { value: null });

  assert.deepEqual(messages.slice(0, 2), [ `Object ${loud.key}, inserted at ${loud.key}`, "Lookup failed for res:/data/missing.bin" ]);
  assert.ok(messages.includes(`Object ${quiet.key} at ${quiet.key}, attempting to cache`));
  assert.ok(messages.includes(`Object ${loud.key}, size = 200`));
  assert.equal(messages.at(-1), `Object ${loud.key}, Lookup succeeded from cache  at ${loud.key}`);
});
