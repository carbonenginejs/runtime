import assert from "node:assert/strict";
import test from "node:test";
import { meta, type } from "../../src/blue/schema/index.js";
import { ClassInfo } from "../../src/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../src/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { normalizeCarbonValue, coerceCarbonMathInto } from "../../src/blue/schema/types/carbonTypes.js";
import { VarEntry } from "../../src/global/blueexposure/VarEntry.js";
import { EDITFLAGS, VARTYPE } from "../../src/global/consts/blue.js";
import { ClassInfoUI } from "../../src/global/blueexposure/ClassInfoUI.js";
import { VarEntryUI } from "../../src/global/blueexposure/VarEntryUI.js";
import { exposure as be } from "#be";
import { fieldDecorator } from "../../src/global/blueexposure/type.js";
const { fieldRow, fieldType, memberRows } = classRows(ClassInfo, carbonTypeOfEntry);

test("math values compare at the declared storage precision before reporting a change", () =>
{
  const single = { kind: "vector3", scalar: "float32", length: 3 };
  const double = { kind: "vector3", scalar: "float64", length: 3 };
  const values = [0.1, 0.2, 0.3];
  const target = normalizeCarbonValue(values, single);
  assert.equal(coerceCarbonMathInto(target, values, single), false);
  assert.equal(coerceCarbonMathInto(target, [0.1 + 1e-10, 0.2, 0.3], single), false);
  assert.equal(coerceCarbonMathInto(target, [0.5, 0.2, 0.3], single), true);
  assert.equal(coerceCarbonMathInto(target, [0.5, 0.2, 0.3], single), false);
  const precise = normalizeCarbonValue(values, double);
  assert.equal(coerceCarbonMathInto(precise, [0.1 + 1e-10, 0.2, 0.3], double), true);
});

test("semantic type decorators nothing used are gone; Carbon's math types remain", () =>
{
  for (const removed of [ "rgb", "rgba", "linear", "local", "world", "translation", "rotation", "scale", "mixed" ])
    assert.equal(type[removed], undefined, removed);
  for (const kept of [ "color", "quat", "vec2", "vec3", "vec4", "mat4" ]) assert.equal(typeof type[kept], "function", kept);
});

test("Stage-3, decorator calls and manual declarations agree for compound flags and component labels", () =>
{
  const definitions = {};
  definitions.flags = type.flags({ A: 1, B: 2 });
  definitions.words = type.uint32Array;
  definitions.packed = [type.vec4, meta.ui({
    components: ["speed", "size", "opacity", "age"],
    description: "Particle channels"
  })];
  class Manual {}
  const members = [ [ be.ATTR, "packed", be.READWRITE ] ];
  for (const [name, decorators] of Object.entries(definitions))
    meta.decorateField(Manual, name, ...(Array.isArray(decorators) ? decorators : [decorators]));
  meta.define(Manual, { name: "MeaningManual", members });
  // In decorator syntax the row is a line of the bag; the member's decorators declare its type and UI.
  class Decorated {}
  const metadata = {};
  for (const [name, decorators] of Object.entries(definitions))
  {
    for (const decorator of Array.isArray(decorators) ? decorators : [decorators])
      decorator(undefined, { kind: "field", name, metadata, addInitializer() {} });
  }
  meta.define({ name: "MeaningStage3", members })(Decorated, { kind: "class", metadata });
  class Applied {}
  for (const [name, decorators] of Object.entries(definitions))
    for (const decorator of Array.isArray(decorators) ? decorators : [decorators]) decorator(Applied.prototype, name);
  meta.define(Applied, { name: "MeaningApplied", members });
  // Each row's facts without its owner (the three classes differ).
  const records = Type => memberRows(Type).map(row => ({ name: row.name, key: row.key, index: row.index, role: row.role,
    type: carbonTypeOfEntry(row), flags: row.flags, editFlags: row.editFlags, origin: row.origin, enumType: row.enumType }));
  assert.deepEqual(records(Decorated), records(Manual));
  assert.deepEqual(records(Applied), records(Manual));
  const flags = fieldRow(Manual, "flags");
  assert.equal(carbonTypeOfEntry(flags).kind, "uint32");
  assert.equal((flags.flags & EDITFLAGS.FLAGS) !== 0, true);
  assert.equal(normalizeCarbonValue(-1, carbonTypeOfEntry(flags)), 4294967295);
  const packed = fieldRow(Manual, "packed");
  for (const Type of [ Manual, Decorated, Applied ])
  {
    const ui = ClassInfoUI.getData(Type).members.find(member => member.name === "packed").ui;
    assert.deepEqual(ui.components, {x:{name:"speed"},y:{name:"size"},z:{name:"opacity"},w:{name:"age"}});
    assert.equal(ui.description, "Particle channels");
  }
});

test("object pointers are Carbon's rootRef and rootWeak; the retired kinds fail where they are declared", () =>
{
  for (const retired of [ "model", "objectRef", "weakRef" ]) assert.equal(type[retired], undefined);
  class Pointers {}
  meta.decorateField(Pointers, "strong", type.rootRef("RetiredKindsPointers"));
  meta.decorateField(Pointers, "weak", type.object.weak("RetiredKindsPointers"));
  meta.define(Pointers, { name: "RetiredKindsPointers" });
  assert.equal(fieldType(Pointers, "strong").kind, "rootRef");
  assert.equal(fieldType(Pointers, "weak").kind, "rootWeak");
  assert.equal(VarEntry.declaredMemberType(fieldType(Pointers, "weak")).type, VARTYPE.IROOTWEAKREF);
  for (const [ type, message ] of [
    [ { kind: "objectRef", className: "X" }, /"objectRef" is retired; Carbon's name is "rootRef"/ ],
    [ { kind: "model", className: "X" }, /"model" is retired; Carbon's name is "rootRef"/ ],
    [ { kind: "weakRef", className: "X" }, /"weakRef" is retired; Carbon's name is "rootWeak"/ ],
    [ { kind: "list", itemType: { kind: "objectRef", className: "X" } }, /"objectRef" is retired/ ]
  ])
  {
    class Stale {}
    meta.decorateField(Stale, "value", fieldDecorator("type", type));
    assert.throws(() => meta.define(Stale, { name: "RetiredKindsStale" }), message);
  }
});

test("component labels require valid explicit declarations; type.custom is gone", () =>
{
  assert.equal(type.custom, undefined);
  assert.equal(Object.hasOwn(meta.ui, "readOnly"), false, "editability is Blue WRITE; Carbon has no read-only annotation");
  assert.throws(() => VarEntryUI.normalizeComponents(["x", 2]), /string labels/);
  assert.throws(() => VarEntryUI.normalizeComponents(["a", "b", "c", "d", "e"]), /four/);
  assert.equal(VarEntry.declaredMemberType({ kind: "uint32", binary: true }).type, VARTYPE.BINARYBLOCK);
  // A typed array has its trait's VARTYPE, ours from 100 where Carbon has none (graph plan 2.2); Blue's readers refuse ours.
  assert.equal(VarEntry.declaredMemberType({ kind: "typedArray", arrayType: "Uint32Array" }).type, VARTYPE.UINT32ARRAY);
  assert.equal(VarEntry.declaredMemberType({ kind: "typedArray", arrayType: "Float32Array", length: 96 }).length, 96);
});

test("abstract methods throw while subclass implementations are preserved", () =>
{
  // meta.requires is retired (ruling 2026-10-17): an abstract method is
  // declared on its class and meta.abstract installs the throwing body.
  class Contract { Existing() { return "existing"; } Missing(_value) {} Second() {} }
  meta.decorateMethod(Contract, "Missing", meta.abstract);
  meta.decorateMethod(Contract, "Second", meta.abstract);
  meta.define(Contract, {name:"NamedRequirementContract"});
  class Consumer extends Contract {}
  meta.define(Consumer, {name:"NamedRequirementConsumer"});
  const value = new Consumer();
  assert.equal(value.Existing(), "existing");
  assert.throws(() => value.Missing(), /NamedRequirementConsumer does not implement NamedRequirementContract\.Missing\(value\)/);
  assert.throws(() => value.Second(), /Second/);
  assert.equal(meta.requires, undefined);
});
