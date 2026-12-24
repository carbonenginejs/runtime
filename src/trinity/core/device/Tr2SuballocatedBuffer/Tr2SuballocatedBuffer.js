// Source: trinity/trinity/Tr2SuballocatedBuffer.h
// Source: trinity/trinity/Tr2SuballocatedBuffer.cpp
//
// Carbon's shared geometry buffer: one buffer that Expand grows a block at a
// time, copying the old contents in and assigning the grown buffer into the same
// handle, so every batch that holds the handle draws from the grown buffer.
// WebGPU caps a buffer at the device's maxBufferSize, which can be well under
// Carbon's 2 GB, so past that size the pool starts a second buffer; the pool as
// a whole still stops at Carbon's maximum. MapForReading remains unported.
import { Tr2SuballocatedBufferAllocation } from "./Tr2SuballocatedBufferAllocation.js";
import { Tr2VirtualAllocator } from "../Tr2VirtualAllocator.js";
import { Tr2BufferAL } from "../../../../trinityal/Tr2BufferAL/Tr2BufferAL.js";
import { Tr2BufferDescriptionAL } from "../../../../trinityal/Tr2BufferAL/Tr2BufferDescriptionAL.js";
import { Tr2CpuUsage } from "#consts/render-context";
import { TriStorageFlags } from "#consts/graphics";
import { meta } from "#schema";
import { TriDevice } from "../TriDevice.js";
import * as CcpLog from "#logging";
import { ALResult, Failed } from "../../../../trinityal/ALResult.js";
import { Tr2DeviceResource } from "../Tr2DeviceResource.js";

/** `SHARED_BUFFER_BLOCK_SIZE` (`TriGeometryRes.h:15`). */
export const SHARED_BUFFER_BLOCK_SIZE = 32 * 1024 * 1024;

/** `SHARED_BUFFER_MAX_SIZE` (`TriGeometryRes.h:16`). */
export const SHARED_BUFFER_MAX_SIZE = 2048 * 1024 * 1024;

/**
 * Carbon's `Tr2SuballocatedBuffer`: a device buffer that hands out
 * `Tr2SuballocatedBufferAllocation` slices and grows by `Expand` when none fits.
 *
 * Carbon: Tr2SuballocatedBuffer (trinity/trinity/Tr2SuballocatedBuffer.h:13-87)
 *
 * @carbon
 */
export class Tr2SuballocatedBuffer extends Tr2DeviceResource
{
  /** m_name @carbon */
  _name = "";

  /** m_gpuUsage @carbon */
  _gpuUsage = 0;

  /** The allocator's block size: the first buffer's size and what each Expand adds (cpp:15-17). */
  _blockSize = SHARED_BUFFER_BLOCK_SIZE;

  /** The allocator's maximum size, which the pool as a whole stops at (cpp:15-17). */
  _maxSize = SHARED_BUFFER_MAX_SIZE;

  /**
   * m_buffer, one handle per buffer; Expand assigns the grown buffer into its handle (cpp:153).
   *
   * @type {Array<Tr2BufferAL>}
   * @adapted a second buffer starts where the first reaches the device's maxBufferSize, which WebGPU caps
   * @carbon
   */
  _buffers = [];

  /**
   * m_allocator, one per buffer.
   *
   * @type {Array<Tr2VirtualAllocator>}
   * @carbon
   */
  _allocators = [];

  /** m_allocations @carbon */
  _allocations = [];

  /** Infrastructure lives until explicit teardown, never idle purge. */
  _neverPurge = true;

  /**
   * Carbon's constructor (cpp:15-21); the buffers are made by Allocate.
   *
   * @param {string} name A debug name.
   * @param {number} gpuUsage `Tr2GpuUsage` flags for every buffer.
   * @param {number} [blockSize] Bytes of the first buffer, and bytes each Expand adds.
   * @param {number} [maxSize] Bytes the pool stops at.
   */
  constructor(name, gpuUsage, blockSize = SHARED_BUFFER_BLOCK_SIZE, maxSize = SHARED_BUFFER_MAX_SIZE)
  {
    super();
    this._name = name;
    this._gpuUsage = gpuUsage;
    this._blockSize = blockSize;
    this._maxSize = maxSize;
    // Carbon's Tr2DeviceResource base constructor registers every resource.
    TriDevice.RegisterResource(this);
  }

  /**
   * Reserves `count` elements and uploads them; when nothing fits, expands the newest buffer and tries again
   * (cpp:24-64).
   *
   * @adapted returns the allocation, or null when refused, where Carbon fills an out-parameter and returns an
   *   ALResult. The alignment is the LCM of the stride and four, for WebGPU's buffer writes. A buffer at the
   *   device's maxBufferSize does not expand: a new buffer starts, up to Carbon's maximum for the pool. `buffer`
   *   limits the allocation to one buffer, which a LOD's index allocations need (TriGeometryResAllocations). A
   *   failed upload frees the allocation, which a C++ Allocation destructor would release on unwinding.
   * @param {number} stride Bytes per element.
   * @param {number} count Elements.
   * @param {ArrayBufferView|null} data The bytes, or null to reserve only.
   * @param {object} renderContext The context to create, copy and update through.
   * @param {Tr2BufferAL|null} [buffer] The only buffer to allocate in, or null for any.
   * @returns {Tr2SuballocatedBufferAllocation|null} The allocation, or null when refused.
   * @carbon
   */
  Allocate(stride, count, data, renderContext, buffer = null)
  {
    if (this._buffers.length === 0 && !this.AddBuffer(renderContext)) return null;

    const size = stride * count;
    const alignment = Lcm(stride, 4);
    // Ours: a request no buffer can hold would otherwise start buffers until the pool's maximum.
    const reservedSize = size + (Number.isInteger(Math.log2(alignment)) ? 0 : alignment - 1);
    if (size === 0 || reservedSize > this._allocators[0].GetMaxSize()) return null;

    const reservation = {};
    const first = buffer === null ? 0 : this._buffers.indexOf(buffer);
    const last = buffer === null ? this._buffers.length - 1 : first;
    for (let index = first; index <= last; index++)
    {
      if (this._allocators[index].Allocate(size, alignment, reservation)) return this._Register(index, reservation, size, stride, data, renderContext);
    }

    const newest = this._buffers.length - 1;
    if (last !== newest) return null;
    if (this._allocators[newest].GetCurrentSize() === this._allocators[newest].GetMaxSize())
    {
      if (buffer !== null || !this.AddBuffer(renderContext)) return null;
    }
    else if (Failed(this._Expand(newest, renderContext)))
    {
      return null;
    }

    return this.Allocate(stride, count, data, renderContext, buffer);
  }

  /**
   * Allocate's success branch (cpp:33-51): records the allocation and uploads its data.
   *
   * @param {number} index The buffer the reservation is in.
   * @param {object} reservation The allocator's reservation.
   * @param {number} size Bytes.
   * @param {number} stride Bytes per element.
   * @param {ArrayBufferView|null} data The bytes, or null to reserve only.
   * @param {object} renderContext The context to update through.
   * @returns {Tr2SuballocatedBufferAllocation|null} The allocation, or null when the upload failed.
   */
  _Register(index, reservation, size, stride, data, renderContext)
  {
    const allocation = new Tr2SuballocatedBufferAllocation();
    allocation._buffer = this._buffers[index];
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
   * Returns a registered allocation's range to its buffer's allocator and detaches it (cpp:66-84).
   *
   * @adapted the allocation's buffer picks its allocator, and the allocation lets go of the buffer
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
    this._allocators[this._buffers.indexOf(allocation._buffer)].Free(allocation._allocation);
    allocation._parent = null;
    allocation._buffer = null;
    this._allocations.splice(index, 1);
  }

  /**
   * Starts a buffer of one block, which Expand grows up to the device's maxBufferSize or Carbon's maximum,
   * whichever is less. The first is Carbon's OnPrepareResources (cpp:103-121).
   *
   * Ours: Carbon has one buffer; WebGPU's maxBufferSize can be under its maximum, so a second starts there.
   *
   * @param {object} renderContext The context to create through.
   * @returns {Tr2BufferAL|null} The new buffer's handle, or null at the pool's maximum or when creation failed.
   */
  AddBuffer(renderContext)
  {
    let size = 0;
    for (let i = 0; i < this._allocators.length; i++) size += this._allocators[i].GetMaxSize();
    if (size + this._blockSize > this._maxSize) return null;

    const deviceMax = renderContext.GetRenderContextAL().GetCaps().GetMaxBufferSize();
    const max = Math.floor(Math.min(deviceMax, this._maxSize - size) / this._blockSize) * this._blockSize;
    const buffer = new Tr2BufferAL();
    const description = Tr2BufferDescriptionAL.create__Stride(4, this._blockSize / 4, this._gpuUsage, Tr2CpuUsage.READ | Tr2CpuUsage.WRITE);
    if (Failed(buffer.Create(description, null, renderContext))) return null;
    buffer.SetName(this._name);

    this._buffers.push(buffer);
    this._allocators.push(new Tr2VirtualAllocator(this._blockSize, max, this._blockSize));
    return buffer;
  }

  /**
   * Carbon Expand (cpp:123-160): a buffer one block larger, the old contents copied in, assigned into the same
   * handle.
   *
   * @adapted takes the buffer and the context, where Carbon has one buffer and uses the main-thread context; the
   *   copy goes through the AL the context composes, as Tr2OcclusionBuffer's does
   * @param {number} index The buffer to grow.
   * @param {object} renderContext The context to create and copy through.
   * @returns {number} An `ALResult` value.
   */
  _Expand(index, renderContext)
  {
    const allocator = this._allocators[index], buffer = this._buffers[index];

    // We have reached the allocator's max size. This probably means we're leaking a lot of memory.
    if (allocator.GetCurrentSize() === allocator.GetMaxSize())
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), `Max size reached for buffer '${this._name}'. This probably means we're leaking a lot of memory.`);
      return ALResult.E_OUTOFMEMORY;
    }

    const oldBufferSize = allocator.GetCurrentSize();
    const newBufferSize = oldBufferSize + allocator.GetBlockSize();

    const newBuffer = new Tr2BufferAL();
    // CPU read as Carbon's (cpp:137): on WebGPU it is what makes the buffer a copy source for the next Expand.
    const description = Tr2BufferDescriptionAL.create__Stride(1, newBufferSize, this._gpuUsage, Tr2CpuUsage.READ | Tr2CpuUsage.WRITE);
    const result = newBuffer.Create(description, null, renderContext);
    if (Failed(result))
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), `Failed to allocate ${Math.floor(newBufferSize / (1024 * 1024))} MBs for buffer '${this._name}'.`);
      return result;
    }
    newBuffer.SetName(this._name);

    // If the previous buffer had valid data, we copy it over to the new buffer.
    if (buffer.IsValid()) renderContext.GetRenderContextAL().CopySubBuffer(newBuffer, 0, buffer, 0, oldBufferSize);

    buffer.Assign(newBuffer);
    newBuffer.Destroy();

    allocator.Expand(); // Cannot fail, as we checked this first.

    CcpLog.CCP_LOG_CH(CcpLog.GetModuleChannel("trinity"), `Allocating more buffer memory for buffer '${this._name}'. Total memory allocated: ${Math.floor(newBufferSize / (1024 * 1024))} MBs`);
    return ALResult.S_OK;
  }

  /**
   * Carbon GetBuffer (cpp:178-181).
   *
   * @returns {Tr2BufferAL|undefined} The first buffer's handle; undefined before the first allocation makes it.
   * @carbon
   */
  GetBuffer()
  {
    return this._buffers[0];
  }

  /**
   * Releases the buffers and every allocation, for managed-memory storage only (cpp:86-101).
   *
   * @adapted the allocators go with the buffers, where Carbon keeps its allocator's size for OnPrepareResources to
   *   recreate the buffer at; Allocate starts again from one block
   * @param {number} [storage] The `TriStorageFlags` being released; `TRISTORAGE_ALL` by default.
   * @carbon
   */
  ReleaseResources(storage = TriStorageFlags.TRISTORAGE_ALL)
  {
    if (!(storage & TriStorageFlags.TRISTORAGE_MANAGEDMEMORY)) return;
    while (this._allocations.length) this.Free(this._allocations[this._allocations.length - 1]);
    for (let i = 0; i < this._buffers.length; i++) this._buffers[i].Destroy();
    this._buffers = [];
    this._allocators = [];
  }

  /**
   * Carbon OnPrepareResources (Tr2SuballocatedBuffer.cpp:103-121), called by the base's PrepareResources.
   *
   * @adapted Allocate makes the first buffer through the allocating context, where Carbon makes it here through
   *   the main-thread context: the pool is one per backend (SharedGeometryBuffer)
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
  while (b)
  {
    const rest = a % b;
    a = b;
    b = rest;
  }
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
