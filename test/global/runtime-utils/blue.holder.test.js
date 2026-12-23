import { BeClasses } from "../../../npm/dist/blue/exposure/registry.js";
import assert from "node:assert/strict";
import { test } from "node:test";

import { blue, BlueResManQueue, BluePaths, BlueResMan, g_statistics, IBlueEvents, IBluePaths, IBlueResMan } from "../../../npm/dist/blue/index.js";
import { meta } from "../../../npm/dist/blue/exposure/index.js";

test("the slots are filled before anything can read them", () =>
{
  // The holder's body runs before any importer's, so there is never a null to
  // capture, which is what lets a consumer write blue.resMan.GetResource(...)
  // without a guard. The manager is real by default, as Carbon's is.
  assert.equal(blue.resMan instanceof BlueResMan, true);
  assert.ok(BeClasses.DynamicCast(blue.resMan, IBlueResMan), "it is Carbon's IBlueResMan");
  assert.equal(blue.paths instanceof BluePaths, true);
  assert.equal(blue.paths instanceof IBluePaths, true);
});

test("an unconfigured manager has no factory for an unknown extension", () =>
{
  assert.equal(blue.resMan.GetResource("res:/model/holder-unconfigured.gr2"), null);
});

test("GetResource and LoadObject count their calls in Carbon's resMan statistics", () =>
{
  // A value is what the last frame's capture took.
  const resourceCalls = g_statistics.Find("Blue/resMan/GetResourceCalls");
  const objectCalls = g_statistics.Find("Blue/resMan/LoadObjectCalls");
  g_statistics.Update();
  const resources = resourceCalls.value, objects = objectCalls.value;

  blue.resMan.GetResource("res:/model/holder-counted.gr2");
  blue.resMan.GetResource("res:/model/holder-counted.gr2");
  g_statistics.Update();
  assert.equal(resourceCalls.value, resources + 2);

  // The call is counted as it starts; the load itself settles only on resMan's ticks, which this file never runs.
  blue.resMan.LoadObject("res:/model/holder-counted.red").catch(() => null);
  g_statistics.Update();
  assert.equal(objectCalls.value, objects + 1);
});

test("the manager waits for explicit initialization before registering for ticks", () =>
{
  assert.ok(BeClasses.DynamicCast(blue.resMan, IBlueEvents), "it is an IBlueEvents");
  assert.equal(blue.os.IsRegisteredForTicks(blue.resMan), false);
});

test("an uncomposed paths service answers rather than refusing", () =>
{
  // The two differ on purpose. An uncomposed manager cannot answer "fetch me
  // this" at all. An uncomposed paths service CAN answer "is it here": no -
  // which is what Carbon returns for a file absent from the local machine, and
  // what Tr2Mesh's low-detail probe is already written for.
  assert.equal(blue.paths.FileExistsLocally("res:/model/ship.gr2"), false);

  // What it genuinely cannot do without a file system is still refused: ResolvePathW ends at the local file system
  // (BluePaths.cpp:81-99), and there is none.
  assert.throws(() => blue.paths.ResolvePathW("res:/model/ship.gr2"), TypeError);
});

test("an isolated resource implementation retains concrete operations and abstract refusals", () =>
{
  class RecordingResMan extends IBlueResMan
  {
    constructor()
    {
      super();
      this.asked = [];
    }

    GetResource(path)
    {
      this.asked.push(path);
      return { path };
    }
  }
  meta.define(RecordingResMan, { name: "RecordingResMan" });
  const manager = new RecordingResMan();
  assert.deepEqual(manager.GetResource("res:/texture/a.dds"), { path: "res:/texture/a.dds" });
  assert.deepEqual(manager.asked, [ "res:/texture/a.dds" ]);
  assert.throws(() => manager.LoadObject("res:/x.red"),
    /^Error: RecordingResMan does not implement IBlueResMan\.LoadObject\(path, init, options\)\.$/u);
});

test("the queue enum keeps Carbon's members and values", () =>
{
  // IBlueResMan.h:12-18. Implicit C++ enumerators, so 0-based in declaration order.
  assert.deepEqual({ ...BlueResManQueue }, { BRMQ_MAIN: 0, BRMQ_BACKGROUND: 1, BRMQ_COUNT: 2 });
  assert.equal(IBlueResMan.Queue, BlueResManQueue);
});

test("both interfaces publish the verb list Carbon publishes", () =>
{
  // The point of the split: BlueResMan has 68 public methods, and these are the
  // ones a consumer is entitled to. Adding to this list means Carbon added to
  // IBlueResMan.
  const names = Interface => Object.getOwnPropertyNames(Interface.prototype)
    .filter(name => name !== "constructor").sort();

  assert.deepEqual(names(IBlueResMan), [
    "AddToQueue", "CancelFromQueue", "GetNextIdForQueue", "GetPendingLoads", "GetPendingPrepares",
    "GetResource", "GetResourceW", "IsOnMainThread", "IsUrgentResourceLoads", "LoadObject",
    "LoadObject__WChars", "PauseQueue", "PumpMainThreadQueue", "RegisterResourceConstructor",
    "ReleaseBackgroundLoadMemory", "ReserveBackgroundLoadMemory", "ResumeQueue", "SaveObject",
    "SaveObjectW", "SetUrgentResourceLoads", "UnregisterResourceConstructor"
  ]);

  assert.deepEqual(names(IBluePaths), [
    "FileExists", "FileExistsLocally", "FileNeedsDownload", "GetDirectoryContents",
    "GetExpandedSearchPaths", "GetFileContentsWithYield", "GetSearchPath", "GetStreamFromPath",
    "InitializeStdAppPaths", "IsDirectory", "LogPaths", "ResolvePathForWritingW", "ResolvePathToRootW",
    "ResolvePathW", "SetSearchPath"
  ]);
});
