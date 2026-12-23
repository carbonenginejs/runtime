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
  const { maxTimeForPendingDeletes, maxPendingDeletes } = desMan;
  try
  {
    assert.equal(blue.classes.maxTimeForPendingDeletes, desMan.maxTimeForPendingDeletes);
    blue.classes.maxTimeForPendingDeletes = 3;
    blue.classes.maxPendingDeletes = 20;
    assert.equal(desMan.maxTimeForPendingDeletes, 3);
    assert.equal(desMan.maxPendingDeletes, 20);
  }
  finally
  {
    desMan.maxTimeForPendingDeletes = maxTimeForPendingDeletes;
    desMan.maxPendingDeletes = maxPendingDeletes;
  }
});

test("pendingDeletesEnabled stays true: deletion always waits for the claims walk", () =>
{
  assert.equal(blue.classes.pendingDeletesEnabled, true);
  blue.classes.pendingDeletesEnabled = false;
  assert.equal(blue.classes.IsPendingDeletesEnabled(), true);
});
