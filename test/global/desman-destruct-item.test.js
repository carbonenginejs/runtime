import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { meta, type, be } from "../../npm/dist/blue/exposure/index.js";
import { ICjsGraphRoot } from "../../npm/dist/blue/exposure/graph/ICjsGraphRoot.js";
import { CjsBlueDesMan } from "../../npm/dist/blue/exposure/CjsBlueDesMan.js";
import { blue, IRoot, BlueList, IListNotify, INotify } from "../../npm/dist/blue/index.js";
import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";
import "../../npm/dist/blue/exposure/Copier.js";
import { ResourceHandlerMode } from "../../npm/dist/global/consts/resourceHandlerMode.js";

import { CjsBlueTraversal } from "../../npm/dist/blue/services/CjsBlueTraversal.js";
import { CjsBlueScheduler } from "../../npm/dist/blue/services/CjsBlueScheduler.js";
import { bindListMember } from "../support/listMembers.js";

// A list or reader reaches the desMan through the graph's door (BeClasses.graph.desMan), so the
// manager a test drives is the door while it runs; Blue's own is put back after each test.
function asDoor(manager)
{
  BeClasses.graph.desMan = manager;
  return manager;
}
afterEach(() =>
{
  BeClasses.graph.desMan = blue.desMan;
});

async function makeManager()
{
  const manager = asDoor(new CjsBlueDesMan());
  manager.maxTimeForPendingDeletes = 0; // a pass ends everything due, whatever the machine's speed
  const traversal = new CjsBlueTraversal(), scheduler = new CjsBlueScheduler();
  scheduler.traversal = traversal;
  await manager.Initialize({ traversal, scheduler, scenes: [] });
  return manager;
}

// Its _Destructor makes its ending not empty, so a release waits for claims. Its OnDestruct is there for tests to
// replace on an instance: the desMan calls one only for a class that defines it.
class Child extends IRoot { OnDestruct() {} _Destructor() {} }
be.define({ name: "DestructItemTarget" })(Child);
class Holder extends ICjsGraphRoot
{
  child = null;
  borrowed = null;
  embedded = new Child();
  children = [];
  list = new BlueList();
  constructor()
  {
    super();
    bindListMember(this.list, Holder, "list");
  }
}
meta.decorateField(Holder, "child", type.object.ref(Child));
meta.decorateField(Holder, "borrowed", type.object.ref(Child));
meta.decorateField(Holder, "embedded", type.object.embed(Child));
meta.decorateField(Holder, "children", type.object.ref.array(Child));
meta.decorateField(Holder, "list", type.list(IRoot));
meta.define({ name: "DestructItemHolder", notOwned: ["borrowed"] })(Holder);

test("DestructItem clears the actual parent slot, then waits for claims", async () =>
{
  const manager = await makeManager(), parent = new Holder(), child = parent.child = new Child();
  assert.equal(manager.DestructItem({parent, member: "child", item: child}), true);
  assert.equal(parent.child, null);
  assert.equal(child.IsPendingDestruct(), true);
  assert.equal(child.IsDestructed(), false);
  assert.equal(manager.DestructItem({parent, member: "child", item: child}), false);
  assert.equal(manager._pendingCount, 1);
  manager.BeginClaimsWalk(); manager.EndClaimsWalk(); manager.ProcessPendingDeletes();
  assert.equal(child.IsDestructed(), true);
});

test("a reader that overwrites a pointer member hands the old object to the desMan, as Carbon's BluePtr releases it", async () =>
{
  // The reader assigns into the member's smart pointer, which releases what it held (BlueSmartPtr.h:119-132).
  const manager = asDoor(await makeManager()), parent = new Holder(), first = parent.child = new Child(), second = new Child();
  const mask = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;
  const rows = ClassInfo.exposeToBlue(Holder).GetAllObjectMembers(mask);
  const row = key => rows.find(entry => entry.key === key && entry.index === -1);
  assert.equal(row("child").variable.ConvertFromCarbon(row("child"), parent, "child", second), true);
  assert.equal(parent.child, second);
  assert.equal(first.IsPendingDestruct(), true);
  manager.BeginClaimsWalk(); manager.EndClaimsWalk(); manager.ProcessPendingDeletes();
  assert.equal(first.IsDestructed(), true);
  assert.equal(second.IsDestructed(), false);

  // A member that does not own its object lets go of nothing; null takes the object out, alive.
  const lent = parent.borrowed = new Child();
  row("borrowed").variable.ConvertFromCarbon(row("borrowed"), parent, "borrowed", new Child());
  assert.equal(lent.IsPendingDestruct(), false);
  row("child").variable.ConvertFromCarbon(row("child"), parent, "child", null);
  assert.equal(second.IsPendingDestruct(), false);
});

test("a null or already absent link does nothing, without clearing another target", async () =>
{
  const manager = await makeManager(), parent = new Holder(), child = new Child(), replacement = parent.child = new Child();
  assert.equal(manager.DestructItem({parent, member: "child", item: child}), false);
  assert.equal(manager.DestructItem({parent, member: "child", item: null}), false);
  assert.equal(parent.child, replacement);
  assert.equal(child.__cjs, null);
});

test("embedded members cannot be independently destructed", async () =>
{
  const manager = await makeManager(), parent = new Holder(), child = parent.embedded;
  assert.throws(() => manager.DestructItem({parent, member: "embedded", item: child}), /embedded/);
  assert.equal(parent.embedded, child);
  assert.equal(child.__cjs, null);
});

test("array removal checks the supplied index and never falls back to another occurrence", async () =>
{
  const manager = await makeManager(), parent = new Holder(), first = new Child(), second = new Child();
  parent.children.push(first, second);
  assert.throws(() => manager.DestructItem({parent, member: "children", item: second, index: 0}), /index/);
  assert.deepEqual(parent.children, [first, second]);
  assert.equal(manager.DestructItem({parent, member: "children", item: second, index: 1}), true);
  assert.deepEqual(parent.children, [first]);
  assert.equal(second.IsPendingDestruct(), true);
});

test("BlueList removal uses its observer door after checking the caller's index", async () =>
{
  const manager = await makeManager(), parent = new Holder(), child = new Child();
  parent.list.Append(child);
  const observed = [];
  const observer = new IListNotify();
  observer.OnListModified = (...args) => { observed.push(args); };
  parent.list.SetNotify(observer);
  assert.throws(() => manager.DestructItem({parent, member: "list", item: child, index: 1}), /index/);
  assert.equal(observed.length, 0);
  assert.equal(manager.DestructItem({parent, member: "list", item: child}), true);
  assert.equal(parent.list.GetSize(), 0);
  assert.equal(observed.length, 1);
  assert.equal(observed[0][3], child);
  assert.equal(child.IsPendingDestruct(), true);
});

test("a throwing BlueList notification undoes nothing: the item stays erased and the throw leaves before its release", async () =>
{
  const manager = await makeManager(), parent = new Holder(), child = new Child();
  parent.list.Append(child);
  const observer = new IListNotify();
  observer.OnListModified = () =>
  {
    assert.equal(parent.list.GetSize(), 0);
    assert.equal(child.IsPendingDestruct(), false, "the list notifies before release");
    throw new Error("list notify failed");
  };
  parent.list.SetNotify(observer);
  assert.throws(() => manager.DestructItem({parent, member: "list", item: child}), /list notify failed/);
  assert.equal(parent.list.GetSize(), 0);
  assert.equal(child.IsPendingDestruct(), false);
  assert.equal(manager._pendingCount, 0);
});

test("releasing a borrowed or indestructible child clears only the link", async () =>
{
  const manager = await makeManager(), parent = new Holder();
  const borrowed = parent.borrowed = new Child(), held = parent.child = new Child();
  manager.SetIndestructible(held);
  manager.DestructItem({parent, member: "borrowed", item: borrowed});
  manager.DestructItem({parent, member: "child", item: held});
  assert.equal(parent.borrowed, null);
  assert.equal(parent.child, null);
  assert.equal(borrowed.__cjs, null);
  assert.equal(held.IsPendingDestruct(), false);
  assert.equal(held.IsDestructed(), false);
  assert.equal(manager._pendingCount, 0);
});

const ended = [];
class TreeNode extends IRoot
{
  label = "";
  child = null;
  borrowed = null;
  OnDestruct(options) { ended.push(this.label); }
}
meta.decorateField(TreeNode, "child", type.object.ref(TreeNode));
meta.decorateField(TreeNode, "borrowed", type.object.ref(TreeNode));
be.define({ name: "DestructItemTreeNode", notOwned: ["borrowed"] })(TreeNode);
class BoundaryOwner extends ICjsGraphRoot { roots = new BlueList(); constructor() { super(); bindListMember(this.roots, BoundaryOwner, "roots"); } }
meta.decorateField(BoundaryOwner, "roots", type.list(IRoot));
meta.define({ name: "DestructItemBoundaryOwner", boundaries: ["roots"] })(BoundaryOwner);
class ClaimsScope extends ICjsGraphRoot { first = null; second = null; }
meta.decorateField(ClaimsScope, "first", type.object.ref(TreeNode));
meta.decorateField(ClaimsScope, "second", type.object.ref(TreeNode));
meta.define({ name: "DestructItemClaimsScope" })(ClaimsScope);
function node(label) { const value = new TreeNode(); value.label = label; return value; }

test("copying into a held list hands what it held to the desMan, where Carbon's Remove(-1) unlocks it", async () =>
{
  // AssignTo: dest->Remove(-1) (BlueListUtil.h:513-516). AssignFrom: Remove(-1), then each shared item locked (:342-345).
  ended.length = 0;
  await makeManager();
  const source = new BoundaryOwner(), dest = new BoundaryOwner();
  const kept = node("kept"), dropped = node("dropped"), old = node("old");
  source.roots.Append(kept);
  dest.roots.Append(kept);
  dest.roots.Append(dropped);
  dest.roots.AssignFrom(source.roots);
  assert.deepEqual(Array.from(dest.roots), [ kept ]);
  assert.deepEqual(ended, [ "dropped" ], "an item the new contents leave out ends; one they keep does not");

  const target = new BoundaryOwner();
  target.roots.Append(old);
  assert.equal(source.roots.AssignTo(target.roots, BeClasses.CreateInstance("Copier")), true);
  assert.equal(old.IsDestructed(), true, "the destination's own items end");
  assert.equal(target.roots.GetSize(), 1);
  assert.notEqual(target.roots.GetAt(0), kept);
});

test("Replace keeps its replacement alive when the replacement is one of the items it removes", async () =>
{
  // Carbon's Replace is Remove then Insert (BlueListUtil.h:273-279); the caller's reference keeps the value alive.
  ended.length = 0;
  await makeManager();
  const owner = new BoundaryOwner();
  const kept = node("kept"), other = node("other");
  owner.roots.Append(kept);
  owner.roots.Append(other);
  assert.equal(owner.roots.Replace(-1, kept), true);
  assert.deepEqual(Array.from(owner.roots), [ kept ]);
  assert.deepEqual(ended, [ "other" ], "only the items the replacement is not end");
  assert.equal(kept.IsDestructed(), false);

  assert.equal(owner.roots.Replace(0, kept), true);
  assert.equal(kept.IsDestructed(), false, "replacing an item with itself does not end it");
  assert.deepEqual(ended, [ "other" ]);
});

test("a boundary child ends its owned tree immediately, including an alias cycle, but not borrowed targets", async () =>
{
  ended.length = 0;
  const manager = await makeManager(), parent = new BoundaryOwner();
  const root = node("root"), child = node("child"), borrowed = node("borrowed");
  root.child = child; child.child = root; root.borrowed = borrowed;
  parent.roots.Append(root);
  manager.DestructItem({parent, member: "roots", item: root});
  assert.deepEqual(ended, ["root", "child"]);
  assert.equal(root.IsDestructed(), true);
  assert.equal(child.IsDestructed(), true);
  assert.equal(borrowed.IsDestructed(), false);
  assert.equal(parent.roots.length, 0);
  assert.equal(manager._pendingCount, 0);
});

test("ending an owner also ends the exclusive trees released from its boundary members", async () =>
{
  const manager = await makeManager(), parent = new BoundaryOwner();
  const root = node("owner release root"), child = root.child = node("owner release child");
  parent.roots.Append(root);
  manager.FinalDelete(parent);
  assert.equal(parent.IsDestructed(), true);
  assert.equal(root.IsDestructed(), true);
  assert.equal(child.IsDestructed(), true);
  assert.equal(manager._pendingCount, 0);
});

test("a boundary list notifies before ending; a false answer still ends, a throw leaves before the end", async () =>
{
  for (const mode of ["success", "false", "throw"])
  {
    const manager = await makeManager(), parent = new BoundaryOwner(), child = node(mode);
    const order = [];
    child.OnDestruct = () => { order.push("end"); };
    parent.roots.Append(child);
    const observer = new IListNotify();
    observer.OnListModified = (_event, _key, _a, removed) =>
    {
      order.push("notify");
      assert.equal(removed, child);
      assert.equal(parent.roots.GetSize(), 0);
      assert.equal(child.IsDestructed(), false);
      if (mode === "throw") throw new Error("boundary list notify failed");
      return mode !== "false";
    };
    parent.roots.SetNotify(observer);
    const remove = () => manager.DestructItem({parent, member: "roots", item: child});
    if (mode === "throw") assert.throws(remove, /boundary list notify failed/);
    else assert.equal(remove(), true);
    assert.deepEqual(order, mode === "throw" ? ["notify"] : ["notify", "end"]);
    assert.equal(child.IsDestructed(), mode !== "throw");
    assert.equal(parent.roots.GetSize(), 0, "the erase stands");
    assert.equal(manager._pendingCount, 0);
  }
});

test("a supplied boundary restricts the pending claims check to that tree", async () =>
{
  const manager = await makeManager(), scope = new ClaimsScope(), child = node("scoped");
  scope.first = child; scope.second = child;
  manager.DestructItem({parent: scope, member: "first", item: child, boundary: scope});
  assert.equal(child.IsPendingDestruct(), true);
  manager.ProcessPendingDeletes();
  assert.equal(child.IsPendingDestruct(), false);
  assert.equal(child.IsDestructed(), false);
  manager.DestructItem({parent: scope, member: "second", item: child, boundary: scope});
  manager.ProcessPendingDeletes();
  assert.equal(child.IsDestructed(), true);
  assert.equal(manager._claimsWalksBegun, 0, "a scoped walk is not a whole-scene claims walk");
});

test("reference releases during scoped ending retain the same boundary for shared descendants", async () =>
{
  const manager = await makeManager(), scope = new ClaimsScope();
  const owner = node("scoped owner"), shared = node("shared");
  owner.child = shared; scope.first = owner; scope.second = shared;
  manager.DestructItem({parent: scope, member: "first", item: owner, boundary: scope});
  manager.ProcessPendingDeletes();
  assert.equal(owner.IsDestructed(), true);
  assert.equal(shared.IsPendingDestruct(), false);
  assert.equal(shared.IsDestructed(), false);
  assert.equal(manager._pendingCount, 0);
});

test("immediate boundary ending removes an already pending descendant from the queue", async () =>
{
  const manager = await makeManager(), scope = new ClaimsScope(), parent = new BoundaryOwner();
  const root = node("pending root"), child = root.child = node("pending child");
  scope.first = child; parent.roots.Append(root);
  manager.DestructItem({parent: scope, member: "first", item: child});
  assert.equal(child.IsPendingDestruct(), true);
  manager.DestructItem({parent, member: "roots", item: root});
  assert.equal(child.IsDestructed(), true);
  assert.equal(manager._pendingCount, 0);
});

test("scalar removal calls the holder's setter before marking and passes the removal to cleanup", async () =>
{
  const manager = await makeManager(), parent = new Holder(), child = new Child();
  let stored = child;
  const writes = [];
  Object.defineProperty(parent, "child", {
    get: () => stored,
    set: value => { writes.push([value, child.IsPendingDestruct()]); stored = value; }
  });
  const options = {parent, member: "child", item: child};
  let received = null;
  child.OnDestruct = value => { received = value; };
  manager.DestructItem(options);
  assert.deepEqual(writes, [[null, false]]);
  manager.ProcessAllPendingDeletes();
  assert.equal(received, options);
  assert.equal(child.IsDestructed(), true);
});

test("resource targets leave their holder slot without entering the destruction manager", async () =>
{
  class Resource extends Child { static resourceHandlerMode = ResourceHandlerMode.RESOURCE; }
  const manager = await makeManager(), parent = new Holder(), child = parent.child = new Resource();
  child.OnDestruct = () => { throw new Error("resource cleanup must not run"); };
  assert.equal(manager.DestructItem({parent, member: "child", item: child}), true);
  assert.equal(parent.child, null);
  assert.equal(child.__cjs, null);
  assert.equal(manager._pendingCount, 0);
});

test("a scoped claims walk cannot keep its own removed boundary alive", async () =>
{
  const manager = await makeManager(), holder = new Holder(), scope = new ClaimsScope(), leaf = node("leaf");
  holder.child = scope; scope.first = leaf;
  manager.DestructItem({parent: scope, member: "first", item: leaf, boundary: scope});
  manager.DestructItem({parent: holder, member: "child", item: scope});
  manager.ProcessPendingDeletes();
  assert.equal(leaf.IsDestructed(), true);
  assert.equal(scope.IsPendingDestruct(), true);
  manager.BeginClaimsWalk(); manager.EndClaimsWalk(); manager.ProcessPendingDeletes();
  assert.equal(scope.IsDestructed(), true);
  assert.equal(manager._pendingCount, 0);
});

test("scoped entries run even while an earlier scene-wide entry awaits claims", async () =>
{
  const manager = await makeManager(), holder = new Holder(), scope = new ClaimsScope();
  const waiting = holder.child = new Child(), scoped = scope.first = node("scoped ready");
  manager.DestructItem({parent: holder, member: "child", item: waiting});
  manager.DestructItem({parent: scope, member: "first", item: scoped, boundary: scope});
  manager.ProcessPendingDeletes();
  assert.equal(waiting.IsPendingDestruct(), true);
  assert.equal(scoped.IsDestructed(), true);
  assert.deepEqual(manager._pending.filter(Boolean).map(entry => entry.object), [waiting]);
});

test("a boundary child whose OnDestruct throws stays active after its link is removed", async () =>
{
  const manager = await makeManager(), parent = new BoundaryOwner();
  const child = node("throws");
  parent.roots.Append(child);
  child.OnDestruct = () => { throw new Error("hook failure"); };
  assert.throws(() => manager.DestructItem({parent, member: "roots", item: child}), /hook failure/);
  assert.equal(child.IsPendingDestruct(), false);
  assert.equal(child.IsDestructed(), false);
  assert.equal(parent.roots.length, 0);
  assert.equal(manager._pendingCount, 0);
});

test("the removed hint-based Destruct door is absent", async () =>
{
  assert.equal("Destruct" in CjsBlueDesMan.prototype, false);
});

class NotifyHolder extends INotify
{
  child = null;
  changes = [];
  _OnNotifyMember(key) { this.changes.push([key, this.child]); return true; }
}
meta.decorateField(NotifyHolder, "child", type.object.ref(Child));
be.define({ name: "DestructItemNotifyHolder", inherit: [INotify], interfaces: [INotify], members: [
  [be.ATTR, "exposedChild", be.READWRITE | be.NOTIFY, "child"]
] })(NotifyHolder);

test("ordinary exposed NOTIFY fields notify their holder after clearing, with the JavaScript key", async () =>
{
  const manager = await makeManager(), parent = new NotifyHolder(), child = parent.child = new Child();
  manager.DestructItem({parent, member: "child", item: child});
  assert.deepEqual(parent.changes, [["child", null]]);
  assert.equal(child.IsPendingDestruct(), true);
});

test("a NOTIFY refusal or throw cannot cancel the already completed reference release", async () =>
{
  for (const throws of [false, true])
  {
    const manager = await makeManager(), parent = new NotifyHolder(), child = parent.child = new Child();
    parent.OnModified = () => { if (throws) throw new Error("notify failed"); return false; };
    assert.throws(() => manager.DestructItem({parent, member: "child", item: child}), throws ? /notify failed/ : /child/);
    assert.equal(parent.child, null);
    assert.equal(child.IsPendingDestruct(), true);
    assert.equal(manager._pendingCount, 1);
    manager.BeginClaimsWalk(); manager.EndClaimsWalk(); manager.ProcessPendingDeletes();
    assert.equal(child.IsDestructed(), true);
  }
});

class NotifyBoundary extends INotify
{
  child = null;
  _OnNotifyMember() { return true; }
}
meta.decorateField(NotifyBoundary, "child", type.object.ref(Child));
be.define({name: "DestructItemNotifyBoundary", inherit: [INotify], interfaces: [INotify],
  members: [[be.ATTR, "child", be.READWRITE | be.NOTIFY]], boundaries: ["child"]})(NotifyBoundary);

test("a scalar boundary ends before notification and notification failure restores nothing", async () =>
{
  const manager = await makeManager(), parent = new NotifyBoundary(), child = parent.child = new Child();
  const calls = [];
  child.OnDestruct = () => { calls.push("end"); };
  parent.OnModified = key =>
  {
    calls.push(key);
    assert.equal(parent.child, null);
    assert.equal(child.IsDestructed(), true);
    throw new Error("boundary notify failed");
  };
  assert.throws(() => manager.DestructItem({parent, member: "child", item: child}), /boundary notify failed/);
  assert.deepEqual(calls, ["end", "child"]);
  assert.equal(parent.child, null);
  assert.equal(child.IsDestructed(), true);
});

test("resource removal still notifies scalar and list holders without ending the resource", async () =>
{
  class Resource extends Child { static resourceHandlerMode = ResourceHandlerMode.RESOURCE; }
  const manager = await makeManager(), parent = new NotifyHolder(), resource = parent.child = new Resource();
  resource.OnDestruct = () => { throw new Error("resource ending is not the manager's"); };
  assert.equal(manager.DestructItem({parent, member: "child", item: resource}), true);
  assert.deepEqual(parent.changes, [["child", null]]);
  const boundary = new BoundaryOwner();
  boundary.roots.Append(resource);
  const observer = new IListNotify();
  let observed = null;
  observer.OnListModified = (_event, _key, _a, removed) => { observed = removed; };
  boundary.roots.SetNotify(observer);
  assert.equal(manager.DestructItem({parent: boundary, member: "roots", item: resource}), true);
  assert.equal(observed, resource);
  assert.equal(boundary.roots.GetSize(), 0);
  assert.equal(resource.__cjs, null);
  assert.equal(manager._pendingCount, 0);
});

test("direct FinalDelete removes a previously queued object once", async () =>
{
  const manager = await makeManager(), parent = new Holder(), child = parent.child = new Child();
  manager.DestructItem({parent, member: "child", item: child});
  assert.equal(manager.FinalDelete(child), true);
  assert.equal(child.IsDestructed(), true);
  assert.equal(manager._pendingCount, 0);
  assert.equal(manager.FinalDelete(child), false);
});

test("a queued object made indestructible is not reactivated by either drain", async () =>
{
  for (const method of ["ProcessPendingDeletes", "ProcessAllPendingDeletes"])
  {
    const manager = await makeManager(), parent = new Holder(), child = parent.child = new Child();
    manager.DestructItem({parent, member: "child", item: child});
    manager.SetIndestructible(child);
    manager.BeginClaimsWalk(); manager.EndClaimsWalk();
    manager[method]();
    assert.equal(child.__cjs.state, CjsBlueDesMan.State.INDESTRUCTIBLE);
    assert.equal(manager._pendingCount, 0);
  }
});

test("scalar DestructItem clears through the real setter without re-entering values conversion", async () =>
{
  const manager = await makeManager(), parent = new Holder(), child = parent.child = new Child();
  const mask = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;
  const row = ClassInfo.exposeToBlue(Holder).GetAllObjectMembers(mask).find(entry => entry.key === "child" && entry.index === -1);
  const variable = row.variable;
  const descriptor = Object.getOwnPropertyDescriptor(variable, "ConvertFromValues");
  const convert = variable.ConvertFromValues;
  let conversions = 0, stored = child;
  const writes = [];
  Object.defineProperty(parent, "child", {
    get: () => stored,
    set: value =>
    {
      writes.push([value, child.IsPendingDestruct()]);
      stored = value;
    }
  });
  variable.ConvertFromValues = function (...args)
  {
    conversions++;
    return convert.apply(this, args);
  };
  try
  {
    assert.equal(manager.DestructItem({ parent, member: "child", item: child }), true);
    assert.deepEqual(writes, [[null, false]]);
    assert.equal(parent.child, null);
    assert.equal(child.IsPendingDestruct(), true);
    assert.equal(manager._pendingCount, 1);
    assert.equal(conversions, 0, "direct removal must not call the higher-level values converter");
  }
  finally
  {
    if (descriptor) Object.defineProperty(variable, "ConvertFromValues", descriptor);
    else delete variable.ConvertFromValues;
  }
});

test("a throwing actual scalar setter preserves the child and prevents release and notification", async () =>
{
  const manager = await makeManager(), parent = new NotifyHolder(), child = parent.child = new Child();
  const failure = new Error("actual child setter failed"), writes = [];
  const initialState = child.__cjs;
  Object.defineProperty(parent, "child", {
    get: () => child,
    set: value =>
    {
      writes.push(value);
      throw failure;
    }
  });
  assert.throws(() => manager.DestructItem({ parent, member: "child", item: child }), error => error === failure);
  assert.deepEqual(writes, [null]);
  assert.equal(parent.child, child);
  assert.equal(child.__cjs, initialState);
  assert.equal(child.IsPendingDestruct(), false);
  assert.equal(child.IsDestructed(), false);
  assert.equal(manager._pendingCount, 0);
  assert.deepEqual(parent.changes, []);
});

test("skipNotify suppresses scalar notice after the real setter clears and release queues", async () =>
{
  const manager = await makeManager(), parent = new NotifyHolder(), child = parent.child = new Child();
  let stored = child;
  const writes = [];
  Object.defineProperty(parent, "child", {
    get: () => stored,
    set: value =>
    {
      writes.push([value, child.IsPendingDestruct()]);
      stored = value;
    }
  });
  assert.equal(manager.DestructItem({ parent, member: "child", item: child, skipNotify: true }), true);
  assert.deepEqual(writes, [[null, false]]);
  assert.equal(parent.child, null);
  assert.equal(child.IsPendingDestruct(), true);
  assert.equal(manager._pendingCount, 1);
  assert.deepEqual(parent.changes, []);
});

test("explicit skipNotify false retains standalone scalar notification", async () =>
{
  const manager = await makeManager(), parent = new NotifyHolder(), child = parent.child = new Child();
  assert.equal(manager.DestructItem({ parent, member: "child", item: child, skipNotify: false }), true);
  assert.deepEqual(parent.changes, [["child", null]]);
  assert.equal(child.IsPendingDestruct(), true);
});

test("skipNotify still ends a scalar boundary after clearing without notifying its holder", async () =>
{
  const manager = await makeManager(), parent = new NotifyBoundary(), child = parent.child = new Child();
  const calls = [];
  child.OnDestruct = () =>
  {
    assert.equal(parent.child, null);
    calls.push("end");
  };
  parent.OnModified = key =>
  {
    calls.push(key);
    return true;
  };
  assert.equal(manager.DestructItem({ parent, member: "child", item: child, skipNotify: true }), true);
  assert.equal(parent.child, null);
  assert.equal(child.IsDestructed(), true);
  assert.equal(manager._pendingCount, 0);
  assert.deepEqual(calls, ["end"]);
});

for (const throws of [false, true])
{
  test(`skipNotify does not invoke a scalar notifier that would ${throws ? "throw" : "refuse"}`, async () =>
  {
    const manager = await makeManager(), parent = new NotifyHolder(), child = parent.child = new Child();
    let notices = 0;
    parent.OnModified = () =>
    {
      notices++;
      if (throws) throw new Error("suppressed scalar notice");
      return false;
    };
    assert.equal(manager.DestructItem({ parent, member: "child", item: child, skipNotify: true }), true);
    assert.equal(parent.child, null);
    assert.equal(child.IsPendingDestruct(), true);
    assert.equal(manager._pendingCount, 1);
    assert.equal(notices, 0);
  });
}

for (const throws of [false, true])
{
  test(`skipNotify keeps the native list notification ${throws ? "and a throwing observer leaves before the release" : "and the release"}`, async () =>
  {
    const manager = await makeManager(), parent = new Holder(), child = new Child();
    parent.list.Append(child);
    const observer = new IListNotify(), calls = [], failure = new Error("native list notice");
    observer.OnListModified = (_event, _key, _a, removed) =>
    {
      calls.push([removed, parent.list.GetSize(), child.IsPendingDestruct()]);
      if (throws) throw failure;
    };
    parent.list.SetNotify(observer);
    const remove = () => manager.DestructItem({ parent, member: "list", item: child, skipNotify: true });
    if (throws) assert.throws(remove, error => error === failure);
    else assert.equal(remove(), true);
    assert.deepEqual(calls, [[child, 0, false]]);
    assert.equal(parent.list.GetSize(), 0);
    assert.equal(child.IsPendingDestruct(), !throws);
    assert.equal(manager._pendingCount, throws ? 0 : 1);
  });
}

test("skipNotify cannot bypass a throwing actual scalar setter", async () =>
{
  const manager = await makeManager(), parent = new NotifyHolder(), child = parent.child = new Child();
  const failure = new Error("setter still fails"), writes = [], initialState = child.__cjs;
  Object.defineProperty(parent, "child", {
    get: () => child,
    set: value =>
    {
      writes.push(value);
      throw failure;
    }
  });
  assert.throws(() => manager.DestructItem({ parent, member: "child", item: child, skipNotify: true }), error => error === failure);
  assert.deepEqual(writes, [null]);
  assert.equal(parent.child, child);
  assert.equal(child.__cjs, initialState);
  assert.equal(manager._pendingCount, 0);
  assert.deepEqual(parent.changes, []);
});

test("skipNotify suppresses resource holder notice without queueing or ending the resource", async () =>
{
  class Resource extends Child
  {
    static resourceHandlerMode = ResourceHandlerMode.RESOURCE;
  }
  const manager = await makeManager(), parent = new NotifyHolder(), child = parent.child = new Resource();
  child.OnDestruct = () =>
  {
    throw new Error("resource ending is not the manager's");
  };
  assert.equal(manager.DestructItem({ parent, member: "child", item: child, skipNotify: true }), true);
  assert.equal(parent.child, null);
  assert.equal(child.__cjs, null);
  assert.equal(manager._pendingCount, 0);
  assert.deepEqual(parent.changes, []);
});

class IndexedDestructHolder extends INotify
{
  slots = [null, null];
  notices = [];

  _OnNotifyMember(key)
  {
    this.notices.push([key, this.slots[0], this.slots[1]]);
    return true;
  }
}
meta.decorateField(IndexedDestructHolder, "slots", type.object.ref.array(Child, 2));
be.define({name: "IndexedDestructHolder", inherit: [INotify], interfaces: [INotify], members: [
  [be.ATTR_INDEX, "first", be.READWRITE | be.PERSIST | be.NOTIFY, 0, "slots"],
  [be.ATTR_INDEX, "second", be.READWRITE | be.PERSIST, 1, "slots"]
]})(IndexedDestructHolder);

function indexedRows(Type)
{
  const mask = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;
  return ClassInfo.exposeToBlue(Type).GetAllObjectMembers(mask).filter(row => row.key === "slots");
}

test("fixed pointer exposure rows retain element identity and distinct NOTIFY flags", () =>
{
  assert.deepEqual(indexedRows(IndexedDestructHolder).map(row =>
    [row.key, row.index, row.slot, row.collection, row.edgeKind, row.notify]), [
    ["slots", 0, 0, null, "ref", true],
    ["slots", 1, 1, null, "ref", false]
  ]);
});

test("indexed removal uses the actual element setter without splicing or replacing its owner storage", async () =>
{
  const manager = await makeManager(), parent = new IndexedDestructHolder(), child = new Child(), sibling = new Child();
  const storage = parent.slots, writes = [];
  let stored = child;
  storage[1] = sibling;
  Object.defineProperty(storage, "0", {
    configurable: true,
    get: () => stored,
    set: value =>
    {
      writes.push([value, child.IsPendingDestruct()]);
      stored = value;
    }
  });
  assert.equal(manager.DestructItem({parent, member: "slots", item: child, index: 0, skipNotify: true}), true);
  assert.deepEqual(writes, [[null, false]]);
  assert.equal(parent.slots, storage);
  assert.equal(storage.length, 2);
  assert.equal(storage[0], null);
  assert.equal(storage[1], sibling);
  assert.equal(child.IsPendingDestruct(), true);
  assert.equal(sibling.IsPendingDestruct(), false);
  assert.equal(manager._pendingCount, 1);
  assert.deepEqual(parent.notices, []);
});

test("indexed standalone scalar removal notifies the owning object with its JavaScript member key", async () =>
{
  const manager = await makeManager(), parent = new IndexedDestructHolder();
  const child = parent.slots[0] = new Child(), sibling = parent.slots[1] = new Child();
  assert.equal(manager.DestructItem({parent, member: "slots", item: child, index: 0}), true);
  assert.deepEqual(parent.notices, [["slots", null, sibling]]);
  assert.equal(child.IsPendingDestruct(), true);
  assert.equal(parent.slots.length, 2);
});

test("indexed removal selects the exact second row instead of another row's NOTIFY flag", async () =>
{
  const manager = await makeManager(), parent = new IndexedDestructHolder();
  const sibling = parent.slots[0] = new Child(), child = parent.slots[1] = new Child();
  assert.equal(manager.DestructItem({parent, member: "slots", item: child, index: 1}), true);
  assert.deepEqual(parent.slots, [sibling, null]);
  assert.deepEqual(parent.notices, []);
  assert.equal(child.IsPendingDestruct(), true);
});

test("a declared fixed index holding another child refuses without searching another element", async () =>
{
  const manager = await makeManager(), parent = new IndexedDestructHolder();
  const child = parent.slots[0] = new Child(), other = parent.slots[1] = new Child();
  assert.throws(() => manager.DestructItem({parent, member: "slots", item: child, index: 1}), RangeError);
  assert.deepEqual(parent.slots, [child, other]);
  assert.equal(child.IsPendingDestruct(), false);
  assert.equal(other.IsPendingDestruct(), false);
  assert.equal(manager._pendingCount, 0);
  assert.deepEqual(parent.notices, []);
});

test("an undeclared fixed index refuses without clearing a declared child", async () =>
{
  const manager = await makeManager(), parent = new IndexedDestructHolder();
  const child = parent.slots[0] = new Child();
  assert.throws(() => manager.DestructItem({parent, member: "slots", item: child, index: 2}));
  assert.deepEqual(parent.slots, [child, null]);
  assert.equal(child.IsPendingDestruct(), false);
  assert.equal(manager._pendingCount, 0);
  assert.deepEqual(parent.notices, []);
});

class IndexedBorrowedHolder extends IRoot
{
  slots = [null];
}
meta.decorateField(IndexedBorrowedHolder, "slots", type.object.ref.array(Child, 1));
be.define({name: "IndexedBorrowedHolder", inherit: [IRoot], notOwned: ["slots"],
  members: [[be.ATTR_INDEX, "first", be.PERSIST, 0, "slots"]]})(IndexedBorrowedHolder);

test("indexed removal preserves the declared row's borrowed ownership", async () =>
{
  const manager = await makeManager(), parent = new IndexedBorrowedHolder(), child = parent.slots[0] = new Child();
  assert.equal(indexedRows(IndexedBorrowedHolder)[0].notOwned, true);
  assert.equal(manager.DestructItem({parent, member: "slots", item: child, index: 0}), true);
  assert.deepEqual(parent.slots, [null]);
  assert.equal(child.IsPendingDestruct(), false);
  assert.equal(child.IsDestructed(), false);
  assert.equal(manager._pendingCount, 0);
});

class IndexedWeakHolder extends IRoot
{
  slots = [null];
}
meta.decorateField(IndexedWeakHolder, "slots", type.object.weak.array(Child, 1));
be.define({name: "IndexedWeakHolder", inherit: [IRoot], members: [[be.ATTR_INDEX, "first", be.PERSIST, 0, "slots"]]})(IndexedWeakHolder);

test("indexed removal preserves the declared row's weak ownership", async () =>
{
  const manager = await makeManager(), parent = new IndexedWeakHolder(), child = parent.slots[0] = new Child();
  assert.equal(indexedRows(IndexedWeakHolder)[0].edgeKind, "weak");
  assert.equal(manager.DestructItem({parent, member: "slots", item: child, index: 0}), true);
  assert.deepEqual(parent.slots, [null]);
  assert.equal(child.IsPendingDestruct(), false);
  assert.equal(manager._pendingCount, 0);
});

test("an indexed resource link clears without ending or queueing its target", async () =>
{
  class IndexedResource extends Child
  {
    static resourceHandlerMode = ResourceHandlerMode.RESOURCE;
  }
  const manager = await makeManager(), parent = new IndexedDestructHolder(), child = parent.slots[0] = new IndexedResource();
  child.OnDestruct = () =>
  {
    throw new Error("resource must not end");
  };
  assert.equal(manager.DestructItem({parent, member: "slots", item: child, index: 0, skipNotify: true}), true);
  assert.deepEqual(parent.slots, [null, null]);
  assert.equal(child.__cjs, null);
  assert.equal(manager._pendingCount, 0);
  assert.deepEqual(parent.notices, []);
});

test("indexed release retains the supplied claims boundary and exact removal options", async () =>
{
  const manager = await makeManager(), parent = new IndexedDestructHolder(), child = parent.slots[0] = new Child();
  const boundary = new ClaimsScope(), options = {parent, member: "slots", item: child, index: 0, boundary, skipNotify: true};
  assert.equal(manager.DestructItem(options), true);
  assert.equal(parent.slots[0], null);
  assert.equal(manager._pendingCount, 1);
  assert.equal(manager._pending.find(Boolean).boundary, boundary);
  assert.equal(manager._pending.find(Boolean).options, options);
});

test("the existing schema still refuses a boundaries flag on fixed ref-array storage", () =>
{
  class RefusedIndexedBoundary extends IRoot
  {
    slots = [null];
  }
  meta.decorateField(RefusedIndexedBoundary, "slots", type.object.ref.array(Child, 1));
  assert.throws(() => be.define({name: "RefusedIndexedBoundary", inherit: [IRoot], boundaries: ["slots"],
    members: [[be.ATTR_INDEX, "first", be.PERSIST, 0, "slots"]]})(RefusedIndexedBoundary),
  /boundaries requires an own object BlueList or ref member/);
});
