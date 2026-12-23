// BlueResMan's members Carbon exposes (BlueResMan_Blue.cpp:88-345): the statistics attributes, the YAML string
// methods, LoadObjectWithoutInitialize, ResetQueueStats and SetLoadingThreadPriority.
import assert from "node:assert/strict";
import test from "node:test";
import { be, meta, type } from "../../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../../npm/dist/blue/exposure/ClassInfo.js";
import { IRoot } from "../../../npm/dist/blue/exposure/IRoot.js";
import { getRegisteredClassName } from "../../../npm/dist/blue/exposure/className.js";
import { blue, BlueResMan, BlueResManQueue } from "../../../npm/dist/blue/index.js";
import { LOADOBJECT_INIT_FLAG } from "../../../npm/dist/blue/exposure/consts/index.js";

const { BRMQ_MAIN, BRMQ_BACKGROUND } = BlueResManQueue;

/** A class with one persisted number, to write and read. */
class YamlStringRoot extends IRoot
{
  value = 0;
}
meta.decorateField(YamlStringRoot, "value", type.int32);
meta.define(YamlStringRoot, { name: "ResManYamlStringRoot", members: [ [ be.ATTR, "value", be.READWRITE | be.PERSIST ] ] });

test("the exposed attributes and methods have rows, mainThreadTimeSlice among them (BlueResMan_Blue.cpp:88-345)", () =>
{
  const info = ClassInfo.exposeToBlue(BlueResMan);
  for (const name of [ "loadObjectCache", "mainThreadTimeSlice", "mainThreadMaxTime", "pendingLoads", "pendingPrepares",
    "preparesHandledLastTick", "preparesHandledPerTickMax", "preparesHandledTotal", "maxAllowedInPrepareQueue",
    "loadQueueTimeAverage", "loadQueueTimeMax", "prepareQueueTimeAverage", "prepareQueueTimeMax" ])
    assert.equal(info.GetEntry(name).key, name, name);

  const resMan = new BlueResMan();
  assert.equal(resMan.mainThreadTimeSlice, 0.005, "Carbon's default (BlueResMan.cpp:78)");
  resMan.Register({ maxPrepareTime: 0.01 });
  assert.equal(resMan.mainThreadTimeSlice, 0.01, "the configuration's maxPrepareTime sets it");
});

test("SaveObjectToYamlString writes the .red text and LoadObjectFromYamlString reads it back (BlueResMan.cpp:845-883)", () =>
{
  const resMan = new BlueResMan();
  const root = new YamlStringRoot();
  root.value = 7;

  const text = resMan.SaveObjectToYamlString(root);
  assert.equal(text, `type: ${getRegisteredClassName(YamlStringRoot)}\nvalue: 7\n`);

  const read = resMan.LoadObjectFromYamlString(text);
  assert.equal(read.constructor, YamlStringRoot);
  assert.equal(read.value, 7);
});

test("LoadObjectWithoutInitialize is LoadObject with LDOBJ_DONT_INITIALIZE (BlueResMan.cpp:1010-1014)", async () =>
{
  const resMan = new BlueResMan();
  const calls = [];
  resMan.LoadObject = async (path, flags) => { calls.push([ path, flags ]); return null; };

  assert.equal(await resMan.LoadObjectWithoutInitialize("res:/a.red"), null);
  assert.deepEqual(calls, [ [ "res:/a.red", LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE ] ]);
});

test("ResetQueueStats resets both queues and SetLoadingThreadPriority sets the background queue's (BlueResMan.cpp:500-519)", () =>
{
  const resMan = new BlueResMan();
  blue.resMan = resMan;
  const main = resMan._threadQueues[BRMQ_MAIN];
  const background = resMan._threadQueues[BRMQ_BACKGROUND];
  main._entriesProcessed = 3;
  main._timeInQueueMax = 5n;
  background._entriesProcessed = 2;
  background._timeInQueueAverage = 4;

  resMan.ResetQueueStats();
  assert.equal(main._entriesProcessed, 0);
  assert.equal(main._timeInQueueMax, 0n);
  assert.equal(background._entriesProcessed, 0);
  assert.equal(background._timeInQueueAverage, 0);

  resMan.SetLoadingThreadPriority(1);
  assert.equal(background._threadPriority, 1);
  assert.notEqual(main._threadPriority, 1);
});

test("the background load memory budget counts reservations and limits nothing (BlueResMan.cpp:76-77, 402-433)", () =>
{
  const resMan = new BlueResMan();
  const info = ClassInfo.exposeToBlue(BlueResMan);
  assert.equal(info.GetEntry("backgroundLoadMemoryBudget").key, "backgroundLoadMemoryBudget");
  assert.equal(info.GetEntry("backgroundLoadMemoryInUse").key, "backgroundLoadMemoryInUse");
  assert.equal(resMan.backgroundLoadMemoryBudget, 256 * 1024 * 1024);

  resMan.ReserveBackgroundLoadMemory(100);
  resMan.ReserveBackgroundLoadMemory(resMan.backgroundLoadMemoryBudget);
  assert.equal(resMan.backgroundLoadMemoryInUse, 100 + 256 * 1024 * 1024, "over budget, without a wait");

  resMan.ReleaseBackgroundLoadMemory(resMan.backgroundLoadMemoryBudget);
  assert.equal(resMan.backgroundLoadMemoryInUse, 100);
  resMan.ReleaseBackgroundLoadMemory(500);
  assert.equal(resMan.backgroundLoadMemoryInUse, 0, "a release past the reservations sets it to 0");
});
