import assert from "node:assert/strict";
import { test } from "node:test";
import { ImportDist } from "../support/allDistClasses.js";

// A dictionary member (Carbon's IBlueDict, `DictReader::ReadDict`, blue/src/DictReader.cpp:479-530) holds objects:
// each value is built as `ReadIRootClass` builds an object member, so its own typed members coerce. The default
// values mode reads it so, as the declared mode does.
const { type, meta } = await ImportDist("blue/schema/index.js");
const { exposure: be } = await ImportDist("global/blueexposure/be.js");
const { DictReader } = await ImportDist("blue/formats/graph/DictReader.js");

class DictMapRecordProbe
{
  rotation = new Float64Array(3);
}
meta.decorateField(DictMapRecordProbe, "rotation", type.vec3d);
meta.define({ name: "DictMapRecordProbe", members: [ [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ] ] })(DictMapRecordProbe);

class DictMapOwnerProbe
{
  value = new Map();
}
meta.decorateField(DictMapOwnerProbe, "value", type.map({ kind: "rootRef", className: "DictMapRecordProbe" }));
meta.define({ name: "DictMapOwnerProbe", members: [ [ be.ATTR, "value", be.READWRITE | be.PERSIST ] ] })(DictMapOwnerProbe);

test("a map of a record class builds each plain value as a record in the default mode", () =>
{
  const owner = new DictMapOwnerProbe();
  new DictReader().ReadIRoot(owner, { value: { Jaw: { rotation: [ 0.4, 0.5, 0.6 ] } } });

  assert.ok(owner.value instanceof Map);
  const jaw = owner.value.get("Jaw");
  assert.ok(jaw instanceof DictMapRecordProbe, "a record of the declared class, not a plain Object");
  assert.ok(jaw.rotation instanceof Float64Array, "its vec3d member coerces to Carbon's DOUBLEARRAY");
  assert.deepEqual(Array.from(jaw.rotation), [ 0.4, 0.5, 0.6 ]);
});

test("the declared mode reads the same map to the same records", () =>
{
  const owner = new DictMapOwnerProbe();
  new DictReader().ReadIRoot(owner, { value: { Jaw: { rotation: [ 0.4, 0.5, 0.6 ] } } });

  const jaw = owner.value.get("Jaw");
  assert.ok(jaw instanceof DictMapRecordProbe);
  assert.ok(jaw.rotation instanceof Float64Array);
});

