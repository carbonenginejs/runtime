import { prepareResourceFixture, resourceIdentityFixture } from "../../support/resourceFixtures.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BlueResMan, MotherLode } from "../../../npm/dist/blue/index.js";
import { TriGeometryRes } from "../../../npm/dist/trinity/resources/index.js";
import { CjsWebgpuDevice } from "../../../npm/dist/trinityal/webgpu/index.js";
import { CjsWebgpuRenderContextAL } from "../../../npm/dist/trinityal/webgpu/internal.js";
import { Tr2RenderContext } from "../../../npm/dist/trinity/core/index.js";
import { RealizeTexture } from "../../../npm/dist/trinity/core/Tr2ImageIOHelpers.js";
import { CreateLodAllocations, SharedGeometryBuffer, ReleaseSharedGeometryBuffer } from "../../../npm/dist/trinity/core/mesh/TriGeometryResAllocations.js";
import { ALResult, Tr2RegisterMapAL } from "../../../npm/dist/trinityal/index.js";
import { ShaderType } from "../../../npm/dist/trinityal/consts/index.js";
import { HoldFrameLoop } from "../../support/frameLoop.js";

// The real resource manager, texture/geometry owners and WebGPU AL run against
// this counting GPUDevice. No browser, adapter or physical GPU is involved.
function context()
{
  const live = { textures: new Set(), buffers: new Set() };
  const destroyed = [];
  function create(kind, descriptor)
  {
    const object = { descriptor, createView: () => ({}), destroy() {
      assert.ok(live[kind].delete(object), "each physical object is destroyed once");
      destroyed.push(object);
    } };
    live[kind].add(object);
    return object;
  }
  const device = {
    features: new Set(),
    createTexture: d => create("textures", d), createBuffer: d => create("buffers", d),
    lost: new Promise(() => {}),
    createShaderModule: () => ({}), pushErrorScope() {}, popErrorScope: async () => null,
    limits: { maxTextureDimension2D: 8192, maxTextureDimension3D: 2048, maxBufferSize: 268435456 },
    queue: { writeTexture() {}, writeBuffer() {} }
  };
  const webgpu = new CjsWebgpuDevice({ device,
    shaderStage: { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 },
    textureUsage: { TEXTURE_BINDING: 4, COPY_DST: 2, RENDER_ATTACHMENT: 16 },
    bufferUsage: { COPY_SRC: 4, COPY_DST: 8, UNIFORM: 16, VERTEX: 32, INDEX: 64, STORAGE: 128 }
  });
  const al = new CjsWebgpuRenderContextAL({ webgpu,
    dispatcher: { PrepareAccumulator: () => null, EncodeAccumulator() {} },
    renderTarget: { GetWidth: () => 1, GetHeight: () => 1, GetFormat: () => "bgra8unorm", GetDepthFormat: () => null, GetSampleCount: () => 1 }
  });
  al.CreateDevice();
  const render = new Tr2RenderContext();
  render.SetRenderContextAL(al);
  return { al, render, live, destroyed };
}

function dds()
{
  const bytes = new Uint8Array(132), view = new DataView(bytes.buffer);
  for (const [ offset, value ] of [[0,0x20534444],[4,124],[8,0x1007],[12,1],[16,1],[28,1],
    [76,32],[80,0x41],[88,32],[92,255],[96,65280],[100,16711680],[104,4278190080],[108,0x1000]])
    view.setUint32(offset, value, true);
  bytes.fill(255, 128);
  return bytes;
}

test("switching ships lets the idle owner's GPU objects expire while the current ship survives", async t =>
{
  // The purge runs on this test's clock; loads are pumped with Wait.
  HoldFrameLoop(t);
  let now = 0;
  const { al, render, live, destroyed } = context();
  // Cache size 0: expired resources are purged, not kept by the ICacheable cache.
  const manager = new BlueResMan({ motherLode: new MotherLode({ now: () => now, cacheSize: 0 }), source: { Read: () => dds() } });
  await configureResourceManager(manager);
  manager.SetAutoPurgePolicy({ maxIdleMilliseconds: 10, now: () => now });
  const counts = () => [ live.textures.size, live.buffers.size ];
  const initial = counts();
  const pixel = ShaderType.PIXEL_SHADER;
  const map = new Tr2RegisterMapAL({ stage: pixel, signature: { registers: [ { registerType: 32, registerIndex: 0 } ] } });
  const implementation = { GetRegisterMap: () => map };
  assert.equal(al.SetShaderProgram({ IsValid: () => true, TrinityALImpl_GetObject: () => implementation }), ALResult.S_OK);
  async function ship(name)
  {
    const fetched = manager.FetchResource(`res:/${name}.dds`);
    await manager.Wait();
    const texture = await fetched;
    RealizeTexture(texture, al);
    const geometry = new TriGeometryRes();
    resourceIdentityFixture(geometry, `res:/${name}.gr2`, "gr2");
    const mesh = {
      decl: [ { usage: "Position", usageIndex: 0, type: "Float32", elementCount: 3, offset: 0 } ],
      vertex: { position: new Float32Array([0,0,0, 1,0,0, 0,1,0]) },
      indices: [ { faces: new Uint16Array([0,1,2]) } ], areas: [ { firstElement: 0, elementCount: 1 } ]
    };
    geometry.ReadCMFFile({ meshes: [mesh] });
    prepareResourceFixture(geometry);
    manager.motherLode.Insert(geometry.GetPath(), geometry);
    const lod = geometry.GetMeshLod__LodIndex(0, 0);
    CreateLodAllocations(geometry, 0, lod, render);
    const allocation = lod.vertexAllocation;
    return { texture, geometry, allocation, mesh };
  }
  const a = await ship("first");
  assert.equal(al.SetSrv__TextureAL(pixel, 0, a.texture.GetTexture()), ALResult.S_OK);
  const first = counts();
  now = 5;
  const b = await ship("second");
  assert.deepEqual(counts(), [first[0] + 1, first[1]], "geometry slices share the pool's buffer");
  assert.equal(al.SetSrv__TextureAL(pixel, 0, b.texture.GetTexture()), ALResult.S_OK);
  assert.equal(destroyed.length, 0, "replacing a direct texture binding leaves the cache owner's texture until idle expiry");
  now = 11;
  manager.RunAutoPurge(manager.GetAutoPurgeTime());
  assert.deepEqual(counts(), first, "physical texture count returns to one ship");
  assert.equal(destroyed.length, 1);
  for (const resource of [a.texture, a.geometry])
  {
    assert.equal(manager.motherLode.Lookup(resource.GetPath()), null);
    assert.equal(resource.IsPrepared(), false);
  }
  assert.equal(a.allocation.IsValid(), false);
  assert.equal(b.allocation.IsValid(), true);
  const pool = SharedGeometryBuffer(render);
  assert.equal(pool._allocations.length, 3, "only second ship's vertex, index and reversed-index slices remain");
  now = 20;
  RealizeTexture(b.texture, al);
  manager.motherLode.KeepAlive(b.geometry.GetPath());
  manager.RunAutoPurge(manager.GetAutoPurgeTime());
  assert.equal(manager.GetResourceStatus(b.texture).purged, false, "binding the current ship's texture renews its idle lease");
  assert.deepEqual(counts(), first, "a rendered texture does not expire while still bound");
  const beforeReuse = counts();
  now = 21;
  const again = await ship("first");
  assert.equal(pool._buffers.length, 1, "the expired geometry's space is reused");
  assert.deepEqual(counts(), [beforeReuse[0] + 1, beforeReuse[1]]);
  assert.equal(again.allocation.IsValid(), true);
  assert.equal(al.ResetResourceBindings(), ALResult.S_OK);
  manager.Clear();
  ReleaseSharedGeometryBuffer(render);
  assert.deepEqual(counts(), initial, "context shutdown releases the shared GPU block too");
});
