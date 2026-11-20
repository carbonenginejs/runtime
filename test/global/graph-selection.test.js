import { EDITFLAGS } from "../../src/global/consts/blue.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph } from "../../src/global/graph/index.js";

const matchClass = info => info.declared.resource === true;

test("selection uses published interface chains and invalidates when their mappings change", () =>
{
  class Contract {}
  class ExposureParent {}
  class Implementation {}
  class Root { child = null; }
  CjsGraph.define(Contract, { name: "SelectFlatContract" });
  CjsGraph.define(ExposureParent, { name: "SelectFlatParent" });
  CjsGraph.define(Implementation, { name: "SelectFlatImplementation", resource: true });
  CjsGraph._defineType(ExposureParent, { name: "SelectFlatParent", interfaces: [ "SelectFlatContract" ] });
  CjsGraph._defineType(Implementation, { name: "SelectFlatImplementation", interfaces: [], chainTo: ExposureParent });
  CjsGraph.define(Root, { name: "SelectFlatRoot", members: [
    { name: "child", type: "rootRef", edge: { kind: "ref", type: Contract } }
  ] });
  const root = new Root();
  root.child = new Implementation();
  assert.deepEqual(CjsGraph.getClassInfo(Implementation).declared.interfaces, [], "the old declaration array is not the admission source");
  const selection = CjsGraph.compileSelection({ matchClass });
  sameIdentities(Select(root, selection), [ root.child ]);
  sameIdentities(Full(root, selection), [ root.child ]);
  CjsGraph._defineType(ExposureParent, { name: "SelectFlatParent", interfaces: [] });
  assert.deepEqual(Select(root, selection), []);
  assert.throws(() => Full(root, selection), /not assignable/);
  CjsGraph._defineType(ExposureParent, { name: "SelectFlatParent", interfaces: [ "SelectFlatContract" ] });
  sameIdentities(Select(root, selection), [ root.child ]);
  sameIdentities(Full(root, selection), [ root.child ]);
});

test("plain structs and exact declared instances remain reachable without any exposed IID", () =>
{
  class Struct {}
  class Root { child = null; }
  CjsGraph.define(Struct, { name: "SelectUnexposedStruct", resource: true });
  CjsGraph._defineType(Struct, { interfaces: [] });
  CjsGraph.define(Root, { name: "SelectUnexposedStructRoot", members: [
    { name: "child", type: "rootRef", edge: { kind: "embed", type: Struct } }
  ] });
  const root = new Root(), selection = CjsGraph.compileSelection({ matchClass });
  for (const value of [ {}, Object.create(null), new Struct() ])
  {
    root.child = value;
    sameIdentities(Select(root, selection), [ value ]);
    sameIdentities(Full(root, selection), [ value ]);
  }
  class Derived extends Struct {}
  CjsGraph.define(Derived, { name: "SelectUnexposedDerived", resource: true });
  CjsGraph._defineType(Derived, { interfaces: [] });
  root.child = new Derived();
  assert.throws(() => Select(root, selection), /not assignable/);
  assert.throws(() => Full(root, selection), /not assignable/);
});

test("mapped implementations remain reachable without native inheritance across redefinitions", () =>
{
  class Contract {}
  class Implementation {}
  class Root { child = null; }
  CjsGraph.define(Contract, { name: "SelectMappedContract" });
  CjsGraph.define(Implementation, { name: "SelectMappedImplementation", resource: true });
  CjsGraph.define(Root, { name: "SelectMappedRoot", members: [
    { name: "child", type: "rootRef", edge: { kind: "ref", type: Contract } }
  ] });
  const root = new Root();
  root.child = new Implementation();
  const selection = CjsGraph.compileSelection({ matchClass });
  assert.deepEqual(Select(root, selection), []);
  assert.throws(() => Full(root, selection), /not assignable/);
  CjsGraph.define(Implementation, { name: "SelectMappedImplementation", interfaces: [ "SelectMappedContract" ], resource: true });
  assert.deepEqual(Select(root, selection), [ root.child ]);
  assert.deepEqual(Full(root, selection), [ root.child ]);
  CjsGraph.define(Implementation, { name: "SelectMappedImplementation", interfaces: [], resource: true });
  assert.deepEqual(Select(root, selection), []);
  assert.throws(() => Full(root, selection), /not assignable/);
  CjsGraph.define(Implementation, { name: "SelectMappedImplementation", interfaces: [ "SelectMappedContract" ], resource: true });
  assert.deepEqual(Select(root, selection), [ root.child ]);
});

test("lifetime-only declarations remain unknown value edges until full registration", () =>
{
  class Resource {}
  class Late { resource = null; }
  class Root { late = null; }
  CjsGraph.defineLifetime(Late, { name: "SelectionLifetimeLate" });
  CjsGraph.define(Resource, { name: "SelectionLifetimeResource", resource: true });
  CjsGraph.define(Root, { name: "SelectionLifetimeRoot", members: [
    { name: "late", type: "rootRef", edge: { kind: "ref", type: Late } }
  ] });
  const diagnostics = [];
  const selection = CjsGraph.compileSelection({ matchClass }, diagnostics);
  assert.ok(diagnostics.some(row => row.className === "SelectionLifetimeRoot" && row.member === "late"));
  CjsGraph.define(Late, { name: "SelectionLifetimeLate", members: [
    { name: "resource", type: "rootRef", edge: { kind: "ref", type: Resource } }
  ] });
  const root = new Root();
  root.late = new Late();
  root.late.resource = new Resource();
  assert.deepEqual(Select(root, selection), [ root.late.resource ]);
});

function sameIdentities(actual, expected)
{
  assert.equal(actual.length, expected.length);
  for (let i = 0; i < actual.length; i++) assert.equal(actual[i], expected[i]);
}

test("cached resource selection matches full DFS identities/order while skipping dry cyclic branches", () =>
{
  class Resource {}
  class Dry { children = []; }
  class Link { next = null; resource = null; }
  class Root { dry = null; path = null; direct = null; }
  CjsGraph.define(Resource, { name: "SelectResource", resource: true });
  CjsGraph.define(Dry, { name: "SelectDry", members: [
    { name: "children", type: "rootRef", edge: { kind: "embed", type: Dry, collection: true } }
  ] });
  CjsGraph.define(Link, { name: "SelectLink", members: [
    { name: "next", type: "rootRef", edge: { kind: "ref", type: Link } },
    { name: "resource", type: "rootRef", edge: { kind: "ref", type: Resource } }
  ] });
  CjsGraph.define(Root, { name: "SelectRoot", members: [
    { name: "dry", type: "rootRef", edge: { kind: "embed", type: Dry } },
    { name: "path", type: "rootRef", edge: { kind: "embed", type: Link } },
    { name: "direct", type: "rootRef", edge: { kind: "ref", type: Resource } }
  ] });
  const root = new Root(), first = new Link(), second = new Link(), dry = new Dry();
  root.dry = dry;
  dry.children = [new Dry(), new Dry(), dry];
  root.path = first;
  first.next = second;
  second.next = first;
  first.resource = new Resource();
  second.resource = root.direct = new Resource();
  const expected = [];
  CjsGraph.traverse(root, (object, info) => { if (matchClass(info)) expected.push(object); });

  const selection = CjsGraph.compileSelection({ matchClass });
  sameIdentities(Full(root, selection), expected);
  const found = [];
  assert.equal(CjsGraph.select(root, selection, object => { found.push(object); }), 5, "the dry branch is not visited");
  sameIdentities(found, expected);
  sameIdentities(expected, [second.resource, first.resource]);
  assert.equal(CjsGraph.traverse(root, () => {}), 8);

  // Prove pruning avoids reading the branch, not merely filtering its visited results.
  Object.defineProperty(root, "dry", { get() { throw new Error("dry branch read"); } });
  sameIdentities(Select(root, selection), expected);
  assert.throws(() => Full(root, selection), /dry branch read/);
});

test("dynamic edges and registered subclasses cannot produce false negative reachability", () =>
{
  class Resource {}
  class Base {}
  class Derived extends Base { resource = null; }
  class Root { typed = null; dynamic = null; }
  CjsGraph.define(Resource, { name: "SelectDynamicResource", resource: true });
  CjsGraph.define(Base, { name: "SelectDynamicBase" });
  CjsGraph.define(Derived, { name: "SelectDynamicDerived", chainTo: "SelectDynamicBase", members: [
    { name: "resource", type: "rootRef", edge: { kind: "ref", type: Resource } }
  ] });
  CjsGraph.define(Root, { name: "SelectDynamicRoot", members: [
    { name: "typed", type: "rootRef", edge: { kind: "ref", type: Base } },
    { name: "dynamic", type: "rootRef", edge: { kind: "ref" } }
  ] });
  const root = new Root();
  root.typed = new Derived();
  root.typed.resource = new Resource();
  root.dynamic = new Derived();
  root.dynamic.resource = new Resource();
  const diagnostics = [];
  const selection = CjsGraph.compileSelection({ matchClass }, diagnostics);
  const full = Full(root, selection);
  sameIdentities(Select(root, selection), full);
  sameIdentities(full, [root.typed.resource, root.dynamic.resource]);
  assert.ok(diagnostics.some(row => row.className === "SelectDynamicRoot" && row.member === "dynamic" && row.reason === "dynamic"));
});

test("reachability propagates through mutually recursive class declarations", () =>
{
  class A { b = null; }
  class B { a = null; resource = null; }
  class Resource {}
  CjsGraph.define(A, { name: "SelectCycleA", members: [
    { name: "b", type: "rootRef", edge: { kind: "ref", type: B } }
  ] });
  CjsGraph.define(B, { name: "SelectCycleB", members: [
    { name: "a", type: "rootRef", edge: { kind: "ref", type: A } },
    { name: "resource", type: "rootRef", edge: { kind: "ref", type: Resource } }
  ] });
  CjsGraph.define(Resource, { name: "SelectCycleResource", resource: true });
  const root = new A();
  root.b = new B();
  root.b.a = root;
  root.b.resource = new Resource();
  const selection = CjsGraph.compileSelection({ matchClass });
  sameIdentities(Select(root, selection), [root.b.resource]);
  sameIdentities(Full(root, selection), [root.b.resource]);
});

test("manual prototype ancestry requires an exposed IID for typed-edge admission", () =>
{
  class Base {}
  class Derived {}
  class Root { child = null; }
  Object.setPrototypeOf(Derived.prototype, Base.prototype);
  CjsGraph.define(Base, { name: "SelectPrototypeBase" });
  CjsGraph.define(Derived, { name: "SelectPrototypeDerived", resource: true });
  CjsGraph.define(Root, { name: "SelectPrototypeRoot", members: [
    { name: "child", type: "rootRef", edge: { kind: "ref", type: Base } }
  ] });
  const root = new Root();
  root.child = new Derived();
  const selection = CjsGraph.compileSelection({ matchClass });
  assert.deepEqual(Select(root, selection), []);
  assert.throws(() => Full(root, selection), /not assignable/);
  CjsGraph.define(Derived, { name: "SelectPrototypeDerived", interfaces: [ "SelectPrototypeBase" ], resource: true });
  sameIdentities(Select(root, selection), [root.child]);
  sameIdentities(Full(root, selection), [root.child]);
});

test("late registration and redefinition rebuild negative reachability and class matches", () =>
{
  class Base {}
  class Derived extends Base {}
  class Root { child = null; unresolved = null; }
  class Later {}
  CjsGraph.define(Base, { name: "SelectLateBase" });
  CjsGraph.define(Root, { name: "SelectLateRoot", members: [
    { name: "child", type: "rootRef", edge: { kind: "ref", type: Base } },
    { name: "unresolved", type: "rootRef", edge: { kind: "ref", type: "SelectLateTarget" } }
  ] });
  const root = new Root();
  root.child = new Base();
  const diagnostics = [];
  const selection = CjsGraph.compileSelection({ matchClass }, diagnostics);
  assert.deepEqual(Select(root, selection), []);
  assert.ok(diagnostics.some(row => row.className === "SelectLateRoot" && row.reason === "unregistered target"));

  CjsGraph.define(Derived, { name: "SelectLateDerived", chainTo: "SelectLateBase", resource: true });
  CjsGraph.define(Later, { name: "SelectLateTarget", resource: true });
  root.child = new Derived();
  root.unresolved = new Later();
  sameIdentities(Select(root, selection), [root.child, root.unresolved]);

  CjsGraph.define(Derived, { name: "SelectLateDerived", chainTo: "SelectLateBase", resource: false });
  sameIdentities(Select(root, selection), [root.unresolved]);
  sameIdentities(Full(root, selection), [root.unresolved]);
});

test("selection retains hidden-derived fallback order, weak-edge policy and matching roots", () =>
{
  class Resource {}
  class Base { baseX = null; }
  class Root extends Base { y = null; weak = null; }
  CjsGraph.define(Resource, { name: "SelectPolicyResource", resource: true });
  CjsGraph.define(Base, { name: "SelectPolicyBase", members: [
    { name: "x", key: "baseX", type: "rootRef", edge: { kind: "ref", type: Resource } }
  ] });
  CjsGraph.define(Root, { name: "SelectPolicyRoot", chainTo: "SelectPolicyBase", resource: true, members: [
    { name: "x", key: "hiddenX", flags: EDITFLAGS.HIDDEN, type: "rootRef", edge: { kind: "ref", type: Resource } },
    { name: "y", type: "rootRef", edge: { kind: "ref", type: Resource } },
    { name: "weak", type: "rootRef", edge: { kind: "weak", type: Resource } }
  ] });
  const root = new Root();
  root.y = new Resource();
  root.baseX = new Resource();
  root.weak = new Resource();
  const edges = ["ref", "weak"];
  const selection = CjsGraph.compileSelection({ matchClass, edges, acceptMember: member => (member.flags & EDITFLAGS.HIDDEN) === 0 });
  edges.length = 0;
  const expected = [root, root.y, root.weak, root.baseX];
  sameIdentities(Select(root, selection), expected);
  sameIdentities(Full(root, selection), expected);
  const skipped = [];
  CjsGraph.select(root, selection, object => { skipped.push(object); return object !== root; });
  sameIdentities(skipped, [root]); // A visitor's false skips below a match, as Find's prune does.
});

test("typed edges are validated even after the same identity was visited through a dynamic edge", () =>
{
  class Resource {}
  class Other {}
  class Root { dynamic = null; typed = null; }
  CjsGraph.define(Resource, { name: "SelectActual", resource: true });
  CjsGraph.define(Other, { name: "SelectWrongType", resource: true });
  CjsGraph.define(Root, { name: "SelectWrongRoot", members: [
    { name: "dynamic", type: "rootRef", edge: { kind: "ref" } },
    { name: "typed", type: "rootRef", edge: { kind: "ref", type: Other } }
  ] });
  const root = new Root();
  root.dynamic = root.typed = new Resource();
  const selection = CjsGraph.compileSelection({ matchClass });
  const output = [];
  assert.throws(() => CjsGraph.select(root, selection, object => { output.push(object); }), /not assignable/);
  sameIdentities(output, [root.dynamic]); // The visitor saw what came before the failure.
  assert.throws(() => Full(root, selection), /not assignable/);
  assert.equal(CjsGraph._traversalDepth, 0);
});

test("full traversal rejects a shared plain struct declared as two different classes", () =>
{
  class A {}
  class B {}
  class Root { a = null; b = null; }
  CjsGraph.define(A, { name: "SelectStructA" });
  CjsGraph.define(B, { name: "SelectStructB", resource: true });
  CjsGraph.define(Root, { name: "SelectStructRoot", members: [
    { name: "a", type: "rootRef", edge: { kind: "embed", type: A } },
    { name: "b", type: "rootRef", edge: { kind: "embed", type: B } }
  ] });
  const root = new Root();
  root.a = root.b = {};
  assert.throws(() => CjsGraph.traverse(root, () => {}), /conflicting declared types/);
  const selection = CjsGraph.compileSelection({ matchClass });
  assert.throws(() => Full(root, selection), /conflicting declared types/);
  // The pruned path is not a validator of invalid storage it never reads.
});

test("selection compilation rejects mutation and retries a failed revision rebuild safely", () =>
{
  class Root {}
  CjsGraph.define(Root, { name: "SelectMutationRoot", resource: true });
  let mutate = false;
  const selection = CjsGraph.compileSelection({ matchClass(info)
  {
    if (mutate)
    {
      mutate = false;
      CjsGraph.define(Root, { name: "SelectMutationRoot", resource: true });
    }
    return matchClass(info);
  } });
  CjsGraph.define(Root, { name: "SelectMutationRoot", resource: true });
  mutate = true;
  assert.throws(() => Select(new Root(), selection), /changed during selection compilation/);
  assert.equal(CjsGraph._traversalDepth, 0);
  const root = new Root();
  sameIdentities(Select(root, selection), [root]);
});

test("nested selection from a getter uses independent operation state", () =>
{
  class Resource {}
  class Root { nested = false; }
  CjsGraph.define(Resource, { name: "SelectNestedResource", resource: true });
  CjsGraph.define(Root, { name: "SelectNestedRoot", members: [
    { name: "resource", type: "rootRef", edge: { kind: "ref", type: Resource } }
  ] });
  const root = new Root(), resource = new Resource(), nested = [];
  const selection = CjsGraph.compileSelection({ matchClass });
  Object.defineProperty(root, "resource", { get()
  {
    if (!this.nested)
    {
      this.nested = true;
      CjsGraph.select(root, selection, object => { nested.push(object); });
    }
    return resource;
  } });
  sameIdentities(Select(root, selection), [resource]);
  sameIdentities(nested, [resource]);
});

/** The objects a plan matches, through select. */
function Select(root, selection)
{
  const found = [];
  CjsGraph.select(root, selection, object => { found.push(object); });
  return found;
}

/** The objects a plan matches, by a full traverse over the plan's edges and members: what select must equal. */
function Full(root, selection)
{
  const found = [];
  CjsGraph.traverse(root, (object, info) => { if (selection.matchClass(info)) found.push(object); }, selection);
  return found;
}
