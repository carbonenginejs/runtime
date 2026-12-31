import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraphState, ICjsGraphRoot } from "../../npm/dist/blue/exposure/graph/index.js";
import { meta, type } from "../../npm/dist/blue/exposure/index.js";
import { CjsBlueDesMan } from "../../npm/dist/blue/exposure/CjsBlueDesMan.js";
// Destruct goes through the composed Blue's desMan.
import { blue, CjsBlueScenes } from "../../npm/dist/blue/index.js";

const { State } = CjsGraphState;

// Queue-unit coverage starts after holder removal; DestructItem's public removal and boundary cases
// live in desman-destruct-child.test.js. No scene/file hint policy is exercised here.

/** Every call the chain makes, in order, across all things. */
const calls = [];

class Thing extends ICjsGraphRoot
{
  name = "";
  wait = 0;
  OnDestruct(options) { calls.push([ "OnDestruct", this.name, options ]); }
}
Thing.prototype._Destructor = function ()
{
  calls.push([ "~Thing", this.name ]);
  const end = performance.now() + this.wait;
  while (performance.now() < end);
};
meta.define({ name: "DesManTestThing" })(Thing);

/** A scene root holding one thing, for the claims walk to reach. */
class Holder extends ICjsGraphRoot
{
  held = null;
}
meta.decorateField(Holder, "held", type.object.ref(Thing));
meta.define({ name: "DesManTestHolder" })(Holder);

/** A named thing whose destructor takes `wait` milliseconds. */
function make(name, wait = 0)
{
  const thing = new Thing();
  thing.name = name;
  thing.wait = wait;
  return thing;
}

test("bug 2a: an object ends only after a whole claims walk has run since it was marked", () =>
{
  calls.length = 0;
  const desMan = new CjsBlueDesMan();
  const lost = make("lost"), kept = make("kept"), late = make("late");

  desMan._QueueDelete(lost, null);
  desMan._QueueDelete(kept, null);
  assert.equal(lost.__cjs.state, State.PENDING);
  assert.equal(lost.IsDestructed(), false, "a pending object has not ended (bug 4)");

  desMan.ProcessPendingDeletes();
  desMan.ProcessPendingDeletes();
  assert.deepEqual(calls, [], "no claims walk ran, so nothing ends");

  desMan.Claim(kept);
  assert.equal(kept.__cjs.state, State.ACTIVE);
  desMan.BeginClaimsWalk();
  desMan.EndClaimsWalk();
  desMan._QueueDelete(late, null);

  desMan.ProcessPendingDeletes();
  assert.deepEqual(calls, [ [ "OnDestruct", "lost", null ], [ "~Thing", "lost" ] ]);
  assert.equal(lost.__cjs.state, State.DESTRUCTED);
  assert.deepEqual(desMan._pending.filter(Boolean).map(entry => entry.object), [ late ], "the late one waits for its own walk");

  desMan.BeginClaimsWalk();
  desMan.EndClaimsWalk();
  desMan.ProcessPendingDeletes();
  assert.equal(late.__cjs.state, State.DESTRUCTED);
  assert.equal(desMan._pendingCount, 0);
});

test("bug 2b: a claimed object handed over again keeps one entry and waits its own walk", () =>
{
  const desMan = new CjsBlueDesMan(), moved = make("moved");
  desMan._QueueDelete(moved, null);
  desMan.Claim(moved);
  assert.equal(desMan._pendingCount, 0, "a claim takes it off the list");

  desMan.BeginClaimsWalk();
  desMan.EndClaimsWalk();
  desMan._QueueDelete(moved, null);
  assert.equal(desMan._pendingCount, 1, "one entry per object");
  desMan.ProcessPendingDeletes();
  assert.equal(moved.__cjs.state, State.PENDING, "its second mark has waited no walk");
});

test("only an ACTIVE child is taken: INDESTRUCTIBLE never ends, by the desMan or the graph; a second hand-over does nothing", () =>
{
  calls.length = 0;
  const desMan = new CjsBlueDesMan();
  const kept = make("kept"), twice = make("twice");

  desMan.SetIndestructible(kept);
  desMan.SetIndestructible(kept);
  desMan._QueueDelete(kept, null);
  desMan.Claim(kept);
  assert.equal(kept.Destruct(), false, "the graph's own Destruct leaves it alone too (bug 5)");
  assert.equal(kept.__cjs.state, State.INDESTRUCTIBLE);

  desMan._QueueDelete(twice, null);
  desMan._QueueDelete(twice, null);
  assert.equal(desMan._pendingCount, 1, "a second hand-over adds no entry");
  desMan.BeginClaimsWalk();
  desMan.EndClaimsWalk();
  desMan.ProcessPendingDeletes();
  desMan._QueueDelete(twice, null);
  desMan.Claim(twice);
  assert.equal(twice.__cjs.state, State.DESTRUCTED, "a claim never brings an ended object back");
  assert.deepEqual(calls, [ [ "OnDestruct", "twice", null ], [ "~Thing", "twice" ] ]);

  desMan.Claim(make("never asked"));
});

test("the pass stops when its time runs out, ends at least one, and keeps going above maxPendingDeletes", () =>
{
  const desMan = new CjsBlueDesMan();
  const things = [ make("a", 3), make("b", 3), make("c", 3), make("d", 3) ];
  for (let i = 0; i < things.length; i++) desMan._QueueDelete(things[i], null);
  desMan.BeginClaimsWalk();
  desMan.EndClaimsWalk();
  const states = () => things.map(thing => thing.__cjs.state);

  desMan.maxTimeForPendingDeletes = 1;
  desMan.ProcessPendingDeletes();
  assert.deepEqual(states(), [ State.DESTRUCTED, State.PENDING, State.PENDING, State.PENDING ]);

  desMan.maxPendingDeletes = 2;
  desMan.ProcessPendingDeletes();
  assert.deepEqual(states(), [ State.DESTRUCTED, State.DESTRUCTED, State.DESTRUCTED, State.PENDING ],
    "above the maximum it ends past its time until under it");

  desMan.maxTimeForPendingDeletes = 0;
  desMan.ProcessPendingDeletes();
  assert.equal(things[3].__cjs.state, State.DESTRUCTED, "zero is no limit");
});

test("ProcessAllPendingDeletes walks the claims first: it ends what nothing claims, and what ending hands over", async () =>
{
  const desMan = new CjsBlueDesMan(), scenes = new CjsBlueScenes();
  await desMan.Initialize({ os: { scheduler: blue.os.scheduler }, traversal: blue.traversal, scenes });
  const child = make("child"), claimed = make("claimed"), owner = make("owner"), held = make("held");
  const scene = new Holder();
  scene.held = held;
  scenes.Add(scene);
  owner.OnDestruct = function (options) { desMan._QueueDelete(child, null); Thing.prototype.OnDestruct.call(this, options); };

  desMan._QueueDelete(owner, null);
  desMan._QueueDelete(claimed, null);
  desMan._QueueDelete(held, null);
  desMan.Claim(claimed);
  desMan.ProcessAllPendingDeletes();

  assert.equal(owner.__cjs.state, State.DESTRUCTED, "marked before any walk, and nothing claims it");
  assert.equal(CjsBlueDesMan.State, State, "one set of states");
  assert.equal(child.__cjs.state, State.DESTRUCTED, "handed over while the owner ended, it ends in the same call");
  assert.equal(claimed.__cjs.state, State.ACTIVE);
  assert.equal(held.__cjs.state, State.ACTIVE, "a scene holds it, so the walk claims it");
  assert.equal(desMan._pendingCount, 0);
});

test("an object marked during a claims walk waits for a walk that begins after the mark", () =>
{
  const desMan = new CjsBlueDesMan(), moved = make("moved");
  desMan.BeginClaimsWalk();
  // the walk has passed scene B; moved goes from A to B
  desMan._QueueDelete(moved, null);
  // the walk reaches A, where moved no longer is
  desMan.EndClaimsWalk();
  desMan.ProcessPendingDeletes();
  assert.equal(moved.__cjs.state, State.PENDING, "the walk began before the mark, so it says nothing of B");

  desMan.BeginClaimsWalk();
  desMan.EndClaimsWalk();
  desMan.ProcessPendingDeletes();
  assert.equal(moved.__cjs.state, State.DESTRUCTED);
});

test("S-1: an object whose OnDestruct throws comes off the list first, so the rest still end", () =>
{
  calls.length = 0;
  const desMan = new CjsBlueDesMan();
  const throwing = make("throwing"), good = make("good");
  throwing.OnDestruct = () => { throw new Error("boom"); };
  desMan._QueueDelete(throwing, null);
  desMan._QueueDelete(good, null);
  desMan.BeginClaimsWalk();
  desMan.EndClaimsWalk();
  assert.throws(() => desMan.ProcessPendingDeletes(), /boom/);
  desMan.ProcessPendingDeletes();
  assert.equal(good.__cjs.state, State.DESTRUCTED);
  assert.equal(throwing.__cjs.state, State.ACTIVE, "a throwing OnDestruct leaves it alive");
  desMan.Claim(throwing);
});
