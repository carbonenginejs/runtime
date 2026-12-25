import assert from "node:assert/strict";
import test from "node:test";
import { blue, IRoot, BlueList } from "../../npm/dist/blue/index.js";
import { meta, type, be } from "../../npm/dist/blue/exposure/index.js";
import { bindListMember } from "../support/listMembers.js";

// A list hands each item it ends to the desMan through the row of the member that
// holds it, with no parent; for an owned member the claims walk decides.

// Its _Destructor makes its ending not empty, so a release waits for claims.
class InterimLeaf extends IRoot
{
  value = 0;
  _Destructor() {}
}
meta.decorateField(InterimLeaf, "value", type.int32);
be.define({ name: "ListInterimLeaf", inherit: [IRoot], chainTo: IRoot,
  members: [[be.ATTR, "value", be.PERSIST]] })(InterimLeaf);

/** A Blue object whose class adds nothing but its exposure: IRoot is an interface, so a test needs a class. */
class PlainRoot extends IRoot {}
be.define({ name: "ListInterimPlainRoot", inherit: [ IRoot ] })(PlainRoot);

class ListOwner extends IRoot
{
  items = new BlueList();
  constructor()
  {
    super();
    bindListMember(this.items, ListOwner, "items");
  }
}
meta.decorateField(ListOwner, "items", type.list("ListInterimLeaf"));
be.define({ name: "ListInterimOwner", inherit: [IRoot], chainTo: IRoot,
  members: [[be.ATTR, "items", be.PERSIST]] })(ListOwner);

class BoundaryListOwner extends IRoot
{
  items = new BlueList();
  constructor()
  {
    super();
    bindListMember(this.items, BoundaryListOwner, "items");
  }
}
meta.decorateField(BoundaryListOwner, "items", type.list("ListInterimLeaf"));
be.define({ name: "ListInterimBoundaryOwner", inherit: [IRoot], chainTo: IRoot, boundaries: ["items"],
  members: [[be.ATTR, "items", be.PERSIST]] })(BoundaryListOwner);

const manager = blue.desMan;
const entryOf = object => manager._pending.find(entry => (entry ?? {}).object === object);
const leaves = count => Array.from({ length: count }, (_, value) => Object.assign(new InterimLeaf(), { value }));

test("DestructItem and Replace hand the item to the desMan, with no parent; Clear does not", t =>
{
  t.after(() => manager.ProcessAllPendingDeletes());
  const list = new ListOwner().items, [ a, b, c, d ] = leaves(4);
  for (const leaf of [ a, b, c ]) list.Append(leaf);

  list.DestructItem(a);
  assert.equal(a.IsPendingDestruct(), true);
  assert.equal(entryOf(a).boundary, null);
  assert.equal(entryOf(a).options, null);

  list.Replace(0, d);
  assert.equal(b.IsPendingDestruct(), true, "Replace ends the old item");
  assert.equal(d.IsPendingDestruct(), false, "and takes the new one");

  list.Clear();
  assert.equal(list.length, 0);
  assert.equal(c.IsPendingDestruct(), false);
  assert.equal(d.IsPendingDestruct(), false);
});

test("an item taken out and put back before the claims walk stays held", t =>
{
  t.after(() => manager.ProcessAllPendingDeletes());
  const owner = new ListOwner(), [ a, b ] = leaves(2);
  owner.items.Append(a);
  owner.items.Append(b);
  owner.items.ReplaceItems([ b, a ]);
  assert.deepEqual([ ...owner.items ], [ b, a ]);
  assert.equal(a.IsPendingDestruct(), false);
  assert.equal(b.IsPendingDestruct(), false);

  owner.items.DestructItem(b);
  assert.equal(b.IsPendingDestruct(), true);
  owner.items.splice(1, 0, b);
  assert.equal(b.IsPendingDestruct(), false);
  assert.equal(entryOf(b), undefined);
});

test("the desMan's DestructItem on a list item keeps its boundary and options", t =>
{
  t.after(() => manager.ProcessAllPendingDeletes());
  const owner = new ListOwner(), scope = new PlainRoot(), [ a ] = leaves(1);
  owner.items.Append(a);
  const options = { parent: owner, member: "items", item: a, boundary: scope };
  assert.equal(manager.DestructItem(options), true);
  assert.equal(owner.items.length, 0);
  assert.equal(entryOf(a).boundary, scope);
  assert.equal(entryOf(a).options, options);

  const bounded = new BoundaryListOwner(), [ b ] = leaves(1);
  bounded.items.Append(b);
  manager.DestructItem({ parent: bounded, member: "items", item: b });
  assert.equal(b.IsDestructed(), true, "a boundary list's item ends at once through DestructItem");
  assert.equal(entryOf(b), undefined);
});
