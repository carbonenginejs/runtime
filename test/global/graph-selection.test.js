import { EDITFLAGS } from "../../src/global/consts/blue.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph } from "../../src/global/graph/index.js";
import { meta, type } from "../../src/blue/schema/index.js";

// A test class that a selection matches says so in a static.
const matchClass = info => info.ctor.resource === true;

test("selection uses published interface chains", () =>
{
  class Contract {}
  class ExposureParent {}
  class Implementation {}
  class Root { child = null; }
  meta.define({ name: "SelectFlatContract" })(Contract);
  meta.define({ name: "SelectFlatParent", interfaces: [ Contract ] })(ExposureParent);
  Implementation.resource = true;
  meta.define({ name: "SelectFlatImplementation", chainTo: ExposureParent })(Implementation);
  meta.decorateField(Root, "child", type.object.ref("SelectFlatContract"));
  meta.define({
    name: "SelectFlatRoot",
    members: [
      [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);
  const root = new Root();
  root.child = new Implementation();
  const selection = CjsGraph.compileSelection({ matchClass });
  sameIdentities(Select(root, selection), [ root.child ]);
  sameIdentities(Full(root, selection), [ root.child ]);
});

test("plain structs and exact declared instances remain reachable without any exposed IID", () =>
{
  class Struct {}
  class Root { child = null; }
  Struct.resource = true;
  meta.define({ name: "SelectUnexposedStruct" })(Struct);
  meta.decorateField(Root, "child", type.object.embed("SelectUnexposedStruct"));
  meta.define({
    name: "SelectUnexposedStructRoot",
    members: [
      [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);
  const root = new Root(), selection = CjsGraph.compileSelection({ matchClass });
  for (const value of [ {}, Object.create(null), new Struct() ])
  {
    root.child = value;
    sameIdentities(Select(root, selection), [ value ]);
    sameIdentities(Full(root, selection), [ value ]);
  }
  class Derived extends Struct {}
  Derived.resource = true;
  meta.define({ name: "SelectUnexposedDerived" })(Derived);
  root.child = new Derived();
  assert.throws(() => Select(root, selection), /not assignable/);
  assert.throws(() => Full(root, selection), /not assignable/);
});

test("mapped implementations are reachable without native inheritance, unmapped ones are not", () =>
{
  class Contract {}
  class Implementation {}
  class Mapped {}
  class Root { child = null; }
  meta.define({ name: "SelectMappedContract" })(Contract);
  Implementation.resource = true;
  meta.define({ name: "SelectUnmappedImplementation" })(Implementation);
  meta.decorateField(Root, "child", type.object.ref("SelectMappedContract"));
  meta.define({
    name: "SelectMappedRoot",
    members: [
      [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);
  const root = new Root();
  root.child = new Implementation();
  const selection = CjsGraph.compileSelection({ matchClass });
  assert.deepEqual(Select(root, selection), []);
  assert.throws(() => Full(root, selection), /not assignable/);
  // A class that maps the contract, defined later: the plan is compiled again.
  Mapped.resource = true;
  meta.define({ name: "SelectMappedImplementation", interfaces: [ Contract ] })(Mapped);
  root.child = new Mapped();
  assert.deepEqual(Select(root, selection), [ root.child ]);
  assert.deepEqual(Full(root, selection), [ root.child ]);
});

test("an edge to a class not yet defined is an unknown edge until the class's define", () =>
{
  class Resource {}
  class Late { resource = null; }
  class Root { late = null; }
  Resource.resource = true;
  meta.define({ name: "SelectionLifetimeResource" })(Resource);
  meta.decorateField(Root, "late", type.object.ref("SelectionLifetimeLate"));
  meta.define({
    name: "SelectionLifetimeRoot",
    members: [
      [ meta.ATTR, "late", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);
  const diagnostics = [];
  const selection = CjsGraph.compileSelection({ matchClass }, diagnostics);
  assert.ok(diagnostics.some(row => row.className === "SelectionLifetimeRoot" && row.member === "late"));
  meta.decorateField(Late, "resource", type.object.ref("SelectionLifetimeResource"));
  meta.define({
    name: "SelectionLifetimeLate",
    members: [
      [ meta.ATTR, "resource", meta.READWRITE | meta.PERSIST ]
    ]
  })(Late);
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
  Resource.resource = true;
  meta.define({ name: "SelectResource" })(Resource);
  meta.decorateField(Dry, "children", type.object.embed.array("SelectDry"));
  meta.define({
    name: "SelectDry",
    members: [
      [ meta.ATTR, "children", meta.READWRITE | meta.PERSIST ]
    ]
  })(Dry);
  meta.decorateField(Link, "next", type.object.ref("SelectLink"));
  meta.decorateField(Link, "resource", type.object.ref("SelectResource"));
  meta.define({
    name: "SelectLink",
    members: [
      [ meta.ATTR, "next", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "resource", meta.READWRITE | meta.PERSIST ]
    ]
  })(Link);
  meta.decorateField(Root, "dry", type.object.embed("SelectDry"));
  meta.decorateField(Root, "path", type.object.embed("SelectLink"));
  meta.decorateField(Root, "direct", type.object.ref("SelectResource"));
  meta.define({
    name: "SelectRoot",
    members: [
      [ meta.ATTR, "dry", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "path", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "direct", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);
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
  Resource.resource = true;
  meta.define({ name: "SelectDynamicResource" })(Resource);
  meta.define({ name: "SelectDynamicBase" })(Base);
  meta.decorateField(Derived, "resource", type.object.ref("SelectDynamicResource"));
  meta.define({
    name: "SelectDynamicDerived",
    chainTo: Base,
    members: [
      [ meta.ATTR, "resource", meta.READWRITE | meta.PERSIST ]
    ]
  })(Derived);
  meta.decorateField(Root, "typed", type.object.ref("SelectDynamicBase"));
  meta.decorateField(Root, "dynamic", type.object.ref());
  meta.define({
    name: "SelectDynamicRoot",
    members: [
      [ meta.ATTR, "typed", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "dynamic", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);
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
  meta.decorateField(A, "b", type.object.ref("SelectCycleB"));
  meta.define({
    name: "SelectCycleA",
    members: [
      [ meta.ATTR, "b", meta.READWRITE | meta.PERSIST ]
    ]
  })(A);
  meta.decorateField(B, "a", type.object.ref("SelectCycleA"));
  meta.decorateField(B, "resource", type.object.ref("SelectCycleResource"));
  meta.define({
    name: "SelectCycleB",
    members: [
      [ meta.ATTR, "a", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "resource", meta.READWRITE | meta.PERSIST ]
    ]
  })(B);
  Resource.resource = true;
  meta.define({ name: "SelectCycleResource" })(Resource);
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
  class Mapped {}
  class Root { child = null; }
  Object.setPrototypeOf(Derived.prototype, Base.prototype);
  Object.setPrototypeOf(Mapped.prototype, Base.prototype);
  meta.define({ name: "SelectPrototypeBase" })(Base);
  Derived.resource = true;
  meta.define({ name: "SelectPrototypeDerived" })(Derived);
  meta.decorateField(Root, "child", type.object.ref("SelectPrototypeBase"));
  meta.define({
    name: "SelectPrototypeRoot",
    members: [
      [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);
  const root = new Root();
  root.child = new Derived();
  const selection = CjsGraph.compileSelection({ matchClass });
  assert.deepEqual(Select(root, selection), []);
  assert.throws(() => Full(root, selection), /not assignable/);
  // One that maps the base, defined later: the plan is compiled again.
  Mapped.resource = true;
  meta.define({ name: "SelectPrototypeMapped", interfaces: [ Base ] })(Mapped);
  root.child = new Mapped();
  sameIdentities(Select(root, selection), [root.child]);
  sameIdentities(Full(root, selection), [root.child]);
});

test("late registration rebuilds negative reachability and class matches", () =>
{
  class Base {}
  class Derived extends Base {}
  class Root { child = null; unresolved = null; }
  class Later {}
  meta.define({ name: "SelectLateBase" })(Base);
  meta.decorateField(Root, "child", type.object.ref("SelectLateBase"));
  meta.decorateField(Root, "unresolved", type.object.ref("SelectLateTarget"));
  meta.define({
    name: "SelectLateRoot",
    members: [
      [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "unresolved", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);
  const root = new Root();
  root.child = new Base();
  const diagnostics = [];
  const selection = CjsGraph.compileSelection({ matchClass }, diagnostics);
  assert.deepEqual(Select(root, selection), []);
  assert.ok(diagnostics.some(row => row.className === "SelectLateRoot" && row.reason === "unregistered target"));

  Derived.resource = true;
  meta.define({ name: "SelectLateDerived", chainTo: Base })(Derived);
  Later.resource = true;
  meta.define({ name: "SelectLateTarget" })(Later);
  root.child = new Derived();
  root.unresolved = new Later();
  sameIdentities(Select(root, selection), [root.child, root.unresolved]);
  sameIdentities(Full(root, selection), [root.child, root.unresolved]);
});

test("selection retains hidden-derived fallback order, weak-edge policy and matching roots", () =>
{
  class Resource {}
  class Base { baseX = null; }
  class Root extends Base { y = null; weak = null; }
  Resource.resource = true;
  meta.define({ name: "SelectPolicyResource" })(Resource);
  meta.decorateField(Base, "baseX", type.object.ref("SelectPolicyResource"));
  meta.define({
    name: "SelectPolicyBase",
    members: [
      [ meta.ATTR, "x", meta.READWRITE | meta.PERSIST, "baseX" ]
    ]
  })(Base);
  Root.resource = true;
  meta.decorateField(Root, "hiddenX", type.object.ref("SelectPolicyResource"));
  meta.decorateField(Root, "y", type.object.ref("SelectPolicyResource"));
  meta.decorateField(Root, "weak", type.object.weak("SelectPolicyResource"));
  meta.define({
    name: "SelectPolicyRoot",
    chainTo: Base,
    members: [
      [ meta.ATTR, "x", meta.HIDDEN, "hiddenX" ],
      [ meta.ATTR, "y", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "weak", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);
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
  Resource.resource = true;
  meta.define({ name: "SelectActual" })(Resource);
  Other.resource = true;
  meta.define({ name: "SelectWrongType" })(Other);
  meta.decorateField(Root, "dynamic", type.object.ref());
  meta.decorateField(Root, "typed", type.object.ref("SelectWrongType"));
  meta.define({
    name: "SelectWrongRoot",
    members: [
      [ meta.ATTR, "dynamic", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "typed", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);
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
  meta.define({ name: "SelectStructA" })(A);
  B.resource = true;
  meta.define({ name: "SelectStructB" })(B);
  meta.decorateField(Root, "a", type.object.embed("SelectStructA"));
  meta.decorateField(Root, "b", type.object.embed("SelectStructB"));
  meta.define({
    name: "SelectStructRoot",
    members: [
      [ meta.ATTR, "a", meta.READWRITE | meta.PERSIST ],
      [ meta.ATTR, "b", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);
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
  class Other {}
  Root.resource = true;
  meta.define({ name: "SelectMutationRoot" })(Root);
  let mutate = false;
  const selection = CjsGraph.compileSelection({ matchClass(info)
  {
    // A define while the plan compiles changes the declarations under it.
    if (mutate)
    {
      mutate = false;
      meta.define({ name: "SelectMutationOther" })(Other);
    }
    return matchClass(info);
  } });
  // A later define: the plan is compiled again before its next walk.
  meta.define({ name: "SelectMutationLater" })(class Later {});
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
  Resource.resource = true;
  meta.define({ name: "SelectNestedResource" })(Resource);
  meta.decorateField(Root, "resource", type.object.ref("SelectNestedResource"));
  meta.define({
    name: "SelectNestedRoot",
    members: [
      [ meta.ATTR, "resource", meta.READWRITE | meta.PERSIST ]
    ]
  })(Root);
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
