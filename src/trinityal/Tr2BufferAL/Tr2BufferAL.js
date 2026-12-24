// Source: trinity/trinityal/include/Tr2BufferAL.h
// Source: trinity/trinityal/src/Tr2BufferAL.cpp
import { meta } from "#schema";
import { Tr2ALMemoryType } from "#consts/graphics";
import { ALResult, Failed } from "../ALResult.js";
import { RenderContextALOf } from "../renderContextAL.js";
import { Tr2BufferDescriptionAL } from "./Tr2BufferDescriptionAL.js";
import { guid } from "#exposure/guid";

const emptyDescription = new Tr2BufferDescriptionAL();

/**
 * An explicitly owned buffer value sharing one backend implementation.
 *
 * @carbon
 */
export class Tr2BufferAL
{
  /**
   * Native shared_ptr control block; null represents the uncreated value.
   *
   * @carbon
   */
  _buffer = null;

  /** Stands in for Carbon's pointer order when batches sort by vertex stream: a guid made at construction. */
  _orderId = guid();

  /**
   * Explicit copy construction replaces C++ implicit value copies. Plain JS assignment aliases.
   *
   * @param {object} [options] Construction options.
   * @param {Tr2BufferAL|null} [options.copy=null] A value whose implementation this one shares and adds an owner to; null makes an uncreated value.
   */
  constructor({ copy = null } = {})
  {
    this._buffer = copy ? copy._buffer : null;
    if (this._buffer) this._buffer.owners += 1;
  }

  /**
   * Creates a fresh implementation, preserving existing copies. Context allocation replaces compile-time backend selection.
   *
   * @adapted the backend is picked at run time, so the render context makes the implementation; an owner count stands in for shared_ptr
   * @carbon
   * @param {Tr2BufferDescriptionAL} description The buffer description; its fields are copied onto a fresh description.
   * @param {ArrayBufferView|null} initialData Initial contents, if any.
   * @param {object} renderContext A Trinity render context or the AL context to create against.
   * @returns {number} An `ALResult` value; on failure this value stays uncreated.
   */
  Create(description, initialData, renderContext)
  {
    description = Object.assign(new Tr2BufferDescriptionAL(), description);
    this.Destroy();
    const { result, implementation } = RenderContextALOf(renderContext).CreateBuffer(description, initialData, true);
    if (!Failed(result)) this._buffer = { implementation, owners: 1 };
    return result;
  }

  /**
   * Carbon's format overload of Create (`Tr2BufferAL.cpp:75-84`): describes the buffer by pixel format and creates it.
   *
   * @implemented
   * @carbon
   * @param {number} format A `PixelFormat` value.
   * @param {number} count Element count.
   * @param {number} gpuUsage A `Tr2GpuUsage` mask.
   * @param {number} cpuUsage A `Tr2CpuUsage` mask.
   * @param {ArrayBufferView|null} initialData Initial contents, if any.
   * @param {object} renderContext A Trinity render context or the AL context to create against.
   * @returns {number} An `ALResult` value.
   */
  Create__Format(format, count, gpuUsage, cpuUsage, initialData, renderContext)
  {
    return this.Create(Tr2BufferDescriptionAL.create__Format(format, count, gpuUsage, cpuUsage), initialData, renderContext);
  }

  /**
   * Carbon's stride overload of Create (`Tr2BufferAL.cpp:86-95`): describes the buffer by element stride and creates it.
   *
   * @implemented
   * @carbon
   * @param {number} stride Bytes per element.
   * @param {number} count Element count.
   * @param {number} gpuUsage A `Tr2GpuUsage` mask.
   * @param {number} cpuUsage A `Tr2CpuUsage` mask.
   * @param {ArrayBufferView|null} initialData Initial contents, if any.
   * @param {object} renderContext A Trinity render context or the AL context to create against.
   * @returns {number} An `ALResult` value.
   */
  Create__Stride(stride, count, gpuUsage, cpuUsage, initialData, renderContext)
  {
    return this.Create(Tr2BufferDescriptionAL.create__Stride(stride, count, gpuUsage, cpuUsage), initialData, renderContext);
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
    return this._buffer !== null && this._buffer.implementation.IsValid();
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
    return this._buffer ? this._buffer.implementation.GetMemoryClass() : Tr2ALMemoryType.AL_MEMORY_MANAGED;
  }

  /**
   * Returns the native description, including its empty-value defaults.
   *
   * @implemented
   * @carbon
   * @returns {Tr2BufferDescriptionAL} The implementation's description, or a shared empty one.
   */
  GetDesc()
  {
    return this._buffer ? this._buffer.implementation.GetDesc() : emptyDescription;
  }

  /**
   * Returns the description size in bytes.
   *
   * @implemented
   * @carbon
   * @returns {number} `count * stride`, in bytes.
   */
  GetSize()
  {
    return this.GetDesc().count * this.GetDesc().stride;
  }

  /**
   * Compares shared implementation identity; JavaScript has no overloadable equality operator.
   *
   * @adapted JavaScript has no operator overloading, so operator== is a method
   * @renamed operator==
   * @carbon
   * @param {Tr2BufferAL} other The value to compare with.
   * @returns {boolean} Whether both share one implementation.
   */
  Equals(other)
  {
    return this._buffer === other._buffer;
  }

  /**
   * Shares another value's implementation and lets go of this one's: C++'s implicit copy assignment. It takes the
   * other's share before releasing its own, so a value assigned to itself keeps it.
   *
   * @adapted JavaScript has no operator overloading, so operator= is a method
   * @renamed operator=
   * @carbon
   * @param {Tr2BufferAL} other The value to share.
   * @returns {Tr2BufferAL} This value.
   */
  Assign(other)
  {
    const buffer = other._buffer;
    if (buffer) buffer.owners += 1;
    this.Destroy();
    this._buffer = buffer;
    return this;
  }

  /**
   * Forwards MapForReading to the implementation, preserving the empty-value result.
   *
   * @implemented
   * @carbon
   * @param {object} renderContext The context to map against.
   * @returns {{result: number, data: Uint8Array|null}} The mapping; `E_INVALIDCALL` and null data for an uncreated value.
   */
  MapForReading(renderContext)
  {
    return this._buffer ? this._buffer.implementation.MapForReading(renderContext) : { result: ALResult.E_INVALIDCALL, data: null };
  }

  /**
   * Forwards Carbon's offset/size MapForReading to the implementation.
   *
   * @implemented
   * @carbon
   * @param {object} renderContext The context to map against.
   * @param {number} offset Byte offset of the range.
   * @param {number} size Bytes in the range.
   * @returns {{result: number, data: Uint8Array|null}} The mapping; `E_INVALIDCALL` and null data for an uncreated value.
   */
  MapForReading__OffsetSize(renderContext, offset, size)
  {
    return this._buffer ? this._buffer.implementation.MapForReading__OffsetSize(renderContext, offset, size) : { result: ALResult.E_INVALIDCALL, data: null };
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
    return this._buffer ? this._buffer.implementation.UnmapForReading(renderContext) : undefined;
  }

  /**
   * Forwards MapForWriting to the implementation, preserving the empty-value result.
   *
   * @implemented
   * @carbon
   * @param {object} renderContext The context to map against.
   * @returns {{result: number, data: Uint8Array|null}} The mapping; `E_INVALIDCALL` and null data for an uncreated value.
   */
  MapForWriting(renderContext)
  {
    return this._buffer ? this._buffer.implementation.MapForWriting(renderContext) : { result: ALResult.E_INVALIDCALL, data: null };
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
    return this._buffer ? this._buffer.implementation.UnmapForWriting(renderContext) : undefined;
  }

  /**
   * Forwards UnmapForWriting__WrittenRange to the implementation: closes the
   * map, telling the backend the bytes written.
   *
   * Backends that write mapped device memory in place can ignore the range. WebGPU and WebGL2 upload
   * only the range. After a discarding map (`WRITE_OFTEN` without `NON_SYNCRONIZED_WRITE`) the buffer's
   * other bytes are undefined, so a caller names every byte it will draw.
   *
   * @param {number} offset Byte offset of the written range.
   * @param {number} size Bytes written.
   * @param {object} renderContext The context the map was made against.
   * @returns {void}
   */
  UnmapForWriting__WrittenRange(offset, size, renderContext)
  {
    return this._buffer ? this._buffer.implementation.UnmapForWriting__WrittenRange(offset, size, renderContext) : undefined;
  }

  /**
   * Forwards UpdateBuffer to the implementation, preserving the empty-value result.
   *
   * @implemented
   * @carbon
   * @param {number} offset Byte offset to write at.
   * @param {number} size Bytes to write.
   * @param {ArrayBufferView} data The bytes to write.
   * @param {object} renderContext The context to write through.
   * @returns {number} An `ALResult` value; `E_INVALIDCALL` for an uncreated value.
   */
  UpdateBuffer(offset, size, data, renderContext)
  {
    return this._buffer ? this._buffer.implementation.UpdateBuffer(offset, size, data, renderContext) : ALResult.E_INVALIDCALL;
  }

  /**
   * Forwards GetSrvIndexInHeap to the implementation, preserving the empty-value result.
   *
   * @implemented
   * @carbon
   * @returns {number} The shader-resource view's descriptor heap index, or 0xffffffff for an uncreated value.
   */
  GetSrvIndexInHeap()
  {
    return this._buffer ? this._buffer.implementation.GetSrvIndexInHeap() : 0xffffffff;
  }

  /**
   * Forwards GetUavIndexInHeap to the implementation, preserving the empty-value result.
   *
   * @implemented
   * @carbon
   * @returns {number} The unordered-access view's descriptor heap index, or 0xffffffff for an uncreated value.
   */
  GetUavIndexInHeap()
  {
    return this._buffer ? this._buffer.implementation.GetUavIndexInHeap() : 0xffffffff;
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
    return this._buffer.implementation.SetName(name);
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
    return this._buffer ? this._buffer.implementation : null;
  }

  /**
   * Releases this value explicitly because JavaScript has no deterministic scope destructor. Copies remain valid until their own final release.
   *
   * The last owner to release destroys the implementation.
   */
  Destroy()
  {
    const owned = this._buffer;
    this._buffer = null;
    if (owned && --owned.owners === 0) owned.implementation.Destroy();
  }
}

meta.define("Tr2BufferAL")(Tr2BufferAL);
