import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { meta, type } from "../../npm/dist/blue/exposure/index.js";
import { ICjsGraphRoot } from "../../npm/dist/blue/exposure/graph/ICjsGraphRoot.js";
import { CjsBlueDesMan } from "../../npm/dist/blue/exposure/CjsBlueDesMan.js";
import { IRoot, BlueList } from "../../npm/dist/blue/index.js";
import { be } from "../../npm/dist/blue/exposure/index.js";
import { blue } from "../../npm/dist/blue/blue.js";
import { CjsBlueResManNotify } from "../../npm/dist/blue/resman/CjsBlueResManNotify.js";
import { BlueAsyncRes } from "../../npm/dist/blue/resman/BlueAsyncRes.js";
import { BlueWeakHelper } from "../../npm/dist/blue/exposure/BlueWeakHelper.js";
import { BlueWrapper } from "../../npm/dist/blue/exposure/BlueWrapper.js";
import { BlueStructureList } from "../../npm/dist/blue/exposure/BlueStructureList.js";
import { BeClasses } from "../../npm/dist/blue/exposure/registry.js";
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

const calls = [];
class DeleteLeaf extends ICjsGraphRoot
{
  label = "";
  _Destructor() { calls.push(this.label); }
}
meta.define({ name: "DesManDeleteLeaf" })(DeleteLeaf);
function leaf(label) { const value = new DeleteLeaf(); value.label = label; return value; }

class DeleteBase extends ICjsGraphRoot
{
  baseMember = leaf("base member");
  _Destructor() { calls.push("base body"); assert.ok(this.baseMember); }
}
meta.decorateField(DeleteBase, "baseMember", type.object.embed(DeleteLeaf));
meta.define({ name: "DesManDeleteBase" })(DeleteBase);
class DeleteOwner extends DeleteBase
{
  first = leaf("first member");
  second = leaf("second member");
  _Destructor() { calls.push("owner body"); assert.ok(this.first && this.second); }
}
meta.decorateField(DeleteOwner, "first", type.object.embed(DeleteLeaf));
meta.decorateField(DeleteOwner, "second", type.object.embed(DeleteLeaf));
meta.define({ name: "DesManDeleteOwner", members: [
  [meta.ATTR, "second", meta.READWRITE], [meta.ATTR, "first", meta.READWRITE]
] })(DeleteOwner);

test("FinalDelete interleaves each body and reverse own embedded members before its base", () =>
{
  calls.length = 0;
  const manager = asDoor(new CjsBlueDesMan()), owner = new DeleteOwner();
  manager.FinalDelete(owner);
  assert.deepEqual(calls, ["owner body", "second member", "first member", "base body", "base member"]);
  assert.equal(owner.IsDestructed(), true);
  manager.FinalDelete(owner);
  assert.equal(calls.length, 5);
});

class ReferenceOwner extends ICjsGraphRoot
{
  owned = null;
  borrowed = null;
}
meta.decorateField(ReferenceOwner, "owned", type.object.ref(DeleteLeaf));
meta.decorateField(ReferenceOwner, "borrowed", type.object.ref(DeleteLeaf));
meta.define({ name: "DesManReferenceOwner", notOwned: ["borrowed"] })(ReferenceOwner);
test("member release queues an ordinary owned reference and never ends a borrowed target", () =>
{
  const manager = asDoor(new CjsBlueDesMan()), owner = new ReferenceOwner();
  const held = owner.owned = leaf("held"), borrowed = owner.borrowed = leaf("borrowed");
  manager.FinalDelete(owner);
  assert.equal(owner.owned, null);
  assert.equal(held.IsPendingDestruct(), true);
  assert.equal(held.IsDestructed(), false);
  assert.equal(borrowed.IsPendingDestruct(), false);
  assert.equal(borrowed.IsDestructed(), false);
  manager.Claim(held);
  manager.BeginClaimsWalk(); manager.EndClaimsWalk(); manager.ProcessPendingDeletes();
  assert.equal(held.IsDestructed(), false);
});

class OwnedValue { _Destructor() { calls.push("owned value"); } }
meta.define({ name: "DesManOwnedValue" })(OwnedValue);
test("FinalDelete also ends a registered non-root value once without adding root state", () =>
{
  calls.length = 0;
  const manager = asDoor(new CjsBlueDesMan()), value = new OwnedValue();
  manager.FinalDelete(value); manager.FinalDelete(value);
  assert.deepEqual(calls, ["owned value"]);
  assert.equal(Object.hasOwn(value, "__cjs"), false);
});

// Its _Destructor makes its ending not empty, so a release waits for claims.
class ListedChild extends IRoot { _Destructor() {} }
be.define({ name: "DesManListedChild" })(ListedChild);
class ListOwner extends ICjsGraphRoot { children = new BlueList(); constructor() { super(); bindListMember(this.children, ListOwner, "children"); } }
meta.decorateField(ListOwner, "children", type.list(IRoot));
meta.define({ name: "DesManListOwner" })(ListOwner);
test("ending a BlueList preserves its release targets before the native clear", () =>
{
  const manager = asDoor(new CjsBlueDesMan()), owner = new ListOwner(), child = new ListedChild();
  const list = owner.children;
  list.Append(child);
  manager.FinalDelete(owner);
  assert.equal(list.GetSize(), 0);
  assert.equal(list.IsDestructed(), true);
  assert.equal(child.IsPendingDestruct(), true);
  assert.equal(child.IsDestructed(), false);
  assert.equal(owner.children, null);
});

class DerivedList extends BlueList
{
  added = null;
  _itemType = IRoot;
  _Destructor() { this.Append(this.added); }
}
be.define({ name: "DesManDerivedList", inherit: [BlueList] })(DerivedList);
test("BlueList releases the storage left by its derived destructor", () =>
{
  const manager = asDoor(new CjsBlueDesMan()), list = new DerivedList();
  list.added = new ListedChild();
  manager.FinalDelete(list);
  assert.equal(list.GetSize(), 0);
  assert.equal(list.added.IsPendingDestruct(), true);
});

class StructureItem
{
  value = 0;
  _Destructor() { calls.push(`structure ${this.value}`); }
}
meta.decorateField(StructureItem, "value", meta.struct.FLOAT32_1(0));
meta.struct.define({ size: 4 })(StructureItem);
meta.define({ name: "DesManStructureItem" })(StructureItem);
class StructureOwner extends IRoot { rows = new BlueStructureList(StructureItem); }
meta.decorateField(StructureOwner, "rows", type.structList("DesManStructureItem"));
be.define({ name: "DesManStructureOwner" })(StructureOwner);
test("ending a structure list destroys its by-value records without removal notifications", () =>
{
  calls.length = 0;
  const owner = new StructureOwner(), list = owner.rows, manager = asDoor(new CjsBlueDesMan());
  const first = new StructureItem(), second = new StructureItem();
  first.value = 1; second.value = 2;
  list.Append(first); list.Append(second);
  list.SetNotify({ OnStructureListModified() { assert.fail("native vector destruction is silent"); } });
  assert.equal(manager.FinalDelete(owner), true);
  assert.equal(list.GetSize(), 0);
  assert.deepEqual(calls.slice().sort(), ["structure 1", "structure 2"]);
  assert.equal(list.IsDestructed(), true);
  assert.equal(owner.rows, null);
  assert.equal(manager.FinalDelete(list), false);
  assert.equal(calls.length, 2);
});

class VectorOwner extends ICjsGraphRoot { refs = []; embeds = []; }
meta.decorateField(VectorOwner, "refs", type.object.ref.array(DeleteLeaf));
meta.decorateField(VectorOwner, "embeds", type.object.embed.array(DeleteLeaf));
meta.define({ name: "DesManVectorOwner" })(VectorOwner);
test("native vector members release pointers but end embedded elements", () =>
{
  const manager = asDoor(new CjsBlueDesMan()), owner = new VectorOwner();
  const ref = leaf("vector ref"), embed = leaf("vector embed");
  owner.refs.push(ref); owner.embeds.push(embed);
  manager.FinalDelete(owner);
  assert.equal(ref.IsPendingDestruct(), true);
  assert.equal(ref.IsDestructed(), false);
  assert.equal(embed.IsDestructed(), true);
  assert.equal(owner.refs.length, 0);
  assert.equal(owner.embeds.length, 0);
});

test("ending leaves resource notification links to their owners and the registry", t =>
{
  const previous = blue.resMan;
  t.after(() => { blue.resMan = previous; });
  const service = { activityTime: 1 };
  service.notify = new CjsBlueResManNotify(service);
  blue.resMan = service;
  const owner = leaf("resource owner"), other = leaf("other owner");
  class Resource extends BlueAsyncRes
  {
    IsPrepared() { return false; }
  }
  meta.define({ name: "DesManResource" })(Resource);
  const resource = new Resource();
  service.notify.Add(owner, resource); service.notify.Add(other, resource);
  const manager = asDoor(new CjsBlueDesMan());
  manager.FinalDelete(owner);
  assert.equal(service.notify.GetByOwner(owner).length, 1, "the manager never reaches into resMan");
  assert.equal(service.notify.GetByOwner(other).length, 1);
  assert.equal(manager.FinalDelete(resource), false);
  assert.equal(resource.IsDestructed(), false);
});

test("the final release notifies weak holders and invalidates the existing Blue wrapper", () =>
{
  const owner = new ListedChild(), manager = asDoor(new CjsBlueDesMan());
  const wrapper = BlueWrapper.create(owner);
  let observed = null;
  owner.__cjs.weak = new BlueWeakHelper();
  owner.__cjs.weak.WeakRefRegister({ WeakRefNotify(value) { observed = value; } });
  manager.FinalDelete(owner);
  assert.equal(observed, owner);
  assert.equal(wrapper.obj, null);
  assert.equal(owner.__cjs.weak, null);
  assert.equal(owner.__cjs.wrapper, null);
});
