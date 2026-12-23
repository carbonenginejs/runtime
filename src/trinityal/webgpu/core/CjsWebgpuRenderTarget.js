import { BeClasses } from "#exposure/registry";
// Attachment and target ownership for the WebGPU backend.
import { meta } from "#schema";
//
// Carbon's target model is a render context that owns its swap chain and
// depth-stencil surface. WebGPU's is a render-pass descriptor with FIXED
// attachments, decided before the pass opens and unchangeable inside it, so
// there is nothing to port line for line - the divergence table already records
// this as one of the places the two backends legitimately differ in
// implementation while agreeing on the frame progression.
//
// What this owns: canvas configuration, the depth attachment, the multisample
// attachment, and their size. What it deliberately does not own: when a frame
// happens, which passes exist, or what is drawn. Those belong to the AL work
// queue (CjsWebgpuWorkQueue) and to Trinity's steps.
//
// CLEARING IS A LOAD OPERATION on an attachment, never a draw, which is what
// lets a later pass over the same target composite by loading instead.
//
// THREE THINGS THAT MUST FAIL LOUDLY, because each is silent otherwise.
//
// 1. A canvas texture view is valid for ONE frame. WebGPU replaces the texture
//    behind `getCurrentTexture()` at presentation, so a view cached across
//    frames refers to a texture that is gone. Reusing one is rejected here
//    rather than surfacing as a validation error from a pass whose descriptor
//    looks correct.
// 2. Depth and colour attachments must agree on size and sample count exactly.
//    A stale depth attachment after a resize is the classic version of this,
//    and beginRenderPass reports it far from the resize that caused it.
// 3. Everything is bound to a device generation. After device loss the context
//    must be reconfigured and every attachment recreated; an attachment from
//    the previous device is not repairable.
//
// PRESENTATION IS NOT A CALL. Carbon presents the previous frame at the top of
// the next tick through Tr2RenderContextAL::Present. WebGPU has no present:
// the browser presents a configured canvas after the queue submission that drew
// into its current texture. So the engine-side tick wrapper has a Present step
// for WebGL and genuinely nothing to do here, and that asymmetry is expected
// rather than a missing port.

import { CjsWebgpuDevice } from "../CjsWebgpuDevice.js";
import { CreateTextureReadback } from "../CjsWebgpuTextureAL.js";
import { RenderContextALOf } from "../../renderContextAL.js";
import { Tr2ReadbackAL } from "../../Tr2ReadbackAL/Tr2ReadbackAL.js";
import { PixelFormat, TextureType } from "#consts/render-context";
import { BitmapDimensions as Tr2BitmapDimensions } from "#imageio";

/**
 * The Carbon pixel format behind each format a canvas can be configured with.
 *
 * SHORT ON PURPOSE. `GPUCanvasContext.configure` accepts only `bgra8unorm`,
 * `rgba8unorm` and their sRGB view formats, so this is the whole domain rather
 * than a partial table someone should extend later.
 */
export const CANVAS_PIXEL_FORMAT = Object.freeze({
  "bgra8unorm": PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM,
  "bgra8unorm-srgb": PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM_SRGB,
  "rgba8unorm": PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM,
  "rgba8unorm-srgb": PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM_SRGB
});

function fail(message)
{
  const error = new Error(`CjsWebgpuRenderTarget: ${message}`);
  error.code = "CJS_WEBGPU_RENDER_TARGET_INVALID";
  throw error;
}


function positiveSize(value, name)
{
  if (!Number.isInteger(value) || value < 1)
  {
    fail(`${name} must be a positive integer`);
  }
  return value;
}


/** Owns a WebGPU presentation surface and its per-frame attachments. */
export class CjsWebgpuRenderTarget
{
  /** The WebGPU device holder the target presents with. */
  _webgpu = null;

  /** The canvas the context comes from, when no context was given. */
  _canvas = null;

  /** The canvas's WebGPU context, given or taken from the canvas on configure. */
  _context = null;

  /** The canvas texture format. */
  _format = null;

  /** The canvas alpha mode: opaque or premultiplied. */
  _alphaMode = "opaque";

  /** Texture usage flags added to RENDER_ATTACHMENT when the canvas is configured. */
  _extraUsage = 0;

  /** The `GPUTextureUsage` constants; set by the constructor. */
  _textureUsage = null;

  /** The `navigator.gpu`-like object, for the preferred canvas format; set by the constructor. */
  _gpu = null;

  /** The multisample count; above 1, a multisampled texture resolves into the canvas. */
  _sampleCount = 1;

  /** The depth texture format, or null for no depth. */
  _depthFormat = null;

  /** The canvas width in pixels at the last configure. */
  _width = 0;

  /** The canvas height in pixels at the last configure. */
  _height = 0;

  /** The device generation the target was configured for; a newer one configures it again. */
  _generation = 0;

  /** The depth texture and its view, or null. */
  _depth = null;

  /** The multisampled colour texture and its view, or null. */
  _multisample = null;

  /** The canvas frame acquired for this presentation, or null. */
  _frame = null;

  /** Whether the target is destroyed. */
  _destroyed = false;

  /**
   * @param {CjsWebgpuDevice} webgpu Canonical WebGPU device.
   * @param {object} options Target options.
   * @param {object} options.canvas Canvas or OffscreenCanvas to present to.
   * @param {object} [options.context] Pre-acquired WebGPU canvas context.
   * @param {string} [options.format] Presentation format; defaults to the
   *   browser's preferred canvas format.
   * @param {string} [options.alphaMode="opaque"] Canvas alpha mode.
   * @param {number} [options.sampleCount=1] Multisample count.
   * @param {string} [options.depthFormat] Depth attachment format, or omitted
   *   for a colour-only target.
   * @param {object} [options.textureUsage] GPUTextureUsage constants.
   * @param {object} [options.gpu] `navigator.gpu`-like object, for the
   *   preferred canvas format.
   * @param {number} [options.extraUsage] Extra `GPUTextureUsage` bits for the
   *   surface - `COPY_SRC` when the frame has to be read back and counted.
   */
  constructor(webgpu, options = {})
  {
    if (!(webgpu instanceof CjsWebgpuDevice))
    {
      fail("webgpu boundary must be a CjsWebgpuDevice");
    }
    this._webgpu = webgpu;
    this._canvas = options.canvas ?? null;
    this._context = options.context ?? null;

    if (!this._context && !this._canvas) fail("a canvas or a context is required");

    this._textureUsage = options.textureUsage || globalThis.GPUTextureUsage || null;
    this._gpu = options.gpu ?? (globalThis.navigator ?? {}).gpu ?? null;
    this._alphaMode = options.alphaMode ?? "opaque";
    this._sampleCount = options.sampleCount ?? 1;
    this._depthFormat = options.depthFormat ?? null;
    this._format = options.format ?? null;
    this._extraUsage = options.extraUsage ?? 0;
  }

  /**
   * The presentation format the canvas is configured with.
   *
   * @returns {string|null} A `GPUTextureFormat`, or null before one is chosen.
   */
  GetFormat()
  {
    return this._format;
  }

  /**
   * The depth attachment's format, or null when there is no depth.
   *
   * The field existed from the start and nothing could read it, so the value
   * reached a pipeline only by being passed separately into the batch
   * resolver's constructor. A pipeline description assembled from bound state
   * has no constructor to receive it, and asking the target that owns it is
   * both shorter and impossible to disagree with.
   *
   * @returns {string|null} A `GPUTextureFormat`, or null.
   */
  GetDepthFormat()
  {
    return this._depthFormat;
  }

  /**
   * The current attachment size.
   *
   * @returns {{width: number, height: number}} A new object with the width and height in pixels.
   */
  GetSize()
  {
    return { width: this._width, height: this._height };
  }

  // CARBON'S TEXTURE ACCESSORS, so this can BE a bound render target rather
  // than needing an adapter to become one. `Tr2TextureAL` answers `GetWidth`
  // and `GetHeight`, and the abstraction layer resets the viewport from
  // whatever is bound at slot zero by asking exactly those two questions
  // (`Tr2RenderContextMetal.mm:762-766`). Without them a target has to be
  // wrapped at every call site, and the first one that forgets gets a viewport
  // left at the previous pass's size - the 2048 shadow-map defect.

  /**
   * The bound width, as `Tr2TextureAL::GetWidth` answers it.
   *
   * @returns {number} Width in pixels.
   */
  GetWidth()
  {
    return this._width;
  }

  /**
   * The bound height, as `Tr2TextureAL::GetHeight` answers it.
   *
   * @returns {number} Height in pixels.
   */
  GetHeight()
  {
    return this._height;
  }

  // THE READ SIDE OF `Tr2TextureAL`, because Carbon's back buffer is one
  // (`Tr2RenderContextDx11.h:307`): a copy of the frame, such as
  // `Tr2HostBitmap.CopyFromRenderTarget`, reads it as it reads any texture. What
  // it reads is this frame's canvas texture, which the canvas is configured to
  // copy from (`COPY_SRC`).

  /**
   * The back buffer's description: a 2D, single-mip `Tr2BitmapDimensions` of the canvas size and format.
   *
   * @returns {Tr2BitmapDimensions} The description.
   */
  GetDesc()
  {
    return Tr2BitmapDimensions.create__WidthHeightMipCountFormat(this._width, this._height, 1, CANVAS_PIXEL_FORMAT[this._format]);
  }

  /**
   * Whether a frame's canvas texture is held, as `Tr2TextureAL::IsValid` answers.
   *
   * @returns {boolean} True while the acquired frame is still valid.
   */
  IsValid()
  {
    return this._frame !== null && this._frame.valid;
  }

  /**
   * `TEX_TYPE_2D`, as `Tr2TextureAL::GetType` answers.
   *
   * @returns {number} `TextureType.TEX_TYPE_2D`.
   */
  GetType()
  {
    return TextureType.TEX_TYPE_2D;
  }

  /**
   * One mip, as `Tr2TextureAL::GetTrueMipCount` answers.
   *
   * @returns {number} 1.
   */
  GetTrueMipCount()
  {
    return 1;
  }

  /**
   * Copies this frame's canvas texture into a readback, as `Tr2TextureAL::CreateReadback` does for a texture: the
   * backend readback in the `Tr2ReadbackAL` that owns it, empty without a frame or for a region outside it. The copy
   * is encoded before anything awaits, so it reads the frame the canvas texture belongs to.
   *
   * @param {Tr2TextureSubresource} region One subresource of the description.
   * @param {object} renderContext The render context the copy is issued on.
   * @returns {Tr2ReadbackAL} The readback; its owner ends it with `Destruct`.
   */
  CreateReadback(region, renderContext)
  {
    const al = RenderContextALOf(renderContext);
    const desc = this.GetDesc();
    const copies = this.IsValid() && al.IsValid() && region.IsValidForBitmap(desc) && region.IsSingleSubresource();
    return new Tr2ReadbackAL({ implementation: copies
      ? CreateTextureReadback(this._frame.texture, desc, region, al, this._webgpu) : null });
  }

  /**
   * The canvas target is bound as a depth stencil too (its own depth), so it
   * answers the depth-shadow copy the context requests on unbind
   * (`CjsWebgpuTextureAL.EncodeDepthShadowCopy`): nothing samples the canvas
   * depth, so there is nothing to copy.
   *
   * @returns {boolean} False; no copy was encoded.
   */
  EncodeDepthShadowCopy()
  {
    return false;
  }

  /**
   * The multisample count every attachment is created with.
   *
   * @returns {number} The sample count; `Configure` accepts only 1 or 4.
   */
  GetSampleCount()
  {
    return this._sampleCount;
  }

  /**
   * Configures the canvas context and sizes every attachment.
   *
   * Idempotent for an unchanged size, sample count, format and device
   * generation, so a caller may invoke it each frame without recreating
   * anything. A generation change reconfigures unconditionally, because the
   * previous device's configuration does not carry over. A new
   * `sampleCount` rebuilds the colour and depth attachments, so a host can
   * multisample one view (the character preview) and not another (the space
   * scene, which has its own anti-aliasing).
   *
   * @param {object} [options]
   * @param {number} [options.width] Backing width; defaults to the current one.
   * @param {number} [options.height] Backing height; defaults to the current one.
   * @param {number} [options.sampleCount] Multisample count; defaults to the current one.
   * @returns {this} The target.
   */
  Configure(options = {})
  {
    this._AssertLive();

    const width = positiveSize(options.width ?? this._width, "width");
    const height = positiveSize(options.height ?? this._height, "height");
    const sampleCount = options.sampleCount ?? this._sampleCount;
    if (sampleCount !== 1 && sampleCount !== 4) fail("WebGPU multisamples a canvas at 1 or 4 samples");
    const generation = this._webgpu.GetGeneration();
    const device = this._webgpu.GetDevice();

    if (!this._context)
    {
      this._context = this._canvas.getContext("webgpu");
      if (!this._context) fail("the canvas does not provide a webgpu context");
    }

    if (!this._format)
    {
      if (options.format) this._format = options.format;
      else if (this._gpu !== null) this._format = this._gpu.getPreferredCanvasFormat();
      else fail("a presentation format is required when the browser reports no preferred one");
    }

    const changed = generation !== this._generation
      || width !== this._width
      || height !== this._height
      || sampleCount !== this._sampleCount;

    if (!changed) return this;

    // The canvas backing store drives the surface size, so it is set before the
    // context is configured rather than after.
    if (this._canvas)
    {
      this._canvas.width = width;
      this._canvas.height = height;
    }

    const usage = this._RequireUsage();

    // EXTRA USAGE IS THE CALLER'S TO ASK FOR, because the surface is theirs to
    // read. A frame that has to be counted back needs COPY_SRC, and hardcoding
    // RENDER_ATTACHMENT alone silently makes that impossible - the readback
    // fails at copy time, long after the configure that caused it. Defaults to
    // nothing extra, so nobody pays for a capability they did not ask for.
    this._context.configure({
      device,
      format: this._format,
      alphaMode: this._alphaMode,
      usage: usage.RENDER_ATTACHMENT | (this._extraUsage ?? 0)
    });

    this._width = width;
    this._height = height;
    this._sampleCount = sampleCount;
    this._generation = generation;
    this._ReleaseAttachments();
    this._CreateAttachments(device, usage);
    this._frame = null;

    return this;
  }

  /**
   * Acquires this frame's colour texture view and the matching attachments.
   *
   * A new frame invalidates the previous one. The returned record is the only
   * legal source of a view for the frame it belongs to.
   *
   * @returns {{valid: boolean, generation: number, texture: GPUTexture, colorView: GPUTextureView, resolveView: GPUTextureView|null, depthView: GPUTextureView|null}} A copy of the frame record; with multisampling `colorView` is the multisample attachment and `resolveView` the canvas.
   */
  AcquireFrame()
  {
    this._AssertLive();
    if (!this._context || !this._width) fail("Configure must run before a frame is acquired");
    if (this._generation !== this._webgpu.GetGeneration())
    {
      fail("the device generation changed; Configure must run again before acquiring a frame");
    }

    const texture = this._context.getCurrentTexture();
    if (!texture) fail("the canvas context returned no current texture");

    if (this._frame) this._frame.valid = false;

    const view = texture.createView();
    this._frame = {
      valid: true,
      generation: this._generation,
      // The canvas texture itself, which a readback copies (CreateReadback).
      texture,
      // With multisampling the pass renders into the multisample attachment and
      // resolves into the canvas; without it the canvas is the render target.
      colorView: this._multisample ? this._multisample.view : view,
      resolveView: this._multisample ? view : null,
      depthView: this._depth ? this._depth.view : null
    };

    return { ...this._frame };
  }

  /**
   * Builds a render-pass descriptor for an acquired frame.
   *
   * `clearColor` omitted means the colour attachment LOADS rather than clears,
   * which is how a second pass over the same target composites. The divergence
   * decision prefers attachment load operations to an explicit clear operation,
   * so clearing is expressed here and never as a separate draw.
   *
   * @param {object} frame A frame record `AcquireFrame` returned for the current frame.
   * @param {object} [options] Pass options.
   * @param {string} [options.label] The pass label.
   * @param {object} [options.clearColor] A `GPUColor` to clear to; omitted loads.
   * @param {number} [options.clearDepth] A depth to clear to; omitted loads. Throws on a target without depth.
   * @param {boolean} [options.discardDepth] Discards depth at the end of the pass instead of storing it.
   * @returns {object} A `GPURenderPassDescriptor`.
   */
  CreateRenderPassDescriptor(frame, options = {})
  {
    this._AssertLive();
    this._AssertFrame(frame);

    const clearColor = options.clearColor ?? null;
    const colorAttachment = {
      view: frame.colorView,
      loadOp: clearColor ? "clear" : "load",
      storeOp: "store"
    };
    if (clearColor) colorAttachment.clearValue = clearColor;
    if (frame.resolveView) colorAttachment.resolveTarget = frame.resolveView;

    const descriptor = {
      label: options.label,
      colorAttachments: [ colorAttachment ]
    };

    if (frame.depthView)
    {
      const clearDepth = options.clearDepth;
      descriptor.depthStencilAttachment = {
        view: frame.depthView,
        depthLoadOp: clearDepth === undefined ? "load" : "clear",
        depthStoreOp: options.discardDepth ? "discard" : "store",
        ...(clearDepth === undefined ? {} : { depthClearValue: clearDepth })
      };
    }
    else if (options.clearDepth !== undefined)
    {
      fail("clearDepth was given but this target has no depth attachment");
    }

    return descriptor;
  }

  /**
   * Applies viewport and scissor to an open pass.
   *
   * Both default to the whole target. WebGPU treats these as encoder state
   * inside a pass rather than as context state, so they are applied per pass
   * and never persist across one.
   *
   * @param {GPURenderPassEncoder} pass The open pass.
   * @param {object} [options] The rectangles.
   * @param {object} [options.viewport] `{x, y, width, height, minDepth, maxDepth}` inside the target; the whole target when omitted.
   * @param {object} [options.scissor] `{x, y, width, height}` inside the target; the whole target when omitted.
   * @returns {this} The target.
   */
  ApplyViewport(pass, options = {})
  {
    this._AssertLive();

    const viewport = options.viewport ?? null;
    const scissor = options.scissor ?? null;

    if (viewport)
    {
      this._AssertInside(viewport, "viewport");
      pass.setViewport(
        viewport.x, viewport.y, viewport.width, viewport.height,
        viewport.minDepth ?? 0, viewport.maxDepth ?? 1
      );
    }
    else
    {
      pass.setViewport(0, 0, this._width, this._height, 0, 1);
    }

    if (typeof pass.setScissorRect !== "function") return this;

    if (scissor)
    {
      this._AssertInside(scissor, "scissor");
      pass.setScissorRect(scissor.x, scissor.y, scissor.width, scissor.height);
    }
    else
    {
      pass.setScissorRect(0, 0, this._width, this._height);
    }

    return this;
  }

  /**
   * Generic lifetime dispatch while retaining the existing fluent public return.
   *
   * @returns {this} The target.
   */
  Destruct()
  {
    BeClasses.graph.desMan._End(this);
    return this;
  }

  /**
   * Releases every attachment this target created. The canvas is the caller's.
   *
   * Preserves the existing browser surface and attachment ownership.
   */
  OnDestruct()
  {
    if (this._destroyed) return;
    this._destroyed = true;
    if (this._frame) this._frame.valid = false;
    this._frame = null;
    this._ReleaseAttachments();
    // Unconfiguring returns the surface; the canvas element itself is not ours
    // to remove, and a caller may configure a new target against it.
    if (this._context !== null) this._context.unconfigure();
  }

  /**
   * Creates owned multisample and depth attachments for the current size.
   *
   * The multisample attachment exists only above one sample, the depth only with a depth format.
   *
   * @param {GPUDevice} device The device to create them on.
   * @param {object} usage The `GPUTextureUsage` flags.
   */
  _CreateAttachments(device, usage)
  {
    if (this._sampleCount > 1)
    {
      const texture = device.createTexture({
        label: "CjsWebgpuRenderTarget.multisample",
        size: { width: this._width, height: this._height, depthOrArrayLayers: 1 },
        sampleCount: this._sampleCount,
        format: this._format,
        usage: usage.RENDER_ATTACHMENT
      });
      this._multisample = { texture, view: texture.createView() };
    }

    if (this._depthFormat)
    {
      // Same size and sample count as the colour attachment, which is what
      // beginRenderPass validates and what a stale depth texture violates.
      const texture = device.createTexture({
        label: "CjsWebgpuRenderTarget.depth",
        size: { width: this._width, height: this._height, depthOrArrayLayers: 1 },
        sampleCount: this._sampleCount,
        format: this._depthFormat,
        usage: usage.RENDER_ATTACHMENT
      });
      this._depth = { texture, view: texture.createView() };
    }
  }

  /**
   * Destroys and forgets every owned attachment.
   *
   * The depth and multisample textures are destroyed and their fields cleared.
   */
  _ReleaseAttachments()
  {
    if (this._depth !== null) this._depth.texture.destroy();
    if (this._multisample !== null) this._multisample.texture.destroy();
    this._depth = null;
    this._multisample = null;
  }

  /**
   * Gets the validated texture-usage vocabulary supplied by the host.
   *
   * @returns {object} The `GPUTextureUsage` flags; throws when `RENDER_ATTACHMENT` is not an integer.
   */
  _RequireUsage()
  {
    const usage = this._textureUsage;
    if (!usage || !Number.isInteger(usage.RENDER_ATTACHMENT))
    {
      fail("the GPUTextureUsage RENDER_ATTACHMENT constant is required");
    }
    return usage;
  }

  /**
   * Throws when this target has already been destroyed.
   *
   * Returns quietly otherwise.
   */
  _AssertLive()
  {
    if (this._destroyed) fail("the render target is destroyed");
  }

  // Ordered so the message names the actual problem. A frame invalidated by a
  // later acquire, a resize or a device loss is STALE, and saying "no frame" of
  // one the caller is holding sends them looking in the wrong place.
  /**
   * Validates that a frame belongs to the target's current generation.
   *
   * @param {object} frame A frame record from `AcquireFrame`; throws unless it is the current, valid frame.
   */
  _AssertFrame(frame)
  {
    if (!frame || typeof frame !== "object") fail("a frame acquired from this target is required");
    if (!this._frame || !this._frame.valid
      || frame.generation !== this._generation
      || frame.colorView !== this._frame.colorView)
    {
      fail("the frame is stale; a canvas texture view is valid for one frame only");
    }
  }

  /**
   * Validates that one viewport or scissor rectangle lies inside the target.
   *
   * @param {{x: number, y: number, width: number, height: number}} rect The rectangle; throws on a negative, non-finite or outside bound.
   * @param {string} name What the rectangle is, for the error message.
   */
  _AssertInside(rect, name)
  {
    const values = [ rect.x, rect.y, rect.width, rect.height ];
    if (values.some((value) => !Number.isFinite(value) || value < 0))
    {
      fail(`${name} must have non-negative finite bounds`);
    }
    if (rect.x + rect.width > this._width || rect.y + rect.height > this._height)
    {
      fail(`${name} exceeds the ${this._width}x${this._height} target`);
    }
  }
}


meta.define({ name: "CjsWebgpuRenderTarget" })(CjsWebgpuRenderTarget);
