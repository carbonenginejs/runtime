import assert from "node:assert/strict";
import test from "node:test";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { classRows } from "../support/classRows.js";
import { mat4, quat, vec3 } from "../../npm/dist/global/math/index.js";
import { RenderingMode, TriBatchType } from "../../npm/dist/global/consts/graphics/index.js";
import { Tr2Effect, EveCloudEditableVolume,
  EveChildCloud, EveChildLineSet, EveChildUpdateParams, EveUpdateContext, EveSpaceObject2, TriDevice, CjsTriDeviceResources, trinity, TriPoolAllocator,
  TriRenderBatchAccumulator, Tr2RenderContext_GetMainThreadRenderContext,
  Tr2EffectStateManager
} from "../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub, Tr2ConstantBufferAL, ALResult } from "../../npm/dist/trinityal/index.js";
import { CjsPerObjectLayouts } from "../../npm/dist/trinity/core/rawData/CjsPerObjectLayouts.js";
import { Tr2Renderer } from "../../npm/dist/trinity/core/Tr2Renderer.js";
import { InitializeTrinityStub } from "../support/trinityStub.js";
import { withMethods } from "../support/withMethods.js";
const { fieldRow } = classRows(ClassInfo);

// The renderer clock and the device size read trinity.device.
InitializeTrinityStub();

// Expected geometry, constants and gates below come from EveChildCloud.cpp,
// not from the former JS shell: grid 282-352, payload 354-422, gates 218-273.
function setup(t)
{
  const context = Tr2RenderContext_GetMainThreadRenderContext();
  const prior = context.GetRenderContextAL();
  const registered = new Set(TriDevice.GetResourcesRegistered());
  const oldWidth = trinity.device.width, oldHeight = trinity.device.height;
  const al = new Tr2RenderContextALStub();
  context.SetRenderContextAL(al);
  al.CreateDevice();
  al.BeginScene();
  const uploads = [], draws = [];
  const create = al.CreateBuffer.bind(al), draw = al.DrawIndexedInstanced.bind(al);
  al.CreateBuffer = (description, data, internal) =>
  {
    if (data) uploads.push({ description, data: data.slice() });
    return create(description, data, internal);
  };
  al.DrawIndexedInstanced = (...args) => { draws.push(args); return draw(...args); };
  const projection = mat4.create();
  // D3D RH perspective: near=1, far=100, horizontal and vertical slopes=1.
  projection[10] = -100 / 99; projection[11] = -1;
  projection[14] = -100 / 99; projection[15] = 0;
  Tr2Renderer.SetViewTransform(mat4.create());
  Tr2Renderer.SetProjectionTransform(projection);
  trinity.device.width = 800;
  trinity.device.height = 200;
  const pool = new TriPoolAllocator().RegisterCatalog();
  const accumulator = new TriRenderBatchAccumulator().SetTriPoolAllocator(pool);
  const shader = { GetTechniqueIndex: () => 0, GetPassCount: () => 1, GetShaderTypeMask: () => 3, ApplyAllStateForPass() {} };
  const effect = withMethods(t, new Tr2Effect(), { GetShaderStateInterface: () => shader, IsGood: () => true, CompatibleWithGdr: () => false, ApplyMaterialDataForPass() {} });
  t.after(() =>
  {
    for (const resource of TriDevice.GetResourcesRegistered())
    {
      if (!registered.has(resource) && resource.constructor === EveChildCloud) resource.Destruct();
    }
    context.SetRenderContextAL(prior);
    trinity.device.width = oldWidth; trinity.device.height = oldHeight;
  });
  return { context, al, uploads, draws, accumulator, effect, projection };
}

function near(actual, expected)
{
  assert.equal(actual.length, expected.length);
  for (let i = 0; i < actual.length; i++) assert.ok(Math.abs(actual[i] - expected[i]) < 0.00002, `${i}: ${actual[i]} != ${expected[i]}`);
}

test("native staggered grid retains alternating winding and LODs above sixteen", t =>
{
  const { uploads } = setup(t);
  const cloud = EveChildCloud.from({ preTesselationLevel: 64 });
  // In use, as a drawn ship's is: nothing prepares during a build.
  cloud.IsGood();cloud.PrepareResources();
  const vertices = uploads.filter(item => item.description.stride === 8).at(-1).data;
  assert.equal(vertices.length, 65 * 65 * 2);
  near(vertices.slice(0, 4), [-1 - 1 / 63.5, -1, -1 + 1 / 63.5, -1]);
  near(vertices.slice(130, 132), [-1, -1 + 2 / 64]);
  const indices = uploads.filter(item => item.description.stride === 2).slice(-2);
  assert.deepEqual(indices.map(item => item.data.length), [64 * 64 * 6, 32 * 32 * 6]);
  assert.deepEqual(Array.from(indices[0].data.slice(0, 6)), [0, 1, 65, 65, 1, 66]);
  assert.deepEqual(Array.from(indices[0].data.slice(64 * 6, 64 * 6 + 6)), [65, 66, 131, 131, 130, 65]);
  assert.deepEqual(Array.from(indices[1].data.slice(0, 6)), [0, 2, 130, 130, 2, 132]);
  assert.equal(cloud._indexBuffers.length, 2);
  const definition = Tr2EffectStateManager.getVertexDeclarationElements(cloud._declaration);
  assert.equal(definition.items[0].type, "FLOAT32_2");
  assert.equal(VarEntry.typeNameOf(fieldRow(EveChildCloud, "preTesselationLevel")), "uint32");
});

test("notified tessellation edits and device release rebuild owned storage", t =>
{
  setup(t);
  const cloud = EveChildCloud.from({ preTesselationLevel: 64 });
  // In use, as a drawn ship's is: nothing prepares during a build.
  cloud.IsGood();cloud.PrepareResources();
  const vertex = cloud._vertexBuffer, oldIndex = cloud._indexBuffers[0];
  cloud.SetValues({ preTesselationLevel: 16 });
  assert.equal(oldIndex.IsValid(), false);
  assert.equal(cloud._indexBuffers.length, 0, "native dim > 16 gate");
  cloud.SetValues({ preTesselationLevel: 32 });
  assert.equal(cloud._indexBuffers.length, 1);
  cloud.ReleaseResources();
  assert.equal(vertex.IsValid(), false, "idle release frees the owned vertex storage");
  assert.equal(cloud._declaration, Tr2EffectStateManager.Unknown);
  assert.equal(cloud.PrepareResources(), true);
  assert.equal(cloud._indexBuffers.length, 1);
  cloud.Destruct();
  assert.equal(vertex.IsValid(), false);
  assert.ok(!TriDevice.GetResourcesRegistered().includes(cloud));
});

test("idle expiry releases cloud buffers once and the next render use rebuilds them", t =>
{
  const { uploads } = setup(t);
  const resources = TriDevice.resources._resourcesRegistered, generations = TriDevice.resources._registeredGenerations;
  const activeTime = TriDevice.activeTime;
  TriDevice.resources._resourcesRegistered = []; TriDevice.resources._registeredGenerations = [];
  TriDevice.activeTime = 1000 * 10000000;
  t.after(() =>
  {
    TriDevice.resources._resourcesRegistered = resources; TriDevice.resources._registeredGenerations = generations;
    TriDevice.activeTime = activeTime;
  });
  t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
  const device = new TriDevice(), cloud = new EveChildCloud();
  cloud.isVisible = true; cloud.hasUpdated = true;
  const renderables = [];
  cloud.GetRenderables(renderables);
  assert.deepEqual(renderables, []);
  TriDevice.resources._PreparePendingResources();
  cloud.GetRenderables(renderables);
  assert.deepEqual(renderables, [cloud]);
  const vertex = cloud._vertexBuffer, indices = cloud._indexBuffers.slice();
  const initialUploads = uploads.slice();
  const destroys = [vertex, ...indices].map(buffer =>
    t.mock.method(buffer.TrinityALImpl_GetObject(), "Destroy"));
  TriDevice.activeTime += (CjsTriDeviceResources.resourceIdleRule + 1) * 10000000;
  TriDevice.resources.PurgeInactive(); TriDevice.resources.PurgeInactive();
  cloud.ReleaseResources();
  assert.equal(vertex.IsValid(), false);
  assert.ok(indices.every(buffer => !buffer.IsValid()));
  assert.ok(destroys.every(destroy => destroy.mock.callCount() === 1));
  renderables.length = 0;
  cloud.GetRenderables(renderables);
  assert.deepEqual(renderables, []);
  TriDevice.resources._PreparePendingResources();
  cloud.GetRenderables(renderables);
  assert.deepEqual(renderables, [cloud]);
  assert.equal(cloud._vertexBuffer, vertex);
  assert.equal(vertex.IsValid(), true);
  assert.ok(cloud._indexBuffers.every(buffer => buffer.IsValid()));
  assert.deepEqual(uploads.slice(initialUploads.length), initialUploads);
  const rebuiltDestroys = [vertex, ...cloud._indexBuffers].map(buffer =>
    t.mock.method(buffer.TrinityALImpl_GetObject(), "Destroy"));
  cloud.Destruct(); cloud.Destruct();
  assert.ok(rebuiltDestroys.every(destroy => destroy.mock.callCount() === 1));
  assert.equal(device.GetResourcesRegistered().includes(cloud), false);
});

test("failed native buffer creation is reported and can be prepared again", t =>
{
  const { al } = setup(t);
  const cloud = new EveChildCloud();
  cloud.ReleaseResources();
  const create = al.CreateBuffer.bind(al);
  al.CreateBuffer = () => ({ result: ALResult.E_FAIL, implementation: null });
  assert.equal(cloud.PrepareResources(), false);
  assert.equal(cloud._declaration, Tr2EffectStateManager.Unknown);
  al.CreateBuffer = create;
  assert.equal(cloud.PrepareResources(), true);
});

test("rotated nonuniform parent, visibility, sorting and pre-update collection", t =>
{
  const { context } = setup(t);
  const cloud = new EveChildCloud(), owner = new EveSpaceObject2();
  const renderables = [];
  cloud.isVisible = true;
  cloud.GetRenderables(renderables);
  assert.equal(renderables.length, 0);
  const rotation = quat.setAxisAngle(quat.create(), [0, 0, 1], Math.PI / 2);
  mat4.fromRotationTranslationScale(owner.worldTransform, rotation, [10, 20, -30], [2, 3, 4]);
  vec3.set(cloud.translation, 1, 2, 3);
  const update = new EveUpdateContext();
  update.SetTime(123); update.SetLodFactor(2);
  let time = 0;
  cloud.volume = withMethods(t, new EveCloudEditableVolume(), { Update(value) { time = value; } });
  const params = new EveChildUpdateParams();
  params.spaceObjectParent = owner;
  cloud.UpdateSyncronous(update, params);
  assert.equal(time, 123);
  near(cloud.worldTransform.slice(12, 15), [4, 22, -18]);
  near(cloud.boundingSphere, [4, 22, -18, Math.sqrt(29) / 2]);
  cloud.minScreenSize = 5;
  // The context owns its frustum by value; pin the answers on it.
  Object.assign(update.GetFrustum(), { IsSphereVisible: () => true, GetPixelSizeAccross: () => 9 });
  cloud.UpdateVisibility(update);
  cloud.GetRenderables(renderables); assert.equal(renderables.length, 0);
  Object.assign(update.GetFrustum(), { IsSphereVisible: () => true, GetPixelSizeAccross: () => 10 });
  cloud.UpdateVisibility(update); cloud.PrepareResources(); cloud.GetRenderables(renderables);
  assert.deepEqual(renderables, [cloud]);
  assert.ok(Math.abs(cloud.GetSortValue(context) - (Math.hypot(4, 22, -18) - Math.sqrt(3))) < 0.00001);
});

test("a child parent's transform wins over the space object's (cpp:420-423)", () =>
{
  const cloud = new EveChildCloud(), owner = new EveSpaceObject2(), parent = new EveChildLineSet();
  mat4.fromTranslation(owner.worldTransform, [100, 0, 0]);
  // EveChildLineSet's GetLocalToWorldTransform writes its out matrix and returns nothing.
  mat4.fromTranslation(parent.worldTransform, [10, 20, 30]);
  vec3.set(cloud.translation, 1, 2, 3);
  const params = new EveChildUpdateParams();
  params.spaceObjectParent = owner;
  params.childParent = parent;
  cloud.UpdateSyncronous(new EveUpdateContext(), params);
  near(cloud.worldTransform.slice(12, 15), [11, 22, 33]);
  near(cloud.boundingSphere, [11, 22, 33, Math.sqrt(3) / 2]);
  assert.equal(cloud.hasUpdated, true);
});

test("payload has nineteen registers, one GPU transpose and native clipped bounds", t =>
{
  const { accumulator, projection } = setup(t);
  const cloud = new EveChildCloud();
  mat4.fromTranslation(cloud.worldTransform, [0, 0, -10]);
  const record = cloud.GetPerObjectData(accumulator), data = record.data;
  assert.equal(data.GetData().length, 76);
  near(data.Get("world"), [1,0,0,0, 0,1,0,0, 0,0,1,-10, 0,0,0,1]);
  near(data.Get("eyePosLocal"), [0, 0, 10]);
  near(data.Get("nearPlaneLocal"), [0, 0, -1, 9]);
  near(data.Get("screenSize"), [-0.5 / 9.5, -0.5 / 9.5, 0.5 / 9.5, 0.5 / 9.5]);
  near(data.Get("screenDepth"), [(projection[10] * -10 + projection[14]) / 10]);
  const q = quat.setAxisAngle(quat.create(), [0, 1, 0], 0.4);
  mat4.fromRotationTranslationScale(cloud.worldTransform, q, [0, 0, -10], [2, 3, 4]);
  const rotated = cloud.GetPerObjectData(accumulator).data;
  near(rotated.Get("worldView"), mat4.transpose(mat4.create(), cloud.worldTransform));
  near(rotated.Get("worldViewInv"), mat4.transpose(mat4.create(), mat4.invert(mat4.create(), cloud.worldTransform)));
  assert.equal(CjsPerObjectLayouts.Get("EveChildCloudPerObjectData").stride, 76);
});

test("nearPlaneLocal pulls the view plane through rotated nonuniform world and view transforms", t =>
{
  const { context, accumulator } = setup(t);
  const cloud = new EveChildCloud();
  const worldAngle = 0.4, viewAngle = -0.3;
  mat4.fromRotationTranslationScale(cloud.worldTransform,
    quat.setAxisAngle(quat.create(), [0, 1, 0], worldAngle), [5, 6, -20], [2, 3, 4]);
  const view = mat4.create();
  mat4.fromRotationTranslation(view,
    quat.setAxisAngle(quat.create(), [1, 0, 0], viewAngle), [-2, 3, -7]);
  Tr2Renderer.SetViewTransform(view);

  // Carbon cpp:367-370 pulls (0, 0, -1, -near) into local coordinates.
  // Independently expand -viewZ - 1: worldZ = -2*sin(a)*x + 4*cos(a)*z - 20,
  // worldY = 3*y + 6; viewZ = sin(b)*worldY + cos(b)*worldZ - 7.
  // Keep the scale in the plane coefficients: Carbon does not normalize them.
  const sa = Math.sin(worldAngle), ca = Math.cos(worldAngle);
  const sb = Math.sin(viewAngle), cb = Math.cos(viewAngle);
  const plane = cloud.GetPerObjectData(accumulator).data.Get("nearPlaneLocal");
  near(plane, [2 * cb * sa, -3 * sb, -4 * cb * ca, 6 - 6 * sb + 20 * cb]);
});

test("LOD scales the vertical extent by the back-buffer height (CE-03, fixed upstream) and clips at the near plane", t =>
{
  const { accumulator } = setup(t);
  const cloud = EveChildCloud.from({ preTesselationLevel: 128, cellScreenSize: 1 });
  // In use, as a drawn ship's is: nothing prepares during a build.
  cloud.IsGood();cloud.PrepareResources();
  mat4.fromScaling(cloud.worldTransform, [1, 4, 1]); cloud.worldTransform[14] = -100;
  const record = cloud.GetPerObjectData(accumulator);
  assert.equal(cloud.currentLod, 2);
  // Trinity 0f9440b64 scales the vertical extent by the height (EveChildCloud.cpp:396): 4/99.5 * 1600 is 64 pixels.
  trinity.device.height = 1600;
  cloud.GetPerObjectData(accumulator);
  assert.equal(cloud.currentLod, 1, "the height enters the formula");
  cloud.cellScreenSize = 0.2;
  cloud.GetPerObjectData(accumulator);
  assert.equal(cloud.currentLod, 0);
  near(record.data.Get("screenSize"), [-0.5 / 99.5, -2 / 99.5, 0.5 / 99.5, 2 / 99.5]);
  mat4.fromTranslation(cloud.worldTransform, [0, 0, -1]);
  near(cloud.GetPerObjectData(accumulator).data.Get("screenSize"), [-0.5, -0.5, 0.5, 0.5]);
  mat4.fromTranslation(cloud.worldTransform, [0, 0, 10]);
  near(cloud.GetPerObjectData(accumulator).data.Get("screenSize"), [0, 0, 0, 0]);
});

test("native transparent batch reaches AL indexed draw and constants use the vertex-family layout", t =>
{
  const { context, accumulator, draws, effect } = setup(t);
  const cloud = new EveChildCloud();
  // In use, as a drawn ship's is: nothing prepares during a build.
  cloud.IsGood();cloud.PrepareResources();
  cloud.effect = effect;
  mat4.fromTranslation(cloud.worldTransform, [0, 0, -10]);
  const record = cloud.GetPerObjectData(accumulator);
  const batches = [];
  cloud.GetBatches({ Commit: batch => batches.push(batch) }, TriBatchType.TRIBATCHTYPE_OPAQUE, record);
  assert.equal(batches.length, 0);
  cloud.GetBatches({ Commit: batch => batches.push(batch) }, TriBatchType.TRIBATCHTYPE_TRANSPARENT, record);
  assert.equal(batches.length, 1);
  assert.equal(batches[0].renderingMode, RenderingMode.RM_ALPHA);
  assert.equal(batches[0].objectData, record);
  context.SubmitGeometry(batches[0]);
  assert.equal(draws.length, 1);
  assert.deepEqual(draws[0].slice(0, 5), [6144, 1, 0, 0, 0]);
  const buffers = Array.from({ length: 6 }, () => new Tr2ConstantBufferAL());
  const stages = [];
  t.mock.method(context, "SetConstants", (_buffer, stage, register) => stages.push([stage, register]));
  assert.equal(record.SetPerObjectDataToDevice(buffers, 3, context), 1);
  assert.deepEqual(stages, [[0,3]]);
  for (const buffer of buffers) buffer.Destroy();
  accumulator.SetRenderingMode(RenderingMode.RM_ALPHA);
  cloud.GetBatches(accumulator, TriBatchType.TRIBATCHTYPE_TRANSPARENT, record);
  context.RenderBatchesInOrder(accumulator);
  assert.equal(draws.length, 2, "the full batch path uploads the record and submits the draw");
});
