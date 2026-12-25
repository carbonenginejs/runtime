import { prepareResourceFixture, resourceIdentityFixture } from "../../support/resourceFixtures.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import assert from "node:assert/strict";
import { test } from "node:test";

import { CjsWebgpuDevice } from "../../../npm/dist/trinityal/webgpu/index.js";
import { CjsWebgpuRenderContextAL, CjsWebgpuTextureAL, CjsWebgpuUtils, DEPTH_SHADOW_VIEWS } from "../../../npm/dist/trinityal/webgpu/internal.js";
import { BlueResMan, MotherLode } from "../../../npm/dist/blue/index.js";
import { TriTextureRes } from "../../../npm/dist/trinity/resources/index.js";
import { DescribeBitmap, RealizeTexture } from "../../../npm/dist/trinity/core/Tr2ImageIOHelpers.js";
import { Tr2BaseDeviceResourceAL, Tr2TextureAL, ALResult, Tr2BitmapDimensions, Tr2MsaaDesc, Tr2SubresourceData } from "../../../npm/dist/trinityal/index.js";
import { PixelFormat, TextureType, Tr2CpuUsage, Tr2GpuUsage } from "../../../npm/dist/trinityal/consts/index.js";

import { HostBitmap } from "../../../npm/dist/resource/imageio/index.js";
import "../../support/frameLoop.js";

// Carbon creates a texture with one Tr2SubresourceData per (mip, layer),
// indexed mip + layer * mipCount (Tr2ImageIOHelpers.cpp:104-128), and Metal
// keeps a format-reinterpreting sRGB view beside it (MetalContext.mm:342-357).
// These pin the WebGPU texture's creation, upload order, and views.

const SHADER_STAGE = Object.freeze({ VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 });
const TEXTURE_USAGE = Object.freeze({ TEXTURE_BINDING: 4, COPY_DST: 2, RENDER_ATTACHMENT: 16 });

function composed()
{
  const calls = { textures: [], writes: [], views: [], buffers: [], bufferWrites: [], copies: [], submits: [] };
  const device = {
    createTexture(descriptor)
    {
      calls.textures.push(descriptor);

      return {
        kind: "texture",
        descriptor,
        // A GPUTexture's own fields, which the view checks read.
        dimension: descriptor.dimension ?? "2d",
        width: descriptor.size.width,
        height: descriptor.size.height ?? 1,
        depthOrArrayLayers: descriptor.size.depthOrArrayLayers ?? 1,
        format: descriptor.format,
        destroy() { calls.destroyed = true; },
        createView(view)
        {
          calls.views.push(view);

          return { kind: "view", textureFormat: descriptor.format, ...view };
        }
      };
    },
    createBuffer(descriptor)
    {
      const buffer = { kind: "buffer", descriptor, size: descriptor.size, destroyed: false, destroy() { buffer.destroyed = true; } };

      calls.buffers.push(buffer);

      return buffer;
    },
    createCommandEncoder: () => ({
      beginRenderPass: () => ({ end() {} }),
      copyBufferToTexture: (source, destination, size) => calls.copies.push({ source, destination, size }),
      finish: () => "command-buffer"
    }),
    // WebGPU's default texture limits (the spec's supported-limits table).
    limits: { maxTextureDimension2D: 8192, maxTextureDimension3D: 2048, maxBufferSize: 268435456 },
    features: new Set([ "texture-compression-bc" ]),
    queue: {
      writeTexture(destination, data, layout, size) { calls.writes.push({ destination, bytes: data.byteLength, layout, size }); },
      writeBuffer(buffer, offset, data, dataOffset, size) { calls.bufferWrites.push({ buffer, offset, bytes: data.slice(dataOffset, dataOffset + size) }); },
      submit(list) { calls.submits.push(list); },
      onSubmittedWorkDone: () => Promise.resolve()
    },
    lost: new Promise(() => {}),
    createShaderModule: descriptor => ({ kind: "module", descriptor }),
    pushErrorScope() {},
    popErrorScope() { return Promise.resolve(null); }
  };
  const webgpu = new CjsWebgpuDevice({ device, shaderStage: SHADER_STAGE, textureUsage: TEXTURE_USAGE, bufferUsage: { COPY_SRC: 4, COPY_DST: 8 } });
  const al = new CjsWebgpuRenderContextAL({
    webgpu,
    dispatcher: { PrepareAccumulator: () => null, EncodeAccumulator() {} },
    renderTarget: { GetWidth: () => 1, GetHeight: () => 1, GetFormat: () => "bgra8unorm", GetDepthFormat: () => null, GetSampleCount: () => 1 }
  });

  al.CreateDevice();

  return { al, calls };
}

/** A BC1 2D texture with two mips: 8x8 (4 blocks, 32 bytes) and 4x4 (1 block, 8 bytes). */
function bc1Mips()
{
  return [
    new Tr2SubresourceData(new Uint8Array(32), 16, 32),
    new Tr2SubresourceData(new Uint8Array(8), 8, 8)
  ];
}

test("a UAV texture WebGPU cannot store to is created in a storage-capable format", async () =>
{
  const { al, calls } = composed();
  const uav = Tr2GpuUsage.UNORDERED_ACCESS | Tr2GpuUsage.SHADER_RESOURCE;

  // R11G11B10 takes rgba16float, Carbon's own DX12 substitute.
  const packed = new CjsWebgpuTextureAL();
  assert.equal(packed.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(4, 4, 1, PixelFormat.PIXEL_FORMAT_R11G11B10_FLOAT), new Tr2MsaaDesc(), uav, Tr2CpuUsage.NONE, null, al), ALResult.S_OK);
  assert.equal(calls.textures.at(-1).format, "rgba16float");
  assert.equal(packed.GetDeviceFormat(), "rgba16float");
  assert.notEqual(packed.GetDeviceStorageView("2d", 0), null);

  // An sRGB format takes its linear sibling and keeps the sRGB view.
  const srgb = new CjsWebgpuTextureAL();
  assert.equal(srgb.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(4, 4, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM_SRGB), new Tr2MsaaDesc(), uav, Tr2CpuUsage.NONE, null, al), ALResult.S_OK);
  assert.equal(calls.textures.at(-1).format, "rgba8unorm");
  assert.deepEqual(calls.textures.at(-1).viewFormats, [ "rgba8unorm-srgb" ]);
  // A view inherits its texture's usage, and an -srgb format cannot be a storage binding: the sRGB view names
  // TEXTURE_BINDING alone, the linear view keeps the texture's usage.
  const srgbView = srgb.GetDeviceTextureView("2d", 1);
  assert.equal(srgbView.format, "rgba8unorm-srgb");
  assert.equal(srgbView.usage, TEXTURE_USAGE.TEXTURE_BINDING);
  assert.equal(srgb.GetDeviceTextureView("2d", 0).usage, undefined);

  // Pixels laid out for R11G11B10 cannot go into rgba16float.
  const seeded = new CjsWebgpuTextureAL();
  const initialData = [ new Tr2SubresourceData(new Uint8Array(64), 16, 64) ];
  assert.equal(seeded.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(4, 4, 1, PixelFormat.PIXEL_FORMAT_R11G11B10_FLOAT), new Tr2MsaaDesc(), uav, Tr2CpuUsage.NONE, initialData, al), ALResult.E_INVALIDARG);

  // A texture without UAV usage has no storage view.
  const sampled = new CjsWebgpuTextureAL();
  assert.equal(sampled.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(4, 4, 1, PixelFormat.PIXEL_FORMAT_R32_FLOAT), new Tr2MsaaDesc(), Tr2GpuUsage.RENDER_TARGET, Tr2CpuUsage.NONE, null, al), ALResult.S_OK);
  assert.equal(sampled.GetDeviceStorageView("2d", 0), null);
});

test("a render-target view names one mip and one slice, and is cached", async () =>
{
  const { al, calls } = composed();
  const depth = new CjsWebgpuTextureAL();

  assert.equal(depth.GetDeviceRenderTargetView(), null, "nothing before Create");
  assert.equal(depth.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(4, 4, 1, PixelFormat.PIXEL_FORMAT_D32_FLOAT), new Tr2MsaaDesc(), Tr2GpuUsage.DEPTH_STENCIL | Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.NONE, null, al), ALResult.S_OK);
  assert.equal(depth.GetDeviceFormat(), "depth32float");

  const view = depth.GetDeviceRenderTargetView(0);

  assert.equal(view.dimension, "2d");
  assert.equal(view.baseMipLevel, 0);
  assert.equal(view.mipLevelCount, 1);
  assert.equal(view.baseArrayLayer, 0);
  assert.equal(view.arrayLayerCount, 1);
  assert.equal(depth.GetDeviceRenderTargetView(0), view);
  assert.equal(calls.views.length, 1);
});

test("Create makes the texture with its sRGB sibling declared and uploads one write per subresource", async () =>
{
  const { al, calls } = composed();
  const texture = new CjsWebgpuTextureAL();
  const desc = Tr2BitmapDimensions.create__WidthHeightMipCountFormat(8, 8, 2, PixelFormat.PIXEL_FORMAT_BC1_UNORM);

  assert.equal(texture.Create(desc, new Tr2MsaaDesc(), Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.READ, bc1Mips(), al), ALResult.S_OK);
  assert.equal(texture.IsValid(), true);

  const created = calls.textures[0];

  assert.equal(created.format, "bc1-rgba-unorm");
  assert.deepEqual(created.viewFormats, [ "bc1-rgba-unorm-srgb" ], "Metal's sRGB view, declared up front");
  assert.deepEqual(created.size, { width: 8, height: 8, depthOrArrayLayers: 1 });
  assert.equal(created.mipLevelCount, 2);
  assert.equal(created.usage & TEXTURE_USAGE.TEXTURE_BINDING, TEXTURE_USAGE.TEXTURE_BINDING);

  assert.equal(calls.writes.length, 2);
  assert.deepEqual(calls.writes.map(write => [ write.destination.mipLevel, write.bytes, write.layout.bytesPerRow, write.layout.rowsPerImage, write.size.width ]), [
    [ 0, 32, 16, 2, 8 ],
    [ 1, 8, 8, 1, 4 ]
  ]);

  assert.equal(texture.GetWidth(), 8);
  assert.equal(texture.GetMipCount(), 2);
  assert.equal(texture.GetFormat(), PixelFormat.PIXEL_FORMAT_BC1_UNORM);
  assert.equal(texture.GetType(), TextureType.TEX_TYPE_2D);
  assert.equal(texture.GetSrvIndexInHeap(), 0xffffffff);
});

test("views are made per dimension and colour space, once each; sRGB reinterprets the format", async () =>
{
  const { al, calls } = composed();
  const texture = new CjsWebgpuTextureAL();

  texture.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(8, 8, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM), new Tr2MsaaDesc(), Tr2GpuUsage.NONE, Tr2CpuUsage.NONE, [ new Tr2SubresourceData(new Uint8Array(256), 32, 256) ], al);

  const linear = texture.GetDeviceTextureView("2d", 0);
  const srgb = texture.GetDeviceTextureView("2d", 1);

  assert.equal(linear.format, undefined, "the texture's own format");
  assert.equal(srgb.format, "rgba8unorm-srgb");
  assert.equal(srgb.usage, undefined, "a texture without a storage binding keeps its usage on the sRGB view");
  assert.equal(texture.GetDeviceTextureView("2d", 0), linear, "cached");
  assert.equal(texture.GetDeviceTextureView("2d", 1), srgb);
  assert.equal(calls.views.length, 2);
  assert.equal(texture.GetDeviceTextureView().dimension, "2d", "the texture's own dimension by default");

  // A format with no sRGB sibling answers the linear view for both spaces.
  const single = new CjsWebgpuTextureAL();

  single.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(4, 4, 1, PixelFormat.PIXEL_FORMAT_BC5_UNORM), new Tr2MsaaDesc(), Tr2GpuUsage.NONE, Tr2CpuUsage.NONE, [ new Tr2SubresourceData(new Uint8Array(16), 16, 16) ], al);
  assert.equal(single.GetDeviceTextureView("2d", 1).format, undefined);
  assert.equal(calls.textures[1].viewFormats, undefined);
});

test("a cube uploads six layers in Carbon's mip + layer * mipCount order, and views as a cube", async () =>
{
  const { al, calls } = composed();
  const texture = new CjsWebgpuTextureAL();
  const desc = Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_CUBE, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM, 2, 2, 1, 1, 6);
  const initialData = Array.from({ length: 6 }, (_, face) => (new Tr2SubresourceData(new Uint8Array(16).fill(face), 8, 16)));

  assert.equal(texture.Create(desc, new Tr2MsaaDesc(), Tr2GpuUsage.NONE, Tr2CpuUsage.NONE, initialData, al), ALResult.S_OK);
  assert.deepEqual(calls.textures[0].size, { width: 2, height: 2, depthOrArrayLayers: 6 });
  assert.deepEqual(calls.writes.map(write => write.destination.origin.z), [ 0, 1, 2, 3, 4, 5 ]);
  assert.equal(texture.GetDeviceTextureView().dimension, "cube");
  assert.equal(texture.GetDeviceTextureView("2d-array").dimension, "2d-array", "a cube binds as an array when the layout says so");
});

test("Carbon's refusals: no data for an unwritable texture, an unknown format, a cube that is not faces", async () =>
{
  const { al, calls } = composed();
  const texture = new CjsWebgpuTextureAL();

  assert.equal(texture.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(8, 8, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM), new Tr2MsaaDesc(), Tr2GpuUsage.NONE, Tr2CpuUsage.NONE, null, al), ALResult.E_INVALIDARG, "samples black forever");
  assert.equal(texture.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(8, 8, 1, PixelFormat.PIXEL_FORMAT_R32G32B32_FLOAT), new Tr2MsaaDesc(), Tr2GpuUsage.NONE, Tr2CpuUsage.NONE, [ {} ], al), ALResult.E_INVALIDARG, "no WebGPU format");
  assert.equal(texture.Create(Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_CUBE, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM, 2, 2, 0, 1, 5), new Tr2MsaaDesc(), Tr2GpuUsage.NONE, Tr2CpuUsage.NONE, [ {} ], al), ALResult.E_INVALIDARG);
  assert.equal(texture.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(8, 8, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM), new Tr2MsaaDesc(), Tr2GpuUsage.NONE, Tr2CpuUsage.NONE, [ {} ], { IsValid: () => false }), ALResult.E_FAIL);
  assert.equal(calls.textures.length, 0);
  assert.equal(texture.IsValid(), false);

  // A render target needs no data: the GPU writes it.
  assert.equal(texture.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(8, 8, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM), new Tr2MsaaDesc(), Tr2GpuUsage.RENDER_TARGET, Tr2CpuUsage.NONE, null, al), ALResult.S_OK);
  assert.equal(calls.textures[0].usage & TEXTURE_USAGE.RENDER_ATTACHMENT, TEXTURE_USAGE.RENDER_ATTACHMENT);

  texture.SetName("hull");
  assert.equal(texture.GetDeviceTexture().label, "hull");
  texture.Destroy();
  assert.equal(calls.destroyed, true);
  assert.equal(texture.IsValid(), false);
  // Metal zeroes m_desc (Tr2TextureALMetal.mm:408): a destroyed texture still describes itself, as all zero.
  assert.deepEqual([ texture.GetDesc().GetWidth(), texture.GetDesc().GetDepth(), texture.GetDepth(), texture.GetFormat() ], [ 0, 0, 0, PixelFormat.PIXEL_FORMAT_UNKNOWN ]);
});

test("the context creates the backend's texture, and Create accepts Trinity's context", async () =>
{
  const { al } = composed();
  const desc = Tr2BitmapDimensions.create__WidthHeightMipCountFormat(4, 4, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM);
  const data = [ new Tr2SubresourceData(new Uint8Array(64), 16, 64) ];

  const value = al.CreateTexture(desc, { initialData: data });
  assert.equal(value.constructor, Tr2TextureAL);
  assert.equal(value.TrinityALImpl_GetObject().constructor, CjsWebgpuTextureAL);
  assert.equal(al.CreateTexture(desc, {}), null, "a refused create is null");

  const texture = new CjsWebgpuTextureAL();

  assert.equal(texture.Create(desc, new Tr2MsaaDesc(), Tr2GpuUsage.NONE, Tr2CpuUsage.NONE, data, { GetRenderContextAL: () => al }), ALResult.S_OK);
});

test("CjsWebgpuUtils carries Metal's pixel format table (MetalUtils.mm:12-121)", async () =>
{
  const utils = new CjsWebgpuUtils();

  // BGRX has no format of its own on either API; Metal reads it as BGRA.
  assert.equal(utils.GetGPUTextureFormat(PixelFormat.PIXEL_FORMAT_B8G8R8X8_UNORM), "bgra8unorm");
  assert.equal(utils.GetGPUTextureFormat(PixelFormat.PIXEL_FORMAT_B8G8R8X8_TYPELESS), "bgra8unorm");
  assert.equal(utils.GetGPUTextureFormat(PixelFormat.PIXEL_FORMAT_B8G8R8X8_UNORM_SRGB), "bgra8unorm-srgb");
  assert.equal(utils.GetGPUTextureFormat(PixelFormat.PIXEL_FORMAT_BC7_UNORM), "bc7-rgba-unorm");
  // Where Metal has a format and core WebGPU does not, the texture is refused.
  assert.equal(utils.GetGPUTextureFormat(PixelFormat.PIXEL_FORMAT_A8_UNORM), null);
  assert.equal(utils.GetGPUTextureFormat(PixelFormat.PIXEL_FORMAT_R32G32B32_FLOAT), null, "Metal has none either");
  assert.equal(utils.GetGPUTextureFormat(PixelFormat.PIXEL_FORMAT_SENTINEL), null);
  assert.equal(utils.GetSRGBViewFormat("bgra8unorm"), "bgra8unorm-srgb");
  assert.equal(utils.GetSRGBViewFormat("r8unorm"), null);
  assert.ok(new CjsWebgpuRenderContextAL()._utils instanceof CjsWebgpuUtils, "the context owns one, as MetalContext does");
});

/** A legacy 24-bit RGB volume DDS, the shape of EVE's noise32cube_volume.dds. */
function volumeDds(size)
{
  const header = new Uint8Array(128);
  const v = new DataView(header.buffer);
  v.setUint32(0, 0x20534444, true);     // "DDS "
  v.setUint32(4, 124, true);
  v.setUint32(8, 0x80100f, true);       // CAPS | HEIGHT | WIDTH | PITCH | PIXELFORMAT | DEPTH
  v.setUint32(12, size, true);
  v.setUint32(16, size, true);
  v.setUint32(20, size * 3, true);
  v.setUint32(24, size, true);          // depth
  v.setUint32(76, 32, true);
  v.setUint32(80, 0x40, true);          // RGB, no alpha
  v.setUint32(88, 24, true);
  v.setUint32(92, 0xff0000, true);
  v.setUint32(96, 0xff00, true);
  v.setUint32(100, 0xff, true);
  v.setUint32(108, 0x1008, true);       // TEXTURE | COMPLEX
  v.setUint32(112, 0x200000, true);     // VOLUME
  const out = new Uint8Array(128 + size * size * size * 3);
  out.set(header);
  for (let i = 128; i < out.length; i++) out[i] = i & 0xff;
  return out;
}

test("a 24-bit volume DDS becomes a 3D bgra8unorm texture, one write for all its slices", async () =>
{
  const resMan = new BlueResMan();
  resMan.Register({ source: { Read: () => Promise.resolve(volumeDds(4)) } });
  await configureResourceManager(resMan);

  const resource = await resMan.FetchResource("res:/texture/global/noise.dds");
  const bitmap = resource.GetBitmap();

  assert.equal(bitmap.GetFormat(), PixelFormat.PIXEL_FORMAT_B8G8R8X8_UNORM, "Carbon's reader widens 24-bit to BGRX");
  assert.equal(bitmap.GetDepth(), 4);

  const { desc, initialData } = DescribeBitmap(bitmap);
  const { al, calls } = composed();
  const texture = new CjsWebgpuTextureAL();

  assert.equal(texture.Create(desc, new Tr2MsaaDesc(), Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.NONE, initialData, al), ALResult.S_OK);
  assert.equal(calls.textures[0].format, "bgra8unorm");
  assert.equal(calls.textures[0].dimension, "3d");
  assert.deepEqual(calls.textures[0].size, { width: 4, height: 4, depthOrArrayLayers: 4 });
  assert.equal(calls.writes.length, 1);
  assert.equal(calls.writes[0].size.depthOrArrayLayers, 4);
});

test("a CPU-writable texture maps for writing, and unmap copies it in through the write buffer (Carbon's MapForWriting, as Tr2DataTextureManager uses it)", async () =>
{
  const { Tr2TextureSubresource } = await import("../../../npm/dist/trinityal/index.js");
  const { al, calls } = composed();
  const texture = new CjsWebgpuTextureAL();
  // 4x2 RGBA32F, zero-filled, CPU read|write: Tr2DataTextureManager::OnPrepareResources.
  const desc = Tr2BitmapDimensions.create__WidthHeightMipCountFormat(4, 2, 1, PixelFormat.PIXEL_FORMAT_R32G32B32A32_FLOAT);
  const init = [ new Tr2SubresourceData(new Uint8Array(128), 64, 128) ];

  assert.equal(texture.Create(desc, new Tr2MsaaDesc(), Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.READ | Tr2CpuUsage.WRITE, init, al), ALResult.S_OK);
  assert.equal(calls.textures[0].format, "rgba32float");
  calls.writes.length = 0;

  const mapped = texture.MapForWriting(Tr2TextureSubresource.create__MipLevel(0), al);
  assert.equal(mapped.result, ALResult.S_OK);
  assert.equal(mapped.pitch, 256, "64-byte rows rounded up to the 256 bytes WebGPU's buffer copies require");
  assert.equal(mapped.data.byteLength, 512);
  new Float32Array(mapped.data.buffer).fill(0.5);
  assert.equal(calls.bufferWrites.length, 0, "nothing is uploaded until unmap");

  assert.equal(texture.UnmapForWriting(al), ALResult.S_OK);
  assert.equal(calls.writes.length, 0, "no writeTexture, which would land before the frame's draws");
  assert.equal(calls.bufferWrites.length, 1);
  assert.equal(calls.bufferWrites[0].offset, 0);
  assert.equal(calls.bufferWrites[0].bytes.byteLength, 512);
  assert.equal(calls.copies.length, 1);
  assert.deepEqual(calls.copies[0].source, { buffer: calls.bufferWrites[0].buffer, offset: 0, bytesPerRow: 256, rowsPerImage: 2 });
  assert.deepEqual(calls.copies[0].size, { width: 4, height: 2, depthOrArrayLayers: 1 });
  assert.equal(calls.submits.length, 1, "between frames the copy is submitted at once");
  assert.equal(texture.UnmapForWriting(al), ALResult.E_INVALIDCALL, "unmap without a map");
});

test("maps in one scene each take a range of their own, copied in order into the frame's encoder; a later scene reuses them", async () =>
{
  // Metal gives each map its own range of m_mtlWriteBuffer, frees ranges whose frame is done, and grows the buffer by
  // mip 0 when no range fits (Tr2TextureALMetal.mm:675-748). Here a range is free once its scene is submitted.
  const { Tr2TextureSubresource } = await import("../../../npm/dist/trinityal/index.js");
  const { al, calls } = composed();
  const texture = new CjsWebgpuTextureAL();
  // 16x4 RGBA8: 64-byte rows round up to 256, so each map and mip 0 take 1 KB.
  const desc = Tr2BitmapDimensions.create__WidthHeightMipCountFormat(16, 4, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM);
  assert.equal(texture.Create(desc, new Tr2MsaaDesc(), Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.WRITE | Tr2CpuUsage.WRITE_OFTEN, null, al), ALResult.S_OK);
  const whole = Tr2TextureSubresource.create__MipLevel(0);
  const write = value =>
  {
    const mapping = texture.MapForWriting(whole, al);
    mapping.data.fill(value);
    assert.equal(texture.UnmapForWriting(al), ALResult.S_OK);
    const last = calls.bufferWrites.at(-1);
    return [ calls.buffers.indexOf(last.buffer), last.offset, last.bytes[0] ];
  };

  al.BeginScene();
  assert.deepEqual(write(1), [ 0, 0, 1 ], "the first map makes a 1 KB buffer and takes its start");
  assert.deepEqual(write(2), [ 1, 0, 2 ], "no room: a buffer of 2 KB replaces it");
  assert.deepEqual(write(3), [ 1, 1024, 3 ], "the next map follows in the same buffer");
  assert.deepEqual(calls.buffers.map(buffer => buffer.size), [ 1024, 2048 ]);
  assert.deepEqual(calls.copies.map(copy => [ calls.buffers.indexOf(copy.source.buffer), copy.source.offset ]), [ [ 0, 0 ], [ 1, 0 ], [ 1, 1024 ] ], "each copy reads its own range, in map order");
  assert.equal(calls.writes.length, 0);
  assert.equal(calls.submits.length, 0, "the copies are in the frame's encoder");
  assert.equal(calls.buffers[0].destroyed, false, "the replaced buffer outlives the copy recorded from it");

  al.EndScene();
  assert.equal(calls.submits.length, 1);
  assert.equal(calls.buffers[0].destroyed, true, "and goes once the scene is submitted");

  al.BeginScene();
  assert.deepEqual(write(4), [ 1, 0, 4 ], "a submitted scene's ranges are free again");
  assert.equal(calls.buffers.length, 2);
  al.EndScene();
});

test("MapForWriting refuses a texture without CPU write and an incomplete box", async () =>
{
  const { Tr2TextureSubresource } = await import("../../../npm/dist/trinityal/index.js");
  const { al } = composed();
  const desc = Tr2BitmapDimensions.create__WidthHeightMipCountFormat(4, 2, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM);
  const init = [ new Tr2SubresourceData(new Uint8Array(32), 16, 32) ];

  const readOnly = new CjsWebgpuTextureAL();
  readOnly.Create(desc, new Tr2MsaaDesc(), Tr2GpuUsage.NONE, Tr2CpuUsage.NONE, init, al);
  assert.equal(readOnly.MapForWriting(Tr2TextureSubresource.create__MipLevel(0), al).result, ALResult.E_INVALIDCALL);

  const writable = new CjsWebgpuTextureAL();
  writable.Create(desc, new Tr2MsaaDesc(), Tr2GpuUsage.NONE, Tr2CpuUsage.WRITE, init, al);
  const boxed = Tr2TextureSubresource.create__MipLevel(0);
  boxed.box.left = 1;
  assert.equal(writable.MapForWriting(boxed, al).result, ALResult.E_INVALIDARG);
});

test("a sampled depth texture is read through an r32float shadow copied via a row-aligned buffer", async () =>
{
  const { al, calls } = composed();
  const depth = new CjsWebgpuTextureAL();
  const sampledDepth = Tr2GpuUsage.DEPTH_STENCIL | Tr2GpuUsage.SHADER_RESOURCE;

  assert.equal(depth.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(100, 4, 1, PixelFormat.PIXEL_FORMAT_D32_FLOAT), new Tr2MsaaDesc(), sampledDepth, Tr2CpuUsage.NONE, null, al), ALResult.S_OK);

  // The attachment stays depth32float, and nothing is made for a copy until a read needs one.
  const created = calls.textures.at(-1);
  assert.equal(created.format, "depth32float");
  assert.equal(depth.GetDeviceFormat(), "depth32float");
  const point = depth.GetDeviceTextureView("2d", 0, "unfilterable-float");
  assert.equal(point.textureFormat, "depth32float", "an unfiltered read takes the depth itself");
  assert.equal(point.aspect, "depth-only");
  assert.equal(DEPTH_SHADOW_VIEWS.has(point), false, "so it needs no copy");
  assert.equal(calls.textures.at(-1), created);

  // A filtered read, and any read of a depth the pass has attached, is the shadow's.
  const floatView = depth.GetDeviceTextureView();
  assert.equal(calls.textures.at(-1).format, "r32float");
  assert.equal(depth.GetDeviceTextureView("2d", 0, "unfilterable-float", true), floatView, "an attached depth cannot be read in its own pass");
  assert.equal(floatView.textureFormat, "r32float", "sampled through the shadow");
  const depthView = depth.GetDeviceTextureView("2d", 0, "depth");
  assert.equal(depthView.textureFormat, "depth32float", "authored depth binding reads the native texture");
  assert.equal(depthView.aspect, "depth-only");
  assert.notEqual(depthView, floatView, "depth and colour views have distinct cache entries");
  assert.equal(depth.GetDeviceTextureView("2d", 0, "depth"), depthView);
  assert.equal(depth.GetDeviceTextureView(), floatView);
  assert.equal(depth.GetDeviceRenderTargetView(0).textureFormat, "depth32float", "attached as itself");
  assert.equal(DEPTH_SHADOW_VIEWS.get(floatView), depth, "a shadow view names the depth it shadows");
  assert.equal(DEPTH_SHADOW_VIEWS.has(depthView), false, "the native depth view is not a shadow");

  const copies = [];
  const encoder = {
    copyTextureToBuffer: (source, destination, size) => copies.push({ kind: "toBuffer", source, destination, size }),
    copyBufferToTexture: (source, destination, size) => copies.push({ kind: "toTexture", source, destination, size })
  };

  assert.equal(depth.EncodeDepthShadowCopy(encoder), true);
  assert.deepEqual(copies.map(copy => copy.kind), [ "toBuffer", "toTexture" ]);
  assert.equal(copies[0].source.aspect, "depth-only");
  assert.equal(copies[0].destination.bytesPerRow, 512, "100 x 4 bytes rounded up to 256");

  // A depth texture nothing samples has no shadow and copies nothing.
  const attachmentOnly = new CjsWebgpuTextureAL();
  assert.equal(attachmentOnly.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(4, 4, 1, PixelFormat.PIXEL_FORMAT_D32_FLOAT), new Tr2MsaaDesc(), Tr2GpuUsage.DEPTH_STENCIL, Tr2CpuUsage.NONE, null, al), ALResult.S_OK);
  assert.equal(attachmentOnly.EncodeDepthShadowCopy(encoder), false);
});

test("TAA's R16G16B16A16_UNORM accumulator renders into rgba16float", async () =>
{
  // rgba16unorm is not core WebGPU; Carbon's TAA accumulators use it
  // (Tr2PostProcessRenderer.cpp:1450-1463).
  const { al, calls } = composed();
  const accumulator = new CjsWebgpuTextureAL();

  assert.equal(accumulator.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(8, 8, 1, PixelFormat.PIXEL_FORMAT_R16G16B16A16_UNORM), new Tr2MsaaDesc(), Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.NONE, null, al), ALResult.S_OK);
  assert.equal(calls.textures.at(-1).format, "rgba16float");
});

test("R16_UNORM data uploads into r16float as half floats, so it can be filtered", async () =>
{
  // CORTAO samples its R16_UNORM lookup table linearly (Tr2SSAO.cpp:108), as
  // D3D and Metal filter it; WebGPU's r16unorm needs texture-formats-tier1
  // and even then is unfilterable ("None of the supported sample types
  // (UnfilterableFloat) ... match the expected sample types (Float)").
  const { al } = composed();
  const written = [];
  al.GetWebgpu().GetDevice().queue.writeTexture = (destination, data) => written.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice());
  const lookup = new CjsWebgpuTextureAL();
  const texels = new Uint8Array(new Uint16Array([ 0, 65535, 32768 ]).buffer);

  assert.equal(lookup.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(3, 1, 1, PixelFormat.PIXEL_FORMAT_R16_UNORM), new Tr2MsaaDesc(), Tr2GpuUsage.NONE, Tr2CpuUsage.NONE, [ new Tr2SubresourceData(texels, 6, 6) ], al), ALResult.S_OK);
  assert.equal(lookup.GetDeviceFormat(), "r16float");

  const halves = new Uint16Array(written[0].buffer);
  // 0, 1.0 and 0.5 (32768 / 65535 rounds to binary16's 0.5).
  assert.deepEqual([ ...halves ], [ 0x0000, 0x3c00, 0x3800 ]);
});

test("a texture past the device's size limit is refused rather than made invalid", async () =>
{
  // Carbon's cascaded shadow atlas is 16384 x 4096 at its default cell
  // (Tr2ShadowMap.h:14); an invalid GPUTexture would fail every submit using it.
  const { al, calls } = composed();
  const atlas = new CjsWebgpuTextureAL();
  const before = calls.textures.length;

  assert.equal(atlas.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(16384, 4096, 1, PixelFormat.PIXEL_FORMAT_D32_FLOAT), new Tr2MsaaDesc(), Tr2GpuUsage.DEPTH_STENCIL | Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.NONE, null, al), ALResult.E_INVALIDARG);
  assert.equal(calls.textures.length, before, "nothing was created");
  assert.equal(atlas.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(8192, 4096, 1, PixelFormat.PIXEL_FORMAT_D32_FLOAT), new Tr2MsaaDesc(), Tr2GpuUsage.DEPTH_STENCIL | Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.NONE, null, al), ALResult.S_OK);
});

test("a BC 3D texture is made only on a device with texture-compression-bc-sliced-3d", async () =>
{
  // The impact effects' volume maps (fisfx/impact/3dfx_*.dds) are BC3. Without
  // the feature the GPUTexture is invalid and every submit binding it fails.
  const { al, calls } = composed();
  const volume = () => Tr2BitmapDimensions.create__TypeFormatWidthHeightDepthMipCount(TextureType.TEX_TYPE_3D, PixelFormat.PIXEL_FORMAT_BC3_UNORM, 4, 4, 4, 1);
  const data = [ new Tr2SubresourceData(new Uint8Array(64), 16, 16) ];

  al.GetWebgpu().GetDevice().features = new Set([ "texture-compression-bc" ]);
  const before = calls.textures.length;
  assert.throws(() => new CjsWebgpuTextureAL().Create(volume(), new Tr2MsaaDesc(), Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.NONE, data, al), /requires texture-compression-bc-sliced-3d/);
  assert.equal(calls.textures.length, before, "nothing was created");

  al.GetWebgpu().GetDevice().features = new Set([ "texture-compression-bc", "texture-compression-bc-sliced-3d" ]);
  assert.equal(new CjsWebgpuTextureAL().Create(volume(), new Tr2MsaaDesc(), Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.NONE, data, al), ALResult.S_OK);
  assert.equal(calls.textures.at(-1).format, "bc3-rgba-unorm");
  assert.equal(calls.textures.at(-1).dimension, "3d");
});

test("depth clip off becomes unclippedDepth only on a device with depth-clip-control", async () =>
{
  // Carbon draws its shadow cascades with RS_DEPTH_CLIP_ENABLE off
  // (EveSpaceScene.cpp:748); WebGPU spells that primitive.unclippedDepth.
  const { al } = composed();
  const device = al.GetWebgpu().GetDevice();

  device.features = new Set();
  al.SetRenderState(61, 0);
  assert.equal(al.GetPsoDescription().unclippedDepth, false, "not without the feature");

  al.SetRenderState(61, 1);
  device.features = new Set([ "depth-clip-control" ]);
  al.SetRenderState(61, 0);
  assert.equal(al.GetPsoDescription().unclippedDepth, true);

  al.SetRenderState(61, 1);
  assert.equal(al.GetPsoDescription().unclippedDepth, false, "back on");
});

test("cache eviction reaches WebGPU AL Destroy on every texture reload without a GPU", async () =>
{
  const { al, calls } = composed();
  // Cache size 0: expired resources are purged, not kept by the ICacheable cache.
  const motherLode = new MotherLode({ now: () => 0, cacheSize: 0 });
  const resource = new TriTextureRes();
  resourceIdentityFixture(resource, "res:/synthetic/evict.dds");

  for (let cycle = 0; cycle < 8; cycle += 1)
  {
    const bitmap = new HostBitmap();
    assert.equal(bitmap.Create(2, 2, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM), true);
    assert.equal(resource.CreateFromHostBitmap(bitmap), true);
    prepareResourceFixture(resource);
    const texture = RealizeTexture(resource, al);
    assert.equal(texture.IsValid(), true);
    calls.destroyed = false;
    motherLode.Insert(resource.GetPath(), resource, { time: 0 });
    const purged = motherLode.PurgeInactive({ time: 10, maxIdleMilliseconds: 5 });
    assert.equal(purged.purged, 1);
    assert.equal(calls.destroyed, true, "TriTextureRes.cpp:358-382 must reach the AL's destruction");
    assert.equal(texture.IsValid(), false);
    assert.equal(resource.texture, null);
  }
});

test("TriTextureRes.SetTexture borrows caller storage across eviction", async () =>
{
  const { al, calls } = composed();
  const value = al.CreateTexture(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(2, 2, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM), { gpuUsage: Tr2GpuUsage.RENDER_TARGET });
  const resource = new TriTextureRes();
  resource.SetTexture(value);
  calls.destroyed = false;
  resource.ReleaseResources();
  assert.equal(calls.destroyed, false);
  assert.equal(value.IsValid(), true);
  assert.equal(resource.GetTexture(), null);
  value.Destroy();
  assert.equal(calls.destroyed, true);
});

test("core WebGPU widens RG8 UAV storage and preserves the other format conversions", async () =>
{
  const { al, calls } = composed();
  for (const [format, expected] of [
    [PixelFormat.PIXEL_FORMAT_R8G8_UNORM, "rgba8unorm"],
    [PixelFormat.PIXEL_FORMAT_R8_UNORM, "rgba16float"],
    [PixelFormat.PIXEL_FORMAT_R8G8_SNORM, "rgba16float"],
    [PixelFormat.PIXEL_FORMAT_R8G8_UINT, "rgba16float"],
    [PixelFormat.PIXEL_FORMAT_R8G8_SINT, "rgba16float"]
  ])
  {
    const desc = Tr2BitmapDimensions.create__TypeFormatWidthHeightDepthMipCount(TextureType.TEX_TYPE_3D, format, 4, 5, 6, 1);
    const texture = new CjsWebgpuTextureAL();
    assert.equal(texture.Create(desc, new Tr2MsaaDesc(), Tr2GpuUsage.SHADER_RESOURCE | Tr2GpuUsage.UNORDERED_ACCESS, Tr2CpuUsage.NONE, null, al), ALResult.S_OK);
    assert.equal(texture.GetDesc().GetFormat(), format);
    assert.equal(texture.GetDeviceFormat(), expected);
    assert.equal(calls.textures.at(-1).dimension, "3d");
    assert.equal(texture.GetDeviceStorageView("3d", 0).textureFormat, expected);
    texture.Destroy();
  }
});


test("native R8 volumes reach writeTexture without an estimated staging-buffer limit", async () =>
{
  const { al, calls } = composed();
  const device = al.GetWebgpu().GetDevice();
  device.limits.maxBufferSize = 4096;
  const bitmap = new HostBitmap();
  bitmap.CreateVolume(19, 9, 2, 1, PixelFormat.PIXEL_FORMAT_R8_UNORM);
  const { desc, initialData } = DescribeBitmap(bitmap);
  assert.equal(initialData[0].sysMem.byteLength, 342, "one R8 byte per voxel, no RGBA expansion");
  assert.equal(new CjsWebgpuTextureAL().Create(desc, new Tr2MsaaDesc(), Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.NONE, initialData, al), ALResult.S_OK);
  assert.equal(calls.textures.at(-1).format, "r8unorm");
  assert.equal(calls.writes.length, 1);
  assert.equal(calls.writes[0].bytes, 342);
  assert.deepEqual(calls.writes[0].size, { width: 19, height: 9, depthOrArrayLayers: 2 });
});

test("BC DDS content without enabled BC support fails explicitly before texture creation", async () =>
{
  const { al, calls } = composed();
  al.GetWebgpu().GetDevice().features.clear();
  assert.throws(() => new CjsWebgpuTextureAL().Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(8, 8, 2, PixelFormat.PIXEL_FORMAT_BC1_UNORM), new Tr2MsaaDesc(), Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.NONE, bc1Mips(), al), /requires texture-compression-bc/);
  assert.equal(calls.textures.length, 0);
});


test("texture factory unregisters failed BC and throwing writeTexture implementations", async () =>
{
  const { al } = composed();
  const device = al.GetWebgpu().GetDevice();
  const count = Tr2BaseDeviceResourceAL.GetResourceCount();
  device.features.clear();
  assert.throws(() => al.CreateTexture(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(8, 8, 2, PixelFormat.PIXEL_FORMAT_BC1_UNORM), { gpuUsage: Tr2GpuUsage.SHADER_RESOURCE, initialData: bc1Mips() }), /requires texture-compression-bc/);
  assert.equal(Tr2BaseDeviceResourceAL.GetResourceCount(), count);
  device.limits.maxBufferSize = 4096;
  const bitmap = new HostBitmap();
  bitmap.CreateVolume(19, 9, 2, 1, PixelFormat.PIXEL_FORMAT_R8_UNORM);
  const { desc, initialData } = DescribeBitmap(bitmap);
  const uploadError = new Error("writeTexture failed");
  device.queue.writeTexture = () => { throw uploadError; };
  assert.throws(() => al.CreateTexture(desc, { gpuUsage: Tr2GpuUsage.SHADER_RESOURCE, initialData }), error => error === uploadError);
  assert.equal(Tr2BaseDeviceResourceAL.GetResourceCount(), count);
});

test("float32 sampled views require the active filtering feature, including cached depth copies", async () =>
{
  const { al, calls } = composed();
  const device = al.GetWebgpu().GetDevice();
  for (const format of [ PixelFormat.PIXEL_FORMAT_R32_FLOAT, PixelFormat.PIXEL_FORMAT_R32G32_FLOAT,
    PixelFormat.PIXEL_FORMAT_R32G32B32A32_FLOAT, PixelFormat.PIXEL_FORMAT_D32_FLOAT ])
  {
    const texture = new CjsWebgpuTextureAL();
    const gpuUsage = Tr2GpuUsage.SHADER_RESOURCE | (format === PixelFormat.PIXEL_FORMAT_D32_FLOAT ? Tr2GpuUsage.DEPTH_STENCIL : Tr2GpuUsage.RENDER_TARGET);
    assert.equal(texture.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(4, 4, 1, format), new Tr2MsaaDesc(), gpuUsage, Tr2CpuUsage.NONE, null, al), ALResult.S_OK);
    const point = texture.GetDeviceTextureView("2d", 0, "unfilterable-float");
    const viewsBefore = calls.views.length;
    assert.throws(() => texture.GetDeviceTextureView("2d", 0, "float"), /filtered (r32float|rg32float|rgba32float) binding.*requires active float32-filterable.*webgpuFloat32Filterable/);
    assert.equal(calls.views.length, viewsBefore, "rejects even a previously cached view");
    device.features.add("float32-filterable");
    const filtered = texture.GetDeviceTextureView("2d", 0, "float");
    if (format === PixelFormat.PIXEL_FORMAT_D32_FLOAT) assert.equal(filtered.textureFormat, "r32float", "a filtered depth read takes the copy");
    else assert.equal(filtered, point);
    device.features.delete("float32-filterable");
    texture.Destroy();
  }
  const ordinary = new CjsWebgpuTextureAL();
  ordinary.Create(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(4, 4, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM), new Tr2MsaaDesc(), Tr2GpuUsage.SHADER_RESOURCE | Tr2GpuUsage.RENDER_TARGET, Tr2CpuUsage.NONE, null, al);
  assert.ok(ordinary.GetDeviceTextureView("2d", 0, "float"));
  ordinary.Destroy();
});


test("boxed atlas writes upload only their rectangle and preserve adjacent texels", async () =>
{
  const { Tr2TextureSubresource } = await import("../../../npm/dist/trinityal/index.js");
  const { al, calls } = composed();
  const texture = new CjsWebgpuTextureAL();
  const desc = Tr2BitmapDimensions.create__WidthHeightMipCountFormat(32, 16, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM);
  assert.equal(texture.Create(desc, new Tr2MsaaDesc(), Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.WRITE, null, al), ALResult.S_OK);
  calls.writes.length = 0;
  const region = Tr2TextureSubresource.create__MipLevel(0).SetRect(7, 3, 12, 9);
  const mapping = texture.MapForWriting(region, al);
  assert.equal(mapping.result, ALResult.S_OK);
  assert.equal(mapping.pitch, 256);
  assert.equal(mapping.data.byteLength, 1536);
  mapping.data.fill(255);
  assert.equal(texture.UnmapForWriting(al), ALResult.S_OK);
  assert.equal(calls.writes.length, 0);
  assert.equal(calls.copies.length, 1);
  assert.deepEqual(calls.copies[0].destination.origin, { x: 7, y: 3, z: 0 });
  assert.deepEqual(calls.copies[0].size, { width: 5, height: 6, depthOrArrayLayers: 1 });
  assert.equal(calls.copies[0].source.bytesPerRow, 256);
  assert.equal(calls.copies[0].source.rowsPerImage, 6);
  assert.equal(texture.MapForWriting(Tr2TextureSubresource.create__MipLevel(0).SetRect(31, 0, 34, 1), al).result, ALResult.E_INVALIDARG);
});


test("unaligned BC textures retain compressed mip data with Carbon block-rounded allocation", async () =>
{
  for (const size of [ 627, 125, 9 ])
  {
    for (const [ format, gpuFormat, blockBytes ] of [
      [ PixelFormat.PIXEL_FORMAT_BC1_UNORM, "bc1-rgba-unorm", 8 ],
      [ PixelFormat.PIXEL_FORMAT_BC3_UNORM, "bc3-rgba-unorm", 16 ]
    ])
    {
      const { al, calls } = composed();
      const mipCount = Math.floor(Math.log2(size)) + 1;
      const bitmap = new HostBitmap();
      // DDS uses this creation path; ordinary HostBitmap.Create rejects odd BC sizes.
      assert.ok(bitmap.CreateFromBitmapDimensions(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(size, size, mipCount, format)));
      const { desc, initialData } = DescribeBitmap(bitmap);
      const uploaded = [];
      const device = al.GetWebgpu().GetDevice();
      const write = device.queue.writeTexture;
      device.queue.writeTexture = (destination, data, layout, extent) =>
      {
        uploaded.push(data);
        write(destination, data, layout, extent);
      };
      const texture = new CjsWebgpuTextureAL();
      assert.equal(texture.Create(desc, new Tr2MsaaDesc(), Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.NONE, initialData, al), ALResult.S_OK);
      const allocation = calls.textures[0];
      const rounded = Math.ceil(size / 4) * 4;
      assert.equal(allocation.format, gpuFormat);
      assert.deepEqual(allocation.size, { width: rounded, height: rounded, depthOrArrayLayers: 1 });
      assert.equal(allocation.mipLevelCount, mipCount);
      assert.equal(calls.writes.length, mipCount);
      for (let mip = 0; mip < mipCount; ++mip)
      {
        const blocks = Math.ceil(Math.max(1, size >> mip) / 4);
        const physicalExtent = Math.ceil(Math.max(1, rounded >> mip) / 4) * 4;
        const upload = calls.writes[mip];
        assert.equal(upload.destination.mipLevel, mip);
        assert.deepEqual(upload.size, { width: blocks * 4, height: blocks * 4, depthOrArrayLayers: 1 });
        assert.ok(upload.size.width <= physicalExtent, "source blocks fit the padded GPU mip");
        assert.equal(upload.layout.bytesPerRow, blocks * blockBytes);
        assert.equal(initialData[mip].sysMemSlicePitch, blocks * blocks * blockBytes);
        assert.equal(upload.layout.rowsPerImage, blocks);
        assert.ok(upload.bytes >= blocks * blocks * blockBytes, "pointer-style mip view contains all requested blocks");
        assert.equal(uploaded[mip], initialData[mip].sysMem, "original compressed bytes, no conversion or copy");
      }
      texture.Destroy();
    }
  }
});
