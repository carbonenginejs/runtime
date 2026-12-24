// Source: trinity/trinity/Tr2SuballocatedBuffer.h
//   trinity/trinity/Tr2SuballocatedBuffer.cpp
//
// Carbon's suballocated device buffer: one big `Tr2BufferAL` that many
// allocations share, so that a mesh's vertices are `(buffer, offset, stride)`
// rather than a buffer of their own. `TriGeometryRes` keeps ONE of these for
// the whole process (`TriGeometryRes.cpp:33-38`, 32 MiB blocks), and a render
// batch carries the shared buffer plus a stride while the allocation's offset
// rides `baseVertexLocation` / `startIndexLocation` (`Tr2MeshBase.cpp:372-392`).
//
// WHERE THIS DIFFERS. Carbon grows by `Expand()`: a bigger buffer, a GPU copy of
// the old contents, one buffer still. WebGPU can copy buffer to buffer only
// inside a command encoder, which a load-time allocation does not have, so this
// grows by adding a BLOCK: a second `Tr2BufferAL` of the block size, and
// allocations after it carry that block. A batch binds its allocation's own
// buffer, so nothing above notices - except that two meshes in different
// blocks cannot share one stream binding, which they could not anyway.
//
// Resource release and public allocation destruction return ranges through Free.
// MapForReading remains unported.
import { BeClasses } from "#exposure/registry";
import { type, meta } from "#schema";


/** `SHARED_BUFFER_BLOCK_SIZE` (`TriGeometryRes.h:15`). */
export const SHARED_BUFFER_BLOCK_SIZE = 32 * 1024 * 1024;

/** `SHARED_BUFFER_MAX_SIZE` (`TriGeometryRes.h:16`). */
export const SHARED_BUFFER_MAX_SIZE = 2048 * 1024 * 1024;


/**
 * Carbon's `Tr2SuballocatedBuffer::Allocation`: where in which buffer, at
 * what stride.
 */
export class Tr2SuballocatedBufferAllocation
{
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
    return BeClasses.graph.desMan._End(this, options);
  }

  /**
   * Returns this allocation's reservation to its parent.
   * Carbon: ~Allocation (trinity/trinity/Tr2SuballocatedBuffer.cpp:184-190).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    if (this._parent) this._parent.Free(this);
  }


  /** The block's `Tr2BufferAL`. */
  _buffer = null;

  /** Carbon's virtual reservation, including its native alignment padding. */
  _allocation = {};

  /** m_offset (uint32_t) @carbon */
  _offset = 0;

  /** m_size (uint32_t) @carbon */
  _size = 0;

  /** m_stride (uint32_t) @carbon */
  _stride = 0;

  /** m_parent (Tr2SuballocatedBuffer*) @carbon */
  _parent = null;

  /**
   * The block's `Tr2BufferAL`.
   *
   * @returns {*} The block buffer, or null once freed.
   * @adapted the pool is several blocks where Carbon has one buffer: answers the block this allocation lies in, held on
   *   the allocation and null once freed, where Carbon reads m_parent->m_buffer
   */
  GetBuffer()
  {
    return this._buffer;
  }

  /**
   * The allocation's first byte within that block.
   *
   * @returns {number} The byte offset.
   * @implemented
   */
  GetOffset()
  {
    return this._offset;
  }

  /**
   * The allocation's size in bytes.
   *
   * @returns {number} The size in bytes.
   * @implemented
   */
  GetSize()
  {
    return this._size;
  }

  /**
   * Bytes per element, which `GetStartIndex` divides by.
   *
   * @returns {number} The stride in bytes.
   * @implemented
   */
  GetStride()
  {
    return this._stride;
  }

  /**
   * `m_offset / m_stride` (Tr2SuballocatedBuffer.cpp:212-215): the first element, which the draw arguments add.
   *
   * Fix (Tr2SuballocatedBuffer.cpp:214; Carbon known defect CE-415): Carbon divides by the stride, which divides by
   * zero for a zero stride; the port answers 0 then.
   *
   * @returns {number} The first element index, or 0 with no stride.
   * @adapted JavaScript has no integer division: the quotient is floored; fixes Carbon known defect CE-415: a zero
   *   stride answers 0
   */
  GetStartIndex()
  {
    return this._stride === 0 ? 0 : Math.floor(this._offset / this._stride);
  }

  /**
   * Whether the allocation still has its parent (Tr2SuballocatedBuffer.cpp:217-220).
   *
   * @returns {boolean} True while the allocation has a parent.
   * @implemented
   */
  IsValid()
  {
    return this._parent !== null;
  }

  /**
   * Rewrites the allocation, whole or in part (Tr2SuballocatedBuffer.cpp:222-231). The whole form writes GetSize()
   * bytes at GetOffset() (:224); the partial form's bounds assert (:229) is compiled out of the release build.
   *
   * @adapted JavaScript has no overloads: optional offset and size, after the context, select Carbon's two forms; the
   *   block is read from the allocation and not through m_parent, and UpdateBuffer's result is returned where Carbon
   *   returns nothing
   * @param {ArrayBufferView} data The bytes.
   * @param {object} renderContext The context to update through.
   * @param {number} [offset] Byte offset within the allocation.
   * @param {number} [size] Bytes to write; the allocation's size by default.
   * @returns {number} An `ALResult` value.
   */
  Update(data, renderContext, offset = 0, size = this._size)
  {
    return this._buffer.UpdateBuffer(this._offset + offset, size, data, renderContext);
  }
}


meta.decorateField(Tr2SuballocatedBufferAllocation, "_offset", type.uint32);
meta.decorateField(Tr2SuballocatedBufferAllocation, "_size", type.uint32);
meta.decorateField(Tr2SuballocatedBufferAllocation, "_stride", type.uint32);
// States: Tr2SuballocatedBuffer.cpp:192-231. GetBuffer, GetStartIndex and Update are adapted: the buffer is held on the allocation rather than read through
// m_parent, the start index floors the quotient and answers 0 for a zero stride (the fix of Carbon known defect CE-415), and Update folds the two
// overloads into one with the bounds assert dropped.
meta.define(Tr2SuballocatedBufferAllocation, { name: "Tr2SuballocatedBufferAllocation", carbon: "Tr2SuballocatedBuffer::Allocation" });
