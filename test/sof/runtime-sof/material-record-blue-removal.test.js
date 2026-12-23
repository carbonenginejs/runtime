import { GraphWriter } from "../../../npm/dist/blue/formats/graph/GraphWriter.js";
import { BeClasses } from "../../../npm/dist/blue/exposure/registry.js";
import { IRoot as ExposureRoot } from "../../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../../npm/dist/blue/exposure/VarEntry.js";
import { classRows } from "../../support/classRows.js";
import { getRegisteredClassName } from "../../../npm/dist/blue/exposure/className.js";
import { blue, IInitialize, INotify, DictReader, Copier } from "../../../npm/dist/blue/index.js";
import { exposedInterfaces } from "../../support/exposedInterfaces.js";
import { EveSOFDataParameter as Parameter } from "../../../npm/dist/sof/shared/EveSOFDataParameter.js";
import { EveSOFDataParameterBool as Bool } from "../../../npm/dist/sof/shared/EveSOFDataParameterBool.js";
import { EveSOFDataParameterInt as Int } from "../../../npm/dist/sof/shared/EveSOFDataParameterInt.js";
import { EveSOFDataParameterFloat as Float } from "../../../npm/dist/sof/shared/EveSOFDataParameterFloat.js";
import { EveSOFDataParameterVector2 as Vector2 } from "../../../npm/dist/sof/shared/EveSOFDataParameterVector2.js";
import { EveSOFDataParameterVector3 as Vector3 } from "../../../npm/dist/sof/shared/EveSOFDataParameterVector3.js";
import { EveSOFDataParameterColor as Color } from "../../../npm/dist/sof/shared/EveSOFDataParameterColor.js";
import { EveSOFDataAreaMaterial as AreaMaterial } from "../../../npm/dist/sof/shared/EveSOFDataAreaMaterial.js";
import { EveSOFDataMaterial } from "../../../npm/dist/sof/shared/EveSOFDataMaterial.js";
import { EveSOFDataArea } from "../../../npm/dist/sof/shared/EveSOFDataArea.js";
import { EveSOFDataGeneric } from "../../../npm/dist/sof/generic/EveSOFDataGeneric.js";
import { EveSOFData } from "../../../npm/dist/sof/EveSOFData.js";
import { EveSOFDataMgr } from "../../../npm/dist/sof/EveSOFDataMgr.js";
import { EDITFLAGS } from "../../../npm/dist/blue/exposure/consts/index.js";

/** An object's values through the values door, without guids, which are per object. */
const Values = object => BeClasses.graph.GetValues(object, { skipGUIDs: true });

/** An object's persisted members as Graph's writer writes them, defaults included: Carbon's names, `_type`, `_id` and `_ref`. */
function Written(object)
{
  const writer = new GraphWriter();
  writer.skipDefaults = false;
  return JSON.parse(writer.WriteObjectToString(object));
}

const { fieldRow, memberRows } = classRows(ClassInfo);

const cases = [
  [Parameter, "vec4", [1, 2, 3, 4], [1, 2, 3, 4]],
  [Bool, "boolean", true, [1, 1, 1, 1]],
  [Int, "int32", -7, [-7, -7, -7, -7]],
  [Float, "float32", 0.5, [0.5, 0.5, 0.5, 0.5]],
  [Vector2, "vec2", [2, 3], [2, 3, 0, 0]],
  [Vector3, "vec3", [2, 3, 4], [2, 3, 4, 0]],
  [Color, "color", [0.25, 0.5, 0.75, 1], [0.25, 0.5, 0.75, 1]]
];

function parameters()
{
  return cases.map(([Class, , value], index) => {
    const record = new Class(); BeClasses.graph.SetValues(record, {name: "P" + index, value});
    return record;
  });
}

function areaMaterial()
{
  const record = new AreaMaterial();
  BeClasses.graph.SetValues(record, {material1: "steel", material2: "paint", material3: "glass", material4: "trim", colorType: 0});
  return record;
}

test("plain SOF bases and all typed parameters retain exact native self and base queries", () =>
{
  for (const Class of [Parameter, AreaMaterial, ...cases.slice(1).map(item => item[0])])
  {
    const record = blue.classes.CreateInstanceFromName(getRegisteredClassName(Class));
    const typed = Class !== Parameter && Class !== AreaMaterial;
    assert.equal(Object.getPrototypeOf(Class.prototype), typed ? Parameter.prototype : ExposureRoot.prototype);
    assert.deepEqual([...exposedInterfaces(Class)], typed ? [ExposureRoot, Class, Parameter] : [ExposureRoot, Class]);
    assert.equal(BeClasses.DynamicCast(record, Class), record);
    if (typed) assert.equal(BeClasses.DynamicCast(record, Parameter), record);
    assert.equal(BeClasses.DynamicCast(record, IInitialize), null); assert.equal(BeClasses.DynamicCast(record, INotify), null);
    for (const name of ["OnEvent", "__state"]) assert.equal(name in record, false);
    assert.deepEqual(blue.traversal.GetResources(record, []), []);
  }
});

test("native declarations and independent defaults preserve typed values and material chooser", () =>
{
  assert.deepEqual(memberRows(Parameter).map(field => field.name), ["name", "value"]);
  for (const [Class, kind] of cases)
  {
    const a = new Class(), b = new Class(); assert.equal(a.name, "");
    assert.equal(VarEntry.typeNameOf(fieldRow(Class, "value")), kind);
    assert.deepEqual(Array.from(a.GetValue()), [0, 0, 0, 0]);
    if (ArrayBuffer.isView(a.value)) assert.notEqual(a.value, b.value);
    const fields = memberRows(Class);
    assert.deepEqual([...new Set(fields.map(field => field.name))].sort(), ["name", "value"]);
    for (const field of fields) assert.equal(field.editFlags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ | EDITFLAGS.WRITE | EDITFLAGS.PERSIST);
  }
  assert.deepEqual(memberRows(AreaMaterial).map(field => field.name), ["material1", "material2", "material3", "material4", "colorType"]);
  const area = new AreaMaterial(); assert.equal(area.colorType, 12);
  for (const name of ["material1", "material2", "material3", "material4"]) assert.equal(area[name], "");
  assert.equal(fieldRow(AreaMaterial, "colorType").enumType, "trinity.SOFDataFactionColorChooser.ColorType");
  assert.equal(blue.enums.GetEnum(fieldRow(AreaMaterial, "colorType").enumType), AreaMaterial.ColorType);
  assert.deepEqual(AreaMaterial.MaterialType, {MATERIAL1: 0, MATERIAL2: 1, MATERIAL3: 2, MATERIAL4: 3, MATERIAL_MAX: 4});
});

test("actual hydration and virtual Assign preserve every typed conversion and independent return values", () =>
{
  const records = parameters();
  records.forEach((record, index) => {
    const expected = cases[index][3], vector = record.GetValue();
    assert.deepEqual(Array.from(vector), expected);
    assert.deepEqual(record.Assign({}, "Prefix"), {["PrefixP" + index]: expected});
    vector[0] = 99; assert.deepEqual(Array.from(record.GetValue()), expected);
  });
  assert.equal(areaMaterial().Assign().colorType, 0);
});

test("Blue roundtrip and copier retain concrete typed payloads and independent buffers", () =>
{
  for (const record of [...parameters(), areaMaterial()])
  {
    const values = Written(record);
    if (record.constructor !== AreaMaterial) assert.deepEqual(Object.keys(values).sort(), ["_type", "name", "value"]);
    for (const copy of [new DictReader().CreateObject(values), new Copier().CloneTo(record)])
    {
      assert.equal(copy.constructor, record.constructor); assert.deepEqual(copy.Assign(), record.Assign());
      if (ArrayBuffer.isView(record.value)) assert.notEqual(copy.value, record.value);
      for (const field of memberRows(record.constructor))
      {
        assert.ok(Object.hasOwn(values, field.name), field.name + " is persisted");
        assert.deepEqual(copy[field.name], record[field.name]);
      }
    }
  }
});

test("material AssignParameters and Blue copy/values retain typed parameter children", () =>
{
  const owner = new EveSOFDataMaterial(); owner.name = "testMaterial"; owner.parameters.push(...parameters());
  const copy = new EveSOFDataMaterial(); new Copier().CopyTo(owner, copy);
  const assigned = copy.AssignParameters({}, "Prefix"), values = Values(copy);
  cases.forEach(([Class, , input, projected], index) => {
    assert.equal(copy.parameters[index].constructor, Class); assert.notEqual(copy.parameters[index], owner.parameters[index]);
    if (ArrayBuffer.isView(owner.parameters[index].value)) assert.notEqual(copy.parameters[index].value, owner.parameters[index].value);
    assert.deepEqual(assigned["PrefixP" + index], projected);
    assert.deepEqual(values.parameters[index].value, input);
  });
});

test("vector-record composition retains name filtering, overrides and reusable independent storage", () =>
{
  const [base] = parameters(), override = new Parameter(); override.name = base.name; override.value.set([4, 3, 2, 1]);
  const ignored = new Parameter(); ignored.name = "ignored";
  const stale = new Parameter(); stale.name = "stale";
  const reused = new Parameter(); reused.name = base.name; const out = [stale, reused];
  assert.equal(Parameter.combineArrays([base], [override, ignored], out), out);
  assert.deepEqual(out.map(record => record.name), [base.name]); assert.equal(out[0], reused);
  assert.deepEqual(Array.from(out[0].GetValue()), [4, 3, 2, 1]); assert.notEqual(out[0].value, override.value);
  override.value[0] = 99; assert.equal(out[0].value[0], 4);
  Parameter.combineArrays([base], null, out); assert.deepEqual(Array.from(out[0].GetValue()), [1, 2, 3, 4]);
});

test("area material helpers and Blue area copy/values preserve zero selectors and slot overrides", () =>
{
  const base = areaMaterial(), overrides = new AreaMaterial(); overrides.colorType = 0; overrides.material2 = "override";
  base.colorType = 12;
  const reused = new AreaMaterial(); assert.equal(AreaMaterial.combine(base, overrides, reused), reused);
  assert.deepEqual(reused.Assign(), {colorType: 0, material1: "steel", material2: "override", material3: "glass", material4: "trim"});
  assert.equal(AreaMaterial.combine(null, overrides), null);
  assert.deepEqual(new AreaMaterial().Assign({material1: "keep"}), {material1: "keep", colorType: 12});
  const PRIMARY = EveSOFDataArea.AreaType.TYPE_PRIMARY;
  const owner = new EveSOFDataArea(); owner.materials[PRIMARY] = reused;
  const copy = new EveSOFDataArea(); new Copier().CopyTo(owner, copy);
  assert.equal(copy.materials[PRIMARY].constructor, AreaMaterial); assert.notEqual(copy.materials[PRIMARY], reused);
  assert.notEqual(copy.materials, owner.materials);
  const values = Values(copy); assert.equal(values.Primary.material2, "override"); assert.equal(values.Primary.colorType, 0);
});

test("actual manager projects typed parameter vec4s and generic wreck material slots", () =>
{
  const material = new EveSOFDataMaterial(); material.name = "testMaterial"; material.parameters.push(...parameters());
  const data = new EveSOFData(); data.material.push(material); data.generic = new EveSOFDataGeneric(); data.generic.genericWreckMaterial = areaMaterial();
  const manager = new EveSOFDataMgr(); assert.equal(manager.SetData(data), true);
  const projected = manager.GetMaterialData("testMaterial");
  cases.forEach(([, , , value], index) => assert.deepEqual(Array.from(projected.parameters.get("P" + index)), value));
  const wreck = EveSOFDataGeneric.generateGenericData(manager.GetGenericData()).genericWreckMaterialData;
  assert.deepEqual([...wreck.materialNames], [["5:0", "steel"], ["5:1", "paint"], ["5:2", "glass"], ["5:3", "trim"]]);
  assert.equal(wreck.glowColor.get("5:GeneralGlowColor"), 0);
});


test("material values keep constructor defaults on the instance and leave them out when defaults are skipped", () =>
{
  const material = BeClasses.graph.ClassFrom(EveSOFDataMaterial, { name: "name" });
  assert.ok(material instanceof EveSOFDataMaterial);
  assert.equal(material.parameters.length, 0);
  assert.deepEqual(BeClasses.graph.GetValues(material, { skipDefaults: true }), { _type: "EveSOFDataMaterial", name: "name" });
  assert.deepEqual(Values(material), {
    _type: "EveSOFDataMaterial", name: "name", parameters: []
  });
  material.parameters.push(...parameters());
  assert.deepEqual(
    Values(material),
    {
      _type: "EveSOFDataMaterial", name: "name",
      parameters: cases.map(([Class, , value], index) => ({ _type: getRegisteredClassName(Class), name: "P" + index, value }))
    },
    "hydrated parameter subclasses keep the same full values and type tags"
  );
});
