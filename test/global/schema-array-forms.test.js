import assert from "node:assert/strict";
import { test } from "node:test";
import { ImportDist } from "../support/allDistClasses.js";

// The array forms: `.array(length)` on a value type is a list of that value, its row's length the
// count or 0 for any; a counted typed array (`float32Array(6 * 16)`) is one flat array whose row length is the count.
const { type, meta } = await ImportDist("blue/exposure/index.js");
const { exposure: be } = await ImportDist("blue/exposure/be.js");
const { ClassInfo } = await ImportDist("blue/index.js");
const { EDITFLAGS, VARTYPE } = await ImportDist("blue/exposure/consts/index.js");
const { VarEntry } = await ImportDist("blue/exposure/VarEntry.js");

/** The graph's row for a member of a defined class. */
const graphRow = (Class, name) => ClassInfo.exposeToBlue(Class).compiled.ownMembers.find(row => row.name === name);

test("a counted typed array is one flat array, its count on the row Blue and the graph share", () =>
{
  class CountedArrayProbe
  {
    shadowMatrix = new Float32Array(6 * 16);
    anyLength = new Float32Array(0);
  }
  meta.decorateField(CountedArrayProbe, "shadowMatrix", type.float32Array(6 * 16));
  meta.decorateField(CountedArrayProbe, "anyLength", type.float32Array);
  be.define({ name: "CountedArrayProbe", members: [
    [ be.ATTR, "shadowMatrix", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "anyLength", be.READWRITE | be.PERSIST ]
  ] })(CountedArrayProbe);

  const row = ClassInfo.exposeToBlue(CountedArrayProbe).GetEntry("shadowMatrix", EDITFLAGS.PERSIST);
  assert.equal(row.type, VARTYPE.FLOATARRAY);
  assert.equal(row.length, 96);
  assert.equal(row.GetFloatArraySize(), 96);
  assert.equal(graphRow(CountedArrayProbe, "shadowMatrix"), row);
  assert.equal(ClassInfo.exposeToBlue(CountedArrayProbe).GetEntry("anyLength", EDITFLAGS.PERSIST).length, 0);
});

test("a value type's .array is a values list of that value, counted or not", () =>
{
  class ValueArrayProbe
  {
    planes = [];
    targets = [];
  }
  meta.decorateField(ValueArrayProbe, "planes", type.vec4.array(6));
  meta.decorateField(ValueArrayProbe, "targets", type.vec3.array());
  meta.define("ValueArrayProbe")(ValueArrayProbe);

  const planes = graphRow(ValueArrayProbe, "planes");
  assert.equal(planes.length, 6);
  assert.equal(planes.item.length, 4);
  assert.equal(planes.item.type, VARTYPE.FLOATARRAY);
  const targets = graphRow(ValueArrayProbe, "targets");
  assert.equal(targets.length, 0);
  assert.equal(targets.item.length, 3);
});

test("an array of raw structs keeps its items raw structs, opaque, where an array of objects holds roots", () =>
{
  class RawStructArrayProbe
  {
    records = [];
  }
  meta.decorateField(RawStructArrayProbe, "records", type.array({ kind: "rawStruct", className: "RawStructArrayProbe::Record" }));
  meta.define("RawStructArrayProbe")(RawStructArrayProbe);

  assert.equal(graphRow(RawStructArrayProbe, "records").item.type, VARTYPE.RAWSTRUCT);
});

test("the double vectors are Carbon's DOUBLEARRAY (BlueTypeTraits.h:66-71)", () =>
{
  class DoubleVectorProbe
  {
    position = new Float64Array(3);
  }
  meta.decorateField(DoubleVectorProbe, "position", type.vec3d);
  be.define({ name: "DoubleVectorProbe", members: [ [ be.ATTR, "position", be.READWRITE | be.PERSIST ] ] })(DoubleVectorProbe);

  const row = ClassInfo.exposeToBlue(DoubleVectorProbe).GetEntry("position", EDITFLAGS.PERSIST);
  assert.equal(row.type, VARTYPE.DOUBLEARRAY);
  assert.equal(row.GetDoubleArraySize(), 3);
});

test("a declared count is a positive integer", () =>
{
  assert.throws(() => type.float32Array(0), /positive integer/);
  assert.throws(() => type.vec3.array(1.5), /positive integer/);
  // `@type.vec3.array` without the call would run as the field's decorator and replace its initializer.
  assert.throws(() => type.vec3.array(undefined, { kind: "field", name: "x" }), /write type\.vec3\.array\(\)/);
});

test("a double vector read from plain data is a Float64Array of the exact doubles", async () =>
{
  const { DictReader } = await ImportDist("blue/formats/graph/DictReader.js");
  class DoubleVectorRead
  {
    position = new Float64Array(3);
    size = new Float64Array(2);
  }
  meta.decorateField(DoubleVectorRead, "position", type.vec3d);
  meta.decorateField(DoubleVectorRead, "size", type.vec2d);
  be.define({ name: "DoubleVectorRead", members: [
    [ be.ATTR, "position", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "size", be.READWRITE | be.PERSIST ]
  ] })(DoubleVectorRead);

  const object = new DoubleVectorRead();
  new DictReader().ReadIRoot(object, { position: [ 0.1, 0.2, 0.3 ], size: [ 640, 480 ] });
  assert.ok(object.position instanceof Float64Array);
  assert.deepEqual(Array.from(object.position), [ 0.1, 0.2, 0.3 ]);
  assert.ok(object.size instanceof Float64Array);
});

test("a subclass that declares a member's type again does not inherit its count", () =>
{
  class CountBase
  {
    planes = [];
  }
  meta.decorateField(CountBase, "planes", type.vec4.array(6));
  meta.define("CountBase")(CountBase);
  class CountRedeclared extends CountBase {}
  meta.decorateField(CountRedeclared, "planes", type.vec4.array());
  meta.define("CountRedeclared")(CountRedeclared);

  assert.equal(graphRow(CountRedeclared, "planes").length, 0);

  // A reference re-declared as a value keeps nothing of the reference.
  class ReferenceBase { target = null; }
  meta.decorateField(ReferenceBase, "target", type.object.ref("CountBase"));
  meta.define("ReferenceBase")(ReferenceBase);
  class ReferenceAsValue extends ReferenceBase { target = 0; }
  meta.decorateField(ReferenceAsValue, "target", type.float32);
  meta.define("ReferenceAsValue")(ReferenceAsValue);
  assert.equal(VarEntry.typeNameOf(graphRow(ReferenceAsValue, "target")), "float32");
});

test("a type re-declared on a subclass is its own declaration: the base's flags fact does not carry over", async () =>
{
  class FlagsBase { mask = 0; }
  meta.decorateField(FlagsBase, "mask", type.flags({ A: 1, B: 2 }));
  meta.define("FlagsBase")(FlagsBase);
  class FlagsRedeclared extends FlagsBase {}
  meta.decorateField(FlagsRedeclared, "mask", type.uint32);
  meta.define("FlagsRedeclared")(FlagsRedeclared);
  class FlagsAsFloat extends FlagsBase { mask = 0; }
  meta.decorateField(FlagsAsFloat, "mask", type.float32);
  meta.define("FlagsAsFloat")(FlagsAsFloat);

  const { EDITFLAGS } = await ImportDist("blue/exposure/consts/index.js");
  const flagsBit = Class => (graphRow(Class, "mask").editFlags & EDITFLAGS.FLAGS) !== 0;
  // A definition comes from the class itself, never from JavaScript extends.
  assert.equal(flagsBit(FlagsBase), true);
  assert.equal(flagsBit(FlagsRedeclared), false);
  assert.equal(flagsBit(FlagsAsFloat), false);
});
