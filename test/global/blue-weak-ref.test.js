import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph, ICjsGraphRoot } from "../../src/global/graph/index.js";
import { BlueWeakHelper } from "../../src/global/blueexposure/BlueWeakHelper.js";
import { BlueWeakRef } from "../../src/blue/exposure/BlueWeakRef.js";
import { meta } from "../../src/blue/schema/index.js";

class Target extends ICjsGraphRoot {}
meta.define({ name: "BlueWeakRefTestTarget", capabilities: [ "destruct" ] })(Target);

/** The target's registered references, as its helper holds them. */
const refsOf = target => target.__cjs === null || target.__cjs.weak === null ? [] : target.__cjs.weak._refs;

/** Tells the target's references it is going, as BlueWeakAdapter::NotifyWeakRefs does (BlueWeakRef.h:81-83). */
const notify = target => target.__cjs.weak.NotifyWeakRefs(target);

test("Assign registers with the target; notify nulls the pointer and empties the list (BlueSmartPtr.h:446-473)", () =>
{
  const target = new Target();
  assert.equal(target.__cjs, null, "an object nobody refers to weakly has no state");

  const ref = BlueWeakRef.create__IRoot(target);
  assert.equal(ref.Get(), target);
  assert.equal(ref.IsNull(), false);
  assert.equal(target.__cjs.weak.constructor, BlueWeakHelper);
  assert.deepEqual(refsOf(target), [ ref ]);
  assert.equal(target.__cjs.weak.HaveWeakRefs(), true);

  notify(target);
  assert.equal(ref.Get(), null, "WeakRefNotify sets the pointer to null (BlueSmartPtr.h:446-450)");
  assert.equal(ref.IsNull(), true);
  assert.deepEqual(refsOf(target), []);
  assert.equal(target.__cjs.weak.HaveWeakRefs(), false);

  ref._Destructor();
  assert.equal(ref.Get(), null, "ending a notified reference touches nothing");
});

test("Reassigning leaves the old target's list and joins the new one; null and _Destructor leave it (BlueSmartPtr.h:392-395, 453-473)", () =>
{
  const a = new Target(), b = new Target();
  const ref = new BlueWeakRef();
  assert.equal(ref.Get(), null);

  ref.Assign(a);
  ref.Assign(b);
  assert.deepEqual(refsOf(a), []);
  assert.deepEqual(refsOf(b), [ ref ]);

  ref.Assign(null);
  assert.deepEqual(refsOf(b), []);
  assert.equal(ref.Get(), null);

  ref.Assign(a);
  ref._Destructor();
  assert.deepEqual(refsOf(a), []);
  assert.equal(ref.Get(), null);
});

test("A copy registers its own entry and shares nothing with the original (BlueSmartPtr.h:398-401, 408-413)", () =>
{
  const target = new Target(), other = new Target();
  const ref = BlueWeakRef.create__IRoot(target);
  const copy = BlueWeakRef.create__Other(ref);
  const assigned = new BlueWeakRef().Copy(ref);
  assert.notEqual(copy, ref);
  assert.equal(copy.Get(), target);
  assert.equal(assigned.Get(), target);
  assert.deepEqual(refsOf(target), [ ref, copy, assigned ]);

  copy.Assign(other);
  assert.equal(ref.Get(), target, "reassigning the copy leaves the original alone");
  assert.deepEqual(refsOf(target), [ ref, assigned ]);

  notify(target);
  assert.equal(ref.Get(), null);
  assert.equal(assigned.Get(), null);
  assert.equal(copy.Get(), other, "a reference to another object is not told");
});

test("The same reference may register twice: it needs two unregisters and gets two notifies (BlueTypes.h:538-542)", () =>
{
  const helper = new BlueWeakHelper(), seen = [];
  const ref = { WeakRefNotify(obj) { seen.push(obj); } };
  helper.WeakRefRegister(ref);
  helper.WeakRefRegister(ref);
  helper.WeakRefUnregister(ref);
  assert.deepEqual(helper._refs, [ ref ]);
  helper.WeakRefRegister(ref);
  helper.NotifyWeakRefs("gone");
  assert.deepEqual(seen, [ "gone", "gone" ]);
  helper.WeakRefUnregister(ref);
  assert.deepEqual(helper._refs, [], "an unregister that finds nothing does nothing (BlueWeakRef.h:49-57)");
});

test("Notify pops before it calls, so a callback changes only what is still to come (BlueWeakRef.h:26-37)", () =>
{
  const helper = new BlueWeakHelper(), order = [];
  const late = { WeakRefNotify() { order.push("late"); } };
  const skipped = { WeakRefNotify() { order.push("skipped"); } };
  const first = { WeakRefNotify() { order.push("first"); } };
  const changer = {
    WeakRefNotify()
    {
      order.push("changer");
      helper.WeakRefUnregister(changer);
      helper.WeakRefUnregister(skipped);
      helper.WeakRefRegister(late);
    }
  };
  helper.WeakRefRegister(first);
  helper.WeakRefRegister(skipped);
  helper.WeakRefRegister(changer);
  helper.NotifyWeakRefs("gone");
  assert.deepEqual(order, [ "changer", "late", "first" ], "last first; an added one is reached, a removed one is not");
  assert.equal(helper.HaveWeakRefs(), false);
});

test("A notify that throws stops the loop as in Carbon: the thrower is already popped, the rest stay listed", () =>
{
  const helper = new BlueWeakHelper(), told = [];
  const a = BlueWeakRef.create__IRoot(new Target());
  helper.WeakRefRegister({ WeakRefNotify() { told.push("first"); } });
  helper.WeakRefRegister(a);
  helper.WeakRefRegister({ WeakRefNotify() { throw new Error("thrown"); } });
  assert.throws(() => helper.NotifyWeakRefs("gone"), /thrown/);
  assert.notEqual(a.Get(), null, "not reached");
  assert.deepEqual(told, []);
  assert.equal(helper.HaveWeakRefs(), true);
  helper.NotifyWeakRefs("gone");
  assert.equal(a.Get(), null);
  assert.deepEqual(told, [ "first" ]);
  assert.equal(helper.HaveWeakRefs(), false);
});

test("A destructed or destructing object is not referred to and gains no entry", () =>
{
  const dead = new Target();
  dead.Destruct();
  const ref = BlueWeakRef.create__IRoot(dead);
  assert.equal(ref.Get(), null);
  assert.equal(dead.__cjs.weak, null);

  const seen = [];
  class Ending extends ICjsGraphRoot {}
  Ending.prototype._Destructor = function () { const late = BlueWeakRef.create__IRoot(this); seen.push(late.Get()); };
  meta.define({ name: "BlueWeakRefTestEnding", capabilities: [ "destruct" ] })(Ending);
  new Ending().Destruct();
  assert.deepEqual(seen, [ null ], "assigning during the object's own destruction refers to nothing");
});

test("A holder dropped without _Destructor leaves only the small reference in the target's list", () =>
{
  const target = new Target();
  let owner = { member: new BlueWeakRef(), payload: new Float64Array(16) };
  owner.member.Assign(target);
  const entry = refsOf(target)[0];
  owner = null;

  assert.equal(entry.constructor, BlueWeakRef);
  assert.deepEqual(Object.keys(entry), [ "_pointer" ], "the entry holds its target and nothing that leads to its owner");
  assert.equal(refsOf(target).length, 1, "the entry stays until the target is notified");
  notify(target);
  assert.equal(refsOf(target).length, 0);
});
