// Source: trinity/trinity/Tr2PickBuffer.h
// Source: trinity/trinity/Tr2PickBuffer.cpp
import { CjsGraph } from "../../../global/graph/CjsGraph.js";
import { type, meta } from "#schema";
import { Tr2TextureAL, Tr2BitmapDimensions, Tr2TextureSubresource, Failed, ALResult } from "#trinityal";
import { PixelFormat, Tr2GpuUsage, Tr2CpuUsage } from "#consts/render-context";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { Tr2DeviceResource } from "../device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../device/deviceResourceState.js";

/** Native picking attachments and their explicit device-resource lifetime. */
export class Tr2PickBuffer
{
  // Fields in Carbon's member order (Tr2PickBuffer.h:51-57).

  /** Carbon `int m_size`, the constructor's `size = 1` (Tr2PickBuffer.h:14, :51). */
  _size = 1;

  /**
   * Carbon `m_format`, the constructor's `format = PIXEL_FORMAT_UNKNOWN`
   * (Tr2PickBuffer.h:14, :52).
   */
  _format = PixelFormat.PIXEL_FORMAT_UNKNOWN;

  /** Carbon `m_clearColor( 0xFFFFFFFF )` (Tr2PickBuffer.cpp:13). */
  _clearColor = 0xffffffff;

  /** Carbon `Tr2TextureAL m_pickTarget`, by value (Tr2PickBuffer.h:56). */
  _pickTarget = new Tr2TextureAL();

  /** Carbon `Tr2TextureAL m_depthBuffer`, by value (Tr2PickBuffer.h:57). */
  _depthBuffer = new Tr2TextureAL();

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2PickBuffer.h:11).
  // The bag's inherit copies its methods, not its fields. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Infrastructure lives until explicit teardown, never idle purge. */
  _neverPurge = true;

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
   * Carbon: Tr2PickBuffer::Tr2PickBuffer (trinity/trinity/Tr2PickBuffer.cpp:10-15).
   * @adapted The native lock object is unnecessary in JavaScript. Carbon's Tr2DeviceResource base constructor
   *   registers with the device (Tr2DeviceResource.cpp:10-13); here the class constructs inert and registers on
   *   use, through KeepAlive in PrepareResources, as the base's IsGood does.
   */
  constructor(format = PixelFormat.PIXEL_FORMAT_UNKNOWN, size = 1)
  {
    this._format = format;
    this._size = size;
  }

  /**
   * Drops attachments so the next prepare uses the requested dimensions.
   *
   * @implemented
   */
  SetSize(size)
  {
    this.ReleaseResources();
    this._size = size;
  }

  /**
   * Authored buffer size, prior to the native minimum-one clamp.
   *
   * @implemented
   */
  GetSize()
  {
    return this._size;
  }

  /**
   * Native development resource description.
   *
   * @adapted
   */
  GetDescription()
  {
    return "Tr2PickBuffer";
  }

  /**
   * Native packed ARGB clear value.
   *
   * @implemented
   */
  SetClearColor(value)
  {
    this._clearColor = value >>> 0;
  }

  /**
   * Releases both owned attachment values.
   *
   * @adapted
   */
  ReleaseResources()
  {
    this._pickTarget.Destroy();
    this._depthBuffer.Destroy();
  }

  /**
   * Explicit resource preparation replaces the absent native base-class drive.
   *
   * @adapted Registers with the device on use (KeepAlive), in place of Carbon's base constructor.
   */
  PrepareResources(context = Tr2RenderContext_GetMainThreadRenderContext())
  {
    this.KeepAlive();
    return this._pickTarget.IsValid() && this._depthBuffer.IsValid() || this._OnPrepareResources(context);
  }

  /**
   * Native render target with frequent CPU reads and a D24S8 depth attachment.
   *
   * @adapted
   */
  _OnPrepareResources(context = Tr2RenderContext_GetMainThreadRenderContext())
  {
    const size = Math.max(this._size, 1);
    if (Failed(this._pickTarget.Create__GpuUsageCpuUsage(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(size, size, 1, this._format),
      Tr2GpuUsage.RENDER_TARGET, Tr2CpuUsage.READ_OFTEN, context))) return false;
    return !Failed(this._depthBuffer.Create__GpuUsage(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(size, size, 1, PixelFormat.PIXEL_FORMAT_D24_UNORM_S8_UINT),
      Tr2GpuUsage.DEPTH_STENCIL, context));
  }

  /**
   * Binds, clears and selects the full pick-target viewport.
   *
   * @adapted
   */
  BeginRendering(initialDepth, context)
  {
    if (!this._pickTarget.IsValid() || !this._depthBuffer.IsValid()) return false;
    const esm = context.GetEffectStateManager();
    esm.PushRenderTarget__TextureAL(this._pickTarget);
    esm.PushDepthStencilBuffer__TextureAL(this._depthBuffer);
    if (Failed(context.Clear({ clearColor: true, clearDepth: true, color: this._clearColor, depth: initialDepth })))
    {
      this.EndRendering(context);
      return false;
    }
    esm.SetFullScreenViewport();
    return true;
  }

  /**
   * Restores the caller's attachment stack.
   *
   * @implemented
   */
  EndRendering(context)
  {
    const esm = context.GetEffectStateManager();
    esm.PopDepthStencilBuffer();
    esm.PopRenderTarget();
    return true;
  }

  /**
   * WebGPU's mapping is awaitable; callers submit before reaching this method.
   *
   * @adapted
   */
  async MapForReading(context)
  {
    const readback = this.CreateReadback(context);
    try
    {
      const mapped = await readback.Map(context);
      return { ...mapped, data: mapped.data ? mapped.data.slice() : null };
    }
    finally { readback.Destruct(); }
  }

  /** JS submission snapshot for polling without starting an awaited map. */
  CreateReadback(context)
  {
    return this._pickTarget.CreateReadback(Tr2TextureSubresource.create__MipLevel(0), context);
  }

  /**
   * Completes the native borrowed-map lifetime.
   *
   * @implemented
   */
  UnmapForReading(context)
  {
    if (this._pickTarget.IsValid()) this._pickTarget.UnmapForReading(context);
  }

  /**
   * Ends this object, once: its C++ destruction, level by level.
   *
   * Thin public entry. Carbon's class is not an IRoot, so it does not take IRoot's Destruct.
   *
   * @param {*} [options] Handed to an OnDestruct, where a class below this one has one.
   * @returns {boolean} True if it ran; false on a second call.
   */
  Destruct(options)
  {
    return CjsGraph.destruct(this, options);
  }

  /**
   * Replaces the native destructor and base-class unregistration.
   *
   * Carbon: ~Tr2PickBuffer (trinity/trinity/Tr2PickBuffer.cpp:18-21).
   * @adapted Retains existing JS teardown; the graph dispatches each base hook.
   * @returns {void}
   */
  _Destructor()
  {
    this.ReleaseResources();
  }
}

meta.decorateField(Tr2PickBuffer, "_size", type.int32);
meta.decorateField(Tr2PickBuffer, "_format", type.uint32);
meta.decorateField(Tr2PickBuffer, "_clearColor", type.uint32);
meta.define({
  name: "Tr2PickBuffer",
  carbon: "Tr2PickBuffer",
  capabilities: [ "destruct" ],
  inherit: [ Tr2DeviceResource ]
})(Tr2PickBuffer);

// Carbon's Tr2DeviceResource base (Tr2PickBuffer.h); JS has one base class, so it is installed.
