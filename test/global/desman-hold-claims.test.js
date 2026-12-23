import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot, BlueList, DictReader } from "../../npm/dist/blue/index.js";
import { meta, type, be } from "../../npm/dist/blue/exposure/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { listHolders } from "../support/listMembers.js";

const boundList = listHolders({ IRoot, BlueList, ClassInfo, meta, type, be });

// A holder that takes an object claims it where it takes it, as Carbon locks it there.
// An object let go and taken again before the claims walk is held, not ended. A copy holds only objects it made,
// which are never pending, so the Copier claims nothing: a raw Copier works without Blue's services.

// Its _Destructor makes its ending not empty, so a release waits for claims.
class HoldLeaf extends IRoot
{
  value = 0;
  _Destructor() {}
}
meta.decorateField(HoldLeaf, "value", type.int32);
be.define({ name: "HoldClaimLeaf", inherit: [IRoot], chainTo: IRoot,
  members: [[be.ATTR, "value", be.PERSIST]] })(HoldLeaf);

class HoldOwner extends IRoot
{
  child = null;
}
meta.decorateField(HoldOwner, "child", type.object.ref("HoldClaimLeaf"));
be.define({ name: "HoldClaimOwner", inherit: [IRoot], chainTo: IRoot,
  members: [[be.ATTR, "child", be.PERSIST]] })(HoldOwner);

class WeakHoldOwner extends IRoot
{
  child = null;
}
meta.decorateField(WeakHoldOwner, "child", type.object.weak("HoldClaimLeaf"));
be.define({ name: "HoldClaimWeakOwner", inherit: [IRoot], chainTo: IRoot,
  members: [[be.ATTR, "child", be.PERSIST]] })(WeakHoldOwner);

const manager = blue.desMan;

/** A leaf its owner has let go: pending, on the desMan's queue. */
function pendingLeaf(value = 0)
{
  const owner = new HoldOwner(), leaf = owner.child = new HoldLeaf();
  leaf.value = value;
  assert.equal(manager.DestructItem({ parent: owner, member: "child", item: leaf }), true);
  assert.equal(leaf.IsPendingDestruct(), true);
  return leaf;
}

/** Asserts the leaf is held again: not pending, and off the queue. */
function assertClaimed(leaf, label)
{
  assert.equal(leaf.IsPendingDestruct(), false, label);
  assert.equal(manager._pending.some(entry => (entry ?? {}).object === leaf), false, label);
}

test("each way an item enters a BlueList takes a pending item back (BlueListUtil.h:344-345, :565, :602)", t =>
{
  t.after(() => manager.ProcessAllPendingDeletes());
  const takes = {
    Insert: (list, leaf) => list.Insert(0, leaf),
    Append: (list, leaf) => list.Append(leaf),
    push: (list, leaf) => list.push(leaf),
    unshift: (list, leaf) => list.unshift(leaf),
    splice: (list, leaf) => list.splice(0, 0, leaf),
    AssignFrom: (list, leaf) =>
    {
      const other = boundList(HoldLeaf);
      Array.prototype.push.call(other, leaf);
      list.AssignFrom(other);
    }
  };
  for (const [ name, take ] of Object.entries(takes))
  {
    const list = boundList(HoldLeaf), leaf = pendingLeaf();
    take(list, leaf);
    assert.equal(list[0], leaf, name);
    assertClaimed(leaf, name);
  }
});

test("a member given a pending object takes it; a weak member does not", t =>
{
  t.after(() => manager.ProcessAllPendingDeletes());
  const owner = new HoldOwner(), leaf = pendingLeaf(4);
  owner.SetValues({ child: leaf });
  assert.equal(owner.child, leaf);
  assertClaimed(leaf, "strong");

  const weak = new WeakHoldOwner(), other = pendingLeaf(5);
  weak.SetValues({ child: other });
  assert.equal(weak.child, other);
  assert.equal(other.IsPendingDestruct(), true, "a weak member takes nothing");
});

test("DictReader storing a live pending object takes it", t =>
{
  t.after(() => manager.ProcessAllPendingDeletes());
  const owner = new HoldOwner(), leaf = pendingLeaf(6);
  new DictReader().ReadIRoot(owner, { child: leaf });
  assert.equal(owner.child, leaf);
  assertClaimed(leaf, "DictReader");
});
