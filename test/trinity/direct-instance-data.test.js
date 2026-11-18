import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import { Tr2DeviceResource } from "../../npm/dist/trinity/index.js";
import assert from "node:assert/strict";
import test from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { CjsSchema } from "../../npm/dist/blue/schema/index.js";
import { Tr2CpuUsage, Tr2GpuUsage } from "../../npm/dist/global/consts/renderContext/index.js";
import { Tr2DirectInstanceData, Tr2InstancedMesh, Tr2EffectStateManager, Tr2VertexDefinition,
  Tr2RenderContext_GetMainThreadRenderContext, TriDevice, trinity, EveShip2, ITr2InstanceData } from "../../npm/dist/trinity/index.js";
import { Tr2RenderContextALStub, ALResult } from "../../npm/dist/trinityal/index.js";
import { EveSOF } from "../../npm/dist/sof/index.js";
import { CjsBlackFormat } from "../../npm/dist/blue/formats/black/index.js";
import { StubResMan } from "../support/stubResMan.js";
import "../../npm/dist/audio/index.js";
import { clientResources } from "../support/clientResources.js";
import { readBlack } from "../support/blackReader.js";

// Real client files through BePaths (test/support/clientResources.js).
const client = await clientResources();

function setup(t)
{
  const context = Tr2RenderContext_GetMainThreadRenderContext();
  const previous = context.GetRenderContextAL(), manager = blue.resMan;
  const registered = new Set(TriDevice.GetResourcesRegistered());
  const al = new Tr2RenderContextALStub();
  al.CreateDevice();
  al.BeginScene();
  context.SetRenderContextAL(al);
  blue.resMan = new StubResMan();
  t.after(() =>
  {
    for (const resource of TriDevice.GetResourcesRegistered())
    {
      if (registered.has(resource)) continue;
      resource.ReleaseResources();
      // The registry also holds Tr2ProceduralBuffer's file-private registry, a plain object: run only the base destructor.
      Tr2DeviceResource.prototype._Destructor.call(resource);
    }
    context.SetRenderContextAL(previous);
    blue.resMan = manager;
    al.Destroy();
  });
  return { context, al };
}

function layout()
{
  const definition = new Tr2VertexDefinition();
  definition.Add("FLOAT32_3", "POSITION");
  definition.Add("FLOAT32_1", "TEXCOORD");
  return definition;
}

test("direct instance buffer implements Carbon allocation, mapping and reset lifetime", t =>
{
  setup(t);
  const provider = new Tr2DirectInstanceData();
  assert.equal(TriDevice.GetResourcesRegistered().includes(provider), false, "built and never asked: not registered");
  assert.equal(provider.IsInstanceDataReady(), false);
  assert.equal(TriDevice.GetResourcesRegistered().includes(provider), false, "readiness is a pure query, as Carbon's const one is");
  provider.IsGood();
  assert.ok(TriDevice.GetResourcesRegistered().includes(provider), "its consumer's use registers it");
  assert.equal(provider.GetInstanceBufferVertexDeclaration(), Tr2EffectStateManager.Unknown);
  assert.equal(provider.GetData(3), null, "no stride means no allocation (cpp:175-178)");
  provider.SetLayout(layout());
  assert.equal(provider.GetCount(), 0);
  assert.equal(provider.GetStride(), 16);
  assert.equal(provider.IsInstanceDataReady(), false, "a declaration alone is insufficient (cpp:74-77)");
  const mapped = provider.GetData(3);
  assert.equal(mapped.byteLength, 48);
  mapped.set([1, 2, 3, 4]);
  provider.UpdateData();
  const data = provider.GetInstanceData(99, 0.5);
  assert.equal(data.offset, 0);
  assert.equal(data.count, 3);
  assert.equal(data.stride, 16);
  assert.equal(data.buffer.GetDesc().gpuUsage, Tr2GpuUsage.VERTEX_BUFFER);
  assert.equal(data.buffer.GetDesc().cpuUsage, Tr2CpuUsage.WRITE_OFTEN);
  assert.equal(provider.IsInstanceDataReady(), true);
  assert.equal(provider.GetData(2), mapped, "a smaller count reuses the allocation (cpp:182-198)");
  assert.deepEqual(Array.from(mapped.subarray(0, 4)), [1, 2, 3, 4]);
  provider.UpdateData();
  const grown = provider.GetData(5);
  assert.equal(grown.byteLength, 80);
  assert.notEqual(grown, mapped);
  provider.UpdateData();
  const declaration = provider.GetInstanceBufferVertexDeclaration();
  provider.ReleaseResources();
  assert.equal(provider.IsInstanceDataReady(), false);
  assert.equal(provider.GetCount(), 5, "device release retains requested count (cpp:25-29)");
  assert.equal(provider.PrepareResources(), true);
  assert.equal(provider.IsInstanceDataReady(), true);
  assert.equal(provider.GetInstanceBufferVertexDeclaration(), declaration);
  provider.DestroyData();
  assert.equal(provider.GetCount(), 0);
  assert.equal(provider.IsInstanceDataReady(), false);
  assert.equal(provider.GetInstanceBufferVertexDeclaration(), declaration);
  provider.Destruct();
  assert.equal(TriDevice.GetResourcesRegistered().includes(provider), false);
});

test("asking a destructed provider whether it is ready does not register it again", t =>
{
  setup(t);
  const provider = new Tr2DirectInstanceData();
  provider.SetLayout(layout());
  provider.GetData(1);
  provider.UpdateData();
  provider.IsGood();
  assert.ok(TriDevice.GetResourcesRegistered().includes(provider));
  provider.Destruct();
  assert.equal(provider.IsInstanceDataReady(), false);
  assert.equal(TriDevice.GetResourcesRegistered().includes(provider), false, "a readiness query is not a use");
  TriDevice.CollectResources();
  assert.equal(TriDevice.GetResourcesRegistered().includes(provider), false, "the sweep drops the destructed provider's entry");
});

test("an instanced mesh's draw is its provider's use", t =>
{
  setup(t);
  const provider = new Tr2DirectInstanceData(), mesh = new Tr2InstancedMesh();
  mesh.SetInstanceGeometryRes(provider);
  // Past the geometry gate, which is not what this tests.
  t.mock.method(mesh, "GetGeometryResource", () => ({ IsGood: () => true }));
  assert.equal(TriDevice.GetResourcesRegistered().includes(provider), false);
  mesh.GetBatches({ Commit() {} }, [], null);
  assert.ok(TriDevice.GetResourcesRegistered().includes(provider), "GetBatches asks IsGood on the provider before its readiness");
});

test("direct instance allocation and mapping failures remain visible", t =>
{
  const { al } = setup(t);
  const provider = new Tr2DirectInstanceData();
  provider.SetLayout(layout());
  const create = al.CreateBuffer.bind(al);
  al.CreateBuffer = () => ({ result: ALResult.E_OUTOFMEMORY, implementation: null });
  assert.equal(provider.GetData(2), null);
  assert.equal(provider._OnPrepareResources(), false);
  assert.equal(provider.IsInstanceDataReady(), false);
  al.CreateBuffer = create;
  assert.equal(provider._OnPrepareResources(), true);
  const buffer = provider.GetInstanceData().buffer;
  const map = buffer.MapForWriting;
  buffer.MapForWriting = () => ({ result: ALResult.E_INVALIDCALL, data: null });
  assert.equal(provider.GetData(2), null);
  buffer.MapForWriting = map;
  assert.ok(provider.GetData(2));
  provider.UpdateData();
});

test("direct instance layouts copy authored offsets and reject nonzero streams", t =>
{
  setup(t);
  const provider = new Tr2DirectInstanceData(), definition = layout();
  definition.items[1].offset = 24;
  provider.SetLayout(definition);
  assert.equal(provider.GetStride(), 28);
  definition.items[1].offset = 100;
  assert.equal(provider.GetLayout().items[1].offset, 24);
  provider.GetData(1);
  provider.UpdateData();
  const previous = provider.GetLayout(), declaration = provider.GetInstanceBufferVertexDeclaration();
  const error = t.mock.method(console, "error", () => {});
  provider.SetLayout([{ stream: 1, offset: 0, byteSize: 16 }]);
  assert.equal(error.mock.callCount(), 1);
  assert.equal(provider.GetCount(), 0);
  assert.equal(provider.IsInstanceDataReady(), false);
  assert.equal(provider.GetLayout(), previous, "invalid stream retains prior layout (cpp:137-142)");
  assert.equal(provider.GetInstanceBufferVertexDeclaration(), declaration);
});

test("real gc3_t1 SOF ship prepares direct instance providers without an abstract throw", {
  skip: client.skip ?? false
}, async t =>
{
  setup(t);
  const bytes = async path =>
  {
    // The client ships authored .red sources as their .black builds.
    return client.Read(path.replace(/\.red$/u, ".black"));
  };
  const sof = (await new EveSOF().Register({
    // SOF takes its catalog as the objects resMan builds from the files, never as bytes.
    lazyData: { source: async path => readBlack(await bytes(path)) },
    resources: { getObject: async path =>
    {
      const read = CjsBlackFormat.read(await bytes(path), { emit: "json" });
      return (read.root ?? read).object ?? null;
    } },
    volumetricTrailPath: "res:/dx9/model/ship/booster/volumetrictrail.gr2"
  }));
  await sof.InitializeAsync();
  const values = await sof.BuildValuesFromDNAAsync("gc3_t1:gallentebase:gallente");
  const ship = CjsSchema.from("EveShip2", values);
  assert.ok(ship);
  // Registration follows use and nothing has drawn the ship, so its meshes are found by walking it.
  const found = new Set(), stack = [ ship ];
  while (stack.length)
  {
    const value = stack.pop();
    if (!value || typeof value !== "object" || found.has(value) || ArrayBuffer.isView(value)) continue;
    found.add(value);
    for (const key of Object.keys(value)) stack.push(value[key]);
  }
  const meshes = [ ...found ].filter(resource =>
    CjsGraph.cast(resource, Tr2InstancedMesh) &&
    CjsGraph.cast(resource.GetInstanceGeometryResource(), Tr2DirectInstanceData));
  assert.equal(meshes.length, 4, "real ship's authored direct-provider meshes");
  for (const mesh of meshes)
  {
    assert.doesNotThrow(() => mesh.PrepareResources());
    assert.equal(mesh.GetInstanceGeometryResource().IsInstanceDataReady(), false,
      "an unpopulated authored direct stream has no allocation");
  }
  const provider = meshes[0].GetInstanceGeometryResource();
  // Negative control restores the exact inherited placeholder from the old port.
  const ready = provider.IsInstanceDataReady;
  provider.IsInstanceDataReady = ITr2InstanceData.prototype.IsInstanceDataReady;
  assert.throws(() => meshes[0].PrepareResources(), /ITr2InstanceData\.IsInstanceDataReady\(\)/);
  provider.IsInstanceDataReady = ready;
  assert.doesNotThrow(() => meshes[0].PrepareResources());
  t.diagnostic("SOF gc3_t1:gallentebase:gallente: 4 direct-provider meshes, original abstract throw reproduced by negative control");
});
