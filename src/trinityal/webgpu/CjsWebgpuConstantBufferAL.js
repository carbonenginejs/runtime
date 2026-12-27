// Source: trinity/trinityal/include/Tr2ConstantBufferAL.h
//   trinity/trinityal/metal/Tr2ConstantBufferALMetal.mm
//   trinity/trinityal/dx12/Tr2ConstantBufferALDx12.cpp
//
// A `Tr2ConstantBufferAL` for WebGPU - the type behind b0 and the per-object
// blocks, which until 2026-09-10 only ever landed in `Tr2ConstantBufferALStub`'s
// shadow copy and reached no device.
//
// IT OWNS NO DEVICE BUFFER, AND NEITHER DOES METAL'S. Metal's constant buffer
// is a CPU allocation and a token (`Tr2ConstantBufferALMetal.mm:42`, `:60-69`):
// `Lock` hands back the allocation and invalidates the token, `Unlock` is a
// no-op, and `SetConstants` copies the bytes into the context's per-frame
// constant ARENA and binds `(page, offset)` (`MetalWorkQueue.mm:2396-2440`).
// A buffer locked three times and drawn three times therefore lands in three
// regions, and each draw reads its own. The first version of this class owned
// one `GPUBuffer` and `writeBuffer`'d into it, which is correct for a single
// draw and wrong for a frame: every draw read the LAST write.
//
// FIELDS ARE PUBLIC AND CARBON-NAMED, for the reason recorded on
// `CjsWebgpuShaderAL`: Carbon's impl class carries public state.
import { meta } from "#schema";
import { Tr2ALMemoryType } from "#consts/graphics";
import { ALResult, Tr2ConstantUsageAL } from "#trinityal";
import { RenderContextALOf } from "../renderContextAL.js";

/**
 * The shadow's size granularity. Every uniform layout this backend reads has a
 * `minBindingSize` that is a multiple of 16 (`array<vec4<f32>, N>`), and
 * Carbon's stub rounds its mirror the same way.
 */
const ALIGNMENT = 16;

/**
 * How many constant-buffer registers a stage has.
 *
 * Carbon's Metal backend fixes this at 20 (`METAL_CONST_BUFFER_COUNT`,
 * `MetalWorkQueue.h:39`) and rejects anything past it. Kept at Carbon's number
 * rather than a WebGPU limit: this bounds the REGISTER INDEX an effect declares,
 * which the shader compiler already fixed, not the bind-group slot count.
 */
export const CONSTANT_BUFFER_REGISTERS = 20;

let nextConstantBufferId = 1;

/**
 * A `Tr2ConstantBufferAL` whose contents live in a CPU shadow copy, suballocated
 * into the frame's constant arena when they are bound.
 *
 * Carbon: Tr2ConstantBufferAL (trinity/trinityal/include/Tr2ConstantBufferAL.h:26)
 */
export class CjsWebgpuConstantBufferAL
{
  /** m_shadowCopy */
  _shadowCopy = new Uint8Array(0);

  /** m_size, the REQUESTED size; the shadow is aligned up. */
  _size = 0;

  /** m_usage */
  _usage = Tr2ConstantUsageAL.REUSABLE;

  /**
   * m_token: the arena region the shadow was last uploaded to, and for which
   * scene: Carbon's `frame`, as the arena starts each scene empty
   * (CjsWebgpuRenderContextAL._UploadConstants). `scene` is -1 after a Lock
   * (Carbon's `Invalidate`), so the next bind
   * uploads again - to a NEW region.
   *
   * PUBLIC BECAUSE THE CONTEXT WRITES IT, as Carbon's does: the upload lives on
   * the render context (`Tr2RenderContextAL::UploadConstants`) and reaches
   * straight into the buffer's impl - `buffer.m_buffer->m_token`
   * (`Tr2RenderContextMetal.mm:688-697`).
   */
  _token = { scene: -1, page: 0, offset: 0, size: 0, written: 0 };

  /** A process-unique identity, for caches and diagnostics. Zero until Create. */
  _id = 0;

  /** The shadow's leading bytes for each binding size, indexed by size / 16, made once per size; see GetShadowPrefix. */
  _prefixes = [];

  /**
   * Creates the buffer.
   *
   * @adapted
   * @param {number} size Bytes requested.
   * @param {number} usage A `Tr2ConstantUsageAL`.
   * @param {ArrayBufferView|null} initialData Initial contents, if any.
   * @param {object} renderContext The render context, Trinity's or the AL.
   * @returns {number} An `ALResult` value.
   */
  Create(size, usage, initialData, renderContext)
  {
    this.Destroy();

    const al = RenderContextALOf(renderContext);

    if (!al.IsValid()) return ALResult.E_INVALIDARG;
    if (!Number.isInteger(size) || size <= 0) return ALResult.E_INVALIDARG;
    if (usage === Tr2ConstantUsageAL.IMMUTABLE && !initialData) return ALResult.E_INVALIDARG;

    this._shadowCopy = new Uint8Array(Math.ceil(size / ALIGNMENT) * ALIGNMENT);
    this._size = size;
    this._usage = usage;
    this._id = nextConstantBufferId;
    nextConstantBufferId += 1;

    if (initialData)
    {
      const bytes = new Uint8Array(initialData.buffer, initialData.byteOffset, initialData.byteLength);

      this._shadowCopy.set(bytes.subarray(0, Math.min(bytes.length, this._shadowCopy.length)));
    }

    return ALResult.S_OK;
  }

  /**
   * Hands back the shadow to write into, and invalidates the token. The record is this buffer's own and refilled by
   * each Lock, so a caller reads it before locking the buffer again.
   *
   * @adapted
   * @param {object} [_renderContext] Unused.
   * @returns {{result: number, data: Uint8Array|null}} The shadow.
   */
  Lock(_renderContext)
  {
    const record = this._lockRecord;

    if (!this.IsValid())
    {
      record.result = ALResult.E_FAIL;
      record.data = null;
      return record;
    }

    this._token.scene = -1;

    record.result = ALResult.S_OK;
    record.data = this._shadowCopy;
    return record;
  }

  /**
   * Ours: the record Lock refills and hands back, made once per buffer.
   *
   * @type {{result: number, data: Uint8Array|null}}
   */
  _lockRecord = { result: ALResult.S_OK, data: null };

  /**
   * Metal's (`Tr2ConstantBufferALMetal.mm:72-79`): refuses an invalid buffer
   * and otherwise does nothing, since Lock already invalidated the token; the
   * upload waits for the bind.
   *
   * @implemented
   * @param {object} _renderContext The context the lock was made against; unused.
   * @returns {number} `E_INVALIDCALL` for an invalid buffer, else `S_OK`.
   */
  Unlock(_renderContext)
  {
    if (!this.IsValid())
    {
      return ALResult.E_INVALIDCALL;
    }
    return ALResult.S_OK;
  }

  /**
   * Binds this buffer at one stage and register.
   *
   * Metal's context delegates to the buffer for this
   * (`Tr2RenderContextMetal.mm:664-677` → `Tr2ConstantBufferALMetal.mm:81-92`),
   * and the buffer records itself on the work queue only when it has storage;
   * the upload itself happens when the draw emits its bindings.
   *
   * @adapted Metal's work queue keeps `m_constantBuffers`; ours is the render
   *   context's `_constantBuffers`, written here as Metal's impl writes its
   *   queue, by friend access.
   * @param {number} shaderType A `ShaderType`.
   * @param {number} constantIndex The constant-buffer register.
   * @param {object} renderContext The abstraction-layer context to bind on, as Metal's `Tr2RenderContextAL&`; its only
   *   caller passes itself.
   * @returns {number} `S_OK`.
   */
  SetConstants(shaderType, constantIndex, renderContext)
  {
    if (this.IsValid())
    {
      renderContext._constantBuffers[shaderType * CONSTANT_BUFFER_REGISTERS + constantIndex] = this;
    }

    return ALResult.S_OK;
  }

  /**
   * Whether the buffer has a shadow copy, which `Create` gives it.
   *
   * @implemented
   * @returns {boolean} True while the shadow copy is not empty.
   */
  IsValid()
  {
    return this._shadowCopy.length !== 0;
  }

  /**
   * The requested size, as Carbon's `GetSize` reports it.
   *
   * @implemented
   * @returns {number} Bytes; zero before Create and after Destroy.
   */
  GetSize()
  {
    return this._size;
  }

  /**
   * The shadow's first `size` bytes (all of it when the shadow is shorter), as a view made once per size: what a
   * binding of that size reads, which is all the context uploads for a draw. Ours: Carbon's Metal and DX12 upload
   * the whole shadow on every bind; see CjsWebgpuRenderContextAL._EmitBindGroups.
   *
   * @param {number} size The binding's size in bytes, a multiple of 16.
   * @returns {Uint8Array} The leading bytes, borrowed; valid until the next Create or Destroy.
   */
  GetShadowPrefix(size)
  {
    const index = size >> 4;
    let prefix = this._prefixes[index];
    if (prefix === undefined)
    {
      prefix = this._shadowCopy.subarray(0, Math.min(size, this._shadowCopy.length)); // alloc: once per binding size
      this._prefixes[index] = prefix;
    }
    return prefix;
  }

  /**
   * Releases the shadow copy and its arena token, leaving the buffer invalid.
   *
   * @implemented
   */
  Destroy()
  {
    this._shadowCopy = new Uint8Array(0);
    this._prefixes.length = 0;
    this._size = 0;
    this._token = { scene: -1, page: 0, offset: 0, size: 0, written: 0 };
    this._id = 0;
  }

  /**
   * Where the buffer lives, which is managed memory, not the device.
   *
   * @implemented
   * @returns {number} `Tr2ALMemoryType.AL_MEMORY_MANAGED`.
   */
  GetMemoryClass()
  {
    return Tr2ALMemoryType.AL_MEMORY_MANAGED;
  }

  /**
   * Fills in a device-resource description.
   *
   * @adapted
   * @param {object} description The description to fill.
   * @returns {object} The description, filled.
   */
  Describe(description)
  {
    if (!description) return description;

    description.memoryClass = this.GetMemoryClass();
    description.size = this._shadowCopy.length;

    return description;
  }

  /**
   * Nothing device-side carries a label; the arena pages are shared.
   *
   * @adapted
   * @param {string} _name The debug name; unused.
   * @returns {number} `S_OK`.
   */
  SetName(_name)
  {
    return ALResult.S_OK;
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
// Donor: metal/Tr2ConstantBufferALMetal.mm. Create keeps a 16-aligned shadow copy and an id, and copies at most the shadow's length of initialData. Lock returns { result, data } and E_FAIL (Metal E_INVALIDCALL). Unlock does not check validity. Describe writes memoryClass and size, not type, size and name. SetName does not store the name.
meta.define("CjsWebgpuConstantBufferAL")(CjsWebgpuConstantBufferAL);
