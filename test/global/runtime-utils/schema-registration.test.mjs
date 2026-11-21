// A registered class's member table is built once, at registration, and
// fixed after it: Carbon's ClassInfo -> BlueRttiType, built once and cached
// (blueexposure/BlueClasses.cpp:586-593).

import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema, meta, type } from "../../../src/blue/schema/index.js";
import { ClassInfo } from "../../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../../src/blue/schema/types/index.js";
import { classRows } from "../../support/classRows.js";
const { fieldRow, rowsOf } = classRows(ClassInfo, carbonTypeOfEntry);
const be = CjsSchema.exposure;


test("lookups on a registered class return the one table registration built", () =>
{
  class Base {}
  meta.decorateField(Base, "count", be.mapAttribute(be.PERSIST), type.uint32);
  meta.define(Base, { name: "RegistrationBase" });

  class Derived extends Base {}
  meta.decorateField(Derived, "label", be.mapAttribute(be.PERSIST), type.string);
  meta.define({ name: "RegistrationDerived", chainTo: Base })(Derived);

  const first = fieldRow(Derived, "count");
  assert.equal(fieldRow(Derived, "count"), first, "no merge per call: the same record comes back");
  assert.deepEqual(rowsOf(Derived).map(field => field.name), [ "label", "count" ], "the class's rows, then its exposure parent's");
});

test("adding a field to a registered class is an error, not an invalidation", () =>
{
  class Sealed { Late() {} }
  meta.decorateField(Sealed, "value", be.mapAttribute(be.PERSIST), type.float32);
  meta.define(Sealed, { name: "RegistrationSealed" });

  assert.throws(() => meta.decorateField(Sealed, "late", be.mapAttribute(be.PERSIST), type.float32), /after it registered/u);
  assert.throws(() => CjsSchema.defineField(Sealed, "value", "edit", { readonly: true }), /after it registered/u);
  assert.throws(() => meta.define(Sealed, { name: "RegistrationSealed" }), /already registered/u);
  assert.equal(fieldRow(Sealed, "late"), null);
});

test("a class registering below an unregistered base: the base's exposure is not the class's rows", () =>
{
  class Root {}
  meta.decorateField(Root, "root", be.mapAttribute(be.PERSIST), type.uint32);
  meta.define(Root, { name: "RegistrationRoot" });

  class Middle extends Root {}
  meta.decorateField(Middle, "middle", be.mapAttribute(be.PERSIST), type.uint32);

  class Leaf extends Middle {}
  meta.decorateField(Leaf, "leaf", be.mapAttribute(be.PERSIST), type.uint32);
  meta.define({ name: "RegistrationLeaf", chainTo: Root })(Leaf);

  // An exposure block's rows are its own class's (EXPOSURE_BEGIN/END per class); Middle has none, so its mapped
  // member is not Leaf's row. Leaf's chain reaches Root.
  assert.deepEqual(rowsOf(Leaf).map(field => field.name), [ "leaf", "root" ]);
  assert.equal(fieldRow(Leaf, "middle"), null);
});
