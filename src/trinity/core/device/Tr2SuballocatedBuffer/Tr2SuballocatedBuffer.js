// Source: trinity/trinity/Tr2SuballocatedBuffer.h
// Source: trinity/trinity/Tr2SuballocatedBuffer.cpp
//
// Carbon's shared geometry buffer, with its existing JavaScript block growth:
// allocations retain their own AL block because copying the old buffer into a
// larger one needs a command encoder that load-time allocation does not own.
// Each physical block therefore has a Tr2VirtualAllocator. Free returns the
// allocation to that allocator; a resource release does not destroy a block
// still shared by other resources. MapForReading remains unported.
import { Tr2SuballocatedBufferAllocation } from "./Tr2SuballocatedBufferAllocation.js";
import { Tr2VirtualAllocator } from "../Tr2VirtualAllocator.js";
import { Tr2BufferDescriptionAL } from "../../../../trinityal/stub/Tr2BufferALStub.js";
import { Tr2CpuUsage } from "#consts/render-context";
import { TriStorageFlags } from "#consts/graphics";
import { meta } from "#schema";
import { TriDevice } from "../TriDevice.js";
import * as CcpLog from "#logging";
import { Failed } from "../../../../trinityal/ALResult.js";
import { Tr2DeviceResource } from "../Tr2DeviceResource.js";

/** `SHARED_BUFFER_BLOCK_SIZE` (`TriGeometryRes.h:15`). */
export const SHARED_BUFFER_BLOCK_SIZE = 32 * 1024 * 1024;

/** `SHARED_BUFFER_MAX_SIZE` (`TriGeometryRes.h:16`). */
export const SHARED_BUFFER_MAX_SIZE = 2048 * 1024 * 1024;

/**
 * Carbon's `Tr2SuballocatedBuffer`: one growable pool of device buffer blocks
 * that hands out `Tr2SuballocatedBufferAllocation` slices. It only grows: blocks
 * are freed only by a managed-memory `ReleaseResources`.
 *
 * @carbon
 */
export class Tr2SuballocatedBuffer extends Tr2DeviceResource
{
  /** @carbon */
  _name = "";

  /** @carbon */
  _gpuUsage = 0;

  /** The size each new backing buffer is created with. */
  _blockSize = SHARED_BUFFER_BLOCK_SIZE;

  /** The largest single allocation accepted. */
  _maxSize = SHARED_BUFFER_MAX_SIZE;

  /** Physical blocks, each a whole multiple of the growth block size. */
  _blocks = [];

  /** Adapted: one virtual allocator per physical block instead of one copied buffer. */
  _allocators = [];

  /** @carbon */
  _allocations = [];

  /** Infrastructure lives until explicit teardown, never idle purge. */
  _neverPurge = true;

  /**
   * Creates the shared pool; physical blocks are made on demand.
   * Adapted: block growth replaces Carbon's Expand/copy, as described above.
   * @param {string} name A debug name.
   * @param {number} gpuUsage `Tr2GpuUsage` flags for every block.
   * @param {number} [blockSize] Bytes per block.
   * @param {number} [maxSize] Bytes in total before allocation refuses.
   */
  constructor(name, gpuUsage, blockSize = SHARED_BUFFER_BLOCK_SIZE, maxSize = SHARED_BUFFER_MAX_SIZE)
  {
    super();
    this._name = String(name ?? "");
    this._gpuUsage = gpuUsage;
    this._blockSize = blockSize;
    this._maxSize = maxSize;
    // Carbon's Tr2DeviceResource base constructor registers every resource.
    TriDevice.RegisterResource(this);
  }

  /**
   * Reserves `count` elements and uploads them, reusing freed ranges first.
   *
   * Source: trinity/trinity/Tr2SuballocatedBuffer.cpp:24-64.
   *
   * @adapted each physical block has its own allocator; alignment is the LCM
   *   of stride and four for WebGPU writes. Failure frees the explicit JS handle
   *   that a C++ Allocation destructor would release on unwinding.
   * @param {number} stride Bytes per element.
   * @param {number} count Elements.
   * @param {ArrayBufferView|null} data The bytes, or null to reserve only.
   * @param {object} renderContext The context to create and update through.
   * @returns {Tr2SuballocatedBufferAllocation|null} Allocation, or null when refused.
   * @carbon
   */
  Allocate(stride, count, data, renderContext)
  {
    if (!Number.isInteger(stride) || stride <= 0 || !Number.isInteger(count) || count <= 0) return null;
    const size = stride * count;
    if (!Number.isSafeInteger(size) || size > this._maxSize) return null;
    const alignment = Lcm(stride, 4);
    const reservation = {};
    let blockIndex = 0;
    while (blockIndex < this._allocators.length)
    {
      if (this._allocators[blockIndex].Allocate(size, alignment, reservation)) break;
      blockIndex += 1;
    }
    if (blockIndex === this._allocators.length)
    {
      // Non-power-of-two stride padding is part of Carbon's virtual reservation.
      const reservedSize = size + (Number.isInteger(Math.log2(alignment)) ? 0 : alignment - 1);
      // Carbon expands its single buffer until this reservation fits. The JS
      // independent-block adaptation must also accept meshes larger than one
      // growth step (for example, station interiors), including stride padding.
      const blockSize = Math.ceil(reservedSize / this._blockSize) * this._blockSize;
      const capacity = this._allocators.reduce((sum, allocator) => sum + allocator.GetCurrentSize(), 0);
      if (capacity + blockSize > this._maxSize) return null;
      if (!this._AddBlock(renderContext, blockSize)) return null;
      if (!this._allocators[blockIndex].Allocate(size, alignment, reservation)) return null;
    }

    const allocation = new Tr2SuballocatedBufferAllocation();
    allocation._buffer = this._blocks[blockIndex];
    allocation._allocation = reservation;
    allocation._offset = reservation.offset;
    allocation._size = size;
    allocation._stride = stride;
    allocation._parent = this;
    this._allocations.push(allocation);
    try
    {
      if (data && Failed(allocation.Update(data, renderContext)))
      {
        this.Free(allocation);
        return null;
      }
    }
    catch (error)
    {
      this.Free(allocation);
      throw error;
    }
    return allocation;
  }

  /**
   * Returns a registered allocation's reserved range and detaches its owner.
   * Source: trinity/trinity/Tr2SuballocatedBuffer.cpp:66-84.
   *
   * @adapted select the allocation's physical-block allocator and clear its
   *   direct buffer reference, which Carbon obtains through m_parent instead.
   * @param {Tr2SuballocatedBufferAllocation} allocation The allocation to free; one already detached is ignored.
   * @carbon
   */
  Free(allocation)
  {
    if (!allocation._parent) return;
    const index = this._allocations.indexOf(allocation);
    if (index === -1)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Memory corruption in Tr2SuballocatedBuffer::Free()! Trying to free an allocation that has already been freed!");
      return;
    }
    const blockIndex = this._blocks.indexOf(allocation._buffer);
    this._allocators[blockIndex].Free(allocation._allocation);
    allocation._parent = null;
    allocation._buffer = null;
    this._allocations.splice(index, 1);
  }

  /**
   * Creates the next byte pool through Carbon's buffer-description path.
   * Custom: independent blocks replace the donor's single-buffer Expand copy.
   *
   * @param {object} renderContext The context the block is created against.
   * @param {number} [blockSize] The block size in bytes; the buffer's block size by default.
   * @returns {boolean} False when the context created no buffer.
   */
  _AddBlock(renderContext, blockSize = this._blockSize)
  {
    const allocator = new Tr2VirtualAllocator(this._blockSize, blockSize, blockSize);
    const description = Tr2BufferDescriptionAL.create__Stride(4, blockSize / 4, this._gpuUsage, Tr2CpuUsage.WRITE);
    const block = renderContext.CreateBuffer(description, null);
    if (!block) return false;
    block.SetName(`${this._name} block ${this._blocks.length}`);
    this._blocks.push(block);
    this._allocators.push(allocator);
    return true;
  }

  /**
   * The most recent block; adapted from Carbon's single shared buffer.
   *
   * @returns {*} The last block's buffer, or null.
   * @adapted growth cannot copy a buffer without a command encoder, so the pool is several blocks: answers the newest,
   *   or null when no block exists where Carbon answers its one buffer, valid or not
   * @carbon
   */
  GetBuffer()
  {
    return this._blocks[this._blocks.length - 1] ?? null;
  }

  /**
   * Custom: all physical blocks of the JavaScript growth adaptation.
   *
   * @returns {Array} The live block list.
   */
  GetBlocks()
  {
    return this._blocks;
  }

  /**
   * Releases all blocks and allocations only for managed-memory storage.
   * Source: trinity/trinity/Tr2SuballocatedBuffer.cpp:86-102.
   *
   * @adapted Destroy replaces C++ AL destruction across the physical blocks.
   * @param {number} [storage] The `TriStorageFlags` being released; `TRISTORAGE_ALL` by default. Only `TRISTORAGE_MANAGEDMEMORY` releases anything.
   * @carbon
   */
  ReleaseResources(storage = TriStorageFlags.TRISTORAGE_ALL)
  {
    if (!(storage & TriStorageFlags.TRISTORAGE_MANAGEDMEMORY)) return;
    const blocks = this._blocks;
    for (let i = 0; i < blocks.length; i++) blocks[i].Destroy();
    while (this._allocations.length) this.Free(this._allocations[this._allocations.length - 1]);
    this._blocks = [];
    this._allocators = [];
  }

  /**
   * Carbon OnPrepareResources (Tr2SuballocatedBuffer.cpp:103-121), called by the base's PrepareResources.
   *
   * @adapted Carbon recreates its one buffer at the allocator's size; blocks
   *   here are made on demand by Allocate, so there is nothing to create.
   * @returns {boolean} Always true.
   * @carbon
   */
  _OnPrepareResources()
  {
    return true;
  }

  /**
   * Carbon Tr2SuballocatedBuffer::Allocation (public, Tr2SuballocatedBuffer.h:23-66).
   *
   * @carbon
   */
  static Allocation = Tr2SuballocatedBufferAllocation;
}

function Gcd(a, b)
{
  while (b) [ a, b ] = [ b, a % b ];
  return a;
}

function Lcm(a, b)
{
  return (a * b) / Gcd(a, b);
}

meta.define({
  name: "Tr2SuballocatedBuffer",
  inherit: [ Tr2DeviceResource ]
})(Tr2SuballocatedBuffer);
