// The budgeted walk: renews what leased roots reach, inside the share of Update's time slice that the prepare loop
// leaves (CjsResManBudgetedWalk). Run against src: two hand-driven clocks, the activity clock the expiry reads and
// the budget clock the slice reads.
import assert from "node:assert/strict";
import { test, beforeEach, afterEach } from "node:test";

import { BlueAsyncRes, BlueResMan, blue } from "../../../src/blue/index.js";
import { CjsSchema, type } from "../../../src/blue/schema/index.js";

/** A resource with nothing to read or prepare. */
class WalkTestRes extends BlueAsyncRes
{
  /** Loads nothing. */
  async _DoLoad()
  {
    return BlueAsyncRes.LoadingResult.LR_SUCCESS;
  }

  /** Prepares nothing. */
  _DoPrepare()
  {
    return true;
  }
}

/** A part of a ship, holding one resource. */
class WalkPart
{
  res = null;
}

CjsSchema.decorateField(WalkPart, "res", type.resource("BlueAsyncRes"));
CjsSchema.define(WalkPart, { name: "WalkPart" });

/** A ship: one resource of its own and one in an embedded part. */
class WalkShip
{
  res = null;
  part = null;
}

CjsSchema.decorateField(WalkShip, "res", type.resource("BlueAsyncRes"));
CjsSchema.decorateField(WalkShip, "part", type.object.embed(WalkPart));
CjsSchema.define(WalkShip, { name: "WalkShip" });

/** A scene: a list of ships. */
class WalkScene
{
  objects = [];
}

CjsSchema.decorateField(WalkScene, "objects", type.list("WalkShip"));
CjsSchema.define(WalkScene, { name: "WalkScene" });

const EXPIRY = BlueResMan.defaultAutoPurgePolicy.maxIdleMilliseconds;
const FRAME = 16;

/**
 * A manager on two hand-driven clocks: `activity` is what the expiry reads, `budget` what the time slice reads.
 * The budget clock moves only when a test moves it.
 */
function managed()
{
  const clock = { activity: 1000, budget: 0 };
  const resMan = new BlueResMan({ source: { Read: () => "" } });
  resMan.RegisterObjectLoader("walk", () => ({}));
  resMan.RegisterExtension("walk", WalkTestRes);
  resMan.motherLode._now = () => clock.activity;
  blue.resMan = resMan;
  let count = 0;
  const load = () => resMan.GetResource(`res:/walk/${count++}.walk`);
  const update = (maxTime = 0) => resMan.Update({ maxTime, now: () => clock.budget });
  return { clock, resMan, load, update };
}

/** A scene of `ships` ships, two loaded resources each, and every resource it holds. */
async function scene(resMan, load, ships)
{
  const root = new WalkScene();
  const resources = [];
  for (let i = 0; i < ships; i++)
  {
    const ship = new WalkShip();
    ship.res = load();
    ship.part = new WalkPart();
    ship.part.res = load();
    root.objects.push(ship);
    resources.push(ship.res, ship.part.res);
  }
  await resMan.Wait();
  return { root, resources };
}

/** Counts the walk's steps, advancing the budget clock one millisecond for each. */
function countSteps(walk, clock)
{
  const counter = { steps: 0 };
  const step = walk._Step;
  walk._Step = function ()
  {
    counter.steps++;
    clock.budget++;
    return step.call(this);
  };
  return counter;
}


test("a walk obeys its share of what the prepare loop left, and steps once with a zero share", async () =>
{
  const { clock, resMan, load, update } = managed();
  const { root } = await scene(resMan, load, 10);
  const walk = resMan.CreateBudgetedWalk();
  const counter = countSteps(walk, clock);
  walk.AddLease(root);

  update(0.004);
  assert.equal(counter.steps, 4, "a 4 ms slice with nothing to prepare is a 4 ms share");

  counter.steps = 0;
  update(0);
  assert.equal(counter.steps, 1, "a zero share still runs one step");

  // Two walks split what is left.
  const other = resMan.CreateBudgetedWalk();
  const otherCounter = countSteps(other, clock);
  other.AddLease(root);
  counter.steps = 0;
  update(0.004);
  assert.equal(counter.steps, 2);
  assert.equal(otherCounter.steps, 2);

  // The share is what the prepare loop leaves: a loop that took 3 ms of 5 leaves 1 ms each.
  resMan._RunMainThreadQueue = () => ({ processed: 1, elapsed: 3 });
  counter.steps = otherCounter.steps = 0;
  update(0.005);
  assert.equal(counter.steps, 1);
  assert.equal(otherCounter.steps, 1);
});


test("a walk resumes across Update calls, one entry a step", async () =>
{
  const { clock, resMan, load, update } = managed();
  const { root } = await scene(resMan, load, 3);
  const walk = resMan.CreateBudgetedWalk();
  walk.AddLease(root);
  clock.activity = 2000;
  const renewed = ship => ship.res._lastUsedTime === 2000 && ship.part.res._lastUsedTime === 2000;

  update();
  assert.deepEqual(root.objects.map(renewed), [ false, false, false ], "the first step collects the root's children");
  update();
  assert.deepEqual(root.objects.map(renewed), [ true, false, false ]);
  update();
  assert.deepEqual(root.objects.map(renewed), [ true, true, false ]);
  update();
  assert.deepEqual(root.objects.map(renewed), [ true, true, true ]);
  assert.equal(walk.cycles, 0);
  update();
  assert.equal(walk.cycles, 1, "the step after the last entry ends the cycle");
});


test("every resource of a 30-object graph is renewed within half the expiry", async () =>
{
  const { clock, resMan, load, update } = managed();
  const { root, resources } = await scene(resMan, load, 30);
  const walk = resMan.CreateBudgetedWalk();
  const lastRenewal = resources.map(() => clock.activity);
  const largestGap = resources.map(() => 0);
  const seen = resources.map(res => res._lastUsedTime);

  for (let time = 0; time < 2 * EXPIRY; time += FRAME)
  {
    walk.AddLease(root);
    update();
    for (let i = 0; i < resources.length; i++)
    {
      if (resources[i]._lastUsedTime === seen[i]) continue;
      seen[i] = resources[i]._lastUsedTime;
      largestGap[i] = Math.max(largestGap[i], seen[i] - lastRenewal[i]);
      lastRenewal[i] = seen[i];
    }
    clock.activity += FRAME;
  }

  assert.ok(walk.cycles >= 3);
  assert.ok(walk.lastCycleMilliseconds <= 31 * FRAME, "32 steps, one per frame");
  for (let i = 0; i < resources.length; i++)
  {
    assert.ok(largestGap[i] <= EXPIRY / 2 + FRAME, `resource ${i}: ${largestGap[i]} ms between renewals`);
    assert.equal(resMan.GetResourceStatus(resources[i]).purged, false);
  }
});


test("a leased root lapses, and its resources are then purged", async () =>
{
  const { clock, resMan, load, update } = managed();
  const { root, resources } = await scene(resMan, load, 2);
  const walk = resMan.CreateBudgetedWalk();
  walk.AddLease(root);

  let lapsedAt = null;
  for (let time = 0; time < 4 * EXPIRY; time += FRAME)
  {
    update();
    if (lapsedAt === null && resMan._budgetedWalks.length === 0) lapsedAt = clock.activity;
    if (lapsedAt === null) assert.equal(resources.some(res => resMan.GetResourceStatus(res).purged), false);
    clock.activity += FRAME;
  }

  assert.ok(lapsedAt !== null && lapsedAt > 1000 + EXPIRY, "the lease outlives the expiry, then lapses");
  assert.equal(walk.RemoveRoot(root), false, "the lapsed root is gone");
  for (const res of resources) assert.equal(resMan.GetResourceStatus(res).purged, true);
});


test("a resource under a root is never purged while one outside it is", async () =>
{
  const { clock, resMan, load, update } = managed();
  const { root, resources } = await scene(resMan, load, 1);
  const outside = load();
  await resMan.Wait();
  const walk = resMan.CreateBudgetedWalk();

  let outsidePurged = false;
  for (let time = 0; time < 3 * EXPIRY; time += FRAME)
  {
    walk.AddLease(root);
    update();
    outsidePurged ||= resMan.GetResourceStatus(outside).purged;
    for (const res of resources) assert.equal(resMan.GetResourceStatus(res).purged, false);
    clock.activity += FRAME;
  }
  assert.equal(outsidePurged, true);
});


test("a walk with no roots leaves resMan", async () =>
{
  const { resMan, load, update } = managed();
  const { root } = await scene(resMan, load, 1);
  const walk = resMan.CreateBudgetedWalk();
  assert.equal(resMan._budgetedWalks.length, 0, "a walk joins on its first lease");

  walk.AddLease(root);
  walk.AddLease(root);
  assert.deepEqual(resMan._budgetedWalks, [ walk ]);

  assert.equal(walk.RemoveRoot(root), true);
  assert.equal(update(), false);
  assert.equal(resMan._budgetedWalks.length, 0);

  walk.AddLease(root);
  assert.deepEqual(resMan._budgetedWalks, [ walk ], "a lease brings it back");
});


test("with no walks, Update neither runs nor reports a walk", async () =>
{
  const { resMan, update } = managed();
  let calls = 0;
  const original = resMan._UpdateBudgetedWalks;
  resMan._UpdateBudgetedWalks = function (...args)
  {
    calls++;
    return original.apply(this, args);
  };
  assert.equal(update(), false);
  assert.equal(calls, 1);
  assert.equal(original.call(resMan, 5, () => 0), false);
});


test("with no purge policy, a walk never cycles", async () =>
{
  const { resMan, load, update } = managed();
  const { root } = await scene(resMan, load, 1);
  resMan.SetAutoPurgePolicy(null);
  const walk = resMan.CreateBudgetedWalk();
  walk.AddLease(root);
  assert.equal(update(), false);
  assert.equal(walk._cycleRoots.length, 0);
});

let previous;
beforeEach(() => { previous = blue.resMan; });
afterEach(() => { try { blue.resMan.Clear(); } finally { blue.resMan = previous; } });
