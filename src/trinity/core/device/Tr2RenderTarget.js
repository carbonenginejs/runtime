import { exposure as be } from "#be";

import { ITr2TextureProvider } from "../ITr2TextureProvider.js";
import { Tr2DeviceResource } from "./Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "./deviceResourceState.js";
// Source: trinity/trinity/Tr2RenderTarget.h
// Source: trinity/trinity/Tr2RenderTarget.cpp
import { Tr2TextureAL } from "../../../trinityal/Tr2TextureAL/index.js";
//
// "A class to hang on to platform specific pointers needed for a renderTarget"
// - Carbon's description. It owns one Tr2TextureAL (or references an attached
// one, such as a swap-chain back buffer) and the parameters it was created
// with; everything else reads the texture.
//
// THE RENDER CONTEXT. Carbon reaches the main-thread context through
// USE_MAIN_THREAD_RENDER_CONTEXT(); ours is Tr2RenderContext_GetMainThreadRenderContext(),
// the default here. Each Create verb also takes an optional trailing context, for a
// caller composing its own. Preparation after a release takes none, as in Carbon.
//
// DEVICE RESIDENCY. Creating, sampling or rendering into the target is a use and
// renews it (KeepAlive). An idle target is released by the device sweep and loses
// its pixels; the next use registers it again and the device tick recreates it.
//
// The `@be.mapAttribute(be.READ)` properties are the Blue READ projection, refreshed wherever
// the texture changes.
import { type } from "#schema";
import { Tr2Event } from "../Tr2Event.js";
import { ExFlag, PixelFormat, TextureType, Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { ALResult } from "#trinityal";
import { BitmapDimensions as Tr2BitmapDimensions } from "#imageio";
import { Tr2MsaaDesc } from "../../../trinityal/Tr2HalHelperStructures/Tr2MsaaDesc.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import "#consts/renderContext/formats";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";

/**
 * Carbon's anonymous `GetUsage` (`cpp:11-27`): a render target is always a
 * render target and a shader resource, readable unless multisampled, and
 * unordered-access or shared on request.
 */
function GetUsage(msaaType, flags)
{
  let gpuUsage = Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE;
  let cpuUsage = Tr2CpuUsage.READ;

  if (msaaType > 1)
  {
    cpuUsage = Tr2CpuUsage.NONE;
  }
  else if ((flags & ExFlag.EX_BIND_UNORDERED_ACCESS) !== 0)
  {
    gpuUsage |= Tr2GpuUsage.UNORDERED_ACCESS;
  }
  if ((flags & ExFlag.EX_CREATE_SHARED) !== 0)
  {
    gpuUsage |= Tr2GpuUsage.SHARED;
  }
  return { gpuUsage, cpuUsage };
}

/**
 * Holds a render-target texture and the parameters it was created with.
 * Carbon: Tr2RenderTarget (trinity/trinity/Tr2RenderTarget.h:18-20)
 */
@be.define({
  name: "Tr2RenderTarget",
  // Tr2RenderTarget.h:18-20: the C++ base list, in Carbon's order.
  inherit: [ ITr2TextureProvider, Tr2DeviceResource ],
  interfaces: [ ITr2TextureProvider ],
  members: [
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 8 ],
    [ be.METHOD, "Create", be.WRAP_OPTIONAL_ARGS, 4 ],
    [ be.METHOD, "CreateArray", be.WRAP_OPTIONAL_ARGS, 5, "Create" ],
    [ be.METHOD, "GenerateMipMaps", be.WRAP ],
    [ be.METHOD, "Resolve", be.WRAP ],
    [ be.ATTR, "name", be.PERSISTONLY, "_name" ],
    [ be.PROP, "name" ],
    [ be.PROP_RO, "width" ],
    [ be.PROP_RO, "height" ],
    [ be.PROP_RO, "mipCount" ],
    [ be.PROP_RO, "multiSampleType" ],
    [ be.PROP_RO, "multiSampleQuality" ],
    [ be.PROP_RO, "arraySize" ],
    [ be.PROP_RO, "format" ],
    [ be.PROP_RO, "type" ],
    [ be.PROP_RO, "isValid" ],
    [ be.PROP_RO, "isReadable" ],
    [ be.METHOD, "sharedHandle", be.WRAP, "GetSharedHandle" ],
    [ be.METHOD, "HasALObject", be.WRAP ]
  ]
})
export class Tr2RenderTarget extends ITr2TextureProvider
{

  /**
   * m_name (std::string) [PERSISTONLY]
   *
   * @implemented
   */
  @type.string
  _name = "";

  /**
   * m_renderTarget (Tr2TextureAL), owned.
   *
   * @carbon
   */
  _renderTarget = null;

  /**
   * m_attachedRenderTarget (Tr2TextureAL), referenced while attached.
   *
   * @carbon
   */
  _attachedRenderTarget = null;

  /**
   * m_attachedOwner, whose presence is what "attached" means.
   *
   * @carbon
   */
  _attachedOwner = null;

  /** The creation parameters, kept so OnPrepareResources can rebuild. */
  _created = null;

  /**
   * m_onTextureChange (OnTextureChangeEvent)
   *
   * @carbon
   */
  _onTextureChange = new Tr2Event();

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2RenderTarget.h:18-20).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) of the last use. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;

  /**
   * Carbon `py__init__` (`cpp:59-74`): creates when given a size and a format.
   *
   * @param {number} [width=0] Width in pixels.
   * @param {number} [height=0] Height in pixels.
   * @param {number} [mipCount=1] Mip level count.
   * @param {number} [format] The `PixelFormat`; unknown by default, which creates nothing.
   * @param {number} [msaaType=1] MSAA sample count.
   * @param {number} [msaaQuality=0] MSAA quality.
   * @param {number} [flags] `ExFlag` bits; none by default.
   * @param {number} [type] The `TextureType`; 2D by default.
   * @implemented
   */
  __init__(width = 0, height = 0, mipCount = 1, format = PixelFormat.PIXEL_FORMAT_UNKNOWN, msaaType = 1, msaaQuality = 0, flags = ExFlag.EX_NONE, type = TextureType.TEX_TYPE_2D)
  {
    if (width && height && format)
    {
      this.Create(width, height, mipCount, format, msaaType, msaaQuality, flags, type);
    }
  }

  /**
   * Carbon `Create` (`cpp:76-128`): a single render target, 2D by default.
   *
   * Carbon exposes this function twice, as "Create" and, by mistake, as "CreateArray"; both lines are kept.
   *
   * @returns {number} An `ALResult` value.
   */
  // Carbon bug (CE-214): Tr2RenderTarget_Blue.cpp:49-51 binds CreateArray to Create.
  /**
   * Carbon `Create`: creates the render-target texture from a size, format and MSAA description.
   *
   * @param {number} width Width in pixels.
   * @param {number} height Height in pixels.
   * @param {number} mipLevelCount Mip level count.
   * @param {number} format The `PixelFormat`.
   * @param {number} [msaaType=1] MSAA sample count.
   * @param {number} [msaaQuality=0] MSAA quality.
   * @param {number} [flags] `ExFlag` bits; none by default.
   * @param {number} [type] The `TextureType`; 2D by default.
   * @param {object} [renderContext] The context to create against; the main-thread context by default.
   * @returns {number} An `ALResult`: `E_INVALIDARG` when attached, `E_FAIL` when creation fails.
   * @implemented
   */
  Create(width, height, mipLevelCount, format, msaaType = 1, msaaQuality = 0, flags = ExFlag.EX_NONE, type = TextureType.TEX_TYPE_2D, renderContext = Tr2RenderContext_GetMainThreadRenderContext())
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2RenderTarget::Create");
    try
    {
      if (this.IsAttached()) return ALResult.E_INVALIDARG;

      const { gpuUsage, cpuUsage } = GetUsage(msaaType, flags);
      const textureType = type || TextureType.TEX_TYPE_2D;
      const dimensions = Tr2BitmapDimensions.create__TypeFormatWidthHeightDepthMipCount(textureType, format, width, height, 1, mipLevelCount);

      return this._Create(dimensions, new Tr2MsaaDesc(msaaType, msaaQuality), gpuUsage, cpuUsage, renderContext, false);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon `CreateArray` (`cpp:130-186`): an array of render targets; a cube
   * array counts six faces per element.
   *
   * @implemented
   * @param {number} width Width in pixels.
   * @param {number} height Height in pixels.
   * @param {number} arraySize Element count; a cube array counts six slices per element.
   * @param {number} mipLevelCount Mip level count.
   * @param {number} format The `PixelFormat`.
   * @param {number} [flags] `ExFlag` bits; none by default.
   * @param {number} [type] The `TextureType`; 2D by default.
   * @param {object} [renderContext] The context to create against; the main-thread context by default.
   * @returns {number} An `ALResult` value.
   * @carbon
   */
  CreateArray(width, height, arraySize, mipLevelCount, format, flags = ExFlag.EX_NONE, type = TextureType.TEX_TYPE_2D, renderContext = Tr2RenderContext_GetMainThreadRenderContext())
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2RenderTarget::CreateArray");
    try
    {
      if (this.IsAttached()) return ALResult.E_INVALIDARG;

      const { gpuUsage, cpuUsage } = GetUsage(0, flags);
      const textureType = type || TextureType.TEX_TYPE_2D;
      const slices = textureType === TextureType.TEX_TYPE_CUBE ? arraySize * 6 : arraySize;
      const dimensions = Tr2BitmapDimensions.create__AllFields(textureType, format, width, height, 1, mipLevelCount, slices);

      return this._Create(dimensions, new Tr2MsaaDesc(), gpuUsage, cpuUsage, renderContext, false);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon `CreateManual` (`cpp:188-235`): the caller names the CPU and GPU
   * usage outright. Unlike the other two, it raises the texture-change event.
   *
   * @implemented
   * @param {number} width Width in pixels.
   * @param {number} height Height in pixels.
   * @param {number} mipLevelCount Mip level count.
   * @param {number} format The `PixelFormat`.
   * @param {number} msaaType MSAA sample count.
   * @param {number} msaaQuality MSAA quality.
   * @param {number} flags `ExFlag` bits; not read by this body.
   * @param {number} type The `TextureType`.
   * @param {number} cpuUsage The `Tr2CpuUsage` bits.
   * @param {number} gpuUsage The `Tr2GpuUsage` bits.
   * @param {object} [renderContext] The context to create against; the main-thread context by default.
   * @returns {number} An `ALResult` value.
   * Carbon declaration: Tr2RenderTarget::CreateManual (trinity/trinity/Tr2RenderTarget.h:57).
   * @carbon
   */
  CreateManual(width, height, mipLevelCount, format, msaaType, msaaQuality, flags, type, cpuUsage, gpuUsage, renderContext = Tr2RenderContext_GetMainThreadRenderContext())
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2RenderTarget::CreateManual");
    try
    {
      if (this.IsAttached()) return ALResult.E_INVALIDARG;

      const dimensions = Tr2BitmapDimensions.create__TypeFormatWidthHeightDepthMipCount(type, format, width, height, 1, mipLevelCount);

      return this._Create(dimensions, new Tr2MsaaDesc(msaaType, msaaQuality), gpuUsage, cpuUsage, renderContext, true);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * The shared body of the three Create verbs: create the texture through the
   * context, or destroy on failure (Carbon's `else Destroy()`).
   *
   * @adapted Creation is the first use and registers with the device; Carbon registers in the constructor (Tr2DeviceResource.cpp:10-13).
   * @param {Tr2BitmapDimensions} dimensions The texture description.
   * @param {Tr2MsaaDesc} msaa The MSAA description.
   * @param {number} gpuUsage The `Tr2GpuUsage` bits.
   * @param {number} cpuUsage The `Tr2CpuUsage` bits.
   * @param {object} renderContext The context to create against.
   * @param {boolean} raiseChange Whether to raise the texture-change event on success.
   * @returns {number} `S_OK`, or `E_FAIL` when the context created no texture.
   */
  _Create(dimensions, msaa, gpuUsage, cpuUsage, renderContext, raiseChange)
  {
    const texture = renderContext.CreateTexture(dimensions, { gpuUsage, cpuUsage, msaa });

    if (!texture)
    {
      this.Destroy();
      return ALResult.E_FAIL;
    }

    if (this._renderTarget) this._renderTarget.Destroy();
    this._renderTarget = texture;
    this._created = { dimensions, msaa, gpuUsage, cpuUsage };
    this.KeepAlive();
    texture.SetName(this._name);
    if (raiseChange) this._Changed();
    return ALResult.S_OK;
  }

  /**
   * Carbon `GetTexture` (`cpp:237-245`): the texture, only when it can be
   * sampled.
   *
   * @adapted Sampling renews device residency (through GetRenderTarget); Carbon keeps the texture until destruction.
   * @returns {Tr2TextureAL|null} The texture when it is valid and carries `SHADER_RESOURCE`, otherwise null.
   * @carbon
   */
  GetTexture()
  {
    const texture = this.GetRenderTarget();
    return texture !== null && texture.IsValid() && (texture.GetGpuUsage() & Tr2GpuUsage.SHADER_RESOURCE) !== 0 ? texture : null;
  }

  /**
   * Carbon OnTextureChange (ITr2TextureProvider.h:16): the event fired when the render target's
   * texture changes. Listeners register an owner and an unbound method; the
   * event holds owners weakly.
   *
   * @implemented
   * @returns {Tr2Event} m_onTextureChange.
   * @carbon
   */
  OnTextureChange()
  {
    return this._onTextureChange;
  }

  /**
   * Carbon `Attach` (`cpp:262-271`): reference an AL render target someone
   * else owns, such as a swap-chain back buffer.
   *
   * @param {Tr2TextureAL|null} renderTarget The render target to reference; a copy of the handle is kept.
   * @param {object|null} owner The object that owns it.
   * @implemented
   * @carbon
   */
  Attach(renderTarget, owner)
  {
    const next = renderTarget ? new Tr2TextureAL({ copy: renderTarget }) : null;
    this.Destroy();
    if (this._attachedRenderTarget) this._attachedRenderTarget.Destroy();
    this._attachedRenderTarget = next;
    this._attachedOwner = owner ?? null;
    this._Changed();
  }

  /**
   * Carbon `Detach` (`cpp:277-285`).
   *
   * @implemented
   * @carbon
   */
  Detach()
  {
    if (this._attachedOwner)
    {
      this._attachedOwner = null;
      this._Changed();
    }
    this._attachedOwner = null;
  }

  /**
   * Carbon `IsAttached` (`cpp:294-297`).
   *
   * @returns {boolean} True when an attached owner is set.
   * @implemented
   * @carbon
   */
  IsAttached()
  {
    return this._attachedOwner !== null;
  }

  /**
   * Carbon `GetRenderTarget` (`cpp:305-312`): the attached texture while
   * attached, else the owned one.
   *
   * @adapted Reading the surface renews device residency, so a target that is only rendered into stays alive too.
   *   It never creates storage: a getter may run with no GPU. A target the idle sweep released answers null
   *   until the device tick prepares it, and its reader skips the draw.
   * @returns {object|null} The `Tr2TextureAL`, or null before Create and between an idle release and the next prepare.
   * @carbon
   */
  GetRenderTarget()
  {
    this.KeepAlive();
    return this.IsAttached() ? this._attachedRenderTarget : this._renderTarget;
  }

  /**
   * Carbon `IsValid` (`cpp:328-331`).
   *
   * @returns {boolean} True when the render target exists and is valid.
   * @implemented
   * @carbon
   */
  IsValid()
  {
    const texture = this.GetRenderTarget();
    return texture !== null && texture.IsValid();
  }

  /**
   * Carbon `Destroy` (`cpp:333-352`): releases the owned texture and resets.
   *
   * @implemented
   * @carbon
   */
  Destroy()
  {
    const wasValid = this._renderTarget !== null && this._renderTarget.IsValid();

    if (this._renderTarget) this._renderTarget.Destroy();
    this._renderTarget = null;
    this._created = null;

    if (wasValid) this._Changed();
  }

  /**
   * Final owner teardown. Call after the owner has stopped using this render target.
   *
   * @adapted Forwards to Destruct, which runs _Destructor and the device-resource base's unregistration.
   */
  Dispose()
  {
    this.Destruct();
  }

  /**
   * Carbon: ~Tr2RenderTarget (trinity/trinity/Tr2RenderTarget.cpp:40-42).
   * @adapted The body is empty in Carbon; this releases the two Tr2TextureAL value members (h:114-115) their
   *   C++ destructors release, including the attached value native Detach/Destroy retain. Graph dispatch handles bases.
   */
  _Destructor()
  {
    this.Destroy();
    if (this._attachedRenderTarget) this._attachedRenderTarget.Destroy();
    this._attachedRenderTarget = null;
    this._attachedOwner = null;
  }

  /**
   * Carbon `IsReadable` (`cpp:354-357`).
   *
   * @returns {boolean} True when the render target is valid and carries `SHADER_RESOURCE`.
   * @implemented
   * @carbon
   */
  IsReadable()
  {
    const texture = this.GetRenderTarget();
    return texture !== null && texture.IsValid() && (texture.GetGpuUsage() & Tr2GpuUsage.SHADER_RESOURCE) !== 0;
  }

  /**
   * Carbon `GenerateMipMaps` (`cpp:359-364`).
   *
   * @adapted With no surface (before Create, or released and not yet prepared) this fails, as Carbon's invalid Tr2TextureAL does.
   * @param {object} [renderContext] The context to encode on; the main-thread context by default.
   * @returns {number} An `ALResult` value.
   */
  GenerateMipMaps(renderContext = Tr2RenderContext_GetMainThreadRenderContext())
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2RenderTarget::GenerateMipMaps");
    const texture = this.GetRenderTarget();
    const result = texture ? texture.GenerateMipMaps(renderContext) : ALResult.E_FAIL;
    TelemetryZone.end(zone);
    return result;
  }

  /**
   * Carbon `Resolve` (`cpp:366-375`).
   *
   * @implemented
   * @param {Tr2RenderTarget} destination The render target to resolve into.
   * @param {object} [renderContext] The context to encode on; the main-thread context by default.
   * @returns {number} An `ALResult` value.
   */
  Resolve(destination, renderContext = Tr2RenderContext_GetMainThreadRenderContext())
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2RenderTarget::Resolve");
    try
    {
      if (!destination) return ALResult.E_FAIL;

      // No surface on either side (released and not yet prepared) fails, as Carbon's invalid Tr2TextureAL does.
      const source = this.GetRenderTarget(), target = destination.GetRenderTarget();
      return source && target ? source.Resolve(target, renderContext) : ALResult.E_FAIL;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon Tr2RenderTarget::HasALObject always reports false (cpp:389-392).
   *
   * @param {number} _type The AL object type; ignored.
   * @param {number} _object The AL object; ignored.
   * @returns {boolean} Always false.
   * @implemented
   */
  HasALObject(_type, _object)
  {
    return false;
  }

  /**
   * Carbon `GetSharedHandle` (`cpp:400-403`), exposed as `sharedHandle`.
   *
   * @returns {*} The owned texture's shared handle, or null.
   * @implemented
   */
  GetSharedHandle()
  {
    return this._renderTarget !== null ? this._renderTarget.GetSharedHandle() : null;
  }

  /**
   * Carbon `GetWidth` (`cpp:411-414`).
   *
   * @returns {number} The width in pixels, or 0 without a render target.
   * @implemented
   * @carbon
   */
  GetWidth()
  {
    const texture = this.GetRenderTarget();
    return texture !== null ? texture.GetWidth() : 0;
  }

  /**
   * Carbon `GetHeight` (`cpp:422-425`).
   *
   * @returns {number} The height in pixels, or 0 without a render target.
   * @implemented
   * @carbon
   */
  GetHeight()
  {
    const texture = this.GetRenderTarget();
    return texture !== null ? texture.GetHeight() : 0;
  }

  /**
   * Carbon `GetMipCount` (`cpp:433-436`).
   *
   * @returns {number} The mip count, or 0 without a render target.
   * @implemented
   * @carbon
   */
  GetMipCount()
  {
    const texture = this.GetRenderTarget();
    return texture !== null ? texture.GetMipCount() : 0;
  }

  /**
   * Carbon `GetArraySize` (`cpp:444-447`).
   *
   * @returns {number} The array size, or 1 without a render target.
   * @implemented
   * @carbon
   */
  GetArraySize()
  {
    const texture = this.GetRenderTarget();
    return texture !== null ? texture.GetArraySize() : 1;
  }

  /**
   * Carbon `GetMsaaType` (`cpp:455-458`).
   *
   * @returns {number} The MSAA sample count, or 1 without a render target.
   * @implemented
   * @carbon
   */
  GetMsaaType()
  {
    const texture = this.GetRenderTarget();
    return texture !== null ? texture.GetMsaaDesc().samples : 1;
  }

  /**
   * Carbon `GetMsaaQuality` (`cpp:466-469`).
   *
   * @returns {number} The MSAA quality, or 0 without a render target.
   * @implemented
   * @carbon
   */
  GetMsaaQuality()
  {
    const texture = this.GetRenderTarget();
    return texture !== null ? texture.GetMsaaDesc().quality : 0;
  }

  /**
   * Carbon `GetFormat` (`cpp:477-480`).
   *
   * @returns {number} The `PixelFormat`, or `PIXEL_FORMAT_UNKNOWN` without a render target.
   * @implemented
   * @carbon
   */
  GetFormat()
  {
    const texture = this.GetRenderTarget();
    return texture !== null ? texture.GetFormat() : PixelFormat.PIXEL_FORMAT_UNKNOWN;
  }

  /**
   * Carbon `GetType` (`cpp:482-485`).
   *
   * @returns {number} The `TextureType`, or `TEX_TYPE_INVALID` without a render target.
   * @implemented
   * @carbon
   */
  GetType()
  {
    const texture = this.GetRenderTarget();
    return texture !== null ? texture.GetType() : TextureType.TEX_TYPE_INVALID;
  }

  /**
   * Carbon `SetName` (`cpp:44-48`), which names the texture too.
   *
   * @param {string} name The name; null or undefined stores "".
   * @implemented
   * @carbon
   */
  SetName(name)
  {
    this._name = name ?? "";
    if (this._renderTarget !== null) this._renderTarget.SetName(this._name);
  }

  /**
   * Carbon `GetName` (`cpp:50-53`).
   *
   * @returns {string} The name.
   * @implemented
   * @carbon
   */
  GetName()
  {
    return this._name;
  }

  /**
   * name (MAP_PROPERTY): Carbon's property over GetName/SetName, which the macro calls.
   * Carbon: MAP_PROPERTY (trinity/trinity/Tr2RenderTarget_Blue.cpp:75).
   *
   * @returns {string} What `GetName` returns.
   * @implemented
   */
  @type.string
  get name()
  {
    return this.GetName();
  }

  /**
   * Sets the name through `SetName`.
   *
   * @param {string} value The name.
   * @implemented
   */
  set name(value)
  {
    this.SetName(value);
  }

  /**
   * width (MAP_PROPERTY_READONLY): Carbon's property over GetWidth, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2RenderTarget_Blue.cpp:77).
   *
   * @returns {number} What `GetWidth` returns.
   * @implemented
   */
  @type.uint32
  get width()
  {
    return this.GetWidth();
  }

  /**
   * height (MAP_PROPERTY_READONLY): Carbon's property over GetHeight, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2RenderTarget_Blue.cpp:78).
   *
   * @returns {number} What `GetHeight` returns.
   * @implemented
   */
  @type.uint32
  get height()
  {
    return this.GetHeight();
  }

  /**
   * mipCount (MAP_PROPERTY_READONLY): Carbon's property over GetMipCount, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2RenderTarget_Blue.cpp:79).
   *
   * @returns {number} What `GetMipCount` returns.
   * @implemented
   */
  @type.uint32
  get mipCount()
  {
    return this.GetMipCount();
  }

  /**
   * multiSampleType (MAP_PROPERTY_READONLY): Carbon's property over GetMsaaType, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2RenderTarget_Blue.cpp:80).
   *
   * @returns {number} What `GetMsaaType` returns.
   * @implemented
   */
  @type.uint32
  get multiSampleType()
  {
    return this.GetMsaaType();
  }

  /**
   * multiSampleQuality (MAP_PROPERTY_READONLY): Carbon's property over GetMsaaQuality, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2RenderTarget_Blue.cpp:81).
   *
   * @returns {number} What `GetMsaaQuality` returns.
   * @implemented
   */
  @type.uint32
  get multiSampleQuality()
  {
    return this.GetMsaaQuality();
  }

  /**
   * arraySize (MAP_PROPERTY_READONLY): Carbon's property over GetArraySize, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2RenderTarget_Blue.cpp:82).
   *
   * @returns {number} What `GetArraySize` returns.
   * @implemented
   */
  @type.uint32
  get arraySize()
  {
    return this.GetArraySize();
  }

  /**
   * format (MAP_PROPERTY_READONLY): Carbon's property over GetFormat, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2RenderTarget_Blue.cpp:84).
   *
   * @returns {number} What `GetFormat` returns.
   * @implemented
   */
  @type.int32
  @type.enum("trinity.ImageIO.PixelFormat")
  get format()
  {
    return this.GetFormat();
  }

  /**
   * type (MAP_PROPERTY_READONLY): Carbon's property over GetType, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2RenderTarget_Blue.cpp:85).
   *
   * @returns {number} What `GetType` returns.
   * @implemented
   */
  @type.int32
  @type.enum("trinity.ImageIO.TextureType")
  get type()
  {
    return this.GetType();
  }

  /**
   * isValid (MAP_PROPERTY_READONLY): Carbon's property over IsValid, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2RenderTarget_Blue.cpp:87).
   *
   * @returns {boolean} What `IsValid` returns.
   * @implemented
   */
  @type.boolean
  get isValid()
  {
    return this.IsValid();
  }

  /**
   * isReadable (MAP_PROPERTY_READONLY): Carbon's property over IsReadable, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2RenderTarget_Blue.cpp:88).
   *
   * @returns {boolean} What `IsReadable` returns.
   * @implemented
   */
  @type.boolean
  get isReadable()
  {
    return this.IsReadable();
  }

  /**
   * Carbon `ReleaseResources` (`cpp:488-495`): drop the owned texture when its
   * memory class is being released. The creation parameters are kept.
   *
   * @adapted Explicit Destroy replaces assigning an empty Tr2TextureAL over the owned value.
   * @param {number} storage TriStorageFlags being released.
   * @carbon
   */
  ReleaseResources(storage)
  {
    if (this._renderTarget !== null && this._renderTarget.IsValid() && (this._renderTarget.GetMemoryClass() & storage))
    {
      this._renderTarget.Destroy();
      this._renderTarget = null;
      this._Changed();
    }
  }

  /**
   * Carbon `OnPrepareResources` (`cpp:498-508`): recreate a released texture
   * on the main-thread context from the parameters it was made with. As in
   * Carbon, the recreated texture is not renamed and its pixels are not restored.
   *
   * @adapted Recreates from the retained AL dimensions; Carbon rebuilds them from m_type, m_format, m_width, m_height, m_mipCount and m_arraySize.
   * @returns {boolean} Always true, as Carbon's.
   * @carbon
   */
  _OnPrepareResources()
  {
    if (!this._renderTarget && this._created)
    {
      const { dimensions, msaa, gpuUsage, cpuUsage } = this._created;
      this._renderTarget = Tr2RenderContext_GetMainThreadRenderContext().CreateTexture(dimensions, { gpuUsage, cpuUsage, msaa });
      this._Changed();
    }
    return true;
  }

  /**
   * Carbon's `m_onTextureChange()`.
   *
   * Broadcasts the texture-change event.
   */
  _Changed()
  {
    this._onTextureChange.Broadcast();
  }

  static PixelFormat = PixelFormat;
  static TextureType = TextureType;

  /**
   * Carbon GetDescription (Tr2DeviceResource.h:33-38, TRINITYDEV): the resource's description
   * for device diagnostics.
   *
   * @adapted returned rather than written to an output string, as the other
   *   resource descriptions are (TriDebugResourceHelper.GetDescription).
   * @returns {string} "<Unknown>" unless a resource says otherwise.
   * @delegates Tr2DeviceResource#GetDescription
   */
  GetDescription()
  {
    return Tr2DeviceResource.prototype.GetDescription.call(this);
  }

  /**
   * Carbon PrepareResources (Tr2DeviceResource.cpp:21-33): creates the resource's device
   * objects through OnPrepareResources, but only while resource creation is
   * allowed - nothing is created in the middle of an attempted reset, and
   * that counts as success.
   *
   * @implemented
   * @returns {boolean} False when OnPrepareResources fails.
   * @delegates Tr2DeviceResource#PrepareResources
   */
  PrepareResources()
  {
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  }

  /**
   * Renews use and answers readiness, without preparing device objects.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {boolean} Whether device resources are prepared.
   * @delegates Tr2DeviceResource#IsGood
   */
  IsGood()
  {
    return Tr2DeviceResource.prototype.IsGood.call(this);
  }

  /**
   * Stamps use and registers for device-tick preparation; destroyed resources stay dead.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {void}
   * @delegates Tr2DeviceResource#KeepAlive
   */
  KeepAlive()
  {
    return Tr2DeviceResource.prototype.KeepAlive.call(this);
  }
}
