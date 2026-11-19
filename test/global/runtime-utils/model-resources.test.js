import { GetResources } from "../../../src/blue/getResources.js";
// GetResources is the dependency set that readiness, renewal and revival all
// fold over, so under-reporting it is not a cosmetic bug: an all-or-nothing
// readiness check would pass while a child's textures were still loading, which
// is exactly the progressive pop-in the fold exists to prevent.
//
// Declared through the CjsSchema API rather than decorator syntax, so the test
// runs against src without a build step.
import assert from "node:assert/strict";
import { test } from "node:test";

import { CjsSchema, type } from "../../../src/blue/schema/index.js";
import { ResourceHandlerMode } from "../../../src/global/consts/resourceHandlerMode.js";


function createResource(name)
{
  return new TestRes(name);
}


class LeafHolder
{
  name = "";
  res = null;
}

CjsSchema.decorateField(LeafHolder, "name", type.string);
CjsSchema.decorateField(LeafHolder, "res", type.resource("TestRes"));
CjsSchema.define(LeafHolder, { name: "LeafHolder" });


class BranchHolder
{
  child = null;
  res = null;
}

CjsSchema.decorateField(BranchHolder, "child", type.object.embed(LeafHolder));
CjsSchema.decorateField(BranchHolder, "res", type.resource("TestRes"));
CjsSchema.define(BranchHolder, { name: "BranchHolder" });


/** Stands in for a Res class: what marks it is the static, as BlueAsyncRes does. */
class TestRes
{
  static resourceHandlerMode = ResourceHandlerMode.RESOURCE;

  constructor(name)
  {
    this.name = name;
  }
}

// A registered class: the walk resolves each edge's declared class, and throws on an unknown one.
CjsSchema.define(TestRes, { name: "TestRes" });


/** Holds resources the way real classes do: declared schema fields, no hook. */
class DeclaredHolder
{
  texture = null;
  geometry = null;
  profiles = [];
  child = null;
}

CjsSchema.decorateField(DeclaredHolder, "texture", type.rootRef("TestRes"));
CjsSchema.decorateField(DeclaredHolder, "geometry", type.rootRef("TestRes"));
CjsSchema.decorateField(DeclaredHolder, "profiles", type.list("TestRes"));
CjsSchema.decorateField(DeclaredHolder, "child", type.object.embed(DeclaredHolder));
CjsSchema.define(DeclaredHolder, { name: "DeclaredHolder" });


test("resources in declared fields are collected without any hook", () =>
{
  // @type.rootRef("TriGeometryRes") already says the field holds a resource.
  // Runtime-only private slots use type.resource; both are traversable edges.
  const model = new DeclaredHolder();
  model.texture = createResource("texture");
  model.geometry = createResource("geometry");

  const found = GetResources(model, []).map(r => r.name).sort();

  assert.deepEqual(found, [ "geometry", "texture" ]);
});


test("declared list fields contribute each of their resources", () =>
{
  const model = new DeclaredHolder();
  model.profiles = [ createResource("a"), createResource("b") ];

  assert.deepEqual(GetResources(model, []).map(r => r.name).sort(), [ "a", "b" ]);
});


test("declared fields are collected all the way down the graph", () =>
{
  const root = new DeclaredHolder();
  root.texture = createResource("root");
  root.child = new DeclaredHolder();
  root.child.texture = createResource("child");

  assert.deepEqual(GetResources(root, []).map(r => r.name).sort(), [ "child", "root" ]);
});


test("a value of another class in a declared resource slot is refused", () =>
{
  // The declaration says where to look and what may be there; a walk meeting anything else throws (graph plan
  // § 5 item 12), naming the class it expected.
  const model = new DeclaredHolder();
  model.texture = new LeafHolder();
  model.geometry = createResource("real");

  assert.throws(() => GetResources(model, []), /not assignable to TestRes/);
});


test("a model with runtime resource fields does not hide its children's", () =>
{
  // A branch holding a private loaded resource must retain child dependencies.
  const branch = new BranchHolder();
  branch.res = createResource("effect");
  branch.child = new LeafHolder();
  branch.child.res = createResource("texture");

  const found = GetResources(branch, []).map(r => r.name).sort();

  assert.deepEqual(found, [ "effect", "texture" ]);
});


test("unset resource slots are skipped, not collected", () =>
{
  const branch = new BranchHolder();
  branch.child = new LeafHolder();
  branch.child.res = createResource("texture");

  assert.deepEqual(GetResources(branch, []).map(r => r.name), [ "texture" ]);
});


test("the same resource shared by two models is reported once", () =>
{
  const shared = createResource("shared");
  const branch = new BranchHolder();
  branch.res = shared;
  branch.child = new LeafHolder();
  branch.child.res = shared;

  assert.equal(GetResources(branch, []).length, 1);
});


test("runtime resource declarations collect a single reference without a callback", () =>
{
  const model = new LeafHolder();
  model.res = createResource("geometry");
  const out = [createResource("stale")];
  assert.equal(GetResources(model, out), out);
  assert.deepEqual(out, [model.res]);
});


test("runtime resource declarations skip an empty slot and refuse what is not an object of the class", () =>
{
  const model = new LeafHolder();
  model.res = null;
  assert.deepEqual(GetResources(model, []), []);
  // A walk meeting something it cannot enter throws (graph plan § 5 item 12).
  for (const value of [undefined, "resource", new BranchHolder()])
  {
    model.res = value;
    assert.throws(() => GetResources(model, []), TypeError);
  }
});


test("resource collection never reads the removed callback property", () =>
{
  const model = new LeafHolder();
  model.res = createResource("geometry");
  Object.defineProperty(model, "OnGetResources", {
    get() { assert.fail("resource collection must use declarations only"); },
  });
  assert.deepEqual(GetResources(model, []), [model.res]);
});
