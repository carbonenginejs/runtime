import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";
import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";

import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import { classRows } from "../support/classRows.js";
import { MarkerTag } from "../support/markerTags.js";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import {
  blue, BlueAsyncRes, BlueResMan, BlueResManQueue, IBlueAsyncResNotifyTarget, IBlueCallbackMan, IBlueResMan, IBluePaths, IBlueResource
} from "../../npm/dist/blue/index.js";
import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";
import "../support/frameLoop.js";
const { fieldRow, memberRows, methodRow } = classRows(ClassInfo);

/** Records queued callbacks so a test can run them as the queue would. */
class QueueResMan extends BlueResMan
{
  queued = [];
  rebuilds = [];
  releases = [];
  cancelled = [];
  reserved = [];
  released = [];
  urgent = false;
  mainThread = true;
  nextId = 1;

  AddToQueue(queue, callback, context, flags)
  {
    const id = this.nextId++;
    this.queued.push({ id, queue, callback, context, flags });
    return id;
  }

  CancelFromQueue(queue, id) { this.cancelled.push({ queue, id }); }
  IsUrgentResourceLoads() { return this.urgent; }
  IsOnMainThread() { return this.mainThread; }
  ReserveBackgroundLoadMemory(size) { this.reserved.push(size); }
  ReleaseBackgroundLoadMemory(size) { this.released.push(size); }

  /** Runs a queued entry as BlueCallbackMan does: `callback(context)` (IBlueCallbackMan.h:12). */
  Run(entry) { return entry.callback(entry.context); }
}

class MapPaths extends IBluePaths
{
  files = new Map();
  requested = [];
  async GetStreamFromPath(path) { this.requested.push(path); return this.files.get(path) ?? null; }
}

class TestRes extends BlueAsyncRes
{
  loadResult = BlueAsyncRes.LoadingResult.LR_SUCCESS;
  prepareResult = true;
  loadedBytes = null;
  cleanups = 0;
  _DoLoad() { this.loadedBytes = this._dataStream.data; return this.loadResult; }
  _DoPrepare() { return this.prepareResult; }
  _CleanupLoadData() { this.cleanups += 1; }
}

class Target extends IBlueAsyncResNotifyTarget
{
  calls = [];
  RebuildCachedData(resource) { this.calls.push([ "rebuild", resource ]); }
  ReleaseCachedData(resource) { this.calls.push([ "release", resource ]); }
}

function setup(t)
{
  const previous = { resMan: blue.resMan, paths: blue.paths };
  const resMan = new QueueResMan(), paths = new MapPaths();
  const notify = resMan.notify;
  const release = notify.ReleaseCachedData;
  const rebuild = notify.RebuildCachedData;
  t.mock.method(notify, "ReleaseCachedData", resource =>
  {
    resMan.releases.push(resource);
    release.call(notify, resource);
  });
  t.mock.method(notify, "RebuildCachedData", resource =>
  {
    resMan.rebuilds.push(resource);
    rebuild.call(notify, resource);
  });
  blue.resMan = resMan;
  blue.paths = paths;
  t.after(() => { blue.resMan = previous.resMan; blue.paths = previous.paths; });
  return { resMan, paths };
}

test("BlueAsyncRes registers Carbon's exposure block", () =>
{
  assert.equal(getRegisteredClassName(BlueAsyncRes), "BlueAsyncRes");
  assert.equal(BeClasses.DynamicCast(new TestRes(), IBlueResource) !== null, true);
  const members = memberRows(BlueAsyncRes);
  for (const [ key, name ] of [ [ "path", "path" ], [ "ext", "ext" ] ])
  {
    const member = members.find(entry => entry.key === key);
    assert.equal(member.name, name, key);
    assert.equal(member.role, "member", key);
    assert.equal(((member.editFlags & EDITFLAGS.READ) !== 0), true, key);
  }
  for (const name of [ "isGood", "isPrepared", "isLoading" ])
  {
    assert.equal(fieldRow(BlueAsyncRes, name).setProperty, null, name);
  }
  for (const name of [ "IsLoading", "IsPrepared", "IsGood", "Reload" ])
  {
    assert.equal(methodRow(BlueAsyncRes, name).macro, "MAP_METHOD_AND_WRAP", name);
  }
});

test("Initialize parses the query and queues the load on the background queue", t =>
{
  const { resMan } = setup(t);
  resMan.urgent = true;
  const res = new TestRes();
  res.Initialize("res:/a/b.dds?size=64&srgb", "");

  assert.equal(res.GetPath(), "res:/a/b.dds?size=64&srgb");
  assert.equal(res.GetFilePath(), "res:/a/b.dds");
  assert.equal(res.GetQuery(), "size=64&srgb");
  assert.deepEqual(res._FindFirstQueryArgumentByName("size"), [ "size", "64" ]);
  assert.deepEqual(res._FindFirstQueryArgumentByName("srgb"), [ "srgb", "" ]);
  assert.equal(res._FindFirstQueryArgumentByName("missing"), null);

  assert.equal(res.IsLoading(), true);
  assert.equal(resMan.queued.length, 1);
  assert.equal(resMan.queued[0].queue, BlueResManQueue.BRMQ_BACKGROUND);
  assert.equal(resMan.queued[0].flags, IBlueCallbackMan.BCBF_URGENT);
  assert.equal(res._loadCbId, resMan.queued[0].id);
});

test("a successful load opens the file without its query, prepares and notifies", async t =>
{
  const { resMan, paths } = setup(t);
  paths.files.set("res:/a.bin", { form: "bytes", data: new Uint8Array(12) });
  const res = new TestRes(), target = new Target();
  target.resource = res;
  res.AddNotifyTarget(target);
  res.Initialize("res:/a.bin?q=1", "");

  await resMan.Run(resMan.queued[0]);
  assert.equal(res.IsPrepared(), false);
  resMan.Run(resMan.queued[1]);

  assert.deepEqual(paths.requested, [ "res:/a.bin" ]);
  assert.equal(res.loadedBytes.byteLength, 12);
  assert.deepEqual(resMan.reserved, [ 12 ]);
  assert.deepEqual(resMan.released, [ 12 ]);
  assert.equal(res._dataStream, null);
  assert.equal(res.IsPrepared(), true);
  assert.equal(res.IsGood(), true);
  assert.equal(res.IsLoading(), false);
  assert.equal(res._loadCbId, 0);
  assert.equal(resMan.rebuilds.filter(value => value === res).length, 1);
  assert.deepEqual(target.calls, [ [ "rebuild", res ] ], "completion reaches the registered owner without polling");
});

test("a data stream loads through the global manager without a new memory budget", async t =>
{
  const { paths } = setup(t);
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  const bytes = new Uint8Array([ 1, 2, 3 ]);
  paths.files.set("res:/budget.bin", { form: "bytes", data: bytes });
  const res = new TestRes();
  res.Initialize("res:/budget.bin", "");
  await resMan.Ready(res);
  assert.equal(res.loadedBytes, bytes);
  assert.equal(res.IsGood(), true);
  assert.equal(res.IsLoading(), false);
  assert.equal(res._dataStream, null);
  assert.equal(res._reservedMemory, 0);
  assert.equal(res.IsPrepared(), true);
});

test("prepare is budgeted on the logical main queue; DONTNOTIFY is not a change", async t =>
{
  const { resMan, paths } = setup(t);
  resMan.mainThread = false;
  paths.files.set("res:/a.bin", { form: "bytes", data: new Uint8Array(4) });
  const res = new TestRes();
  res.loadResult = BlueAsyncRes.LoadingResult.LR_SUCCESS_DONTNOTIFY;
  res.Initialize("res:/a.bin", "");

  await resMan.Run(resMan.queued[0]);
  assert.equal(resMan.queued[1].queue, BlueResManQueue.BRMQ_MAIN);
  assert.equal(res._prepareCbId, resMan.queued[1].id);
  assert.equal(res.IsPrepared(), false);

  resMan.Run(resMan.queued[1]);
  assert.equal(res.IsPrepared(), true);
  assert.equal(res.IsGood(), true);
  assert.equal(res._prepareCbId, 0);
  assert.equal(resMan.rebuilds.filter(value => value === res).length, 0);
});

test("a missing file queues the failure notice and releases cached data", async t =>
{
  const { resMan } = setup(t);
  const res = new TestRes();
  res.Initialize("res:/missing.bin", "");

  await resMan.Run(resMan.queued[0]);
  assert.equal(resMan.queued[1].queue, BlueResManQueue.BRMQ_MAIN);
  resMan.Run(resMan.queued[1]);

  assert.equal(res.IsPrepared(), true);
  assert.equal(res.IsGood(), false);
  assert.equal(res.IsLoading(), false);
  assert.equal(res._loadSucceeded, false);
  assert.equal(res.cleanups, 1);
  assert.equal(resMan.rebuilds.filter(value => value === res).length, 0);
  assert.equal(resMan.releases.filter(value => value === res).length, 1);
});

/** The warnings logged from now until the test ends, as [facility, object, message]. */
function warnings(t)
{
  const logged = [];
  const sink = (channel, type, userData, message) => { if (type === CcpLog.LogType.LOGTYPE_WARN) logged.push([ channel.facility, channel.object, message ]); };
  CcpLog.RegisterLogEcho(sink);
  t.after(() => CcpLog.UnregisterLogEcho(sink));
  return logged;
}

test("each failed load warns once, with its path and the reason (BlueAsyncRes.cpp:131)", async t =>
{
  const { resMan, paths } = setup(t), logged = warnings(t);
  const load = async (path, resource = new TestRes()) => { resource.Initialize(path, ""); await resMan.Run(resMan.queued.pop()); await resMan.Run(resMan.queued.pop()); };
  const line = (path, reason) => [ "blue", "Main", `BlueAsyncRes::LoadAsync: Failed to load '${path}': ${reason}` ];

  await load("res:/missing.bin");
  assert.equal(logged.length, 1);
  assert.deepEqual(logged[0], line("res:/missing.bin", logged[0][2].split("': ")[1]));

  const refused = new TestRes();
  refused._DoOpenStream = async () => { throw new TypeError("Failed to fetch"); };
  await load("res:/refused.bin?tag=1", refused);
  assert.deepEqual(logged[1], line("res:/refused.bin?tag=1", "Failed to fetch"));

  paths.files.set("res:/broken.bin", { form: "bytes", data: new Uint8Array(2) });
  const broken = new TestRes();
  broken.loadResult = BlueAsyncRes.LoadingResult.LR_FAILED;
  await load("res:/broken.bin", broken);
  assert.deepEqual(logged[2], line("res:/broken.bin", "Failed to load resource: res:/broken.bin"));
  assert.equal(logged.length, 3);
});

test("a load that works, a failed prepare and a cancelled load do not warn", async t =>
{
  const { resMan, paths } = setup(t), logged = warnings(t);
  paths.files.set("res:/a.bin", { form: "bytes", data: new Uint8Array(2) });

  const good = new TestRes(), unprepared = new TestRes();
  unprepared.prepareResult = false;
  for (const resource of [ good, unprepared ])
  {
    resource.Initialize("res:/a.bin", "");
    await resMan.Run(resMan.queued.pop());
    await resMan.Run(resMan.queued.pop());
  }
  assert.deepEqual([ good._isGood, unprepared._isGood, unprepared._isPrepared ], [ true, false, true ]);

  // Cancelled, shut down and reloaded while the read is under way, which then fails.
  for (const end of [ "CancelPendingLoad", "Shutdown", "Reload" ])
  {
    const resource = new TestRes();
    let refuse;
    resource._DoOpenStream = () => new Promise((_resolve, reject) => { refuse = reject; });
    resource.Initialize("res:/a.bin", "");
    const loading = resMan.Run(resMan.queued.pop());
    resource[end]();
    refuse(new TypeError("Failed to fetch"));
    await loading;
  }
  assert.deepEqual(logged, []);
});

test("Reload cancels and queues a fresh load; starting it is not a change", t =>
{
  const { resMan } = setup(t);
  const res = new TestRes();
  res.Initialize("res:/a.bin", "ddsraw");
  const firstId = res._loadCbId;

  res.Reload();

  assert.deepEqual(resMan.cancelled, [ { queue: BlueResManQueue.BRMQ_BACKGROUND, id: firstId } ]);
  assert.equal(resMan.rebuilds.length, 0);
  assert.equal(resMan.queued.length, 2);
  assert.equal(res.GetExt(), "ddsraw");
  assert.equal(res._loadCbId, resMan.queued[1].id);
});

test("owners register through resources without manager forwarding methods", t =>
{
  const { resMan } = setup(t);
  const res = new TestRes(), target = new Target();
  target.resource = res;
  res.AddNotifyTarget(target);
  res._NotifyRebuildCachedData();
  assert.deepEqual(target.calls, [["rebuild", res]]);
  res.RemoveNotifyTarget(target);
  res._NotifyReleaseCachedData();
  assert.equal(target.calls.length, 1);
  assert.equal("AddNotifyTarget" in resMan, false);
  assert.equal("_NotifyRebuildCachedData" in resMan, false);
});

test("prepared resource registration rebuilds immediately and unregisters only its selected owner", t =>
{
  const { resMan } = setup(t);
  const first = new TestRes(), second = new TestRes();
  const owner = new Target(), peer = new Target();
  first._isPrepared = true;
  first.AddNotifyTarget(owner);
  first.AddNotifyTarget(peer);
  second.AddNotifyTarget(owner);
  assert.deepEqual(owner.calls, [["rebuild", first]]);
  assert.deepEqual(peer.calls, [["rebuild", first]]);

  first.RemoveNotifyTarget(owner);
  first._NotifyReleaseCachedData();
  second._NotifyRebuildCachedData();
  assert.deepEqual(owner.calls, [["rebuild", first], ["rebuild", second]]);
  assert.deepEqual(peer.calls, [["rebuild", first], ["release", first]]);
  assert.deepEqual(resMan.notify.GetByOwner(owner).map(link => link.resource), [second]);
  assert.deepEqual(resMan.notify.GetByOwner(peer).map(link => link.resource), [first]);
});
