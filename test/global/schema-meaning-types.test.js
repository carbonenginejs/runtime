import assert from "node:assert/strict";
import test from "node:test";
import { CjsSchema, meta, type } from "../../src/blue/schema/index.js";
import { normalizeCarbonValue, coerceCarbonMathInto } from "../../src/blue/schema/types/carbonTypes.js";
import { VarEntry } from "../../src/global/blueexposure/VarEntry.js";
import { VARTYPE } from "../../src/global/consts/blue.js";
import { ClassInfoUI } from "../../src/global/blueexposure/ClassInfoUI.js";
import { VarEntryUI } from "../../src/global/blueexposure/VarEntryUI.js";
import { exposure as be } from "#be";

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
  definitions.packed = [type.vec4, be.mapAttribute(be.READWRITE), meta.ui({
    components: ["speed", "size", "opacity", "age"],
    description: "Particle channels"
  })];
  class Manual {}
  meta.define(Manual, { name: "MeaningManual", fields: definitions });
  class Decorated {}
  const metadata = {};
  for (const [name, decorators] of Object.entries(definitions))
  {
    for (const decorator of Array.isArray(decorators) ? decorators : [decorators])
      decorator(undefined, { kind: "field", name, metadata, addInitializer() {} });
  }
  meta.define({ name: "MeaningStage3" })(Decorated, { kind: "class", metadata });
  class Applied {}
  for (const [name, decorators] of Object.entries(definitions))
    for (const decorator of Array.isArray(decorators) ? decorators : [decorators]) decorator(Applied.prototype, name);
  meta.define(Applied, { name: "MeaningApplied" });
  const records = Type => CjsSchema.getSchema(Type).members.map(({ declaringClass, ...field }) => field);
  assert.deepEqual(records(Decorated), records(Manual));
  assert.deepEqual(records(Applied), records(Manual));
  const flags = CjsSchema.getField(Manual, "flags");
  assert.equal(flags.type.kind, "uint32");
  assert.equal(flags.type.flags, true);
  assert.notEqual(flags.enum, undefined);
  assert.equal(normalizeCarbonValue(-1, flags.type), 4294967295);
  const packed = CjsSchema.getField(Manual, "packed");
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
  meta.define(Pointers, { name: "RetiredKindsPointers", fields: {
    strong: type.rootRef("RetiredKindsPointers"), weak: type.object.weak("RetiredKindsPointers")
  } });
  assert.equal(CjsSchema.getField(Pointers, "strong").type.kind, "rootRef");
  assert.equal(CjsSchema.getField(Pointers, "weak").type.kind, "rootWeak");
  assert.equal(VarEntry.declaredMemberType(CjsSchema.getField(Pointers, "weak").type).type, VARTYPE.IROOTWEAKREF);
  for (const [ type, message ] of [
    [ { kind: "objectRef", className: "X" }, /"objectRef" is retired; Carbon's name is "rootRef"/ ],
    [ { kind: "model", className: "X" }, /"model" is retired; Carbon's name is "rootRef"/ ],
    [ { kind: "weakRef", className: "X" }, /"weakRef" is retired; Carbon's name is "rootWeak"/ ],
    [ { kind: "list", itemType: { kind: "objectRef", className: "X" } }, /"objectRef" is retired/ ]
  ])
  {
    class Stale {}
    assert.throws(() => meta.define(Stale, { name: "RetiredKindsStale", fields: [ { name: "value", type } ] }), message);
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
