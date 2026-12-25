import { Tr2DeviceResourceAL } from "../Tr2DeviceResourceAL/index.js";
// Source: trinity/trinityal/include/Tr2TextureAL.h
//   trinity/trinityal/metal/Tr2TextureALMetal.mm
//   trinity/trinityal/stub/Tr2TextureALStub.cpp
//
// A `Tr2TextureAL` holding a real `GPUTexture`.
//
// BITMAPS ARRIVE WITH DATA; browser video updates existing storage. Carbon's texture resource creates
// its texture from the decoded bitmap with one `Tr2SubresourceData` per
// (mip, layer), indexed `mip + layer * mipCount`
// (`Tr2ImageIOHelpers.cpp:104-128`), and Metal uploads them one
// `replaceRegion` per (slice, mip) (`Tr2TextureALMetal.mm:140-268`). This does
// the same with one `writeTexture` per subresource.
//
// THE sRGB VIEW IS A FORMAT-REINTERPRETING VIEW, as Metal's is: `MetalContext.mm:342-357`
// makes `newTextureViewWithPixelFormat:` of the sRGB sibling for RGBA8, BGRA8,
// BC1, BC2, BC3 and BC7, and `GetSRGBViewMetalTexture()` is what a
// `COLOR_SPACE_SRGB` SRV binds. WebGPU needs the sibling declared in
// `viewFormats` at creation, so it is.
//
// FIELDS ARE PUBLIC AND CARBON-NAMED, for the reason recorded on `CjsWebgpuShaderAL`.
import { meta } from "#schema";
import { Tr2ALMemoryType } from "#consts/graphics";
import { WebgpuLightAveraging } from "#consts/render-context";
import { ALResult, CopyRegion, Crop, Tr2MsaaDesc, Tr2TextureSubresource } from "#trinityal";
import { PixelFormat, TextureType, Tr2CpuUsage, Tr2GpuUsage, HasFlag, IsWritable } from "#consts/render-context";
import { RenderContextALOf } from "../renderContextAL.js";
import { ForgetBindingResource } from "./core/bindingIndex.js";

import { CjsWebgpuVideoColorSampler } from "./CjsWebgpuVideoColorSampler.js";
import { Tr2ReadbackALWebgpu } from "./Tr2ReadbackALWebgpu.js";
import { IsCompressedFormat, GetBytesPerPixel } from "#consts/render-context";
import { Tr2MemoryCounterAL } from "../Tr2MemoryCounterAL.js";
import { BitmapDimensions as Tr2BitmapDimensions } from "#imageio";
import { CjsWebgpuDevice, g_ccpStatistics_bufferBytesWritten, g_ccpStatistics_textureBytesWritten } from "./CjsWebgpuDevice.js";

const NO_HEAP_INDEX = 0xffffffff;

/**
 * Each view of a depth texture's r32float shadow, mapped to the texture it
 * shadows. A bind group holding one of these reads the shadow, so the work
 * queue refreshes the shadow before that bind group's draw or dispatch
 * (`CjsWebgpuWorkQueue._RefreshDepthShadows`). Ours: D3D and Metal sample
 * depth through a view and have no shadow to keep current.
 *
 * @type {WeakMap<GPUTextureView, CjsWebgpuTextureAL>}
 */
export const DEPTH_SHADOW_VIEWS = new WeakMap();

/** The 32-bit float formats a filtered read needs `float32-filterable` for. */
const FLOAT32_FORMATS = new Set([ "r32float", "rg32float", "rgba32float" ]);

// The view cache's keys, `dimension:srgb|linear[:depth]`, made once per dimension: index 1 is sRGB, 2 depth.
const VIEW_KEYS = new Map();

/**
 * A view's cache key.
 *
 * @param {string} viewDimension The view dimension.
 * @param {boolean} srgb Whether the view reads its sRGB format.
 * @param {boolean} depth Whether the view is depth-only.
 * @returns {string} The key.
 */
function ViewKey(viewDimension, srgb, depth)
{
  let keys = VIEW_KEYS.get(viewDimension);
  if (keys === undefined)
  {
    keys = [ `${viewDimension}:linear`, `${viewDimension}:srgb`, `${viewDimension}:linear:depth`, `${viewDimension}:srgb:depth` ];
    VIEW_KEYS.set(viewDimension, keys);
  }
  return keys[(srgb ? 1 : 0) + (depth ? 2 : 0)];
}

/** Each `GPUTextureViewDimension`'s index into a texture's `_sampledViews` and `_storageViews`. */
const VIEW_DIMENSION_INDEX = Object.freeze({ "1d": 0, "2d": 1, "2d-array": 2, "cube": 3, "cube-array": 4, "3d": 5 });

/** Carbon texture type to WebGPU's view dimension for the texture as a whole. */
const VIEW_DIMENSION_OF_TYPE = Object.freeze({
  [TextureType.TEX_TYPE_2D]: "2d",
  [TextureType.TEX_TYPE_CUBE]: "cube",
  [TextureType.TEX_TYPE_3D]: "3d"
});

/**
 * Whether a GPUTexture can give a view of this dimension: a cube needs six
 * square layers, as a cube view takes them all (a cube array a multiple of
 * six), 3d a 3d texture, and the
 * 2d kinds a 2d one (WebGPU's createView validation).
 *
 * @param {object} texture A `GPUTexture`.
 * @param {string} viewDimension A `GPUTextureViewDimension`.
 * @returns {boolean} Whether the view is valid.
 */
function CanView(texture, viewDimension)
{
  if (viewDimension === "3d") return texture.dimension === "3d";
  if (texture.dimension !== "2d") return false;
  if (viewDimension === "cube") return texture.width === texture.height && texture.depthOrArrayLayers === 6;
  if (viewDimension === "cube-array") return texture.width === texture.height && texture.depthOrArrayLayers % 6 === 0;
  return true;
}

/**
 * The formats core WebGPU accepts with STORAGE_BINDING (the WebGPU spec's
 * texture format capabilities table). D3D lets far more formats be UAVs.
 */
const STORAGE_FORMATS = new Set([
  "rgba8unorm", "rgba8snorm", "rgba8uint", "rgba8sint",
  "rgba16uint", "rgba16sint", "rgba16float",
  "r32uint", "r32sint", "r32float",
  "rg32uint", "rg32sint", "rg32float",
  "rgba32uint", "rgba32sint", "rgba32float"
]);

/**
 * The format a UAV texture is created in when WebGPU cannot store to the one
 * Carbon asked for. An sRGB format takes its linear sibling (same bytes; the
 * sRGB format stays a sampling view). RG8 widens to its four-channel
 * 8-bit equivalent: core WebGPU has no rg8unorm storage format.
 * This changes physical storage only, preserving Carbon's description and
 * normalized precision, without requiring optional features. Anything else
 * takes rgba16float, the
 * substitute Carbon's own DX12 path chooses for a non-UAV-compatible target
 * (Tr2ReflectionProbe.cpp:235-236).
 *
 * @param {string} format The requested `GPUTextureFormat`.
 * @returns {string} A storage-capable format.
 */
function StorageFormatFor(format)
{
  if (STORAGE_FORMATS.has(format)) return format;
  const linear = format.replace(/-srgb$/u, "");
  if (STORAGE_FORMATS.has(linear)) return linear;
  if (linear === "rg8unorm") return "rgba8unorm";
  return "rgba16float";
}

/**
 * A row pitch rounded up to 256 bytes, the multiple WebGPU's buffer-texture copies require of `bytesPerRow`.
 *
 * @param {number} pitch Bytes per row.
 * @returns {number} The aligned pitch.
 */
function CopyPitch(pitch)
{
  return Math.ceil(pitch / 256) * 256;
}

/**
 * Copies one subresource of a `GPUTexture` into a new mappable buffer through the work queue, for `CreateReadback`:
 * a texture's and the canvas back buffer's. Rows are padded to WebGPU's 256-byte alignment. The copy is encoded here,
 * before anything awaits, so a canvas texture is read in the frame it belongs to.
 *
 * @param {GPUTexture} texture The texture.
 * @param {object} desc Its bitmap dimensions.
 * @param {Tr2TextureSubresource} region One subresource, valid for `desc`.
 * @param {object} al The render context AL the copy is issued on.
 * @param {CjsWebgpuDevice} webgpu The device.
 * @returns {Tr2ReadbackALWebgpu} The readback, to be mapped.
 */
export function CreateTextureReadback(texture, desc, region, al, webgpu)
{
  const mip = region.startMipLevel;
  const box = region.HasBox() ? region.box : null;
  const width = box ? box.right - box.left : desc.GetMipWidth(mip);
  const height = box ? box.bottom - box.top : desc.GetMipHeight(mip);
  const rowPitch = CopyPitch(width * GetBytesPerPixel(desc.GetFormat()));
  const device = webgpu.GetDevice();
  const usage = webgpu.GetBufferUsage();
  const buffer = device.createBuffer({ label: "Tr2ReadbackAL", size: rowPitch * height, usage: usage.MAP_READ | usage.COPY_DST });
  try
  {
    al.GetWorkQueue().CopyTextureToMTLBuffer(texture, buffer, rowPitch, rowPitch * height,
      { x: box ? box.left : 0, y: box ? box.top : 0, z: region.startFace },
      { width, height, depthOrArrayLayers: 1 }, mip, false, device);
    return new Tr2ReadbackALWebgpu(buffer, rowPitch, al);
  }
  catch (error)
  {
    al.ReleaseLater(() => buffer.destroy());
    throw error;
  }
}

/**
 * A `Tr2TextureAL` backed by a WebGPU `GPUTexture`, created with all of its data.
 *
 * Carbon: Tr2TextureAL (trinity/trinityal/include/Tr2TextureAL.h:45)
 */
export class CjsWebgpuTextureAL extends Tr2DeviceResourceAL
{
  /**
   * Carbon m_memory (Tr2TextureALDx11.h:128): this texture's bytes on the GPU memory
   * counters, every mip of every slice per sample, set when it is created and
   * taken back when it is released.
   *
   * @type {Tr2MemoryCounterAL}
   */
  _memory = new Tr2MemoryCounterAL();

  /** m_desc, a `Tr2BitmapDimensions`: all zero until Create and after Destroy (Tr2TextureALMetal.mm:408). */
  _desc = new Tr2BitmapDimensions();

  /** The texture's multisample description. */
  _msaa = new Tr2MsaaDesc();

  /** The texture's Tr2GpuUsage flags. */
  _gpuUsage = Tr2GpuUsage.NONE;

  /** The texture's Tr2CpuUsage flags; READ allows a readback. */
  _cpuUsage = Tr2CpuUsage.NONE;

  /** The `GPUTexture`, or null before Create. */
  _texture = null;

  /** Whether the texture is a float stand-in for a UNORM format (CjsWebgpuUtils.IsUnormSubstitute). */
  _unormSubstitute = false;

  /**
   * Whether a pipeline rendering to this texture must store as UNORM does.
   *
   * @returns {boolean} True for a float stand-in for a 16-bit UNORM format.
   */
  IsUnormSubstitute()
  {
    return this._unormSubstitute;
  }

  /** The `GPUTextureFormat` it was created with. */
  _format = null;

  /** The sRGB sibling format, when the format has one and a view of it exists. */
  _srgbFormat = null;

  /** Whether `_format` is one of the 32-bit float formats a filtered read needs `float32-filterable` for. */
  _float32Format = false;

  /** Views by `dimension:colorSpace`, made on first request. */
  _views = new Map();

  /**
   * The views GetDeviceTextureView made, four per view dimension (`VIEW_DIMENSION_INDEX * 4`, plus 1 for sRGB and
   * 2 for depth-only); each is in `_views` too.
   */
  _sampledViews = new Array(6 * 4).fill(null); // alloc: one slot per sampled view, emptied by _Reset

  /** The views GetDeviceStorageView made, by view dimension (`VIEW_DIMENSION_INDEX`) and then mip; each is in `_views` too. */
  _storageViews = [ [], [], [], [], [], [] ]; // alloc: one list per view dimension, replaced by _Reset

  /** The WebGPU device holder the texture was created on. */
  _webgpu = null;

  /** Context owning command submission for this platform storage. */
  _al = null;

  /** The texture's name, used as the WebGPU label. */
  _name = "";

  /**
   * The device generation a video frame was last uploaded under, or null when
   * the texture has never held a video frame. Ours.
   * @type {number|null}
   */
  _videoGeneration = null;

  /**
   * The GPU average-colour sampler, made on the first RequestAverageColor.
   * Ours.
   * @type {CjsWebgpuVideoColorSampler|null}
   */
  _videoSampler = null;

  /**
   * Creates the texture and uploads its initial data.
   *
   * @adapted core WebGPU lacks rg8unorm storage, so StorageFormatFor widens
   *   that UAV format to rgba8unorm, retaining its 8-bit normalized precision.
   *   The Carbon description stays unchanged; that adaptation needs no optional
   *   feature. Native BC DDS uploads require enabled BC features; unsupported
   *   content throws because this path has no decoded fallback.
   * @param {object} desc A `Tr2BitmapDimensions`.
   * @param {Tr2MsaaDesc} msaa Multisample description.
   * @param {number} gpuUsage A `Tr2GpuUsage` bit set.
   * @param {number} cpuUsage A `Tr2CpuUsage` bit set.
   * @param {Tr2SubresourceData[]|null} initialData Initial subresource data,
   *   indexed `mip + layer * mipCount`, as Carbon's is.
   * @param {object} renderContext The render context, Trinity's or the AL.
   * @returns {number} An `ALResult` value.
   */
  Create(desc, msaa, gpuUsage, cpuUsage, initialData, renderContext)
  {
    this._Reset();

    const al = RenderContextALOf(renderContext);

    if (!al.IsValid()) return ALResult.E_FAIL;
    if (!desc || desc.GetWidth() === 0 || desc.GetHeight() === 0) return ALResult.E_INVALIDARG;
    if (msaa.samples > 1) return ALResult.E_INVALIDARG;

    const type = desc.GetType();
    const dimension = VIEW_DIMENSION_OF_TYPE[type];

    if (!dimension) return ALResult.E_INVALIDARG;
    if (type === TextureType.TEX_TYPE_CUBE && desc.GetArraySize() % 6 !== 0) return ALResult.E_INVALIDARG;

    // Carbon's own rule (the stub's last check): a texture nothing can ever
    // write that arrives with no pixels samples black forever. Refused.
    // IsWritable counts a copy destination too (stub cpp:84): the distortion
    // pass's back-buffer copy is COPY_DESTINATION | SHADER_RESOURCE, no data.
    if (!IsWritable(gpuUsage) && !HasFlag(cpuUsage, Tr2CpuUsage.WRITE) && !initialData) return ALResult.E_INVALIDARG;

    const requestedFormat = al._utils.GetGPUTextureFormat(desc.GetFormat());

    if (!requestedFormat) return ALResult.E_INVALIDARG;

    // A UAV texture is created in a format WebGPU can store to. Only a
    // same-bytes sibling keeps initial data valid; pixels laid out for the
    // requested format cannot be uploaded into rgba16float, so that pairing
    // is refused rather than uploaded wrong.
    const format = HasFlag(gpuUsage, Tr2GpuUsage.UNORDERED_ACCESS) ? StorageFormatFor(requestedFormat) : requestedFormat;
    const sameBytes = format === requestedFormat || format === requestedFormat.replace(/-srgb$/u, "");

    if (initialData && !sameBytes) return ALResult.E_INVALIDARG;

    const webgpu = al.GetWebgpu();
    if (!webgpu) return ALResult.E_INVALIDCALL;
    if (!webgpu.IsReady()) return ALResult.E_DEVICELOST;

    const device = webgpu.GetDevice();

    // A size past the device's limit is refused here: createTexture would make
    // an invalid texture, and every command buffer using it would fail to
    // submit. Carbon's cascaded shadow atlas is 16384 wide at its default
    // 2048 cell (Tr2ShadowMap.h:14, eight cells a row).
    const maxDimension = type === TextureType.TEX_TYPE_3D ? device.limits.maxTextureDimension3D : device.limits.maxTextureDimension2D;

    // Carbon's TriTextureRes::CreateDescription (Resources/TriTextureRes.cpp)
    // allocates compressed textures using GetMipWidth/Height, rounded to whole
    // blocks. Apply that sizing here too: WebGPU rejects an unaligned base
    // extent. Keep m_desc's source dimensions for the existing mip pitches and
    // uploads; this pads the allocation without decoding or resampling pixels.
    const width = desc.GetMipWidth(0);
    const height = desc.GetMipHeight(0);

    if (width > maxDimension || height > maxDimension) return ALResult.E_INVALIDARG;

    // Native BC DDS textures require BC sampling; BC3 sun and aquapuff cloud
    // volumes additionally require sliced-3d. No decoded fallback is installed
    // here, so unsupported authored content must fail rather than sample a dummy.
    if (format.startsWith("bc"))
    {
      const feature = !device.features.has("texture-compression-bc") ? "texture-compression-bc"
        : type === TextureType.TEX_TYPE_3D && !device.features.has("texture-compression-bc-sliced-3d")
          ? "texture-compression-bc-sliced-3d" : null;
      if (feature) throw new Error(`WebGPU texture requires ${feature}; enable its WebGPU setting on the next device or provide a supported texture`);
    }
    const usageFlags = webgpu.GetTextureUsage();
    const srgbFormat = requestedFormat !== format && requestedFormat.endsWith("-srgb")
      ? requestedFormat
      : al._utils.GetSRGBViewFormat(format);
    const mipCount = Math.max(1, desc.GetTrueMipCount());
    const layers = type === TextureType.TEX_TYPE_3D ? Math.max(1, desc.GetDepth()) : Math.max(1, desc.GetArraySize());
    let usage = usageFlags.TEXTURE_BINDING | usageFlags.COPY_DST;

    if (HasFlag(gpuUsage, Tr2GpuUsage.RENDER_TARGET) || HasFlag(gpuUsage, Tr2GpuUsage.DEPTH_STENCIL))
    {
      usage |= usageFlags.RENDER_ATTACHMENT ?? 0;
    }

    // An unordered-access texture is written through a storage binding;
    // D3D's UAV is WebGPU's STORAGE_BINDING, where the format allows one.
    if (HasFlag(gpuUsage, Tr2GpuUsage.UNORDERED_ACCESS)) usage |= usageFlags.STORAGE_BINDING ?? 0;

    // A texture something renders or computes into is also a copy source, as
    // D3D resources are without a flag: CopySubresourceRegion reads it.
    if (HasFlag(gpuUsage, Tr2GpuUsage.RENDER_TARGET) || HasFlag(gpuUsage, Tr2GpuUsage.UNORDERED_ACCESS))
    {
      usage |= usageFlags.COPY_SRC ?? 0;
    }

    // A sampled depth texture may be read through a float copy (see _depthShadow).
    this._sampledDepth = format === "depth32float" && HasFlag(gpuUsage, Tr2GpuUsage.DEPTH_STENCIL)
      && HasFlag(gpuUsage, Tr2GpuUsage.SHADER_RESOURCE);

    if (this._sampledDepth) usage |= usageFlags.COPY_SRC ?? 0;

    this._texture = device.createTexture({
      label: this._name || "Tr2TextureAL",
      size: { width, height, depthOrArrayLayers: layers },
      mipLevelCount: mipCount,
      sampleCount: 1,
      dimension: type === TextureType.TEX_TYPE_3D ? "3d" : "2d",
      format,
      usage,
      ...(srgbFormat ? { viewFormats: [ srgbFormat ] } : {})
    });
    this._format = format;
    this._float32Format = FLOAT32_FORMATS.has(format);
    this._srgbFormat = srgbFormat;
    this._unormSubstitute = al._utils.IsUnormSubstitute(desc.GetFormat());
    this._desc = desc;
    this._msaa = msaa;
    this._gpuUsage = gpuUsage;
    this._cpuUsage = cpuUsage;
    this._webgpu = webgpu;
    this._videoGeneration = null;
    this._al = al;

    // A substitute format's data is converted as it uploads (16-bit unorm to
    // half floats; CjsWebgpuUtils.UPLOAD_CONVERSIONS).
    if (initialData)
    {
      try
      {
        this._Upload(initialData, mipCount, type, al._utils.GetUploadConversion(desc.GetFormat()));
      }
      catch (error)
      {
        this._Reset();
        throw error;
      }
    }

    // Carbon Tr2TextureALDx11.cpp:539: the description and multisampling.
    this._memory.Set__Bitmap(Tr2MemoryCounterAL.MemoryType.TEXTURE, desc, msaa);
    return ALResult.S_OK;
  }

  /** Whether this is a depth texture shaders may read. */
  _sampledDepth = false;

  /**
   * The r32float copy a sampled depth texture is read through, or null until a read needs it.
   *
   * D3D creates Carbon's sampled depth as R32_TYPELESS, with the depth view in
   * D32_FLOAT and the shader view in R32_FLOAT, so a shader samples depth as an
   * ordinary float texture through any sampler. WebGPU binds depth32float only
   * as "depth" or "unfilterable-float", and the translated shaders declare
   * `texture_2d<f32>` in a filterable slot: the GPU refused the bind group.
   * No view can reinterpret depth32float as r32float and a texture-to-texture
   * copy needs matching formats, so the depth goes through a buffer:
   * `EncodeDepthShadowCopy` copies depth into it and on into this texture,
   * which is what the shader view returns. The work queue encodes that copy
   * just before a draw or dispatch binds the shadow, and only when the depth
   * has been written since the last copy (`CjsWebgpuWorkQueue._RefreshDepthShadows`).
   *
   * An unfiltered read needs none of this: it takes the depth itself (GetDeviceTextureView).
   */
  _depthShadow = null;

  /**
   * Makes the float shadow and the row-aligned buffer the copy passes through.
   *
   * The shadow is an r32float texture the size of mip zero; the buffer's rows are padded to 256 bytes.
   */
  _CreateDepthShadow()
  {
    const device = this._webgpu.GetDevice();
    const usageFlags = this._webgpu.GetTextureUsage();
    const width = this._desc.GetWidth();
    const height = this._desc.GetHeight();
    // copyTextureToBuffer rows are 256-byte aligned.
    const bytesPerRow = Math.ceil((width * 4) / 256) * 256;
    const bufferUsage = this._webgpu.GetBufferUsage();

    this._depthShadow = {
      bytesPerRow,
      texture: device.createTexture({
        label: `${this._name || "Tr2TextureAL"} depth shadow`,
        size: { width, height, depthOrArrayLayers: 1 },
        format: "r32float",
        usage: usageFlags.TEXTURE_BINDING | usageFlags.COPY_DST
      }),
      buffer: device.createBuffer({
        label: `${this._name || "Tr2TextureAL"} depth shadow`,
        size: bytesPerRow * height,
        usage: bufferUsage.COPY_SRC | bufferUsage.COPY_DST
      })
    };
  }

  /**
   * Copies the depth into its float shadow, on the frame's command encoder
   * and outside any pass. Nothing for a texture without one.
   *
   * @param {GPUCommandEncoder} commandEncoder The frame's encoder.
   * @returns {boolean} Whether a copy was encoded.
   */
  EncodeDepthShadowCopy(commandEncoder)
  {
    const shadow = this._depthShadow;

    if (!shadow || !commandEncoder) return false;

    const size = { width: this._desc.GetWidth(), height: this._desc.GetHeight(), depthOrArrayLayers: 1 };
    const layout = { offset: 0, bytesPerRow: shadow.bytesPerRow, rowsPerImage: size.height };

    commandEncoder.copyTextureToBuffer({ texture: this._texture, aspect: "depth-only" }, { buffer: shadow.buffer, ...layout }, size);
    commandEncoder.copyBufferToTexture({ buffer: shadow.buffer, ...layout }, { texture: shadow.texture }, size);

    return true;
  }

  /**
   * One `writeTexture` per subresource, Carbon's `mip + layer * mipCount`
   * order, each through `convert` when the format needs one. Carbon likewise
   * stages a whole volume mip (MetalWorkQueue.mm:1145-1161) or all initial
   * subresources (Tr2TextureALDx12.cpp:743-776), without slice-sized chunks.
   * R8 VTA stays one byte per voxel. Dawn's upload rows may be padded to 256
   * bytes; refuse a whole-mip staging footprint beyond the negotiated buffer
   * ceiling before writeTexture can poison subsequent command submissions.
   *
   * @adapted WebGPU uploads a subresource with queue.writeTexture, so each goes up in one call, converted when its format is substituted
   * @param {Tr2SubresourceData[]} initialData Initial subresource data, indexed `mip + layer * mipCount`; a missing entry or one without `sysMem` is skipped.
   * @param {number} mipCount Mips per layer.
   * @param {number} type A `TextureType` value; a 3D texture has one layer and per-mip depth.
   * @param {Function|null} [convert=null] Converts a subresource's bytes before upload, or null to upload them as they are.
   */
  _Upload(initialData, mipCount, type, convert = null)
  {
    const desc = this._desc;
    const queue = this._webgpu.GetDevice().queue;
    const layerCount = type === TextureType.TEX_TYPE_3D ? 1 : Math.max(1, desc.GetArraySize());

    for (let layer = 0; layer < layerCount; layer += 1)
    {
      for (let mip = 0; mip < mipCount; mip += 1)
      {
        const subresource = initialData[mip + layer * mipCount];

        if (!subresource || !subresource.sysMem) continue;

        const bytes = convert ? convert(subresource.sysMem) : subresource.sysMem;
        const pitch = subresource.sysMemPitch;
        const slicePitch = subresource.sysMemSlicePitch || bytes.byteLength;
        const depth = type === TextureType.TEX_TYPE_3D ? Math.max(1, desc.GetMipDepth(mip)) : 1;

        // writeTexture owns upload validation; we do not allocate a staging buffer here.
        queue.writeTexture(
          { texture: this._texture, mipLevel: mip, origin: { x: 0, y: 0, z: layer } },
          bytes,
          { offset: 0, bytesPerRow: pitch, rowsPerImage: pitch ? Math.max(1, Math.floor(slicePitch / pitch)) : undefined },
          { width: desc.GetMipWidth(mip), height: desc.GetMipHeight(mip), depthOrArrayLayers: depth }
        );
        g_ccpStatistics_textureBytesWritten.Add(bytes.byteLength);
      }
    }
  }

  /**
   * The view a committed SRV binds: linear or sRGB, in the layout's dimension.
   *
   * Metal's `GetMetalTexture()` / `GetSRGBViewMetalTexture()`
   * (`Tr2TextureALMetal.h:49-54`), with the dimension added because a WebGPU
   * view must name it and a cube texture is legitimately bound as a 2d-array.
   * The optional layout sample type validates WebGPU's float32 filtering
   * capability before Commit can publish a view to a bind group.
   * Carbon's R32_FLOAT shader view and authored sampler remain unchanged.
   *
   * @adapted WebGPU's view-usage rule: a view inherits its texture's usage, and an -srgb format cannot be a storage
   *   binding, so the sRGB view of a texture written through one names TEXTURE_BINDING alone.
   * @param {string} [viewDimension] A `GPUTextureViewDimension`; the texture type's own when omitted.
   * @param {number} [colorSpace] A `Tr2ColorSpace`; non-zero means sRGB.
   * @param {string} [sampleType] The consuming layout's `GPUTextureSampleType`.
   * @param {boolean} [attached] Whether this is the depth the next pass has attached.
   * @returns {object|null} A `GPUTextureView`, or null before Create.
   */
  GetDeviceTextureView(viewDimension, colorSpace = 0, sampleType, attached = false)
  {
    if (!this._texture) return null;
    if (viewDimension === undefined) viewDimension = VIEW_DIMENSION_OF_TYPE[this._desc.GetType()] ?? "2d";

    // A translated filtered read uses Carbon's R32_FLOAT view, which is the
    // float copy. A depth comparison takes the depth itself, and so does an
    // unfiltered read, unless the depth is attached: a pass cannot read what
    // it may write.
    const direct = sampleType === "depth" || (sampleType === "unfilterable-float" && !attached);
    const useShadow = this._sampledDepth && !direct;
    const useDepth = sampleType === "depth" || (this._sampledDepth && direct);
    const srgb = colorSpace !== 0 && this._srgbFormat !== null;
    const slot = VIEW_DIMENSION_INDEX[viewDimension] * 4 + (srgb ? 1 : 0) + (useDepth ? 2 : 0);
    let view = this._sampledViews[slot] ?? null;

    // A view this texture cannot give (a cube of a 2D texture: content binds
    // deathless_hangar_scene_02a_ref.dds, a 2D DXT5, as a scene cube map) is
    // null, so the set binds the dummy. D3D11 fails that SRV the same way and
    // the slot reads zero; an invalid WebGPU view would void the whole pass.
    // The check reads GPUTexture attributes, each a call into the browser, so
    // it runs only before a view is made; `_Reset` empties the cache with the texture.
    if (!view && !CanView(this._texture, viewDimension)) return null;

    if (useShadow && !this._depthShadow) this._CreateDepthShadow();
    const source = useShadow ? this._depthShadow.texture : this._texture;
    const format = useShadow ? "r32float" : this._format;
    // The shadow's r32float is a 32-bit float format; `_float32Format` answers FLOAT32_FORMATS for the texture's own.
    if (sampleType === "float" && (useShadow || this._float32Format)
      && !this._webgpu.GetDevice().features.has("float32-filterable"))
    {
      throw new Error(`WebGPU filtered ${format} binding for "${this._name || "Tr2TextureAL"}" requires active float32-filterable. Enable webgpuFloat32Filterable before creating the next WebGPU device, subject to adapter support.`);
    }

    if (!view)
    {
      const key = ViewKey(viewDimension, srgb, useDepth);
      view = source.createView({
        label: `${this._name || "Tr2TextureAL"} ${key}`,
        dimension: viewDimension,
        ...(useDepth ? { aspect: "depth-only" } : {}),
        ...(srgb ? { format: this._srgbFormat } : {}),
        ...(srgb && HasFlag(this._gpuUsage, Tr2GpuUsage.UNORDERED_ACCESS) ? { usage: this._webgpu.GetTextureUsage().TEXTURE_BINDING } : {})
      });
      this._sampledViews[slot] = view;
      this._views.set(key, view);
      if (useShadow) DEPTH_SHADOW_VIEWS.set(view, this);
    }

    return view;
  }

  /**
   * The view a storage (UAV) binding writes: ONE mip level, every layer.
   *
   * Carbon binds a UAV at a mip (`Tr2ResourceBindings::SetUav`'s
   * `mip`), and a WebGPU storage view must name exactly one. A cube is bound
   * as a 2d-array of its faces, which is how a compute shader writes one.
   *
   * @param {string} viewDimension The binding's `storageTexture.viewDimension`.
   * @param {number} mip The mip level.
   * @returns {GPUTextureView|null} The view, or null before Create or for a texture created without UAV usage.
   */
  GetDeviceStorageView(viewDimension, mip)
  {
    // Only a texture created with UNORDERED_ACCESS carries STORAGE_BINDING.
    if (!this._texture || !HasFlag(this._gpuUsage, Tr2GpuUsage.UNORDERED_ACCESS)) return null;

    const views = this._storageViews[VIEW_DIMENSION_INDEX[viewDimension]];
    let view = views[mip] ?? null;

    if (!view)
    {
      const key = `storage:${viewDimension}:${mip}`;
      view = this._texture.createView({
        label: `${this._name || "Tr2TextureAL"} ${key}`,
        dimension: viewDimension,
        baseMipLevel: mip,
        mipLevelCount: 1
      });
      views[mip] = view;
      this._views.set(key, view);
    }

    return view;
  }

  /**
   * The view a render pass attaches: mip zero of one slice, in the created
   * format. Metal attaches the texture with a `slice` on the pass descriptor
   * (`MetalWorkQueue.mm:2000-2014`); a WebGPU attachment view must name exactly
   * one mip and one layer instead.
   *
   * @param {number} [slice] The array slice or cube face.
   * @returns {GPUTextureView|null} The view, or null before Create.
   */
  GetDeviceRenderTargetView(slice = 0)
  {
    if (!this._texture) return null;

    const key = `attachment:${slice}`;
    let view = this._views.get(key) ?? null;

    if (!view)
    {
      view = this._texture.createView({
        label: `${this._name || "Tr2TextureAL"} ${key}`,
        dimension: "2d",
        baseMipLevel: 0,
        mipLevelCount: 1,
        baseArrayLayer: slice,
        arrayLayerCount: 1
      });
      this._views.set(key, view);
    }

    return view;
  }

  /**
   * The `GPUTextureFormat` the texture was created in. A UAV texture may differ
   * from its Carbon format (see `StorageFormatFor`), so a render pass or
   * pipeline targeting it reads this, not the description's format.
   *
   * @returns {string|null} The format, or null before Create.
   */
  GetDeviceFormat()
  {
    return this._format;
  }

  /**
   * The `GPUTexture`; Metal's `GetMetalTexture` under this backend's name.
   *
   * @returns {GPUTexture|null} The texture, or null before Create.
   */
  GetDeviceTexture()
  {
    return this._texture;
  }

  /**
   * Whether the texture holds a `GPUTexture`.
   *
   * @adapted a lost WebGPU device takes a copied browser frame with it, so a video texture is valid only on the device generation that wrote it
   * @returns {boolean} True when it holds one; a video texture also needs the device ready and on the generation it was made in.
   */
  IsValid()
  {
    return this._texture !== null && (this._videoGeneration == null
      || (this._webgpu.IsReady() && this._videoGeneration === this._webgpu.GetGeneration()));
  }

  /**
   * Shared textures need a native handle WebGPU does not expose; always fails.
   *
   * @implemented
   * @returns {number} `E_FAIL`, always.
   */
  OpenShared()
  {
    return ALResult.E_FAIL;
  }

  /**
   * The `Tr2BitmapDimensions` this texture was created from; all zero before Create and after Destroy, as Metal
   * zeroes m_desc (Tr2TextureALMetal.mm:408).
   *
   * @implemented
   * @returns {object} The description.
   */
  GetDesc()
  {
    return this._desc;
  }

  /**
   * The multisample description; this backend creates single-sampled textures.
   *
   * @implemented
   * @returns {Tr2MsaaDesc} The multisample description.
   */
  GetMsaaDesc()
  {
    return this._msaa;
  }

  /**
   * The `Tr2GpuUsage` flags it was created with.
   *
   * @implemented
   * @returns {number} A `Tr2GpuUsage` bit set.
   */
  GetGpuUsage()
  {
    return this._gpuUsage;
  }

  /**
   * The `Tr2CpuUsage` flags it was created with.
   *
   * @implemented
   * @returns {number} A `Tr2CpuUsage` bit set.
   */
  GetCpuUsage()
  {
    return this._cpuUsage;
  }

  /**
   * Width in texels of mip zero, or zero before Create.
   *
   * @returns {number} Width in texels.
   */
  GetWidth()
  {
    return this._desc.GetWidth();
  }

  /**
   * Height in texels of mip zero, or zero before Create.
   *
   * @returns {number} Height in texels.
   */
  GetHeight()
  {
    return this._desc.GetHeight();
  }

  /**
   * Depth in texels of mip zero, which is one unless the texture is 3D.
   *
   * @returns {number} Depth in texels, or zero before Create.
   */
  GetDepth()
  {
    return this._desc.GetDepth();
  }

  /**
   * The mip count requested at creation, which may be zero for a full chain.
   *
   * @returns {number} The requested mip count, or zero before Create.
   */
  GetMipCount()
  {
    return this._desc.GetMipCount();
  }

  /**
   * The mip count actually created, with a requested zero resolved.
   *
   * @returns {number} The created mip count, or zero before Create.
   */
  GetTrueMipCount()
  {
    return this._desc.GetTrueMipCount();
  }

  /**
   * The Carbon `PixelFormat`, or `PIXEL_FORMAT_UNKNOWN` before Create.
   *
   * @returns {number} A `PixelFormat` value.
   */
  GetFormat()
  {
    return this._desc.GetFormat();
  }

  /**
   * The Carbon `TextureType`, or `TEX_TYPE_INVALID` before Create.
   *
   * @returns {number} A `TextureType` value.
   */
  GetType()
  {
    return this._desc.GetType();
  }

  /**
   * The layer count, which for a cube counts its six faces.
   *
   * @returns {number} The layer count, or zero before Create.
   */
  GetArraySize()
  {
    return this._desc.GetArraySize();
  }

  /**
   * The byte size of one mip across all layers.
   *
   * @param {number} level The mip level.
   * @returns {number} Its size in bytes, or zero before Create.
   */
  GetMipSize(level)
  {
    return this._desc.GetMipSize(level);
  }

  /**
   * Native texture snapshots use WebGPU staging buffers. The copy is ordered
   * after pending draws; byte rows are padded to WebGPU's 256-byte alignment.
   * Compressed, depth, volume, or physically substituted formats are unsupported.
   *
   * @adapted
   * @param {Tr2TextureSubresource} region One subresource to read back, valid for this texture.
   * @param {object} renderContext A Trinity render context or the AL context to copy through.
   * @returns {Tr2ReadbackALWebgpu|null} The readback, or null when the texture lacks CPU read, is invalid, or the region or format is unsupported.
   */
  CreateReadback(region, renderContext)
  {
    const al = RenderContextALOf(renderContext);
    if (!HasFlag(this._cpuUsage, Tr2CpuUsage.READ) || !this.IsValid() || !al.IsValid()) return null;
    if (!region.IsValidForBitmap(this._desc) || !region.IsSingleSubresource()) return null;
    if (this.GetType() === TextureType.TEX_TYPE_3D || IsCompressedFormat(this.GetFormat())
      || this._format.startsWith("depth") || this._format.startsWith("stencil")
      || al._utils.GetGPUTextureFormat(this.GetFormat()) !== this._format) return null;
    return CreateTextureReadback(this._texture, this._desc, region, al, this._webgpu);
  }

  /**
   * WebGPU cannot block on mapping. The immediate mapping awaits its own copy;
   * the returned bytes are detached from staging storage before it is released.
   *
   * @adapted
   * @param {Tr2TextureSubresource} region One subresource to read.
   * @param {object} renderContext A Trinity render context or the AL context to copy through.
   * @returns {Promise<{result: number, data: Uint8Array|null, pitch: number}>} The mapping, with its own copy of the bytes; `E_INVALIDCALL` when no readback could be made.
   */
  async MapForReading(region, renderContext)
  {
    const readback = this.CreateReadback(region, renderContext);
    if (!readback) return { result: ALResult.E_INVALIDCALL, data: null, pitch: 0 };
    try
    {
      const mapped = await readback.Map(renderContext);
      return { ...mapped, data: mapped.data ? mapped.data.slice() : null };
    }
    finally
    {
      readback.Destroy();
    }
  }

  /**
   * Mapping returns an owned CPU copy, so no backend mapping remains to
   * release; Metal's clears its system-memory layout
   * (`Tr2TextureALMetal.mm:611-623`), which this backend does not keep.
   *
   * @adapted the map hands out its own copy, so there is no mapping or layout to release
   * @param {object} _renderContext The context the map was made against; unused.
   * @returns {void}
   */
  UnmapForReading(_renderContext)
  {
  }

  /** The CPU copy a write mapping hands out; kept between maps for WRITE_OFTEN. */
  _mappedData = null;

  /** The subresource the current write mapping covers, or null when unmapped. */
  _mappedRegion = null;

  /** The row pitch the current write mapping handed out. */
  _mappedPitch = 0;

  /**
   * Carbon m_mtlWriteBuffer (Tr2TextureALMetal.mm:690-695): the GPU buffer write mappings are copied into the texture
   * from, made at the first map.
   *
   * @type {GPUBuffer|null}
   */
  _writeBuffer = null;

  /**
   * Carbon m_mappedRanges: the ranges of the write buffer earlier maps took, with the scene each was recorded in,
   * oldest first.
   *
   * @type {Array<{offset: number, size: number, scene: number}>}
   */
  _mappedRanges = [];

  /** Carbon m_mappedRange: the range the current write mapping takes; size 0 when unmapped. */
  _mappedRange = { offset: 0, size: 0, scene: 0 };

  /**
   * Hands out memory for writing one subresource, Carbon's `MapForWriting` (`Tr2TextureALMetal.mm:625-760`), with
   * the stub's checks (`Tr2TextureALStub.MapForWriting`).
   *
   * As Metal does, each map takes its own range of the write buffer, after the ranges of earlier maps that a draw
   * still to be submitted may read, and the buffer grows by mip 0's size when no range fits. `UnmapForWriting` then
   * copies the range into the texture in order with the draws, so several maps in one frame each reach the draws
   * recorded after them. WebGPU has no CPU-visible GPU memory, so the memory handed out is a CPU copy that
   * `UnmapForWriting` writes into the range. Its rows are 256-byte aligned, as WebGPU's buffer-to-texture copy
   * requires, and the pitch returned says so. The copy starts zeroed, not with the texture's contents, because
   * WebGPU cannot read a texture back synchronously. Compressed boxes are refused, as Metal refuses them.
   *
   * @adapted a CPU copy with 256-byte rows; ranges free by scene, not frame, since WebGPU orders a write after every earlier submit.
   * @param {object} region A `Tr2TextureSubresource`.
   * @param {object} renderContext The render context, Trinity's or the AL.
   * @returns {{result: number, data: Uint8Array|null, pitch: number}} The mapping.
   */
  MapForWriting(region, renderContext)
  {
    if (!HasFlag(this._cpuUsage, Tr2CpuUsage.WRITE)) return { result: ALResult.E_INVALIDCALL, data: null, pitch: 0 };

    const al = RenderContextALOf(renderContext);

    if (!this.IsValid() || !al.IsValid()) return { result: ALResult.E_FAIL, data: null, pitch: 0 };
    if (!region.IsValid() || !region.IsValidForBitmap(this._desc) || !region.IsSingleSubresource() || (region.HasBox() && IsCompressedFormat(this._desc.GetFormat())))
    {
      return { result: ALResult.E_INVALIDARG, data: null, pitch: 0 };
    }

    const mip = region.startMipLevel;
    const box = region.HasBox() ? region.box : null;
    const pitch = CopyPitch(box ? (box.right - box.left) * GetBytesPerPixel(this._desc.GetFormat()) : this._desc.GetMipPitch(mip));
    const rows = box ? box.bottom - box.top : this._desc.GetMipNumRows(mip);
    const depth = box ? box.back - box.front : Math.max(1, this._desc.GetMipDepth(mip));
    const bufferSize = pitch * rows * depth;

    if (bufferSize === 0) return { result: ALResult.E_FAIL, data: null, pitch: 0 };

    const scene = al.GetRecordingSceneNumber();
    const ranges = this._mappedRanges;

    while (ranges.length !== 0 && ranges[0].scene < scene) ranges.shift();

    if (this._writeBuffer === null) this._CreateWriteBuffer(this._MipZeroWriteSize());

    let start = 0;
    if (ranges.length !== 0)
    {
      const head = ranges[0].offset;
      const tail = ranges[ranges.length - 1].offset + ranges[ranges.length - 1].size;

      if (head < tail)
      {
        if (tail + bufferSize <= this._writeBuffer.size) start = tail;
        else if (bufferSize <= head) start = 0;
        else start = this._GrowWriteBuffer();
      }
      else if (tail + bufferSize <= head)
      {
        start = tail;
      }
      else
      {
        start = this._GrowWriteBuffer();
      }
    }

    this._mappedRange.offset = start;
    this._mappedRange.size = bufferSize;
    this._mappedRange.scene = scene;
    ranges.push({ offset: start, size: bufferSize, scene });

    if (this._mappedData === null || this._mappedData.length !== bufferSize) this._mappedData = new Uint8Array(bufferSize);
    this._mappedRegion = region;
    this._mappedPitch = pitch;

    return { result: ALResult.S_OK, data: this._mappedData, pitch };
  }

  /**
   * Mip 0's size in the write buffer, with its rows 256-byte aligned: what Metal sizes the buffer and each growth by
   * (`m_desc.GetMipSize( 0 )`).
   *
   * @returns {number} Bytes.
   */
  _MipZeroWriteSize()
  {
    return CopyPitch(this._desc.GetMipPitch(0)) * this._desc.GetMipNumRows(0) * Math.max(1, this._desc.GetMipDepth(0));
  }

  /**
   * Makes the write buffer and counts it on the texture's memory (`Tr2TextureALMetal.mm:692-694`).
   *
   * @param {number} size Bytes.
   */
  _CreateWriteBuffer(size)
  {
    const usage = this._webgpu.GetBufferUsage();
    this._writeBuffer = this._webgpu.GetDevice().createBuffer({ label: `${this._name || "Tr2TextureAL"} write`, size, usage: usage.COPY_SRC | usage.COPY_DST });
    this._memory.Grow(size);
  }

  /**
   * Replaces the write buffer with one mip 0 larger and forgets the old one's ranges (`Tr2TextureALMetal.mm:715-723`).
   * The old buffer goes once the frame is submitted, since copies already recorded read it.
   *
   * @returns {number} 0, where the next range starts.
   */
  _GrowWriteBuffer()
  {
    const old = this._writeBuffer;

    this._memory.Shrink(old.size);
    this._al.ReleaseLater(() => old.destroy());
    this._CreateWriteBuffer(this._MipZeroWriteSize() + old.size);
    this._mappedRanges.length = 0;

    return 0;
  }

  /**
   * Copies what was written into the texture, Carbon's `UnmapForWriting` (`Tr2TextureALMetal.mm:762-808`): the
   * CPU copy goes into its range of the write buffer, and the work queue records the copy from there into the
   * texture in order with the draws. The CPU copy is kept for the next map only when the texture was created
   * `WRITE_OFTEN`, as the stub keeps its buffer.
   *
   * @adapted writes the CPU copy into the range where Metal marks the range modified; returns an ALResult where Carbon returns void.
   * @param {object} renderContext The render context, Trinity's or the AL.
   * @returns {number} An `ALResult` value.
   */
  UnmapForWriting(renderContext)
  {
    const range = this._mappedRange;

    if (range.size === 0) return ALResult.E_INVALIDCALL;

    const region = this._mappedRegion;
    const mip = region.startMipLevel;
    const box = region.HasBox() ? region.box : null;
    const volume = this._desc.GetType() === TextureType.TEX_TYPE_3D;
    const rows = box ? box.bottom - box.top : this._desc.GetMipNumRows(mip);
    const device = this._webgpu.GetDevice();

    device.queue.writeBuffer(this._writeBuffer, range.offset, this._mappedData, 0, range.size);
    g_ccpStatistics_bufferBytesWritten.Add(range.size);
    RenderContextALOf(renderContext).GetWorkQueue().UploadTexture(
      this._texture,
      this._writeBuffer,
      volume ? 0 : region.startFace,
      mip,
      { x: box ? box.left : 0, y: box ? box.top : 0, z: box ? box.front : 0 },
      { width: box ? box.right - box.left : this._desc.GetMipWidth(mip),
        height: box ? box.bottom - box.top : this._desc.GetMipHeight(mip),
        depthOrArrayLayers: volume ? (box ? box.back - box.front : this._desc.GetMipDepth(mip)) : 1 },
      this._mappedPitch,
      this._mappedPitch * rows,
      range.offset,
      device
    );

    range.size = 0;
    this._mappedRegion = null;
    if (!HasFlag(this._cpuUsage, Tr2CpuUsage.WRITE_OFTEN)) this._mappedData = null;

    return ALResult.S_OK;
  }

  /**
   * Replaces one mip of one slice, Carbon's `UpdateSubresource`.
   *
   * @adapted browser images copy into reusable storage with straight sRGB bytes, leaving transfer functions to shader-resource views.
   * @param {object} region A `Tr2TextureSubresource` naming one mip and slice.
   * @param {ArrayBufferView|HTMLVideoElement} source The texels or browser frame.
   * @param {number} pitch Bytes per row.
   * @param {number} slicePitch Bytes per slice.
   * @param {object} _renderContext The context to write through; unused, the device queue writes.
   * @returns {number} An `ALResult` value.
   */
  UpdateSubresource(region, source, pitch, slicePitch, _renderContext)
  {
    if (!this.IsValid()) return ALResult.E_INVALIDCALL;
    if (!region || !source) return ALResult.E_INVALIDARG;

    const mip = region.startMipLevel ?? 0;
    const layer = region.startFace ?? 0;

    if (!ArrayBuffer.isView(source) && !(source instanceof ArrayBuffer))
    {
      if (!region.IsSingleSubresource() || region.HasBox() || mip !== 0 || layer !== 0
        || this._format !== "rgba8unorm" || !HasFlag(this._gpuUsage, Tr2GpuUsage.RENDER_TARGET)) return ALResult.E_INVALIDARG;
      this._videoGeneration = this._webgpu.GetGeneration();
      this._webgpu.GetDevice().queue.copyExternalImageToTexture(
        { source, flipY: false },
        { texture: this._texture, colorSpace: "srgb", premultipliedAlpha: false },
        { width: this._desc.GetWidth(), height: this._desc.GetHeight(), depthOrArrayLayers: 1 }
      );
      return ALResult.S_OK;
    }
    if (!region.IsValid() || !region.IsValidForBitmap(this._desc) || !region.IsSingleSubresource()) return ALResult.E_INVALIDARG;
    const box = region.HasBox() ? region.box : null;
    if (box && IsCompressedFormat(this._desc.GetFormat())) return ALResult.E_INVALIDARG;
    const volume = this._desc.GetType() === TextureType.TEX_TYPE_3D;
    if (box && !volume && (box.front !== 0 || box.back !== 1)) return ALResult.E_INVALIDARG;
    this._webgpu.GetDevice().queue.writeTexture(
      { texture: this._texture, mipLevel: mip, origin: { x: box ? box.left : 0, y: box ? box.top : 0, z: volume && box ? box.front : layer } },
      source,
      { offset: 0, bytesPerRow: pitch, rowsPerImage: pitch ? Math.max(1, Math.floor((slicePitch || source.byteLength) / pitch)) : undefined },
      { width: box ? box.right - box.left : this._desc.GetMipWidth(mip),
        height: box ? box.bottom - box.top : this._desc.GetMipHeight(mip),
        depthOrArrayLayers: volume ? (box ? box.back - box.front : this._desc.GetMipDepth(mip)) : 1 }
    );
    g_ccpStatistics_textureBytesWritten.Add(source.byteLength);

    return ALResult.S_OK;
  }

  /**
   * Copies a region of another texture into this one, as Metal does
   * (`Tr2TextureALMetal.mm:744-791`): validate, crop both regions against their
   * textures, then one work-queue copy per slice and mip.
   *
   * @implemented
   * @param {Tr2TextureSubresource} destSubresource The region to write.
   * @param {CjsWebgpuTextureAL} source The texture to read.
   * @param {Tr2TextureSubresource} sourceSubresource The region to read.
   * @param {object} renderContext The context whose work queue records it.
   * @returns {number} An `ALResult` value.
   */
  CopySubresourceRegion(destSubresource, source, sourceSubresource, renderContext)
  {
    if (!this.IsValid() || !renderContext.IsValid()) return ALResult.E_INVALIDCALL;
    if (!source.IsValid()) return ALResult.E_INVALIDARG;
    if (!HasFlag(this._cpuUsage, Tr2CpuUsage.WRITE) && !IsWritable(this._gpuUsage)) return ALResult.E_INVALIDCALL;

    // Carbon takes both regions by value and Crop mutates them.
    const src = CopyRegion(sourceSubresource);
    const dst = CopyRegion(destSubresource);

    if (!Crop(src, source._desc, dst, this._desc)) return ALResult.E_FAIL;

    const queue = RenderContextALOf(renderContext).GetWorkQueue();
    const slices = src.endFace - src.startFace;
    const mips = src.endMipLevel - src.startMipLevel;

    for (let slice = 0; slice < slices; ++slice)
    {
      for (let mip = 0; mip < mips; ++mip)
      {
        queue.CopyTextureToTexture(
          source._texture,
          src.startFace + slice,
          src.startMipLevel + mip,
          { x: src.box.left, y: src.box.top, z: src.box.front },
          { width: src.GetWidth(), height: src.GetHeight(), depthOrArrayLayers: src.GetDepth() },
          this._texture,
          dst.startFace + slice,
          dst.startMipLevel + mip,
          { x: dst.box.left, y: dst.box.top, z: dst.box.front }
        );
      }
    }

    return ALResult.S_OK;
  }

  /**
   * Regenerates the mip chain. A render target that is also a shader resource
   * renders it, as Metal's `GenerateMipMaps` does (`Tr2TextureALMetal.mm:918-927`);
   * WebGPU has no generator of its own, so the context's CjsWebgpuMipGenerator
   * stands in for Metal's blit encoder.
   *
   * Fix (Tr2TextureALMetal.mm:918-923; Carbon known defect CE-487): Metal and
   * DX11 (`Tr2TextureALDx11.cpp:1298-1302`) refuse any texture that is not a
   * render target, so the mips of an unordered-access texture, such as CACAO's
   * deinterleaved depth, are never generated. A shader resource with an
   * unordered-access view takes DX12's compute path here instead
   * (`Tr2TextureALDx12.cpp:1255-1297`, its sampler `dx12/Utilities.cpp:1672-1686`).
   *
   * @adapted fixes CE-487 (a shader-resource UAV texture's mips are generated on DX12's compute path)
   * @param {object} renderContext The context whose work queue encodes it.
   * @returns {number} An `ALResult` value.
   */
  GenerateMipMaps(renderContext)
  {
    const renderTarget = HasFlag(this._gpuUsage, Tr2GpuUsage.RENDER_TARGET);
    const unorderedAccess = HasFlag(this._gpuUsage, Tr2GpuUsage.UNORDERED_ACCESS);
    if ((!renderTarget && !unorderedAccess) || !HasFlag(this._gpuUsage, Tr2GpuUsage.SHADER_RESOURCE))
    {
      return ALResult.E_INVALIDCALL;
    }

    const al = RenderContextALOf(renderContext);

    if (renderTarget)
    {
      al.GetWorkQueue().GenerateMipMaps(this._texture, al.GetMipGenerator());
    }
    else
    {
      // DX12's compute path takes only 2D and cube textures (Tr2TextureALDx12.cpp:1269-1272).
      const type = this._desc.GetType();
      if (type !== TextureType.TEX_TYPE_2D && type !== TextureType.TEX_TYPE_CUBE) return ALResult.E_INVALIDCALL;

      al.GetWorkQueue().GenerateMipMapsUnorderedAccess(this._texture, al.GetMipGenerator());
    }

    return ALResult.S_OK;
  }

  /**
   * Resolves into `destination`. With one sample every Carbon backend falls
   * back to a plain copy (`Tr2TextureALMetal.mm:807-812`,
   * `Tr2TextureALDx11.cpp:1183-1186`); this backend has no multisampled
   * textures, so the multisample arm fails.
   *
   * @notImplemented the multisample arm (Tr2TextureALMetal.mm:938-965); Create refuses samples above 1
   * @param {CjsWebgpuTextureAL} destination The texture to resolve into.
   * @param {object} renderContext The context whose work queue records it.
   * @returns {number} An `ALResult` value.
   */
  Resolve(destination, renderContext)
  {
    if (this._msaa.samples <= 1)
    {
      return destination.CopySubresourceRegion(new Tr2TextureSubresource(), this, new Tr2TextureSubresource(), renderContext);
    }

    return ALResult.E_FAIL;
  }

  /**
   * The native shared handle: 0, as Metal's (`Tr2TextureALMetal.mm:968-971`).
   *
   * @implemented
   * @returns {number} 0, always.
   */
  GetSharedHandle()
  {
    return 0;
  }

  /**
   * The descriptor-heap slot, which only the D3D12 backend has.
   *
   * @implemented
   * @returns {number} Carbon's "no index", 0xffffffff.
   */
  GetSrvIndexInHeap()
  {
    return NO_HEAP_INDEX;
  }

  /**
   * The descriptor-heap slot, which only the D3D12 backend has.
   *
   * @implemented
   * @returns {number} Carbon's "no index", 0xffffffff.
   */
  GetUavIndexInHeap()
  {
    return NO_HEAP_INDEX;
  }

  /**
   * Ours: asynchronously average the existing straight encoded video texture
   * with an exact compute reduction (WebgpuLightAveraging.COMPUTE), unless the
   * WebGPU setting is OFF.
   *
   * Fixes CE-235: Carbon converts every video with fixed BT.601 coefficients,
   * applied with Cb and Cr swapped, before averaging; ours averages the texture
   * the browser converted with the video's own colour space.
   *
   * @param {{ webgl2: number, webgpu: number }} modes Each backend's mode; this reads `webgpu`.
   * @param {HTMLVideoElement|null} _video Unused: the texture holds the frame.
   * @returns {Promise<Float32Array|null>|null} The mean RGBA, or null.
   */
  RequestAverageColor(modes, _video)
  {
    if (modes.webgpu !== WebgpuLightAveraging.COMPUTE) return null;
    if (!this.IsValid() || this._videoGeneration == null || this._format !== "rgba8unorm") return null;
    if (!this._videoSampler) this._videoSampler = new CjsWebgpuVideoColorSampler(this._webgpu.GetDevice(), this._texture);
    // Busy is a skipped GPU sample, not a request to start a canvas fallback.
    return this._videoSampler.Request() ?? Promise.resolve(null);
  }

  /**
   * Releases this implementation and unregisters its final owner.
   *
   * @implemented
   */
  Destroy()
  {
    this._Reset();
    super.Destroy();
  }

  /**
   * Retires platform storage after queued commands have been submitted.
   *
   * Takes the texture off the memory counters, drops its video sampler and cached bind groups,
   * queues the texture and depth shadow for release, and clears every created field.
   */
  _Reset()
  {
    // Carbon Tr2BufferALDx11.cpp:185, Tr2TextureALDx11.cpp:833: released storage leaves the counters.
    this._memory.Reset();
    if (this._videoSampler) this._videoSampler.Destruct();
    this._videoSampler = null;
    // Cached bind groups that bind any of this texture's views go with it.
    for (const view of this._views.values()) ForgetBindingResource(view);
    const texture = this._texture;
    const shadow = this._depthShadow;
    if (texture) this._al.ReleaseLater(() => texture.destroy());
    if (shadow) this._al.ReleaseLater(() =>
    {
      shadow.texture.destroy();
      shadow.buffer.destroy();
    });
    // Fix (Tr2TextureALMetal.mm:401-419; Carbon known defect CE-345): Carbon releases m_mtlWriteBuffer but keeps the
    // pointer, so a larger re-create can write past it; ours drops the buffer with the texture (below).
    const writeBuffer = this._writeBuffer;
    if (writeBuffer) this._al.ReleaseLater(() => writeBuffer.destroy());
    this._texture = null;
    this._depthShadow = null;
    this._views = new Map();
    this._sampledViews.fill(null);
    this._storageViews = [ [], [], [], [], [], [] ]; // alloc: once per release of the texture
    this._mappedData = null;
    this._mappedRegion = null;
    this._writeBuffer = null;
    this._mappedRanges.length = 0;
    this._mappedRange.size = 0;
    this._desc = new Tr2BitmapDimensions();
    this._format = null;
    this._float32Format = false;
    this._srgbFormat = null;
    this._webgpu = null;
    this._al = null;
    this._gpuUsage = Tr2GpuUsage.NONE;
    this._cpuUsage = Tr2CpuUsage.NONE;
  }

  /**
   * Where the texture lives, which for this backend is always video memory.
   *
   * @adapted
   * @returns {number} `Tr2ALMemoryType.AL_MEMORY_VIDEO`.
   */
  GetMemoryClass()
  {
    return Tr2ALMemoryType.AL_MEMORY_VIDEO;
  }

  /**
   * Fills in what this AL knows for a memory report.
   *
   * @adapted
   * @param {object} description The description to fill in.
   * @returns {object} The same description.
   */
  Describe(description)
  {
    if (!description) return description;

    description.memoryClass = this.GetMemoryClass();

    return description;
  }

  /**
   * Names the texture, which reaches the `GPUTexture` label for debugging.
   *
   * @implemented
   * @param {string} name The name.
   * @returns {number} An `ALResult` value.
   */
  SetName(name)
  {
    this._name = String(name ?? "");

    if (this._texture) this._texture.label = this._name;

    return ALResult.S_OK;
  }

  /**
   * The name given by `SetName`.
   *
   * @implemented
   * @returns {string} The name; empty until one is set.
   */
  GetName()
  {
    return this._name;
  }
}

// DECLARED AS A CALL, NOT A DECORATOR, for the reason recorded in
// Tr2BitmapDimensions.js: the layer is imported straight from source by its
// tests and raw Node cannot parse decorator syntax.
//
// The donor is NAMED rather than left to be derived from this class's name.
// Carbon calls every backend's class the same thing and carries the backend in
// the FILE name, because only one backend compiles at a time; we ship them
// together, so the backend moves onto the class name. That divergence is the
// author's to declare, never a checker's to guess.
// Donor: metal/Tr2TextureALMetal.mm. OpenShared is E_FAIL as in Metal. CopySubresourceRegion and GenerateMipMaps keep Metal's checks and loops over the work queue. IsValid is adapted (also tracks the video generation). UnmapForReading, MapForWriting (out shape, a CPU copy with 256-byte rows, ranges freed by scene) and UnmapForWriting (writes the copy into its range of the write buffer, then the work queue's UploadTexture) are adapted. SetName stores the name and sets the GPUTexture label.
// Donor: metal/Tr2TextureALMetal.mm (Resolve 1100-1140, GetSharedHandle, heap indices, Describe, memory class). Resolve copies the single-sample case as Metal does and returns E_FAIL for MSAA, which WebGPU resolves through a render-pass resolve target (adapted). GetSharedHandle is notSupported: WebGPU has no shared handle. The heap-index getters return 0xffffffff (WebGPU has no heap). GetMemoryClass is AL_MEMORY_VIDEO where Metal says MANAGED. Describe writes memoryClass only.

meta.define({
  name: "CjsWebgpuTextureAL",
  chainTo: Tr2DeviceResourceAL
})(CjsWebgpuTextureAL);
