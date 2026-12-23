// Source: trinity/trinityal/include/Tr2TextureAL.h
// Source: trinity/trinityal/src/Tr2TextureAL.cpp
import { meta } from "#schema";
import { Tr2ALMemoryType } from "#consts/graphics";
import { ALResult, Failed } from "../ALResult.js";
import { RenderContextALOf } from "../renderContextAL.js";
import { BitmapDimensions } from "#imageio";
import { Tr2MsaaDesc, Tr2TextureSubresource } from "../Tr2HalHelperStructures/index.js";
import { PixelFormat, Tr2CpuUsage } from "#consts/render-context";
import { Tr2ReadbackAL } from "../Tr2ReadbackAL/Tr2ReadbackAL.js";

const emptyDescription = new BitmapDimensions();
const emptyMsaa = new Tr2MsaaDesc();

/**
 * An explicitly owned texture value sharing one backend implementation.
 *
 * @carbon
 */
export class Tr2TextureAL
{
  /**
   * Native shared_ptr control block; null represents the uncreated value.
   *
   * @carbon
   */
  _texture = null;

  /**
   * Explicit copy construction replaces C++ implicit value copies. Plain JS assignment aliases.
   *
   * @param {object} [options] Construction options.
   * @param {Tr2TextureAL|null} [options.copy=null] A value whose implementation this one shares and adds an owner to; null makes an uncreated value.
   */
  constructor({ copy = null } = {})
  {
    this._texture = copy ? copy._texture : null;
    if (this._texture) this._texture.owners += 1;
  }

  /**
   * Carbon's Create( desc, gpuUsage, renderContext ) (Tr2TextureAL.h:50): the
   * full overload with an empty multisample description, no CPU usage and no
   * initial data (Tr2TextureAL.cpp:63-66).
   *
   * @implemented
   * @param {BitmapDimensions} desc The texture description.
   * @param {number} gpuUsage A `Tr2GpuUsage` bit set.
   * @param {object} renderContext The context to create against.
   * @returns {number} An `ALResult` value.
   * @carbon
   */
  Create__GpuUsage(desc, gpuUsage, renderContext)
  {
    return this.Create(desc, new Tr2MsaaDesc(), gpuUsage, Tr2CpuUsage.NONE, null, renderContext);
  }

  /**
   * Carbon's Create( desc, msaa, gpuUsage, renderContext ) (Tr2TextureAL.h:51):
   * the full overload with no CPU usage and no initial data
   * (Tr2TextureAL.cpp:68-71).
   *
   * @implemented
   * @param {BitmapDimensions} desc The texture description.
   * @param {Tr2MsaaDesc} msaa The multisample description.
   * @param {number} gpuUsage A `Tr2GpuUsage` bit set.
   * @param {object} renderContext The context to create against.
   * @returns {number} An `ALResult` value.
   * @carbon
   */
  Create__MsaaGpuUsage(desc, msaa, gpuUsage, renderContext)
  {
    return this.Create(desc, msaa, gpuUsage, Tr2CpuUsage.NONE, null, renderContext);
  }

  /**
   * Carbon's Create( desc, gpuUsage, initialData, renderContext )
   * (Tr2TextureAL.h:52): the full overload with an empty multisample
   * description and no CPU usage (Tr2TextureAL.cpp:73-76).
   *
   * @implemented
   * @param {BitmapDimensions} desc The texture description.
   * @param {number} gpuUsage A `Tr2GpuUsage` bit set.
   * @param {Tr2SubresourceData[]|null} initialData Initial subresource data, indexed `mip + layer * mipCount`.
   * @param {object} renderContext The context to create against.
   * @returns {number} An `ALResult` value.
   * @carbon
   */
  Create__GpuUsageInitialData(desc, gpuUsage, initialData, renderContext)
  {
    return this.Create(desc, new Tr2MsaaDesc(), gpuUsage, Tr2CpuUsage.NONE, initialData, renderContext);
  }

  /**
   * Carbon's Create( desc, gpuUsage, cpuUsage, renderContext )
   * (Tr2TextureAL.h:53): the full overload with an empty multisample
   * description and no initial data (Tr2TextureAL.cpp:78-81).
   *
   * @implemented
   * @param {BitmapDimensions} desc The texture description.
   * @param {number} gpuUsage A `Tr2GpuUsage` bit set.
   * @param {number} cpuUsage A `Tr2CpuUsage` bit set.
   * @param {object} renderContext The context to create against.
   * @returns {number} An `ALResult` value.
   * @carbon
   */
  Create__GpuUsageCpuUsage(desc, gpuUsage, cpuUsage, renderContext)
  {
    return this.Create(desc, new Tr2MsaaDesc(), gpuUsage, cpuUsage, null, renderContext);
  }

  /**
   * Carbon's Create( desc, gpuUsage, cpuUsage, initialData, renderContext )
   * (Tr2TextureAL.h:54): the full overload with an empty multisample
   * description (Tr2TextureAL.cpp:83-86).
   *
   * @implemented
   * @param {BitmapDimensions} desc The texture description.
   * @param {number} gpuUsage A `Tr2GpuUsage` bit set.
   * @param {number} cpuUsage A `Tr2CpuUsage` bit set.
   * @param {Tr2SubresourceData[]|null} initialData Initial subresource data, indexed `mip + layer * mipCount`.
   * @param {object} renderContext The context to create against.
   * @returns {number} An `ALResult` value.
   * @carbon
   */
  Create__GpuUsageCpuUsageInitialData(desc, gpuUsage, cpuUsage, initialData, renderContext)
  {
    return this.Create(desc, new Tr2MsaaDesc(), gpuUsage, cpuUsage, initialData, renderContext);
  }

  /**
   * Carbon's full Create( desc, msaa, gpuUsage, cpuUsage, initialData,
   * renderContext ) (Tr2TextureAL.h:55, Tr2TextureAL.cpp:88-97), which the
   * other five overloads forward to. Creates a fresh implementation and leaves
   * this value empty when the backend refuses.
   *
   * @adapted the render context allocates the backend implementation instead
   *   of a compile-time platform include, and this value's previous share is
   *   released explicitly because JavaScript has no shared_ptr; existing copies
   *   keep the old implementation alive.
   * @param {BitmapDimensions} desc The texture description.
   * @param {Tr2MsaaDesc} msaa The multisample description.
   * @param {number} gpuUsage A `Tr2GpuUsage` bit set.
   * @param {number} cpuUsage A `Tr2CpuUsage` bit set.
   * @param {Tr2SubresourceData[]|null} initialData Initial subresource data, indexed `mip + layer * mipCount`, or null.
   * @param {object} renderContext The context to create against.
   * @returns {number} An `ALResult` value.
   * @carbon
   */
  Create(desc, msaa, gpuUsage, cpuUsage, initialData, renderContext)
  {
    desc = Object.assign(new BitmapDimensions(), desc);
    this.Destroy();
    const { result, implementation } = RenderContextALOf(renderContext).CreateTexture(desc, { msaa, gpuUsage, cpuUsage, initialData }, true);
    if (!Failed(result)) this._texture = { implementation, owners: 1 };
    return result;
  }

  /**
   * Shared external textures are unsupported by the current JS backends; failure resets this value.
   *
   * @notSupported a page has no shared texture handles to open
   * @carbon
   * @param {number} _handle The shared texture handle; unused.
   * @param {number} _gpuUsage A `Tr2GpuUsage` bit set; unused.
   * @param {object} _renderContext The context to open against; unused.
   * @returns {number} `E_FAIL`, always.
   */
  OpenShared(_handle, _gpuUsage, _renderContext)
  {
    this.Destroy();
    return ALResult.E_FAIL;
  }

  /**
   * Ours: an asynchronous average of a video texture's current frame, for the
   * lights VideoPlayer feeds (Carbon averages each frame as it decodes it,
   * VpxDecoder.cpp:255-272). Never blocks.
   *
   * @param {{ webgl2: number, webgpu: number }} modes Each backend's Webgl2LightAveraging or
   *   WebgpuLightAveraging value (Tr2PlatformInfo.resolveLightAveraging); a backend reads its own.
   * @param {HTMLVideoElement|null} video The element the texture is filled from.
   * @returns {Promise<ArrayLike<number>|null>|null} The mean RGBA, 0-1 in the video's encoded
   *   channels, or null when this backend takes none.
   */
  RequestAverageColor(modes, video)
  {
    const implementation = this._texture ? this._texture.implementation : null;
    return implementation ? implementation.RequestAverageColor(modes, video) : null;
  }

  /**
   * Reports whether this value references valid backend storage.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when an implementation exists and reports itself valid.
   */
  IsValid()
  {
    return this._texture !== null && this._texture.implementation.IsValid();
  }

  /**
   * Returns the backend memory class, or managed for an uncreated value.
   *
   * @implemented
   * @carbon
   * @returns {number} A `Tr2ALMemoryType` value.
   */
  GetMemoryClass()
  {
    return this._texture ? this._texture.implementation.GetMemoryClass() : Tr2ALMemoryType.AL_MEMORY_MANAGED;
  }

  /**
   * Returns the native description, including its empty-value defaults.
   *
   * @implemented
   * @carbon
   * @returns {BitmapDimensions} The implementation's description, or a shared empty one.
   */
  GetDesc()
  {
    return this._texture ? this._texture.implementation.GetDesc() : emptyDescription;
  }

  /**
   * Returns the native multisample description.
   *
   * @implemented
   * @carbon
   * @returns {Tr2MsaaDesc} The implementation's multisample description, or a shared empty one.
   */
  GetMsaaDesc()
  {
    return this._texture ? this._texture.implementation.GetMsaaDesc() : emptyMsaa;
  }

  /**
   * Returns the native usage flags.
   *
   * @implemented
   * @carbon
   * @returns {number} A `Tr2GpuUsage` bit set; 0 for an uncreated value.
   */
  GetGpuUsage()
  {
    return this._texture ? this._texture.implementation.GetGpuUsage() : 0;
  }

  /**
   * Returns the native usage flags.
   *
   * @implemented
   * @carbon
   * @returns {number} A `Tr2CpuUsage` bit set; 0 for an uncreated value.
   */
  GetCpuUsage()
  {
    return this._texture ? this._texture.implementation.GetCpuUsage() : 0;
  }

  /**
   * Returns the corresponding native texture dimension.
   *
   * @implemented
   * @carbon
   * @returns {number} Width in pixels.
   */
  GetWidth()
  {
    return this.GetDesc().GetWidth();
  }

  /**
   * Returns the corresponding native texture dimension.
   *
   * @implemented
   * @carbon
   * @returns {number} Height in pixels.
   */
  GetHeight()
  {
    return this.GetDesc().GetHeight();
  }

  /**
   * Returns the corresponding native texture dimension.
   *
   * @implemented
   * @carbon
   * @returns {number} Depth in pixels.
   */
  GetDepth()
  {
    return this.GetDesc().GetDepth();
  }

  /**
   * Returns the corresponding native texture dimension.
   *
   * @implemented
   * @carbon
   * @returns {number} The description's mip count.
   */
  GetMipCount()
  {
    return this.GetDesc().GetMipCount();
  }

  /**
   * Returns the corresponding native texture dimension.
   *
   * @implemented
   * @carbon
   * @returns {number} The description's true mip count.
   */
  GetTrueMipCount()
  {
    return this.GetDesc().GetTrueMipCount();
  }

  /**
   * Returns the corresponding native texture dimension.
   *
   * @implemented
   * @carbon
   * @returns {number} A `PixelFormat` value.
   */
  GetFormat()
  {
    return this.GetDesc().GetFormat();
  }

  /**
   * Returns the corresponding native texture dimension.
   *
   * @implemented
   * @carbon
   * @returns {number} A `TextureType` value.
   */
  GetType()
  {
    return this.GetDesc().GetType();
  }

  /**
   * Returns the corresponding native texture dimension.
   *
   * @implemented
   * @carbon
   * @returns {number} The array layer count.
   */
  GetArraySize()
  {
    return this.GetDesc().GetArraySize();
  }

  /**
   * Returns the byte size of a mip level.
   *
   * @implemented
   * @carbon
   * @param {number} mip The mip level.
   * @returns {number} The level's size in bytes, as the description computes it.
   */
  GetMipSize(mip)
  {
    return this.GetDesc().GetMipSize(mip);
  }

  /**
   * Compares shared implementation identity; JavaScript has no overloadable equality operator.
   *
   * @adapted JavaScript has no operator overloading, so operator== is a method
   * @renamed operator==
   * @carbon
   * @param {Tr2TextureAL} other The value to compare with.
   * @returns {boolean} Whether both share one implementation.
   */
  Equals(other)
  {
    return this._texture === other._texture;
  }

  /**
   * Shares another value's implementation and lets go of this one's: C++'s implicit copy assignment. It takes the
   * other's share before releasing its own, so a value assigned to itself keeps it.
   *
   * @adapted JavaScript has no operator overloading, so operator= is a method
   * @renamed operator=
   * @carbon
   * @param {Tr2TextureAL} other The value to share.
   * @returns {Tr2TextureAL} This value.
   */
  Assign(other)
  {
    const texture = other._texture;
    if (texture) texture.owners += 1;
    this.Destroy();
    this._texture = texture;
    return this;
  }

  /**
   * Creates an independently owned snapshot, retaining native empty-value semantics.
   *
   * @adapted an uncreated value holds no implementation where Carbon holds a null one, so it gives an empty readback
   * @carbon
   * @param {Tr2TextureSubresource} region The subresource region to read back.
   * @param {object} renderContext The context to copy through.
   * @returns {Tr2ReadbackAL} A readback value; it holds no implementation when this value is uncreated.
   */
  CreateReadback(region, renderContext)
  {
    return new Tr2ReadbackAL({ implementation: this._texture
      ? this._texture.implementation.CreateReadback(region, renderContext) : null });
  }

  /**
   * Forwards the current native mapping signature and preserves the empty-value result.
   *
   * @implemented
   * @carbon
   * @param {Tr2TextureSubresource} region The subresource region to map.
   * @param {object} renderContext The context to map against.
   * @returns {{result: number, data: Uint8Array|null, pitch: number}} The mapping; `E_INVALIDCALL`, null data and pitch 0 for an uncreated value.
   */
  MapForReading(region, renderContext)
  {
    return this._texture ? this._texture.implementation.MapForReading(region, renderContext) : { result: ALResult.E_INVALIDCALL, data: null, pitch: 0 };
  }

  /**
   * Forwards UnmapForReading to the implementation, preserving the empty-value result.
   *
   * @implemented
   * @carbon
   * @param {object} renderContext The context the map was made against.
   * @returns {void}
   */
  UnmapForReading(renderContext)
  {
    return this._texture ? this._texture.implementation.UnmapForReading(renderContext) : undefined;
  }

  /**
   * Forwards MapForWriting to the implementation, preserving the empty-value result.
   *
   * @implemented
   * @carbon
   * @param {Tr2TextureSubresource} region The subresource region to map.
   * @param {object} renderContext The context to map against.
   * @returns {{result: number, data: Uint8Array|null, pitch: number}} The mapping; `E_INVALIDCALL`, null data and pitch 0 for an uncreated value.
   */
  MapForWriting(region, renderContext)
  {
    return this._texture ? this._texture.implementation.MapForWriting(region, renderContext) : { result: ALResult.E_INVALIDCALL, data: null, pitch: 0 };
  }

  /**
   * Forwards UnmapForWriting to the implementation, preserving the empty-value result.
   *
   * @implemented
   * @carbon
   * @param {object} renderContext The context the map was made against.
   * @returns {void}
   */
  UnmapForWriting(renderContext)
  {
    return this._texture ? this._texture.implementation.UnmapForWriting(renderContext) : undefined;
  }

  /**
   * Forwards UpdateSubresource to the implementation, preserving the empty-value result.
   *
   * @implemented
   * @carbon
   * @param {Tr2TextureSubresource} region The subresource region to write.
   * @param {ArrayBufferView} source The source bytes.
   * @param {number} pitch Bytes per source row.
   * @param {number} slicePitch Bytes per source depth slice.
   * @param {object} renderContext The context to write through.
   * @returns {number} An `ALResult` value; `E_INVALIDCALL` for an uncreated value.
   */
  UpdateSubresource(region, source, pitch, slicePitch, renderContext)
  {
    return this._texture ? this._texture.implementation.UpdateSubresource(region, source, pitch, slicePitch, renderContext) : ALResult.E_INVALIDCALL;
  }

  /**
   * Forwards CopySubresourceRegion to the implementation, preserving the empty-value result.
   *
   * @implemented
   * @carbon
   * @param {Tr2TextureSubresource} destinationRegion The region of this texture to write.
   * @param {Tr2TextureAL} source The texture to copy from.
   * @param {Tr2TextureSubresource} sourceRegion The region of the source to read.
   * @param {object} renderContext The context to copy through.
   * @returns {number} An `ALResult` value: `E_INVALIDCALL` when this value or the context is invalid, `E_INVALIDARG` for an invalid source, else the implementation's result.
   */
  CopySubresourceRegion(destinationRegion, source, sourceRegion, renderContext)
  {
    if (!this.IsValid() || !RenderContextALOf(renderContext).IsValid()) return ALResult.E_INVALIDCALL;
    if (!source.IsValid()) return ALResult.E_INVALIDARG;
    return this._texture.implementation.CopySubresourceRegion(destinationRegion, source.TrinityALImpl_GetObject(), sourceRegion, renderContext);
  }

  /**
   * Forwards Resolve to the implementation, preserving the empty-value result.
   *
   * @implemented
   * @carbon
   * @param {Tr2TextureAL} destination The texture to resolve into.
   * @param {object} renderContext The context to resolve through.
   * @returns {number} An `ALResult` value; a texture with one sample is copied whole instead.
   */
  Resolve(destination, renderContext)
  {
    if (this.GetMsaaDesc().samples <= 1)
    {
      return destination.CopySubresourceRegion(new Tr2TextureSubresource(), this, new Tr2TextureSubresource(), renderContext);
    }
    if (!this.IsValid() || !RenderContextALOf(renderContext).IsValid()) return ALResult.E_INVALIDCALL;
    if (!destination.IsValid()) return ALResult.E_INVALIDARG;
    return this._texture.implementation.Resolve(destination.TrinityALImpl_GetObject(), renderContext);
  }

  /**
   * Forwards GetSharedHandle to the implementation, preserving the empty-value result.
   *
   * @implemented
   * @carbon
   * @returns {number} The implementation's shared handle, or 0 for an uncreated value.
   */
  GetSharedHandle()
  {
    return this._texture ? this._texture.implementation.GetSharedHandle() : 0;
  }

  /**
   * Forwards GetSrvIndexInHeap to the implementation, preserving the empty-value result.
   *
   * @implemented
   * @carbon
   * @param {number} [colorSpace=0] A `ColorSpace` value; 0 is linear, Carbon's default.
   * @returns {number} The shader-resource view's descriptor heap index, or 0xffffffff for an uncreated value.
   */
  GetSrvIndexInHeap(colorSpace = 0)
  {
    return this._texture ? this._texture.implementation.GetSrvIndexInHeap(colorSpace) : 0xffffffff;
  }

  /**
   * Forwards GetUavIndexInHeap to the implementation, preserving the empty-value result.
   *
   * @implemented
   * @carbon
   * @param {number} mip The mip level of the view.
   * @returns {number} The unordered-access view's descriptor heap index, or 0xffffffff for an uncreated value.
   */
  GetUavIndexInHeap(mip)
  {
    return this._texture ? this._texture.implementation.GetUavIndexInHeap(mip) : 0xffffffff;
  }

  /**
   * Generates mips with Carbon’s validity, mip-count and BGR-format gates.
   *
   * @implemented
   * @carbon
   * @param {object} renderContext The context to generate through.
   * @returns {number} An `ALResult` value: `E_INVALIDCALL` when invalid or BGR, `S_OK` with one mip, else the implementation's result.
   */
  GenerateMipMaps(renderContext)
  {
    if (!this.IsValid()) return ALResult.E_INVALIDCALL;
    if (this.GetTrueMipCount() <= 1) return ALResult.S_OK;
    if ([ PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM, PixelFormat.PIXEL_FORMAT_B8G8R8X8_UNORM, PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM_SRGB, PixelFormat.PIXEL_FORMAT_B8G8R8X8_UNORM_SRGB ].includes(this.GetFormat())) return ALResult.E_INVALIDCALL;
    return this._texture.implementation.GenerateMipMaps(renderContext);
  }

  /**
   * Names valid storage; invalid values and absent names retain Carbon’s errors.
   *
   * @implemented
   * @carbon
   * @param {string} name The debug name.
   * @returns {number} An `ALResult` value: `E_INVALIDCALL` when invalid, `E_INVALIDARG` without a name, else the implementation's result.
   */
  SetName(name)
  {
    if (!this.IsValid()) return ALResult.E_INVALIDCALL;
    if (name === null || name === undefined) return ALResult.E_INVALIDARG;
    return this._texture.implementation.SetName(name);
  }

  /**
   * Returns the backend name for valid storage.
   *
   * @implemented
   * @carbon
   * @returns {string|null} The implementation's name, or null when invalid.
   */
  GetName()
  {
    return this.IsValid() ? this._texture.implementation.GetName() : null;
  }

  /**
   * Returns the borrowed backend implementation for backend-only operations.
   *
   * @implemented
   * @carbon
   * @returns {object|null} The backend implementation, or null for an uncreated value.
   */
  TrinityALImpl_GetObject()
  {
    return this._texture ? this._texture.implementation : null;
  }

  /**
   * Releases this value explicitly because JavaScript has no deterministic scope destructor. Copies remain valid until their own final release.
   *
   * The last owner to release destroys the implementation.
   */
  Destroy()
  {
    const owned = this._texture;
    this._texture = null;
    if (owned && --owned.owners === 0) owned.implementation.Destroy();
  }

  /**
   * C++ destruction: the `shared_ptr` member lets go of its share.
   *
   * Carbon: ~Tr2TextureAL, implicit: m_texture (trinity/trinityal/include/Tr2TextureAL.h:98).
   * @adapted a hand share count stands in for the shared_ptr, so its release is explicit.
   * @returns {void}
   */
  _Destructor()
  {
    this.Destroy();
  }
}

meta.define("Tr2TextureAL")(Tr2TextureAL);
