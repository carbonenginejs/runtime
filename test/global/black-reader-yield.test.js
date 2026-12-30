// CreateObjectWithYield builds as Carbon's does: the build yields before an attribute once its time slice is spent
// (BlackReader.cpp:424-433), a second build of the same reader waits for the first, and a build that may not yield is
// refused meanwhile (:236-275). LoadObject sets the slice from loadObjectTimeSlice and resumes the build on the main
// queue, a step at a time (BlueResMan.cpp:777-786).
import test from "node:test";
import assert from "node:assert/strict";
import { meta, type, be } from "../../npm/dist/blue/exposure/index.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { BlueList } from "../../npm/dist/blue/exposure/BlueList.js";
import { IInitialize } from "../../npm/dist/blue/exposure/interfaces/IInitialize.js";
import { LOADOBJECT_INIT_FLAG } from "../../npm/dist/blue/exposure/consts/index.js";
import { BlackReader } from "../../npm/dist/blue/formats/black/BlackReader.js";
import { blue, BlueResMan } from "../../npm/dist/blue/index.js";
import * as CcpLog from "../../npm/dist/global/logging/ccpLog.js";
import { bindListMember } from "../support/listMembers.js";
import { Fixture, i32 } from "../support/blackFixture.js";
import { HoldFrameLoop } from "../support/frameLoop.js";

// Items record whether they were initialized; one can be told to throw from Initialize.
let failInitialize = false;
const itemName = "BlackYieldItem", ownerName = "BlackYieldOwner";
class YieldItem extends IRoot
{
  value = 0;
  initialized = false;
  Initialize() { if (failInitialize) throw new TypeError("Initialize failed"); this.initialized = true; }
}
meta.decorateField(YieldItem, "value", type.int32);
meta.define(YieldItem, { name: itemName, interfaces: [ IInitialize ], members: [ [ be.ATTR, "value", be.PERSIST ] ] });
class YieldOwner extends IRoot
{
  items = new BlueList();
  constructor() { super(); bindListMember(this.items, YieldOwner, "items"); }
}
meta.decorateField(YieldOwner, "items", type.list(itemName));
meta.define(YieldOwner, { name: ownerName, members: [ [ be.ATTR, "items", be.READ | be.PERSIST ] ] });

// An object whose Initialize loads its own file, as Carbon's reader refuses (BlackReader.cpp:258-262).
const selfName = "BlackYieldSelfLoader", selfPath = "res:/data/self.black";
class SelfLoader extends IRoot
{
  value = 0;
  nested = null;
  Initialize() { this.nested = blue.resMan.LoadObject(selfPath); }
}
meta.decorateField(SelfLoader, "value", type.int32);
meta.define(SelfLoader, { name: selfName, interfaces: [ IInitialize ], members: [ [ be.ATTR, "value", be.PERSIST ] ] });

/** A Black file: one SelfLoader. */
function selfFile()
{
  const f = new Fixture();
  return f.Finish(f.Object(1, selfName, [ [ "value", i32(5) ] ]));
}

/** A Black file: an owner whose list holds items 1 to 4. */
function ownerFile()
{
  const f = new Fixture();
  const items = [ 1, 2, 3, 4 ].map((value, i) => f.Object(i + 2, itemName, [ [ "value", i32(value) ] ]));
  return f.Finish(f.Object(1, ownerName, [ [ "items", f.List(items) ] ]));
}

/** Each read of performance.now, which a build's timer reads, is a millisecond later, so any slice under one is spent. */
function advancingClock(t)
{
  const clock = { now: 0 };
  t.mock.method(performance, "now", () => ++clock.now);
  return clock;
}

/** A reader holding `ownerFile`, with no time slice, so a build that may yield does so before each attribute. */
function readerOf(t)
{
  advancingClock(t);
  const reader = new BlackReader();
  reader.SetFileName("res:/data/owner.black");
  assert.equal(reader.ReadForCachingFromStream(ownerFile()), true);
  reader.SetTimeSlice(0);
  return reader;
}

/** Counts the resumed steps of every LoadObject build a BlackReader hands out. */
function countSteps(t)
{
  const counter = { steps: 0 };
  const original = BlackReader.prototype.CreateObjectWithYield;
  t.mock.method(BlackReader.prototype, "CreateObjectWithYield", function (...args)
  {
    const build = original.apply(this, args);
    return { next: () => { counter.steps++; return build.next(); } };
  });
  return counter;
}

/** A manager reading `ownerFile`, or the file `read` gives for a path, pumped by the test, one main-queue entry a pass. */
function managerOf(t, read = () => ownerFile())
{
  const resMan = new BlueResMan({ source: { Read(path) { return read(path); } } });
  const previous = blue.resMan;
  blue.resMan = resMan;
  t.after(() => { blue.resMan = previous; });
  HoldFrameLoop(t);
  const clock = advancingClock(t);
  t.mock.method(BlueResMan, "_defaultQueueNow", () => clock.now * 100);
  return resMan;
}

/** Pumps the manager until `done` or the limit; each pass lets the promises the last one settled run. */
async function pump(resMan, done, limit = 400)
{
  for (let passes = 0; passes < limit && !done(); passes++)
  {
    resMan.Update();
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

const valuesOf = owner => Array.from(owner.items, item => item.value);
const initializedOf = owner => Array.from(owner.items, item => item.initialized);

test("a build that may yield gives CreateObject's object, in steps", t =>
{
  const reader = readerOf(t);
  const build = reader.CreateObjectWithYield(0, null);
  let steps = 1, step = build.next();
  while (!step.done) { steps++; step = build.next(); }
  assert.deepEqual(valuesOf(step.value), [ 1, 2, 3, 4 ]);
  assert.ok(steps > 4, `one step per item attribute at least, got ${steps}`);

  // Negative control: a build that may not yield finishes in its first step, the same object.
  assert.deepEqual(valuesOf(reader.CreateObject(0, null)), [ 1, 2, 3, 4 ]);
});

test("while a build is under way, another that may yield waits and one that may not gets null", t =>
{
  const reader = readerOf(t);
  const messages = [];
  const echo = (channel, logType, userData, message) => messages.push(message);
  CcpLog.RegisterLogEcho(echo);
  t.after(() => CcpLog.UnregisterLogEcho(echo));

  const first = reader.CreateObjectWithYield(0, null);
  assert.equal(first.next().done, false);

  // BlackReader.cpp:240-256: refused, logged unless a proxy asked.
  assert.equal(reader.CreateObject(0, null), null);
  assert.equal(messages.filter(message => message.includes("res:/data/owner.black")).length, 1);
  assert.equal(reader.CreateObject(0, {}), null);
  assert.equal(messages.filter(message => message.includes("res:/data/owner.black")).length, 1);

  // BlackReader.cpp:264-275: the second waits while the first is under way.
  const second = reader.CreateObjectWithYield(0, null);
  for (let i = 0; i < 3; i++) assert.equal(second.next().done, false);

  let step = first.next();
  while (!step.done) step = first.next();
  const firstObject = step.value;

  step = second.next();
  while (!step.done) step = second.next();
  assert.notEqual(step.value, firstObject);
  assert.deepEqual(valuesOf(step.value), [ 1, 2, 3, 4 ]);
  assert.deepEqual(valuesOf(firstObject), [ 1, 2, 3, 4 ]);
});

test("a build that throws after yielding leaves the reader ready for the next", t =>
{
  const reader = readerOf(t);
  t.after(() => { failInitialize = false; });
  failInitialize = true;
  const build = reader.CreateObjectWithYield(0, null);
  assert.equal(build.next().done, false);
  assert.throws(() => { let step = build.next(); while (!step.done) step = build.next(); }, TypeError);

  failInitialize = false;
  const object = reader.CreateObject(0, null);
  assert.notEqual(object, null, "a build that may not yield is not refused once the failed build has ended");
  assert.deepEqual(valuesOf(object), [ 1, 2, 3, 4 ]);
});

test("LoadObject sets the reader's slice from loadObjectTimeSlice and resumes the build over several passes", async t =>
{
  const resMan = managerOf(t);
  const counter = countSteps(t);

  resMan.loadObjectTimeSlice = 0;
  let settled = null;
  const loading = resMan.LoadObject("res:/data/owner.black").then(object => { settled = object; });
  await pump(resMan, () => settled !== null);
  await loading;
  assert.deepEqual(valuesOf(settled), [ 1, 2, 3, 4 ]);
  assert.ok(counter.steps > 4, `the build spread over steps, got ${counter.steps}`);

  // Negative control: a slice no build spends, set on the cached reader by the next LoadObject, gives a one-step build.
  resMan.loadObjectTimeSlice = 1000;
  counter.steps = 0;
  settled = null;
  const again = resMan.LoadObject("res:/data/owner.black").then(object => { settled = object; });
  assert.equal(counter.steps, 0, "the previous build spent the MAIN slice, so even a cached reader waits");
  await pump(resMan, () => settled !== null);
  await again;
  assert.deepEqual(valuesOf(settled), [ 1, 2, 3, 4 ]);
  assert.equal(counter.steps, 1);
});

test("an urgent build waiting behind a regular one on the same reader does not shut it out", async t =>
{
  const resMan = managerOf(t);
  const counter = countSteps(t);
  resMan.loadObjectTimeSlice = 0;

  let regular = null, urgent = null;
  const first = resMan.LoadObject("res:/data/owner.black").then(object => { regular = object; });
  await pump(resMan, () => counter.steps >= 2);
  assert.equal(regular, null, "the regular build is under way");

  resMan.SetUrgentResourceLoads(true);
  t.after(() => resMan.SetUrgentResourceLoads(false));
  const second = resMan.LoadObject("res:/data/owner.black").then(object => { urgent = object; });
  await pump(resMan, () => regular !== null && urgent !== null);
  assert.notEqual(regular, null, "the regular build finished");
  assert.notEqual(urgent, null, "the urgent build finished after it");
  await Promise.all([ first, second ]);
  assert.notEqual(regular, urgent);
  assert.deepEqual(valuesOf(urgent), [ 1, 2, 3, 4 ]);
});

test("an urgent build keeps its priority while it yields", async t =>
{
  const resMan = managerOf(t);
  const steps = new Map();
  const original = BlackReader.prototype.CreateObjectWithYield;
  t.mock.method(BlackReader.prototype, "CreateObjectWithYield", function (...args)
  {
    const build = original.apply(this, args);
    const path = this._filename;
    steps.set(path, 0);
    return { next: () => { steps.set(path, steps.get(path) + 1); return build.next(); } };
  });
  const stepsOf = word => { for (const [ path, count ] of steps) if (path.includes(word)) return count; return 0; };
  resMan.loadObjectTimeSlice = 0;

  resMan.SetUrgentResourceLoads(true);
  t.after(() => resMan.SetUrgentResourceLoads(false));
  let urgent = null, regular = null;
  const first = resMan.LoadObject("res:/data/urgent.black").then(object => { urgent = object; });
  await pump(resMan, () => stepsOf("urgent") >= 2);
  assert.equal(urgent, null, "the urgent build is under way");

  resMan.SetUrgentResourceLoads(false);
  const second = resMan.LoadObject("res:/data/regular.black").then(object => { regular = object; });
  await pump(resMan, () => urgent !== null);
  assert.equal(stepsOf("regular"), 0, "the regular build had not begun when the urgent one ended");
  await pump(resMan, () => regular !== null);
  await Promise.all([ first, second ]);
  assert.deepEqual(valuesOf(regular), [ 1, 2, 3, 4 ]);
});

test("a second caller's initialize flag does not reach a build under way (CE-486)", async t =>
{
  const resMan = managerOf(t);
  const counter = countSteps(t);
  resMan.loadObjectTimeSlice = 0;
  const { LDOBJ_INITIALIZE, LDOBJ_DONT_INITIALIZE } = LOADOBJECT_INIT_FLAG;

  let initialized = null, plain = null;
  const first = resMan.LoadObject("res:/data/owner.black", LDOBJ_INITIALIZE).then(object => { initialized = object; });
  await pump(resMan, () => counter.steps >= 2);
  const second = resMan.LoadObject("res:/data/owner.black", LDOBJ_DONT_INITIALIZE).then(object => { plain = object; });
  await pump(resMan, () => initialized !== null && plain !== null);
  await Promise.all([ first, second ]);

  // Carbon sets the flag once, before its build waits, so the second caller's reaches the first build's later items.
  assert.deepEqual(initializedOf(initialized), [ true, true, true, true ]);
  assert.deepEqual(initializedOf(plain), [ false, false, false, false ]);
});

test("an object whose Initialize loads its own file gets null for it and the reader logs it (BlackReader.cpp:258-262)", async t =>
{
  const resMan = managerOf(t, path => path === selfPath ? selfFile() : ownerFile());
  const messages = [];
  const echo = (channel, logType, userData, message) => messages.push(message);
  CcpLog.RegisterLogEcho(echo);
  t.after(() => CcpLog.UnregisterLogEcho(echo));

  let outer = null;
  const loading = resMan.LoadObject(selfPath).then(object => { outer = object; });
  await pump(resMan, () => outer !== null);
  await loading;
  assert.equal(outer.value, 5);

  let nested;
  outer.nested.then(object => { nested = object; });
  await pump(resMan, () => nested !== undefined, 50);
  assert.equal(nested, null, "Carbon returns null where the build would begin again");
  assert.ok(messages.some(message => /references itself/u.test(message)), messages.join("; "));
});
