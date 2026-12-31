import { IBlueCallbackMan } from "../../npm/dist/blue/interfaces/IBlueCallbackMan.js";
import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";
import { blue, IRootReader, g_statistics } from "../../npm/dist/blue/index.js";
import assert from "node:assert/strict";
import { test, beforeEach, afterEach } from "node:test";
import { meta, type, be } from "../../npm/dist/blue/exposure/index.js";
import { BlackReader } from "../../npm/dist/blue/formats/black/BlackReader.js";
import { CjsLoadingObject, MotherLode, BlueResMan, BlueResManQueue, BlueAsyncRes, getMotherLodeKey } from "../../npm/dist/blue/index.js";
import { RegisterDataLoader } from "../support/testDataRes.js";
import { HoldFrameLoop } from "../support/frameLoop.js";
import { LOADOBJECT_INIT_FLAG } from "../../npm/dist/blue/exposure/consts/index.js";
import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";
import { Fixture } from "../support/blackFixture.js";
import { CjsFormat } from "@carbonenginejs/resources/format";

// Carbon's LoadObject caches a builder and creates a new object per call
// (BlueResMan.cpp:653-795).

/** What LoadObject caches for a path, in its own cache (m_loadObjectCache): the builder, once its file is read. */
function objectLoad(resMan, path)
{
  return resMan.loadObjectCache.Lookup(getMotherLodeKey(path, ""));
}

/** Reads a file with TestGraphFormat through resMan's shared read, as a resource class or an object reader does. */
function readGraph(resMan, resource, bytes)
{
  return resMan.ReadFormatOnce(resource, { Format: TestGraphFormat }, bytes, resMan._GetResourceRequest(resource));
}

class TestGraphFormat
{
  static { CjsFormat.register(this, "TestGraphFormat"); }
  static async readAsync()
  {
    return {
      list: [ 1, 2 ],
      typed: new Float32Array([ 1, 2 ]),
      carrier: { _sourceClassName: "Carrier", value: 1 }
    };
  }
}

test("RESOURCE-mode routes keep their shared outcome", async () =>
{
  class TestSemanticResource extends BlueAsyncRes
  {
    value = null;
    async _DoLoad()
    {
      this.value = await readGraph(blue.resMan, this, this._dataStream.data);
      return BlueAsyncRes.LoadingResult.LR_SUCCESS;
    }
    _DoPrepare() { return this.value !== null; }
  }
  const resMan = new BlueResMan({ source: { Read() { return new Uint8Array([ 1 ]); } } });
  blue.resMan = resMan;
  resMan.RegisterExtension("graphsemantic", TestSemanticResource);

  const semantic = await resMan.Fetch("res:/data/semantic.graph", { ex: "semantic" });
  assert.equal(BeClasses.DynamicCast(semantic, TestSemanticResource), semantic);
  assert.deepEqual(semantic.value.list, [1, 2]);
  assert.equal(resMan.GetResourcePayload(semantic), null);
  await assert.rejects(
    resMan.LoadObject("res:/data/semantic.graph", LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE, { ex: "semantic" }),
    /is a resource, not an object/u
  );
});

// A registered object builder (CjsLoadingObject.registerObjectBuilder): the parsed file is the
// builder, kept as the payload, and every GetObject asks it for a new object -
// Carbon's BlackReader kept per file (BlueResMan.cpp:722-773,
// BlackReader.cpp:198-208).
function builderManager()
{
  const counter = { reads: 0, builders: 0, objects: 0 };
  const resMan = new BlueResMan({
    source: { Read() { counter.reads += 1; return new Uint8Array([ counter.reads ]); } }
  });
  blue.resMan = resMan;
  CjsLoadingObject.registerObjectBuilder("obj", bytes =>
  {
    counter.builders += 1;
    const read = bytes[0];
    return {
      *CreateObjectWithYield(objectMarker)
      {
        assert.equal(objectMarker, 0);
        counter.objects += 1;
        const shared = { read };
        return { read, list: [ 1, 2 ], a: shared, b: shared };
      }
    };
  });
  return { resMan, counter };
}

test("an object builder is parsed once and builds a new object for every caller", async () =>
{
  const { resMan, counter } = builderManager();
  const path = "res:/data/one.obj";
  const first = await resMan.LoadObject(path);
  const second = await resMan.LoadObject(path);
  const third = await resMan.LoadObject(path);
  assert.notEqual(first, second);
  assert.notEqual(second, third);
  assert.deepEqual(first, second);
  // Sharing inside one graph is the builder's, and survives.
  assert.equal(first.a, first.b);
  assert.notEqual(first.a, second.a);
  assert.equal(counter.reads, 1);
  assert.equal(counter.builders, 1);
  assert.equal(counter.objects, 3);
  // The cache holds the builder itself, never an object a caller holds (BlueResMan.cpp:770-773).
  const builder = objectLoad(resMan, path);
  assert.equal(typeof builder.CreateObjectWithYield, "function");
  assert.notEqual(builder, first);
});

// A reader builder (IRootReader, as Carbon's BlackReader is): LoadObject sets its initialization from the caller's
// Be::LOADOBJECT_INIT_FLAG before each build (BlueResMan.cpp:776-780).
class InitRecordingReader
{ static className = "InitRecordingReader";
  _doInitialize = true;
  SetDoInitialize(value) { this._doInitialize = value; }
  timeSlice = null;
  SetTimeSlice(value) { this.timeSlice = value; }
  *CreateObjectWithYield() { return { initialized: this._doInitialize }; }
}
 meta.define({ name: "InitRecordingReader", interfaces: [ IRootReader ] })(InitRecordingReader);

test("LoadObject's init flag sets a reader builder's initialization per call, each caller its own", async () =>
{
  const resMan = new BlueResMan({ source: { Read() { return new Uint8Array([ 1 ]); } } });
  blue.resMan = resMan;
  CjsLoadingObject.registerObjectBuilder("reader", () => new InitRecordingReader());
  const path = "res:/data/one.reader", { LDOBJ_INITIALIZE, LDOBJ_DONT_INITIALIZE } = LOADOBJECT_INIT_FLAG;
  assert.deepEqual(await resMan.LoadObject(path), { initialized: true }, "Carbon's default initializes");
  assert.deepEqual(await resMan.LoadObject(path, LDOBJ_DONT_INITIALIZE), { initialized: false });
  assert.deepEqual(await resMan.LoadObject(path, LDOBJ_INITIALIZE), { initialized: true }, "the flag is the call's, not the cached reader's");
  const joined = await Promise.all([
    resMan.LoadObject("res:/data/join.reader", LDOBJ_DONT_INITIALIZE),
    resMan.LoadObject("res:/data/join.reader"),
    resMan.LoadObject("res:/data/join.reader", LDOBJ_DONT_INITIALIZE)
  ]);
  assert.deepEqual(joined.map(object => object.initialized), [ false, true, false ], "callers sharing one load each build with their own flag");
});

test("the scheduler supplies the LoadObject slice in seconds to a cached reader", async t =>
{
  const resMan = blue.resMan, setting = "resManLoadObjectTimeSlice";
  const before = blue.settings.GetValue(setting);
  t.after(() =>
  {
    blue.settings.SetValue(setting, before);
    blue.os.scheduler.Tick();
  });

  const path = "res:/data/slice.reader";
  const options = { source: { Read() { return new Uint8Array([ 1 ]); } } };
  CjsLoadingObject.registerObjectBuilder("reader", () => new InitRecordingReader());
  assert.equal(blue.settings.GetDefault(setting), 5);
  await resMan.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE, options);
  const reader = objectLoad(resMan, path);
  assert.equal(reader.timeSlice, 0.005);

  blue.settings.SetValues({ resources: { resManLoadObjectTimeSlice: 12 } });
  blue.os.scheduler.Tick();
  await resMan.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE, options);
  assert.equal(reader.timeSlice, 0.012);
  assert.equal(resMan.mainThreadTimeSlice, 0.005, "the prepare queue keeps its own slice");

  resMan.loadObjectTimeSlice = 0.25;
  assert.equal(resMan.loadObjectTimeSlice, 0.25, "direct writes take effect before the next tick");
  assert.equal(blue.settings.GetValue(setting), 250);
  blue.os.scheduler.Tick();
  await resMan.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE, options);
  assert.equal(reader.timeSlice, 0.25);
});

test("a builder that is not a reader builds as it is, whatever the flag", async () =>
{
  const { resMan, counter } = builderManager();
  const object = await resMan.LoadObject("res:/data/plain.obj", LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE);
  assert.equal(object.read, 1);
  assert.equal(counter.objects, 1);
  // A builder with SetDoInitialize but no IRootReader in its interface table is not a reader either.
  const calls = [];
  const unmapped = new BlueResMan({ source: { Read() { return new Uint8Array([ 1 ]); } } });
  blue.resMan = unmapped;
  CjsLoadingObject.registerObjectBuilder("unmapped", () => ({ SetDoInitialize(value) { calls.push(value); }, *CreateObjectWithYield() { return {}; } }));
  await unmapped.LoadObject("res:/data/one.unmapped", LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE);
  assert.deepEqual(calls, [], "only the interface table makes a builder a reader");
});

test("LoadObject__WChars passes its init flag on", async () =>
{
  const resMan = new BlueResMan({ source: { Read() { return new Uint8Array([ 1 ]); } } });
  blue.resMan = resMan;
  CjsLoadingObject.registerObjectBuilder("reader", () => new InitRecordingReader());
  const object = await resMan.LoadObject__WChars("res:/data/wide.reader", LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE);
  assert.deepEqual(object, { initialized: false });
});

test("callers joining one builder load each receive their own object", async () =>
{
  const { resMan, counter } = builderManager();
  const [ a, b, c ] = await Promise.all([
    resMan.LoadObject("res:/data/join.obj"),
    resMan.LoadObject("res:/data/join.obj"),
    resMan.LoadObject("res:/data/join.obj")
  ]);
  assert.notEqual(a, b);
  assert.notEqual(b, c);
  assert.equal(counter.reads, 1);
  assert.equal(counter.builders, 1);
});

test("Wait drains the yielded builds that a shared file's last prepare starts", async t =>
{
  HoldFrameLoop(t);
  const { resMan, counter } = builderManager();
  let busy = false;
  CjsLoadingObject.registerObjectBuilder("sharedreader", () => ({
    *CreateObjectWithYield()
    {
      while (busy) yield true;
      busy = true;
      yield;
      busy = false;
      return {};
    }
  }));
  const path = "res:/data/shared.sharedreader";
  const first = resMan.LoadObject(path);
  const second = resMan.LoadObject(path);
  assert.equal(resMan.GetPendingLoads(), 1);

  await resMan.Wait();
  assert.equal(resMan.GetPendingPrepares(), 0);
  assert.equal(counter.reads, 1);
  assert.notEqual(await first, await second);
});

test("Wait after manually pumping the final prepare sees the reader it wakes", async t =>
{
  HoldFrameLoop(t);
  const { resMan, counter } = builderManager();
  resMan._mainThreadTimeSlice = 0;
  const request = resMan.LoadObject("res:/data/manual.obj");
  for (let pass = 0; pass < 32 && !resMan.GetPendingPrepares(); pass++)
  {
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.equal(resMan.GetPendingPrepares(), 1);
  resMan.Update();
  assert.equal(resMan.GetPendingPrepares(), 0);
  assert.equal(resMan.GetPendingLoads(), 0);
  await resMan.Wait();
  assert.equal(resMan.GetPendingPrepares(), 0);
  await request;
  assert.equal(counter.objects, 1);
});

test("Wait lets a loader start its next object through nested async helpers", async t =>
{
  await checkNestedWait(t, true);
});

for (const manual of [ false, true ])
{
  const driver = manual ? "after a manual Update" : "while pumping";
  test(`Wait drains a dependent cached build with an immediate yield ${driver}`, async t =>
  {
    await checkNestedWait(t, manual, () => 0);
  });
  test(`Wait drains a dependent cached build with a resolved yield ${driver}`, async t =>
  {
    await checkNestedWait(t, manual, () => Promise.resolve());
  });
}

async function checkNestedWait(t, manual, yieldQueue)
{
  const { resMan, counter } = builderManager();
  const path = "res:/data/follow.obj";
  await resMan.LoadObject(path);
  HoldFrameLoop(t);
  resMan._mainThreadTimeSlice = 0;
  async function read()
  {
    return await resMan.LoadObject(path);
  }
  async function load()
  {
    await read();
    return resMan.LoadObject(path);
  }
  const request = load();
  if (manual)
  {
    // Finish the first step just before Wait sees two empty queues.
    resMan.Update();
    assert.equal(resMan.GetPendingPrepares(), 0);
  }
  await resMan.Wait({ yield: yieldQueue });
  assert.equal(counter.objects, 3);
  assert.equal(resMan.GetPendingPrepares(), 0);
  await request;
}

test("Wait confirms an empty queue after a synchronous custom yield", async t =>
{
  HoldFrameLoop(t);
  const { resMan } = builderManager();
  let prepared = false;
  resMan.AddToQueue(BlueResManQueue.BRMQ_MAIN, () =>
  {
    Promise.resolve().then(() => {}).then(() =>
    {
      resMan.AddToQueue(BlueResManQueue.BRMQ_MAIN, () => { prepared = true; });
    });
  });
  await resMan.Wait({ yield: () => 0 });
  assert.equal(prepared, true);
});

test("ReloadObject reads a cached builder's file again, and later loads build from the new builder", async () =>
{
  const { resMan, counter } = builderManager();
  const path = "res:/data/reload.obj";
  await resMan.LoadObject(path);
  assert.equal((await resMan.ReloadObject(path)).read, 2);
  assert.equal((await resMan.LoadObject(path)).read, 2);
  assert.equal(counter.reads, 2);
  assert.equal(counter.builders, 2);
});

test("GetResource has no factory for an object file, as Carbon's (BlueResMan.cpp:266-273); a Res route still answers", async () =>
{
  const { resMan } = builderManager();
  assert.equal(resMan.GetResource("res:/data/refused.obj"), null);
  assert.equal(resMan.GetResource("RES:/Data/Refused.OBJ"), null);
  RegisterDataLoader(resMan, "bin", bytes => bytes);
  const handle = resMan.GetResource("res:/data/plain.bin");
  await resMan.Ready(handle);
  assert.equal(typeof handle.GetPath, "function");
});

test("LoadObject refuses a load that yields plain data, and names the plain read", async () =>
{
  const refused = /yields plain data, not an object; read it with ReadResource/u;
  const resMan = new BlueResMan({ source: { Read() { return new Uint8Array([ 1 ]); } } });
  blue.resMan = resMan;
  // An object route whose reader is a format, which reads plain values.
  resMan.RegisterExtension("plain", CjsLoadingObject);
  CjsLoadingObject.registerObjectLoader("plain", (bytes, context) => readGraph(context.resMan, context.resource, bytes));
  // A bare loader returning data.
  CjsLoadingObject.registerObjectLoader("json", () => ({ plain: true }));

  await assert.rejects(resMan.LoadObject("res:/data/a.json"), refused);
  await assert.rejects(resMan.LoadObject("res:/data/a.plain"), refused);

  // Negative control: a RESOURCE-mode type is answered.
  class TestSemanticResource extends BlueAsyncRes
  {
    value = null;
    async _DoLoad()
    {
      this.value = await readGraph(blue.resMan, this, this._dataStream.data);
      return BlueAsyncRes.LoadingResult.LR_SUCCESS;
    }
    _DoPrepare() { return this.value !== null; }
  }
  resMan.RegisterExtension("graphsemantic", TestSemanticResource);
  const semantic = await resMan.FetchResource("res:/data/s.graph", { ex: "semantic" });
  assert.equal(BeClasses.DynamicCast(semantic, TestSemanticResource), semantic);
});

/** Hold the external frame driver and prime a deterministic MAIN slice after loading the cached reader. */
function holdFreshSlice(t, resMan, now = () => 0)
{
  HoldFrameLoop(t);
  t.mock.method(BlueResMan, "_defaultQueueNow", now);
  resMan.Update();
}

test("a cached builder starts inline and a complete build needs no MAIN entry", async t =>
{
  const { resMan, counter } = builderManager();
  const path = "res:/data/inline.obj";
  const first = await resMan.LoadObject(path);
  holdFreshSlice(t, resMan);
  const before = resMan.GetPendingPrepares();
  const next = resMan.LoadObject(path);
  assert.equal(counter.objects, 2);
  assert.equal(resMan.GetPendingPrepares(), before);
  assert.notEqual(await next, first);
  assert.equal(counter.reads, 1);
});

test("cached first steps share the prepare slice and do not force an over-budget drain", async t =>
{
  const { resMan, counter } = builderManager();
  const path = "res:/data/many.obj";
  await resMan.LoadObject(path);
  HoldFrameLoop(t);
  let clock = 0;
  t.mock.method(BlueResMan, "_defaultQueueNow", () => clock);
  resMan._mainThreadTimeSlice = 0.005;
  resMan.AddToQueue(BlueResManQueue.BRMQ_MAIN, () => { clock += 2; });
  resMan.Update();

  let starts = 0;
  objectLoad(resMan, path).CreateObjectWithYield = function* ()
  {
    clock += 2;
    return { index: starts++ };
  };
  // More than the overflow threshold for resource prepares (BlueResMan.cpp:463).
  const requests = Array.from({ length: 305 }, () => resMan.LoadObject(path));
  assert.equal(starts, 2, "the prepare spent 2 ms, leaving 3 ms for first steps");
  assert.equal(resMan.GetPendingPrepares(), 303);
  resMan.Update();
  assert.equal(starts, 5, "three more two-millisecond reads hit the next five-millisecond limit");

  while (resMan.GetPendingPrepares() > 0)
  {
    const before = starts;
    resMan.Update();
    assert.equal(starts - before, 3);
  }
  const objects = await Promise.all(requests);
  assert.deepEqual(objects.map(object => object.index), Array.from(requests.keys()));
  assert.equal(counter.reads, 1);
});

test("a zero prepare slice still advances one cold shared build per update", async t =>
{
  HoldFrameLoop(t);
  const { resMan, counter } = builderManager();
  resMan._mainThreadTimeSlice = 0;
  resMan.maxAllowedInPrepareQueue = 0;
  const requests = Array.from({ length: 6 }, () => resMan.LoadObject("res:/data/cold.obj"));
  for (let pass = 0; pass < 32 && counter.objects < requests.length; pass++)
  {
    const before = counter.objects;
    resMan.Update();
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(counter.objects - before <= 1);
  }
  assert.equal(counter.objects, requests.length);
  assert.equal(counter.reads, 1);
  assert.equal(new Set(await Promise.all(requests)).size, requests.length);
});

test("resource prepares behind a reader burst cannot force all the reader steps into one frame", async t =>
{
  const { resMan } = builderManager();
  const path = "res:/data/mixed.obj";
  await resMan.LoadObject(path);
  HoldFrameLoop(t);
  resMan.maxAllowedInPrepareQueue = 1;
  resMan._mainThreadTimeSlice = 0;
  const requests = Array.from({ length: 5 }, () => resMan.LoadObject(path));
  let prepared = 0;
  for (let i = 0; i < 4; i++) resMan.AddToQueue(BlueResManQueue.BRMQ_MAIN, () => { prepared++; });
  resMan.Update();
  assert.equal(resMan.GetPendingPrepares(), 8);
  for (let i = 0; i < 3; i++) resMan.Update();
  assert.equal(prepared, 0, "the last object is still ahead of the prepares");
  resMan.Update();
  assert.equal(prepared, 3, "resource prepares still drain to their threshold");
  await resMan.Wait();
  assert.equal(prepared, 4);
  assert.equal(new Set(await Promise.all(requests)).size, requests.length);
});

test("overflow drains excess prepares up to the next reader, including urgent prepares", async t =>
{
  const { resMan, counter } = builderManager();
  const path = "res:/data/overflow.obj";
  await resMan.LoadObject(path);
  HoldFrameLoop(t);
  resMan._mainThreadTimeSlice = 0;
  resMan.maxAllowedInPrepareQueue = 1;
  let prepares = 0;
  const prepare = () => { prepares++; };
  const first = resMan.LoadObject(path);
  for (let i = 0; i < 4; i++) resMan.AddToQueue(BlueResManQueue.BRMQ_MAIN, prepare, null, IBlueCallbackMan.BCBF_URGENT);
  resMan.Update();
  assert.equal(prepares, 3, "one real prepare remains ahead of the build");
  assert.equal(counter.objects, 1);
  resMan.Update();
  assert.equal(prepares, 4);
  assert.equal(counter.objects, 1, "no overflow for just the reader");
  resMan.Update();
  await first;

  resMan.AddToQueue(BlueResManQueue.BRMQ_MAIN, prepare);
  resMan.AddToQueue(BlueResManQueue.BRMQ_MAIN, prepare);
  const second = resMan.LoadObject(path);
  for (let i = 0; i < 3; i++) resMan.AddToQueue(BlueResManQueue.BRMQ_MAIN, prepare);
  resMan.Update();
  assert.equal(prepares, 6, "stop at the reader even with prepares behind it");
  assert.equal(counter.objects, 2);
  resMan.Update();
  assert.equal(prepares, 8, "after the reader, drain prepares down to one");
  await second;
  await resMan.Wait();
  assert.equal(prepares, 9);
});

/** Use the scheduler's registered MAIN budget member on the manager owned by this test. */
function startFrame(resMan)
{
  const entry = blue.os.scheduler._managers.find(item => item.manager.constructor === BlueResMan);
  resMan[entry.member] = entry.slice / entry.unit;
}

test("a scheduler frame shares its slice with inline loads before the resource tick", async t =>
{
  const { resMan } = builderManager();
  const path = "res:/data/frame.obj";
  await resMan.LoadObject(path);
  let clock = 0;
  holdFreshSlice(t, resMan, () => clock);
  let cost = 4;
  objectLoad(resMan, path).CreateObjectWithYield = function* ()
  {
    clock += cost;
    return {};
  };
  let prepared = 0;
  const prepare = () => { clock++; prepared++; };
  startFrame(resMan);
  const first = resMan.LoadObject(path);
  for (let i = 0; i < 6; i++) resMan.AddToQueue(BlueResManQueue.BRMQ_MAIN, prepare);
  resMan.Update();
  assert.equal(prepared, 1, "the inline step spent 4 of 5 ms");
  await first;
  startFrame(resMan);
  resMan.Update();
  assert.equal(prepared, 6);
  cost = 5;
  startFrame(resMan);
  const second = resMan.LoadObject(path);
  assert.equal(clock, 15, "new frame, new budget");
  resMan.AddToQueue(BlueResManQueue.BRMQ_MAIN, prepare);
  resMan.Update();
  assert.equal(prepared, 6, "no extra entry when the inline load spent the frame");
  await second;
  startFrame(resMan);
  resMan.Update();
  assert.equal(prepared, 7);
});

test("an injected MAIN clock also measures inline starts", async t =>
{
  const { resMan } = builderManager();
  const path = "res:/data/clock.obj";
  await resMan.LoadObject(path);
  holdFreshSlice(t, resMan);
  let clock = 0;
  resMan._RunMainThreadQueue({ now: () => clock });
  let starts = 0;
  objectLoad(resMan, path).CreateObjectWithYield = function* ()
  {
    starts++;
    clock += 5;
    return {};
  };
  const first = resMan.LoadObject(path);
  const second = resMan.LoadObject(path);
  assert.equal(starts, 1);
  assert.equal(resMan.GetPendingPrepares(), 1);
  resMan.Update();
  await Promise.all([ first, second ]);
});

test("a prepare that spent the slice cannot start another cached reader inline", async t =>
{
  const { resMan, counter } = builderManager();
  const path = "res:/data/inside.obj";
  await resMan.LoadObject(path);
  let clock = 0;
  holdFreshSlice(t, resMan, () => clock);
  let request;
  resMan.AddToQueue(BlueResManQueue.BRMQ_MAIN, () =>
  {
    clock += 5;
    request = resMan.LoadObject(path);
  });
  resMan.Update();
  assert.equal(counter.objects, 1);
  assert.equal(resMan.GetPendingPrepares(), 1);
  resMan.Update();
  await request;
  assert.equal(counter.objects, 2);
});

test("successive frame starts cannot starve a pending prepare", async t =>
{
  const { resMan } = builderManager();
  const path = "res:/data/pre-tick.obj";
  await resMan.LoadObject(path);
  let clock = 0;
  holdFreshSlice(t, resMan, () => clock);
  objectLoad(resMan, path).CreateObjectWithYield = function* ()
  {
    clock += 5;
    return {};
  };
  let prepared = false;
  const requests = [];
  for (let pass = 0; pass < 3; pass++)
  {
    startFrame(resMan);
    requests.push(resMan.LoadObject(path));
    if (pass === 0) resMan.AddToQueue(BlueResManQueue.BRMQ_MAIN, () => { prepared = true; });
    resMan.Update();
  }
  assert.equal(prepared, true);
  await resMan.Wait();
  await Promise.all(requests);
});

test("a nested build refuses a reference to any reader already running on the same stack", async t =>
{
  const { resMan } = builderManager();
  const outer = "res:/data/outer.obj", inner = "res:/data/inner.obj";
  await resMan.LoadObject(outer);
  await resMan.LoadObject(inner);
  holdFreshSlice(t, resMan);

  let nested, cycle, self;
  let calls = 0;
  objectLoad(resMan, outer).CreateObjectWithYield = function* ()
  {
    if (++calls === 1)
    {
      nested = resMan.LoadObject(inner);
      self = resMan.LoadObject(outer);
    }
    return { outer: true };
  };
  objectLoad(resMan, inner).CreateObjectWithYield = function* ()
  {
    cycle = resMan.LoadObject(outer);
    return { inner: true };
  };

  const first = resMan.LoadObject(outer);
  assert.equal(calls, 1);
  assert.deepEqual(await first, { outer: true });
  assert.deepEqual(await nested, { inner: true });
  assert.equal(await cycle, null);
  assert.equal(await self, null);
  assert.deepEqual(await resMan.LoadObject(outer), { outer: true });
  assert.equal(calls, 2);
});

test("a failed first step rejects the promise and leaves the reader available", async t =>
{
  const { resMan } = builderManager();
  const path = "res:/data/retry.obj";
  await resMan.LoadObject(path);
  holdFreshSlice(t, resMan);
  let calls = 0;
  objectLoad(resMan, path).CreateObjectWithYield = function* ()
  {
    if (++calls === 1) throw new Error("first step failed");
    return { recovered: true };
  };
  const failure = assert.rejects(resMan.LoadObject(path), /first step failed/);
  assert.equal(calls, 1);
  await failure;
  assert.deepEqual(await resMan.LoadObject(path), { recovered: true });
});

test("yielded object builds resume FIFO within the prepare budget, re-entrant last", async t =>
{
  let starts = 0;
  let clock = 0;
  let built = 0;
  const resMan = new BlueResMan({ source: { Read() { return new Uint8Array([ 1 ]); } } });
  blue.resMan = resMan;
  CjsLoadingObject.registerObjectBuilder("obj", () => ({
    *CreateObjectWithYield()
    {
      starts++;
      yield false;
      clock += 6;
      return { sequence: built++ };
    }
  }));
  const path = "res:/data/budget.obj";
  await resMan.LoadObject(path);
  // From here this test pumps Update itself, on its own clock.
  holdFreshSlice(t, resMan, () => clock);

  const order = [];
  const requests = [];
  for (let i = 0; i < 20; i++)
  {
    requests.push(resMan.LoadObject(path).then(object =>
    {
      order.push(i);
      // Re-entrant: asked while draining, so it queues behind every earlier one.
      if (i === 0) requests.push(resMan.LoadObject(path).then(() => order.push("reentrant")));
      return object;
    }));
  }
  await Promise.resolve();
  await new Promise(resolve => setTimeout(resolve, 0));
  // Every build started, but only the initial load has resumed.
  assert.equal(starts, 21);
  assert.equal(built, 1);

  // A 10 ms main-queue slice, the one the scheduler writes at each frame start, on the test's clock.
  resMan._mainThreadTimeSlice = 0.010;
  const perPump = [];
  for (let pumps = 0; pumps < 50 && order.length < 21; pumps++)
  {
    const before = built;
    resMan.Update();
    perPump.push(built - before);
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  await Promise.all(requests);

  assert.deepEqual(order.slice(0, 20), [ ...Array(20).keys() ]);
  assert.equal(order[20], "reentrant");
  // 6 ms continuations under a 10 ms budget: at most two per pump, at least one.
  assert.ok(perPump.every(count => count >= 0 && count <= 2), JSON.stringify(perPump));
  assert.ok(perPump.filter(count => count > 0).length >= 10, JSON.stringify(perPump));
});

test("an idle sweep drops a builder the cache cannot keep, and the next load reads and parses again", async () =>
{
  let time = 0;
  const counter = { reads: 0, builders: 0 };
  const resMan = new BlueResMan({
    motherLode: new MotherLode({ now: () => time }),
    source: { Read() { counter.reads += 1; return new Uint8Array([ counter.reads ]); } }
  });
  blue.resMan = resMan;
  CjsLoadingObject.registerObjectBuilder("obj", bytes =>
  {
    counter.builders += 1;
    return { *CreateObjectWithYield() { return { read: bytes[0] }; } };
  });
  const path = "res:/data/idle.obj";
  assert.equal((await resMan.LoadObject(path)).read, 1);
  assert.equal((await resMan.LoadObject(path)).read, 1);
  assert.equal(counter.reads, 1);

  // Negative control: a sweep before the builder is idle long enough keeps it.
  time = 1;
  assert.equal(resMan.PurgeInactive({ time, maxIdleMilliseconds: 1000 }).purged, 0);
  assert.equal((await resMan.LoadObject(path)).read, 1);

  // This builder maps no ICacheable, so idle it is dropped rather than cached (MotherLode.cpp:329-401).
  time = 2000;
  const swept = resMan.PurgeInactive({ time, maxIdleMilliseconds: 1000 });
  assert.deepEqual([ swept.purged, swept.cached ], [ 1, 0 ]);
  const reloaded = await resMan.LoadObject(path);
  assert.equal(reloaded.read, 2);
  assert.equal(counter.reads, 2);
  assert.equal(counter.builders, 2);
});

// A class a Black file can hold, for the reader-cache test.
class LoadObjectCacheRecord { text = ""; }
meta.decorateField(LoadObjectCacheRecord, "text", type.string);
meta.define(LoadObjectCacheRecord, { name: "LoadObjectCacheRecord", members: [ [ be.ATTR, "text", be.PERSIST ] ] });

/** A Black file holding one LoadObjectCacheRecord. */
function recordFile(text)
{
  const f = new Fixture();
  return f.Finish(f.Object(1, "LoadObjectCacheRecord", [ [ "text", f.S(text) ] ]));
}

test("LoadObject caches the reader itself: idle it stays at its size, a later call builds without reading, and the budget evicts by size", async () =>
{
  let time = 0;
  const small = "res:/data/small.black", large = "res:/data/large.black";
  const files = { [small]: recordFile("s".repeat(100)), [large]: recordFile("l".repeat(400)) };
  const reads = [];
  const resMan = new BlueResMan({
    motherLode: new MotherLode({ now: () => time }),
    source: { Read(path) { reads.push(path); return files[path]; } }
  });
  blue.resMan = resMan;
  const key = path => getMotherLodeKey(path, "");

  // Carbon's LoadObject reads the file, takes the reader as the builder and inserts it (BlueResMan.cpp:749-773).
  assert.equal((await resMan.LoadObject(small)).text, "s".repeat(100));
  const reader = objectLoad(resMan, small);
  assert.equal(reader.constructor, BlackReader);

  // Negative control: in use, it is not cached.
  time = 500;
  assert.deepEqual(resMan.PurgeInactive({ time, maxIdleMilliseconds: 1000 }).cachedKeys, []);

  // Its last user gone, the cache keeps it at its size (MotherLode::WeakRefNotify, MotherLode.cpp:329-401;
  // BlackReader::GetMemoryUsage, BlackReader.cpp:661-664).
  time = 2000;
  assert.deepEqual(resMan.PurgeInactive({ time, maxIdleMilliseconds: 1000 }).cachedKeys, [ key(small) ]);
  assert.equal(resMan.loadObjectCache.GetStats().cacheBytes, reader.GetMemoryUsage());

  // A second LoadObject finds it (LOOKUP_CACHED, BlueResMan.cpp:739-744) and builds without reading the file.
  assert.equal((await resMan.LoadObject(small)).text, "s".repeat(100));
  assert.deepEqual(reads, [ small ]);
  assert.equal(objectLoad(resMan, small), reader);
  assert.equal(resMan.loadObjectCache.GetStats().live, 0, "found, it is in use again");

  // The budget counts the readers' own sizes: one that holds both evicts neither, one byte less evicts the older.
  await resMan.LoadObject(large);
  time = 4000;
  assert.deepEqual(resMan.PurgeInactive({ time, maxIdleMilliseconds: 1000 }).cachedKeys, [ key(small), key(large) ]);
  const both = reader.GetMemoryUsage() + objectLoad(resMan, large).GetMemoryUsage();
  // The setter applies the budget at once.
  resMan.loadObjectCacheSize = both;
  assert.equal(resMan.loadObjectCache.GetStats().cacheBytes, both);
  resMan.loadObjectCacheSize = both - 1;
  assert.equal(objectLoad(resMan, small), null);
  assert.equal(resMan.loadObjectCache.GetStats().cacheBytes, objectLoad(resMan, large).GetMemoryUsage());

  // The evicted file is read again; the kept one is not.
  assert.equal((await resMan.LoadObject(large)).text, "l".repeat(400));
  assert.equal((await resMan.LoadObject(small)).text, "s".repeat(100));
  assert.deepEqual(reads, [ small, large, small ]);
});

test("LoadObject counts a builder found in the cache and one found in use, as Carbon's (BlueResMan.cpp:732-744)", async () =>
{
  let time = 0;
  const path = "res:/data/counted.black";
  const resMan = new BlueResMan({
    motherLode: new MotherLode({ now: () => time }),
    source: { Read() { return recordFile("counted"); } }
  });
  blue.resMan = resMan;
  const cacheHit = g_statistics.Find("Blue/resMan/LoadObjectCacheHit");
  const shared = g_statistics.Find("Blue/resMan/LoadObjectShared");
  g_statistics.Update();
  const start = [ cacheHit.value, shared.value ];
  const counted = () =>
  {
    g_statistics.Update();
    return [ cacheHit.value - start[0], shared.value - start[1] ];
  };

  // The first call finds nothing, and the one asking while the file is read finds the loading object, which Carbon's
  // cache never holds: neither counts.
  await Promise.all([ resMan.LoadObject(path), resMan.LoadObject(path) ]);
  assert.deepEqual(counted(), [ 0, 0 ]);

  // In use, the builder is shared (LOOKUP_SUCCESS).
  await resMan.LoadObject(path);
  assert.deepEqual(counted(), [ 0, 1 ]);

  // Idle, the cache holds it; the next call finds it there (LOOKUP_CACHED) and it is in use again.
  time = 2000;
  resMan.PurgeInactive({ time, maxIdleMilliseconds: 1000 });
  await resMan.LoadObject(path);
  assert.deepEqual(counted(), [ 1, 1 ]);
  await resMan.LoadObject(path);
  assert.deepEqual(counted(), [ 1, 2 ]);

  // ReloadObject is ours, and reads the file again: no hit.
  await resMan.ReloadObject(path);
  assert.deepEqual(counted(), [ 1, 2 ]);
});

test("explicit extension selects a cached builder for extensionless object names", async () =>
{
  let reads = 0, parses = 0;
  const resMan = new BlueResMan({ source: { Read(path) { if (path === "res:/extensionless") reads++; return new Uint8Array([7]); } } });
  blue.resMan = resMan;
  CjsLoadingObject.registerObjectBuilder("example", bytes =>
  {
    parses++;
    return { *CreateObjectWithYield() { return { values: [bytes[0]] }; } };
  });
  try
  {
    await assert.rejects(resMan.LoadObject("res:/plain-without-override"), /No resource factory/);
    const first = await resMan.LoadObject("res:/extensionless", LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE, { ext: ".example" });
    const second = await resMan.LoadObject("res:/extensionless", LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE, { ext: ".example" });
    assert.notEqual(first, second);
    assert.notEqual(first.values, second.values);
    first.values[0] = 99;
    assert.deepEqual(second.values, [7]);
    assert.equal(reads, 1);
    assert.equal(parses, 1);
  }
  finally { resMan.Clear(); }
});

let previousManager;
beforeEach(() => { previousManager = blue.resMan; });
afterEach(() => { try { blue.resMan.Clear(); } finally { blue.resMan = previousManager; } });

test("LoadObject logs a file no file system has and answers null, as Carbon's does", async () =>
{
  // No source: the file is read through blue.paths, which has no file system for it.
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  CjsLoadingObject.registerObjectBuilder("missing", () => ({ *CreateObjectWithYield() { return {}; } }));
  // BlueResMan.cpp:754-759: GetFileContentsWithYield fails, the error is logged, and LoadObject returns nullptr.
  assert.equal(await resMan.LoadObject("res:/no/such/file.missing", LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE), null);
  // BlueResMan.cpp:662-666: an empty path is logged and answers null too.
  assert.equal(await resMan.LoadObject(""), null);
  assert.equal(await resMan.LoadObject(null), null);
});

test("LoadObject does not keep a file it could not read, so a later call reads it once it exists", async () =>
{
  let exists = false;
  const resMan = new BlueResMan({ source: { Read(path)
  {
    if (exists) return new Uint8Array([ 7 ]);
    const error = new Error(`BlueResMan: no file system has ${path}.`);
    error.code = "CJS_RESMAN_FILE_NOT_FOUND";
    throw error;
  } } });
  blue.resMan = resMan;
  CjsLoadingObject.registerObjectBuilder("late", bytes => ({ *CreateObjectWithYield() { return { read: bytes[0] }; } }));
  assert.equal(await resMan.LoadObject("res:/data/later.late"), null);
  exists = true;
  // BlueResMan.cpp:748-775: the builder enters the cache only after a successful read.
  assert.deepEqual(await resMan.LoadObject("res:/data/later.late"), { read: 7 });
});

test("LoadObject logs any failed read and answers null, and answers null for a stream that gives no builder, as Carbon's does", async () =>
{
  const messages = [];
  const echo = (channel, type, userData, message) => messages.push(message);
  CcpLog.RegisterLogEcho(echo);
  try
  {
    const reads = {
      "res:/data/download.fails": () => { throw new Error("Couldn't download file"); },
      "res:/data/nothing.fails": () => null,
      "res:/data/bytes.nobuilder": () => new Uint8Array([ 1 ]),
      "res:/data/bytes.badbytes": () => new Uint8Array([ 1 ])
    };
    const resMan = new BlueResMan({ source: { Read(path) { return reads[path](); } } });
    blue.resMan = resMan;
    CjsLoadingObject.registerObjectBuilder("fails", () => ({ *CreateObjectWithYield() { return {}; } }));
    CjsLoadingObject.registerObjectBuilder("nobuilder", () => null);
    CjsLoadingObject.registerObjectBuilder("badbytes", () => { throw new Error("the reader's reason"); });

    // BlueResMan.cpp:754-759: whatever the read's failure, it is logged and LoadObject returns nullptr.
    assert.equal(await resMan.LoadObject("res:/data/download.fails"), null);
    assert.ok(messages.some(message => message.includes("Couldn't download file")));
    assert.equal(await resMan.LoadObject("res:/data/nothing.fails"), null);
    // BlueResMan.cpp:762-768: a reader that cannot read the stream leaves no builder; GetReaderForStream logs it.
    assert.equal(await resMan.LoadObject("res:/data/bytes.badbytes"), null);
    assert.ok(messages.some(message => message.includes("the reader's reason")));
    // BlueResMan.cpp:766-769: no builder, nullptr.
    assert.equal(await resMan.LoadObject("res:/data/bytes.nobuilder"), null);
  }
  finally { CcpLog.UnregisterLogEcho(echo); }
});

test("LoadObject logs a builder's error message and answers null when it creates no object, as Carbon's does", async () =>
{
  const messages = [];
  const echo = (channel, type, userData, message) => messages.push(message);
  CcpLog.RegisterLogEcho(echo);
  try
  {
    const resMan = new BlueResMan({ source: { Read() { return new Uint8Array([ 1 ]); } } });
    blue.resMan = resMan;
    CjsLoadingObject.registerObjectBuilder("fails", () => ({ *CreateObjectWithYield() { return null; }, GetErrorMessage() { return "the builder's reason"; } }));
    // BlueResMan.cpp:786-793: CreateObjectWithYield returns null, GetErrorMessage is logged, LoadObject returns it.
    assert.equal(await resMan.LoadObject("res:/data/one.fails"), null);
    assert.deepEqual(messages.filter(message => message === "the builder's reason"), [ "the builder's reason" ]);
  }
  finally { CcpLog.UnregisterLogEcho(echo); }
});

test("LoadObject logs a Black file its reader cannot build and answers null", async () =>
{
  const messages = [];
  const echo = (channel, type, userData, message) => messages.push(message);
  CcpLog.RegisterLogEcho(echo);
  try
  {
    const f = new Fixture();
    const unbuildable = f.Finish(f.Object(1, "NoSuchCarbonClass", []));
    const resMan = new BlueResMan({ source: { Read() { return unbuildable; } } });
    blue.resMan = resMan;
    // BlackReader.cpp:288-292 catches the reader's exception and returns null; LoadObject logs it (BlueResMan.cpp:788-793).
    assert.equal(await resMan.LoadObject("res:/data/unbuildable.black"), null);
    assert.equal(messages.filter(message => message.includes("NoSuchCarbonClass")).length, 1);
  }
  finally { CcpLog.UnregisterLogEcho(echo); }
});

test("LoadObject logs a file no reader can read and answers null, and does not keep it", async () =>
{
  const messages = [];
  const echo = (channel, type, userData, message) => messages.push(message);
  CcpLog.RegisterLogEcho(echo);
  try
  {
    let bytes = new Uint8Array([ 0xff, 0xfe, 0x00, 0x01, 0x02 ]);
    const resMan = new BlueResMan({ source: { Read() { return bytes; } } });
    blue.resMan = resMan;
    // BlueResMan.cpp:807-841: neither reader caches the file, "Error reading" is logged, and LoadObject returns null
    // (:765-768) without caching a builder (:770-773).
    assert.equal(await resMan.LoadObject("res:/data/unreadable.black"), null);
    assert.equal(messages.filter(message => message.startsWith("Error reading res:/data/unreadable.black: ")).length, 1);
    const f = new Fixture();
    bytes = f.Finish(f.Object(1, "NoSuchCarbonClass", []));
    assert.equal(await resMan.LoadObject("res:/data/unreadable.black"), null);
    assert.equal(messages.filter(message => message.includes("NoSuchCarbonClass")).length, 1, "the next call reads the file again");
  }
  finally { CcpLog.UnregisterLogEcho(echo); }
});
