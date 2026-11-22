import assert from "node:assert/strict";
import { test } from "node:test";
import { ImportDist } from "../support/allDistClasses.js";

// A dictionary member (Carbon's IBlueDict, `DictReader::ReadDict`, blue/src/DictReader.cpp:479-530) holds objects:
// each value is built as `ReadIRootClass` builds an object member, so its own typed members coerce. The default
// values mode reads it so, as the declared mode does.
const { CjsSchema, type, meta } = await ImportDist("blue/schema/index.js");
const { exposure: be } = await ImportDist("blue/exposure/be.js");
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
  new DictReader().ReadInto(owner, { value: { Jaw: { rotation: [ 0.4, 0.5, 0.6 ] } } }, null);

  assert.ok(owner.value instanceof Map);
  const jaw = owner.value.get("Jaw");
  assert.ok(jaw instanceof DictMapRecordProbe, "a record of the declared class, not a plain Object");
  assert.ok(jaw.rotation instanceof Float64Array, "its vec3d member coerces to Carbon's DOUBLEARRAY");
  assert.deepEqual(Array.from(jaw.rotation), [ 0.4, 0.5, 0.6 ]);
});

test("map values keep the reader's anchors, aliases and live references, and a null leaves its key out", () =>
{
  const owner = new DictMapOwnerProbe();
  const live = new DictMapRecordProbe();
  new DictReader().ReadInto(owner, { value: {
    first: { _id: 1, rotation: [ 1, 2, 3 ] },
    back: { _ref: 1 },
    ahead: { _ref: 2 },
    none: null,
    live,
    later: { _id: 2, rotation: [ 4, 5, 6 ] }
  } }, null);

  // A null value leaves its key out, as Carbon's Black and Yaml ReadDict do (BlackReader.cpp:522-526).
  assert.deepEqual([ ...owner.value.keys() ], [ "first", "back", "ahead", "live", "later" ]);
  assert.equal(owner.value.get("back"), owner.value.get("first"));
  assert.equal(owner.value.get("ahead"), owner.value.get("later"), "a forward alias resolves when the read ends");
  assert.ok(owner.value.get("later") instanceof DictMapRecordProbe);
  assert.equal(owner.value.has("none"), false);
  assert.equal(owner.value.get("live"), live);
});

test("the declared mode reads the same map to the same records", () =>
{
  const owner = new DictMapOwnerProbe();
  new DictReader({ declarations: true }).ReadInto(owner, { value: { Jaw: { rotation: [ 0.4, 0.5, 0.6 ] } } }, null);

  const jaw = owner.value.get("Jaw");
  assert.ok(jaw instanceof DictMapRecordProbe);
  assert.ok(jaw.rotation instanceof Float64Array);
});

test("a map of an interface keeps plain values, which no declared class can be built for", () =>
{
  class DictMapInterfaceProbe {}
  CjsSchema.exposure.interface("DictMapInterfaceProbe")(DictMapInterfaceProbe);
  class DictMapInterfaceOwner
  {
    parameters = new Map();
  }
  meta.decorateField(DictMapInterfaceOwner, "parameters", type.map({ kind: "rootRef", className: "DictMapInterfaceProbe" }));
  meta.define({ name: "DictMapInterfaceOwner", members: [ [ be.ATTR, "parameters", be.READWRITE | be.PERSIST ] ] })(DictMapInterfaceOwner);

  const owner = new DictMapInterfaceOwner();
  new DictReader().ReadInto(owner, { parameters: { Gloss: { name: "Gloss", value: 0.5 } } }, null);
  assert.deepEqual({ ...owner.parameters.get("Gloss") }, { name: "Gloss", value: 0.5 });
});
