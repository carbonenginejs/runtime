import assert from "node:assert/strict";
import test from "node:test";
import { blue, g_statistics, IRoot } from "../../npm/dist/blue/index.js";
import { be } from "../../npm/dist/blue/exposure/index.js";

await blue.desMan.Initialize(blue);

// The pending-delete pass's statistics: Carbon's commented-out PendingDeletes and PerformedDeletes
// (BlueClasses.cpp:19, :21, :546, :710), and ours, the pass's time.

// Its _Destructor makes its ending not empty, so a release waits for claims.
class StatisticsLeaf extends IRoot { _Destructor() {} }
be.define({ name: "DesManStatisticsLeaf", inherit: [IRoot] })(StatisticsLeaf);

test("the pending-delete pass counts what it ends, leaves the backlog and adds its time", t =>
{
  const manager = blue.desMan, maxTime = manager.maxTimeForPendingDeletes;
  t.after(() =>
  {
    manager.maxTimeForPendingDeletes = maxTime;
    manager.ProcessAllPendingDeletes();
  });
  const performed = g_statistics.Find("Blue/Classes/PerformedDeletes");
  const pending = g_statistics.Find("Blue/Classes/PendingDeletes");
  const time = g_statistics.Find("Blue/Classes/PendingDeletesTime");

  for (let i = 0; i < 3; i++) manager.ReleaseListItem(new StatisticsLeaf());
  manager.BeginClaimsWalk();
  manager.EndClaimsWalk();
  // Out of time after the first: a pass ends at least one, and stops under the backlog limit (BlueClasses.cpp:540-544).
  manager.maxTimeForPendingDeletes = 1e-9;
  manager.ProcessPendingDeletes();
  g_statistics.Update();
  assert.equal(performed.value, 1);
  assert.equal(pending.value, 2);
  assert.ok(time.value > 0);

  manager.ProcessAllPendingDeletes();
  g_statistics.Update();
  assert.equal(performed.value, 2, "ProcessAllPendingDeletes counts what it ends too");
  assert.equal(pending.value, 0, "reset per frame");
});
