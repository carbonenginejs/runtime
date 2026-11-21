import { pendingResourceFixture } from "../support/resourceFixtures.js";
import { getRegisteredClassName } from "../../npm/dist/global/blueexposure/className.js";
import { ITr2AudEmitter } from "../../npm/dist/audio/trinity/trinityAudioApi/ITr2AudEmitter.js";
import { composeStubResMan } from "../support/stubResMan.js";

// blue.resMan throws until something composes a manager, so a test that
// builds an object with a res path composes one. It answers null, which is
// what these tests already asserted - previously by accident, because
// nothing in src ever filled the old static slot.
//
// Import declarations are hoisted, so this runs after every import above
// has been evaluated, whatever order it is written in.
composeStubResMan();

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { vec3 } from "../../npm/dist/global/math/vec3.js";
import { vec4 } from "../../npm/dist/global/math/vec4.js";
import { CjsSchema } from "../../npm/dist/blue/schema/index.js";
import { ClassInfo } from "../../npm/dist/global/blueexposure/ClassInfo.js";
import { carbonTypeOfEntry } from "../../npm/dist/blue/schema/types/index.js";
import { classRows } from "../support/classRows.js";
import { EDITFLAGS } from "../../npm/dist/global/consts/blue.js";
import { getRegisteredConstructor } from "../../npm/dist/global/blueexposure/registry.js";
import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { IRoot as ExposureRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { mappedInterfaces } from "../../npm/dist/blue/compose/interface.js";
import { DictWriter } from "../../npm/dist/blue/index.js";
import { TriGeometryRes } from "../../npm/dist/resource/index.js";
import { Tr2Effect } from "../../npm/dist/trinity/shader/Tr2Effect.js";
import { GrannyBoneOffset, Tr2DepthStencil, Tr2DirectInstanceData, Tr2ExpressionTermInfo, Tr2GpuBuffer, Tr2InstancedMesh, Tr2Mesh, Tr2MeshArea, Tr2MeshBase, Tr2PrimaryRenderContext, Tr2RenderContext, Tr2RenderTarget, Tr2RuntimeGpuBuffer, Tr2RuntimeInstanceData, Tr2SwapChain, Tr2VariableStore, Tr2VisibilityResults, TriDevice, TriObserverLocal, TriProjection, TriRect, TriSettings, TriVariable, TriView, TriViewport } from "../../npm/dist/trinity/core/index.js";
import { trinity } from "../../npm/dist/trinity/index.js";
import { Tr2PresentParameters } from "../../npm/dist/trinity/ui/index.js";
import { TriBatchType } from "../../npm/dist/global/consts/graphics/index.js";
import { Tr2DebugRenderer } from "../../npm/dist/trinity/core/line/Tr2DebugRenderer.js";
import { Tr2ParticleElementDeclaration } from "../../npm/dist/trinity/particle/element/Tr2ParticleElementDeclaration.js";
import { Tr2ParticleSystem } from "../../npm/dist/trinity/particle/Tr2ParticleSystem.js";
import { Tr2HostBitmap } from "../../npm/dist/trinity/core/Tr2HostBitmap.js";
import { Tr2ProjectBoundingBoxBracket } from "../../npm/dist/trinity/ui/index.js";
import { Tr2BoundingLineSet } from "../../npm/dist/trinity/core/line/Tr2BoundingLineSet.js";
import { Tr2LineSet } from "../../npm/dist/trinity/core/line/Tr2LineSet.js";
import { Tr2LineGraph } from "../../npm/dist/trinity/core/line/Tr2LineGraph.js";
import { Tr2SolidSet } from "../../npm/dist/trinity/core/line/Tr2SolidSet.js";
import { TriRigidOrientation } from "../../npm/dist/trinity/core/animation/TriRigidOrientation.js";
import { TriTorque } from "../../npm/dist/trinity/core/animation/TriTorque.js";
import { Tr2RenderContextALStub } from "../../npm/dist/trinityal/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../npm/dist/trinity/core/context/Tr2RenderContext.js";
import { TriLineSet } from "../../npm/dist/trinity/core/line/TriLineSet.js";
import { TriVariableContentType } from "../../npm/dist/trinity/generated/trinityCore/enums.js";
import { MarkerTag } from "../support/markerTags.js";
const { fieldRow, fieldType, memberRows, propertyRows } = classRows(ClassInfo, carbonTypeOfEntry);


const { TermType } = Tr2ExpressionTermInfo;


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

function assertMatrixValues(actual, expected)
{
  assertEquals(actual.length, 16);
  for (let i = 0; i < 16; i++)
  {
    assertAlmostEquals(actual[i], expected[i]);
  }
}

test("generated Trinity value records use source-backed types, defaults, and accessors", () =>
{
  const bitmap = new Tr2HostBitmap();
  assertEquals(bitmap.width, 0);
  assertEquals(bitmap.height, 0);
  assertEquals(bitmap.imageType, Tr2HostBitmap.TextureType.TEX_TYPE_INVALID);
  assertEquals((memberRows(Tr2HostBitmap).find(member => member.name === "format") && carbonTypeOfEntry(memberRows(Tr2HostBitmap).find(member => member.name === "format")).kind), "int32");

  const bracket = new Tr2ProjectBoundingBoxBracket();
  assertEquals(bracket.screenMargin, 0);
  assertEquals(bracket.isProjectionValid, false);
  assertEquals(bracket.containsCamera, false);
  assertEquals(bracket.extendsOffscreen, false);
  assertEquals(bracket.coversViewport, false);
  for (const field of ["isProjectionValid", "containsCamera", "extendsOffscreen", "coversViewport"])
  {
    assertEquals(((fieldRow(Tr2ProjectBoundingBoxBracket, field)?.flags & EDITFLAGS.READ) !== 0), true);
    assertEquals(((fieldRow(Tr2ProjectBoundingBoxBracket, field)?.flags & EDITFLAGS.WRITE) !== 0), false);
  }
});

test("Tr2DebugRenderer stores Carbon option, selection, and color state", () =>
{
  const renderer = new Tr2DebugRenderer();
  const owner = { name: "ship" };
  renderer.SetDefaultOptions(["Bounds"]);
  assertEquals(renderer.HasOption({}, "Bounds"), true);
  renderer.SetOptions(owner, ["Volumes", "Normals"]);
  assertEquals(renderer.GetOptions(owner).join(","), "Volumes,Normals");
  assertEquals(renderer.HasOption(owner, "Volumes"), true);
  assertEquals(renderer.HasOption(owner, "Bounds"), false);
  renderer.SetSelectedObjects([[owner, 0]]);
  assertEquals(renderer.IsSelected__Root(owner), true);
  renderer.SetColorForOption("Volumes", [0.25, 0.5, 0.75, 1]);
  assertEquals(renderer.GetColorForOption("Volumes")[2], 0.75);
  assertEquals(renderer.GetColorForOption("Missing"), null);
  renderer.SetOptions(owner, []);
  assertEquals(renderer.GetOptions(owner).length, 0);
});

test("primitive sets retain CPU geometry and native AL submission state", t =>
{
  const context = Tr2RenderContext_GetMainThreadRenderContext(), previous = context.GetRenderContextAL();
  const registered = new Set(TriDevice.GetResourcesRegistered()), al = new Tr2RenderContextALStub();
  al.CreateDevice();
  al.BeginScene();
  context.SetRenderContextAL(al);
  t.after(() => {
    for (const resource of TriDevice.GetResourcesRegistered()) if (!registered.has(resource)) resource.Destruct();
    context.SetRenderContextAL(previous);
    al.Destroy();
  });
  const red = vec4.fromValues(1, 0, 0, 1);
  const green = vec4.fromValues(0, 1, 0, 1);
  const blue = vec4.fromValues(0, 0, 1, 1);
  const white = vec4.fromValues(1, 1, 1, 1);

  const lines = new Tr2LineSet();
  lines.AddLine(vec3.fromValues(0, 0, 0), red, vec3.fromValues(1, 0, 0), green);
  lines.AddPickingTriangle(vec3.fromValues(0, 0, 0), vec3.fromValues(1, 0, 0), vec3.fromValues(0, 1, 0));
  assertEquals(lines.SubmitChanges(), true);
  assertEquals(lines.currentSubmittedLineCount, 1);
  assertEquals(lines.currentSubmittedTriangleCount, 1);
  lines.SetCurrentColor(white);
  assert.deepEqual(Array.from(lines.lines[0].color1), Array.from(white));
  assert.deepEqual(Array.from(lines.lines[0].color2), Array.from(white));
  lines.ClearLines();
  lines.ClearPickingTriangles();
  lines.SubmitChanges();
  // Carbon Tr2LineSet.cpp:40-46,81-132: release retains counts; empty lists allocate nothing.
  assertEquals(lines.currentSubmittedLineCount, 1);
  assertEquals(lines.currentSubmittedTriangleCount, 1);
  assert.equal(lines._vertexBuffer.IsValid(), false);
  assert.equal(lines.pickingVertexBuffer.IsValid(), false);
  assertEquals(lines.maxCurrentLineCount, 1);
  assertEquals(lines.maxCurrentTriangleCount, 1);

  const solids = new Tr2SolidSet();
  solids.AddTriangle(
    vec3.fromValues(0, 0, 0), red,
    vec3.fromValues(1, 0, 0), green,
    vec3.fromValues(0, 1, 0), blue
  );
  solids.SubmitChanges();
  assertEquals(solids.currentSubmittedTriangleCount, 1);
  assertAlmostEquals(solids.triangles[0].normal[0], 0);
  assertAlmostEquals(solids.triangles[0].normal[1], 0);
  assertAlmostEquals(solids.triangles[0].normal[2], 1);
  assert.deepEqual(Array.from(solids.GetCenterOfMass(vec3.create())).map(value => Math.round(value * 1e6) / 1e6), [0.333333, 0.333333, 0]);
  solids.SetCurrentColor(white);
  assert.deepEqual(Array.from(solids.triangles[0].color3), Array.from(white));

  const bounds = new Tr2BoundingLineSet();
  bounds.UpdateBounds(vec3.fromValues(-1, -2, -3), vec3.fromValues(4, 5, 6));
  assert.deepEqual(Array.from(bounds.minBounds), [-1, -2, -3]);
  assert.deepEqual(Array.from(bounds.maxBounds), [4, 5, 6]);
  assertEquals(bounds.lines.length, 12);
  assertEquals(bounds.triangles.length, 12);
  assertEquals(bounds.currentSubmittedLineCount, 12);
  assertEquals(bounds.currentSubmittedTriangleCount, 12);
});

test("Tr2LineGraph preserves Carbon's circular statistics history", () =>
{
  const graph = new Tr2LineGraph();
  assertEquals(graph.GetSize(), 200);
  graph.SetSize(3);
  graph.AddMarker("start");
  assertEquals(graph.Add(1), true);
  graph.Add(2);
  graph.AddMarker("wrap");
  graph.AddMarker("same sample");
  graph.Add(3);
  assert.deepEqual(graph.GetStatsHistory(), [1, 2, 3]);
  graph.Add(4);
  assert.deepEqual(graph.GetStatsHistory(), [2, 3, 4]);
  graph.SetSize(0);
  assert.deepEqual(graph.GetStatsHistory(), []);
  assertEquals(graph.Add(5), false);
});

test("TriRigidOrientation sorts and integrates Carbon torque states", () =>
{
  const first = new TriTorque();
  first.time = 0;
  first.omega0[0] = 1;
  const second = new TriTorque();
  second.time = 1;
  const orientation = new TriRigidOrientation();
  orientation.states.push(second, first);
  orientation.Sort();
  assertEquals(orientation.states[0], first);
  assertAlmostEquals(second.omega0[0], Math.exp(-1));
  assertAlmostEquals(second.omega0[1], 0);
  assertAlmostEquals(second.omega0[2], 0);
  assertAlmostEquals(second.rot0[0], Math.sin(1 - Math.exp(-1)));
  assertAlmostEquals(second.rot0[3], Math.cos(1 - Math.exp(-1)));
  assert.deepEqual(Array.from(orientation.value), Array.from(first.rot0));
});

test("TriLineSet builds Carbon debug geometry", () =>
{
  const lines = new TriLineSet();
  lines.Add([0, 0, 0], 0x11223344, [1, 0, 0], 0x55667788);
  assertEquals(lines.vertices.length, 2);
  assertEquals(lines.vertices[0].color, 0x11443322);
  assertEquals(lines.vertices[1].color, 0x55887766);
  lines.SetCurrentColor(0xaabbccdd);
  assertEquals(lines.vertices[0].color, 0xaaddccbb);
  lines.SetDefaultColor(0x01020304);
  lines.AddLines([[[0, 0, 0], [0, 1, 0]]]);
  assertEquals(lines.vertices.at(-1).color, 0x01040302);
  lines.AddBox([-1, -1, -1], [1, 1, 1]);
  assertEquals(lines.vertices.length, 28);
  lines.AddSphere([0, 0, 0], 1, 3);
  assertEquals(lines.vertices.length, 156);
  // Drawing is covered by test/trinity/tri-line-set.test.js.
  lines.Clear();
  assertEquals(lines.vertices.length, 0);
});

test("Carbon device graph descriptions remain canonical runtime-trinity classes", () =>
{
  const graphClasses = [
    TriDevice,
    Tr2RenderContext,
    Tr2PrimaryRenderContext,
    Tr2RenderTarget,
    Tr2DepthStencil,
    Tr2GpuBuffer,
    Tr2RuntimeGpuBuffer,
    Tr2SwapChain,
    Tr2PresentParameters
  ];
  for (const Class of graphClasses)
  {
    new Class();
    assertEquals(getRegisteredConstructor(getRegisteredClassName(Class)), Class);
  }
});

test("TriSettings adapts Carbon's registered native pointers to typed JavaScript values", () =>
{
  const settings = new TriSettings();
  settings.RegisterSetting("enabled", true);
  settings.RegisterSetting("quality", 2);
  settings.RegisterSetting("effectPath", "res:/effect.fx");
  assertEquals(settings.GetValue("quality"), 2);
  assertEquals(settings.FindSetting("missing"), null);

  settings.SetValue("quality", 3);
  assertEquals(settings.GetValue("quality"), 3);
  assert.throws(() => settings.SetValue("quality", "high"), TypeError);
  assert.throws(() => settings.GetValue("missing"), RangeError);
  assertEquals(settings.__repr__(), "{'effectPath':'res:/effect.fx', 'enabled':True, 'quality':3, }");
  assertEquals(getRegisteredConstructor("TriSettings"), TriSettings);
  assertEquals(fieldRow(TriSettings, "entry"), null);
  assertEquals(fieldRow(TriSettings, "map"), null);
});

test("GrannyBoneOffset stores, binds, and applies Carbon bone corrections", () =>
{
  const offsets = new GrannyBoneOffset();
  assertEquals(offsets.Initialize(), true);
  assertEquals(offsets.HaveTransforms(), false);
  offsets.SetOffset("Head", 1, 2, 3);
  assertEquals(offsets.HaveTransforms(), true);
  assertEquals(offsets.NeedRebind(1), true);
  offsets.BindToRig(["Head"]);
  assertEquals(offsets.NeedRebind(1), false);

  const result = mat4.create();
  assertEquals(offsets.Apply(result, 0, mat4.create(), mat4.create()), true);
  assertEquals(result[12], 1);
  assertEquals(result[13], 2);
  assertEquals(result[14], 3);
  assertEquals(offsets.Apply(result, 1, mat4.create(), mat4.create()), false);

  offsets.SetRotation("Head", 0, 0, 0, 1);
  assertEquals(offsets.NeedRebind(1), true);
  offsets.ClearTransforms();
  assertEquals(offsets.HaveTransforms(), false);
  assertEquals(fieldRow(GrannyBoneOffset, "riggedTransforms"), null);
});

test("device graph descriptions keep Carbon defaults without realizing a backend", () =>
{
  const device = new TriDevice();
  assertEquals(device.presentationInterval, 1);
  assertEquals(device.multiSampleType, 0);
  assertEquals(device.upscalingSetting, 1);
  assertEquals(fieldType(TriDevice, "adapterWidth")?.kind, "uint32");

  const target = new Tr2RenderTarget();
  assertEquals(target.type, Tr2RenderTarget.TextureType.TEX_TYPE_INVALID);
  assertEquals(target.isValid, false);
  assertEquals(new Tr2DepthStencil().format, 7);

  const buffer = new Tr2GpuBuffer();
  assertEquals(buffer.creationFlags, 0);
  assertEquals(buffer.isValid, false);
  assertEquals(fieldType(Tr2GpuBuffer, "creationFlags")?.kind, "uint32");

  const present = new Tr2PresentParameters();
  assertEquals(present.backBufferWidth, 0);
  assertEquals(present.windowed, false);
  assertEquals(fieldType(Tr2PresentParameters, "windowed")?.kind, "boolean");

  assertEquals(TriDevice.ThrottlingReason.WINDOW_HIDDEN, 2);
  assertEquals(TriDevice.ThrottlingReason.THERMAL_STATE, 4);
  assertEquals(Tr2GpuBuffer.CreationFlags.DRAW_INDIRECT, 4);
  assertEquals(Tr2RenderContext.TextureAddressMode.TA_WRAP, 1);
  assertEquals(Tr2RenderContext.TextureFilter.TF_ANISOTROPIC, 3);
});

test("mesh graph routes every Carbon batch type without realizing geometry", () =>
{
  const mesh = new Tr2Mesh();
  const expected = [
    "opaqueAreas", "decalAreas", "transparentAreas", "depthAreas",
    "additiveAreas", "pickableAreas", "mirrorAreas", "decalNormalAreas",
    "depthNormalAreas", "opaquePrepassAreas", "decalPrepassAreas",
    "geometryEraserAreas", "flareAreas", "distortionAreas"
  ];
  assertEquals(mesh.GetAreasCount(), 14);
  for (let index = 0; index < expected.length; index++)
  {
    assertEquals(mesh.GetAreas(index), mesh[expected[index]], `batch ${index}`);
  }
  assertEquals(mesh.GetAreas(-1), null);
  assertEquals(mesh.GetAreas(14), null);
  assertEquals(mesh.GetAreas("4"), null);
  assertEquals(new Set(expected.map(name => mesh[name])).size, 14);

  const opaque = new Tr2MeshArea();
  const flare = new Tr2MeshArea();
  mesh.AddArea(TriBatchType.TRIBATCHTYPE_OPAQUE, opaque);
  mesh.AddArea(TriBatchType.TRIBATCHTYPE_FLARE, flare);
  const all = mesh.GetAllAreas();
  assertEquals(all[0], opaque);
  assertEquals(all[1], flare);
  all.length = 0;
  assertEquals(mesh.opaqueAreas.length, 1);
  assertEquals(mesh.flareAreas.length, 1);
});

test("SOF shield mesh construction stays a CPU object graph", () =>
{
  const shader = Object.assign(new Tr2Effect(), { calls: 0, SetOption() { this.calls++; } });
  const area = new Tr2MeshArea();
  area.SetMaterial(shader);
  area.SetCount(7);
  area.SetIndex(2);
  assertEquals(area.GetMaterialInterface(), shader);
  assertEquals(area.GetCount(), 7);
  assertEquals(area.GetIndex(), 2);
  assertEquals(area.count, 7);
  assertEquals(((fieldRow(Tr2MeshArea, "effect")?.flags & EDITFLAGS.PERSIST) !== 0), true);
  assertEquals(((fieldRow(Tr2MeshArea, "display")?.flags & EDITFLAGS.PERSIST) !== 0), false);

  const mesh = new Tr2Mesh();
  mesh.SetMeshResPath("res:/shield.gr2");
  mesh.GetAreas(TriBatchType.TRIBATCHTYPE_ADDITIVE).push(area);
  assertEquals(mesh.geometryResPath, "res:/shield.gr2");
  assertEquals(mesh.additiveAreas[0], area);
  assertEquals(mesh.SetShaderOption("SHIELD", "1"), true);
  assertEquals(shader.calls, 1);

  // A real geometry resource, still loading.
  const resource = new TriGeometryRes();
  resource.Initialize("res:/provided.gr2");
  pendingResourceFixture(resource);

  // Carbon SetGeometryRes (cpp:60-74) only rebinds; it is PySetGeometryRes
  // (cpp:202-206) that clears the authored path first.
  mesh.SetGeometryRes(resource);
  assertEquals(mesh.geometry, resource);
  assertEquals(mesh.geometryResPath, "res:/shield.gr2", "SetGeometryRes must not clear the path");

  mesh.PySetGeometryRes(resource);
  assertEquals(mesh.geometry, resource);
  assertEquals(mesh.geometryResPath, "");
  assertEquals(mesh.GetGeometryResPath(), "res:/provided.gr2");
  assertEquals(mesh.isLoading, false, "Tr2Mesh_Blue.cpp:71-74 reads the mesh fence, not geometry load state");
});

test("mesh bounds adjustment is corrected source-backed graph data", () =>
{
  const mesh = new Tr2MeshBase();
  assertEquals(mesh.maxVertexScale, 1);
  assertEquals(mesh.maxVertexDisplacement, 0);
  assertEquals(mesh.rotatesVertices, false);
  assertEquals(fieldType(Tr2MeshBase, "maxVertexScale")?.kind, "float32");
  assertEquals(fieldType(Tr2MeshBase, "rotatesVertices")?.kind, "boolean");
  const input = { maxLocalScale: 3, maxLocalDisplacement: 4, rotatesVertices: true };
  mesh.SetMaterialBoundsAdjustment(input);
  const output = mesh.GetMaterialBoundsAdjustment();
  assertEquals(output.maxLocalScale, 3);
  assertEquals(output.maxLocalDisplacement, 4);
  assertEquals(output.rotatesVertices, true);
  input.maxLocalScale = 99;
  assertEquals(mesh.maxVertexScale, 3);
});

test("instanced meshes retain the Tr2Mesh CPU graph and distinct resource paths", () =>
{
  const mesh = new Tr2InstancedMesh();
  assertEquals(mesh instanceof Tr2Mesh, true);
  assertEquals(mesh.boundsMethod, Tr2InstancedMesh.BoundsMethod.STATIC);
  assertEquals(mesh.instanceGeometryResPath, "");
  assertEquals(mesh.instanceGeometryResource, null);
  assertEquals(mesh.instanceMeshIndex, 0);
  assertEquals(mesh.maxInstanceSize, 0);
  assertEquals(fieldType(Tr2InstancedMesh, "geometryResPath")?.kind, "path");
  assertEquals(((memberRows(Tr2InstancedMesh).find(m => m.name === "instanceGeometryResource").flags & EDITFLAGS.PERSISTONLY) === EDITFLAGS.PERSISTONLY), true);
  assertEquals(propertyRows(Tr2InstancedMesh).some(p => p.name === "instanceGeometryResource"), true);

  mesh.SetMeshResPath("res:/mesh/base.gr2");
  mesh.SetInstanceMeshResPath("res:/mesh/instances.gr2");
  assertEquals(mesh.geometryResPath, "res:/mesh/base.gr2");
  assertEquals(mesh.GetInstanceMeshResPath(), "res:/mesh/instances.gr2");

  const instanceData = new Tr2RuntimeInstanceData();
  mesh.SetInstanceGeometryRes(instanceData);
  assertEquals(mesh.GetInstanceGeometryResource(), instanceData);
  mesh.opaqueAreas.push(new Tr2MeshArea());
  assertEquals(mesh.GetAreas(TriBatchType.TRIBATCHTYPE_OPAQUE).length, 1);

  mesh.SetDynamicBounds(3);
  assertEquals(mesh.boundsMethod, Tr2InstancedMesh.BoundsMethod.DYNAMIC);
  assertEquals(mesh.maxInstanceSize, 3);
  mesh.SetDynamicScaledBounds(4);
  assertEquals(mesh.boundsMethod, Tr2InstancedMesh.BoundsMethod.DYNAMIC_SCALED);
  assertEquals(mesh.maxInstanceSize, 4);
});

test("runtime instance data packs and publishes Carbon SOF records", () =>
{
  const data = new Tr2RuntimeInstanceData();
  const layout = [
    { usage: "TEXCOORD", usageIndex: 8, type: "FLOAT32_4", name: "transform0" },
    { usage: "TEXCOORD", usageIndex: 9, type: "FLOAT32_4", name: "transform1" },
    { usage: "TEXCOORD", usageIndex: 10, type: "FLOAT32_4", name: "transform2" },
    { usage: "TEXCOORD", usageIndex: 11, type: "FLOAT32_4", name: "lastTransform0" },
    { usage: "TEXCOORD", usageIndex: 12, type: "FLOAT32_4", name: "lastTransform1" },
    { usage: "TEXCOORD", usageIndex: 13, type: "FLOAT32_4", name: "lastTransform2" },
    { usage: "TEXCOORD", usageIndex: 14, type: "BYTE_4", name: "boneIndex" }
  ];
  data.SetElementLayout(layout);
  assertEquals(data.GetStride(), 100);

  const row = {
    transform0: [1, 2, 3, 4],
    transform1: [5, 6, 7, 8],
    transform2: [9, 10, 11, 12],
    lastTransform0: [13, 14, 15, 16],
    lastTransform1: [17, 18, 19, 20],
    lastTransform2: [21, 22, 23, 24],
    boneIndex: 0x01020304
  };
  data.SetData([row]);
  row.transform0[0] = 99;
  row.boneIndex = 0;

  assertEquals(data.count, 1);
  assertEquals(data.GetCount(), 1);
  assertEquals(data.dirty, true);
  assertEquals(data.dataRevision, 0);
  const bytes = data.GetData();
  assertEquals(bytes.byteLength, 100);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assertAlmostEquals(view.getFloat32(0, true), 1);
  assertAlmostEquals(view.getFloat32(92, true), 24);
  assertEquals(view.getUint8(96), 4);
  assertEquals(view.getUint8(97), 3);
  assertEquals(view.getUint8(98), 2);
  assertEquals(view.getUint8(99), 1);
  assertEquals(data.GetItemElement(0, 6), 0x01020304);

  const transform = data.GetItemElement(0, 0);
  transform[0] = 77;
  assertEquals(data.GetItemElement(0, 0)[0], 1);
  data.SetItemElement(0, 0, [2, 3, 4, 5]);
  assertAlmostEquals(new DataView(data.GetData().buffer).getFloat32(0, true), 2);
  assertEquals(data.UpdateData(), true);
  assertEquals(data.UpdateData(), false);
  assertEquals(data.dirty, false);
  assertEquals(data.dataRevision, 1);
  assertEquals(Object.hasOwn(data, "gpuBuffer"), false);

  const values = data.GetOwnValues();
  assert.deepEqual(values.layout, layout);
  assert.deepEqual(values.rows[0], [
    [2, 3, 4, 5],
    [5, 6, 7, 8],
    [9, 10, 11, 12],
    [13, 14, 15, 16],
    [17, 18, 19, 20],
    [21, 22, 23, 24],
    0x01020304
  ]);
  assert.equal(Object.hasOwn(values, "data"), false);

  const restored = Tr2RuntimeInstanceData.from(values);
  assert.equal(restored.GetStride(), 100);
  assert.equal(restored.GetCount(), 1);
  assert.deepEqual(restored.GetItem(0), values.rows[0]);
  assert.equal(restored.GetData().byteLength, 100);
  assert.equal(Object.hasOwn(restored, "gpuBuffer"), false);
});

test("runtime instance data builds the standard transform stream", () =>
{
  const data = new Tr2RuntimeInstanceData();
  const transform = mat4.fromRotationTranslationScale(
    mat4.create(),
    [0, 0, 0, 1],
    [5, 6, 7],
    [2, 3, 4]
  );
  const previousTransform = mat4.fromTranslation(mat4.create(), [1, 2, 3]);
  const maxScale = data.SetTransformInstances([{ transform, previousTransform, boneIndex: 9 }]);

  assert.equal(maxScale, 4);
  assert.equal(data.GetStride(), 100);
  assert.equal(data.GetCount(), 1);
  assert.deepEqual(data.GetOwnValues().layout, Tr2RuntimeInstanceData.TransformLayout);
  assert.deepEqual(data.GetItem(0), [
    [2, 0, 0, 5],
    [0, 3, 0, 6],
    [0, 0, 4, 7],
    [1, 0, 0, 1],
    [0, 1, 0, 2],
    [0, 0, 1, 3],
    9
  ]);
  assert.equal(data.explicitBoundingBox, true);
  assert.deepEqual(Array.from(data.aabbMin), [5, 6, 7]);
  assert.deepEqual(Array.from(data.aabbMax), [5, 6, 7]);
  assert.equal(data.dirty, false);
  assert.equal(Object.hasOwn(data, "gpuBuffer"), false);

  const restored = Tr2RuntimeInstanceData.from({ ...CjsGraph.get(data, { full: true, persistOnly: true }), ...data.GetOwnValues() });
  assert.deepEqual(restored.GetItem(0), data.GetItem(0));
  assert.deepEqual(Array.from(restored.aabbMin), [5, 6, 7]);
  assert.deepEqual(Array.from(restored.aabbMax), [5, 6, 7]);
  assert.equal(restored.GetData().byteLength, 100);
});

test("runtime instance data preserves explicit bounds and computes position bounds", () =>
{
  const data = new Tr2RuntimeInstanceData();
  assertEquals(fieldType(Tr2RuntimeInstanceData, "count")?.kind, "uint32");
  assertEquals(fieldRow(Tr2RuntimeInstanceData, "layout"), null);
  assertEquals(fieldRow(Tr2RuntimeInstanceData, "rows"), null);
  assertEquals(fieldType(Tr2RuntimeInstanceData, "aabbMin")?.kind, "vec3");
  assertEquals(fieldType(Tr2RuntimeInstanceData, "aabbMax")?.kind, "vec3");
  assertEquals(data.aabbMin.join(","), "0,0,0");
  assertEquals(data.aabbMax.join(","), "0,0,0");

  data.SetElementLayout([
    { usage: "POSITION", usageIndex: 0, type: "FLOAT32_3", name: "position" }
  ]);
  data.SetData([
    { position: [4, -2, 7] },
    { position: [-3, 5, 1] }
  ]);
  assertEquals(data.UpdateBoundingBox(), true);
  assertEquals(data.aabbMin.join(","), "-3,-2,1");
  assertEquals(data.aabbMax.join(","), "4,5,7");

  const min = [-10, -11, -12];
  const max = [10, 11, 12];
  data.SetBoundingBox({ min, max });
  min[0] = 100;
  max[0] = 100;
  assertEquals(data.UpdateBoundingBox(), false);
  assertEquals(data.aabbMin.join(","), "-10,-11,-12");
  assertEquals(data.aabbMax.join(","), "10,11,12");
  assertEquals(data.GetInstanceBufferBoundingBox(0).min.join(","), "-10,-11,-12");

  const mesh = new Tr2InstancedMesh();
  mesh.SetInstanceGeometryRes(data);
  mesh.SetDynamicBounds(2);
  const bounds = mesh.GetBounds();
  assertEquals(bounds.min.join(","), "-12,-13,-14");
  assertEquals(bounds.max.join(","), "12,13,14");

  data.SetElementLayout([[4, 0, 4]]);
  assertEquals(data.GetStride(), 16);
  assertEquals(data.count, 0);
  assertEquals(data.GetData(), null);
});

test("runtime instance data spawns Carbon particle declarations from CPU rows", () =>
{
  const particleSystem = new Tr2ParticleSystem();
  particleSystem.maxParticleCount = 2;
  for (const [elementType, customName, usageIndex] of [
    [Tr2ParticleElementDeclaration.Type.LIFETIME, "", 0],
    [Tr2ParticleElementDeclaration.Type.POSITION, "", 0],
    [Tr2ParticleElementDeclaration.Type.VELOCITY, "", 0],
    [Tr2ParticleElementDeclaration.Type.MASS, "", 0],
    [Tr2ParticleElementDeclaration.Type.CUSTOM, "heat", 3]
  ])
  {
    const element = new Tr2ParticleElementDeclaration();
    element.elementType = elementType;
    element.customName = customName;
    element.usageIndex = usageIndex;
    particleSystem.elements.push(element);
  }
  assertEquals(particleSystem.UpdateElementDeclaration(), true);

  const data = new Tr2RuntimeInstanceData();
  data.particleSystem = particleSystem;
  data.SetElementLayout([
    { usage: "TANGENT", usageIndex: 0, type: "FLOAT32_2", name: "lifetime" },
    { usage: "POSITION", usageIndex: 0, type: "FLOAT32_3", name: "position" },
    { usage: "NORMAL", usageIndex: 0, type: "FLOAT32_3", name: "velocity" },
    { usage: "BITANGENT", usageIndex: 0, type: "FLOAT32_1", name: "mass" },
    { usage: "TEXCOORD", usageIndex: 3, type: "FLOAT32_1", name: "heat" }
  ]);
  data.SetData([
    [[0.25, 4], [1, 2, 3], [4, 5, 6], 7, 8],
    [[0.5, 9], [10, 11, 12], [13, 14, 15], 16, 17]
  ]);

  particleSystem.SpawnParticle({ position: [99, 99, 99] });
  data.Spawn();
  assertEquals(particleSystem.aliveCount, 2);
  assert.deepEqual(Array.from(particleSystem.GetParticleElement(0, "semantic:0")), [0.25, 4]);
  assert.deepEqual(Array.from(particleSystem.GetParticleElement(0, "semantic:1")), [1, 2, 3]);
  assert.deepEqual(Array.from(particleSystem.GetParticleElement(1, "semantic:2")), [13, 14, 15]);
  assert.deepEqual(Array.from(particleSystem.GetParticleElement(1, "semantic:3")), [16]);
  assert.deepEqual(Array.from(particleSystem.GetParticleElement(1, "custom:heat")), [17]);

  assertEquals(MarkerTag("Tr2RuntimeInstanceData", "Spawn"), "adapted");
  assertEquals(MarkerTag("Tr2RuntimeInstanceData", "SaveToCMF"), "notImplemented");
  assertEquals(MarkerTag("Tr2RuntimeInstanceData", "SaveToGranny"), "notImplemented");
  assert.throws(() => data.SaveToCMF("res:/instance.cmf"), /not implemented/);
  assert.throws(() => data.SaveToGranny("res:/instance.gr2"), /not implemented/);
});

test("TriObserverLocal maintains Carbon placement and mute state without creating audio objects", () =>
{
  const calls = [];
  class PlacementEmitter extends ITr2AudEmitter
  {
    UpdatePlacement(front, up, position)
    {
      calls.push([
        "placement",
        Array.from(front),
        Array.from(up),
        Array.from(position)
      ]);
    }
    Mute()
    {
      calls.push(["mute"]);
    }
    Unmute()
    {
      calls.push(["unmute"]);
    }
  }
  const placementObserver = new PlacementEmitter();
  const observer = new TriObserverLocal();
  observer.SetPosition([1, 2, 3]);
  observer.SetFront([1, 0, 0]);
  observer.SetObserver(placementObserver);

  const transform = mat4.fromRotationTranslationScale(
    mat4.create(),
    [0, 0, 0, 1],
    [10, 20, 30],
    [2, 3, 4]
  );
  assertEquals(observer.Update(transform), true);
  assertEquals(calls[0][1].join(","), "2,0,0");
  assertEquals(calls[0][2].join(","), "0,3,0");
  assertEquals(calls[0][3].join(","), "12,26,42");

  assertEquals(observer.SetMute(true), true);
  assertEquals(observer.SetMute(true), false);
  assertEquals(observer.GetMute(), true);
  assertEquals(observer.SetMute(false), true);
  assertEquals(calls.slice(1).map(call => call[0]).join(","), "mute,unmute");
  assertEquals(((fieldRow(TriObserverLocal, "observer")?.flags & EDITFLAGS.PERSIST) !== 0), true);
  assertEquals(((fieldRow(TriObserverLocal, "mute")?.flags & EDITFLAGS.WRITE) !== 0), true);
  assertEquals(((fieldRow(TriObserverLocal, "mute")?.flags & EDITFLAGS.PERSIST) !== 0), false);
  assertEquals(new TriObserverLocal().mute, false);
});

test("TriObserverLocal preserves Carbon's degenerate-front fallback", () =>
{
  let placement = null;
  const observer = new TriObserverLocal();
  observer.SetObserver({
    UpdatePlacement(front, up, position)
    {
      placement = { front: Array.from(front), up: Array.from(up), position: Array.from(position) };
    }
  });
  const transform = mat4.fromScaling(mat4.create(), [0, 0, 0]);
  observer.Update(transform);
  assertEquals(placement.front.join(","), "0,0,1");
  assertEquals(placement.up.join(","), "0,1,0");
});

test("TriProjection exposes its source-backed schema and identity default", () =>
{
  const projection = new TriProjection();
  assertEquals(getRegisteredConstructor("TriProjection"), TriProjection);
  assertEquals(fieldType(TriProjection, "transform")?.kind, "mat4");
  assertEquals(((fieldRow(TriProjection, "transform")?.flags & EDITFLAGS.READ) !== 0), true);
  for (const privateField of [
    "projectionType",
    "fov",
    "aspect",
    "left",
    "right",
    "bottom",
    "top",
    "zn",
    "zf",
    "customTransform"
  ])
  {
    // Not exposed: no row of the class's table maps it (a typed private field is only a CJS row).
    assertEquals(ClassInfo.exposeToBlue(TriProjection).memberTable.some(row => row.key === privateField), false);
  }
  assertEquals(projection.GetProjectionType(), 0);
  assertMatrixValues(projection.GetTransform(mat4.create()), mat4.create());
});

test("TriProjection keeps explicit exposure order and its cached transform adaptation", () =>
{
  // The bag's method rows are the method table's, in its order; its attribute row is the member table's.
  const info = ClassInfo.exposeToBlue(TriProjection);
  assert.deepEqual(info.pyMethodTable.map(row => [row.name, row.macro]), [
    ["PerspectiveFov", "MAP_METHOD_AND_WRAP"],
    ["PerspectiveOffCenter", "MAP_METHOD_AND_WRAP"],
    ["PerspectiveOrthographic", "MAP_METHOD_AND_WRAP"],
    ["GetProjectionType", "MAP_METHOD_AND_WRAP"],
    ["CustomProjection", "MAP_METHOD_AND_WRAP"]
  ]);
  assert.deepEqual(info.memberTable.map(row => [row.name, row.role]), [["transform", "member"]]);
  assert.deepEqual([...mappedInterfaces(TriProjection)], [ExposureRoot, TriProjection]);
  const field = fieldRow(TriProjection, "transform");
  assert.equal(((field.flags & EDITFLAGS.READ) !== 0), true);
  assert.notEqual(((field.flags & EDITFLAGS.WRITE) !== 0), true);
  assert.notEqual(((field.flags & EDITFLAGS.PERSIST) !== 0), true);

  const projection = new TriProjection();
  const cached = projection.transform;
  projection.PerspectiveFov(Math.PI / 2, 2, 1, 11);
  assert.equal(projection.transform, cached);
  assertAlmostEquals(cached[0], 0.5);
  projection.aspect = 4;
  assertAlmostEquals(cached[0], 0.5);
  const out = mat4.create();
  assert.equal(projection.GetTransform(out), out);
  assert.equal(projection.transform, cached);
  assertAlmostEquals(cached[0], 0.25);
  assertMatrixValues(out, cached);
  out[0] = 9;
  assertAlmostEquals(cached[0], 0.25);
  const written = new DictWriter().WriteObject(projection, {}, {persistOnly: true});
  for (const key of ["transform", "projectionType", "fov", "aspect", "left", "right", "bottom", "top", "zn", "zf", "customTransform"])
  {
    assert.equal(Object.hasOwn(written, key), false, key + " is not persisted");
  }
});

test("TriProjection constructs Carbon's right-handed perspective and orthographic matrices", () =>
{
  const projection = new TriProjection();

  projection.PerspectiveFov(Math.PI / 2, 2, 1, 11);
  assertEquals(projection.GetProjectionType(), TriProjection.FOV);
  assertMatrixValues(projection.GetTransform(mat4.create()), [
    0.5, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, -1.1, -1,
    0, 0, -1.1, 0
  ]);

  projection.PerspectiveOffCenter(-1, 3, -2, 2, 1, 11);
  assertEquals(projection.GetProjectionType(), TriProjection.OFF_CENTER);
  assertMatrixValues(projection.GetTransform(mat4.create()), [
    0.5, 0, 0, 0,
    0, 0.5, 0, 0,
    0.5, 0, -1.1, -1,
    0, 0, -1.1, 0
  ]);

  projection.PerspectiveOrthographic(8, 4, 1, 11);
  assertEquals(projection.GetProjectionType(), TriProjection.ORTHO);
  assertMatrixValues(projection.GetTransform(mat4.create()), [
    0.25, 0, 0, 0,
    0, 0.5, 0, 0,
    0, 0, -0.1, 0,
    0, 0, -0.1, 1
  ]);
});

test("TriProjection custom transforms are copied at both API boundaries", () =>
{
  const projection = new TriProjection();
  const source = mat4.create();
  source[12] = 4;
  projection.CustomProjection(source);
  source[12] = 8;

  const first = projection.GetTransform(mat4.create());
  assertEquals(projection.GetProjectionType(), TriProjection.CUSTOM);
  assertAlmostEquals(first[12], 4);
  first[12] = 12;
  assertAlmostEquals(projection.GetTransform(mat4.create())[12], 4);
});

test("TriView builds Carbon's right-handed look-at transform", () =>
{
  const view = new TriView();
  const expected = mat4.create();
  mat4.lookAt(expected, [3, 4, 5], [0, 0, 0], [0, 1, 0]);

  assertEquals(view.SetLookAtPosition([3, 4, 5], [0, 0, 0], [0, 1, 0]), undefined);
  assertMatrixValues(view.transform, expected);
  const replacement = mat4.fromTranslation(mat4.create(), [7, 8, 9]);
  view.SetTransform(replacement);
  const detached = view.GetTransform(mat4.create());
  assertMatrixValues(detached, replacement);
  detached[12] = 100;
  assertEquals(view.transform[12], 7);
  assertEquals(MarkerTag("TriView", "SetLookAtPosition"), "implemented");
  assertEquals(MarkerTag("TriView", "SetTransform"), "implemented");
  assertEquals(MarkerTag("TriView", "GetTransform"), "adapted");
  assertEquals(existsSync(new URL("../../src/trinity/generated/trinityCore/TriView.js", import.meta.url)), false);
});

test("Tr2DirectInstanceData retains detached CPU bounds", t =>
{
  const data = new Tr2DirectInstanceData();
  t.after(() => data.Destruct());
  const min = [-3, -2, -1];
  const max = [4, 5, 6];

  data.SetBoundingBox({ min, max });
  min[0] = -30;
  max[0] = 40;
  assertEquals(data.aabbMin.join(","), "-3,-2,-1");
  assertEquals(data.aabbMax.join(","), "4,5,6");

  data.SetBoundingBox([-8, -7, -6], [8, 7, 6]);
  assertEquals(data.aabbMin.join(","), "-8,-7,-6");
  assertEquals(data.aabbMax.join(","), "8,7,6");
  assert.throws(() => data.SetBoundingBox(null), /requires min and max/);
  assertEquals(existsSync(new URL("../../src/trinity/generated/trinityCore/Tr2DirectInstanceData.js", import.meta.url)), false);
});

test("Tr2VisibilityResults keeps native events transient", () =>
{
  const results = new Tr2VisibilityResults();
  const event = { eventType: 128, userData: { id: 7 } };
  results.AddVisibilityEvent(event);
  assertEquals(results.GetNumVisibilityEvents(), 1);
  assert.deepEqual(results.GetEvents(), [event]);

  const detached = results.GetEvents();
  detached.length = 0;
  assertEquals(results.GetNumVisibilityEvents(), 1);
  results.Clear();
  assertEquals(results.GetNumVisibilityEvents(), 0);
  assertEquals(fieldRow(Tr2VisibilityResults, "events"), null);
  assertEquals(existsSync(new URL("../../src/trinity/generated/trinityCore/Tr2VisibilityResults.js", import.meta.url)), false);
});

test("TriViewport preserves Carbon defaults, initialization, and aspect ratios", () =>
{
  const viewport = new TriViewport();
  assertEquals(viewport.x, 0);
  assertEquals(viewport.y, 0);
  assertEquals(viewport.width, 1);
  assertEquals(viewport.height, 1);
  assertEquals(viewport.minZ, 0);
  assertEquals(viewport.maxZ, 1);
  assertEquals(viewport.GetAspectRatio(), 1);
  assertEquals(fieldType(TriViewport, "width")?.kind, "int32");
  assertEquals(fieldType(TriViewport, "maxZ")?.kind, "float32");

  viewport.__init__(10, 20, 1920, 1080, 0.25);
  assertEquals(viewport.x, 10);
  assertEquals(viewport.y, 20);
  assertEquals(viewport.width, 1920);
  assertEquals(viewport.height, 1080);
  assertEquals(viewport.minZ, 0.25);
  assertEquals(viewport.maxZ, 1);
  assertAlmostEquals(viewport.GetAspectRatio(), 16 / 9);

  viewport.__init__(0, 0, 4, 0, 0, 0.75);
  assertEquals(viewport.GetAspectRatio(), Infinity);
  assertEquals(viewport.maxZ, 0.75);
});

test("TriRect uses int32 fields and preserves omitted SetRect components", () =>
{
  const rect = new TriRect();
  assertEquals(getRegisteredConstructor("TriRect"), TriRect);
  assertEquals(fieldType(TriRect, "left")?.kind, "int32");
  assertEquals(rect.left, 0);
  assertEquals(rect.top, 0);
  assertEquals(rect.right, 0);
  assertEquals(rect.bottom, 0);

  rect.__init__(1, 2, 3, 4);
  rect.SetRect(undefined, 20, undefined, 40);
  assertEquals(rect.left, 1);
  assertEquals(rect.top, 20);
  assertEquals(rect.right, 3);
  assertEquals(rect.bottom, 40);
  rect.SetRect(-1);
  assertEquals(rect.left, -1);
  assertEquals(rect.top, 20);
});

test("Tr2ExpressionTermInfo factories preserve Carbon term types and isolate arguments", () =>
{
  const variable = Tr2ExpressionTermInfo.variable("Math", "Time", "Current time");
  assertEquals(variable.type, TermType.VARIABLE);
  assertEquals(variable.category, "Math");
  assertEquals(variable.name, "Time");
  assertEquals(variable.description, "Current time");
  assertEquals(variable.GetArguments().length, 0);

  const fn = Tr2ExpressionTermInfo.function("Math", "Clamp", "value", "min", "max", "Clamps a value");
  assertEquals(fn.type, TermType.FUNCTION);
  assertEquals(fn.GetArguments().join(","), "value,min,max");
  const copiedArguments = fn.GetArguments();
  copiedArguments.push("mutated");
  assertEquals(fn.GetArguments().join(","), "value,min,max");

  const stringFn = Tr2ExpressionTermInfo.stringFunction("Object", "Find", "name", "Finds by name");
  assertEquals(stringFn.type, TermType.STRING_FUNCTION);
  assertEquals(stringFn.GetArguments().join(","), "name");
  assertEquals(fieldType(Tr2ExpressionTermInfo, "type")?.kind, "int32");
  assertEquals(MarkerTag("Tr2ExpressionTermInfo", "GetArguments"), "implemented");
});

test("Tr2VariableStore forms a global-rooted graph with Carbon lookup rules", () =>
{
  const globalStore = Tr2VariableStore.globalStore();
  assertEquals(Tr2VariableStore.globalStore(), globalStore);
  assertEquals(globalStore.GetParentVariableStore(), null);
  // The global store refuses a parent, as Carbon enforces.
  globalStore.SetParentVariableStore(new Tr2VariableStore());
  assertEquals(globalStore.GetParentVariableStore(), null);

  const store = new Tr2VariableStore();
  assertEquals(store.GetParentVariableStore(), globalStore);

  // Registration takes the stated content type and stores the value.
  const speed = store.RegisterVariableInternal("vsTestSpeed", TriVariableContentType.TRIVARIABLE_FLOAT, 0.5);
  assertEquals(speed instanceof TriVariable, true);
  assertEquals(speed.GetType(), TriVariable.ContentType.TRIVARIABLE_FLOAT);
  assertEquals(speed.GetValue(), 0.5);
  assertEquals(store.RegisterVariableInternal("vsTestCount", TriVariableContentType.TRIVARIABLE_INT, 3).GetType(), TriVariable.ContentType.TRIVARIABLE_INT);
  assertEquals(store.RegisterVariableInternal("vsTestColor", TriVariableContentType.TRIVARIABLE_COLOR, [1, 0, 0, 1]).GetType(), TriVariable.ContentType.TRIVARIABLE_COLOR);
  assertEquals(store.RegisterVariableInternal("vsTestMatrix", TriVariableContentType.TRIVARIABLE_FLOAT4X4, mat4.create()).GetType(), TriVariable.ContentType.TRIVARIABLE_FLOAT4X4);
  let refused = false;
  try { store.RegisterVariable("vsTestBridge", 1); }
  catch (error) { refused = error instanceof TypeError; }
  assertEquals(refused, true, "the value-inferring bridge is not supported");
  assertEquals(store.FindLocalVariable("vsTestBridge"), null);

  // Same-name same-type registration reuses the variable; a reserved
  // variable adopts the incoming type; a hard conflict returns null and
  // leaves the value alone.
  assertEquals(store.RegisterVariableInternal("vsTestSpeed", TriVariableContentType.TRIVARIABLE_FLOAT, 0.75), speed);
  assertEquals(speed.GetValue(), 0.75);
  const reserved = store.RegisterVariableType("vsTestReserved", TriVariableContentType.TRIVARIABLE_INVALID);
  assertEquals(reserved.GetType(), TriVariable.ContentType.TRIVARIABLE_INVALID);
  assertEquals(store.RegisterVariableInternal("vsTestReserved", TriVariableContentType.TRIVARIABLE_FLOAT2, [1, 2]), reserved);
  assertEquals(reserved.GetType(), TriVariable.ContentType.TRIVARIABLE_FLOAT2);
  assertEquals(store.RegisterVariableInternal("vsTestSpeed", TriVariableContentType.TRIVARIABLE_FLOAT3, [1, 2, 3]), null);
  assertEquals(speed.GetValue(), 0.75);

  // Find walks the parent chain without creating; Get reserves on miss in
  // the queried store.
  globalStore.RegisterVariableInternal("vsTestGlobal", TriVariableContentType.TRIVARIABLE_FLOAT, 7.5);
  assertEquals(store.FindVariable("vsTestGlobal"), globalStore.FindLocalVariable("vsTestGlobal"));
  assertEquals(store.FindLocalVariable("vsTestGlobal"), null);
  assertEquals(store.FindVariable("vsTestMissing"), null);
  const gotten = store.GetVariable("vsTestMissing");
  assertEquals(gotten.GetType(), TriVariable.ContentType.TRIVARIABLE_INVALID);
  assertEquals(store.FindLocalVariable("vsTestMissing"), gotten);
  const local = store.GetLocalVariable("vsTestGlobal");
  assertEquals(local === globalStore.FindLocalVariable("vsTestGlobal"), false);
  assertEquals(store.FindLocalVariable("vsTestGlobal"), local);

  assertEquals(store.GetLocalNames().includes("vsTestSpeed"), true);
  assertEquals(store.GetLocalNames().includes("vsTestGlobal"), true);

  // Unregister walks up to the first owner; the removed variable is
  // invalidated so stale references stop binding.
  const child = new Tr2VariableStore();
  child.SetParentVariableStore(store);
  child.UnregisterVariable("vsTestSpeed");
  assertEquals(store.FindLocalVariable("vsTestSpeed"), null);
  assertEquals(speed.GetType(), TriVariable.ContentType.TRIVARIABLE_INVALID);
  assertEquals(speed.GetValue(), null);
  assertEquals(child.UnregisterLocalVariable("vsTestGlobal"), false);

  globalStore.UnregisterLocalVariable("vsTestGlobal");
  assertEquals(getRegisteredConstructor("Tr2VariableStore"), Tr2VariableStore);
  assertEquals(getRegisteredConstructor("TriVariable"), TriVariable);
});

test("dropped Blue and native scanner shapes stay quarantined", () =>
{
  const droppedByFamily = {
    trinityCore: ["TriVector", "TriQuaternion", "TriColor"],
    include: ["ITriVector", "ITriQuaternion", "ITriColor", "ITriDevice", "Point", "Tr2CurveBase", "Tr2Rect", "TriPerlinNoise"],
    curves: ["Tr2CurveRasterizeDestination", "Tr2CurveScalarDefinition", "Tr2Key"],
    particle: ["Tr2ParticleStreamIterator"],
    postProcess: ["CASConstants"],
    raytracing: ["Tr2RaytracingMeshArea"],
    utilities: ["AreaBoundsInfo", "BoundingBox", "MeshBoundsInfo", "Vector3d", "Vector4d"]
  };
  const droppedReadme = readFileSync(new URL("../../src/trinity/dropped/README.md", import.meta.url), "utf8");
  for (const [family, names] of Object.entries(droppedByFamily))
  {
    for (const name of names)
    {
      assert.equal(existsSync(new URL(`../../src/trinity/generated/${family}/${name}.js`, import.meta.url)), false, name);
      assert.equal(existsSync(new URL(`../../src/trinity/dropped/${name}.js`, import.meta.url)), true, name);
      assert.equal(droppedReadme.includes(`| \`${name}.js\` |`), true, `${name} disposition`);
    }
  }
  // No barrel may export them and the schema registry must not know them.
  const barrels = Object.fromEntries(Object.keys(droppedByFamily).map(family => [
    family,
    readFileSync(new URL(`../../src/trinity/generated/${family}/index.js`, import.meta.url), "utf8")
  ]));
  for (const [family, names] of Object.entries(droppedByFamily))
  {
    for (const name of names)
    {
      assert.equal(barrels[family].includes(`${name}.js"`), false, name);
      assert.equal(getRegisteredConstructor(name), null, name);
    }
  }
  // The copied generator summary is provenance for its accepted upstream
  // artifact, not runtime-trinity's later ownership/quarantine manifest.
  const summary = JSON.parse(readFileSync(new URL("../../src/trinity/generated/summary.json", import.meta.url), "utf8"));
  const characterMatrixSkip = summary.generation.skipped.find(entry => entry.className === "TriMatrix" && entry.reason === "owned by runtime-character");
  assert.ok(characterMatrixSkip, "TriMatrix must remain owned by runtime-character");
  for (const [owner, names] of Object.entries({
    "runtime-character": ["Tr2GStateAnimation", "Tr2GStateParameter"],
    "runtime-core": ["Tr2DisplayMode", "Tr2PlatformInfo", "Tr2VideoAdapter", "Tr2VideoAdapters", "Tr2VideoDriver"],
    "runtime-input": ["Tr2MainWindow", "Tr2MainWindowState", "Tr2MouseCursor", "UIScancode"]
  }))
  {
    for (const name of names)
    {
      const skip = summary.generation.skipped.find(entry => entry.className === name && entry.reason === `owned by ${owner}`);
      assert.ok(skip, `${name} must remain owned by ${owner}`);
      assert.equal(getRegisteredConstructor(name), null, name);
    }
  }
  assert.equal(existsSync(new URL("../../src/trinity/generated/trinityCore/TriMatrix.js", import.meta.url)), false);
  assert.equal(getRegisteredConstructor("TriMatrix"), null);
  assert.equal(existsSync(new URL("../../src/trinity/generated/trinityCore/Tr2GStateAnimation.js", import.meta.url)), false);
  assert.equal(existsSync(new URL("../../src/trinity/generated/trinityCore/Tr2GStateParameter.js", import.meta.url)), false);
  assert.equal(existsSync(new URL("../../src/trinity/generated/eve/socket/_className.js", import.meta.url)), false);
  assert.equal(existsSync(new URL("../../src/trinity/generated/include/ITr2InteriorLight.js", import.meta.url)), false);
});
