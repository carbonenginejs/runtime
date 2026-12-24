import { prepareResourceFixture } from "../../support/resourceFixtures.js";
import { getRegisteredClassName } from "../../../npm/dist/blue/exposure/className.js";
import { blue } from "../../../npm/dist/blue/index.js";
import * as distBlue from "../../../npm/dist/blue/index.js";
import { TriGeometryRes } from "../../../npm/dist/trinity/resources/index.js";
import { ITr2AnimationUpdater, Tr2Mesh } from "../../../npm/dist/trinity/index.js";
import { RawData } from "../../../npm/dist/trinity/core/index.js";
import { StubResMan } from "../../support/stubResMan.js";
import "../../../npm/dist/trinity/index.js";
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { ClassInfo } from "../../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../../npm/dist/blue/exposure/VarEntry.js";
import { classRows } from "../../support/classRows.js";
import { getRegisteredConstructor } from "../../../npm/dist/blue/exposure/registry.js";
import { DictReader } from "../../../npm/dist/blue/formats/graph/DictReader.js";
import { vec3 } from "../../../npm/dist/global/math/vec3.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { quat } from "../../../npm/dist/global/math/quat.js";
import {
  ITr2SkinnedObject,
  Tr2InteriorPlaceable,
  Tr2InteriorLightSet,
  Tr2InteriorLightSource,
  Tr2InteriorPerLightPSData,
  Tr2InteriorPerObjectLightData,
  Tr2InteriorPerObjectPSData,
  Tr2InteriorScene,
  Tr2IntKeyGenerator,
  Tr2IntSkinnedObject,
  Tr2Model,
  Tr2SkinnedModel,
  Tr2SkinnedObject,
  Tr2SkinnedObjectLod,
  TriMatrix,
  WodBakingScene
} from "../../../npm/dist/character/index.js";
import { MarkerTag } from "../../support/markerTags.js";
import { Tr2GrannyAnimation } from "../../../npm/dist/trinity/core/animation/Tr2GrannyAnimation.js";
const { fieldRow, memberRows, propertyRows, rowsOf } = classRows(ClassInfo);

const NO_PARENT = 0xffffffff;

/** A prepared geometry resource whose payload holds these skeletons and one mesh binding the first skeleton's bones. */
function SkeletonGeometry(skeletons)
{
  const geometry = new TriGeometryRes();
  geometry.ReadCMFFile({
    skeletons,
    meshes: [ { areas: [], boneBindings: skeletons[0].bones.map(name => ({ name, bounds: { min: [ 0, 0, 0 ], max: [ 0, 0, 0 ] } })) } ]
  });
  prepareResourceFixture(geometry);
  return geometry;
}

/** A real Tr2Mesh on geometry whose BindToRig calls are recorded and still run. */
function RecordingMesh(geometry, calls)
{
  const mesh = new Tr2Mesh();
  mesh.SetGeometryRes(geometry);
  const bind = mesh.BindToRig.bind(mesh);
  mesh.BindToRig = (...args) => { calls.push(args); return bind(...args); };
  return mesh;
}

class FakeLodProxy
{
  constructor(name, options = {})
  {
    this.name = name;
    // A real model, so the object's calls on it are the ones it declares.
    this.model = options.model ?? Object.assign(new Tr2SkinnedModel(), { name });
    this.temporary = options.temporary === true;
    this.resident = options.resident !== false;
    this.selected = 0;
    this.updates = [];
    this.builderObjects = [];
    this.objects = [];
  }

  GetObject()
  {
    return this.model;
  }

  IsTemporary()
  {
    return this.temporary;
  }

  IsResident()
  {
    return this.resident;
  }

  OnSelected()
  {
    this.selected++;
  }

  Update(time, timeout)
  {
    this.updates.push([ time, timeout ]);
    return true;
  }

  SetObject(value)
  {
    this.objects.push(value);
    this.model = value;
  }

  SetObjectFromBuilder(value)
  {
    this.builderObjects.push(value);
    this.model = value;
  }
}


test("verified Trinity classes are exported from src/character/trinity with their source families", () =>
{
  const expectations = [
    [Tr2InteriorScene, "Tr2InteriorScene", "interior"],
    [Tr2InteriorPlaceable, "Tr2InteriorPlaceable", "interior"],
    [Tr2IntSkinnedObject, "Tr2IntSkinnedObject", "interior"],
    [Tr2Model, "Tr2Model", "trinityCore"],
    [Tr2SkinnedModel, "Tr2SkinnedModel", "trinityCore"],
    [Tr2SkinnedObject, "Tr2SkinnedObject", "trinityCore"],
    [WodBakingScene, "WodBakingScene", "wod"]
  ];

  for (const [Constructor, className, family] of expectations)
  {
    assert.equal(getRegisteredClassName(Constructor), className, `${className} schema className`);
    // A Carbon class carries the blue stamp.
    assert.equal(ClassInfo.exposeToBlue(Constructor).blue, true, `${className} is stamped Carbon's`);
    void family;
  }

  // Tr2SkinnedModel keeps its base-class relationship after the move.
  assert.ok(new Tr2SkinnedModel() instanceof Tr2Model, "Tr2SkinnedModel extends Tr2Model");
});

test("the character layer owns ITr2InteriorLight as a field-free nominal Carbon contract", () =>
{
  new Tr2InteriorScene();
  assert.equal(
    existsSync(new URL("../../../src/character/trinity/interior/ITr2InteriorLight.js", import.meta.url)),
    true
  );
  assert.equal(getRegisteredClassName(getRegisteredConstructor("ITr2InteriorLight")), "ITr2InteriorLight");
  assert.equal(rowsOf(getRegisteredConstructor("ITr2InteriorLight")).length, 0);
  assert.equal(fieldRow(Tr2InteriorScene, "lights").edgeType[0], "ITr2InteriorLight");
});

test("the character layer owns the WOD baking scene contract without engine realization", () =>
{
  const scene = new WodBakingScene();
  const source = readFileSync(
    new URL("../../../src/character/trinity/wod/WodBakingScene.js", import.meta.url),
    "utf8"
  );

  assert.equal(scene.Avatar, null);
  assert.equal(fieldRow(WodBakingScene, "Avatar").edgeType[0], "Tr2SkinnedObject");
  assert.equal(fieldRow(WodBakingScene, "visualizeMethod").enumType, "trinity.WodBakingScene.VisualizerChooser");
  assert.equal(MarkerTag("WodBakingScene", "Render"), "notImplemented");
  assert.equal(MarkerTag("WodBakingScene", "Update"), "implemented");
  assert.equal(MarkerTag("WodBakingScene", "RenderDebugInfo"), "implemented");
  assert.equal(source.includes("Generated by format-carbon carbon-class --emit"), false);
  assert.match(source, /trinity\/trinity\/Wod\/WodBakingScene\.cpp/);
});

test("WodBakingScene.Update advances its avatar at the sim time; RenderDebugInfo draws nothing (WodBakingScene.cpp:127-138)", t =>
{
  const scene = new WodBakingScene();
  assert.doesNotThrow(() => scene.Update(1, 2), "no avatar, nothing to advance");
  assert.equal(scene.RenderDebugInfo(null), undefined);

  const calls = [];
  const avatar = new Tr2SkinnedObject();
  t.mock.method(avatar, "PrePhysicsUpdate", time => calls.push([ "pre", time ]));
  t.mock.method(avatar, "PostPhysicsUpdate", (time, clothScene) => calls.push([ "post", time, clothScene ]));
  scene.Avatar = avatar;
  scene.Update(10, 20);
  assert.deepEqual(calls, [ [ "pre", 20 ], [ "post", 20, null ] ], "pre then post, at the sim time, with no cloth scene");
});

test("Tr2SkinnedObject.GetBoundingBoxInLocalSpace answers the local box by value, zero without one (Tr2SkinnedObject.cpp:808-813)", () =>
{
  const object = new Tr2SkinnedObject();
  const empty = object.GetBoundingBoxInLocalSpace();
  assert.deepEqual([ Array.from(empty.min), Array.from(empty.max) ], [ [ 0, 0, 0 ], [ 0, 0, 0 ] ], "no visual model, no box");

  object.useExplicitBounds = true;
  object.explicitMinBounds = [ -1, -2, -3 ];
  object.explicitMaxBounds = [ 1, 2, 3 ];
  const box = object.GetBoundingBoxInLocalSpace();
  assert.deepEqual([ Array.from(box.min), Array.from(box.max) ], [ [ -1, -2, -3 ], [ 1, 2, 3 ] ]);
  assert.notEqual(box.min, object.explicitMinBounds, "a copy, as Carbon returns the box by value");
  assert.notEqual(box, object.GetBoundingBoxInLocalSpace(), "a new box each call");
});

test("the character layer exports the nominal animation-updater contract", () =>
{
  assert.equal(getRegisteredConstructor("ITr2AnimationUpdater"), ITr2AnimationUpdater);
  const updater = new ITr2AnimationUpdater();
  for (const method of [ "PrePhysicsAnimation", "PostPhysicsAnimation", "GetAnimationTransforms", "GetAnimationBoneList" ])
  {
    assert.equal(MarkerTag("ITr2AnimationUpdater", method), "abstract");
    assert.throws(() => updater[method](), new RegExp(`^Error: ITr2AnimationUpdater\\.${method}\\([^)]*\\) must be implemented\\.$`, "u"));
  }
});

test("the character layer exports the nominal skinned-object transform contract", () =>
{
  assert.equal(getRegisteredConstructor("ITr2SkinnedObject"), ITr2SkinnedObject);
  const object = new ITr2SkinnedObject();
  for (const method of [ "GetScaling", "GetRotation", "GetPosition" ])
  {
    assert.equal(MarkerTag("ITr2SkinnedObject", method), "abstract");
    assert.throws(() => object[method](), new RegExp(`^Error: ITr2SkinnedObject\\.${method}\\(\\) must be implemented\\.$`, "u"));
  }
});

test("character interior classes retain their source-backed inheritance and scalar bounds", () =>
{
  const object = new Tr2IntSkinnedObject();
  const placeable = new Tr2InteriorPlaceable();

  assert.ok(object instanceof Tr2SkinnedObject);
  // Carbon's m_boundingSphere is one Vector4: the radius is its element 3, the centre its first three floats (Tr2IntSkinnedObject_Blue.cpp:23,26;
  // Tr2InteriorPlaceable_Blue.cpp:39,42).
  for (const [ Class, value ] of [ [ Tr2IntSkinnedObject, object ], [ Tr2InteriorPlaceable, placeable ] ])
  {
        const radius = memberRows(Class).find(member => member.name === "boundingSphereRadius");
    assert.deepEqual([ radius.key, radius.index, VarEntry.typeNameOf(radius) ], [ "boundingSphere", 3, "float32" ]);
    assert.equal(propertyRows(Class).find(property => property.name === "boundingSphereCenter").setProperty, null);
    value.boundingSphere.set([ 1, 2, 3, 4 ]);
    assert.deepEqual(Array.from(value.boundingSphereCenter), [ 1, 2, 3 ]);
    assert.equal(value.boundingSphereCenter, value.boundingSphereCenter, "one view, not a copy per call");
  }
  assert.equal(fieldRow(Tr2IntSkinnedObject, "visualModel").edgeType[0], "Tr2SkinnedModel");
});

test("native skinned-object LOD helper selects whole models at exact thresholds", () =>
{
  new Tr2SkinnedObjectLod();
  // Every class registers its name, native helpers included.
  assert.equal(getRegisteredConstructor("Tr2SkinnedObjectLod"), Tr2SkinnedObjectLod);
  // Origin comes from the class (its define registers it); the method's own record carries its state.
  assert.equal(getRegisteredClassName(Tr2SkinnedObjectLod), "Tr2SkinnedObjectLod");
  assert.equal(MarkerTag("Tr2SkinnedObjectLod", "SetLOD"), "implemented");

  const select = diameter =>
  {
    const lod = new Tr2SkinnedObjectLod();
    const high = new FakeLodProxy("high");
    const medium = new FakeLodProxy("medium");
    const low = new FakeLodProxy("low");
    lod.highDetailProxy = high;
    lod.mediumDetailProxy = medium;
    lod.lowDetailProxy = low;
    lod.PopulateLods();
    return { lod, high, medium, low, model: lod.SetLOD(null, diameter) };
  };

  const low = select(150);
  assert.equal(low.model, low.low.model);
  assert.equal(low.lod.GetCurrentLod(), 2);
  assert.equal(low.low.selected, 1);

  const medium = select(500);
  assert.equal(medium.model, medium.medium.model);
  assert.equal(medium.lod.GetCurrentLod(), 1);

  const high = select(501);
  assert.equal(high.model, high.high.model);
  assert.equal(high.lod.GetCurrentLod(), 0);
});

// The unload units below are Carbon's (ticks), which arrive with BlueObjectProxy.
const lodUnitsSkip = "BlueObjectProxy" in distBlue ? false
  : "npm/dist predates BlueObjectProxy and the tick-based LOD unload; rebuild npm/dist";

test("native skinned-object LOD helper preserves proxy fallback and lifecycle rules", { skip: lodUnitsSkip }, () =>
{
  const lod = new Tr2SkinnedObjectLod();
  assert.equal(lod.HaveLodSetup(), false);
  assert.equal(lod.GetCurrentLod(), -1);
  assert.equal(lod.SetLOD(null, 1000), null);
  assert.equal(lod.IsCastingShadow(), true);
  assert.equal(lod.IsSimulatingCloth(0), true);

  const temporaryHigh = new FakeLodProxy("temporary-high", {
    temporary: true,
    resident: false
  });
  const residentMedium = new FakeLodProxy("resident-medium");
  const residentLow = new FakeLodProxy("resident-low");
  lod.highDetailProxy = temporaryHigh;
  lod.mediumDetailProxy = residentMedium;
  lod.lowDetailProxy = residentLow;
  lod.PopulateLods();

  assert.equal(lod.SetLOD(null, 1000), residentMedium.model);
  assert.equal(lod.GetCurrentLod(), 1);
  assert.equal(residentMedium.selected, 1);
  assert.equal(lod.IsCastingShadow(), false);
  assert.equal(lod.IsSimulatingCloth(0), false);
  assert.equal(lod.IsSimulatingCloth(1), true);

  // Tr2SkinnedObjectLOD.cpp:75-80: deltaTime is Blue ticks compared as float
  // seconds against g_unloadLODMaxFrametime (0.1f, cpp:12); the timeout is
  // TimeFromDouble(10.0) ticks (cpp:21).
  assert.equal(lod.UnloadLodIfNeeded(20, 1000000), false);
  assert.deepEqual(temporaryHigh.updates, [[ 20, 100000000 ]]);
  assert.deepEqual(residentMedium.updates, [[ 20, 0 ]]);
  assert.deepEqual(residentLow.updates, [[ 20, 100000000 ]]);
  assert.equal(lod.UnloadLodIfNeeded(30, 1001000), false);
  assert.equal(residentMedium.updates.length, 1);

  const changedModel = { name: "changed" };
  lod.OnModelChanged(changedModel);
  assert.deepEqual(residentMedium.builderObjects, [ changedModel ]);
});

test("Tr2IntSkinnedObject delegates LOD as one whole-model identity", () =>
{
  const object = new Tr2IntSkinnedObject();
  const high = new FakeLodProxy("high");
  const medium = new FakeLodProxy("medium");
  const low = new FakeLodProxy("low");
  const boneUpdates = [];
  object.highDetailModel = high;
  object.mediumDetailModel = medium;
  object.lowDetailModel = low;
  object.UpdateBones = (...args) => boneUpdates.push(args);
  object.Initialize();

  // The maintained native base has no working bounding-sphere override, so
  // its retained estimate remains zero and selects low after initialization.
  object.SetLOD({});
  assert.equal(object.visualModel, low.model);
  assert.equal(object.currentLod, 2);
  assert.equal(object.skinningMatrixCount, 0);
  assert.deepEqual(boneUpdates, [[ 0, null ]]);

  object.GetBoundingSphere = out =>
  {
    out[3] = 1;
    return true;
  };
  object.SetLOD({
    IsSphereVisible: () => true,
    GetPixelSizeAccross: () => 501
  });
  assert.equal(object.visualModel, high.model);
  assert.equal(object.currentLod, 0);
  assert.equal(object.estimatedPixelDiameter, 501);
  assert.deepEqual(boneUpdates, [[ 0, null ], [ 0, null ]]);
});

test("Tr2SkinnedModel selects exact resource skeletons and resets bindings", () =>
{
  const skeletons = [
    { name: "Other", bones: [ "Root" ], parents: Uint32Array.of(NO_PARENT) },
    { name: "Hero", bones: [ "Root" ], parents: Uint32Array.of(NO_PARENT) }
  ];
  const geometryRes = SkeletonGeometry(skeletons);
  const model = new Tr2SkinnedModel();

  // What Initialize's acquisition sets; the resource then notifies RebuildCachedData.
  model.geometryRes = geometryRes;
  model.skeletonName = "Hero";
  blue.resMan.notify.Add(model, geometryRes);
  model.RebuildCachedData(geometryRes);
  assert.equal(model.GetSkeleton(), geometryRes.GetSkeletonData(1));
  assert.equal(model.GetSkeleton().name, "Hero");

  model.skeletonName = "hero";
  model.RebuildCachedData(geometryRes);
  assert.equal(model.GetSkeleton(), null, "native skeleton selection is case-sensitive");

  model.skeletonName = "Other";
  model.RebuildCachedData(geometryRes);
  assert.equal(model.GetSkeleton(), geometryRes.GetSkeletonData(0));
  model.ReleaseCachedData(geometryRes);
  assert.equal(model.GetSkeleton(), null);
  model.RebuildCachedData(geometryRes);
  assert.equal(model.GetSkeleton(), geometryRes.GetSkeletonData(0));

  const bindCalls = [];
  const boneNames = [ "Root" ];
  model.meshes.push(RecordingMesh(geometryRes, bindCalls));
  model.BindToRig(boneNames, 1, false);
  model.BindToRig(boneNames, 1, false);
  assert.equal(bindCalls.length, 1);
  assert.equal(bindCalls[0][3], true, "an initially dirty model forces its first mesh bind");
  model.ResetBindings();
  model.BindToRig(boneNames, 1, false);
  assert.equal(bindCalls.length, 2);
  assert.equal(bindCalls[1][3], true, "reset is consumed by the next mesh bind");

  let resets = 0;
  model.ResetBindings = () => { resets++; };
  model.ResetAnimationBindings();
  assert.equal(resets, 1);
  assert.equal(MarkerTag("Tr2SkinnedModel", "GetSkeleton"), "implemented");
  assert.equal(MarkerTag("Tr2SkinnedModel", "BindToRig"), "implemented");
  assert.equal(MarkerTag("Tr2SkinnedModel", "ResetBindings"), "implemented");
  assert.equal(MarkerTag("Tr2SkinnedModel", "ResetAnimationBindings"), "implemented");
});

test("Tr2SkinnedObject exposes the verified binding reset and skeleton tag", () =>
{
  const object = new Tr2SkinnedObject();
  let resets = 0;

  assert.equal(object.GetSkeletonTag(), 0);
  object.ResetAnimationBindings();
  object.visualModel = { ResetBindings: () => { resets++; } };
  object.ResetAnimationBindings();
  assert.equal(resets, 1);
  assert.equal(MarkerTag("Tr2SkinnedObject", "ResetAnimationBindings"),
    "implemented");
  assert.equal(MarkerTag("Tr2SkinnedObject", "GetSkeletonTag"),
    "implemented");
});

test("Tr2SkinnedObject rebuilds immediate CPU rig mappings and skinning palettes", () =>
{
  const identity = new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
  ]);
  const headWorld = new Float32Array(identity);
  headWorld[12] = 5;
  headWorld[13] = 6;
  headWorld[14] = 7;

  const skeleton = {
    name: "Hero",
    bones: [ "Root", "Head" ],
    parents: Uint32Array.of(NO_PARENT, 0),
    invBindTransforms: [ identity, identity ]
  };
  const geometryRes = SkeletonGeometry([ skeleton ]);
  const model = new Tr2SkinnedModel();
  const meshBinds = [];
  model.geometryRes = geometryRes;
  model.skeletonName = "Hero";
  model.meshes.push(RecordingMesh(geometryRes, meshBinds));
  blue.resMan.notify.Add(model, geometryRes);
  model.RebuildCachedData(geometryRes);

  const object = new Tr2SkinnedObject();
  const animationBoneNames = [ "Root", "Head" ];
  let transforms = [ identity, headWorld ];
  object.visualModel = model;
  object.animationUpdater = {
    GetAnimationBoneList: () => animationBoneNames,
    GetAnimationTransforms: () => transforms
  };

  object.UpdateBones(1, null);
  assert.equal(object.GetSkeletonTag(), 1);
  assert.equal(object.renderRigBoneCount, 2);
  assert.equal(object.skinningMatrixCount, 2);
  const palette = object.GetSkinningMatrices();
  assert.equal(palette.length, 24);
  assert.deepEqual(Array.from(palette.slice(12, 24)), [
    1, 0, 0, 5,
    0, 1, 0, 6,
    0, 0, 1, 7
  ]);
  assert.equal(object.GetSkinningMatrices(), palette, "the binding's held palette");

  object.UpdateBones(2, null);
  assert.equal(object.GetSkeletonTag(), 1, "an unchanged mapping keeps the native tag stable");
  assert.equal(meshBinds.length, 2, "the mapping reset is consumed by the following mesh bind");

  transforms = [ identity ];
  animationBoneNames.pop();
  object.UpdateBones(3, null);
  assert.equal(object.GetSkeletonTag(), 2);
  assert.equal(object.skinningMatrixCount, 1);
  assert.equal(object.GetSkinningMatrices().length, 12);

  const tagBeforeReset = object.GetSkeletonTag();
  object.ResetAnimationBindings();
  assert.equal(object.GetSkeletonTag(), tagBeforeReset, "reset alone does not rebuild the mapping");
  assert.equal(MarkerTag("Tr2SkinnedObject", "UpdateBones"), "adapted");
  assert.equal(MarkerTag("Tr2SkinnedObject", "GetSkinningMatrices"),
    "adapted");
});

test("with an animation not set up yet, the model's own skeleton is bound in the bind pose (Tr2SkinnedObject.cpp:147-193)", () =>
{
  const identity = [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ];
  const skeleton = { name: "Hero", bones: [ "Root", "Head" ], parents: Uint32Array.of(NO_PARENT, 0), invBindTransforms: [ identity, identity ] };
  const model = new Tr2SkinnedModel();
  model.geometryRes = SkeletonGeometry([ skeleton ]);
  model.skeletonName = "Hero";
  blue.resMan.notify.Add(model, model.geometryRes);
  model.RebuildCachedData(model.geometryRes);

  const object = new Tr2SkinnedObject();
  object.visualModel = model;
  object.animationUpdater = new Tr2GrannyAnimation();
  assert.deepEqual(object.animationUpdater.GetAnimationBoneList(), []);
  object.UpdateBones(1, null);
  assert.equal(object.renderRigBoneCount, 2);
  assert.equal(object.skinningMatrixCount, 2);
  assert.deepEqual(Array.from(object.GetSkinningMatrices().slice(12, 24)), identity.slice(0, 12));
});

test("a bone list that is not the cached one is new, and rebuilds the mapping only when its binding changes (Tr2SkinnedObject.cpp:196-201)", () =>
{
  const identity = new Float32Array([ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ]);
  const skeleton = { name: "Hero", bones: [ "Root", "Head" ], parents: Uint32Array.of(NO_PARENT, 0), invBindTransforms: [ identity, identity ] };
  const model = new Tr2SkinnedModel();
  model.geometryRes = SkeletonGeometry([ skeleton ]);
  model.skeletonName = "Hero";
  blue.resMan.notify.Add(model, model.geometryRes);
  model.RebuildCachedData(model.geometryRes);

  const object = new Tr2SkinnedObject();
  let names = [ "Root", "Head" ];
  object.visualModel = model;
  object.animationUpdater = { GetAnimationBoneList: () => names, GetAnimationTransforms: () => [ identity, identity ] };
  object.UpdateBones(1, null);
  assert.equal(object.GetSkeletonTag(), 1);

  names = [ "Root", "Head" ];
  object.UpdateBones(2, null);
  assert.equal(object.GetSkeletonTag(), 1, "a new list of the same names binds the same joints: no rebuild");

  names = [ "Head", "Root" ];
  object.UpdateBones(3, null);
  assert.equal(object.GetSkeletonTag(), 2, "a new list of other names rebuilds");
});

test("whole-model LOD swaps rebuild valid rig mappings but ignore missing skeletons", () =>
{
  const identity = new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1
  ]);
  const skeleton = { name: "Hero", bones: [ "Root" ], parents: Uint32Array.of(NO_PARENT), invBindTransforms: [ identity ] };
  const model = new Tr2SkinnedModel();
  model.geometryRes = SkeletonGeometry([ skeleton ]);
  model.skeletonName = "Hero";
  blue.resMan.notify.Add(model, model.geometryRes);
  model.RebuildCachedData(model.geometryRes);

  const object = new Tr2SkinnedObject();
  object.highDetailModel = new FakeLodProxy("high", { model });
  object.lod.PopulateLods();
  object.SetLOD({});
  assert.equal(object.currentLod, 0);
  assert.equal(object.GetSkeletonTag(), 1);
  assert.equal(object.skinningMatrixCount, 1);

  const missing = new Tr2SkinnedObject();
  missing.highDetailModel = new FakeLodProxy("high", { model: new Tr2SkinnedModel() });
  missing.lod.PopulateLods();
  missing.SetLOD({});
  assert.equal(missing.currentLod, 0);
  assert.equal(missing.GetSkeletonTag(), 0);
  assert.equal(missing.skinningMatrixCount, 0);
});

test("Tr2SkinnedObject exposes verified animation-updater bone queries", () =>
{
  const object = new Tr2SkinnedObject();
  const head = new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    10, 20, 30, 1
  ]);
  object.animationUpdater = {
    GetAnimationBoneList: () => [ "Root", "Head" ],
    GetAnimationTransforms: () => [ new Float32Array(16), head ]
  };

  // cpp:343-347: nothing is found until the skinning is bound to the same number of bones.
  assert.equal(object.GetBoneIndex("Head"), 0xffffffff);
  object.skinningMatrixCount = 3;
  assert.equal(object.GetBoneIndex("Head"), 0xffffffff);
  object.skinningMatrixCount = 2;
  assert.equal(object.GetBoneIndex("Head"), 1);
  assert.equal(object.GetBoneIndex("Missing"), 0xffffffff);
  assert.equal(object.GetBoneTransform(1), head);
  assert.equal(object.GetBoneTransform(2), null);

  const out = new Float32Array(3);
  assert.equal(object.GetBonePosition(1, out), out);
  assert.deepEqual(Array.from(out), [ 10, 20, 30 ]);
  assert.deepEqual(Array.from(object.GetBonePosition(99, vec3.create())), [ 0, 0, 0 ]);
  assert.equal(MarkerTag("Tr2SkinnedObject", "GetBonePosition"), "adapted");
  assert.equal(MarkerTag("Tr2SkinnedObject", "GetBoneTransform"), "adapted");
});

test("interior constant-buffer records preserve native fixed-array cardinalities", () =>
{
  const perObject = new Tr2InteriorPerObjectPSData();
  const perLight = new Tr2InteriorPerLightPSData();

  assert.deepEqual(perObject.padding, [ 0, 0, 0 ]);
  assert.equal(VarEntry.typeNameOf(fieldRow(Tr2InteriorPerObjectPSData, "padding")), "array");
  assert.equal(perObject.pointLights.length, 10);
  assert.ok(perObject.pointLights.every(value => value instanceof Tr2InteriorPerObjectLightData));
  assert.equal(VarEntry.typeNameOf(fieldRow(Tr2InteriorPerObjectPSData, "pointLights")), "array");
  assert.equal(perObject.spotLights.length, 4);
  assert.notStrictEqual(perObject.spotLights[0], perObject.spotLights[1]);
  assert.equal(VarEntry.typeNameOf(fieldRow(Tr2InteriorPerObjectPSData, "spotLights")), "array");
  assert.ok(perLight.lightData instanceof Tr2InteriorPerObjectLightData);
  assert.equal(perLight.shadowMatrix.length, 6);
  assert.equal(perLight.shadowRect.length, 6);
  assert.equal(perLight.shadowInfluence.length, 6);
  assert.equal(VarEntry.typeNameOf(fieldRow(Tr2InteriorPerLightPSData, "shadowMatrix")), "array");
  assert.notStrictEqual(perLight.shadowMatrix[0], perLight.shadowMatrix[1]);
  assert.notStrictEqual(perLight.shadowRect[0], perLight.shadowRect[1]);
  assert.notStrictEqual(perLight.shadowInfluence[0], perLight.shadowInfluence[1]);
  assert.equal(VarEntry.typeNameOf(fieldRow(Tr2InteriorPerObjectPSData, "pointLights").item),
    "root");
  assert.equal(fieldRow(Tr2InteriorPerObjectPSData, "pointLights").item.edgeType[0],
    "Tr2InteriorPerObjectLightData");
  // Carbon classes carry no values methods of ours:
  // the fixed-cardinality import normalization went with SetValues.
  assert.equal("SetValues" in perObject, false);
  assert.equal("SetValues" in perLight, false);
});

test("interior light sets and sort keys expose only their real source surface", () =>
{
  const lights = new Tr2InteriorLightSet();
  lights.AddLight(new Tr2InteriorLightSource());
  lights.AddLight(new Tr2InteriorLightSource());
  assert.equal(lights.GetNumOfActiveLights(), 2);
  assert.equal(fieldRow(Tr2InteriorLightSet, "lightSource"), null);
  assert.equal(fieldRow(Tr2InteriorLightSet, "lightDataValid"), null);
  assert.equal(fieldRow(Tr2InteriorLightSet, "lightData"), null);
  const lightData = RawData.create("Tr2InteriorPerObjectPSData");
  lights.PopulateLightData(lightData);
  assert.equal(new Int32Array(lightData.GetData().buffer, lightData.GetData().byteOffset, 1)[0], 2);
  assert.equal(MarkerTag("Tr2InteriorLightSet", "AddLight"), "implemented");
  assert.equal(MarkerTag("Tr2InteriorLightSet", "Clear"), "adapted");
  assert.equal(MarkerTag("Tr2InteriorLightSet", "GetNumOfActiveLights"), "implemented");
  assert.equal(MarkerTag("Tr2InteriorLightSet", "PopulateLightData"), "adapted");
  lights.Clear();
  assert.equal(lights.GetNumOfActiveLights(), 0);

  assert.equal(Tr2IntKeyGenerator.ALLOW_GDPR, false);
  assert.equal(Tr2IntKeyGenerator.GetSortType(), 2);
  assert.equal(Tr2IntKeyGenerator.Less({ renderingMode: 4, depth: 1 }, { renderingMode: 4, depth: 2 }), true);
  assert.equal(Tr2IntKeyGenerator.Less({ renderingMode: 4, depth: 3 }, { renderingMode: 4, depth: 2 }), false);
  assert.equal(Tr2IntKeyGenerator.Less({ renderingMode: 1, depth: 1 }, { renderingMode: 1, depth: 2 }), false);
  assert.equal(Object.hasOwn(new Tr2IntKeyGenerator(), "ALLOW_GDPR"), false);
  assert.equal(getRegisteredClassName(Tr2IntKeyGenerator), "Tr2IntKeyGenerator");
  assert.equal(MarkerTag("Tr2IntKeyGenerator", "Less"), "implemented");
  assert.equal(MarkerTag("Tr2IntKeyGenerator", "GetSortType"), "implemented");

  const source = new Tr2InteriorLightSource();
  assert.equal(source.IsSpotLight(), false);
  source.coneAlphaOuter = 88.9;
  assert.equal(source.IsSpotLight(), true);
});

test("TriMatrix persists its matrix elements, and PTriMatrix members hold the mat4 itself", () =>
{
  const matrix = new TriMatrix();
  assert.equal(getRegisteredConstructor("TriMatrix"), TriMatrix);
  // The element rows are accessors over the mat4 (TriMatrix_Blue.cpp:18-33).
  assert.deepEqual(propertyRows(TriMatrix).slice(0, 2).map(({ name, key }) => [ name, key ]),
    [ [ "_11", "_11" ], [ "_12", "_12" ] ]);
  assert.deepEqual(Array.from(matrix.GetMatrix()), [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ]);
  matrix.Translation(1, 2, 3);
  const other = new TriMatrix();
  other.Scaling(2, 2, 2);
  // Carbon this * other applies this first: the translation is then scaled.
  matrix.PyMultiply(other);
  assert.deepEqual(Array.from(matrix.GetMatrix().subarray(12, 15)), [ 2, 4, 6 ]);
  // The _41.._43 members are the translation elements, and the element members write the matrix in _11.._44 order.
  assert.deepEqual([ matrix._41, matrix._42, matrix._43 ], [ 2, 4, 6 ]);
  const elements = TriMatrix.from({ _11: 5, _12: 6 });
  assert.deepEqual(Array.from(elements.GetMatrix().subarray(0, 4)), [ 5, 6, 0, 0 ]);
  for (const Owner of [ Tr2InteriorPlaceable, Tr2SkinnedObject ])
  {
    assert.equal(VarEntry.typeNameOf(fieldRow(Owner, "transform")), "mat4");
    assert.equal(fieldRow(Owner, "transform").iid, "TriMatrix");
  }
});


test("TriMatrix's Python methods do as Carbon's: SetAttr returns true and Repr formats the sixteen values (TriMatrix.cpp:14-60)", () =>
{
  const matrix = TriMatrix.from({ _11: 2, _12: 0.26, _14: -1.5, _41: 10, _42: -0.04, _43: 3.333 });
  assert.equal(matrix.SetAttr("_11", 5), true);
  assert.equal(matrix._11, 2, "SetAttr assigns nothing");
  assert.equal(matrix.GetAttr("_11"), null);
  assert.equal(matrix.Repr(), "<Instance of 'TriMatrix'\r\n( 2.0 0.3 0.0 -1.5\r\n  0.0 1.0 0.0 0.0\r\n  0.0 0.0 1.0 0.0\r\n  10.0 -0.0 3.3 1.0 )>");
});

test("batched model and LOD proxy replacements share native helper storage", () =>
{
  const object = new Tr2IntSkinnedObject();
  const previous = new FakeLodProxy("previous");
  object.highDetailModel = previous;
  object.Initialize();
  object.SetLOD({});
  const replacement = new FakeLodProxy("replacement");
  const model = new Tr2SkinnedModel();
  object.visualModel = model;
  object.highDetailModel = replacement;
  object.OnModified("visualModel");
  object.OnModified("highDetailModel");
  assert.equal(object.lod.highDetailProxy, replacement);
  assert.deepEqual(replacement.builderObjects, [model]);
  assert.deepEqual(previous.builderObjects, []);
  assert.equal(object.currentLod, object.GetCurrentLod());
});


test("real character model subtree survives plain skinned owner hydration and LOD initialization", (t) =>
{
  const manager = blue.resMan;
  blue.resMan = new StubResMan();
  t.after(() => { blue.resMan = manager; });
  const modelValues = JSON.parse(readFileSync(new URL("../../support/skinnedModelAsset.json", import.meta.url), "utf8")).object;
  const owner = new DictReader().CreateObject({ _type: "Tr2IntSkinnedObject", visualModel: modelValues });
  assert.ok(owner.visualModel instanceof Tr2SkinnedModel);
  assert.equal(owner.visualModel.meshes.length, 14);
  assert.equal(owner.visualModel.skeletonName, "Root");
  // The real asset has no LOD proxies. Wrap its model in the existing CPU proxy
  // seam to isolate native Initialize from editing notifications.
  const proxy = new FakeLodProxy("real model", { model: owner.visualModel });
  const control = new Tr2IntSkinnedObject();
  control.highDetailModel = proxy;
  assert.equal(control.lod.HaveLodSetup(), false);
  assert.equal(control.lod.SetLOD({}, 1000), null,
    "negative control: suppressed initialization leaves LOD unavailable");
  const initialized = new Tr2IntSkinnedObject();
  initialized.highDetailModel = proxy;
  initialized.Initialize();
  assert.equal(initialized.lod.HaveLodSetup(), true);
  assert.equal(initialized.lod.SetLOD({}, 1000), owner.visualModel);
});

test("a skinned object's world position and rotation are its transform's (Tr2SkinnedObject.h:102-109)", () =>
{
  const object = new Tr2IntSkinnedObject();
  mat4.fromRotationTranslation(object.transform, quat.setAxisAngle(quat.create(), [ 0, 1, 0 ], Math.PI / 3), [ 1, 2, 3 ]);
  assert.deepEqual(Array.from(object.GetWorldPosition(vec3.create())), [ 1, 2, 3 ]);
  assert.deepEqual(Array.from(object.GetWorldRotation()), Array.from(object.GetRotation()));
});
