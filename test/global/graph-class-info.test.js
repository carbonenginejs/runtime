import { EDITFLAGS } from "../../src/global/consts/blue.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph } from "../../src/global/graph/CjsGraph.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { CjsGraphTypeFloat } from "../../src/global/graph/types/CjsGraphTypeFloat.js";
import { GraphOperation, VARTYPE } from "../../src/global/graph/graphTypes.js";
import { VarEntry } from "../../src/global/blueexposure/VarEntry.js";

/** Each member name once, the nearest class's first: the order a class's values are listed in. */
const namesOf = info => [ ...new Set(info.compiled.members.map(member => member.name)) ];

test("graph cast uses explicitly compiled secondary bases and tracks later changes", () =>
{
  class First {}
  class Second {}
  class Parent {}
  class Intermediate extends Parent {}
  class Child extends Intermediate {}
  new ClassInfo(First, { classId: "CastInheritedInterface" });
  new ClassInfo(Second, { classId: "CastChangedInterface" });
  new ClassInfo(Parent, { classId: "CastParent" });
  new ClassInfo(Intermediate, { classId: "CastIntermediate" });
  const info = new ClassInfo(Child, { classId: "CastDiscoveredChild" });
  CjsGraph._defineType(Parent, { bases: [ First ], interfaces: [ "CastInheritedInterface" ] });
  const child = new Child();
  assert.throws(() => CjsGraph.cast(child, First), /must be compiled/);
  ClassInfo.compile();
  assert.equal(CjsGraph.cast(child, First), child);
  assert.equal(info.declared, null);
  assert.equal(info.lifetime, null);
  assert.equal(info._typeDeclaration, null);
  assert.deepEqual(info.bases, [ Intermediate, Parent, First ]);
  assert.ok(info.interfaces.has("CastInheritedInterface"));
  const bases = info.bases, revision = CjsGraph._revision;
  assert.equal(CjsGraph.cast(child, First), child);
  assert.equal(info.bases, bases);
  assert.equal(CjsGraph._revision, revision);
  CjsGraph._defineType(Parent, { bases: [ Second ], interfaces: [ "CastChangedInterface" ] });
  ClassInfo.compile();
  assert.equal(CjsGraph.cast(child, First), null);
  assert.equal(CjsGraph.cast(child, Second), child);
  assert.deepEqual([ ...info.interfaces ], [ "CastChangedInterface" ]);
  CjsGraph._defineType(Parent, { bases: [ Child ] });
  assert.throws(() => ClassInfo.compile(), /cycle/);
  CjsGraph._defineType(Parent, { bases: [ Second ], interfaces: [ "CastChangedInterface" ] });
  ClassInfo.compile();
  assert.equal(CjsGraph.cast(child, Second), child);
  class OwnInterface {}
  new ClassInfo(OwnInterface, { classId: "CastOwnInterface" });
  CjsGraph.define(Child, { name: "CastDiscoveredChild", interfaces: [ "CastOwnInterface" ] });
  ClassInfo.compile();
  assert.deepEqual([ ...info.interfaces ], [ "CastDiscoveredChild", "CastOwnInterface" ]);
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
  assert.throws(() => CjsGraph.cast(child, Missing), /Missing class definition/);
  assert.equal(CjsGraph.cast(Object.create(null), Missing), null);
  assert.throws(() => CjsGraph.cast(3, Number), /Missing class definition/);
  assert.equal(ClassInfo.getData(NativeChild), null);
});

test("mapped constructor references resolve only to their explicit registered IDs", () =>
{
  class NamedParent {}
  class Mapped extends NamedParent {}
  class Holder {}
  new ClassInfo(NamedParent, { classId: "GraphLateNameParent" });
  new ClassInfo(Holder, { classId: "GraphLateNameHolder" });
  const holder = CjsGraph._defineType(Holder, { interfaces: [ Mapped ] });
  assert.throws(() => ClassInfo.compile(), /Missing class definition for interface/);
  assert.equal(ClassInfo.getData(Mapped), null);
  new ClassInfo(Mapped, { classId: "GraphLateNameMapped" });
  ClassInfo.compile();
  assert.deepEqual([ ...holder.interfaces ], [ "GraphLateNameMapped" ]);
  assert.deepEqual(holder.bases, []);
});

test("type closures are independent of values and lifetime, and distinguish bases from mapped interfaces", () =>
{
  class Root {}
  class Secondary {}
  class Mapped {}
  class Derived extends Root {}
  new ClassInfo(Root, { classId: "GraphTypeRoot" });
  new ClassInfo(Secondary, { classId: "GraphTypeSecondary" });
  new ClassInfo(Mapped, { classId: "GraphMapped" });
  new ClassInfo(Derived, { classId: "GraphTypeDerived" });
  CjsGraph._defineType(Secondary, { bases: [ Root ], interfaces: [ "GraphTypeSecondary" ] });
  CjsGraph._defineType(Root, { interfaces: [ "GraphTypeRoot" ] });
  const info = CjsGraph._defineType(Derived, { bases: [ Secondary ], interfaces: [ "GraphTypeDerived", "GraphMapped" ] });
  ClassInfo.compile();
  assert.deepEqual(info.bases, [ Root, Secondary ]);
  assert.deepEqual([ ...info.interfaces ], [ "GraphTypeDerived", "GraphMapped" ]);
  assert.equal(info.bases.includes(Mapped), false);
  assert.equal(info.declared, null);
  assert.equal(info.lifetime, null);
  assert.equal(info.compiled, null);
  assert.equal(CjsGraph.hasLifetime(Derived), false);

  CjsGraph.define(Derived, { name: "GraphTypeDerived", members: [], interfaces: [ "GraphTypeRoot" ] });
  ClassInfo.compile();
  assert.equal(ClassInfo.getData(Derived), info);
  assert.deepEqual([ ...info.interfaces ], [ "GraphTypeDerived", "GraphMapped" ], "value registration preserves explicit exposure facts");
  assert.deepEqual(info.bases, [ Root, Secondary ]);
});

test("transitive secondary bases and native intermediates recompile without lifetime work", () =>
{
  class First {}
  class Second {}
  class Parent {}
  class Intermediate extends Parent {}
  class Child extends Intermediate {}
  class ViaSecondary {}
  new ClassInfo(First, { classId: "GraphTransitiveFirst" });
  new ClassInfo(Second, { classId: "GraphTransitiveSecond" });
  new ClassInfo(Parent, { classId: "GraphTransitiveParent" });
  new ClassInfo(Intermediate, { classId: "GraphTransitiveIntermediate" });
  const child = new ClassInfo(Child, { classId: "GraphTransitiveChild" });
  new ClassInfo(ViaSecondary, { classId: "GraphTransitiveSecondary" });
  const secondary = CjsGraph._defineType(ViaSecondary, { bases: [ Intermediate ] });
  CjsGraph._defineType(Parent, { bases: [ First ] });
  ClassInfo.compile();
  assert.deepEqual(child.bases, [ Intermediate, Parent, First ]);
  assert.deepEqual(secondary.bases, [ Intermediate, Parent, First ]);
  CjsGraph._defineType(First, { bases: [ Second ] });
  ClassInfo.compile();
  assert.deepEqual(child.bases, [ Intermediate, Parent, First, Second ]);
  CjsGraph._defineType(Parent, { bases: [ Second ] });
  ClassInfo.compile();
  assert.deepEqual(child.bases, [ Intermediate, Parent, Second ]);
  assert.deepEqual(secondary.bases, [ Intermediate, Parent, Second ]);
  assert.equal(CjsGraph.hasLifetime(Child), false);
});

test("diamonds flatten once while direct lifetime base order stays intact", () =>
{
  class Shared {}
  class Left extends Shared {}
  class Right extends Shared {}
  class Diamond {}
  new ClassInfo(Shared, { classId: "GraphDiamondShared" });
  new ClassInfo(Left, { classId: "GraphDiamondLeft" });
  new ClassInfo(Right, { classId: "GraphDiamondRight" });
  new ClassInfo(Diamond, { classId: "GraphDiamond" });
  CjsGraph.defineLifetime(Diamond, { bases: [ Left, Right ] });
  ClassInfo.compile();
  const info = ClassInfo.getData(Diamond);
  assert.deepEqual(info.bases, [ Left, Shared, Right ]);
  assert.deepEqual(info.lifetime.bases, [ Left, Right ]);
});

test("absent tables inherit native exposure; own tables follow only their explicit chain", () =>
{
  class Parent {}
  class Child extends Parent {}
  class Chained {}
  new ClassInfo(Parent, { classId: "GraphInterfaceParent" });
  new ClassInfo(Child, { classId: "GraphInterfaceChild" });
  new ClassInfo(Chained, { classId: "GraphInterfaceChain" });
  CjsGraph._defineType(Parent, { interfaces: [ "GraphInterfaceParent" ] });
  const child = CjsGraph._defineType(Child, {});
  ClassInfo.compile();
  assert.deepEqual([ ...child.interfaces ], [ "GraphInterfaceParent" ]);
  CjsGraph._defineType(Parent, { interfaces: [ "GraphInterfaceChain" ] });
  ClassInfo.compile();
  assert.deepEqual([ ...child.interfaces ], [ "GraphInterfaceChain" ]);
  CjsGraph._defineType(Child, { interfaces: [] });
  ClassInfo.compile();
  assert.deepEqual([ ...child.interfaces ], []);
  CjsGraph._defineType(Chained, { interfaces: [ "GraphInterfaceChain" ] });
  CjsGraph._defineType(Child, { interfaces: [ "GraphInterfaceChild" ], chainTo: Chained });
  ClassInfo.compile();
  assert.deepEqual([ ...child.interfaces ], [ "GraphInterfaceChild", "GraphInterfaceChain" ]);
  assert.equal(child.interfaces.has("GraphInterfaceParent"), false);
  CjsGraph._defineType(Chained, { interfaces: [ "GraphInterfaceParent" ] });
  ClassInfo.compile();
  assert.deepEqual([ ...child.interfaces ], [ "GraphInterfaceChild", "GraphInterfaceParent" ]);
});

test("failed ancestry or exposure replacement leaves every published closure and dependency usable", () =>
{
  class Base {}
  class Child extends Base {}
  class Next {}
  new ClassInfo(Base, { classId: "GraphRollbackBase" });
  new ClassInfo(Child, { classId: "GraphRollbackChild" });
  new ClassInfo(Next, { classId: "GraphRollbackUpdated" });
  const base = CjsGraph._defineType(Base, { interfaces: [ "GraphRollbackBase" ] });
  const child = CjsGraph._defineType(Child, {});
  ClassInfo.compile();
  const held = [ base.bases, base.interfaces, child.bases, child.interfaces ];
  CjsGraph._defineType(Base, { bases: [ Child ] });
  assert.throws(() => ClassInfo.compile(), /cycle/);
  CjsGraph._defineType(Base, { interfaces: [], chainTo: Child });
  assert.throws(() => ClassInfo.compile(), /cycle/);
  assert.deepEqual([ base.bases, base.interfaces, child.bases, child.interfaces ], held);
  assert.equal(base.bases, held[0]);
  assert.equal(child.interfaces, held[3]);
  CjsGraph._defineType(Base, { bases: [ Next ], interfaces: [ "GraphRollbackUpdated" ] });
  ClassInfo.compile();
  assert.deepEqual(child.bases, [ Base, Next ]);
  assert.deepEqual([ ...child.interfaces ], [ "GraphRollbackUpdated" ]);
});

test("ordinary graph definitions build and atomically replace closures without explicit type facts", () =>
{
  class Base {}
  class Child extends Base {}
  class Secondary {}
  class InitialInterface {}
  class ReplacementInterface {}
  new ClassInfo(Secondary, { classId: "GraphDirectSecondary" });
  new ClassInfo(InitialInterface, { classId: "GraphDirectInterface" });
  new ClassInfo(ReplacementInterface, { classId: "GraphDirectReplacement" });
  CjsGraph.define(Base, { name: "GraphDirectTypeBase", bases: [ Secondary ], interfaces: [ "GraphDirectInterface" ] });
  const child = CjsGraph.define(Child, { name: "GraphDirectTypeChild", chainTo: "GraphDirectTypeBase" });
  ClassInfo.compile();
  assert.deepEqual(child.bases, [ Base, Secondary ]);
  assert.deepEqual([ ...child.interfaces ], [ "GraphDirectTypeChild", "GraphDirectTypeBase", "GraphDirectInterface" ]);
  const bases = child.bases, interfaces = child.interfaces;
  CjsGraph.define(Base, { name: "GraphDirectTypeBase", bases: [ "GraphTypeMissing" ] });
  assert.throws(() => ClassInfo.compile(), /Missing class definition: GraphTypeMissing/);
  assert.equal(child.bases, bases);
  assert.equal(child.interfaces, interfaces);
  CjsGraph.define(Base, { name: "GraphDirectTypeBase", interfaces: [ "GraphDirectReplacement" ] });
  ClassInfo.compile();
  assert.deepEqual(child.bases, [ Base ]);
  assert.deepEqual([ ...child.interfaces ], [ "GraphDirectTypeChild", "GraphDirectTypeBase", "GraphDirectReplacement" ]);
});


test("source declarations and compiled members share one stable class record", () =>
{
  let constructions = 0, reads = 0;
  class Example
  {
    constructor() { constructions++; }
    get value() { reads++; return 3; }
  }
  const declaration = { name: "GraphInfoExample", members: [
    { name: "value", key: "storedValue", type: "float32", options: { flags: 7 } }
  ] };
  const info = CjsGraph.define(Example, declaration);
  assert.equal(info.constructor, ClassInfo);
  ClassInfo.compile();
  const built = info.compiled;
  assert.deepEqual(built.members.map(member => member.name), [ "value" ]);
  assert.equal(info.declared.members[0].key, "storedValue");

  declaration.members[0].key = "changedExternally";
  const resolved = CjsGraph.getClassInfo("GraphInfoExample");
  assert.equal(resolved, info);
  assert.equal(CjsGraph._FindEntry(resolved, "value").key, "storedValue");
  assert.equal(CjsGraph._FindEntry(resolved, "value").handler.constructor, CjsGraphTypeFloat);
  assert.deepEqual(CjsGraph._FindEntry(resolved, "value").options, { flags: 7 });
  assert.equal(CjsGraph.getClassInfo(Example).compiled, built);
  assert.equal(constructions, 0);
  assert.equal(reads, 0);
});

test("compilation preserves derived precedence and authored member order", () =>
{
  class Base {}
  class Middle extends Base {}
  class Derived extends Middle {}
  new ClassInfo(Middle, { classId: "GraphOrderMiddle" });
  CjsGraph.define(Base, { name: "GraphOrderBase", members: [
    { name: "shared", key: "baseValue", type: "float32" }, { name: "baseOnly", type: "float32" }
  ] });
  const info = CjsGraph.define(Derived, { name: "GraphOrderDerived", chainTo: "GraphOrderBase", members: [
    { name: "own", type: "float32" }, { name: "shared", key: "derivedValue", type: "float32" }
  ] });
  ClassInfo.compile();
  const compiled = CjsGraph.getClassInfo(Derived).compiled;
  assert.deepEqual(compiled.members.map(member => member.name), ["own", "shared", "shared", "baseOnly"]);
  assert.equal(CjsGraph._FindEntry(info, "shared").key, "derivedValue");
  assert.equal(CjsGraph._FindEntry(info, "shared").owner, info);
  assert.equal(CjsGraph._FindEntry(info, "baseOnly").owner, CjsGraph.getClassInfo(Base));
  assert.equal(CjsGraph._FindEntry(info, "missing"), undefined);
  assert.equal(info.declared.members.length, 2);
});

test("compilation requires the named parent and rebuilds descendants after updates", () =>
{
  class Parent {}
  class Child extends Parent {}
  class Grandchild extends Child {}
  const info = CjsGraph.define(Child, { name: "GraphLateChild", chainTo: "GraphLateParent", members: [{ name: "child", type: "float32" }] });
  const grand = CjsGraph.define(Grandchild, { name: "GraphLateGrandchild", chainTo: "GraphLateChild", members: [{ name: "grand", type: "float32" }] });
  assert.throws(() => ClassInfo.compile(), /Missing class definition for exposure parent: GraphLateParent/);
  assert.equal(ClassInfo.getData(Parent), null);
  CjsGraph.define(Parent, { name: "GraphLateParent", members: [{ name: "parent", type: "float32" }] });
  ClassInfo.compile();
  assert.deepEqual(namesOf(grand), ["grand", "child", "parent"]);

  CjsGraph.define(Parent, { name: "GraphLateParent", members: [{ name: "replaced", type: "float32" }] });
  ClassInfo.compile();
  assert.deepEqual(namesOf(grand), ["grand", "child", "replaced"]);
  assert.throws(() => CjsGraph.define(Child, { name: "GraphRenamedChild" }), /cannot be renamed/);
  assert.equal(CjsGraph.getClassInfo("GraphLateChild"), info);
  assert.deepEqual(namesOf(grand), ["grand", "child", "replaced"]);
});

test("failed registration does not mutate published definitions", () =>
{
  class Good {}
  class Other {}
  const info = CjsGraph.define(Good, { name: "GraphValidation", members: [{ name: "x", type: "float32" }] });
  ClassInfo.compile();
  const before = CjsGraph.getClassInfo(Good).compiled;
  assert.throws(() => CjsGraph.define(Other, { name: "GraphValidation", members: [] }), TypeError);
  assert.throws(() => CjsGraph.define(Good, { name: "GraphValidation", members: [
    { name: "x", type: "float32" }, { name: "x", type: "float32" }
  ] }), TypeError);
  assert.equal(CjsGraph.getClassInfo(Good).compiled, before);
  assert.equal(info.declared.members.length, 1);
  assert.throws(() => CjsGraph.getClassInfo(Other), TypeError);
  assert.throws(() => CjsGraph.define({}, { name: "GraphInvalidCtor" }), TypeError);
});

test("untyped members share the throwing Invalid handler until explicitly defined", () =>
{
  class Untyped {}
  const info = CjsGraph.define(Untyped, { name: "GraphDefaultHandler", members: [
    { name: "first" }, { name: "second" }
  ] });
  ClassInfo.compile();
  const members = CjsGraph.getClassInfo(Untyped).compiled.members;
  assert.equal(members[0].type, VARTYPE.INVALID);
  assert.equal(members[0].handler, members[1].handler);
    assert.throws(() => members[0].handler.Get({}, "first"), /Invalid type handler.*first/);
  CjsGraph.define(Untyped, { name: "GraphDefaultHandler", members: [{ name: "first", type: "float32" }] });
  ClassInfo.compile();
  assert.equal(CjsGraph.getClassInfo(Untyped), info);
  assert.equal(info.compiled.members[0].handler.constructor, CjsGraphTypeFloat);
});

test("a member lookup accepts object-prototype names without collision", () =>
{
  class Names {}
  CjsGraph.define(Names, { name: "GraphSpecialNames", members: [
    { name: "__proto__", type: "float32" }, { name: "constructor", type: "float32" }
  ] });
  ClassInfo.compile();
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
  CjsGraph.define(Visible, { name: "GraphVisibleBase", members: [{ name: "x", key: "base", type: "float32" }] });
  CjsGraph.define(Hidden, { name: "GraphHiddenDerived", chainTo: "GraphVisibleBase", members: [{ name: "x", key: "derived", type: "float32", flags: EDITFLAGS.HIDDEN }] });
  ClassInfo.compile();
  const candidates = CjsGraph.getClassInfo(Hidden).compiled.members.filter(member => member.name === "x");
  assert.deepEqual(candidates.map(member => member.key), ["derived", "base"]);
  assert.equal(candidates.find(member => (member.flags & EDITFLAGS.HIDDEN) === 0).key, "base");
});

test("a definition that throws leaves the rows handed in as they were", () =>
{
  class Rowed {}
  const info = CjsGraph.define(Rowed, { name: "GraphRowed", members: [ { name: "value", type: "float32" } ] });
  ClassInfo.compile();
  const row = info.declared.members[0];
  const held = { ...row };
  const same = () => { for (const key of Object.keys(held)) assert.equal(row[key], held[key], key); };

  // Refused at a later member.
  assert.throws(() => CjsGraph.define(Rowed, { name: "GraphRowed", members: [
    { name: "value", type: "string", flags: EDITFLAGS.READ, row }, { name: "other", type: "noSuchType" }
  ] }), /Unknown graph type: noSuchType/);
  same();

  assert.equal(info.declared.members[0], row);
  // Still the float32 member: its handler is the float one.
  assert.equal(CjsGraph._FindEntry(info, "value").handler.constructor, CjsGraphTypeFloat);
});
