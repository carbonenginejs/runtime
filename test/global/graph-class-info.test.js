import { EDITFLAGS } from "../../src/global/consts/blue.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { GraphOperation, VARTYPE } from "../../src/global/blueexposure/graphTypes.js";
import { VarEntry } from "../../src/global/blueexposure/VarEntry.js";
import { meta, type } from "../../src/blue/schema/index.js";

/** Each member name once, the nearest class's first: the order a class's values are listed in. */
const namesOf = info => [ ...new Set(info.compiled.members.map(member => member.name)) ];

test("graph cast compiles secondary bases on use", () =>
{
  class First {}
  class Second {}
  class Parent {}
  class Intermediate extends Parent {}
  class Child extends Intermediate {}
  meta.define({ name: "CastInheritedInterface" })(First);
  meta.define({ name: "CastChangedInterface" })(Second);
  meta.define({ name: "CastParent", inherit: [ First ], interfaces: [ First ] })(Parent);
  meta.define({ name: "CastIntermediate" })(Intermediate);
  meta.define({ name: "CastDiscoveredChild" })(Child);
  const info = ClassInfo.getData(Child);
  const child = new Child();
  assert.equal(CjsGraph.cast(child, First), child);
  assert.equal(info.lifetime, null);
  assert.deepEqual(info.compiled.bases, [ Intermediate, Parent, First ]);
  assert.ok(info.compiled.interfaces.has("CastInheritedInterface"));
  const bases = info.compiled.bases, revision = CjsGraph._revision;
  assert.equal(CjsGraph.cast(child, First), child);
  assert.equal(info.compiled.bases, bases);
  assert.equal(CjsGraph._revision, revision);
});

test("unwired graph cast preserves null, native/unregistered and invalid-contract behavior", () =>
{
  class NativeParent {}
  class NativeChild extends NativeParent {}
  class Missing {}
  const child = new NativeChild(), error = new TypeError("probe");
  assert.equal(CjsGraph.cast(null, null), null);
  assert.equal(CjsGraph.cast(undefined, null), null);
  assert.throws(() => CjsGraph.cast(child, {}), /contract class/);
  assert.throws(() => CjsGraph.cast(child, () => {}), /contract class/);
  assert.equal(CjsGraph.cast(child, NativeParent), child);
  assert.equal(CjsGraph.cast(error, Error), error);
  assert.equal(CjsGraph.cast(child, Missing), null, "a class that is not Blue answers no interface");
  assert.equal(CjsGraph.cast(Object.create(null), Missing), null);
  assert.equal(CjsGraph.cast(3, Number), null);
  assert.equal(ClassInfo.getData(NativeChild), null);
});

test("type closures are independent of values and lifetime, and distinguish bases from mapped interfaces", () =>
{
  class Root {}
  class Secondary {}
  class Mapped {}
  class Derived extends Root {}
  meta.define({ name: "GraphTypeRoot" })(Root);
  meta.define({ name: "GraphMapped" })(Mapped);
  meta.define({ name: "GraphTypeSecondary", inherit: [ Root ] })(Secondary);
  meta.define({ name: "GraphTypeDerived", inherit: [ Secondary ], interfaces: [ Mapped ] })(Derived);
  const info = ClassInfo.getData(Derived);
  ClassInfo.rebuild();
  assert.deepEqual(info.compiled.bases, [ Root, Secondary ]);
  // EXPOSURE_BEGIN_IMP puts IRoot and the class first (BlueExposureMacrosPython.h:31-42).
  assert.deepEqual([ ...info.compiled.interfaces ], [ "IRoot", "GraphTypeDerived", "GraphMapped" ]);
  assert.equal(info.compiled.bases.includes(Mapped), false);
  assert.equal(info.lifetime, null);
  assert.deepEqual(info.compiled.members, []);
  assert.equal(CjsGraph.hasLifetime(Derived), false);
});

test("transitive secondary bases and native intermediates compile without lifetime work", () =>
{
  class First {}
  class Second {}
  class Parent {}
  class Intermediate extends Parent {}
  class Child extends Intermediate {}
  class ViaSecondary {}
  meta.define({ name: "GraphTransitiveFirst" })(First);
  meta.define({ name: "GraphTransitiveSecond" })(Second);
  meta.define({ name: "GraphTransitiveParent", inherit: [ First ] })(Parent);
  meta.define({ name: "GraphTransitiveIntermediate" })(Intermediate);
  meta.define({ name: "GraphTransitiveChild" })(Child);
  meta.define({ name: "GraphTransitiveSecondary", inherit: [ Intermediate ] })(ViaSecondary);
  const child = ClassInfo.getData(Child), secondary = ClassInfo.getData(ViaSecondary);
  ClassInfo.rebuild();
  assert.deepEqual(child.compiled.bases, [ Intermediate, Parent, First ]);
  assert.deepEqual(secondary.compiled.bases, [ Intermediate, Parent, First ]);
});

test("diamonds flatten once while direct lifetime base order stays intact", () =>
{
  class Shared {}
  class Left extends Shared {}
  class Right extends Shared {}
  class Diamond {}
  new ClassInfo(Shared, { name: "GraphDiamondShared" });
  new ClassInfo(Left, { name: "GraphDiamondLeft" });
  new ClassInfo(Right, { name: "GraphDiamondRight" });
  new ClassInfo(Diamond, { name: "GraphDiamond" });
  CjsGraph.defineLifetime(Diamond, { bases: [ Left, Right ] });
  ClassInfo.rebuild();
  const info = ClassInfo.getData(Diamond);
  assert.deepEqual(info.compiled.bases, [ Left, Shared, Right ]);
  assert.deepEqual(info.lifetime.bases, [ Left, Right ]);
});

test("a table-less class inherits its native parent's exposure", () =>
{
  class Parent {}
  class Child extends Parent {}
  class Mapped {}
  meta.define({ name: "GraphInterfaceMapped" })(Mapped);
  meta.define({ name: "GraphInterfaceParent", interfaces: [ Mapped ] })(Parent);
  meta.define({ name: "GraphInterfaceChild" })(Child);
  const child = ClassInfo.getData(Child);
  ClassInfo.rebuild();
  assert.deepEqual([ ...child.compiled.interfaces ], [ "IRoot", "GraphInterfaceParent", "GraphInterfaceMapped" ]);
});


test("a class's define and its compiled members share one stable class record", () =>
{
  let constructions = 0, reads = 0;
  class Example
  {
    constructor() { constructions++; }
    get value() { reads++; return 3; }
  }
  meta.decorateField(Example, "storedValue", type.float32);
  meta.define({ name: "GraphInfoExample", members: [ [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST, "storedValue" ] ] })(Example);
  const info = ClassInfo.getData(Example);
  assert.equal(info.constructor, ClassInfo);
  ClassInfo.rebuild();
  const built = info.compiled;
  assert.deepEqual(built.members.map(member => member.name), [ "value" ]);

  const resolved = CjsGraph.getClassInfo("GraphInfoExample");
  assert.equal(resolved, info);
  assert.equal(CjsGraph._FindEntry(resolved, "value").key, "storedValue");
  assert.equal(CjsGraph._FindEntry(resolved, "value").type, VARTYPE.FLOAT);
  assert.equal(CjsGraph.getClassInfo(Example).compiled, built);
  assert.equal(constructions, 0);
  assert.equal(reads, 0);
});

test("compilation preserves derived precedence and authored member order", () =>
{
  class Base {}
  class Middle extends Base {}
  class Derived extends Middle {}
  new ClassInfo(Middle, { name: "GraphOrderMiddle" });
  meta.decorateField(Base, "baseValue", type.float32);
  meta.decorateField(Base, "baseOnly", type.float32);
  meta.define({
    name: "GraphOrderBase",
    members: [
      [ meta.ATTR, "shared", meta.READWRITE | meta.PERSIST, "baseValue" ],
      [ meta.ATTR, "baseOnly", meta.READWRITE | meta.PERSIST ]
    ]
  })(Base);
  meta.decorateField(Derived, "own", type.float32);
  meta.decorateField(Derived, "derivedValue", type.float32);
  meta.define({
    name: "GraphOrderDerived",
    chainTo: Base,
    members: [
      [ meta.ATTR, "own", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "shared", meta.READWRITE | meta.PERSIST, "derivedValue" ]
    ]
  })(Derived);
  const info = ClassInfo.getData(Derived);
  ClassInfo.rebuild();
  const compiled = CjsGraph.getClassInfo(Derived).compiled;
  assert.deepEqual(compiled.members.map(member => member.name), ["own", "shared", "shared", "baseOnly"]);
  assert.equal(CjsGraph._FindEntry(info, "shared").key, "derivedValue");
  assert.equal(CjsGraph._FindEntry(info, "shared").owner, info);
  assert.equal(CjsGraph._FindEntry(info, "baseOnly").owner, CjsGraph.getClassInfo(Base));
  assert.equal(CjsGraph._FindEntry(info, "missing"), undefined);
  assert.equal(info.compiled.ownMembers.length, 2);
});

test("an exposure parent is defined before the class that chains to it, and the chain lists its rows", () =>
{
  class Parent {}
  class Child extends Parent {}
  class Grandchild extends Child {}
  class Early {}
  assert.throws(() => meta.define({ name: "GraphEarlyChild", chainTo: Parent })(Early), /exposure parent is not defined/);
  meta.decorateField(Parent, "parent", type.float32);
  meta.define({ name: "GraphLateParent", members: [ [ meta.ATTR, "parent", meta.READWRITE | meta.PERSIST ] ] })(Parent);
  meta.decorateField(Child, "child", type.float32);
  meta.define({ name: "GraphLateChild", chainTo: Parent, members: [ [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ] ] })(Child);
  meta.decorateField(Grandchild, "grand", type.float32);
  meta.define({ name: "GraphLateGrandchild", chainTo: Child, members: [ [ meta.ATTR, "grand", meta.READWRITE | meta.PERSIST ] ] })(Grandchild);
  ClassInfo.rebuild();
  assert.deepEqual(namesOf(ClassInfo.getData(Grandchild)), ["grand", "child", "parent"]);
});

test("untyped members refuse every write", () =>
{
  // A row names a member the class declares: `type.unknown` declares one with no VARTYPE (a row on an undeclared key is
  // refused, as a MAP_* line on a missing member does not compile).
  class Untyped {}
  meta.decorateField(Untyped, "first", type.unknown);
  meta.decorateField(Untyped, "second", type.unknown);
  meta.define({ name: "GraphDefaultHandler", members: [
    [ meta.ATTR, "first", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "second", meta.READWRITE | meta.PERSIST ]
  ] })(Untyped);
  ClassInfo.rebuild();
  const members = CjsGraph.getClassInfo(Untyped).compiled.members;
  assert.equal(members[0].type, VARTYPE.INVALID);
  assert.equal(members[0].variable, members[1].variable);
  assert.throws(() => CjsGraph.valueWrite({}, "first", 1, members[0]), /Invalid value for graph member: .*first/);
});

test("a member lookup accepts object-prototype names without collision", () =>
{
  class Names {}
  meta.decorateField(Names, "__proto__", type.float32);
  meta.decorateField(Names, "constructor", type.float32);
  meta.define({
    name: "GraphSpecialNames",
    members: [
      [ meta.ATTR, "__proto__", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "constructor", meta.READWRITE | meta.PERSIST ]
    ]
  })(Names);
  ClassInfo.rebuild();
  const info = CjsGraph.getClassInfo(Names);
  assert.equal(CjsGraph._FindEntry(info, "__proto__").name, "__proto__");
  assert.equal(CjsGraph._FindEntry(info, "constructor").name, "constructor");
  assert.equal(CjsGraph._FindEntry(info, "toString"), undefined);
  // The per-operation tables are keyed by name with no prototype behind them.
  assert.equal(CjsGraph._getMemberTable(info, GraphOperation.SET, {}).byName.toString, undefined);
  assert.equal(CjsGraph._getMemberTable(info, GraphOperation.SET, {}).byName.constructor.name, "constructor");
});

test("Blue and graph use the single Carbon VARTYPE enum", () =>
{
  assert.equal(new VarEntry().type, VARTYPE.INVALID);
  assert.equal(VARTYPE.FLOATARRAY, 15);
  assert.equal(VARTYPE.VARTYPE_FORCELONG, 0xffffffff);
  assert.equal(Object.isFrozen(VARTYPE), true);
});

test("policy can skip a hidden derived candidate without losing the visible base", () =>
{
  class Visible {}
  class Hidden extends Visible {}
  meta.decorateField(Visible, "base", type.float32);
  meta.define({
    name: "GraphVisibleBase",
    members: [
      [ meta.ATTR, "x", meta.READWRITE | meta.PERSIST, "base" ]
    ]
  })(Visible);
  meta.decorateField(Hidden, "derived", type.float32);
  meta.define({
    name: "GraphHiddenDerived",
    chainTo: Visible,
    members: [
      [ meta.ATTR, "x", meta.HIDDEN, "derived" ]
    ]
  })(Hidden);
  ClassInfo.rebuild();
  const candidates = CjsGraph.getClassInfo(Hidden).compiled.members.filter(member => member.name === "x");
  assert.deepEqual(candidates.map(member => member.key), ["derived", "base"]);
  assert.equal(candidates.find(member => (member.flags & EDITFLAGS.HIDDEN) === 0).key, "base");
});
