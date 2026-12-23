import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { fieldDecorator } from "../../npm/dist/blue/exposure/type.js";
import { meta, type, be } from "../../npm/dist/blue/exposure/index.js";
import { BlueClasses } from "../../npm/dist/blue/exposure/BlueClasses.js";
import { CjsBlueTraversal } from "../../npm/dist/blue/services/CjsBlueTraversal.js";
import { CjsBlueTraversalPlan } from "../../npm/dist/blue/services/CjsBlueTraversalPlan.js";
import { blue } from "../../npm/dist/blue/index.js";
import { BlueAsyncRes } from "../../npm/dist/blue/resman/BlueAsyncRes.js";

const ALL = ClassInfo.RowMask.BLUE | ClassInfo.RowMask.BLUE_IMPOSTER | ClassInfo.RowMask.CJS;
let sequence = 0;
const unique = name => `NotOwned${name}${++sequence}`;
const rows = Class => ClassInfo.exposeToBlue(Class).GetAllObjectMembers(ALL);

test("notOwned marks ref and ref-array rows without changing their native variable", () =>
{
  class Holder extends IRoot { target = null; other = null; items = []; }
  meta.decorateField(Holder, "target", type.object.ref("IRoot"));
  meta.decorateField(Holder, "other", type.object.ref("IRoot"));
  meta.decorateField(Holder, "items", type.object.ref.array("IRoot"));
  be.define({ name: unique("Holder"), notOwned: ["target", "items"], members: [
    [be.ATTR, "alias", be.PERSIST, "target"], [be.ATTR, "target", be.PERSIST],
    [be.ATTR, "other", be.PERSIST], [be.ATTR, "items", be.PERSIST]
  ] })(Holder);
  const entries = rows(Holder), own = entries.find(row => row.key === "other");
  for (const entry of entries.filter(row => row.key === "target"))
  {
    assert.equal(entry.notOwned, true);
    assert.equal(entry.edgeKind, "ref");
    assert.equal(entry.type, own.type);
    assert.equal(entry.variable, own.variable);
    assert.equal(VarEntry.typeNameOf(entry), "rootRef");
  }
  assert.equal(own.notOwned, undefined);
  const array = entries.find(row => row.key === "items");
  assert.equal(array.notOwned, true);
  assert.equal(array.edgeKind, "ref");
  assert.equal(array.collection, "array");
  assert.equal(array.item.variable, own.variable);
});

test("inherited/remapped rows keep ownership, and an own typed redeclaration supplies its own facts", () =>
{
  class Base extends IRoot { target = null; }
  meta.decorateField(Base, "target", type.object.ref("IRoot"));
  be.define({ name: unique("Base"), notOwned: ["target"], members: [[be.ATTR, "target", be.PERSIST]] })(Base);
  class Derived extends Base {}
  be.define({ name: unique("Derived"), chainTo: Base })(Derived);
  assert.equal(rows(Derived).find(row => row.key === "target").notOwned, true);
  class Remapped extends Base {}
  be.define({ name: unique("Remapped"), chainTo: Base, members: [[be.ATTR, "alias", be.PERSIST, "target"]] })(Remapped);
  assert.equal(rows(Remapped).find(row => row.name === "alias").notOwned, true);
  class Redeclared extends Base {}
  meta.decorateField(Redeclared, "target", type.object.ref("IRoot"));
  be.define({ name: unique("Redeclared"), chainTo: Base, members: [[be.ATTR, "target", be.PERSIST]] })(Redeclared);
  assert.equal(rows(Redeclared).find(row => row.name === "target").notOwned, undefined);
  assert.equal(rows(Base).find(row => row.name === "target").notOwned, true, "the base's row is not mutated");
  class NoOwnRow extends Base {}
  assert.throws(() => be.define({ name: unique("NoOwnRow"), chainTo: Base, notOwned: [ "target" ] })(NoOwnRow), /own ref/);
});

test("resource collection skips notOwned and weak resource holders while retaining owned resources", () =>
{
  class Resource extends BlueAsyncRes {}
  be.define({ name: unique("Resource") })(Resource);
  class Holder extends IRoot { owned = null; borrowed = null; weak = null; items = []; }
  meta.decorateField(Holder, "owned", type.object.ref(Resource));
  meta.decorateField(Holder, "borrowed", type.object.ref(Resource));
  meta.decorateField(Holder, "weak", type.object.weak(Resource));
  meta.decorateField(Holder, "items", type.object.ref.array(Resource));
  be.define({ name: unique("ResourceHolder"), notOwned: [ "borrowed", "items" ] })(Holder);
  const holder = new Holder();
  holder.owned = new Resource(); holder.borrowed = new Resource(); holder.weak = new Resource(); holder.items.push(new Resource());
  assert.deepEqual(blue.traversal.GetResources(holder, []), [ holder.owned ]);
});

test("retired type-level ownership is rejected instead of silently becoming owned", () =>
{
  assert.equal(type.object.ref.weak, undefined);
  class Holder { target = null; }
  assert.throws(() => meta.decorateField(Holder, "target", fieldDecorator("type", { kind: "rootRef", owned: false })), /notOwned/);
});

test("registration rejects absent, non-ref and malformed notOwned declarations", () =>
{
  for (const decorate of [type.float32, type.object.embed("IRoot"), type.object.weak("IRoot"), type.object.weak.array("IRoot"), type.list("IRoot")])
  {
    class Invalid { target = null; }
    meta.decorateField(Invalid, "target", decorate);
    assert.throws(() => meta.define({ name: unique("Invalid"), notOwned: ["target"] })(Invalid), /notOwned/);
    assert.equal(ClassInfo.getData(Invalid), null, "failed define leaves no registered record");
  }
  for (const notOwned of [["missing"], ["target", "target"], [4], null, "target"])
  {
    class Invalid { target = null; }
    meta.decorateField(Invalid, "target", type.object.ref("IRoot"));
    assert.throws(() => meta.define({ name: unique("InvalidNames"), notOwned })(Invalid), /notOwned/);
  }
});

test("Carbon enumeration sees ref targets while our recursive walks skip non-owned and true-weak members", () =>
{
  class Leaf extends IRoot {}
  be.define({ name: unique("Leaf") })(Leaf);
  class Root extends IRoot { owned = null; borrowed = null; weak = null; borrowedItems = []; }
  meta.decorateField(Root, "owned", type.object.ref(Leaf));
  meta.decorateField(Root, "borrowed", type.object.ref(Leaf));
  meta.decorateField(Root, "weak", type.object.weak(Leaf));
  meta.decorateField(Root, "borrowedItems", type.object.ref.array(Leaf));
  be.define({ name: unique("Root"), notOwned: ["borrowed", "borrowedItems"], members: [
    [be.ATTR, "owned", be.PERSIST], [be.ATTR, "borrowed", be.PERSIST],
    [be.ATTR, "weak", be.PERSIST], [be.ATTR, "borrowedItems", be.PERSIST]
  ] })(Root);
  const root = new Root();
  root.owned = new Leaf(); root.borrowed = new Leaf(); root.weak = new Leaf(); root.borrowedItems.push(new Leaf());
  const enumerated = [];
  BlueClasses.EnumerateChildren(root, child => enumerated.push(child), child => enumerated.push(child), () => {}, () => true);
  assert.ok(enumerated.includes(root.borrowed));
  assert.ok(!enumerated.includes(root.weak));
  const visited = [];
  const nativeRows = rows(Root);
  assert.ok(nativeRows.some(row => row.key === "borrowed" && row.type === nativeRows.find(row => row.key === "owned").type));
  const plan = new CjsBlueTraversalPlan({ mask: ALL, edges: ["embed", "ref", "weak"], match: () => true, visit: child => visited.push(child) });
  new CjsBlueTraversal().Walk(root, plan);
  assert.deepEqual(visited, [root, root.owned]);
});
