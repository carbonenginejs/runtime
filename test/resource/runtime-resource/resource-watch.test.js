// The readiness watch: resolve once every resource an object reaches has
// finished, so the object can be shown whole instead of built in pieces.
//
// Ours (BlueResMan.Watch JSDoc): ccpwgl's Tw2MotherLode.Watch,
// not Carbon's Tr2LoadPrepareFence. Also pins the two error paths agreed with
// it: a resource left EMPTY is failed rather than waited on forever, and a
// failed load is prepared but bad; late cancelled attempts are covered separately.
import assert from "node:assert/strict";
import { test, beforeEach, afterEach } from "node:test";

import "../../../npm/dist/index.js";
import { BlueResMan, BlueAsyncRes, blue, getMotherLodeKey } from "../../../npm/dist/blue/index.js";
import { CjsBlueScheduler } from "../../../npm/dist/blue/services/CjsBlueScheduler.js";
import { Tr2Effect, TriTextureParameter } from "../../../npm/dist/trinity/index.js";
import { TriTextureRes } from "../../../npm/dist/trinity/resources/index.js";
import { Tr2EffectRes } from "../../../npm/dist/trinity/shader/index.js";
import { HoldFrameLoop } from "../../support/frameLoop.js";


/** Fixture completion uses the native flags and manager operation settlement. */
function prepared(resource)
{
  resource._isLoading = false;
  resource._SetGood(true);
  resource._SetPrepared(true);
  blue.resMan._FinishResourceLoad(resource);
}


/** An effect holding an effect resource and one texture, both in REQUESTED. */
function watchedEffect()
{
  const effect = new Tr2Effect();
  const effectRes = new Tr2EffectRes();
  effectRes.path = "res:/fx/thing.sm_hi";
  effectRes._isLoading = true;
  effect.effectResource = effectRes;
  const texture = addTexture(effect, "res:/tex/a.dds", true);
  return { effect, effectRes, texture };
}


function addTexture(effect, path, state)
{
  const texture = new TriTextureRes();
  texture.path = path;
  texture._isLoading = state;
  const parameter = new TriTextureParameter();
  parameter.SetParameterName(path);
  parameter.SetResource(texture);
  effect.AddResource(parameter);
  return texture;
}


/** Records how a watch promise settled, without awaiting it. */
function track(promise)
{
  const outcome = { settled: false, value: null, error: null };
  promise.then(value => { outcome.settled = true; outcome.value = value; },
    error => { outcome.settled = true; outcome.error = error; });
  return outcome;
}


const tick = () => new Promise(resolve => setImmediate(resolve));


test("a watch renews on half the idle limit, and stops renewing when the limit is 0 or less", async t =>
{
  HoldFrameLoop(t);
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  const { effect, texture } = watchedEffect();
  let renewals = 0;
  texture.KeepAlive = () => { renewals++; };
  const outcome = track(resMan.Watch(effect, null, { timeoutMilliseconds: 1e12, stallMilliseconds: 1e12 }));

  // The default limit is 300000 ms, so a watch renews every 150000.
  resMan.UpdateWatched({ time: 0 });
  const first = renewals;
  resMan.UpdateWatched({ time: 200000 });
  assert.ok(renewals > first, "a positive limit renews");

  resMan.autoPurgeMaxIdleMilliseconds = 0;
  const before = renewals;
  resMan.UpdateWatched({ time: 400000 });
  resMan.UpdateWatched({ time: 550000 });
  await tick();
  assert.equal(renewals, before, "no idle limit: nothing to renew against");
  assert.equal(outcome.settled, false, "the watch is still live");
});


test("a watch resolves after two updates with nothing pending", async t =>
{
  // The test counts its own updates; a frame-loop Update between them is a third.
  HoldFrameLoop(t);
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  const { effect, effectRes, texture } = watchedEffect();
  const outcome = track(resMan.Watch(effect));

  resMan.UpdateWatched({ time: 0 });
  prepared(effectRes);
  resMan.UpdateWatched({ time: 10 });
  await tick();
  assert.equal(outcome.settled, false, "the texture is still loading");

  prepared(texture);
  resMan.UpdateWatched({ time: 20 });
  await tick();
  assert.equal(outcome.settled, false, "one quiet update is not enough");

  resMan.UpdateWatched({ time: 30 });
  await tick();
  assert.equal(outcome.value.object, effect);
  assert.deepEqual(outcome.value.failed, []);
});


test("a resource added by a finishing parent is still counted", async () =>
{
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  const { effect, effectRes, texture } = watchedEffect();
  prepared(effectRes);
  prepared(texture);
  const outcome = track(resMan.Watch(effect));

  resMan.UpdateWatched({ time: 0 });                   // quiet once
  const late = addTexture(effect, "res:/tex/late.dds", true);
  resMan.UpdateWatched({ time: 10 });                  // the late child resets it
  prepared(late);
  resMan.UpdateWatched({ time: 20 });
  resMan.UpdateWatched({ time: 30 });
  await tick();
  assert.equal(outcome.value.object, effect);
});


test("a failed resource does not hold the watch, and is reported", async () =>
{
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  const { effect, effectRes, texture } = watchedEffect();
  const outcome = track(resMan.Watch(effect));
  prepared(effectRes);
  resMan._FailResourceLoad(texture, new Error("missing"));
  resMan.UpdateWatched({ time: 0 });
  resMan.UpdateWatched({ time: 1 });
  await tick();
  assert.deepEqual(outcome.value.failed, [ texture ]);
});


test("the watch renews a purged resource and waits for its same-handle reload", async () =>
{
  let release, reads = 0;
  class WatchedResource extends BlueAsyncRes
  {
    _DoLoad() { return BlueAsyncRes.LoadingResult.LR_SUCCESS; }
    _DoPrepare() { return true; }
  }
  const resMan = new BlueResMan({ source: {Read() { reads++; return new Promise(resolve => { release = resolve; }); }} });
  blue.resMan = resMan;
  resMan.RegisterExtension("watch", WatchedResource);
  const resource = new WatchedResource();
  resource.path = "res:/watch.watch";
  resMan._MarkResourcePurged(resource);
  const outcome = track(resMan.Watch(resource));
  resMan.UpdateWatched({time: 0});
  resMan.UpdateWatched({time: 1});
  await tick();
  assert.equal(outcome.settled, false);
  assert.equal(reads, 1);
  assert.equal(resource.IsLoading(), true);
  release(new Uint8Array([1]));
  await resMan.Ready(resource);
  resMan.UpdateWatched({time: 2});
  resMan.UpdateWatched({time: 3});
  await tick();
  assert.equal(outcome.value.object, resource);
  assert.equal(resMan.Lookup(resource.GetPath()), resource);
});


test("a resource left EMPTY is failed after the stall limit, and the watch completes", async t =>
{
  // UpdateWatched runs on this test's clock; the frame loop's Update would not.
  HoldFrameLoop(t);
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  const { effect, effectRes, texture } = watchedEffect();
  prepared(effectRes);
  prepared(texture);
  const stub = addTexture(effect, "res:/tex/never.dds", false);
  const outcome = track(resMan.Watch(effect, null, { stallMilliseconds: 100 }));

  resMan.UpdateWatched({ time: 0 });
  resMan.UpdateWatched({ time: 99 });
  await tick();
  assert.equal(outcome.settled, false);
  assert.equal(stub.IsPrepared(), false);

  resMan.UpdateWatched({ time: 100 });
  assert.equal(stub.IsPrepared(), true);
  assert.equal(stub.IsGood(), false);
  assert.equal(resMan.GetResourceStatus(stub).error.code, "CJS_RESOURCE_NEVER_STARTED");
  assert.match(resMan.GetResourceStatus(stub).error.message, /Resource never started/);
  resMan.UpdateWatched({ time: 101 });
  await tick();
  assert.deepEqual(outcome.value.failed, [ stub ]);
});


test("a watch times out naming what was still pending", async () =>
{
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  const { effect } = watchedEffect();
  const outcome = track(resMan.Watch(effect, null, { timeoutMilliseconds: 50 }));
  resMan.UpdateWatched({ time: 0 });
  resMan.UpdateWatched({ time: 50 });
  await tick();
  assert.equal(outcome.error.code, "CJS_RESOURCE_WATCH_TIMEOUT");
  assert.deepEqual(outcome.error.pending.sort(), [ "res:/fx/thing.sm_hi", "res:/tex/a.dds" ]);
});


test("Unwatch rejects the watch and stops counting it", async () =>
{
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  const { effect } = watchedEffect();
  const outcome = track(resMan.Watch(effect));
  assert.equal(resMan.Unwatch(effect), true);
  assert.equal(resMan.Unwatch(effect), false);
  await tick();
  assert.equal(outcome.error.code, "CJS_RESOURCE_WATCH_CANCELLED");
  assert.equal(resMan.UpdateWatched({ time: 0 }), 0);
});


test("the scheduler's per-frame job advances watches", async () =>
{
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  const scheduler = new CjsBlueScheduler();
  scheduler.AddJob(resMan, "UpdateWatched");
  const { effect, effectRes, texture } = watchedEffect();
  prepared(effectRes);
  prepared(texture);
  const outcome = track(resMan.Watch(effect));
  scheduler.RunWalks();
  scheduler.RunWalks();
  await tick();
  assert.equal(outcome.value.object, effect);
});







/** Counts the watch's resource gathers (blue.traversal.GetResources) until the test ends. */
function countWalks(t)
{
  const { traversal } = blue;
  const GetResources = traversal.GetResources;
  const counter = { walks: 0 };
  traversal.GetResources = function(...args)
  {
    counter.walks += 1;
    return GetResources.apply(this, args);
  };
  t.after(() => { delete traversal.GetResources; });
  return counter;
}


test("a watch settles only after the resources a finish reveals have loaded", async t =>
{
  HoldFrameLoop(t);
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  const { effect, effectRes, texture } = watchedEffect();
  prepared(texture);
  const outcome = track(resMan.Watch(effect));

  resMan.UpdateWatched({ time: 0 });
  // The effect finishes and only then resolves a texture it names.
  prepared(effectRes);
  const revealed = addTexture(effect, "res:/tex/revealed.dds", true);
  resMan.UpdateWatched({ time: 10 });                  // sees the finish
  resMan.UpdateWatched({ time: 20 });                  // gathers, finds the revealed texture
  resMan.UpdateWatched({ time: 30 });
  resMan.UpdateWatched({ time: 40 });
  await tick();
  assert.equal(outcome.settled, false, "the revealed texture is still loading");

  prepared(revealed);
  resMan.UpdateWatched({ time: 50 });
  resMan.UpdateWatched({ time: 60 });
  await tick();
  assert.equal(outcome.value.object, effect);
});


test("a watch gathers again only after a finish, and never after the final gather", async t =>
{
  HoldFrameLoop(t);
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  const { effect, effectRes, texture } = watchedEffect();
  const walks = countWalks(t);
  const outcome = track(resMan.Watch(effect));

  resMan.UpdateWatched({ time: 0 });
  assert.equal(walks.walks, 1, "the first update gathers");
  for (let time = 1; time < 10; time++) resMan.UpdateWatched({ time });
  assert.equal(walks.walks, 1, "nothing finished: flags only");

  prepared(effectRes);
  resMan.UpdateWatched({ time: 10 });
  assert.equal(walks.walks, 1, "the update that sees a finish reads flags");
  resMan.UpdateWatched({ time: 11 });
  assert.equal(walks.walks, 2, "the next one gathers");
  for (let time = 12; time < 20; time++) resMan.UpdateWatched({ time });
  assert.equal(walks.walks, 2);

  prepared(texture);
  resMan.UpdateWatched({ time: 20 });                  // the last finish: quiet once
  resMan.UpdateWatched({ time: 21 });                  // the final gather: quiet twice, settles
  assert.equal(walks.walks, 3);
  await tick();
  assert.equal(outcome.value.object, effect);

  for (let time = 22; time < 40; time++) resMan.UpdateWatched({ time });
  assert.equal(walks.walks, 3, "no walk after the final gather");
});


test("a watch renews what finished early while the rest loads, and nothing after it settles", async t =>
{
  HoldFrameLoop(t);
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  resMan.SetAutoPurgePolicy({ maxIdleMilliseconds: 100 });
  const { effect, effectRes, texture } = watchedEffect();
  prepared(effectRes);
  const outcome = track(resMan.Watch(effect));

  resMan.activityTime = 1000;
  resMan.UpdateWatched({ time: 0 });
  assert.equal(effectRes._lastUsedTime, 1000, "the gather renews");
  resMan.activityTime = 1049;
  resMan.UpdateWatched({ time: 49 });
  assert.equal(effectRes._lastUsedTime, 1000, "not again before half the expiry");
  resMan.activityTime = 1050;
  resMan.UpdateWatched({ time: 50 });
  assert.equal(effectRes._lastUsedTime, 1050, "the early finisher is renewed while the texture loads");
  resMan.activityTime = 1100;
  resMan.UpdateWatched({ time: 100 });
  assert.equal(effectRes._lastUsedTime, 1100);
  assert.equal(texture._lastUsedTime, 1100);

  prepared(texture);
  resMan.UpdateWatched({ time: 101 });
  resMan.UpdateWatched({ time: 102 });
  await tick();
  assert.equal(outcome.value.object, effect);
  resMan.activityTime = 2000;
  for (let time = 103; time < 400; time += 10) resMan.UpdateWatched({ time });
  assert.notEqual(effectRes._lastUsedTime, 2000, "a settled watch renews nothing");
  assert.notEqual(texture._lastUsedTime, 2000);
});


test("what finished early outlives the expiry while the rest loads, and lapses once the watch settles", async t =>
{
  HoldFrameLoop(t);
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  resMan.SetAutoPurgePolicy({ maxIdleMilliseconds: 100 });
  const { effect, effectRes, texture } = watchedEffect();
  prepared(effectRes);
  // An unwatched resource used at the same moment, to show the sweep does expire.
  const other = new Tr2EffectRes();
  other.path = "res:/fx/other.sm_hi";
  prepared(other);
  for (const resource of [ effectRes, other ])
  {
    resMan.motherLode.Insert(getMotherLodeKey(resource.GetPath(), resource.GetExt()), resource);
  }
  const sweep = time => resMan.PurgeInactive({ time, maxIdleMilliseconds: 100 });
  const outcome = track(resMan.Watch(effect));

  resMan.activityTime = 1000;
  other.KeepAlive();
  resMan.UpdateWatched({ time: 0 });
  for (let time = 50; time <= 300; time += 50)
  {
    resMan.activityTime = 1000 + time;
    resMan.UpdateWatched({ time });
    sweep(1000 + time + 1);
  }
  assert.equal(resMan.GetResourceStatus(other).purged, true, "an unrenewed resource expires");
  assert.equal(resMan.GetResourceStatus(effectRes).purged, false, "the watch kept the early finisher");

  prepared(texture);
  resMan.UpdateWatched({ time: 301 });
  resMan.UpdateWatched({ time: 302 });
  await tick();
  assert.equal(outcome.value.object, effect);
  resMan.activityTime = 2000;
  for (let time = 350; time <= 600; time += 50) resMan.UpdateWatched({ time });
  sweep(2000);
  assert.equal(resMan.GetResourceStatus(effectRes).purged, true, "a settled watch holds nothing");
});


test("a watch reports its counts on the first update and on each change, in one record", async t =>
{
  HoldFrameLoop(t);
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  const { effect, effectRes, texture } = watchedEffect();
  const seen = [];
  let record = null;
  const outcome = track(resMan.Watch(effect, (progress, root) =>
  {
    assert.equal(root, effect);
    if (record === null) record = progress;
    assert.equal(progress, record, "the record is reused");
    seen.push({ ...progress });
  }));
  resMan.UpdateWatched({ time: 0 });
  resMan.UpdateWatched({ time: 1 });
  prepared(effectRes);
  resMan.UpdateWatched({ time: 2 });
  resMan._FailResourceLoad(texture, new Error("missing"));
  resMan.UpdateWatched({ time: 3 });
  resMan.UpdateWatched({ time: 4 });
  await tick();
  assert.deepEqual(seen, [
    { total: 2, pending: 2, failed: 0 },
    { total: 2, pending: 1, failed: 0 },
    { total: 2, pending: 0, failed: 1 }
  ]);
  assert.deepEqual(outcome.value.failed, [ texture ]);
});


test("destructing the target ends its watch, and it walks no more", async t =>
{
  HoldFrameLoop(t);
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  const { effect } = watchedEffect();
  const walks = countWalks(t);
  const outcome = track(resMan.Watch(effect));
  resMan.UpdateWatched({ time: 0 });
  effect.Destruct();
  assert.equal(resMan.UpdateWatched({ time: 1 }), 1);
  await tick();
  assert.equal(outcome.error.code, "CJS_RESOURCE_WATCH_CANCELLED");
  const after = walks.walks;
  resMan.UpdateWatched({ time: 2 });
  assert.equal(walks.walks, after);
  assert.equal(resMan.Unwatch(effect), false);
});


test("Unwatch mid-load ends the watch: no more walks or renewals", async t =>
{
  HoldFrameLoop(t);
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  const { effect, effectRes } = watchedEffect();
  const walks = countWalks(t);
  const outcome = track(resMan.Watch(effect));
  resMan.activityTime = 10;
  resMan.UpdateWatched({ time: 0 });
  assert.equal(resMan.Unwatch(effect), true);
  resMan.activityTime = 500000;
  prepared(effectRes);
  for (let time = 1; time < 100000; time += 5000) resMan.UpdateWatched({ time });
  await tick();
  assert.equal(outcome.error.code, "CJS_RESOURCE_WATCH_CANCELLED");
  assert.equal(walks.walks, 1);
  assert.equal(effectRes._lastUsedTime, 10);
});


let previousManager;
beforeEach(() => { previousManager = blue.resMan; });
afterEach(() => { try { blue.resMan.Clear(); } finally { blue.resMan = previousManager; } });
