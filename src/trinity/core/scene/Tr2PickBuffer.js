// Source: trinity/trinity/Tr2PickBuffer.h
// Source: trinity/trinity/Tr2PickBuffer.cpp
import { type, meta } from "#schema";
import { Tr2TextureAL, Tr2BitmapDimensions, Tr2TextureSubresource, Failed, ALResult } from "#trinityal";
import { PixelFormat, Tr2GpuUsage, Tr2CpuUsage } from "#consts/render-context";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { Tr2DeviceResource } from "../device/Tr2DeviceResource.js";

/**
 * Native picking attachments and their explicit device-resource lifetime.
 *
 * @carbon
 */
export class Tr2PickBuffer extends Tr2DeviceResource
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

  /** Infrastructure lives until explicit teardown, never idle purge. */
  _neverPurge = true;

  /**
   * Carbon: Tr2PickBuffer::Tr2PickBuffer (trinity/trinity/Tr2PickBuffer.cpp:10-15).
   * @adapted The native lock object is unnecessary in JavaScript. Carbon's Tr2DeviceResource base constructor
   *   registers with the device (Tr2DeviceResource.cpp:10-13); here the class constructs inert and registers on
   *   use, through the base's IsGood.
   * @param {number} [format] The pick target's `PixelFormat`; unknown by default.
   * @param {number} [size=1] The pick target's width and height in pixels.
   */
  constructor(format = PixelFormat.PIXEL_FORMAT_UNKNOWN, size = 1)
  {
    super();
    this._format = format;
    this._size = size;
  }

  /**
   * Drops attachments so the next prepare uses the requested dimensions.
   *
   * @param {number} size The width and height in pixels.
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
   * @returns {number} The size in pixels.
   * @implemented
   */
  GetSize()
  {
    return this._size;
  }

  /**
   * Native development resource description.
   *
   * @adapted JavaScript has no reference parameters: answers the string
   */
  GetDescription()
  {
    return "Tr2PickBuffer";
  }

  /**
   * Native packed ARGB clear value.
   *
   * @param {number} value The clear colour, a 32-bit ARGB word.
   * @implemented
   */
  SetClearColor(value)
  {
    this._clearColor = value >>> 0;
  }

  /**
   * Releases both owned attachment values.
   *
   * @adapted JavaScript has no destructors: both textures are destroyed explicitly where Carbon assigns empty ones;
   *   Carbon's unused TriStorage parameter is not declared
   */
  ReleaseResources()
  {
    this._pickTarget.Destroy();
    this._depthBuffer.Destroy();
  }

  /**
   * Native render target with frequent CPU reads and a D24S8 depth attachment.
   *
   * @param {object} [context] The context to create against; the main-thread context by default.
   * @returns {boolean} False when either texture cannot be created.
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
   * Carbon Tr2PickBuffer::BeginRendering (cpp:51-67): binds the pick target and depth buffer, clears them and selects
   * the full pick-target viewport.
   *
   * Bug (Tr2PickBuffer.cpp:59-62; Carbon known defect CE-405): a failed clear returns false with both still pushed,
   * and the callers return without EndRendering (ITr2PickableScene.cpp:295-298, Tr2PrimitiveScene.cpp:231-234).
   *
   * @implemented
   * @param {number} initialDepth The depth to clear to.
   * @param {object} context The render context to bind on.
   * @returns {boolean} False when the pick target is not valid or the clear fails.
   * @carbon
   */
  BeginRendering(initialDepth, context)
  {
    if (!this._pickTarget.IsValid()) return false;

    const esm = context.GetEffectStateManager();
    esm.PushRenderTarget__TextureAL(this._pickTarget);
    esm.PushDepthStencilBuffer__TextureAL(this._depthBuffer);

    if (Failed(context.Clear({ clearColor: true, clearDepth: true, color: this._clearColor, depth: initialDepth }))) return false;

    esm.SetFullScreenViewport();
    return true;
  }

  /**
   * Restores the caller's attachment stack.
   *
   * @param {object} context The render context to restore.
   * @returns {boolean} Always true.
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
   * WebGPU's mapping is awaitable; callers submit before reaching this method. A pick target that is not valid, as
   * after a device loss, answers a failed mapping (Tr2PickBuffer.cpp:83-87).
   *
   * @param {object} context The render context the readback is made on.
   * @returns {Promise<object>} The mapping, with a copy of its data, or null data.
   * @adapted a WebGPU readback is asynchronous: returns a Promise of the mapping with a copy of its data where Carbon
   *   answers a bool and writes data and pitch through reference parameters, so Carbon's false is an E_INVALIDCALL
   *   mapping, as an invalid readback answers. The readback is made and destroyed inside the call
   */
  async MapForReading(context)
  {
    if (!this._pickTarget.IsValid())
    {
      // This could happen if device is lost (cpp:85).
      return { result: ALResult.E_INVALIDCALL, data: null, pitch: 0 };
    }

    const readback = this.CreateReadback(context);
    try
    {
      const mapped = await readback.Map(context);
      return { ...mapped, data: mapped.data ? mapped.data.slice() : null };
    }
    finally { readback.Destruct(); }
  }

  /**
   * JS submission snapshot for polling without starting an awaited map.
   *
   * @param {object} context The render context the readback is made on.
   * @returns {*} The pick target's readback of mip 0.
   */
  CreateReadback(context)
  {
    return this._pickTarget.CreateReadback(Tr2TextureSubresource.create__MipLevel(0), context);
  }

  /**
   * Completes the native borrowed-map lifetime.
   *
   * @param {object} context The render context the target was mapped on.
   * @implemented
   */
  UnmapForReading(context)
  {
    if (this._pickTarget.IsValid()) this._pickTarget.UnmapForReading(context);
  }

  /**
   * Carbon: ~Tr2PickBuffer (trinity/trinity/Tr2PickBuffer.cpp:18-21): releases both attachments. The
   * Tr2DeviceResource level's _Destructor unregisters it.
   *
   * @implemented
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
  inherit: [ Tr2DeviceResource ]
})(Tr2PickBuffer);
