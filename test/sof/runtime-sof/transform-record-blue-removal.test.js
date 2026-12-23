import { GraphWriter } from "../../../npm/dist/blue/formats/graph/GraphWriter.js";
import { GraphReader } from "../../../npm/dist/blue/formats/graph/GraphReader.js";
import { BeClasses } from "../../../npm/dist/blue/exposure/registry.js";
import { ClassInfoUI } from "../../../npm/dist/blue/exposure/ClassInfoUI.js";
import { IRoot as ExposureRoot } from "../../../npm/dist/blue/exposure/IRoot.js";
import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../../npm/dist/blue/exposure/ClassInfo.js";

import { classRows } from "../../support/classRows.js";
import { getRegisteredClassName } from "../../../npm/dist/blue/exposure/className.js";
import { blue, IInitialize, INotify, DictReader, Copier } from "../../../npm/dist/blue/index.js";
import { exposedInterfaces } from "../../support/exposedInterfaces.js";
import { EveSOFDataTransform as Transform } from "../../../npm/dist/sof/shared/EveSOFDataTransform.js";
import { EveSofDataMeshInstance as Instance } from "../../../npm/dist/sof/shared/EveSofDataMeshInstance.js";
import { EveSOFDataInstancedMesh } from "../../../npm/dist/sof/shared/EveSOFDataInstancedMesh.js";
import { EveSOFDataHullLocatorSet } from "../../../npm/dist/sof/hull/EveSOFDataHullLocatorSet.js";
import { EveSOFDataHull } from "../../../npm/dist/sof/hull/EveSOFDataHull.js";
import { EveSOFData } from "../../../npm/dist/sof/EveSOFData.js";
import { EveSOFDataGeneric } from "../../../npm/dist/sof/generic/EveSOFDataGeneric.js";
import { EveSOFDataMgr } from "../../../npm/dist/sof/EveSOFDataMgr.js";
import { EDITFLAGS, BlueStructureDataType as T } from "../../../npm/dist/blue/exposure/consts/index.js";

/** An object's values through the values door, without guids, which are per object. */
const Values = object => BeClasses.graph.GetValues(object, { skipGUIDs: true });

/** An object's persisted members as Graph's writer writes them, defaults included: Carbon's names, `_type`, `_id` and `_ref`. */
function Written(object)
{
  const writer = new GraphWriter();
  writer.skipDefaults = false;
  return JSON.parse(writer.WriteObjectToString(object));
}

const { memberRows, methodRow } = classRows(ClassInfo);

const rotation = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
const position = [5, 7, 11], scaling = [2, 3, 4];

function near(actual, expected)
{
  assert.equal(actual.length, expected.length);
  expected.forEach((value, index) => assert.ok(Math.abs(actual[index] - value) < 1e-5, `component ${index}: ${actual[index]} != ${value}`));
}

function records()
{
  const transform = new Transform();
  BeClasses.graph.SetValues(transform, {position, rotation, scaling, boneIndex: -1});
  return {transform};
}

function catalog()
{
  const data = new EveSOFData();
  BeClasses.graph.SetValues(data, {
    hull: [{
      _type: "EveSOFDataHull", name: "fixtureHull",
      locatorSets: [{_type: "EveSOFDataHullLocatorSet", name: "hardpoints", locators: [
        {_type: "EveSOFDataTransform", position, rotation, scaling, boneIndex: -1}
      ]}],
      instancedMeshes: [{_type: "EveSOFDataInstancedMesh", name: "antenna", geometryResPath: "res:/test/antenna.gr2", instances: [
        {_type: "EveSofDataMeshInstance", translation: position, rotation, scaling, boneIndex: 6}
      ]}]
    }],
    generic: {_type: "EveSOFDataGeneric"}
  });
  return data;
}

function children(data)
{
  const hull = data.hull[0];
  return {hull, locatorSet: hull.locatorSets[0], mesh: hull.instancedMeshes[0], transform: hull.locatorSets[0].locators[0], instance: hull.instancedMeshes[0].instances[0]};
}

test("SOF transform exposes its native self table while the packed instance remains a plain registered struct", () =>
{
  for (const Class of [Transform, Instance])
  {
    const record = blue.classes.CreateInstanceFromName(getRegisteredClassName(Class));
    assert.equal(record.constructor, Class);
    assert.equal(Object.getPrototypeOf(Class.prototype), Class === Transform ? ExposureRoot.prototype : Object.prototype);
    assert.deepEqual([...exposedInterfaces(Class)], Class === Transform ? [ExposureRoot, Transform] : []);
    assert.equal(BeClasses.DynamicCast(record, Class), record);
    assert.equal(BeClasses.DynamicCast(record, IInitialize), null); assert.equal(BeClasses.DynamicCast(record, INotify), null);
    for (const name of ["OnEvent", "__state", "Update", "Initialize"])
      assert.equal(name in record, false, name);
    assert.deepEqual(blue.traversal.GetResources(record, []), []);
  }
});

test("transform native declaration order and editor flags stay distinct from struct transport declarations", () =>
{
  const transformFields = memberRows(Transform);
  assert.deepEqual(transformFields.map(field => field.name), ["position", "rotation", "scaling", "boneIndex"]);
  for (const field of transformFields) assert.equal(field.editFlags & (EDITFLAGS.MODMASK | EDITFLAGS.SERMASK), EDITFLAGS.READ | EDITFLAGS.WRITE | EDITFLAGS.PERSIST);
  assert.equal(ClassInfoUI.getData(Transform).members.find(member => member.name === "boneIndex").ui.widget, "boneindex");
  // The packed instance is a structure record: its layout, not rows, is what persists (EveSOFData.cpp:123-129).
  assert.deepEqual(ClassInfo.getData(Instance).structureDefinition.map(field => [field.name, field.dataType, field.offset]), [
    ["rotation", T.FLOAT32_4, 0], ["scaling", T.FLOAT32_3, 16], ["translation", T.FLOAT32_3, 28], ["boneIndex", T.INT32_1, 40]
  ]);
  // GetTransform is ours: it carries no blue stamp, so the schema records nothing for it.
  assert.equal(methodRow(Transform, "GetTransform"), null);
});

test("native transform defaults and retained JavaScript struct defaults own independent buffers", () =>
{
  for (const Class of [Transform, Instance])
  {
    const first = new Class(), second = new Class(), translationName = Class === Transform ? "position" : "translation";
    assert.deepEqual(Array.from(first.rotation), [0, 0, 0, 1]); assert.deepEqual(Array.from(first.scaling), [1, 1, 1]);
    assert.deepEqual(Array.from(first[translationName]), [0, 0, 0]); assert.equal(first.boneIndex, Class === Transform ? -1 : 0);
    for (const name of ["rotation", "scaling", translationName]) assert.notEqual(first[name], second[name]);
    first.rotation[0] = 5; first.scaling[0] = 9; first[translationName][0] = 8;
    assert.equal(second.rotation[0], 0); assert.equal(second.scaling[0], 1); assert.equal(second[translationName][0], 0);
  }
});

test("retained transform convenience preserves nonidentity rotation scale and output ownership", () =>
{
  const {transform} = records(), out = new Float32Array(16);
  assert.equal(transform.GetTransform(out), out);
  near(out, [0, 2, 0, 0, -3, 0, 0, 0, 0, 0, 4, 0, 5, 7, 11, 1]);
  transform.boneIndex = 17;
  assert.equal(transform.GetTransform(out), out);
  near(out, [0, 2, 0, 0, -3, 0, 0, 0, 0, 0, 4, 0, 5, 7, 11, 1]);
});

test("the values door populates the registered records through their owning hull graph", () =>
{
  const data = catalog(), {hull, locatorSet, mesh, transform, instance} = children(data);
  assert.equal(data.generic.constructor, EveSOFDataGeneric); assert.equal(hull.constructor, EveSOFDataHull);
  assert.equal(locatorSet.constructor, EveSOFDataHullLocatorSet); assert.equal(mesh.constructor, EveSOFDataInstancedMesh);
  assert.equal(transform.constructor, Transform); assert.equal(instance.constructor, Instance);
  near(transform.rotation, rotation); near(instance.rotation, rotation);
  assert.deepEqual(Array.from(transform.position), position); assert.deepEqual(Array.from(instance.translation), position);
  assert.equal(transform.boneIndex, -1); assert.equal(instance.boneIndex, 6);
});

test("Blue copy and persisted dictionary roundtrip detach every transform and struct component", () =>
{
  const assertDetached = (copy, record, translationName) =>
  {
    assert.equal(copy.constructor, record.constructor); assert.equal(copy.boneIndex, record.boneIndex);
    for (const name of ["rotation", "scaling", translationName])
    {
      assert.notEqual(copy[name], record[name]); assert.deepEqual(Array.from(copy[name]), Array.from(record[name]));
    }
  };

  const {transform} = records();
  const values = Written(transform);
  for (const field of memberRows(Transform)) assert.ok(Object.hasOwn(values, field.name), field.name);
  for (const copy of [new DictReader().CreateObject(values), new Copier().CloneTo(transform)])
    assertDetached(copy, transform, "position");

  // A structure record has no identity of its own: it is read, written and copied through its owner's list.
  const mesh = new EveSOFDataInstancedMesh(), instance = new Instance();
  instance.rotation.set(rotation); instance.scaling.set(scaling); instance.translation.set(position); instance.boneIndex = 6;
  mesh.instances.push(instance);
  const meshValues = Written(mesh);
  assert.deepEqual(meshValues.instances.structure.map(([name]) => name), ["rotation", "scaling", "translation", "boneIndex"]);
  for (const copy of [new GraphReader().CreateObjectFromString(JSON.stringify(meshValues)), new Copier().CloneTo(mesh)])
    assertDetached(copy.instances[0], instance, "translation");
});

test("actual catalog schema copy and export retain concrete locator and instance records", () =>
{
  const data = catalog(), copy = new EveSOFData(); BeClasses.graph.SetValues(copy, Values(data));
  const source = children(data), copied = children(copy);
  for (const name of ["transform", "instance"])
  {
    assert.equal(copied[name].constructor, source[name].constructor); assert.notEqual(copied[name], source[name]);
    assert.notEqual(copied[name].rotation, source[name].rotation); near(copied[name].rotation, rotation);
  }
  const values = Values(copy);
  assert.deepEqual(values.hull[0].locatorSets[0].locators[0].position, position);
  assert.deepEqual(values.hull[0].instancedMeshes[0].instances[0].translation, position);
  assert.equal(values.hull[0].locatorSets[0].locators[0].boneIndex, -1);
  assert.equal(values.hull[0].instancedMeshes[0].instances[0].boneIndex, 6);
});

test("actual manager projects detached locators and nonidentity packed instance transforms", () =>
{
  const data = catalog(), {transform, instance} = children(data), manager = new EveSOFDataMgr();
  assert.equal(manager.SetData(data), true);
  const hull = manager.GetHullData("fixtureHull"), locator = EveSOFDataHull.getLocatorSets(hull).get("hardpoints")[0];
  const packed = EveSOFDataInstancedMesh.getData(hull.instancedMeshes[0]).instances[0];
  assert.deepEqual(locator.position, position); near(locator.rotation, rotation); assert.deepEqual(locator.scaling, scaling);
  assert.equal(locator.boneIndex, -1); assert.equal(locator.uniqueID, 0);
  near(packed.transform0, [0, -3, 0, 5]); near(packed.transform1, [2, 0, 0, 7]); near(packed.transform2, [0, 0, 4, 11]);
  assert.equal(packed.boneIndex, 6);
  for (const suffix of ["0", "1", "2"])
  {
    assert.deepEqual(packed["lastTransform" + suffix], packed["transform" + suffix]);
    assert.notEqual(packed["lastTransform" + suffix], packed["transform" + suffix]);
  }
  transform.position[0] = 99; instance.translation[0] = 99; instance.rotation[2] = 0;
  assert.equal(locator.position[0], 5); near(packed.transform0, [0, -3, 0, 5]);
});
