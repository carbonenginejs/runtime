// Source: trinity/trinityal/metal/Tr2TextureALMetal.h
// Source: trinity/trinityal/metal/Tr2TextureALMetal.mm
import { meta } from "#schema";
import { Tr2DeviceResourceAL } from "../Tr2DeviceResourceAL/index.js";
import { Tr2ALMemoryType } from "#consts/graphics";
import { ALResult } from "../ALResult.js";

/** A texture snapshot whose readiness follows WebGPU staging-buffer completion.
 *
 * Carbon: Tr2ReadbackAL (trinity/trinityal/metal/Tr2TextureALMetal.h:14)
 */
export class Tr2ReadbackALWebgpu extends Tr2DeviceResourceAL
{
  /** Ours: the mapped GPU buffer the texture was copied into. */
  _buffer = null;
  /** Ours: a view of the mapped buffer, null until it maps. */
  _data = null;
  /** Ours: the bytes per row of _data. */
  _rowPitch = 0;
  /** Ours: settles when the buffer has mapped, for a Map that waits. */
  _completion = null;
  /** Ours: the render context that releases the buffer after use. */
  _context = null;

  /**
   * Mapping starts after the owning context submits the copy. Unlike Metal,
   * WebGPU cannot block; the completion resolves even when mapping fails.
   *
   * @param {GPUBuffer} buffer The staging buffer the texture is copied into; mapped for reading after the copy submits.
   * @param {number} rowPitch Bytes per row in the buffer.
   * @param {object} context The render context whose `ReleaseLater` starts the map and releases the buffer.
   */
  constructor(buffer, rowPitch, context)
  {
    super();
    this._buffer = buffer;
    this._rowPitch = rowPitch;
    this._context = context;
    this._completion = new Promise(resolve =>
    {
      context.ReleaseLater(() =>
      {
        if (!this._buffer)
        {
          resolve();
          return;
        }
        Promise.resolve().then(() => buffer.mapAsync(1)).then(() =>
        {
          if (this._buffer === buffer) this._data = new Uint8Array(buffer.getMappedRange()); // alloc: view owned by the mapped readback.
        }).catch(() => this.Destroy()).finally(resolve);
      });
    });
  }

  /**
   * True only after this copy's actual map completes, without a frame estimate.
   *
   * @adapted WebGPU reports a copy's completion only through mapAsync, so ready means this copy's map has completed
   * @param {object} _renderContext The primary context; unused.
   * @returns {boolean} True when valid and mapped.
   */
  IsReady(_renderContext)
  {
    return this.IsValid() && this._data !== null;
  }

  /**
   * A destroyed or failed staging buffer cannot yield a result.
   *
   * @implemented
   * @returns {boolean} True while the staging buffer is held.
   */
  IsValid()
  {
    return this._buffer !== null;
  }

  /**
   * Ready maps return directly; pending maps await this request, never an older one.
   *
   * @adapted a page cannot block, so a map still pending returns a promise of the result
   * @param {object} renderContext The primary context, passed on to `IsReady`.
   * @returns {{result: number, data: Uint8Array|null, pitch: number}|Promise<{result: number, data: Uint8Array|null, pitch: number}>} The mapping, or a promise of it while the map is pending; `E_INVALIDCALL` when invalid.
   */
  Map(renderContext)
  {
    if (!this.IsValid()) return { result: ALResult.E_INVALIDCALL, data: null, pitch: 0 };
    if (!this.IsReady(renderContext)) return this._completion.then(() => this.Map(renderContext));
    return { result: ALResult.S_OK, data: this._data, pitch: this._rowPitch };
  }

  /**
   * Cancels pending mapping and releases storage after queued copy commands submit.
   *
   * @adapted a WebGPU buffer destroyed before its copy is submitted voids the submit, so destruction waits for the submit
   */
  Destroy()
  {
    const buffer = this._buffer;
    this._buffer = null;
    this._data = null;
    if (buffer) this._context.ReleaseLater(() => buffer.destroy());
    super.Destroy();
  }

  /**
   * Like the native readback, contributes no additional inventory fields.
   *
   * @implemented
   * @param {object} _description The description to fill in; left unchanged.
   */
  Describe(_description)
  {
  }

  /**
   * Matches native staging storage's managed memory class.
   *
   * @implemented
   * @returns {number} `Tr2ALMemoryType.AL_MEMORY_MANAGED`.
   */
  GetMemoryClass()
  {
    return Tr2ALMemoryType.AL_MEMORY_MANAGED;
  }
}

meta.define({
  name: "Tr2ReadbackALWebgpu",
  chainTo: Tr2DeviceResourceAL
})(Tr2ReadbackALWebgpu);
