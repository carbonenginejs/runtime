// BlueClasses' pending-delete rows (BlueClasses_Blue.cpp:372-398): the budget is the desMan's, and deletion always
// waits for the claims walk.
import assert from "node:assert/strict";
import test from "node:test";
import { blue, BlueClasses } from "../../npm/dist/blue/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";

test("maxTimeForPendingDeletes and maxPendingDeletes read and write the desMan's budget", () =>
{
  const info = ClassInfo.exposeToBlue(BlueClasses);
  assert.equal(info.GetEntry("maxTimeForPendingDeletes").key, "maxTimeForPendingDeletes");
  assert.equal(info.GetEntry("maxPendingDeletes").key, "maxPendingDeletes");
  assert.equal(info.GetEntry("pendingDeletesEnabled").key, "pendingDeletesEnabled");

  const desMan = blue.desMan;
  const slice = blue.settings.GetValues().resources.desManMaxTimeForPendingDeletes, { maxPendingDeletes } = desMan;
  try
  {
    assert.equal(blue.classes.maxTimeForPendingDeletes, desMan.maxTimeForPendingDeletes);
    blue.classes.maxPendingDeletes = 20;
    assert.equal(desMan.maxPendingDeletes, 20);

    // The write takes effect at once, as Carbon's row does, and goes into the setting the scheduler gives the desMan
    // each Tick, so the next Tick keeps it.
    blue.classes.maxTimeForPendingDeletes = 3;
    assert.equal(blue.classes.maxTimeForPendingDeletes, 3, "a read straight after the write returns it");
    assert.equal(desMan.maxTimeForPendingDeletes, 3);
    assert.equal(blue.settings.GetValues().resources.desManMaxTimeForPendingDeletes, 3);
    blue.os.scheduler.Tick();
    assert.equal(desMan.maxTimeForPendingDeletes, 3);
    blue.os.scheduler.Tick();
    assert.equal(blue.classes.maxTimeForPendingDeletes, 3, "the row write survives the next Tick");
  }
  finally
  {
    blue.settings.SetValue("desManMaxTimeForPendingDeletes", slice);
    blue.os.scheduler.Tick();
    desMan.maxPendingDeletes = maxPendingDeletes;
  }
});

test("pendingDeletesEnabled stays true: deletion always waits for the claims walk", () =>
{
  assert.equal(blue.classes.pendingDeletesEnabled, true);
  blue.classes.pendingDeletesEnabled = false;
  assert.equal(blue.classes.IsPendingDeletesEnabled(), true);
});
