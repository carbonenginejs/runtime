import { exposure as be } from "#be";

import { ITr2TextureProvider } from "../ITr2TextureProvider.js";
import { Tr2DeviceResource } from "./Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "./deviceResourceState.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
// Source: trinity/trinity/Tr2DepthStencil.h
//   trinity/trinity/Tr2DepthStencil.cpp
//
// "A class to hang on to platform specific pointers needed for a classic
// depth-and-stencil-buffer setup" - Carbon's own description. It owns ONE
// Tr2TextureAL and the parameters it was made with, and everything else is an
// accessor over that pair.
//
// THE TEXTURE IS NOT A PERSISTED FIELD, and the reason is Carbon's rather than a
// rule about GPU types. `m_depthStencil` is a PUBLIC member there and still not
// Blue-persisted: the exposure is READ properties only. A live device resource
// is not document state, whoever can reach it. (The AL is also why the older
// "no GPUTexture in a Trinity field" framing no longer bites here - what this
// holds is a Tr2TextureAL, which is backend-agnostic and is exactly what Carbon
// holds too.)
//
// The READ properties (width, height, multiSampleType, multiSampleQuality, mipCount, isValid, isReadable) are accessors over Carbon's
// getters, which ask the texture, so nothing is mirrored and nothing can drift.
//
// THE RENDER CONTEXT. Create takes the context as a parameter. Preparation after
// a release takes none and uses the main-thread context, as Carbon does through
// USE_MAIN_THREAD_RENDER_CONTEXT() (cpp:186-202).
//
// DEVICE RESIDENCY. Creating, sampling or rendering into the surface is a use and
// renews it (KeepAlive). An idle surface is released by the device sweep; the next
// use registers it again and the device tick recreates it.
import { meta, type } from "#schema";
import { Tr2Event } from "../Tr2Event.js";
import { ConvertDepthStencilFormat, DepthStencilFormat, ExFlag, Tr2GpuUsage } from "#consts/render-context";
import { BitmapDimensions as Tr2BitmapDimensions } from "#imageio";
import { Tr2MsaaDesc } from "../../../trinityal/Tr2HalHelperStructures/Tr2MsaaDesc.js";
import "#consts/renderContext/formats";

/**
 * Holds the depth-stencil surface a pass renders into, with the parameters it was created with.
 * Carbon: Tr2DepthStencil (trinity/trinity/Tr2DepthStencil.h:19-21)
 */
@be.define({
  name: "Tr2DepthStencil",
  // Tr2DepthStencil.h:19-21: the C++ base list, in Carbon's order.
  inherit: [ ITr2TextureProvider, Tr2DeviceResource ],
  interfaces: [ ITr2TextureProvider ],
  members: [
    [ be.METHOD, "Create", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.ATTR, "name", be.PERSISTONLY, "_name" ],
    [ be.PROP, "name" ],
    [ be.PROP_RO, "width" ],
    [ be.PROP_RO, "height" ],
    [ be.PROP_RO, "multiSampleType" ],
    [ be.PROP_RO, "multiSampleQuality" ],
    [ be.PROP_RO, "format" ],
    [ be.PROP_RO, "mipCount" ],
    [ be.PROP_RO, "isValid" ],
    [ be.PROP_RO, "isReadable" ],
    [ be.METHOD, "sharedHandle", be.WRAP, "GetSharedHandle" ],
    [ be.METHOD, "HasALObject", be.WRAP ]
  ]
})
export class Tr2DepthStencil extends ITr2TextureProvider
{

  /**
   * m_name (std::string) [PERSISTONLY]
   *
   * @implemented
   */
  @type.string
  _name = "";

  /** Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2DepthStencil_Blue.cpp:47); getter GetFormat only reads m_format. */
  @type.int32
  @type.enum("trinity.Tr2RenderContextEnum.DepthStencilFormat")
  format = 7;

  /**
   * m_depthStencil (Tr2TextureAL), the one resource this class exists to hold.
   *
   * @carbon
   */
  _depthStencil = null;

  /**
   * m_msaa (Tr2MsaaDesc), retained so OnPrepareResources can rebuild.
   *
   * @carbon
   */
  _msaa = null;

  /**
   * m_flags (Tr2RenderContextEnum::ExFlag), retained for the same reason.
   *
   * @carbon
   */
  _flags = ExFlag.EX_NONE;

  /**
   * m_width (uint32_t), retained so OnPrepareResources can rebuild; 0 when there is nothing to rebuild.
   *
   * @carbon
   */
  _width = 0;

  /**
   * m_height (uint32_t), retained for the same reason.
   *
   * @carbon
   */
  _height = 0;

  /**
   * m_onTextureChange (OnTextureChangeEvent)
   *
   * @carbon
   */
  _onTextureChange = new Tr2Event();

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2DepthStencil.h:19-21).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: the whole second of Blue frame time of the last use; an integer, so reads never box. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;

  /**
   * Creates the depth-stencil surface.
   *
   * Carbon `Create` (`cpp:49-74`). Usage is always DEPTH_STENCIL plus
   * SHADER_RESOURCE - which is what makes the surface sampleable, and therefore
   * what `IsReadable` reports - with SHARED added when the caller asks for it.
   *
   * A FAILED CREATE DESTROYS RATHER THAN LEAVING HALF A SURFACE, which is
   * Carbon's `else Destroy()`. Without it a caller could read a stale width off
   * an object whose texture never came back.
   *
   * @adapted Carbon returns an HRESULT and reaches the main-thread render context through a
   *   global; this returns a boolean and takes the context. Creation is the first use and
   *   registers with the device; Carbon registers in the constructor (Tr2DeviceResource.cpp:10-13).
   * @param {number} width Surface width in pixels.
   * @param {number} height Surface height in pixels.
   * @param {number} format A `DepthStencilFormat` value.
   * @param {number} [msaaType] Sample count.
   * @param {number} [msaaQuality] Sample quality.
   * @param {number} [flags] An `ExFlag` value.
   * @param {object} [renderContext] The context to create through.
   * @returns {boolean} Whether the surface was created.
   */
  @meta.ui({
    deprecated: true
  })
  Create(width, height, format, msaaType = 1, msaaQuality = 0, flags = ExFlag.EX_NONE, renderContext = null)
  {
    let gpuUsage = Tr2GpuUsage.DEPTH_STENCIL | Tr2GpuUsage.SHADER_RESOURCE;

    if ((flags & ExFlag.EX_CREATE_SHARED) !== 0) gpuUsage |= Tr2GpuUsage.SHARED;

    const msaa = new Tr2MsaaDesc(msaaType, msaaQuality);
    const texture = renderContext && renderContext.CreateTexture(
      Tr2BitmapDimensions.create__WidthHeightMipCountFormat(width, height, 1, ConvertDepthStencilFormat(format)),
      { gpuUsage, msaa }
    );

    if (!texture)
    {
      this.Destroy();
      return false;
    }

    if (this._depthStencil) this._depthStencil.Destroy();
    this._depthStencil = texture;
    this._width = width;
    this._height = height;
    this.format = format;
    this._msaa = msaa;
    this._flags = flags;
    this.KeepAlive();
    this.SetName(this._name);
    this._Changed();
    return true;
  }

  /**
   * The texture, but only when it can actually be sampled.
   *
   * Carbon `GetTexture` (`cpp:76-83`) returns null for a surface without
   * SHADER_RESOURCE usage even though the surface itself is valid. A caller
   * binding the result as a shader input is the reason: a depth buffer that was
   * never made readable must fail here rather than at the draw.
   *
   * @adapted Sampling renews device residency (through GetDepthStencil); Carbon keeps the surface until destruction.
   * @returns {object|null} The `Tr2TextureAL`, or null when it is not readable.
   * @carbon
   */
  GetTexture()
  {
    const depthStencil = this.GetDepthStencil();
    return depthStencil !== null && depthStencil.IsValid() && this.IsReadable() ? depthStencil : null;
  }

  /**
   * The surface itself, readable or not.
   *
   * Carbon reaches `m_depthStencil` directly - it is public, and the class
   * carries `operator Tr2TextureAL&()` for it with the comment "avoid
   * m_depthStencil->m_depthStencil all over the place" (`h:62-69`).
   *
   * THIS IS NOT GetTexture. That one refuses a surface without SHADER_RESOURCE,
   * because its caller is binding a shader input. A caller RENDERING into the
   * surface needs it whether or not it can also be sampled, and would otherwise
   * be told a perfectly good depth buffer does not exist.
   *
   * @adapted Carbon exposes the member directly through a conversion operator; JavaScript
   *   has none, so the raw surface is reached by name. Reading it renews device residency,
   *   so a surface that is only rendered into stays alive. It never creates storage: a getter
   *   may run with no GPU. A released surface answers null until the device tick prepares it.
   * @returns {object|null} The `Tr2TextureAL`, or null before Create and between an idle release and the next prepare.
   */
  GetDepthStencil()
  {
    this.KeepAlive();
    return this._depthStencil;
  }

  /**
   * Carbon OnTextureChange (ITr2TextureProvider.h:16): the event fired when the depth stencil's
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
   * Carbon `IsValid` (`cpp:95-98`): whether the texture exists.
   *
   * @returns {boolean} True when the texture exists and is valid.
   * @implemented
   * @carbon
   */
  IsValid()
  {
    return this._depthStencil !== null && this._depthStencil.IsValid();
  }

  /**
   * Carbon `IsReadable` (`cpp:90-93`): whether the surface carries SHADER_RESOURCE.
   *
   * @returns {boolean} True when the texture's GPU usage includes `SHADER_RESOURCE`.
   * @implemented
   * @carbon
   */
  IsReadable()
  {
    if (!this._depthStencil) return false;
    return (this._depthStencil.GetGpuUsage() & Tr2GpuUsage.SHADER_RESOURCE) !== 0;
  }

  /**
   * Releases the surface and returns every parameter to its default.
   *
   * Carbon `Destroy` (`cpp:100-111`), which resets the format to DSFMT_AUTO
   * rather than DSFMT_UNKNOWN.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  Destroy()
  {
    if (this._depthStencil) this._depthStencil.Destroy();
    this._depthStencil = null;
    this._width = 0;
    this._height = 0;
    this._msaa = null;
    this._flags = ExFlag.EX_NONE;
    this.format = DepthStencilFormat.DSFMT_AUTO;
    this._Changed();
  }

  /**
   * Carbon `ReleaseResources` (`cpp:176-183`): drop the surface when its memory
   * class is being released. The creation parameters are kept.
   *
   * @adapted Explicit Destroy replaces assigning an empty Tr2TextureAL over the owned value.
   * @param {number} storage TriStorageFlags being released.
   * @carbon
   */
  ReleaseResources(storage)
  {
    if (this._depthStencil !== null && this._depthStencil.IsValid() && (storage & this._depthStencil.GetMemoryClass()))
    {
      this._depthStencil.Destroy();
      this._depthStencil = null;
      this._Changed();
    }
  }

  /**
   * Carbon `OnPrepareResources` (`cpp:186-202`): recreate a released surface on the
   * main-thread context from the retained width, height, format, MSAA and flags.
   * As in Carbon, the recreated surface is not renamed.
   *
   * @implemented
   * @returns {boolean} Always true, as Carbon's.
   * @carbon
   */
  _OnPrepareResources()
  {
    if ((this._depthStencil === null || !this._depthStencil.IsValid()) && this._width !== 0)
    {
      let gpuUsage = Tr2GpuUsage.DEPTH_STENCIL | Tr2GpuUsage.SHADER_RESOURCE;

      if ((this._flags & ExFlag.EX_CREATE_SHARED) !== 0) gpuUsage |= Tr2GpuUsage.SHARED;

      this._depthStencil = Tr2RenderContext_GetMainThreadRenderContext().CreateTexture(
        Tr2BitmapDimensions.create__WidthHeightMipCountFormat(this._width, this._height, 1, ConvertDepthStencilFormat(this.format)),
        { gpuUsage, msaa: this._msaa }
      );
      this._Changed();
    }
    return true;
  }

  /**
   * Carbon: ~Tr2DepthStencil (trinity/trinity/Tr2DepthStencil.cpp:16-18).
   * @adapted The body is empty in Carbon; this releases the Tr2TextureAL value member (h:61) its C++ destructor releases. Graph dispatch handles bases.
   */
  _Destructor()
  {
    if (this._depthStencil) this._depthStencil.Destroy();
    this._depthStencil = null;
  }

  /**
   * Carbon `GetWidth` (`cpp:141-144`), read off the texture.
   *
   * @returns {number} The width in pixels, or 0 without a texture.
   * @implemented
   * @carbon
   */
  GetWidth()
  {
    return this._depthStencil !== null ? this._depthStencil.GetWidth() : 0;
  }

  /**
   * Carbon `GetHeight` (`cpp:147-150`), read off the texture.
   *
   * @returns {number} The height in pixels, or 0 without a texture.
   * @implemented
   * @carbon
   */
  GetHeight()
  {
    return this._depthStencil !== null ? this._depthStencil.GetHeight() : 0;
  }

  /**
   * Carbon `GetMsaaSamples` (`cpp:153-156`).
   *
   * @returns {number} The texture's MSAA sample count, or 1 without a texture.
   * @implemented
   * @carbon
   */
  GetMsaaSamples()
  {
    return this._depthStencil !== null ? this._depthStencil.GetMsaaDesc().samples : 1;
  }

  /**
   * Carbon `GetMsaaQuality` (`cpp:159-162`).
   *
   * @returns {number} The texture's MSAA quality, or 0 without a texture.
   * @implemented
   * @carbon
   */
  GetMsaaQuality()
  {
    return this._depthStencil !== null ? this._depthStencil.GetMsaaDesc().quality : 0;
  }

  /**
   * Carbon `GetMipCount` (`cpp:164-167`) returns a literal 1.
   *
   * @returns {number} Always 1.
   * @implemented
   * @carbon
   */
  GetMipCount()
  {
    return 1;
  }

  /**
   * Carbon `GetFormat` (`cpp:170-173`), the format asked for rather than the texture's.
   *
   * @returns {number} The requested depth-stencil format.
   * @implemented
   * @carbon
   */
  GetFormat()
  {
    return this.format;
  }

  /**
   * Carbon `SetName` (`cpp:20-24`), which names the texture too.
   *
   * @param {string} name The name; null or undefined stores "".
   * @implemented
   * @carbon
   */
  SetName(name)
  {
    this._name = name ?? "";
    if (this._depthStencil !== null) this._depthStencil.SetName(this._name);
  }

  /**
   * Carbon `GetName` (`cpp:26-29`).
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
   * Carbon: MAP_PROPERTY (trinity/trinity/Tr2DepthStencil_Blue.cpp:41).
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
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2DepthStencil_Blue.cpp:43).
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
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2DepthStencil_Blue.cpp:44).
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
   * multiSampleType (MAP_PROPERTY_READONLY): Carbon's property over GetMsaaSamples, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2DepthStencil_Blue.cpp:45).
   *
   * @returns {number} What `GetMsaaSamples` returns.
   * @implemented
   */
  @type.uint32
  get multiSampleType()
  {
    return this.GetMsaaSamples();
  }

  /**
   * multiSampleQuality (MAP_PROPERTY_READONLY): Carbon's property over GetMsaaQuality, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2DepthStencil_Blue.cpp:46).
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
   * mipCount (MAP_PROPERTY_READONLY): Carbon's property over GetMipCount, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2DepthStencil_Blue.cpp:48).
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
   * isValid (MAP_PROPERTY_READONLY): Carbon's property over IsValid, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2DepthStencil_Blue.cpp:52).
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
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Tr2DepthStencil_Blue.cpp:53).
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
   * Carbon Tr2DepthStencil::HasALObject always reports false (cpp:124-127).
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
   * Carbon `GetSharedHandle`, exposed as `sharedHandle` (MAP_METHOD_AND_WRAP).
   *
   * @param {...*} args Carbon's arguments; unused, the method throws.
   * @throws {Error} Always.
   * @notImplemented not yet ported: returns the AL depth stencil's shared handle
   */
  GetSharedHandle(...args)
  {
    throw new Error("Tr2DepthStencil.GetSharedHandle is not implemented in CarbonEngineJS.");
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

  static DepthStencilFormat = DepthStencilFormat;

  static ExFlag = ExFlag;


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
