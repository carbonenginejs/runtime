// A registered class's member table is built once, at registration, and
// fixed after it: Carbon's ClassInfo -> BlueRttiType, built once and cached
// (blueexposure/BlueClasses.cpp:586-593).

import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema, meta, type } from "../../../src/blue/schema/index.js";
const be = CjsSchema.exposure;


test("lookups on a registered class return the one table registration built", () =>
{
  class Base {}
  meta.decorateField(Base, "count", be.mapAttribute(be.PERSIST), type.uint32);
  meta.define(Base, { name: "RegistrationBase" });

  class Derived extends Base {}
  meta.decorateField(Derived, "label", be.mapAttribute(be.PERSIST), type.string);
  meta.define(Derived, { name: "RegistrationDerived" });

  const first = CjsSchema.getField(Derived, "count");
  assert.equal(CjsSchema.getField(Derived, "count"), first, "no merge per call: the same record comes back");
  assert.deepEqual(CjsSchema.getSchema(Derived).fields.map(field => field.name), [ "count", "label" ], "base first");
});

test("adding a field to a registered class is an error, not an invalidation", () =>
{
  class Sealed { Late() {} }
  meta.decorateField(Sealed, "value", be.mapAttribute(be.PERSIST), type.float32);
  meta.define(Sealed, { name: "RegistrationSealed" });

  assert.throws(() => meta.decorateField(Sealed, "late", be.mapAttribute(be.PERSIST), type.float32), /after it registered/u);
  assert.throws(() => CjsSchema.defineField(Sealed, "value", "edit", { readonly: true }), /after it registered/u);
  meta.decorateMethod(Sealed, "Late", meta.noop);
  assert.ok(CjsSchema.getMethod(Sealed, "Late"), "method provenance is not flattened, so it may still arrive");
  assert.throws(() => meta.define(Sealed, { name: "RegistrationSealed" }), /already registered/u);
  assert.equal(CjsSchema.getField(Sealed, "late"), null);
});

test("a class registering below an unregistered base carries the base's fields", () =>
{
  class Root {}
  meta.decorateField(Root, "root", be.mapAttribute(be.PERSIST), type.uint32);
  meta.define(Root, { name: "RegistrationRoot" });

  class Middle extends Root {}
  meta.decorateField(Middle, "middle", be.mapAttribute(be.PERSIST), type.uint32);

  class Leaf extends Middle {}
  meta.decorateField(Leaf, "leaf", be.mapAttribute(be.PERSIST), type.uint32);
  meta.define(Leaf, { name: "RegistrationLeaf" });

  assert.deepEqual(CjsSchema.getSchema(Leaf).fields.map(field => field.name), [ "root", "middle", "leaf" ]);
  assert.ok(CjsSchema.getField(Leaf, "middle"));
});

test("hidden inherited fields are fixed at registration too", () =>
{
  class Visible {}
  meta.decorateField(Visible, "shown", be.mapAttribute(be.PERSIST), type.uint32);
  meta.decorateField(Visible, "hidden", be.mapAttribute(be.PERSIST), type.uint32);
  meta.define(Visible, { name: "RegistrationVisible" });

  class Hiding extends Visible {}
  CjsSchema.hideInherited([ "hidden" ])(Hiding);
  meta.define(Hiding, { name: "RegistrationHiding" });

  assert.equal(CjsSchema.getField(Hiding, "hidden"), null);
  assert.equal(CjsSchema.isFieldHidden(Hiding, "hidden"), true);
  assert.throws(() => CjsSchema.hideInherited([ "shown" ])(Hiding), /after it registered/u);
});
