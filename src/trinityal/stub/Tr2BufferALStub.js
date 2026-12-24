// Source: trinity/trinityal/stub/Tr2BufferALStub.cpp
// Source: trinity/trinityal/stub/Tr2BufferALStub.h
//
// The GPU-free buffer: vertex, index, structured and indirect-argument data.
//
// Unlike the texture, the buffer's storage is the whole point of the type -
// `IsValid` is literally "the allocation has a size". A caller maps it, writes
// vertices into it, maps it again and reads them back, all without a device,
// which is what lets a headless frame carry real geometry.
//
// TWO DECISIONS TO KNOW ABOUT.
//
// - A ranged read returns the bytes of THAT RANGE. Carbon's stub validates the
//   range and then hands back the start of the buffer regardless
//   (`Tr2BufferALStub.cpp:96-98`), which is harmless there because its storage
//   is never meaningfully filled. Ours is, so returning the base would hand a
//   caller the wrong bytes; every real backend offsets, and so does this.
// - `UpdateBuffer` VALIDATES AND MOVES NOTHING, exactly as Carbon's stub does.
//   The stub is not a memory model: the map path is what carries data. A caller
//   that needs the write to land must map for writing.

import { meta } from "#schema";
import { Tr2ALMemoryType } from "#consts/graphics";
import { Tr2DeviceResourceAL } from "../Tr2DeviceResourceAL/index.js";
import { ALResult } from "../ALResult.js";
import { Tr2BufferDescriptionAL } from "../Tr2BufferAL/Tr2BufferDescriptionAL.js";

// Preserve the existing import path while the declaration lives with its donor header.
export { Tr2BufferDescriptionAL } from "../Tr2BufferAL/Tr2BufferDescriptionAL.js";
import {
  HasFlag,
  PixelFormat,
  Tr2CpuUsage,
  Tr2GpuUsage
} from "../consts/index.js";
import { Tr2MemoryCounterAL } from "../Tr2MemoryCounterAL.js";


/** Carbon's "no descriptor heap index". */
const NO_HEAP_INDEX = 0xffffffff;


/**
 * A buffer that holds its bytes on the CPU.
 *
 * Carbon: Tr2BufferAL (trinity/trinityal/stub/Tr2BufferALStub.h:11)
 */
export class Tr2BufferALStub extends Tr2DeviceResourceAL
{
  /**
   * Carbon m_memory (Tr2BufferALDx11.h:49): this buffer's bytes on the GPU memory
   * counters, set when it is created and taken back when it is released.
   *
   * @type {Tr2MemoryCounterAL}
   */
  _memory = new Tr2MemoryCounterAL();

  /** m_desc */
  _desc = new Tr2BufferDescriptionAL();

  /** m_buffer */
  _buffer = new Uint8Array(0);

  /** The record MapForWriting refills and returns; a caller reads it before mapping this buffer again. */
  _mapRecord = { result: ALResult.S_OK, data: null }; // alloc: one per buffer, refilled by each MapForWriting

  /**
   * Creates the buffer.
   *
   * @implemented
   * @param {Tr2BufferDescriptionAL} desc The buffer description.
   * @param {ArrayBufferView|null} initialData Initial contents, if any.
   * @param {object} renderContext The context to create against.
   * @returns {number} An `ALResult` value.
   */
  Create(desc, initialData, renderContext)
  {
    this._Reset();

    if (desc.count === 0) return ALResult.E_INVALIDARG;

    // Nothing can ever put bytes in it: the same refusal the texture makes,
    // for the same reason.
    if (!HasFlag(desc.cpuUsage, Tr2CpuUsage.WRITE) && !initialData) return ALResult.E_INVALIDARG;

    if (!renderContext.IsValid()) return ALResult.E_INVALIDCALL;

    this._desc = Object.assign(new Tr2BufferDescriptionAL(), desc);
    this._buffer = new Uint8Array(desc.GetSizeInBytes());

    // Carbon Tr2BufferALDx11.cpp:176: stride times count.
    this._memory.Set__Size(Tr2MemoryCounterAL.MemoryType.BUFFER, desc.stride * desc.count);
    return ALResult.S_OK;
  }

  /**
   * Carbon's impl `Destroy`: empties without unregistering.
   *
   * Takes the buffer off the memory counters, zeroes the description's count and drops the bytes.
   */
  _Reset()
  {
    // Carbon Tr2BufferALDx11.cpp:185, Tr2TextureALDx11.cpp:833: released storage leaves the counters.
    this._memory.Reset();
    this._desc.count = 0;
    this._buffer = new Uint8Array(0);
  }

  /**
   * Releases the buffer and leaves the device-resource registry.
   *
   * @implemented
   */
  Destroy()
  {
    this._Reset();
    super.Destroy();
  }

  /**
   * Whether the buffer holds anything.
   *
   * @implemented
   * @returns {boolean} True when it has a size.
   */
  IsValid()
  {
    return this._buffer.length > 0;
  }

  /**
   * Which memory class this buffer occupies.
   *
   * @implemented
   * @returns {number} A `Tr2ALMemoryType` value.
   */
  GetMemoryClass()
  {
    return Tr2ALMemoryType.AL_MEMORY_MANAGED;
  }

  /**
   * The buffer description.
   *
   * @implemented
   * @returns {Tr2BufferDescriptionAL} The description.
   */
  GetDesc()
  {
    return this._desc;
  }


  /**
   * The buffer's size in bytes.
   *
   * Carbon derives it rather than storing it: `GetDesc().count *
   * GetDesc().stride` (`src/Tr2BufferAL.cpp:112-115`). Derived here too, so a
   * description change cannot leave a stale size behind.
   *
   * @returns {number} Bytes.
   */
  GetSize()
  {
    return this._desc.GetSizeInBytes();
  }

  /**
   * Carbon's MapForReading( data, renderContext ): maps the whole buffer.
   *
   * @adapted JavaScript has no out-parameters, so the mapped bytes come back with the result as { result, data }
   * @param {object} renderContext The context to map against.
   * @returns {{result: number, data: Uint8Array|null}} The mapping.
   */
  MapForReading(renderContext)
  {
    return this._MapForReading(renderContext, false, 0, 0);
  }

  /**
   * Carbon's MapForReading( data, offset, size, renderContext ): maps a byte
   * range; an empty or out-of-range span is E_INVALIDARG.
   *
   * @adapted
   * @param {object} renderContext The context to map against.
   * @param {number} offset Byte offset of the range.
   * @param {number} size Bytes in the range.
   * @returns {{result: number, data: Uint8Array|null}} The mapping.
   */
  MapForReading__OffsetSize(renderContext, offset, size)
  {
    return this._MapForReading(renderContext, true, offset, size);
  }

  /**
   * Maps the whole buffer, or a range of it, for reading.
   *
   * Both overloads' body; ranged selects Carbon's offset/size form.
   *
   * @param {object} renderContext The context to map against.
   * @param {boolean} ranged True for the offset/size form; false maps the whole buffer and ignores `offset` and `size`.
   * @param {number} [offset] Byte offset of the range.
   * @param {number} [size] Bytes in the range; the whole buffer when omitted.
   * @returns {{result: number, data: Uint8Array|null}} The mapping.
   */
  _MapForReading(renderContext, ranged, offset, size)
  {
    if (!renderContext.IsValid() || !this.IsValid()) return { result: ALResult.E_INVALIDCALL, data: null };


    if (ranged && (size === 0 || offset + size > this._desc.GetSizeInBytes()))
    {
      return { result: ALResult.E_INVALIDARG, data: null };
    }

    if (!HasFlag(this._desc.cpuUsage, Tr2CpuUsage.READ)) return { result: ALResult.E_INVALIDCALL, data: null };

    // See the head comment: a range returns its own bytes, not the base.
    const data = ranged ? this._buffer.subarray(offset, offset + size) : this._buffer;

    return { result: ALResult.S_OK, data };
  }

  /**
   * Carbon's stub releases nothing on unmap; the storage is the buffer.
   *
   * @implemented
   */
  UnmapForReading()
  {
  }

  /**
   * Maps the whole buffer for writing.
   *
   * @adapted JavaScript has no out-parameters, so the mapped bytes come back with the result as { result, data }
   * @param {object} renderContext The context to map against.
   * @returns {{result: number, data: Uint8Array|null}} The mapping: this buffer's own record, refilled by each map.
   */
  MapForWriting(renderContext)
  {
    const record = this._mapRecord;

    if (!renderContext.IsValid() || !this.IsValid() || !HasFlag(this._desc.cpuUsage, Tr2CpuUsage.WRITE))
    {
      record.result = ALResult.E_INVALIDCALL;
      record.data = null;
      return record;
    }

    record.result = ALResult.S_OK;
    record.data = this._buffer;
    return record;
  }

  /**
   * @implemented
   * @see UnmapForReading
   */
  UnmapForWriting()
  {
  }

  /**
   * The ranged unmap: the stub moves no bytes, so it is `UnmapForWriting`.
   *
   * See Tr2BufferAL.UnmapForWriting__WrittenRange.
   *
   * @param {number} _offset Byte offset of the written range.
   * @param {number} _size Bytes written.
   * @param {object} renderContext The context the map was made against.
   */
  UnmapForWriting__WrittenRange(_offset, _size, renderContext)
  {
    this.UnmapForWriting(renderContext);
  }

  /**
   * Validates a buffer update. IT MOVES NO BYTES - see the head comment.
   *
   * A buffer mapped often is written through a map, so Carbon refuses
   * `WRITE_OFTEN` here outright.
   *
   * @implemented
   * @param {number} offset Byte offset of the range.
   * @param {number} size Bytes in the range.
   * @param {ArrayBufferView} data The bytes.
   * @param {object} renderContext The context to update against.
   * @returns {number} An `ALResult` value.
   */
  UpdateBuffer(offset, size, data, renderContext)
  {
    if (!renderContext.IsValid() || !this.IsValid()) return ALResult.E_INVALIDCALL;

    if (offset + size > this._desc.GetSizeInBytes()) return ALResult.E_INVALIDARG;

    if (!HasFlag(this._desc.cpuUsage, Tr2CpuUsage.WRITE) || HasFlag(this._desc.cpuUsage, Tr2CpuUsage.WRITE_OFTEN))
    {
      return ALResult.E_INVALIDCALL;
    }

    return ALResult.S_OK;
  }

  /**
   * Where the shader-resource view sits in the descriptor heap.
   *
   * @implemented
   * @returns {number} Carbon's "no index".
   */
  GetSrvIndexInHeap()
  {
    return NO_HEAP_INDEX;
  }

  /**
   * Where the unordered-access view sits in the descriptor heap.
   *
   * @implemented
   * @returns {number} Carbon's "no index".
   */
  GetUavIndexInHeap()
  {
    return NO_HEAP_INDEX;
  }

  /**
   * Describes this resource for a device inventory.
   *
   * Carbon: Tr2BufferAL::Describe (trinity/trinityal/stub/Tr2BufferALStub.cpp:159)
   *
   * Carbon's stub leaves the map untouched, so there is nothing to write
   * here either; it is stated rather than inherited from the base class so
   * the donor method has a counterpart on this class.
   *
   * @implemented
   * @param {object} _description Accumulator, keyed by name; left untouched.
   */
  Describe(_description)
  {
  }

  /**
   * Names the buffer for a debugger.
   *
   * @implemented
   * @param {string} _name The name Carbon would attach; the stub discards it.
   * @returns {number} An `ALResult` value; the stub keeps no name.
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
// States against stub/Tr2BufferALStub.cpp:22-171 and .h:21-24. The three Map methods are adapted: the pointer out-parameter comes back with the result as { result, data }, and the ranged read returns the sub-range where Carbon returns the start of the whole buffer.
meta.define({
  name: "Tr2BufferALStub",
  chainTo: Tr2DeviceResourceAL
})(Tr2BufferALStub);
