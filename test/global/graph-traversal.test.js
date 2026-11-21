import { EDITFLAGS } from "../../src/global/consts/blue.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph } from "../../src/global/graph/index.js";
import { meta, type } from "../../src/blue/schema/index.js";

test("typed edges require exact class or interface membership while unconstrained edges retain registered objects", () =>
{
  class Base {}
  class NativeOnly extends Base {}
  class Mapped {}
  class Root { child = null; }
  class AnyRoot { child = null; }
  meta.define({ name: "WalkAdmissionBase" })(Base);
  meta.define({ name: "WalkAdmissionNative" })(NativeOnly);
  meta.define({ name: "WalkAdmissionMapped", interfaces: [ Base ] })(Mapped);
  meta.decorateField(Root, "child", type.object.ref("WalkAdmissionBase"));
  meta.define({ name: "WalkAdmissionRoot", members: [ [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ] ] })(Root);
  meta.decorateField(AnyRoot, "child", type.object.ref());
  meta.define({ name: "WalkAdmissionAnyRoot", members: [ [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ] ] })(AnyRoot);
  const root = new Root();
  root.child = new NativeOnly();
  assert.equal(CjsGraph.cast(root.child, Base), root.child);
  assert.throws(() => CjsGraph.traverse(root, () => {}), /not assignable/);
  root.child = new Mapped();
  assert.equal(CjsGraph.cast(root.child, Base), null);
  assert.equal(CjsGraph.traverse(root, () => {}), 2);
  const any = new AnyRoot();
  any.child = new NativeOnly();
  assert.equal(CjsGraph.traverse(any, () => {}), 2);
  any.child = {};
  assert.throws(() => CjsGraph.traverse(any, () => {}), /no declared type for a plain object/);
});


test("exact declared records without an IID admit constructor, name and union targets", () =>
{
  class Record {}
  class Other {}
  class Derived extends Record {}
  meta.define({ name: "WalkUnexposedRecord" })(Record);
  meta.define({ name: "WalkOtherRecord" })(Other);
  meta.define({ name: "WalkUnexposedDerived" })(Derived);
  // The member's class as a constructor, as its name, and in a union.
  for (const [ index, target ] of [ Record, "WalkUnexposedRecord", [ Other, Record ] ].entries())
  {
    class Holder { child = null; }
    meta.decorateField(Holder, "child", type.object.embed(target));
    meta.define({ name: "WalkExactRecordRoot" + index, members: [ [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ] ] })(Holder);
    const root = new Holder();
    root.child = new Record();
    assert.equal(CjsGraph.traverse(root, () => {}), 2);
    root.child = new Derived();
    assert.equal(CjsGraph.cast(root.child, Record), root.child);
    assert.throws(() => CjsGraph.traverse(root, () => {}), /not assignable/);
  }
  assert.equal(CjsGraph.getClassInfo(Record).compiled.interfaces.size, 0, "admission does not invent an IID");
});


test("declared traversal preserves DFS order, shares and cycles without reading undeclared values", () =>
{
  class Node { child = null; links = []; observer = null; }
  meta.decorateField(Node, "child", type.object.embed());
  meta.decorateField(Node, "links", type.list("rootRef"));
  meta.decorateField(Node, "observer", type.object.weak());
  meta.decorateField(Node, "leaf", type.float32);
  meta.define({
    name: "WalkNode",
    members: [
      [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "links", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "observer", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "leaf", meta.READWRITE | meta.PERSIST ]
    ]
  })(Node);
  const root = new Node(), child = new Node(), shared = new Node(), weak = new Node();
  Object.assign(root, { child, links: [shared, child, null], observer: weak });
  Object.assign(child, { child: null, links: [shared, root] });
  Object.assign(shared, { links: [] });
  Object.assign(weak, { links: [] });
  Object.defineProperty(root, "undeclared", { get() { throw new Error("must not scan"); } });
  Object.defineProperty(root, "leaf", { get() { throw new Error("must not read leaves"); } });
  root.constructor = "an authored property";
  Object.seal(root);

  const visited = [];
  assert.equal(CjsGraph.traverse(root, object => { visited.push(object); }), 3);
  assert.deepEqual(visited, [root, child, shared]);
  assert.equal(Object.hasOwn(root, "__cjs"), false);
  visited.length = 0;
  CjsGraph.traverse(root, object => { visited.push(object); }, { edges: ["embed", "ref", "weak"] });
  assert.deepEqual(visited, [root, child, shared, weak]);
});

test("filtering precedes inherited name and edge selection without grouping order changes", () =>
{
  class Base {}
  class Derived extends Base {}
  class Leaf {}
  meta.define({ name: "WalkLeaf" })(Leaf);
  meta.decorateField(Base, "baseX", type.object.embed());
  meta.decorateField(Base, "baseShadow", type.object.embed());
  meta.define({
    name: "WalkBase",
    members: [
      [ meta.ATTR, "x", meta.READWRITE | meta.PERSIST, "baseX" ],
      [ meta.ATTR, "shadow", meta.READWRITE | meta.PERSIST, "baseShadow" ]
    ]
  })(Base);
  meta.decorateField(Derived, "hiddenX", type.object.embed());
  meta.decorateField(Derived, "y", type.object.embed());
  meta.decorateField(Derived, "shadow", type.float32);
  meta.define({
    name: "WalkDerived",
    chainTo: Base,
    members: [
      [ meta.ATTR, "x", meta.HIDDEN, "hiddenX" ],
      [ meta.ATTR, "y", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "shadow", meta.READWRITE | meta.PERSIST ]
    ]
  })(Derived);
  const root = new Derived();
  root.y = new Leaf();
  root.baseX = new Leaf();
  Object.defineProperty(root, "hiddenX", { get() { throw new Error("hidden"); } });
  Object.defineProperty(root, "baseShadow", { get() { throw new Error("shadowed by leaf"); } });
  const visited = [];
  CjsGraph.traverse(root, object => { visited.push(object); }, { acceptMember: member => (member.flags & EDITFLAGS.HIDDEN) === 0 });
  assert.deepEqual(visited, [root, root.y, root.baseX]);
});

test("explicit struct type, indexed storage and dynamic derived classes resolve declared edges", () =>
{
  class Container {}
  class Struct {}
  class Base {}
  class Derived extends Base {}
  meta.decorateField(Container, "slots", type.object.embed.array("WalkStruct"));
  meta.define({
    name: "WalkContainer",
    members: [
      [ meta.ATTR_INDEX, "part", meta.READWRITE | meta.PERSIST, 1, "slots" ]
    ]
  })(Container);
  meta.decorateField(Struct, "child", type.object.ref("WalkTypedBase"));
  meta.define({
    name: "WalkStruct",
    members: [
      [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ]
    ]
  })(Struct);
  meta.define({ name: "WalkTypedBase" })(Base);
  meta.define({ name: "WalkTypedDerived", chainTo: Base })(Derived);
  const child = new Derived(), struct = { child }, root = new Container();
  root.slots = [42, struct];
  const classes = [];
  CjsGraph.traverse(root, (object, info) => { classes.push(info.classId); });
  assert.deepEqual(classes, ["WalkContainer", "WalkStruct", "WalkTypedDerived"]);
});

test("nested walks revisit finished outer nodes without overwriting outer pass marks", () =>
{
  class Node { child = null; children = []; }
  meta.decorateField(Node, "children", type.list("rootRef"));
  meta.define({
    name: "WalkNested",
    members: [
      [ meta.ATTR, "children", meta.READWRITE | meta.PERSIST ]
    ]
  })(Node);
  const root = new Node(), a = new Node(), b = new Node();
  root.children = [a, b, a];
  a.children = [];
  b.children = [root, a];
  const outer = [], inner = [];
  CjsGraph.traverse(root, object =>
  {
    outer.push(object);
    if (object === b) CjsGraph.traverse(root, nested => { inner.push(nested); });
  });
  assert.deepEqual(outer, [root, a, b]);
  assert.deepEqual(inner, [root, a, b]);
  assert.equal(CjsGraph._traversalDepth, 0);
});

test("failure and pruning release reusable state and subsequent calls remain independent", () =>
{
  class Node { child = null; children = []; }
  meta.decorateField(Node, "child", type.object.ref());
  meta.define({
    name: "WalkFailure",
    members: [
      [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ]
    ]
  })(Node);
  const root = new Node();
  root.child = new Node();
  const failure = new Error("visitor failure");
  assert.throws(() => CjsGraph.traverse(root, object =>
  {
    if (object === root.child) throw failure;
  }), error => error === failure);
  assert.equal(CjsGraph.traverse(root, () => false), 1);
  assert.equal(CjsGraph.traverse(root, () => {}), 2);
  assert.equal(CjsGraph._traversalDepth, 0);
  // An idle depth keeps its member lists, which hold class records, and no graph object.
  for (const state of CjsGraph._traversals)
  {
    for (const info of state.classes.keys()) assert.equal(info, CjsGraph.getClassInfo(info.ctor));
    for (const frame of state.frames)
    {
      assert.equal(frame.object, null);
      assert.equal(frame.items, null);
      assert.equal(frame.members, null);
      assert.equal(frame.type, null);
      assert.equal(frame.parent, null);
      assert.equal(frame.member, null);
      assert.ok(frame.copied.every(item => item === null));
    }
  }
});

test("unknown dynamic classes fail instead of silently hiding their descendants", () =>
{
  class Root {}
  class Later {}
  meta.decorateField(Root, "child", type.object.ref());
  meta.define({
    name: "WalkUnknownRoot",
    members: [
      [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);
  const root = new Root();
  root.child = new Later();
  assert.throws(() => CjsGraph.traverse(root, () => {}), /Unknown graph class/);
  meta.define({ name: "WalkLater" })(Later);
  assert.equal(CjsGraph.traverse(root, () => {}), 2);
  root.child = 5;
  assert.throws(() => CjsGraph.traverse(root, () => {}), /requires an object/);
});

test("traversal is iterative for a deep chain and reuses the same frames on a warm call", () =>
{
  class Node { child = null; children = []; }
  meta.decorateField(Node, "child", type.object.embed());
  meta.define({
    name: "WalkDeep",
    members: [
      [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ]
    ]
  })(Node);
  const root = new Node();
  let node = root;
  for (let i = 1; i < 20000; i++) node = node.child = new Node();
  assert.equal(CjsGraph.traverse(root, () => {}), 20000);
  const state = CjsGraph._traversals[0], frames = state.frames.slice();
  assert.equal(CjsGraph.traverse(root, () => {}), 20000);
  assert.equal(state.frames.length, frames.length);
  for (let i = 0; i < frames.length; i++) assert.equal(state.frames[i], frames[i]);
});

test("a failed nested visitor can be caught without changing the outer walk", () =>
{
  class Node { child = null; children = []; }
  meta.decorateField(Node, "child", type.object.embed());
  meta.define({
    name: "WalkNestedFailure",
    members: [
      [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ]
    ]
  })(Node);
  const root = new Node();
  root.child = new Node();
  const visited = [];
  CjsGraph.traverse(root, object =>
  {
    visited.push(object);
    if (object === root) assert.throws(() => CjsGraph.traverse(root, () => { throw new Error("nested"); }), /nested/);
  });
  assert.deepEqual(visited, [root, root.child]);
  assert.equal(CjsGraph._traversalDepth, 0);
});

test("a define from a visitor fails the walk before it reads more edges, and the next walk is usable", () =>
{
  class Node { child = null; children = []; }
  class Other {}
  meta.decorateField(Node, "child", type.object.embed());
  meta.define({
    name: "WalkMutation",
    members: [
      [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ]
    ]
  })(Node);
  const root = new Node();
  Object.defineProperty(root, "child", { get() { throw new Error("stale edge read"); } });
  assert.throws(() => CjsGraph.traverse(root, () =>
  {
    meta.define({ name: "WalkMutationOther" })(Other);
  }), /declarations changed/);
  assert.equal(CjsGraph.traverse(new Node(), () => {}), 1);
});

test("getter errors clear state, and eligibility is selected once per encountered class", () =>
{
  class Node { child = null; children = []; }
  meta.decorateField(Node, "children", type.list("rootRef"));
  meta.define({
    name: "WalkAccess",
    members: [
      [ meta.ATTR, "children", meta.READWRITE | meta.PERSIST ]
    ]
  })(Node);
  const root = new Node(), child = new Node();
  root.children = [child];
  Object.defineProperty(child, "children", { configurable: true, get() { throw new Error("read failed"); } });
  assert.throws(() => CjsGraph.traverse(root, () => {}), /read failed/);
  assert.equal(CjsGraph._traversals[0].frames[0].object, null);
  assert.equal(CjsGraph._traversals[0].frames[1].object, null);
  Object.defineProperty(child, "children", { value: [], configurable: true });

  let selections = 0;
  const options = { acceptMember() { selections++; return true; } };
  assert.equal(CjsGraph.traverse(root, () => {}, options), 2);
  assert.equal(selections, 1);
});

test("missing edges, sparse collections and invalid indexed storage fail instead of hiding data", () =>
{
  class Node { child = null; }
  meta.decorateField(Node, "child", type.object.ref());
  meta.define({ name: "WalkMissing", members: [ [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ] ] })(Node);
  const root = new Node();
  delete root.child;
  assert.throws(() => CjsGraph.traverse(root, () => {}), /edge is undefined/);

  class Listed { child = null; }
  meta.decorateField(Listed, "child", type.list("rootRef"));
  meta.define({ name: "WalkMissingList", members: [ [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ] ] })(Listed);
  const listed = new Listed();
  listed.child = Array(1);
  assert.throws(() => CjsGraph.traverse(listed, () => {}), /requires an object/);

  class Indexed { child = null; }
  meta.decorateField(Indexed, "child", type.object.ref.array());
  meta.define({ name: "WalkMissingIndexed", members: [ [ meta.ATTR_INDEX, "second", meta.READWRITE | meta.PERSIST, 1, "child" ] ] })(Indexed);
  const indexed = new Indexed();
  indexed.child = [null];
  assert.throws(() => CjsGraph.traverse(indexed, () => {}), /outside its storage/);
  indexed.child = { 1: null };
  assert.throws(() => CjsGraph.traverse(indexed, () => {}), /outside its storage/);
  indexed.child = [null, null];
  assert.equal(CjsGraph.traverse(indexed, () => {}), 1);
});

test("the visitor is told where each object was found, and every later sighting is reported", () =>
{
  class Leaf {}
  class Holder { first = null; items = []; byKey = new Map(); }
  meta.define({ name: "WalkWhereLeaf" })(Leaf);
  meta.decorateField(Holder, "first", type.object.ref("WalkWhereLeaf"));
  meta.decorateField(Holder, "items", type.list("WalkWhereLeaf"));
  meta.decorateField(Holder, "byKey", type.map("WalkWhereLeaf"));
  meta.define({
    name: "WalkWhereHolder",
    members: [
      [ meta.ATTR, "first", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "items", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "byKey", meta.READWRITE | meta.PERSIST ]
    ]
  })(Holder);
  const holder = new Holder(), a = new Leaf(), b = new Leaf();
  holder.first = a;
  holder.items = [ b, a ];
  holder.byKey.set("key", b);

  // Carbon's EnumerateChildren gives each child with its parent, member and index (Find.h:66-137).
  const where = (object, info, parent, member, index) => [ object, parent, member === null ? null : member.name, index ];
  const visited = [], seenAgain = [];
  CjsGraph.traverse(holder, (...found) => { visited.push(where(...found)); }, { revisit: (...found) => { seenAgain.push(where(...found)); } });
  assert.deepEqual(visited, [ [ holder, null, null, -1 ], [ a, holder, "first", -1 ], [ b, holder, "items", 0 ] ]);
  assert.deepEqual(seenAgain, [ [ a, holder, "items", 1 ], [ b, holder, "byKey", 0 ] ]);

  const plan = CjsGraph.compileSelection({ matchClass: info => info.ctor === Leaf });
  const matched = [];
  CjsGraph.select(holder, plan, (...found) => { matched.push(where(...found)); });
  assert.deepEqual(matched, [ [ a, holder, "first", -1 ], [ b, holder, "items", 0 ] ]);
});

test("Map and Set collections are walked by their values", () =>
{
  class Leaf {}
  class Holder { byKey = new Map(); tags = new Set(); }
  meta.define({ name: "WalkCollectionLeaf" })(Leaf);
  meta.decorateField(Holder, "byKey", type.map("WalkCollectionLeaf"));
  meta.decorateField(Holder, "tags", type.set("WalkCollectionLeaf"));
  meta.define({
    name: "WalkCollectionHolder",
    members: [
      [ meta.ATTR, "byKey", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "tags", meta.READWRITE | meta.PERSIST ]
    ]
  })(Holder);
  const holder = new Holder(), a = new Leaf(), b = new Leaf();
  holder.byKey.set("a", a);
  holder.tags.add(b);
  const visited = [];
  assert.equal(CjsGraph.traverse(holder, object => { visited.push(object); }), 3);
  assert.deepEqual(visited, [ holder, a, b ]);
  holder.tags = {};
  assert.throws(() => CjsGraph.traverse(holder, () => {}), /array, Map or Set/);
});
