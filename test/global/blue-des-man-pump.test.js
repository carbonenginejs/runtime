import assert from "node:assert/strict";
import test, { after } from "node:test";
import { blue, IBlueEvents } from "../../npm/dist/blue/index.js";
import { meta, type } from "../../npm/dist/blue/exposure/index.js";
import { ICjsGraphRoot } from "../../npm/dist/blue/exposure/graph/ICjsGraphRoot.js";
import { CjsBlueDesMan } from "../../npm/dist/blue/exposure/CjsBlueDesMan.js";
import { freshOS } from "../support/freshOS.js";

// blue.Tick is the OS pump: the scheduler's frame start, the tickers (blue/src/BlueOS.cpp:731), the scheduler's walks
// with the desMan's claims round when it is due in BeRecycler's slot (:762), then the desMan's pending deletes (:763).

const desMan = blue.desMan;
await desMan.Initialize(blue);

// These tests end a released object on the next tick: a round is due at once. The tests of the wait set their own.
const claimsLimits = blue.settings.GetValues().resources;
const { desManClaimsMaxWait, desManClaimsMaxWaiting } = claimsLimits;
blue.settings.SetValues({ desManClaimsMaxWait: 0 });
after(() => blue.settings.SetValues({ desManClaimsMaxWait, desManClaimsMaxWaiting }));

/** Every ending and tick, in order. */
const calls = [];

class Thing extends ICjsGraphRoot
{
  name = "";
}
Thing.prototype._Destructor = function ()
{
  calls.push([ "~Thing", this.name ]);
};
meta.define({ name: "DesManPumpTestThing" })(Thing);

class Root extends ICjsGraphRoot
{
  held = null;
}
meta.decorateField(Root, "held", type.object.ref(Thing));
meta.define({ name: "DesManPumpTestRoot" })(Root);

class Ticker extends IBlueEvents
{
  constructor(onTick) { super(); this.onTick = onTick; }
  OnTick() { this.onTick(); }
}

/** A named thing. */
function make(name)
{
  const thing = new Thing();
  thing.name = name;
  return thing;
}

/** A registered scene, removed when the test ends. */
function addScene(t, held = null)
{
  const root = new Root();
  root.held = held;
  blue.scenes.Add(root);
  t.after(() => blue.scenes.Remove(root));
  return root;
}

/** A ticker on blue.os, unregistered when the test ends. */
function addTicker(t, onTick)
{
  const ticker = new Ticker(onTick);
  blue.os.RegisterForTicks(ticker, null);
  t.after(() => blue.os.UnregisterForTicks(ticker, null));
}

test("blue.Tick is the OS pump", t =>
{
  const pump = t.mock.method(blue.os, "PumpOS", () => {});
  blue.Tick();
  assert.equal(pump.mock.callCount(), 1);
});

test("the OS pump runs the scheduler's frame start, the tickers, the walks, the pending deletes, then the statistics", t =>
{
  // Carbon: TickTickers (BlueOS.cpp:731), BeRecycler's slot (:762), ProcessPendingDeletes (:763), statistics (:767-772).
  const order = [];
  t.mock.method(blue.os.scheduler, "Tick", () => order.push("schedulerTick"));
  addTicker(t, () => order.push("ticker"));
  t.mock.method(blue.os.scheduler, "RunWalks", () => order.push("walks"));
  t.mock.method(desMan, "ProcessPendingDeletes", () => order.push("deletes"));
  t.mock.method(blue.os, "CaptureLogCountsToStats", () => order.push("statistics"));
  blue.os.PumpOS();
  assert.deepEqual(order, [ "schedulerTick", "ticker", "walks", "deletes", "statistics" ]);
});

test("a pump called from a ticker runs no second scheduler or desMan pass", t =>
{
  const frame = t.mock.method(blue.os.scheduler, "Tick", () => {});
  const walks = t.mock.method(blue.os.scheduler, "RunWalks", () => {});
  const deletes = t.mock.method(desMan, "ProcessPendingDeletes", () => {});
  addTicker(t, () => blue.os.PumpOS());
  blue.os.PumpOS();
  assert.deepEqual([ frame.mock.callCount(), walks.mock.callCount(), deletes.mock.callCount() ], [ 1, 1, 1 ]);
});

test("a pending object ends in the same blue.Tick, after the tickers", t =>
{
  calls.length = 0;
  const lost = make("lost");
  addTicker(t, () => calls.push([ "tick" ]));
  addScene(t);
  desMan._QueueDelete(lost, null);
  blue.Tick();
  assert.deepEqual(calls, [ [ "tick" ], [ "~Thing", "lost" ] ]);
  assert.equal(lost.IsDestructed(), true);
  assert.equal(desMan._pendingCount, 0);
});

test("the OS pump runs the desMan's pending deletes (BlueOS.cpp:763)", t =>
{
  const lost = make("lost");
  addScene(t);
  desMan._QueueDelete(lost, null);
  blue.os.PumpOS();
  assert.equal(lost.IsDestructed(), true);
});

test("an object a registered scene still reaches survives the tick", t =>
{
  const kept = make("kept"), lost = make("lost");
  addScene(t, kept);
  desMan._QueueDelete(kept, null);
  desMan._QueueDelete(lost, null);
  blue.Tick();
  assert.equal(kept.IsDestructed(), false);
  assert.equal(kept.IsPendingDestruct(), false, "the walk claimed it");
  assert.equal(lost.IsDestructed(), true);
});

test("an ended scene is dropped from the list before the walk", t =>
{
  const lost = make("lost"), scene = addScene(t, lost);
  scene.Destruct();
  assert.equal(Array.from(blue.scenes).includes(scene), true, "a plain root does not remove itself");
  desMan._QueueDelete(lost, null);
  blue.Tick();
  assert.equal(Array.from(blue.scenes).includes(scene), false);
  assert.equal(lost.IsDestructed(), true, "the ended scene's member is not a claim");
});

test("a waiting object's claims walk runs through the scheduler, over the scene list", t =>
{
  const lost = make("lost");
  addScene(t);
  const run = t.mock.method(blue.os.scheduler, "Run");
  desMan._QueueDelete(lost, null);
  blue.Tick();
  assert.equal(run.mock.callCount(), 1);
  assert.equal(run.mock.calls[0].arguments[0], desMan._claimsPlan);
  assert.equal(run.mock.calls[0].arguments[1], blue.scenes);
  assert.equal(lost.IsDestructed(), true);
});

test("with nothing pending, no claims walk runs", t =>
{
  addScene(t);
  const walk = t.mock.method(blue.traversal, "Walk");
  const begun = desMan._claimsWalksBegun;
  blue.Tick();
  assert.equal(walk.mock.callCount(), 0);
  assert.equal(desMan._claimsWalksBegun, begun);
});

test("the walk's cost does not use up the pending deletes' time", t =>
{
  const first = make("first"), second = make("second");
  addScene(t);
  const original = blue.traversal.Walk;
  t.mock.method(blue.traversal, "Walk", function (root, plan)
  {
    const end = performance.now() + 5;
    while (performance.now() < end);
    return original.call(this, root, plan);
  });
  desMan._QueueDelete(first, null);
  desMan._QueueDelete(second, null);
  blue.Tick();
  assert.equal(first.IsDestructed(), true);
  assert.equal(second.IsDestructed(), true, "the 1 ms slice starts after the walk");
});

test("a ticker's throw is reported and the same tick still ends the object (BlueOS.cpp:731, :763)", t =>
{
  const lost = make("lost");
  const setError = t.mock.method(blue.os, "SetError");
  addTicker(t, () => { throw new Error("ticker"); });
  addScene(t);
  desMan._QueueDelete(lost, null);
  blue.Tick();
  assert.equal(setError.mock.callCount(), 1);
  assert.match(setError.mock.calls[0].arguments[4], /ticker/u);
  assert.equal(lost.IsDestructed(), true);
});

test("a tick before desMan.Initialize with nothing pending does not throw", t =>
{
  const previous = { desMan: blue.desMan, os: blue.os };
  t.after(() => { Object.assign(blue, previous); blue.classes.graph.desMan = previous.desMan; });
  blue.desMan = blue.classes.graph.desMan = new CjsBlueDesMan();
  blue.os = freshOS();
  blue.Tick();
});

test("the library's Tick is Blue's", async t =>
{
  const { cjs } = await import("../../npm/dist/core/CjsLibrary.js");
  const tick = t.mock.method(blue, "Tick", () => {});
  cjs.Tick();
  assert.equal(tick.mock.callCount(), 1);
});

test("the desMan's pass time is the scheduler's setting desManMaxTimeForPendingDeletes, 1 ms by default", t =>
{
  const before = blue.settings.GetValues().resources.desManMaxTimeForPendingDeletes;
  t.after(() => blue.settings.SetValues({ desManMaxTimeForPendingDeletes: before }));
  assert.equal(before, 1, "Carbon's 1 ms (BlueClasses.cpp:241)");
  blue.settings.SetValues({ desManMaxTimeForPendingDeletes: 3 });
  blue.os.PumpOS();
  assert.equal(desMan.maxTimeForPendingDeletes, 3);
});

test("resMan's keep-alive walk runs over the scenes each frame, its slice the setting resManKeepAliveSlice", t =>
{
  const entry = blue.os.scheduler._walks.find(walk => walk.plan === blue.traversal.keepAlivePlan);
  assert.equal(entry.roots, blue.scenes);
  assert.equal(entry.deadline, blue.resMan.autoPurgeMaxIdleMilliseconds / 2, "a pass within half the purge window");
  assert.equal(blue.settings.GetValues().resources.resManKeepAliveSlice, 1);
  const run = t.mock.method(blue.os.scheduler, "RunWalks");
  blue.Tick();
  assert.equal(run.mock.callCount(), 1);
});

test("the claims round waits until the oldest released object reaches the scheduler's wait, 5 s by default", t =>
{
  const defaults = blue.settings.GetValues().resources;
  t.after(() => blue.settings.SetValues({ desManClaimsMaxWait: 0 }));
  assert.equal(desManClaimsMaxWait, 5000);
  assert.equal(defaults.desManClaimsMaxWaiting, 10000, "Carbon's backlog limit (BlueClasses.cpp:242)");
  blue.settings.SetValues({ desManClaimsMaxWait: 5000 });

  const lost = make("lost");
  addScene(t);
  desMan._QueueDelete(lost, null);
  assert.equal(desMan.GetClaimsWaiting(), 1);
  blue.Tick();
  assert.equal(lost.IsPendingDestruct(), true, "not due yet");

  blue.settings.SetValues({ desManClaimsMaxWait: 0 });
  blue.Tick();
  assert.equal(lost.IsDestructed(), true);
  assert.equal(desMan.GetClaimsWaiting(), 0);
});

test("the claims round starts when the waiting count reaches the scheduler's limit", t =>
{
  t.after(() => blue.settings.SetValues({ desManClaimsMaxWait: 0, desManClaimsMaxWaiting }));
  blue.settings.SetValues({ desManClaimsMaxWait: 5000, desManClaimsMaxWaiting: 2 });

  const first = make("first"), second = make("second");
  addScene(t);
  desMan._QueueDelete(first, null);
  blue.Tick();
  assert.equal(first.IsPendingDestruct(), true);
  desMan._QueueDelete(second, null);
  blue.Tick();
  assert.equal(first.IsDestructed(), true);
  assert.equal(second.IsDestructed(), true);
});

test("an object put back in a scene within the wait is claimed back by the round", t =>
{
  t.after(() => blue.settings.SetValues({ desManClaimsMaxWait: 0 }));
  blue.settings.SetValues({ desManClaimsMaxWait: 5000 });

  const moved = make("moved");
  addScene(t);
  desMan._QueueDelete(moved, null);
  blue.Tick();
  addScene(t, moved);
  blue.settings.SetValues({ desManClaimsMaxWait: 0 });
  blue.Tick();
  assert.equal(moved.IsDestructed(), false);
  assert.equal(moved.IsPendingDestruct(), false);
});

test("the desMan reports its claims job: the count waiting and how long the first has waited", () =>
{
  const manager = new CjsBlueDesMan(), a = make("a"), b = make("b");
  assert.equal(manager.GetClaimsWaiting(), 0);
  assert.equal(manager.GetClaimsWaitAge(performance.now()), 0);
  manager._QueueDelete(a, null);
  const since = manager._waitingSince;
  manager._QueueDelete(b, null);
  assert.equal(manager.GetClaimsWaiting(), 2);
  // Compared at the same float subtraction: (since + 100) - since is not exactly 100 once performance.now() is large.
  assert.equal(manager.GetClaimsWaitAge(since + 100), (since + 100) - since);
  manager.Claim(b);
  assert.equal(manager.GetClaimsWaiting(), 1);
  manager.BeginClaimsWalk();
  assert.equal(manager.GetClaimsWaiting(), 0, "a round takes them on");
  manager.EndClaimsWalk();
  manager.ProcessPendingDeletes();
});
