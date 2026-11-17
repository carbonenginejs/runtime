import { EDITFLAGS } from "../../src/global/consts/blue.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph, ClassInfo, CjsGraphTypeFloat, GraphOperation, VARTYPE } from "../../src/global/graph/index.js";
import { VarEntry } from "../../src/global/blueexposure/VarEntry.js";

/** Each member name once, the nearest class's first: the order a class's values are listed in. */
const namesOf = info => [ ...new Set(info.compiled.members.map(member => member.name)) ];

test("unwired graph cast discovers an undeclared subclass once and tracks later base changes", () =>
{
  class First {}
  class Second {}
  class Parent {}
  class Intermediate extends Parent {}
  class Child extends Intermediate {}
  CjsGraph._defineType(Parent, { bases: [ First ], interfaces: [ "CastInheritedInterface" ] });
  const child = new Child(), info = ClassInfo.of(Child);
  assert.equal(info._typeCompiled, false);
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
  assert.equal(CjsGraph.cast(child, First), null);
  assert.equal(CjsGraph.cast(child, Second), child);
  assert.deepEqual([ ...info.interfaces ], [ "CastChangedInterface" ]);
  assert.throws(() => CjsGraph._defineType(Parent, { bases: [ Child ] }), /cycle/);
  assert.equal(CjsGraph.cast(child, Second), child);
  CjsGraph.define(Child, { name: "CastDiscoveredChild", interfaces: [ "CastOwnInterface" ] });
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
  assert.equal(CjsGraph.cast(child, Missing), null);
  assert.equal(CjsGraph.cast(Object.create(null), Missing), null);
  assert.equal(CjsGraph.cast(3, Number), null);
  assert.equal(ClassInfo.of(NativeChild).declared, null);
});

test("mapped constructor dependencies acquire only their own registered names, even when named late", () =>
{
  class NamedParent {}
  class Mapped extends NamedParent {}
  class Holder {}
  CjsGraph._defineType(NamedParent, { name: "GraphLateNameParent", interfaces: [ "GraphMustNotLeak" ] });
  const holder = CjsGraph._defineType(Holder, { interfaces: [ Mapped ] });
  assert.deepEqual([ ...holder.interfaces ], [], "neither an inherited name nor a function name fabricates an IID");
  CjsGraph._defineType(Mapped, { name: "GraphLateNameMapped", interfaces: [ "GraphAlsoNotMapped" ] });
  assert.deepEqual([ ...holder.interfaces ], [ "GraphLateNameMapped" ]);
  assert.deepEqual(holder.bases, []);
  CjsGraph._defineType(Mapped, { name: "GraphLateNameReplaced", interfaces: [ "GraphAlsoNotMapped" ] });
  assert.deepEqual([ ...holder.interfaces ], [ "GraphLateNameReplaced" ]);
  const closure = holder.interfaces;
  CjsGraph._defineType(Holder, { interfaces: [ Mapped ] });
  assert.equal(holder.interfaces, closure, "publishing identical own facts does not rebuild");
});

test("type closures are independent of values and lifetime, and distinguish bases from mapped interfaces", () =>
{
  class Root {}
  class Secondary {}
  class Mapped {}
  class Derived extends Root {}
  CjsGraph._defineType(Secondary, { bases: [ Root ], interfaces: [ "GraphTypeSecondary", "GraphNotInherited" ] });
  CjsGraph._defineType(Root, { interfaces: [ "GraphTypeRoot" ] });
  const info = CjsGraph._defineType(Derived, { bases: [ Secondary ], interfaces: [ "GraphTypeDerived", "GraphMapped" ] });
  assert.deepEqual(info.bases, [ Root, Secondary ]);
  assert.deepEqual([ ...info.interfaces ], [ "GraphTypeDerived", "GraphMapped" ]);
  assert.equal(info.bases.includes(Mapped), false);
  assert.equal(info.declared, null);
  assert.equal(info.lifetime, null);
  assert.equal(info.compiled, null);
  assert.equal(CjsGraph.hasLifetime(Derived), false);

  CjsGraph.define(Derived, { name: "GraphTypeDerived", members: [], interfaces: [ "GraphFlattenedAdapterValue" ] });
  assert.equal(ClassInfo.of(Derived), info);
  assert.deepEqual([ ...info.interfaces ], [ "GraphTypeDerived", "GraphMapped" ], "value registration preserves explicit exposure facts");
  assert.deepEqual(info.bases, [ Root, Secondary ]);
});

test("transitive secondary bases and unregistered native intermediates invalidate without lifetime work", () =>
{
  class First {}
  class Second {}
  class Parent {}
  class Intermediate extends Parent {}
  class Child extends Intermediate {}
  class ViaSecondary {}
  class Unrelated {}
  const child = CjsGraph._defineType(Child, {});
  const secondary = CjsGraph._defineType(ViaSecondary, { bases: [ Intermediate ] });
  const unrelated = CjsGraph._defineType(Unrelated, {});
  const untouched = unrelated.bases;
  CjsGraph._defineType(Parent, { bases: [ First ] });
  assert.deepEqual(child.bases, [ Intermediate, Parent, First ]);
  assert.deepEqual(secondary.bases, [ Intermediate, Parent, First ]);
  CjsGraph._defineType(First, { bases: [ Second ] });
  assert.deepEqual(child.bases, [ Intermediate, Parent, First, Second ]);
  CjsGraph._defineType(Parent, { bases: [ Second ] });
  assert.deepEqual(child.bases, [ Intermediate, Parent, Second ]);
  assert.deepEqual(secondary.bases, [ Intermediate, Parent, Second ]);
  assert.equal(unrelated.bases, untouched);
});

test("diamonds flatten once while direct lifetime base order stays intact", () =>
{
  class Shared {}
  class Left extends Shared {}
  class Right extends Shared {}
  class Diamond {}
  CjsGraph.defineLifetime(Diamond, { bases: [ Left, Right ] });
  const info = ClassInfo.of(Diamond);
  assert.deepEqual(info.bases, [ Left, Shared, Right ]);
  assert.deepEqual(info.lifetime.bases, [ Left, Right ]);
});

test("absent tables inherit native exposure; own tables follow only their explicit chain", () =>
{
  class Parent {}
  class Child extends Parent {}
  class Chained {}
  CjsGraph._defineType(Parent, { interfaces: [ "GraphInterfaceParent" ] });
  const child = CjsGraph._defineType(Child, {});
  assert.deepEqual([ ...child.interfaces ], [ "GraphInterfaceParent" ]);
  CjsGraph._defineType(Parent, { interfaces: [ "GraphInterfaceReplaced" ] });
  assert.deepEqual([ ...child.interfaces ], [ "GraphInterfaceReplaced" ]);
  CjsGraph._defineType(Child, { interfaces: [] });
  assert.deepEqual([ ...child.interfaces ], []);
  CjsGraph._defineType(Chained, { interfaces: [ "GraphInterfaceChain" ] });
  CjsGraph._defineType(Child, { interfaces: [ "GraphInterfaceChild" ], chainTo: Chained });
  assert.deepEqual([ ...child.interfaces ], [ "GraphInterfaceChild", "GraphInterfaceChain" ]);
  assert.equal(child.interfaces.has("GraphInterfaceReplaced"), false);
  CjsGraph._defineType(Chained, { interfaces: [ "GraphInterfaceChainUpdated" ] });
  assert.deepEqual([ ...child.interfaces ], [ "GraphInterfaceChild", "GraphInterfaceChainUpdated" ]);
});

test("failed ancestry or exposure replacement leaves every published closure and dependency usable", () =>
{
  class Base {}
  class Child extends Base {}
  class Next {}
  const base = CjsGraph._defineType(Base, { interfaces: [ "GraphRollbackBase" ] });
  const child = CjsGraph._defineType(Child, {});
  const held = [ base.bases, base.interfaces, base._typeDeclaration, child.bases, child.interfaces ];
  assert.throws(() => CjsGraph._defineType(Base, { bases: [ Child ] }), /cycle/);
  assert.throws(() => CjsGraph._defineType(Base, { interfaces: [], chainTo: Child }), /cycle/);
  assert.deepEqual([ base.bases, base.interfaces, base._typeDeclaration, child.bases, child.interfaces ], held);
  assert.equal(base.bases, held[0]);
  assert.equal(child.interfaces, held[4]);
  CjsGraph._defineType(Base, { bases: [ Next ], interfaces: [ "GraphRollbackUpdated" ] });
  assert.deepEqual(child.bases, [ Base, Next ]);
  assert.deepEqual([ ...child.interfaces ], [ "GraphRollbackUpdated" ]);
});

test("ordinary graph definitions build and atomically replace closures without explicit type facts", () =>
{
  class Base {}
  class Child extends Base {}
  class Secondary {}
  CjsGraph.define(Base, { name: "GraphDirectTypeBase", bases: [ Secondary ], interfaces: [ "GraphDirectInterface" ] });
  const child = CjsGraph.define(Child, { name: "GraphDirectTypeChild", chainTo: "GraphDirectTypeBase" });
  assert.deepEqual(child.bases, [ Base, Secondary ]);
  assert.deepEqual([ ...child.interfaces ], [ "GraphDirectTypeChild", "GraphDirectTypeBase", "GraphDirectInterface" ]);
  const bases = child.bases, interfaces = child.interfaces;
  assert.throws(() => CjsGraph.define(Base, { name: "GraphDirectTypeBase", bases: [ "GraphTypeMissing" ] }), /Unknown graph base/);
  assert.equal(child.bases, bases);
  assert.equal(child.interfaces, interfaces);
  CjsGraph.define(Base, { name: "GraphDirectTypeBase", interfaces: [ "GraphDirectReplacement" ] });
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
  // The record is whole when define returns: nothing is built on a later ask.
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
  CjsGraph.define(Base, { name: "GraphOrderBase", members: [
    { name: "shared", key: "baseValue", type: "float32" }, { name: "baseOnly", type: "float32" }
  ] });
  const info = CjsGraph.define(Derived, { name: "GraphOrderDerived", chainTo: "GraphOrderBase", members: [
    { name: "own", type: "float32" }, { name: "shared", key: "derivedValue", type: "float32" }
  ] });
  const compiled = CjsGraph.getClassInfo(Derived).compiled;
  assert.deepEqual(compiled.members.map(member => member.name), ["own", "shared", "shared", "baseOnly"]);
  assert.equal(CjsGraph._FindEntry(info, "shared").key, "derivedValue");
  assert.equal(CjsGraph._FindEntry(info, "shared").owner, info);
  assert.equal(CjsGraph._FindEntry(info, "baseOnly").owner, CjsGraph.getClassInfo(Base));
  assert.equal(CjsGraph._FindEntry(info, "missing"), undefined);
  assert.equal(info.declared.members.length, 2);
});

test("a class defined again, or a parent that arrives late, rebuilds the classes derived from it and no others", () =>
{
  class Parent {}
  class Child extends Parent {}
  class Grandchild extends Child {}
  class Unrelated {}
  const info = CjsGraph.define(Child, { name: "GraphLateChild", chainTo: "GraphLateParent", members: [{ name: "child", type: "float32" }] });
  const grand = CjsGraph.define(Grandchild, { name: "GraphLateGrandchild", chainTo: "GraphLateChild", members: [{ name: "grand", type: "float32" }] });
  const unrelated = CjsGraph.define(Unrelated, { name: "GraphLateUnrelated", members: [{ name: "x", type: "float32" }] });
  const first = info.compiled, other = unrelated.compiled;
  assert.deepEqual(first.members.map(member => member.name), ["child"]);

  // The chain named a class with no definition and ended there; the class arrives, and the chain is whole.
  CjsGraph.define(Parent, { name: "GraphLateParent", members: [{ name: "parent", type: "float32" }] });
  assert.notEqual(info.compiled, first);
  assert.deepEqual(info.compiled.members.map(member => member.name), ["child", "parent"]);
  assert.deepEqual(namesOf(grand), ["grand", "child", "parent"]);
  assert.equal(unrelated.compiled, other);

  // Defined again: the classes built from its rows are built again, through every level.
  CjsGraph.define(Parent, { name: "GraphLateParent", members: [{ name: "replaced", type: "float32" }] });
  assert.deepEqual(namesOf(grand), ["grand", "child", "replaced"]);
  assert.equal(unrelated.compiled, other);

  assert.equal(CjsGraph.define(Child, { name: "GraphRenamedChild", chainTo: "GraphLateParent", members: [{ name: "replacement", type: "float32" }] }), info);
  assert.throws(() => CjsGraph.getClassInfo("GraphLateChild"), TypeError);
  assert.deepEqual(CjsGraph.getClassInfo(Child).compiled.members.map(member => member.name), ["replacement", "replaced"]);
  // The grandchild's chain names the old name, which nothing holds now: it ends there.
  assert.deepEqual(namesOf(grand), ["grand"]);
});

test("failed registration does not mutate published definitions", () =>
{
  class Good {}
  class Other {}
  const info = CjsGraph.define(Good, { name: "GraphValidation", members: [{ name: "x", type: "float32" }] });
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
  const members = CjsGraph.getClassInfo(Untyped).compiled.members;
  assert.equal(members[0].type, VARTYPE.INVALID);
  assert.equal(members[0].handler, members[1].handler);
    assert.throws(() => members[0].handler.Get({}, "first"), /Invalid type handler.*first/);
  CjsGraph.define(Untyped, { name: "GraphDefaultHandler", members: [{ name: "first", type: "float32" }] });
  assert.equal(CjsGraph.getClassInfo(Untyped), info);
  assert.equal(info.compiled.members[0].handler.constructor, CjsGraphTypeFloat);
});

test("a member lookup accepts object-prototype names without collision", () =>
{
  class Names {}
  CjsGraph.define(Names, { name: "GraphSpecialNames", members: [
    { name: "__proto__", type: "float32" }, { name: "constructor", type: "float32" }
  ] });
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
  const candidates = CjsGraph.getClassInfo(Hidden).compiled.members.filter(member => member.name === "x");
  assert.deepEqual(candidates.map(member => member.key), ["derived", "base"]);
  assert.equal(candidates.find(member => (member.flags & EDITFLAGS.HIDDEN) === 0).key, "base");
});

test("a definition that throws leaves the rows handed in as they were", () =>
{
  class Rowed {}
  const info = CjsGraph.define(Rowed, { name: "GraphRowed", members: [ { name: "value", type: "float32" } ] });
  const row = info.declared.members[0];
  const held = { ...row };
  const same = () => { for (const key of Object.keys(held)) assert.equal(row[key], held[key], key); };

  // Refused after every row was filled.
  assert.throws(() => CjsGraph.define(Rowed, { name: "GraphRowed", bases: [ "GraphRowedMissing" ], members: [
    { name: "value", type: "string", flags: EDITFLAGS.READ, row }
  ] }), /Unknown graph base: GraphRowedMissing, a base of GraphRowed/);
  same();

  // Refused at a later member.
  assert.throws(() => CjsGraph.define(Rowed, { name: "GraphRowed", members: [
    { name: "value", type: "string", flags: EDITFLAGS.READ, row }, { name: "other", type: "noSuchType" }
  ] }), /Unknown graph type: noSuchType/);
  same();

  assert.equal(info.declared.members[0], row);
  // Still the float32 member: its handler is the float one.
  assert.equal(CjsGraph._FindEntry(info, "value").handler.constructor, CjsGraphTypeFloat);
});
