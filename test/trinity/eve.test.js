import { Tr2CurveScalar } from "../../npm/dist/trinity/index.js";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { AudioGameObject, BackAndForthData, LightData, EveBannerItem, EveBannerLight, EveBannerSet, EveBezierCurve, EveBoxVolume, EveChildAudio, EveChildFogVolume, EveChildLightingOverride, EveChildModifierSRT, EveChildTransform, EveChildUpdateParams, EveCircle, EveCustomMask, EveDistanceField, EveEllipseDefinition, EveEllipseSet, EveEllipsoidVolume, EveHazeSet, EveHazeSetLight, EveImpactOverlay, EveLODHelper, EveLineData, EveLocator2, EveLocatorSets, EvePlaneLight, EvePlaneSet, EvePlaneSetItem, EveRemotePositionCurve, EveSpaceObjectDecal, EveSphereVolume, EveSpotlightLight, EveSpotlightSet, EveSpotlightSetItem, EveSpriteLight, EveSpriteLineSet, EveSpriteLineSetItem, EveSpriteSet, EveSpriteSetItem, EveThrottleable, EveVirtualCamera, EveVirtualCameraBehaviourFloatAdd, EveVirtualCameraBehaviourFloatBase, EveVirtualCameraBehaviourFloatDamping, EveVirtualCameraBehaviourFloatNoise, EveVirtualCameraBehaviourFloatSet, EveVirtualCameraBehaviourVector3Base, EveVirtualCameraBehaviourVector3Damping, EveVirtualCameraBehaviourVector3Inertia, EveVirtualCameraBehaviourVector3MoveBetween, EveVirtualCameraBehaviourVector3MoveForward, EveVirtualCameraBehaviourVector3MoveRight, EveVirtualCameraBehaviourVector3MoveUp, EveVirtualCameraBehaviourVector3Offset, EveVirtualCameraBehaviourVector3Orbit, EveVirtualCameraBehaviourVector3Shake, EveVirtualCameraSystem, EveVirtualCameraTransitionCut, EveVirtualCameraTransitionLerp, FollowASplineData, FormationData, InertiaData, Locator, LocatorData, PlacementDataWithIdentifier, PlayFXData, ProcessLifetimeData, SeekTargetData, Tr2CurveExtrapolation, Tr2Light, Tr2Lod, Tr2PointLight, Tr2ScalarFader, Tr2SpotLight, Tr2TexturedPointLight, TriPerlinCurve } from "../../npm/dist/trinity/index.js";
import { EveUpdateContext, RawData, Tr2Effect, TriView } from "../../npm/dist/trinity/index.js";
import { ITriVectorFunction, blue } from "../../npm/dist/blue/index.js";
import { box3 } from "../../npm/dist/global/math/box3.js";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { quat } from "../../npm/dist/global/math/quat.js";
import { vec3 } from "../../npm/dist/global/math/vec3.js";
import { vec4 } from "../../npm/dist/global/math/vec4.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { classRows } from "../support/classRows.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import { getRegisteredClassName } from "../../npm/dist/blue/exposure/className.js";
import { BeClasses, getRegisteredConstructor } from "../../npm/dist/blue/exposure/registry.js";
import { BLUELISTEVENT } from "../../npm/dist/blue/exposure/consts/index.js";
import { Tr2Renderer } from "../../npm/dist/trinity/core/Tr2Renderer.js";
const { fieldRow } = classRows(ClassInfo);


function assert(condition, message = "assertion failed")
{
  if (!condition)
  {
    throw new Error(message);
  }
}
function assertEquals(actual, expected, message)
{
  if (actual !== expected)
  {
    throw new Error(message || `expected ${String(expected)}, got ${String(actual)}`);
  }
}
function assertAlmostEquals(actual, expected, epsilon = 1e-6)
{
  if (Math.abs(actual - expected) > epsilon)
  {
    throw new Error(`expected ${expected}, got ${actual}`);
  }
}

test("ellipse definitions keep Carbon defaults and dirty their owning set", () =>
{
  const definition = new EveEllipseDefinition();
  assertEquals(definition.center[0], 0);
  assertEquals(definition.planeNormal[0], 0);
  assertEquals(definition.planeNormal[1], 1);
  assertEquals(definition.planeNormal[2], 0);
  assertEquals(definition.semiMajor, 1);
  assertEquals(definition.semiMinor, 1);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveEllipseDefinition, "center")), "vec3");
  assertEquals(VarEntry.typeNameOf(fieldRow(EveEllipseDefinition, "planeNormal")), "vec3");

  let dirtied = 0;
  definition.SetDirtyFlag(() => dirtied++);
  assertEquals(definition._OnNotifyMember(), true);
  assertEquals(dirtied, 1);
  definition.SetDirtyFlag(null);
  definition._OnNotifyMember();
  assertEquals(dirtied, 1);

  const set = new EveEllipseSet();
  assertEquals(set.AddEllipse([1, 2, 3], 4, 2, [0, 0, 1], 30), true);
  assertEquals(set.ellipses.length, 1);
  assertEquals(set.ellipses[0] instanceof EveEllipseDefinition, true);
  assertEquals(set.ellipses[0].center[2], 3);
  assertEquals(set.ellipses[0].planeNormal[2], 1);
  set.ClearEllipses();
  assertEquals(set.ellipses.length, 0);
});

test("ellipse list mutations bind and release owner callbacks with Carbon event ordering", () =>
{
  class TrackedEllipse extends EveEllipseDefinition
  {
    bindings = [];
    SetDirtyFlag(callback)
    {
      Array.prototype.push.call(this.bindings, callback);
      super.SetDirtyFlag(callback);
    }
  }
  const set = new EveEllipseSet();
  const ellipse = new TrackedEllipse();
  set.ellipses.Append(ellipse);
  assertEquals(typeof ellipse.bindings[0], "function");
  set.ellipses.Remove(set.ellipses.FindKey(ellipse));
  assertEquals(ellipse.bindings[1], null);

  Array.prototype.push.call(set.ellipses, ellipse);
  set.OnListModified(BLUELISTEVENT.BELIST_INSERTED | BLUELISTEVENT.BELIST_LOADING, 0, 0, ellipse, set.ellipses);
  set.OnListModified(BLUELISTEVENT.BELIST_INSERTED, 0, 0, ellipse, []);
  set.OnListModified(BLUELISTEVENT.BELIST_INSERTED, 0, 0, {}, set.ellipses);
  assertEquals(ellipse.bindings.length, 2);
  set.OnListModified(BLUELISTEVENT.BELIST_LOADFINISHED, 0, 0, null, set.ellipses);
  assertEquals(typeof ellipse.bindings[2], "function");
  set.ellipses.Clear();
  assertEquals(ellipse.bindings[3], null);
  assertEquals(set.ellipses.length, 0);
});

test("scene audio wrappers delegate through an optional runtime-audio emitter", () =>
{
  const calls = [];
  const emitter = {
    Mute: () => calls.push("mute"),
    Unmute: () => calls.push("unmute"),
    SendEvent: name => { calls.push(`event:${name}`); return 42; },
    SetName: name => calls.push(`name:${name}`),
    SetPosition: (_front, _top, position) => calls.push(`position:${position.join(",")}`)
  };

  const object = new AudioGameObject();
  object.audioEmitter = emitter;
  vec3.set(object.translation, 1, 2, 3);
  object.Initialize();
  assertEquals(object.GetAudioEmitter(), emitter);
  object.SetEmitterName("beacon");
  assertEquals(object.PlayAudioEvent("play_beacon"), 42);
  object.UpdateSyncronous({ GetTime: () => 0 });
  object.mute = true;
  object.OnModified("mute");
  assert(calls.includes("name:beacon"));
  assert(calls.includes("event:play_beacon"));
  assert(calls.includes("position:1,2,3"));
  assert(calls.includes("mute"));

  // Upstream trinity 43bcc9caf: a changed translation reaches an unmuted emitter at once.
  object.mute = false;
  calls.length = 0;
  vec3.set(object.translation, 4, 5, 6);
  object.OnModified("translation");
  assertEquals(calls.join(" "), "position:4,5,6");

  const child = new EveChildAudio();
  assertEquals(new EveChildAudio().name, "EveChildAudio");
  child.audioEmitter = emitter;
  child.SetEmitterName("child");
  vec3.set(child.translation, 7, 8, 9);
  const parent = new EveChildAudio();
  mat4.fromTranslation(parent.worldTransform, [4, 5, 6]);
  const params = new EveChildUpdateParams();
  params.childParent = parent;
  child.UpdateSyncronous(null, params);
  assert(calls.includes("name:child"));
  // Carbon 1bcd480b: both audio children use their inherited world transform.
  assertEquals([ ...child.worldTransform.subarray(12, 15) ].join(","), "11,13,15");
  assert(calls.includes("position:11,13,15"));
  assertEquals(child.GetBoundingSphere(vec4.create()), false);
});

test("lighting overrides combine Carbon volume bounds and camera intensity", () =>
{
  const volume = new EveSphereVolume();
  vec3.set(volume.position, 1, 0, 0);
  volume.radius = 4;
  volume.innerRadius = 2;

  const override = new EveChildLightingOverride();
  override.volumes.push(volume);
  assertEquals(override.priority, EveChildLightingOverride.Priority.MEDIUM_PRIORITY);
  assertEquals(override.Initialize(), true);
  const sphere = vec4.create();
  assertEquals(override.GetBoundingSphere(sphere), true);
  assertEquals(sphere[0], 1);
  assertEquals(sphere[3], 4);

  Tr2Renderer.SetViewTransform(mat4.fromTranslation(mat4.create(), [-1, 0, 0]));
  override.UpdateAsyncronous(null, new EveChildUpdateParams());
  const values = override.GetOverrides();
  assertEquals(values.intensity, 1);
  assertEquals(values.value.backgroundIntensity, 1);
  assertEquals(values.value.sunColor[3], 1);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveChildLightingOverride, "sunColor")), "color");

  Tr2Renderer.SetViewTransform(mat4.fromTranslation(mat4.create(), [-20, 0, 0]));
  override.UpdateAsyncronous(null, new EveChildUpdateParams());
  assertEquals(override.GetOverrides().intensity, 0);
  assertEquals(override.IsAlwaysOn(), true);
});

test("fog volumes expose Carbon settings, bounds, and camera intensity", () =>
{
  const volume = new EveSphereVolume();
  vec3.set(volume.position, 2, 0, 0);
  volume.radius = 5;
  volume.innerRadius = 1;

  const fog = new EveChildFogVolume();
  fog.volumes.push(volume);
  fog.thickness = 3;
  fog.thicknessEnabled = true;
  assertEquals(fog.priority, EveChildFogVolume.Priority.MEDIUM_PRIORITY);
  assertEquals(fog.Initialize(), true);

  const sphere = vec4.create();
  assertEquals(fog.GetBoundingSphere(sphere), true);
  assertEquals(sphere[0], 2);
  assertEquals(sphere[3], 5);
  assertEquals(fog.boundingSphereCenter[0], 2);
  assertEquals(fog.boundingSphereRadius, 5);

  Tr2Renderer.SetViewTransform(mat4.fromTranslation(mat4.create(), [-2, 0, 0]));
  fog.UpdateAsyncronous(null, { localToWorldTransform: mat4.create() });
  let settings = fog.GetFroxelFogSettings();
  assertEquals(settings.intensity, 1);
  assertEquals(settings.thickness.value, 3);
  assertEquals(settings.thickness.enabled, true);
  assertEquals(settings.godRayNoiseFrequency.value, 15);

  Tr2Renderer.SetViewTransform(mat4.fromTranslation(mat4.create(), [-20, 0, 0]));
  fog.UpdateAsyncronous(null, { localToWorldTransform: mat4.create() });
  settings = fog.GetFroxelFogSettings();
  assertEquals(settings.intensity, 0);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveChildFogVolume, "fogColor")), "color");
});

test("a fog volume's bounding sphere is the union of its volumes' spheres only (EveChildFogVolume.cpp:38, :51; fixes Carbon known defect CE-439)", () =>
{
  const volume = new EveSphereVolume();
  vec3.set(volume.position, 10, 0, 0);
  volume.radius = 2;
  const fog = new EveChildFogVolume();
  fog.volumes.push(volume);
  fog.RebuildBoundingSphere();

  // Carbon merges the volume with a starting point at the origin, centre 6 and radius 6; the port copies the volume.
  assertEquals(fog.boundingSphereCenter[0], 10);
  assertEquals(fog.boundingSphereRadius, 2);
});

test("promoted Eve data classes expose source-backed metadata and defaults", async () =>
{
  const backAndForth = new BackAndForthData();
  const params = new EveChildUpdateParams();
  new EveRemotePositionCurve();
  new EveCustomMask();
  new EveImpactOverlay();
  new EveSpaceObjectDecal();
  const line = new EveLineData();
  const followSpline = new FollowASplineData();
  const formation = new FormationData();
  const inertia = new InertiaData();
  new EveThrottleable();
  new EveLocator2();
  new EveLocatorSets();
  new Locator();
  new LocatorData();
  const placement = new PlacementDataWithIdentifier();
  const playFx = new PlayFXData();
  const lifetime = new ProcessLifetimeData();
  const seekTarget = new SeekTargetData();
  assertEquals(getRegisteredConstructor("BackAndForthData"), BackAndForthData);
  assertEquals(getRegisteredConstructor("EveChildUpdateParams"), EveChildUpdateParams);
  assertEquals(getRegisteredConstructor("EveLineData"), EveLineData);
  assertEquals(getRegisteredConstructor("EveRemotePositionCurve"), EveRemotePositionCurve);
  assertEquals(getRegisteredConstructor("EveCustomMask"), EveCustomMask);
  assertEquals(getRegisteredConstructor("EveImpactOverlay"), EveImpactOverlay);
  assertEquals(getRegisteredConstructor("EveSpaceObjectDecal"), EveSpaceObjectDecal);
  assertEquals(getRegisteredConstructor("EveThrottleable"), EveThrottleable);
  assertEquals(getRegisteredConstructor("FollowASplineData"), FollowASplineData);
  assertEquals(getRegisteredConstructor("FormationData"), FormationData);
  assertEquals(getRegisteredConstructor("InertiaData"), InertiaData);
  assertEquals(getRegisteredConstructor("EveLocator2"), EveLocator2);
  assertEquals(getRegisteredConstructor("EveLocatorSets"), EveLocatorSets);
  assertEquals(getRegisteredConstructor("Locator"), Locator);
  assertEquals(getRegisteredConstructor("LocatorData"), LocatorData);
  assertEquals(getRegisteredConstructor("PlacementDataWithIdentifier"), PlacementDataWithIdentifier);
  assertEquals(getRegisteredConstructor("PlayFXData"), PlayFXData);
  assertEquals(getRegisteredConstructor("ProcessLifetimeData"), ProcessLifetimeData);
  assertEquals(getRegisteredConstructor("SeekTargetData"), SeekTargetData);
  assertEquals(backAndForth.locatorIndex, -1);
  assertEquals(backAndForth.seek, true);
  assertEquals(backAndForth.arrived, true);
  assertEquals(params.activationStrength, 1);
  assertEquals(params.controllerUpdateFrequency, 0.5);
  assertEquals(params.isVisible, true);
  assertVec3(params.worldVelocity, [0, 0, 0]);
  assertMat4(params.localToWorldTransform, mat4.create());
  assertVec3(line.position1, [0, 0, 0]);
  assertVec3(line.position2, [0, 0, 0]);
  assertEquals(followSpline.tunnelLock, -1);
  assertEquals(followSpline.tunnelPoint, 0);
  assertEquals(formation.assignedSlot, -1);
  assertVec3(inertia.agentAccel, [0, 0, 0]);
  assertVec3(placement.initialTranslation, [0, 0, 0]);
  assertQuat(placement.initialRotation, [0, 0, 0, 1]);
  assertVec3(placement.initialScale, [1, 1, 1]);
  assertVec3(placement.additionalTranslation, [0, 0, 0]);
  assertQuat(placement.additionalRotation, [0, 0, 0, 1]);
  assertVec3(placement.additionalScale, [1, 1, 1]);
  assertEquals(placement.boneIndex, -1);
  assertEquals(placement.initialPlacementID, -1);
  assertEquals(playFx.effectPlaying, false);
  assertVec3(playFx.oldTarget, [0, 0, 0]);
  assertEquals(lifetime.hasUsedEntryTunnel, false);
  assertEquals(lifetime.hasUsedExitTunnel, false);
  assertEquals(lifetime.assignedLifeTimeTunnel, 0);
  assertEquals(lifetime.tunnelPoint, 0);
  assertEquals(lifetime.hasSpawned, false);
  assertEquals(seekTarget.bucketId, -1);
  assertEquals(seekTarget.locatorIndex, -1);
  assertEquals(seekTarget.arrived, true);
  assertEquals(VarEntry.typeNameOf(fieldRow(BackAndForthData, "timePassed")), "float32");
  assertEquals(VarEntry.typeNameOf(fieldRow(EveChildUpdateParams, "localToWorldTransform")), "mat4");
  assertEquals((fieldRow(EveRemotePositionCurve, "startPositionCurve").structClass ?? fieldRow(EveRemotePositionCurve, "startPositionCurve").edgeType?.[0] ?? null), "ITriVectorFunction");
  assertEquals(VarEntry.typeNameOf(fieldRow(EveLineData, "color1")), "color");
  assertEquals(VarEntry.typeNameOf(fieldRow(EveLocator2, "transform")), "mat4");
  assertEquals(VarEntry.typeNameOf(fieldRow(PlacementDataWithIdentifier, "uniqueID")), "uint32");
  assertEquals(VarEntry.typeNameOf(fieldRow(PlacementDataWithIdentifier, "boneIndex")), "int32");
  assertEquals(VarEntry.typeNameOf(fieldRow(ProcessLifetimeData, "hasSpawned")), "boolean");
  assertEquals(VarEntry.typeNameOf(fieldRow(ProcessLifetimeData, "tunnelPoint")), "int32");
  assertEquals(VarEntry.typeNameOf(fieldRow(SeekTargetData, "position")), "vec3");
  const summary = JSON.parse(await readFile("src/trinity/generated/summary.json", "utf8"));
  const skipped = new Map((summary.skipped || []).map(item => [item.className, item]));
  for (const className of ["BackAndForthData", "EveBasicPerObjectData", "EveChildUpdateParams", "EveCustomMask", "EveLineData", "EveRemotePositionCurve", "EveSpaceObjectDecal", "EveThrottleable", "FollowASplineData", "FormationData", "InertiaData", "EveLocator2", "EveLocatorSets", "Locator", "LocatorData", "PlacementDataWithIdentifier", "PlayFXData", "ProcessLifetimeData", "SeekTargetData"])
  {
    const item = skipped.get(className);
    assert(item && item.family.startsWith("eve"), `${className} should be skipped by generated output`);
  }
});

test("EveCustomMask fills and clears both Carbon per-object mask slots", () =>
{
  const mask = new EveCustomMask();
  const position = [1, 2, 3];
  const scaling = [9, 2, 3];
  const rotation = [0, 0, 0, 1];
  const targets = [1, 0, 1, 0];
  assertEquals(mask.Setup(position, scaling, rotation, true, true, false, 258, targets), true);
  position[0] = 99;
  targets[0] = 0;
  assertVec3(mask.position, [1, 2, 3]);
  assertVec4(mask.targetMaterials, [1, 0, 1, 0]);
  assertEquals(mask.materialIndex, 2);

  const debug = mask.GetDebugDrawMatrix(mat4.create(), 10);
  assertAlmostEquals(debug[0], 1);
  assertAlmostEquals(debug[5], 20);
  assertAlmostEquals(debug[10], 30);
  assertVec3([debug[12], debug[13], debug[14]], [1, 2, 3]);

  // The mask writes into the GPU-form per-object records, so the matrix slot
  // is read back through GetIndex and holds Transpose(inverse).
  const vs = RawData.create("EveSpaceObjectVSData");
  const ps = RawData.create("EveSpaceObjectPSData");
  assertEquals(mask.FillPerObjectData(1, vs, ps), true);
  const expected = mat4.transpose(mat4.create(), mat4.invert(mat4.create(), mat4.fromRotationTranslationScale(mat4.create(), mask.rotation, mask.position, mask.scaling)));
  assertMat4(vs.GetIndex("customMaskMatrix", 1), expected);
  assertVec4(vs.GetIndex("customMaskData", 1), [1, 1, 0, 0]);
  assertVec4(ps.GetIndex("customMaskMaterialIDs", 1), [2, 0, 0, 0]);
  assertVec4(ps.GetIndex("customMaskTargets", 1), [1, 0, 1, 0]);
  assertVec4(ps.Get("customMaskClamps"), [0, 0, 1, 0]);

  assertEquals(EveCustomMask.ZeroPerObjectData(1, vs, ps), true);
  assertMat4(vs.GetIndex("customMaskMatrix", 1), mat4.create());
  assertVec4(vs.GetIndex("customMaskData", 1), [0, 0, 0, 0]);
  assertVec4(ps.GetIndex("customMaskMaterialIDs", 1), [0, 0, 0, 0]);
  assertVec4(ps.GetIndex("customMaskTargets", 1), [0, 0, 0, 0]);
  // Carbon's zeroing path leaves the clamp lanes alone.
  assertVec4(ps.Get("customMaskClamps"), [0, 0, 1, 0]);
});

test("EveSpaceObjectDecal keeps Carbon graph state and private SOF indices CPU-only", () =>
{
  const decal = new EveSpaceObjectDecal();
  assertEquals(decal.batchType, 1);
  assertEquals(decal.parentBoneIndex, -1);
  assertEquals(decal.display, true);
  assertEquals(((fieldRow(EveSpaceObjectDecal, "batchType")?.editFlags & EDITFLAGS.READ) !== 0), true);
  assertEquals(((fieldRow(EveSpaceObjectDecal, "display")?.editFlags & EDITFLAGS.WRITE) !== 0), true);
  assertEquals(((fieldRow(EveSpaceObjectDecal, "display")?.editFlags & EDITFLAGS.PERSIST) !== 0), false);

  const position = [1, 2, 3];
  const scaling = [2, 3, 4];
  decal.SetPosition(position);
  decal.SetScaling(scaling);
  decal.SetRotation([0, 0, 0, 1]);
  position[0] = 99;
  scaling[0] = 99;
  assertVec3(decal.GetPosition(vec3.create()), [1, 2, 3]);
  assertVec3(decal.GetScaling(vec3.create()), [2, 3, 4]);
  assertEquals(decal.Initialize(), true);
  const expectedMatrix = mat4.fromRotationTranslationScale(mat4.create(), decal.rotation, decal.position, decal.scaling);
  assertMat4(decal.GetDecalMatrix(mat4.create()), expectedMatrix);
  assertMat4(mat4.multiply(mat4.create(), decal.GetInverseDecalMatrix(mat4.create()), decal.GetDecalMatrix(mat4.create())), mat4.create());

  const indices = [[0, 1, 2, 3, 4, 5], new Uint32Array([7, 8, 9, 10])];
  decal.SetIndices(indices);
  indices[0][0] = 99;
  assertEquals(decal.hasStaticIndexBuffers, true);
  // Unbuilt, the counts walk the hull mesh's LODs by their original index (EveSpaceObjectDecal.cpp:938-953); Carbon reads
  // the hull geometry with no null test, so a decal that never saw one has no counts to give.
  decal._baseGeometryResource = { GetMeshData: () => ({ lods: [ { originalLodIndex: 1 }, { originalLodIndex: 0 }, { originalLodIndex: 2 } ] }) };
  assertEquals(decal.GetDecalPrimitiveCounts().join(","), "1,2");
  const copied = decal.GetStaticIndexBuffers();
  copied[0][0] = 88;
  assertEquals(decal.GetStaticIndexBuffers()[0][0], 0);

  const optionCalls = [];
  const effect = { SetOption: (...args) => optionCalls.push(args) || true };
  decal.SetEffect(effect);
  decal.SetShaderOption("SKINNED", "1");
  assertEquals(optionCalls[0].join(","), "SKINNED,1");

  const clone = new EveSpaceObjectDecal();
  clone.SetIndices([[1, 2, 3]]);
  clone.name = "kept";
  clone.CopyFrom(decal);
  assertEquals(clone.hasStaticIndexBuffers, true, "CopyFrom preserves the destination's private SOF indices");
  assertVec3(clone.position, [1, 2, 3]);
  // Carbon cpp:388-400 copies the decal matrix itself, and not the name.
  assertMat4(clone.GetDecalMatrix(mat4.create()), decal.GetDecalMatrix(mat4.create()));
  assertEquals(clone.name, "kept");
  decal.SetIndices([]);
  assertEquals(decal.hasStaticIndexBuffers, false);
});

test("EveSpriteSet builds the authored SOF sprite graph without renderer buffers", () =>
{
  const set = new EveSpriteSet();
  assertEquals(set.display, true);
  assertEquals(set.skinned, false);
  assertEquals(set.intensity, 1);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveSpriteSet, "sprites")), "list");
  assertEquals(VarEntry.typeNameOf(fieldRow(EveSpriteSet, "lights")), "array");

  const existing = new EveSpriteSetItem();
  assertEquals(set.Add(existing), existing);
  const simple = set.Add__Scale(vec3.fromValues(1, 2, 3), 4, vec4.fromValues(1, 0, 0, 1), vec4.fromValues(0, 1, 0, 1));
  assertVec3(simple.position, [1, 2, 3]);
  assertEquals(simple.minScale, 4);
  assertEquals(simple.maxScale, 4);
  assertEquals(simple.blinkRate, 0);

  const full = set.Add__Blink(vec3.fromValues(4, 5, 6), 0.25, 0.5, 2, 8, 0.75, vec4.fromValues(0.1, 0.2, 0.3, 0.4), vec4.fromValues(0.5, 0.6, 0.7, 0.8));
  assertEquals(full.blinkRate, 0.25);
  assertEquals(full.blinkPhase, 0.5);
  assertEquals(full.minScale, 2);
  assertEquals(full.maxScale, 8);
  assertEquals(full.falloff, 0.75);
  assertEquals(set.GetSprites().length, 3);

  // A Tr2Effect stand-in: Rebuild reads the hash key directly, because a set
  // with an effect always has a real one (the optional-call lint holds the
  // class to that).
  const effect = { GetHashValue: () => 0 };
  set.SetName("Engine Glow");
  set.SetEffect(effect);
  set.SetSkinned(true);
  assertEquals(set.GetName(), "Engine Glow");
  assertEquals(set.GetEffect(), effect);
  assertEquals(set.skinned, true);
  assertEquals(set.Initialize(), true);
  set.AddLightFromSOF(blue.classes.graph.ClassFrom(EveSpriteLight, { index: 1, boneMatrix: mat4.create() }));
  assertEquals(set.lights.length, 1);
  assertEquals(set.lights[0].index, 1);
  set.Clear();
  assertEquals(set.GetSprites().length, 0);
});

test("EveBannerSet preserves the authored physical attachment graph", () =>
{
  const set = new EveBannerSet();
  const source = new EveBannerItem();
  assertEquals(set.display, true);
  assertEquals(set.isPickable, false);
  assertEquals(set.key, 0);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveBannerSet, "banners")), "structList");
  assertEquals(VarEntry.typeNameOf(fieldRow(EveBannerSet, "lights")), "array");
  assertEquals(VarEntry.typeNameOf(fieldRow(EveBannerSet, "primaryTextureParameter")), "rootRef");
  assertEquals(((fieldRow(EveBannerSet, "primaryTextureParameter")?.editFlags & EDITFLAGS.PERSIST) !== 0), true);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveBannerItem, "reference")), "int32");

  source.bone = 3;
  source.position.set([1, 2, 3]);
  source.scaling.set([4, 5, 6]);
  source.reference = 42;
  const banner = set.AddBanner(source);
  assert(banner instanceof EveBannerItem);
  assert(banner !== source, "Carbon structure-list append copies the banner value");
  assertVec3(banner.position, [1, 2, 3]);
  source.position[0] = 99;
  assertVec3(banner.position, [1, 2, 3]);
  assertEquals(set.GetReference(0), 42);

  const options = [];
  const effect = { SetOption: (...args) => options.push(args), GetHashValue: () => 0x5e7 };
  set.SetEffect(effect);
  set.SetShaderOption("BANNER", "1");
  assertEquals(options[0].join(","), "BANNER,1");
  set.SetKey(-102);
  assertEquals(set.GetPickingID(), 0xffffffff);
  set.SetPrimaryTextureParameter({ resourcePath: "res:/banner.dds" });
  set.AddLightFromSOF(blue.classes.graph.ClassFrom(EveBannerLight, { index: 0, boneMatrix: mat4.create() }));
  assert(set.lights[0] instanceof EveBannerLight);
  const bannerLight = blue.classes.graph.ClassFrom(EveBannerLight, { lightData: { flags: 1 }, saturation: 0.5 });
  assert(bannerLight.lightData instanceof LightData);
  assertEquals(bannerLight.saturation, 0.5);
  assertEquals(new EveBannerLight().saturation, 1);
  assertEquals(set.Initialize(), true);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveBannerLight, "lightProfilePath")), "wpath");
});

test("EvePlaneSet preserves authored quad and SOF-light intent without GPU state", () =>
{
  const set = new EvePlaneSet();
  const item = new EvePlaneSetItem();
  assertEquals(set.display, true);
  assertEquals(set.hideOnLowQuality, false);
  assertEquals(set.skinned, false);
  assertEquals(set.pickBufferID, 0);
  assertVec4(item.color, [1, 1, 1, 1]);
  assertVec4(item.layer1Transform, [1, 1, 0, 0]);
  assertVec4(item.blinkData, [1, 0, 1, 0]);
  assertEquals(VarEntry.typeNameOf(fieldRow(EvePlaneSetItem, "blinkData")), "vec4");
  assertEquals(((fieldRow(EvePlaneSetItem, "blinkData")?.editFlags & EDITFLAGS.PERSIST) !== 0), true);
  item.blinkData.set([0.25, 0.5, 0.75, 1]);
  const restoredItem = EvePlaneSetItem.from(item.GetValues());
  assertVec4(restoredItem.blinkData, [0.25, 0.5, 0.75, 1]);
  assertEquals(VarEntry.typeNameOf(fieldRow(EvePlaneSet, "planes")), "list");

  set.AddPlaneItem(item);
  assertEquals(set.GetPlanes()[0], item, "Carbon plane vectors preserve item identity");
  set.SetPickBufferID(258);
  assertEquals(set.pickBufferID, 2);
  set.SetIsSkinned(true);
  assertEquals(set.skinned, true);

  const options = [];
  set.SetEffect({ SetOption: (...args) => options.push(args), GetHashValue: () => 0x9a });
  set.SetShaderOption("SKINNED", "1");
  assertEquals(options[0].join(","), "SKINNED,1");
  set.SetImageMapParameter({ name: "ImageMap" });
  set.SetLayerMap1Parameter({ name: "LayerMap1" });
  set.SetLayerMap2Parameter({ name: "LayerMap2" });
  set.SetMaskMapParameter({ name: "MaskMap" });
  set.AddLightFromSOF(blue.classes.graph.ClassFrom(EvePlaneLight, { index: 0, boneMatrix: mat4.create() }));
  assert(set.lights[0] instanceof EvePlaneLight);
  const planeLight = blue.classes.graph.ClassFrom(EvePlaneLight, { lightData: { flags: 1 }, fadeType: EvePlaneLight.FT_FADEINOUT });
  assert(planeLight.lightData instanceof LightData);
  assertEquals(planeLight.saturation, 1);
  assertEquals(planeLight.fadeType, 4);
  assertEquals(EvePlaneLight.FadeType.FT_BLINK, 1);
  assertEquals(VarEntry.typeNameOf(fieldRow(EvePlaneLight, "lightProfilePath")), "wpath");
  assertEquals(VarEntry.typeNameOf(fieldRow(EvePlaneSet, "lights")), "array");
  assertEquals(VarEntry.typeNameOf(fieldRow(EvePlaneSet, "imageMapParameter")), "rootRef");
  assertEquals(((fieldRow(EvePlaneSet, "maskMapParameter")?.editFlags & EDITFLAGS.PERSIST) !== 0), true);
  assertEquals(set.Initialize(), true);
});

test("EveSpotlightSet preserves authored cone, glow, and SOF-light intent", () =>
{
  const set = new EveSpotlightSet();
  const item = new EveSpotlightSetItem();
  assertEquals(item.boneIndex, 0);
  assertVec4(item.coneColor, [1, 1, 1, 1]);
  assertVec4(item.flareColor, [1, 1, 1, 1]);
  assertVec4(item.spriteColor, [1, 1, 1, 1]);
  assertVec3(item.spriteScale, [1, 1, 1]);

  set.AddSpotlightItem(item);
  assert(set.GetSpotlightItems()[0] === item, "Carbon retains spotlight item identity");
  set.SetName("spotlights");
  set.SetSkinned(true);
  assertEquals(set.GetName(), "spotlights");
  assertEquals(set.skinned, true);

  const coneEffect = new Tr2Effect(), glowEffect = new Tr2Effect();
  set.SetConeEffect(coneEffect);
  set.SetGlowEffect(glowEffect);
  assert(set.GetConeEffect() === coneEffect);
  assert(set.GetGlowEffect() === glowEffect);
  set.SetShaderOption("SKINNED", "1");
  assertEquals(coneEffect.GetOption("SKINNED"), "1");
  assertEquals(glowEffect.GetOption("SKINNED"), "1");

  const rawLight = {
    lightData: { position: [1, 2, 3], brightness: 2, flags: 1 },
    index: 7,
    lightProfilePath: "res:/profile.lp",
    boosterGainInfluence: true
  };
  const light = blue.classes.graph.ClassFrom(EveSpotlightLight, rawLight);
  assert(light.lightData instanceof LightData);
  assertVec3(light.lightData.position, [1, 2, 3]);
  assertEquals(light.index, 7);
  assertEquals(light.lightProfilePath, "res:/profile.lp");
  assertEquals(light.boosterGainInfluence, true);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveSpotlightLight, "lightProfilePath")), "wpath");
  set.AddLightFromSOF(blue.classes.graph.ClassFrom(EveSpotlightLight, rawLight));
  assert(set.lights[0] instanceof EveSpotlightLight);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveSpotlightSet, "lights")), "array");
  assertEquals(VarEntry.typeNameOf(fieldRow(EveSpotlightSet, "spotlightItems")), "list");
  assertEquals(set.Initialize(), true);
});

test("EveSpriteLineSet expands Carbon line and circle positions and packs them as sprite pool vertices", () =>
{
  const line = new EveSpriteLineSetItem();
  vec3.set(line.position, 1, 2, 3);
  vec3.set(line.scaling, 3, 1, 1);
  line.spacing = 2;
  quat.setAxisAngle(line.rotation, [0, 0, 1], Math.PI * 0.5);
  const positions = line.GetPositions();
  assertEquals(positions.length, 3);
  assertVec3(positions[0], [1, 2, 3]);
  assertVec3(positions[1], [1, 4, 3]);
  assertVec3(positions[2], [1, 6, 3]);
  // Carbon returns Sphere(center, halfLength); the port fills its enclosing box.
  assertVec3(box3.$min(line.GetBounds(box3.create())), [-2, 2, 0]);
  assertVec3(box3.$max(line.GetBounds(box3.create())), [4, 8, 6]);
  assertEquals(line.GetBoneIndex(), 0);

  const circle = new EveSpriteLineSetItem();
  circle.isCircle = true;
  vec3.set(circle.scaling, 2, 4, 1);
  circle.spacing = 4;
  const circlePositions = circle.GetPositions();
  assertEquals(circlePositions.length, 4);
  assertVec3(circlePositions[0], [0, 0, 4]);
  assertVec3(circlePositions[1], [2, 0, 0]);
  assertVec3(circlePositions[2], [0, 0, -4]);
  assertVec3(circlePositions[3], [-2, 0, 0]);
  assertVec3(box3.$min(circle.GetBounds(box3.create())), [-4, -4, -4]);
  assertVec3(box3.$max(circle.GetBounds(box3.create())), [4, 4, 4]);

  const set = new EveSpriteLineSet();
  const options = [];
  const effect = { SetOption: (...args) => options.push(args), GetHashValue: () => 0x1234 };
  set.Setup(effect, true);
  set.Add(line);
  assert(set.spriteLines[0] === line, "Carbon retains sprite-line identity");
  set.SetShaderOption("SKINNED", "1");
  assertEquals(options[0].join(","), "SKINNED,1");
  assertEquals(set.effectHash, 0, "the key is taken when the sprites are packed (cpp:87-90)");

  const rawLight = {
    lightData: { position: [4, 5, 6], brightness: 3, flags: 1 },
    blinkPhase: 0.25,
    blinkRate: 2,
    minScale: 1,
    maxScale: 5,
    index: 2,
    lightProfilePath: "res:/sprite-profile.lp"
  };
  const light = blue.classes.graph.ClassFrom(EveSpriteLight, rawLight);
  assert(light.lightData instanceof LightData);
  assertVec3(light.lightData.position, [4, 5, 6]);
  assertEquals(light.index, 2);
  assertEquals(light.lightProfilePath, "res:/sprite-profile.lp");
  assertEquals(VarEntry.typeNameOf(fieldRow(EveSpriteLight, "lightProfilePath")), "wpath");
  set.AddLightFromSOF(blue.classes.graph.ClassFrom(EveSpriteLight, rawLight));
  assert(set.lights[0] instanceof EveSpriteLight);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveSpriteLineSet, "lights")), "array");
  assertEquals(set.display, true);
  assertEquals(set.Initialize(), true);

  // Carbon ReallocateResources (cpp:84-138): one 32-byte pool vertex per
  // sprite, the blink phase stepping by blinkPhaseShift, activation 1.
  assertEquals(set.effectHash, 0x1234);
  assertEquals(set._spriteData.length, 3);
  assertEquals(set._buffer.byteLength, 3 * 32);
  const view = new DataView(set._buffer.buffer);
  assertEquals(view.getFloat32(32 + 4, true), 4, "second sprite's y");
  assertEquals(view.getUint16(12, true), 0x3c00, "activation half 1.0");
});

test("EveHazeSet exposes authored SOF lights through its public graph", () =>
{
  const set = new EveHazeSet();
  set.AddLightFromSOF(blue.classes.graph.ClassFrom(EveHazeSetLight, {
    lightData: { position: [7, 8, 9], flags: 1 },
    index: 3,
    lightProfilePath: "res:/haze-profile.lp"
  }));
  assert(set.lights[0] instanceof EveHazeSetLight);
  assertVec3(set.lights[0].lightData.position, [7, 8, 9]);
  assertEquals(set.lights[0].lightProfilePath, "res:/haze-profile.lp");
  assertEquals(VarEntry.typeNameOf(fieldRow(EveHazeSet, "lights")), "array");
  assertEquals(VarEntry.typeNameOf(fieldRow(EveHazeSetLight, "lightProfilePath")), "wpath");
});

test("Tr2Light subclasses preserve Carbon graph defaults without resource realization", () =>
{
  const base = new Tr2Light();
  const point = new Tr2PointLight();
  const spot = new Tr2SpotLight();
  const textured = new Tr2TexturedPointLight();

  // Owners hold Carbon's embedded LightData m_lightData (Tr2Light.h:102); the
  // Blue-mapped members are accessors over it.
  assert(base.GetLightData() instanceof LightData);
  assertEquals(getRegisteredClassName(LightData), "LightData");
  assertEquals(base.type, Tr2Light.UNDEFINED_LIGHT);
  assertEquals(point.type, Tr2Light.POINT_LIGHT);
  assertEquals(spot.type, Tr2Light.SPOT_LIGHT);
  assertEquals(textured.type, Tr2Light.POINT_LIGHT);
  assertEquals(point.isDynamic, false);
  assertEquals(spot.isDynamic, false);
  assertEquals(textured.isDynamic, true);
  assertEquals(textured.texture, null);
  assertEquals(textured.Initialize(), true);

  assertEquals(new Tr2PointLight().type, Tr2Light.POINT_LIGHT);
  assertEquals(new Tr2SpotLight().type, Tr2Light.SPOT_LIGHT);
  const texturedDefaults = new Tr2TexturedPointLight();
  assertEquals(texturedDefaults.type, Tr2Light.POINT_LIGHT);
  assertEquals(texturedDefaults.isDynamic, true);
  // The Blue-mapped LightData members are accessors over the light's embedded
  // record, reading and writing it in place.
  assertEquals(point.flags, 1);
  assertEquals(spot.flags, 1);
  assertEquals(textured.flags, 1);
  assertEquals(point.brightness, 1);
  assertEquals(point.noiseFrequency, 1);
  assertEquals(point.noiseOctaves, 1);
  assertEquals(point.boneIndex, -1);
  assertVec4(point.color, [0, 0, 0, 1]);
  assertEquals(Object.hasOwn(point, "position"), false, "the record holds the storage, not the light");
  assertEquals(Object.hasOwn(spot, "outerAngle"), false, "the record holds the storage, not the light");
  assert(point.position === point.GetLightData().position, "the accessor returns the record's math buffer");
  assert(point.color === point.GetLightData().color, "the accessor returns the record's math buffer");
  const positionBuffer = point.position;
  point.position = [1, 2, 3];
  assert(point.position === positionBuffer, "the setter copies into the record's own buffer");
  assertVec3(point.GetLightData().position, [1, 2, 3]);
  point.brightness = 2.5;
  assertEquals(point.GetLightData().brightness, 2.5);
  // The accessors carry the Carbon Blue persistence flags.
  assertEquals(((fieldRow(Tr2PointLight, "position")?.editFlags & EDITFLAGS.PERSIST) !== 0), true);
  assertEquals(((fieldRow(Tr2PointLight, "brightness")?.editFlags & EDITFLAGS.PERSIST) !== 0), true);
  assertEquals(((fieldRow(Tr2SpotLight, "outerAngle")?.editFlags & EDITFLAGS.PERSIST) !== 0), true);
  assertEquals(((fieldRow(Tr2TexturedPointLight, "texturePath")?.editFlags & EDITFLAGS.PERSIST) !== 0), true);
  assertEquals(fieldRow(Tr2Light, "lightData"), null, "the record is not a Blue attribute");
  assertEquals(((fieldRow(Tr2TexturedPointLight, "texture")?.editFlags & EDITFLAGS.READ) !== 0), true);

  const lightDataIdentity = point.GetLightData();
  const positionIdentity = point.position;
  const data = new LightData();
  data.radius = 12;
  data.position.set([9, 8, 7]);
  point.SetLightData(data);
  data.radius = 99;
  data.position[0] = 99;
  assertEquals(point.GetLightData(), lightDataIdentity, "SetLightData copies into the held record");
  assertEquals(point.position, positionIdentity, "SetLightData copies into the existing math buffers");
  assertEquals(point.GetLightData().radius, 12, "Carbon SetLightData copies the value struct");
  assertVec3(point.position, [9, 8, 7]);
  point.SetBrightnessMultiplier(0.25);
  assertEquals(point.GetBrightnessMultiplier(), 0.25);
  point.ChangeLightColor([0.1, 0.2, 0.3, 0.4]);
  assertVec4(point.color, [0.1, 0.2, 0.3, 0.4]);
  assertVec4(point.GetLightData().color, [0.1, 0.2, 0.3, 0.4]);

  const hydrated = Tr2PointLight.from({ position: [4, 5, 6], brightness: 3 });
  assertVec3(hydrated.position, [4, 5, 6]);
  assertVec3(hydrated.GetLightData().position, [4, 5, 6]);
  assertEquals(hydrated.brightness, 3);
  assert(hydrated.position !== point.position, "light instances keep independent mutable values");
  // lightData is not a member, so a strict values read naming it fails.
  let nestedError = null;
  try { Tr2PointLight.from({ lightData: { position: [7, 8, 9], radius: 5 } }, { isStrict: true }); }
  catch (error) { nestedError = error; }
  assert(/unknown key lightData for Tr2PointLight/.test(nestedError?.message ?? ""), "nested lightData is not a member");
  const values = hydrated.GetValues();
  assertEquals(Object.hasOwn(values, "lightData"), false, "the Blue rows serialize by name, not as a nested record");
  assertVec3(values.position, [4, 5, 6]);
});

test("EveImpactOverlay constructs the CPU graph required by SOF", () =>
{
  const overlay = new EveImpactOverlay();
  const faders = [overlay.shieldHardening, overlay.shieldBoosting, overlay.armorRepairing, overlay.armorHardening, overlay.hullRepairing];
  assertEquals(faders.every(fader => fader instanceof Tr2ScalarFader), true);
  assertEquals(new Set(faders).size, 5, "Carbon creates five independent faders");
  assertEquals(overlay.configuration, 0);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveImpactOverlay, "configuration")), "int32");
  assertEquals(fieldRow(EveImpactOverlay, "configuration")?.enumType, "trinity.ITriTargetable.ImpactConfiguration");
  assertEquals(overlay.GetArmorImpactLifeTime(), 10);
  assertVec3(overlay.GetLastDamageState(new Float32Array(3)), [1, 1, 1]);
  assertEquals(overlay.GetDataTextureOffset(), -1);
  assertEquals(overlay.GetDamageOverlay().damageLocatorCount, 0, "Carbon keeps the count on the damage overlay and has no getter");

  const curve = {};
  const armorEmitter = {};
  const hullEmitter = {};
  const shader = {};
  const mesh = {};
  assertEquals(overlay.Set(curve, armorEmitter, hullEmitter, shader, mesh, false), undefined, "Carbon Set is void (cpp:51)");
  assertEquals(overlay.hullDamageFlickerCurve, curve);
  assertEquals(overlay.armorImpactEmitter, armorEmitter);
  assertEquals(overlay.hullImpactEmitter, hullEmitter);
  assertEquals(overlay.armorDamageShader, shader);
  assertEquals(overlay.mesh, mesh);
  assertEquals(overlay.HasShieldEllipsoid(), false);

  overlay.SetSeed(-1);
  overlay.SetDamageLocatorCount(3);
  assertEquals(overlay.seed, 0xffffffff);
  assertEquals(overlay.GetDamageOverlay().damageLocatorCount, 3);
  assertEquals(overlay.Initialize(), true);

  assertEquals(overlay.ToggleEffect("shieldboost", true, 8), undefined, "Carbon ToggleEffect is void (cpp:513)");
  assertEquals(overlay.shieldBoosting.kickInLength, 2);
  assertEquals(overlay.shieldBoosting.fading, 0.5);
  assertEquals(overlay.shieldHardening.fading, 0);
  overlay.ToggleEffect("ShieldBoost", true, 8);
  assertEquals(overlay.shieldBoosting.fading, 0.5, "names are case-sensitive; ShieldBoost goes to the damage overlay");
});

test("EveLocator2 exposes Carbon name and transform helpers", () =>
{
  const locator = new EveLocator2();
  assertEquals(locator.GetName(), "");
  assertMat4(locator.GetTransform(), mat4.create());
  locator.SetName("locator_turret_01");
  assertEquals(locator.GetName(), "locator_turret_01");
  const transform = mat4.create();
  mat4.setTranslationFromValues(transform, 4, 5, 6);
  locator.SetTransform(transform);
  assertMat4(locator.GetTransform(), transform);
  transform[12] = 99;
  assertAlmostEquals(locator.GetTransform()[12], 4);
});
test("EveLocatorSets translates and copies locator lists", () =>
{
  const set = new EveLocatorSets();
  const first = makeLocator([1, 2, 3], [0, 0, 0, 1], [1, 1, 1], 7);
  const second = makeLocator([4, 5, 6], [0, 0, 1, 0], [2, 2, 2], 8);
  set.Set("damage", [first]);
  assertEquals(set.GetName(), "damage");
  assert(set.HasName("damage"));
  assertEquals(set.GetLocators().length, 1);
  assertVec3(set.GetLocators()[0].position, [1, 2, 3]);
  assertEquals(set.GetLocators()[0].boneIndex, 7);
  first.position[0] = 99;
  assertVec3(set.GetLocators()[0].position, [1, 2, 3]);
  set.Append([second]);
  assertEquals(set.GetLocators().length, 2);
  assertVec3(set.GetLocators()[1].position, [4, 5, 6]);
  // Carbon's Set copies records by value: (Locator)locators[i].
  const replacement = { position: [7, 8, 9], direction: [0, 0, 0, 1], boneIndex: 4 };
  set.Set("damage", [set.GetLocators()[0], replacement]);
  assertVec3(set.GetLocators()[1].position, [7, 8, 9]);
  assertVec3(set.GetLocators()[1].scale, [1, 1, 1], "a field the record lacks keeps Locator's default");
  assertEquals(set.GetLocators()[1].boneIndex, 4);
  replacement.position[0] = 99;
  assertVec3(set.GetLocators()[1].position, [7, 8, 9]);
  const zero = vec3.create();
  set.Translate(zero);
  assertVec3(set.GetLocators()[0].position, [1, 2, 3]);
  set.Translate(vec3.fromValues(10, 20, 30));
  assertVec3(set.GetLocators()[0].position, [11, 22, 33]);
  assertVec3(set.GetLocators()[1].position, [17, 28, 39]);
});
test("EveThrottleable mirrors Carbon update skipping against Blue actual time", t =>
{
  // ShouldSkipUpdate reads BeOS->GetActualTime() itself, in Blue 100ns ticks
  // (EveThrottleable.cpp:19); 100 seconds is 1e9 ticks.
  let clock = 1_000_000_000;
  t.mock.method(blue.os, "GetActualTime", () => clock);
  const throttle = new EveThrottleable();
  assertEquals(throttle.currentUpdateFrequency, 10);
  assertEquals(throttle.minUpdateFrequency, 2);
  assertEquals(throttle.maxUpdateFrequency, 20);
  assertEquals(throttle.updateThrottle, true);
  assertEquals(throttle.ShouldSkipUpdate(1), false);
  assertEquals(throttle.currentUpdateFrequency, 20);
  assertEquals(throttle._nextUpdateTS, clock + 500_000, "1/20 s later, through TimeFromDouble");
  clock += 100_000;
  assertEquals(throttle.ShouldSkipUpdate(0), true);
  assertEquals(throttle.currentUpdateFrequency, 20);
  clock += 500_000;
  assertEquals(throttle.ShouldSkipUpdate(0), false);
  assertEquals(throttle.currentUpdateFrequency, 2);
  // uint32_t bounds: a max below the min wraps before the float cast (cpp:29).
  throttle.maxUpdateFrequency = 2;
  throttle.minUpdateFrequency = 3;
  clock += 10_000_000;
  assertEquals(throttle.ShouldSkipUpdate(0.5), false);
  // CE-193: the wrapped range, in float arithmetic (cpp:31).
  assertEquals(throttle.currentUpdateFrequency, Math.fround(Math.fround(0.5 * Math.fround(4294967295)) + 3));
  throttle.updateThrottle = false;
  assertEquals(throttle.ShouldSkipUpdate(1), false);
});
test("EveRemotePositionCurve caches Carbon remote sweep values", () =>
{
  const curve = new EveRemotePositionCurve();
  curve.startPositionCurve = makeVectorFunction((time, out) =>
  {
    out[0] = time;
    out[1] = time * 2;
    out[2] = time * 3;
    return out;
  });
  curve.offsetDir1[0] = 1;
  curve.offsetDir1[1] = 2;
  curve.offsetDir1[2] = 3;
  curve.offsetDir2[0] = 5;
  curve.offsetDir2[1] = 6;
  curve.offsetDir2[2] = 7;
  curve.delayTime = 1;
  curve.sweepTime = 4;
  const out = vec3.create();
  // Carbon's Be::Time Update sweeps; the start latches at 10 s and the start curve samples in seconds.
  curve.Update__Ticks(100_000_000, out);
  assertVec3(out, [11, 22, 33]);
  assertVec3(curve.value, [11, 22, 33]);
  curve.Update__Ticks(130_000_000, out);
  assertVec3(out, [16, 30, 44]);
  assertVec3(curve.value, [16, 30, 44]);
  const cached = vec3.create();
  curve.GetValueAt(999, cached);
  assertVec3(cached, [16, 30, 44]);
});
test("EveRemotePositionCurve preserves Carbon no-start and derivative behavior", () =>
{
  const curve = new EveRemotePositionCurve();
  curve.value[0] = 9;
  curve.value[1] = 8;
  curve.value[2] = 7;
  const out = vec3.fromValues(1, 1, 1);
  curve.Update__Ticks(30_000_000, out);
  assertVec3(out, [0, 0, 0]);
  assertVec3(curve.value, [9, 8, 7]);
  curve.GetValueDotAt(3, out);
  assertVec3(out, [0, 0, 0]);
  out[0] = 4;
  out[1] = 5;
  out[2] = 6;
  curve.GetValueDoubleDotAt(3, out);
  assertVec3(out, [4, 5, 6]);
  // The double Update is Carbon's no-op.
  curve.Update(3, out);
  assertVec3(out, [4, 5, 6]);
});
test("EveLODHelper follows Carbon update and merge thresholds", () =>
{
  assertEquals(EveLODHelper.ShouldUpdate(Tr2Lod.TR2_LOD_LOW, 0.99), false);
  assertEquals(EveLODHelper.ShouldUpdate(Tr2Lod.TR2_LOD_LOW, 1), true);
  assertEquals(EveLODHelper.ShouldUpdate(Tr2Lod.TR2_LOD_MEDIUM, 0.1), true);
  assertEquals(EveLODHelper.ShouldUpdate(Tr2Lod.TR2_LOD_HIGH, 0), true);
  assertEquals(EveLODHelper.MergeLOD(Tr2Lod.TR2_LOD_UNSPECIFIED, Tr2Lod.TR2_LOD_MEDIUM), Tr2Lod.TR2_LOD_MEDIUM);
  assertEquals(EveLODHelper.MergeLOD(Tr2Lod.TR2_LOD_LOW, Tr2Lod.TR2_LOD_HIGH), Tr2Lod.TR2_LOD_HIGH);

  const sphere = vec4.fromValues(1, 2, 3, 4);
  const context = {
    GetFrustum()
    {
      return {
        IsSphereVisible: value => value === sphere,
        GetPixelSizeAccross: () => 15
      };
    },
    GetLowDetailThreshold: () => 10,
    GetMediumDetailThreshold: () => 20
  };
  assertEquals(EveLODHelper.MergeLOD__SphereUpdateContext(Tr2Lod.TR2_LOD_LOW, sphere, context), Tr2Lod.TR2_LOD_MEDIUM);
  context.GetFrustum = () => ({
    IsSphereVisible: () => false,
    GetPixelSizeAccross: () => 100
  });
  assertEquals(EveLODHelper.MergeLOD__SphereUpdateContext(Tr2Lod.TR2_LOD_HIGH, sphere, context), Tr2Lod.TR2_LOD_UNSPECIFIED);
});

test("virtual camera float behaviours follow Carbon update semantics", () =>
{
  const base = new EveVirtualCameraBehaviourFloatBase();
  base.SetName("Fov");
  assertEquals(base.GetName(), "Fov");
  assert(base.IsActive());
  base.active = false;
  assert(!base.IsActive());

  const set = new EveVirtualCameraBehaviourFloatSet();
  set.value = 7;
  assertEquals(set.GetName(), "Set");
  assertEquals(set.Update(null, 2), 5);

  const add = new EveVirtualCameraBehaviourFloatAdd();
  add.value = 4;
  assertEquals(add.Update(new EveVirtualCamera(), 0, 0, 2), 4);
  let curveName = "";
  add.scaleCurve = Object.assign(new Tr2CurveScalar(), {
    SetName: value => curveName = value,
    GetValue: time => time * 0.5
  });
  add.SetName("Roll");
  assertEquals(curveName, "Roll - Scale Curve");
  assertEquals(add.Update(Object.assign(new EveVirtualCamera(), { animationTimelineLength: 4 }), 0, 0, 2), 1);

  const damping = new EveVirtualCameraBehaviourFloatDamping();
  damping.dampingFactor = 0.5;
  assertEquals(damping.Update(null, 10, 0, 0), 0);
  assertEquals(damping.Update(null, 20, 0, 1), -5);
  assertEquals(damping.Update(null, 20, 0, 2), -2.5);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveVirtualCameraBehaviourFloatDamping, "dampingFactor")), "float32");
});

test("virtual camera float noise builds and evaluates Carbon shake data", () =>
{
  const noise = new EveVirtualCameraBehaviourFloatNoise();
  assert(noise instanceof EveVirtualCameraBehaviourFloatBase);
  assertEquals(noise.GetName(), "Shake");
  assertEquals(noise.perlineScale, 1);
  assertEquals(noise.octaves, 8);
  assertEquals(noise.magnitude, 1);
  assertEquals(noise.magnitudeCurve.extrapolationBefore, Tr2CurveExtrapolation.LINEAR);
  assertEquals(noise.magnitudeCurve.keys.map(key => `${key.time}:${key.value}`).join(","), "0:0,0.001:0.8,0.1:1,1:0");
  noise.SetName("Impact");
  assertEquals(noise.magnitudeCurve.name, "Impact - Magnitude Curve");

  noise.magnitudeCurve = null;
  noise.octaves = 1;
  assertAlmostEquals(noise.Update(null, 100, 0, 0.21), TriPerlinCurve.PerlinNoise1D(0.21, 2, 2, 1), 1e-12);
  noise.octaves = -1;
  assertEquals(noise.Update(null, 100, 0, 1), 0);
});

test("virtual camera vector offset, damping, and inertia follow Carbon", () =>
{
  const base = new EveVirtualCameraBehaviourVector3Base();
  base.SetName("Position");
  assertEquals(base.GetName(), "Position");
  assert(base.IsActive());

  const offset = new EveVirtualCameraBehaviourVector3Offset();
  offset.offset = vec3.fromValues(0, 0, 1);
  offset.proportional = true;
  offset.world = false;
  assertVec3(offset.Update(null, vec3.create(), 0, 0, vec3.create(), 2, vec3.fromValues(1, 0, 0), vec3.create()), [2, 0, 0]);
  offset.world = true;
  offset.proportional = false;
  assertVec3(offset.Update(null, vec3.create(), 0, 0, vec3.create(), 2, vec3.fromValues(1, 0, 0), vec3.create()), [0, 0, 1]);

  const damping = new EveVirtualCameraBehaviourVector3Damping();
  damping.dampingRatio = 0.5;
  assertVec3(damping.Update(null, vec3.fromValues(0, 0, 0), 0, 0, undefined, undefined, undefined, vec3.create()), [0, 0, 0]);
  assertVec3(damping.Update(null, vec3.fromValues(10, 0, 0), 0, 1, undefined, undefined, undefined, vec3.create()), [-5, 0, 0]);
  assertVec3(damping.Update(null, vec3.fromValues(10, 0, 0), 0, 2, undefined, undefined, undefined, vec3.create()), [-2.5, 0, 0]);

  const inertia = new EveVirtualCameraBehaviourVector3Inertia();
  inertia.inertiaFactor = 2;
  assertVec3(inertia.Update(null, vec3.create(), 0.5, 0, undefined, undefined, undefined, vec3.create()), [0, 0, 0]);
  assertVec3(inertia.Update(null, vec3.fromValues(10, 0, 0), 0.5, 1, undefined, undefined, undefined, vec3.create()), [-5, 0, 0]);
  assertVec3(inertia.Update(null, vec3.fromValues(10, 0, 0), 0.5, 2, undefined, undefined, undefined, vec3.create()), [-1.25, 0, 0]);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveVirtualCameraBehaviourVector3Damping, "dampingRatio")), "float32");
});

test("virtual camera vector shake uses Carbon component phases and view scaling", () =>
{
  const shake = new EveVirtualCameraBehaviourVector3Shake();
  assert(shake instanceof EveVirtualCameraBehaviourVector3Base);
  assertEquals(shake.GetName(), "Shake");
  assertVec3(shake.magnitude, [1, 0.6, 0.2]);
  assertEquals(shake.magnitudeCurve.keys.length, 4);
  shake.SetName("Camera");
  assertEquals(shake.magnitudeCurve.name, "Camera - Magnitude Curve");

  const camera = Object.assign(new EveVirtualCamera(), {
    GetAnimationTimelineLength: () => 1,
    GetPosition: out => vec3.set(out, 0, 0, 0),
    GetPointOfInterest: out => vec3.set(out, 0, 0, 2),
    GetRightDirection: out => vec3.set(out, 1, 0, 0),
    GetUpDirection: out => vec3.set(out, 0, 1, 0),
    GetForwardDirection: out => vec3.set(out, 0, 0, 1)
  });
  shake.magnitudeCurve = null;
  shake.magnitude = vec3.fromValues(1, 1, 1);
  shake.octaves = 1;
  shake.scaleByView = false;
  const raw = [1.1, 10.1, 18.3].map(value => TriPerlinCurve.PerlinNoise1D(value, 2, 2, 1));
  assertVec3(shake.Update(camera, vec3.create(), 0, 0, undefined, undefined, undefined, vec3.create()), raw, 1e-6);
  shake.scaleByView = true;
  assertVec3(shake.Update(camera, vec3.create(), 0, 0, undefined, undefined, undefined, vec3.create()), raw.map(value => Math.atan(value) * 2), 1e-6);
});

test("virtual camera vector movement behaviours follow Carbon", () =>
{
  const camera = Object.assign(new EveVirtualCamera(), {
    GetAnimationTimelineLength: () => 4,
    GetForwardDirection: out => vec3.set(out, 0, 0, 1),
    GetRightDirection: out => vec3.set(out, 1, 0, 0),
    GetUpDirection: out => vec3.set(out, 0, 1, 0)
  });
  const between = new EveVirtualCameraBehaviourVector3MoveBetween();
  between.start = vec3.create();
  between.end = vec3.fromValues(4, 0, 0);
  between.interpolationCurve = Object.assign(new Tr2CurveScalar(), { GetValue: time => time });
  assertVec3(between.Update(camera, vec3.create(), 0, 1, vec3.create(), 1, vec3.fromValues(0, 0, 1), vec3.create()), [1, 0, 0]);
  between.world = false;
  between.proportional = true;
  between.start = vec3.create();
  between.end = vec3.fromValues(0, 0, 2);
  assertVec3(between.Update(camera, vec3.create(), 0, 2, vec3.create(), 2, vec3.fromValues(1, 0, 0), vec3.create()), [2, 0, 0]);
  assertVec3(between.Update(Object.assign(new EveVirtualCamera(), { animationTimelineLength: 0 }), vec3.create(), 0, 2, vec3.create(), 2, vec3.fromValues(1, 0, 0), vec3.create()), [0, 0, 2]);

  for (const [Behaviour, expected] of [[EveVirtualCameraBehaviourVector3MoveForward, [0, 0, 1]], [EveVirtualCameraBehaviourVector3MoveRight, [1, 0, 0]], [EveVirtualCameraBehaviourVector3MoveUp, [0, 1, 0]]])
  {
    const behaviour = new Behaviour();
    behaviour.value = 2;
    behaviour.proportional = false;
    behaviour.scaleCurve = Object.assign(new Tr2CurveScalar(), { GetValue: time => time });
    assertVec3(behaviour.Update(camera, vec3.create(), 0, 2, vec3.create(), 3, vec3.fromValues(0, 0, 1), vec3.create()), expected);
  }
  assert(new EveVirtualCameraBehaviourVector3MoveRight() instanceof EveVirtualCameraBehaviourVector3MoveForward);
  assert(new EveVirtualCameraBehaviourVector3MoveUp() instanceof EveVirtualCameraBehaviourVector3MoveForward);

  const orbit = new EveVirtualCameraBehaviourVector3Orbit();
  orbit.world = true;
  orbit.proportional = false;
  orbit.start = 0;
  orbit.end = 90;
  orbit.distance = 2;
  orbit.orbitCurve = Object.assign(new Tr2CurveScalar(), { GetValue: time => time });
  orbit.distanceScalarCurve = Object.assign(new Tr2CurveScalar(), { GetValue: () => 1 });
  assertVec3(orbit.Update(camera, vec3.create(), 0, 4, vec3.create(), 3, vec3.fromValues(0, 0, 1), vec3.create()), [2, 0, 0]);
  assertEquals((fieldRow(EveVirtualCameraBehaviourVector3MoveBetween, "interpolationCurve").structClass ?? fieldRow(EveVirtualCameraBehaviourVector3MoveBetween, "interpolationCurve").edgeType?.[0] ?? null), "Tr2CurveScalar");
});

test("EveVirtualCamera follows Carbon playback, transforms, and behaviours", () =>
{
  const camera = new EveVirtualCamera();
  assertEquals(camera.GetName(), "Virtual Camera");
  assertEquals(camera.GetAnimationTimelineLength(), 10);
  camera.SetPosition(vec3.fromValues(1, 2, 3));
  camera.SetPointOfInterest(vec3.fromValues(1, 2, 4));
  camera.SetFov(0.8);
  camera.SetRoll(15);
  assertVec3(camera.GetPosition(vec3.create()), [1, 2, 3]);
  assertVec3(camera.GetPointOfInterest(vec3.create()), [1, 2, 4]);
  assertVec3(camera.GetForwardDirection(vec3.create()), [0, 0, 1]);

  const copy = new EveVirtualCamera();
  copy.CopyTransform(camera);
  assertVec3(copy.position, [1, 2, 3]);
  assertEquals(copy.fov, 0.8);
  camera.UpdateExternal(vec3.fromValues(4, 5, 6), vec3.fromValues(4, 5, 7), 1.2, 2);
  assertVec3(camera.position, [4, 5, 6]);
  assertEquals(camera.roll, 2);

  camera.positionBehaviours.push({
    IsActive: () => true,
    Update: () => vec3.fromValues(1, 2, 3)
  });
  camera.fovBehaviours.push({
    IsActive: () => true,
    Update: (_camera, current) => 3 - current
  });
  camera.Play();
  camera.Update(0.5);
  assertEquals(camera.localElapsedTime, 0.5);
  assertVec3(camera.position, [1, 2, 3]);
  assertEquals(camera.fov, 3);
  camera.Pause();
  camera.UpdateToLocalTime(2);
  assertAlmostEquals(camera.localElapsedTime, 2);
  assert(!camera.running);
  camera.Stop();
  assertEquals(camera.localElapsedTime, 0);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveVirtualCamera, "animationTimelineLength")), "float32");
});

test("virtual camera cut and lerp transitions follow Carbon lifecycle", () =>
{
  const source = new EveVirtualCamera();
  source.UpdateExternal(vec3.create(), vec3.fromValues(0, 0, 1), 1, 0);
  source.Play();
  const target = new EveVirtualCamera();
  target.UpdateExternal(vec3.fromValues(10, 4, 2), vec3.fromValues(10, 4, 3), 2, 20);

  const lerp = new EveVirtualCameraTransitionLerp();
  lerp.SetSource(source);
  lerp.SetTarget(target);
  lerp.SetTransitionTime(1);
  lerp.Play();
  assertEquals(lerp.GetCamera().GetName(), "transitionCamera");
  lerp.Update(0.5);
  assertVec3(lerp.GetCamera().position, [5, 2, 1]);
  assertAlmostEquals(lerp.GetCamera().fov, 1.5);
  assert(!lerp.IsComplete());
  lerp.Update(0.5);
  assert(!lerp.IsComplete());
  lerp.Update(0.01);
  assert(lerp.IsComplete());
  assertEquals(lerp.GetCamera(), target);
  assert(target.running);
  assert(!source.running);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveVirtualCameraTransitionLerp, "tansitionTime")), "float32");
  assertEquals(fieldRow(EveVirtualCameraTransitionLerp, "transitionTime"), null);

  const cut = new EveVirtualCameraTransitionCut();
  cut.SetSource(target);
  cut.SetTarget(source);
  cut.Play();
  assertEquals(cut.GetCamera(), source);
  cut.Update(0);
  assert(source.running);
  assert(!target.running);
});

test("EveVirtualCameraSystem owns Carbon camera selection and transitions", () =>
{
  const system = new EveVirtualCameraSystem();
  assert(system.Initialize());
  assertEquals(system.externalCamera.GetName(), "externalCamera");
  assertEquals(system.externalCamera.GetAnimationTimelineLength(), 0);
  assertEquals(system.GetMainCamera(), system.externalCamera);
  assert(system.IsExternallyControlled());
  assert(!system.AddCamera(system.externalCamera));

  const first = new EveVirtualCamera();
  first.SetName("first");
  first.UpdateExternal(vec3.create(), vec3.fromValues(0, 0, 1), 1, 0);
  assert(system.AddCamera(first));
  assert(!system.AddCamera(first));
  assertEquals(system.GetCameraByName("first"), first);
  system.CutToCamera(first);
  assertEquals(system.GetCurrentCamera(), first);
  // Blue ticks, as the scene passes them: 5 s.
  system.Update(50_000_000);
  assertEquals(system.transition, null);
  assert(first.running);
  assert(!system.IsExternallyControlled());

  const second = new EveVirtualCamera();
  second.SetName("second");
  second.UpdateExternal(vec3.fromValues(10, 0, 0), vec3.fromValues(10, 0, 1), 2, 10);
  system.LerpToCamera(second, 0.5);
  assertEquals(system.GetMainCamera(), second);
  assertEquals(system.GetCurrentCamera().GetName(), "transitionCamera");
  system.Update(52_500_000);
  assertVec3(system.GetCurrentCamera().position, [5, 0, 0]);
  system.Update(55_000_000);
  assert(system.transition);
  system.Update(55_100_000);
  assertEquals(system.transition, null);
  assertEquals(system.GetCurrentCamera(), second);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveVirtualCameraSystem, "cameras")), "list");
});

test("EveChildModifierSRT applies Carbon scale, rotation, and translation before the child transform", () =>
{
  const modifier = new EveChildModifierSRT();
  assertMat4(modifier.ApplyTransform(mat4.create(), 0, null, mat4.create()), mat4.create());
  modifier.scaling = vec3.fromValues(2, 2, 2);
  modifier.translation = vec3.fromValues(3, 4, 5);
  modifier.rotation = quat.setAxisAngle(quat.create(), vec3.fromValues(0, 0, 1), Math.PI / 2);
  const source = mat4.fromTranslation(mat4.create(), vec3.fromValues(1, 0, 0));
  const out = mat4.create();
  assertEquals(modifier.ApplyTransform(source, 0, null, out), out);
  // Carbon (row-vector): SRT * transform - the SRT applies FIRST, so the
  // origin lands at T(3,4,5), then the source translation adds (1,0,0).
  assertAlmostEquals(out[12], 4);
  assertAlmostEquals(out[13], 4);
  assertAlmostEquals(out[14], 5);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveChildModifierSRT, "scaling")), "vec3");
});

test("EveChildTransform rebuilds SRT and composes Carbon child transforms", () =>
{
  const child = new EveChildTransform();
  assertMat4(child.localTransform, mat4.create());
  assertMat4(child.worldTransform, mat4.create());
  assertEquals(getRegisteredConstructor("EveChildTransform"), EveChildTransform);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveChildTransform, "localTransform")), "mat4");

  const scaling = vec3.fromValues(2, 3, 4);
  const rotation = quat.setAxisAngle(quat.create(), vec3.fromValues(0, 0, 1), Math.PI / 2);
  const translation = vec3.fromValues(5, 6, 7);
  const expectedLocal = mat4.fromRotationTranslationScale(mat4.create(), rotation, translation, scaling);
  child.Setup(scaling, rotation, translation, Tr2Lod.TR2_LOD_LOW);
  assertMat4(child.localTransform, expectedLocal);

  const parent = mat4.fromRotationTranslationScale(
    mat4.create(),
    quat.setAxisAngle(quat.create(), vec3.fromValues(0, 1, 0), Math.PI / 2),
    vec3.fromValues(10, 11, 12),
    vec3.fromValues(3, 3, 3)
  );
  assertEquals(child.UpdateTransform(parent), undefined);
  // Carbon (row-vector): world = local * parent - local first, which is
  // mat4.multiply(world, parent, local) in gl-matrix.
  assertMat4(child.worldTransform, mat4.multiply(mat4.create(), parent, expectedLocal));

  child.Setup(null, null, vec3.fromValues(8, 9, 10));
  assertVec3(child.scaling, scaling);
  assertQuat(child.rotation, rotation);
  assertVec3(child.translation, [8, 9, 10]);
});

test("EveChildTransform strips selected parent components and honors static transforms", () =>
{
  const parentRotation = quat.setAxisAngle(quat.create(), vec3.fromValues(0, 0, 1), Math.PI / 2);
  const parentTranslation = vec3.fromValues(10, 20, 30);
  const parentScale = vec3.fromValues(2, 3, 4);
  const parent = mat4.fromRotationTranslationScale(mat4.create(), parentRotation, parentTranslation, parentScale);

  const staticRotation = new EveChildTransform();
  staticRotation.SetupWithStaticRotation(null, null, vec3.fromValues(1, 0, 0));
  const noRotationParent = mat4.fromRotationTranslationScale(mat4.create(), quat.create(), parentTranslation, parentScale);
  staticRotation.UpdateTransform(parent);
  assertMat4(staticRotation.worldTransform, mat4.multiply(mat4.create(), noRotationParent, staticRotation.localTransform));

  const staticScale = new EveChildTransform();
  staticScale.useStaticScale = true;
  staticScale.Setup(null, null, vec3.fromValues(1, 0, 0));
  const noScaleParent = mat4.fromRotationTranslationScale(mat4.create(), parentRotation, parentTranslation, vec3.fromValues(1, 1, 1));
  staticScale.UpdateTransform(parent);
  assertMat4(staticScale.worldTransform, mat4.multiply(mat4.create(), noScaleParent, staticScale.localTransform));

  const staticTransform = new EveChildTransform();
  staticTransform.SetupWithStaticTransform(null, null, vec3.fromValues(1, 2, 3));
  const frozenLocal = mat4.copy(mat4.create(), staticTransform.localTransform);
  staticTransform.translation[0] = 99;
  staticTransform.UpdateTransform(parent);
  assertMat4(staticTransform.localTransform, frozenLocal);
  assertMat4(staticTransform.worldTransform, mat4.multiply(mat4.create(), parent, frozenLocal));

  const matrixOwned = new EveChildTransform();
  matrixOwned.useSRT = false;
  mat4.fromTranslation(matrixOwned.localTransform, vec3.fromValues(4, 5, 6));
  matrixOwned.Setup(vec3.fromValues(9, 9, 9), null, null);
  matrixOwned.UpdateTransform(parent);
  assertVec3(matrixOwned.scaling, [1, 1, 1]);
  assertMat4(matrixOwned.worldTransform, mat4.multiply(mat4.create(), parent, matrixOwned.localTransform));
});

test("EveChildTransform strips a mirrored parent through DecomposeMirrorAware (EveChildTransform.cpp:79-96)", () =>
{
  // Carbon parent = ScalingMatrix(-2, 3, 4) * RotationMatrix(Z 90) * TranslationMatrix(10, 20, 30): mirrored and
  // rotated. DecomposeMirrorAware answers scale (-2, 3, 4), the Z 90 rotation and the translation; Decompose would
  // answer scale (2, 3, 4) and a rotation read from the improper basis.
  const parentRotation = quat.setAxisAngle(quat.create(), vec3.fromValues(0, 0, 1), Math.PI / 2);
  const parentTranslation = vec3.fromValues(10, 20, 30);
  const parent = mat4.fromRotationTranslationScale(mat4.create(), parentRotation, parentTranslation, vec3.fromValues(-2, 3, 4));
  const localRotation = quat.setAxisAngle(quat.create(), vec3.fromValues(1, 0, 0), 0.5);

  // cpp:95-96: world = local * (RotationMatrix(rotation) * TranslationMatrix(translation)).
  const staticScale = new EveChildTransform();
  staticScale.Setup(vec3.fromValues(1, 2, 3), localRotation, vec3.fromValues(4, 5, 6));
  staticScale.useStaticScale = true;
  staticScale.UpdateTransform(parent);
  const rotationParent = mat4.fromRotationTranslation(mat4.create(), parentRotation, parentTranslation);
  assertMat4(staticScale.worldTransform, mat4.multiply(mat4.create(), rotationParent, staticScale.localTransform));

  // cpp:89-90: world = local * (ScalingMatrix(scale) * TranslationMatrix(translation)), the scale keeping its sign.
  const staticRotation = new EveChildTransform();
  staticRotation.Setup(vec3.fromValues(1, 2, 3), localRotation, vec3.fromValues(4, 5, 6));
  staticRotation.useStaticRotation = true;
  staticRotation.UpdateTransform(parent);
  const scalingParent = mat4.fromScaling(mat4.create(), vec3.fromValues(-2, 3, 4));
  mat4.setTranslation(scalingParent, parentTranslation);
  assertMat4(staticRotation.worldTransform, mat4.multiply(mat4.create(), scalingParent, staticRotation.localTransform));
});

test("EveCircle generates Carbon half-step circle points and line descriptions", () =>
{
  const circle = new EveCircle();
  assertEquals(BeClasses.DynamicCast(circle, EveChildTransform), circle);
  assertEquals(getRegisteredConstructor("EveCircle"), EveCircle);
  assertEquals(circle.circleRadius, 100);
  assertEquals(circle.numSegments, 64);
  assertEquals(circle.completeness, 1);
  assertEquals(circle.display, true);
  assertEquals(circle.isVisible, true);
  assertEquals(((fieldRow(EveCircle, "translation")?.editFlags & EDITFLAGS.NOTIFY) !== 0), true);

  circle.circleRadius = 2;
  circle.numSegments = 4;
  circle.GeneratePoints();
  assertEquals(circle.GetPointCount(), 4);
  const lines = [];
  const animations = [];
  circle.AddLinesToSet({
    AddStraightLine(start, color1, end, color2, width)
    {
      lines.push({ start, color1, end, color2, width });
      return lines.length + 10;
    },
    ChangeLineAnimation(...args)
    {
      animations.push(args);
    }
  }, [1, 0, 0, 1], [0, 1, 0, 1], 2);
  assertEquals(lines.length, 4);
  assertAlmostEquals(lines[0].start[0], Math.SQRT2);
  assertAlmostEquals(lines[0].start[1], 0);
  assertAlmostEquals(lines[0].start[2], Math.SQRT2);
  assertEquals(lines[0].width, 1);
  assertEquals(animations.length, 4);
  assertEquals(animations[0][3], 1);
});

test("EveCircle preserves Carbon clamps, partial arcs, and stale-point edge", () =>
{
  const circle = new EveCircle();
  circle.completeness = 3;
  circle.OnModified("completeness");
  assertEquals(circle.completeness, 2);
  circle.numSegments = 200;
  circle.OnModified("numSegments");
  assertEquals(circle.numSegments, 128);
  circle.startPoint = -1.25;
  circle.OnModified("startPoint");
  assertEquals(circle.startPoint, -0.25);

  circle.numSegments = 8;
  circle.completeness = 0.5;
  circle.scaleSegmentsByCompleteness = true;
  circle.GeneratePoints();
  assertEquals(circle.GetPointCount(), 4);
  const lines = [];
  circle.AddLinesToSet({
    AddStraightLine(start, _color1, end)
    {
      lines.push([start, end]);
      return lines.length;
    }
  }, [1, 1, 1, 1], [1, 1, 1, 1], 0);
  assertEquals(lines.length, 3);

  circle.completeness = 0;
  circle.OnModified("completeness");
  circle.GeneratePoints();
  assertEquals(circle.GetPointCount(), 4);
  const updateContext = new EveUpdateContext();
  assertEquals(circle.Update(updateContext), true);
  assertEquals(circle.Update(updateContext), true);
});

test("EveCircle updates animation, bounds, and visibility without renderer state", () =>
{
  const circle = new EveCircle();
  circle.numSegments = 4;
  circle.circleRadius = 10;
  circle.lineWidth = 2;
  circle.GeneratePoints();
  circle.CalculateBoundingSphere(3);
  circle.translation = vec3.fromValues(5, 6, 7);
  circle.scaling = vec3.fromValues(2, 3, 1);
  circle.RebuildLocalTransform();
  const sphere = circle.GetBoundingSphere(vec4.create());
  assertVec3(sphere, [5, 6, 7]);
  assertAlmostEquals(sphere[3], 45);
  sphere[3] = 1;
  assertAlmostEquals(circle.GetBoundingSphere(vec4.create())[3], 45);

  let visibleSphere = null;
  circle.UpdateVisibility({
    IsSphereVisible(value)
    {
      visibleSphere = Array.from(value);
      return false;
    }
  }, null, mat4.fromTranslation(mat4.create(), vec3.fromValues(1, 0, 0)));
  assertEquals(circle.isVisible, false);
  assert(visibleSphere);
  circle.display = false;
  circle.UpdateVisibility({ IsSphereVisible: () => true });
  assertEquals(circle.isVisible, false);

  circle.display = true;
  circle.Initialize();
  const updateContext = new EveUpdateContext();
  circle.Update(updateContext);
  circle.animValue = 0.9;
  circle.movementSpeed = 2;
  updateContext.SetTime((1) * 10_000_000);
  updateContext.SetTime((1.1) * 10_000_000);
  assertEquals(circle.Update(updateContext), false);
  assertAlmostEquals(circle.animValue, 0.1);
});

test("EveBezierCurve generates Carbon quadratic points and terminal edge", () =>
{
  const curve = new EveBezierCurve();
  assertEquals(BeClasses.DynamicCast(curve, EveChildTransform), curve);
  assertEquals(getRegisteredConstructor("EveBezierCurve"), EveBezierCurve);
  assertEquals(curve.segments, 24);
  assertEquals(curve.scaleSegmentsByCompleteness, true);
  assertEquals(((fieldRow(EveBezierCurve, "translation")?.editFlags & EDITFLAGS.NOTIFY) !== 0), true);

  curve.point1 = vec3.fromValues(0, 0, 0);
  curve.bezierPoint = vec3.fromValues(1, 2, 0);
  curve.point2 = vec3.fromValues(2, 0, 0);
  curve.segments = 4;
  curve.GeneratePoints();
  assertEquals(curve.GetPointCount(), 4);
  const lines = [];
  const animations = [];
  curve.AddLinesToSet({
    AddStraightLine(start, _color1, end, _color2, width)
    {
      lines.push({ start, end, width });
      return lines.length;
    },
    ChangeLineAnimation(...args)
    {
      animations.push(args);
    }
  }, [1, 1, 1, 1], [0, 1, 0, 1], 2);
  assertEquals(lines.length, 4);
  assertVec3(lines[0].start, [0, 0, 0]);
  assertVec3(lines[0].end, [0.5, 0.75, 0]);
  assertVec3(lines[1].end, [1, 1, 0]);
  assertVec3(lines[2].end, [1.5, 0.75, 0]);
  assertVec3(lines[3].end, [2, 0, 0]);
  assertEquals(animations.length, 4);
});

test("EveBezierCurve preserves Carbon clamps, partial curves, bounds, and stale points", () =>
{
  const curve = new EveBezierCurve();
  curve.completeness = 3;
  curve.OnModified("completeness");
  assertEquals(curve.completeness, 2);
  curve.segments = 200;
  curve.OnModified("segments");
  assertEquals(curve.segments, 128);
  curve.segmentOffset = -1;
  curve.OnModified("segmentOffset");
  assertEquals(curve.segmentOffset, 0);

  curve.point1 = vec3.fromValues(0, 0, 0);
  curve.bezierPoint = vec3.fromValues(1, 2, 0);
  curve.point2 = vec3.fromValues(2, 0, 0);
  curve.segments = 8;
  curve.completeness = 0.5;
  curve.GeneratePoints();
  assertEquals(curve.GetPointCount(), 4);
  const lines = [];
  curve.AddLinesToSet({
    AddStraightLine(start, _color1, end)
    {
      lines.push([start, end]);
      return lines.length;
    }
  }, [1, 1, 1, 1], [1, 1, 1, 1]);
  assertEquals(lines.length, 3);

  curve.CalculateBoundingSphere(2);
  curve.lineWidth = 99;
  const sphere = curve.GetBoundingSphere(vec4.create());
  assertVec3(sphere, [1, 2 / 3, 0]);
  assertAlmostEquals(sphere[3], 10 / 3);
  curve.CalculateBoundingSphere();
  assertAlmostEquals(curve.GetBoundingSphere(vec4.create())[3], 10 / 3);

  curve.completeness = 0;
  curve.OnModified("completeness");
  curve.GeneratePoints();
  assertEquals(curve.GetPointCount(), 4);
  assertEquals(curve.Update({ deltaT: 0 }), true);
  assertEquals(curve.Update({ deltaT: 0 }), true);
});

test("EveBezierCurve updates animation and visibility without renderer state", () =>
{
  const curve = new EveBezierCurve();
  curve.segments = 4;
  curve.GeneratePoints();
  curve.CalculateBoundingSphere();
  let visibleSphere = null;
  curve.UpdateVisibility({
    IsSphereVisible(sphere)
    {
      visibleSphere = Array.from(sphere);
      return false;
    }
  }, null, mat4.fromTranslation(mat4.create(), vec3.fromValues(2, 0, 0)));
  assert(visibleSphere);
  assertEquals(curve.isVisible, false);
  curve.display = false;
  curve.UpdateVisibility({ IsSphereVisible: () => true });
  assertEquals(curve.isVisible, false);

  curve.display = true;
  curve.animValue = 0.1;
  curve.movementSpeed = -2;
  assertEquals(curve.Update({ GetDeltaT: () => 0.1 }), false);
  assertAlmostEquals(curve.animValue, -0.1);
});

test("EveSphereVolume follows Carbon intensity, bounds, and change constraints", () =>
{
  const volume = new EveSphereVolume();
  volume.position = vec3.fromValues(1, 2, 3);
  volume.radius = 3;
  volume.innerRadius = 1;
  assertEquals(volume.GetIntensity(vec3.fromValues(1, 2, 3)), 1);
  assertAlmostEquals(volume.GetIntensity(vec3.fromValues(3, 3, 3)), 0.5);
  assertEquals(volume.GetIntensity(vec3.fromValues(5, 2, 3)), 0);
  const bounds = volume.GetBoundingSphere();
  assertVec3(bounds.center, [1, 2, 3]);
  assertEquals(bounds.radius, 3);
  volume.position[0] = 10;
  assertEquals(bounds.center[0], 1);

  let changes = 0;
  const id = volume.RegisterForChanges(() => changes++);
  volume.SetValues({ innerRadius: 5 });
  assertEquals(volume.radius, 5);
  assertEquals(changes, 1);
  volume.UnregisterForChanges(id);
  volume.SetValues({ radius: -2 });
  assertEquals(volume.radius, 0);
  assertEquals(volume.innerRadius, 0);
  assertEquals(changes, 1);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveSphereVolume, "position")), "vec3");
  assertEquals(VarEntry.typeNameOf(fieldRow(EveSphereVolume, "radius")), "float32");
});

test("EveBoxVolume follows Carbon box intensity, bounds, and callbacks", () =>
{
  const volume = new EveBoxVolume();
  volume.scaling = vec3.fromValues(8, 4, 2);
  volume.innerScaling = vec3.fromValues(4, 2, 1);
  assert(volume.Initialize());
  assertEquals(volume.GetIntensity(vec3.create()), 1);
  // Carbon EveBoxVolume.cpp:58-86, in outer-box unit space: (3,0,0) / (8,4,2) = (0.375,0,0); inner
  // space (0.75,0,0) is outside. Ray (-1,0,0): outer hit behind = (0.5,0,0) (cpp:79), inner unit hit
  // (0.5,0,0) * diag(4,2,1) * diag(1/8,1/4,1/2) = (0.25,0,0) (cpp:80,83).
  // (0.375-0.5)^2 / (0.25-0.5)^2 = 0.015625 / 0.0625 = 0.25.
  assertAlmostEquals(volume.GetIntensity(vec3.fromValues(3, 0, 0)), 0.25);
  assertEquals(volume.GetIntensity(vec3.fromValues(5, 0, 0)), 0);
  // Outside returns early (cpp:63-66), so the (3,0,0) hits are still recorded for RenderDebugInfo.
  assertVec3(volume._outerIntersection, [0.5, 0, 0]);
  assertVec3(volume._innerIntersection, [0.25, 0, 0]);
  const bounds = volume.GetBoundingSphere();
  assertAlmostEquals(bounds.radius, Math.sqrt(84) * 0.5);

  // Inner box not similar to the outer: Carbon's unit-space ratio, not a radial one.
  // scaling (4,4,4), inner (2,4,4), point (1.5,0.5,0): outer unit (0.375,0.125,0), inner unit
  // (0.75,0.125,0) outside on x. rayDir = -(3,1,0)/sqrt(10). Outer slab minT = -0.125/0.948683 ->
  // hit (0.5,1/6,0). Inner slab minT = 0.25/0.948683 -> unit hit (0.5,1/24,0), times diag(0.5,1,1)
  // -> (0.25,1/24,0). (0.125^2 + (1/24)^2) / (0.25^2 + 0.125^2) = 0.0173611 / 0.078125 = 2/9.
  // (The radial ramp this replaced gave 0.25 here.)
  const skewed = new EveBoxVolume();
  skewed.scaling = vec3.fromValues(4, 4, 4);
  skewed.innerScaling = vec3.fromValues(2, 4, 4);
  assert(skewed.Initialize());
  assertAlmostEquals(skewed.GetIntensity(vec3.fromValues(1.5, 0.5, 0)), 2 / 9, 1e-5);
  assertVec3(skewed._outerIntersection, [0.5, 1 / 6, 0]);
  assertVec3(skewed._innerIntersection, [0.25, 1 / 24, 0]);

  // Carbon quirk (cpp:108 with math/src/Matrix.cpp:12-15): a zero inner scaling makes the inner box
  // transform singular, Inverse returns it unchanged, every point maps to the box position (0,0,0),
  // which is inside the unit box - so the whole outer box reads 1. (The radial ramp gave 0.0625.)
  const hollow = new EveBoxVolume();
  hollow.scaling = vec3.fromValues(8, 4, 2);
  assert(hollow.Initialize());
  assertEquals(hollow.GetIntensity(vec3.fromValues(3, 0, 0)), 1);

  let changes = 0;
  const id = volume.RegisterForChanges(() => changes++);
  volume.scaling = vec3.fromValues(-1, 3, 2);
  volume.innerScaling = vec3.fromValues(4, -1, 5);
  volume.OnModified("scaling");
  assertVec3(volume.scaling, [0, 3, 2]);
  assertVec3(volume.innerScaling, [0, 0, 2]);
  assertEquals(changes, 1);
  volume.UnregisterForChanges(id);
  volume.OnModified("position");
  assertEquals(changes, 1);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveBoxVolume, "innerScaling")), "vec3");
});

test("EveEllipsoidVolume follows Carbon ellipsoid intensity and setup", () =>
{
  const volume = new EveEllipsoidVolume();
  volume.shape = vec3.fromValues(4, 2, 1);
  volume.innerShape = vec3.fromValues(2, 1, 0.5);
  let changes = 0;
  const id = volume.RegisterForChanges(() => changes++);
  assert(volume.Initialize());
  assertEquals(changes, 1);
  assertEquals(volume.GetIntensity(vec3.create()), 1);
  // Carbon EveEllipsoidVolume.cpp:77-98: rayDir = (-1,0,0). Outer: v = (-1/4,0,0), s = (3/4,0,0),
  // v_s/v_v = -3, pq = 9 - 9 + 16 = 16, roots -1 and 7, closest -1 -> hit (4,0,0) (cpp:92). Inner:
  // v = (-1/2,0,0), s = (3/2,0,0), pq = 9 - 9 + 4 = 4, roots 1 and 5 -> hit (2,0,0) (cpp:95).
  // (3-4)^2 / (2-4)^2 = 0.25.
  assertAlmostEquals(volume.GetIntensity(vec3.fromValues(3, 0, 0)), 0.25);
  assertEquals(volume.GetIntensity(vec3.fromValues(5, 0, 0)), 0);
  assertVec3(volume._outerIntersection, [4, 0, 0]);
  assertVec3(volume._innerIntersection, [2, 0, 0]);
  assertEquals(volume.GetBoundingSphere().radius, 4);

  // Carbon quirk (cpp:79): the inverse rotation turns the point about the ORIGIN, then the test is
  // against an ellipsoid at position. Rotated 90 degrees about Z, RotationMatrix maps x to y, so the
  // tested centre is (10,0,0) * R = (0,10,0): that point reads 1, the authored position reads 0
  // ((10,0,0) * R^-1 = (0,-10,0), 10*sqrt(2) from the centre). The radial version gave 0 and 1.
  const turned = new EveEllipsoidVolume();
  turned.shape = vec3.fromValues(4, 2, 1);
  turned.innerShape = vec3.fromValues(2, 1, 0.5);
  turned.position = vec3.fromValues(10, 0, 0);
  quat.setAxisAngle(turned.rotation, vec3.fromValues(0, 0, 1), Math.PI / 2);
  assert(turned.Initialize());
  assertEquals(turned.GetIntensity(vec3.fromValues(0, 10, 0)), 1);
  assertEquals(turned.GetIntensity(vec3.fromValues(10, 0, 0)), 0);
  volume.shape = vec3.fromValues(-1, 3, 2);
  volume.innerShape = vec3.fromValues(4, -1, 5);
  volume.OnModified("shape");
  assertVec3(volume.shape, [0, 3, 2]);
  assertVec3(volume.innerShape, [0, 0, 2]);
  assertEquals(changes, 2);
  volume.UnregisterForChanges(id);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveEllipsoidVolume, "shape")), "vec3");
});

// A real EveUpdateContext at the given tick times (1 s = 1e7 ticks); GetDeltaT derives from them.
function DistanceContext(currentTime, lastTime, shift = [0, 0, 0])
{
  const context = new EveUpdateContext();
  context.currentTime = currentTime;
  context.lastTime = lastTime;
  context.originShift.set(shift);
  return context;
}

test("EveDistanceField follows Carbon static and dynamic CPU coverage", () =>
{
  const sample = position => ({
    GetValueAt__Ticks(_time, out)
    {
      return vec3.copy(out, position);
    }
  });
  const cameraTransform = mat4.fromTranslation(mat4.create(), vec3.create());
  const field = new EveDistanceField();
  field.cameraView = new TriView();
  field.cameraView.transform.set(cameraTransform);
  field.minDistance = 5;
  field.maxDistance = 100;
  const dimensions = vec3.fromValues(4, 6, 8);
  const midpoint = vec3.fromValues(2, 0, 0);
  field.SetupStaticDistanceField(dimensions, midpoint, 3, 2, 0.25);
  dimensions[0] = 99;
  midpoint[0] = 99;
  assertVec3(field.dimensions, [4, 6, 8]);
  assertVec3(field.midpoint, [2, 0, 0]);
  const staticKeys = field.curveSet.curves[0].GetKeys();
  assertEquals(staticKeys[0].time, 5);
  assertEquals(staticKeys[1].time, 100);
  field.objects = [sample(vec3.fromValues(10, 0, 0))];
  field.Update(DistanceContext(1e7, 0));
  assertEquals(field.distance, 100);
  field.Update(DistanceContext(2e7, 1e7));
  assertEquals(field.distance, 10);
  assertVec3(field.midpoint, [10, 0, 0]);

  const dynamic = new EveDistanceField();
  dynamic.cameraView = new TriView();
  dynamic.cameraView.transform.set(cameraTransform);
  dynamic.maxDistance = 100;
  dynamic.maxXZRatio = 1.5;
  dynamic.minYRatio = 0.2;
  dynamic.SetupDynamicDistanceField(0, 1, 1);
  dynamic.objects = [sample(vec3.fromValues(-10, 0, 0)), sample(vec3.fromValues(10, 0, 0))];
  dynamic.Update(DistanceContext(2e7, 1e7));
  assertVec3(dynamic.midpoint, [0, 0, 0]);
  assertVec3(dynamic.dimensions, [20, 4, 20 / 1.5]);
  assertEquals(dynamic.distance, 10);
  dynamic.Update(DistanceContext(3e7, 2e7, [1, 0, 0]));
  assertVec3(dynamic.midpoint, [1, 0, 0]);
  dynamic.minDistance = 7;
  dynamic.maxDistance = 80;
  dynamic.OnModified([ "minDistance", "maxDistance" ]);
  dynamic.Update(DistanceContext(3e7, 3e7));
  const dynamicKeys = dynamic.curveSet.curves[0].GetKeys();
  assertEquals(dynamicKeys[0].time, 7);
  assertEquals(dynamicKeys[1].time, 80);
  dynamic.objects = [];
  dynamic.OnListModified(0x09, 0, 0, null, dynamic.objects);
  assertVec3(dynamic.midpoint, [0, 0, 0]);
  assertVec3(dynamic.dimensions, [0, 0, 0]);
  assertEquals(VarEntry.typeNameOf(fieldRow(EveDistanceField, "objects")), "list");
});

test("promoted Eve graph files do not import backend APIs", async () =>
{
  const files = [];
  for (const entry of await readdir("src/trinity/eve",
  {
    withFileTypes: true
  }))
  {
    if (entry.isFile() && entry.name.endsWith(".js"))
    {
      files.push(`src/trinity/eve/${entry.name}`);
    }
  }
  for (const file of files)
  {
    const source = await readFile(file, "utf8");
    assert(!/(WebGPU|WebGL|GPUDevice|GPUTexture|GPUBuffer|navigator\.gpu)/.test(source), `${file} should remain runtime graph code, not engine backend code`);
  }
});
/** A vector function of seconds; its ...Ticks overloads are ITriVectorFunction's shared TimeAsDouble forward. */
function makeVectorFunction(getValueAt)
{
  return new class extends ITriVectorFunction
  {
    Update(time, out)
    {
      return getValueAt(time, out);
    }

    GetValueAt(time, out)
    {
      return getValueAt(time, out);
    }

    GetValueDotAt(_time, out)
    {
      return vec3.zero(out);
    }

    GetValueDoubleDotAt(_time, out)
    {
      return vec3.zero(out);
    }
  }();
}
function makeLocator(position, direction, scale, boneIndex)
{
  const locator = new Locator();
  locator.position = vec3.fromValues(position[0], position[1], position[2]);
  locator.direction = quat.fromValues(direction[0], direction[1], direction[2], direction[3]);
  locator.scale = vec3.fromValues(scale[0], scale[1], scale[2]);
  locator.boneIndex = boneIndex;
  return locator;
}
function assertVec3(actual, expected)
{
  assertAlmostEquals(actual[0], expected[0]);
  assertAlmostEquals(actual[1], expected[1]);
  assertAlmostEquals(actual[2], expected[2]);
}
function assertVec4(actual, expected)
{
  assertVec3(actual, expected);
  assertAlmostEquals(actual[3], expected[3]);
}
function assertQuat(actual, expected)
{
  assertAlmostEquals(actual[0], expected[0]);
  assertAlmostEquals(actual[1], expected[1]);
  assertAlmostEquals(actual[2], expected[2]);
  assertAlmostEquals(actual[3], expected[3]);
}
function assertMat4(actual, expected)
{
  for (let i = 0; i < 16; i++)
  {
    assertAlmostEquals(actual[i], expected[i]);
  }
}
