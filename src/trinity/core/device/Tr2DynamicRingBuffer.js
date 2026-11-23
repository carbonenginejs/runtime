// Source: trinity/trinity/Tr2DynamicRingBuffer.h
//   trinity/trinity/Tr2DynamicRingBuffer.cpp
//
// A ring of GPU memory for data written once and drawn once: PutData copies
// into the first region the GPU is no longer reading, DoneUsingData fences it,
// and regions are reused once their fence is reached. Carbon's header also
// declares Tr2RingVertexBuffer and Tr2RingIndexBuffer; each has its own file.
import { CjsGraph } from "../../../global/graph/CjsGraph.js";
import { meta, type } from "#schema";
import { ALResult, Failed, Tr2FenceAL } from "#trinityal";
import { TriStorageFlags } from "#consts/graphics";
import { Tr2DeviceResource } from "./Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "./deviceResourceState.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";

/** Carbon's anonymous `Align` (cpp:9-12). */
function Align(offset, alignment)
{
  return Math.floor((offset + alignment - 1) / alignment) * alignment;
}

/**
 * Carbon `Tr2DynamicRingBuffer`: the base of the vertex and index rings.
 * Carbon: Tr2DynamicRingBuffer (trinity/trinity/Tr2DynamicRingBuffer.h:22)
 *
 * Carbon's `Tr2BufferAL _buffer` is a value that is empty until created; here
 * it is null until created. `PutData` returns `{ result, offset }` for
 * Carbon's out-parameter.
 *
 * @abstract
 * @carbon
 */
@meta.define({
  name: "Tr2DynamicRingBuffer",
  abstract: true,
  inherit: [ Tr2DeviceResource ]
})
export class Tr2DynamicRingBuffer
{
  /**
   * Bytes copied into every ring by `UpdateBuffer`, since the page loaded:
   * what the ring's users actually wrote, to set beside what the backend
   * uploads for them (CjsWebgpuDevice's `bufferWholeUploadBytes`). A running
   * total; a reader takes per-frame deltas.
   *
   * Carbon declares no counter for ring writes.
   */
  static bytesWritten = 0;

  /**
   * _bufferSize - bytes.
   *
   * @carbon
   */
  @type.uint32
  _bufferSize = 0;

  /**
   * _regions - `{ offset, length, fence }`, oldest first.
   *
   * @carbon
   */
  _regions = [];

  /**
   * _sizeIncrement
   *
   * @carbon
   */
  @type.uint32
  _sizeIncrement = 0;

  /**
   * _lastPutSucceeded
   *
   * @carbon
   */
  @type.boolean
  _lastPutSucceeded = false;

  /**
   * _availableFences
   *
   * @carbon
   */
  _availableFences = [];

  /**
   * _buffer
   *
   * @carbon
   */
  _buffer = null;

  /**
   * _name
   *
   * @carbon
   */
  @type.string
  _name = "";

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2DynamicRingBuffer.h:22).
  // The bag's inherit copies its methods, not its fields. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:22-62).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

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
   * Carbon: ~Tr2DynamicRingBuffer (trinity/trinity/Tr2DynamicRingBuffer.cpp:26-29).
   * @adapted The destruction graph dispatches device-resource base teardown separately.
   */
  _Destructor()
  {
    this.ReleaseResources(TriStorageFlags.TRISTORAGE_ALL);
  }

  /**
   * Carbon's aligned PutData (cpp:50-117). Its three-argument overload is this
   * with alignment 4 (cpp:40-47).
   *
   * @adapted Writes renew JS device residency; the returned object carries Carbon's result and offset out-parameter.
   * @param {ArrayBufferView} data The bytes.
   * @param {number} size Bytes to copy.
   * @param {number} alignment Alignment of the returned offset.
   * @param {object} renderContext The recording context.
   * @returns {{result: number, offset: number}} The result and the data's offset.
   * @carbon
   */
  PutData(data, size, alignment, renderContext)
  {
    this.KeepAlive();
    this._lastPutSucceeded = false;
    this.TrimUnusedRegions(renderContext);

    if (!size) return { result: ALResult.S_OK, offset: 0 };
    if (!this.IsValid()) return { result: ALResult.E_INVALIDCALL, offset: 0 };

    const allocationSize = size + alignment;
    let allocationOffset = this.GetUnusedRegion(allocationSize);

    if (allocationOffset === null)
    {
      allocationOffset = 0;
      this.RemoveRegions(0, this._regions.length);

      let newSize;
      if (this._bufferSize < allocationSize + this._sizeIncrement) newSize = allocationSize + this._sizeIncrement;
      else if (this._sizeIncrement) newSize = this._bufferSize + this._sizeIncrement;
      else newSize = this._bufferSize * 2;

      const created = this.CreateBuffer(newSize);
      if (Failed(created)) return { result: created, offset: 0 };
      if (this._name) this._buffer.SetName(this._name);
      this._bufferSize = newSize;
    }

    const bufferOffset = Align(allocationOffset, alignment);
    const updated = this.UpdateBuffer(data, bufferOffset, size, renderContext);
    if (Failed(updated)) return { result: updated, offset: 0 };

    this._regions.push({ offset: allocationOffset, length: allocationSize, fence: this.AllocateFence() });
    this._lastPutSucceeded = true;

    return { result: ALResult.S_OK, offset: bufferOffset };
  }

  /**
   * Carbon DoneUsingData (cpp:127-139): fences the last region put.
   *
   * @implemented
   * @param {object} renderContext The recording context.
   * @carbon
   */
  DoneUsingData(renderContext)
  {
    if (!this._lastPutSucceeded) return;

    const last = this._regions.at(-1);
    if (last?.fence && Failed(last.fence.PutFence(renderContext)))
    {
      this.DeallocateFence(last.fence);
      last.fence = null;
    }
    this._lastPutSucceeded = false;
  }

  /**
   * Carbon IsRegionUsedByGpu (cpp:151-160).
   *
   * @implemented
   * @carbon
   */
  IsRegionUsedByGpu(region, renderContext)
  {
    if (!region.fence) return false;

    const { result, isReached } = region.fence.IsReached(renderContext);

    return Failed(result) || !isReached;
  }

  /**
   * Carbon TrimUnusedRegions (cpp:168-180): drops leading regions the GPU is done with.
   *
   * @implemented
   * @carbon
   */
  TrimUnusedRegions(renderContext)
  {
    let used = 0;
    while (used < this._regions.length && !this.IsRegionUsedByGpu(this._regions[used], renderContext)) used++;

    this.RemoveRegions(0, used);
  }

  /**
   * Carbon GetUnusedRegion (cpp:192-222), returning the offset, or null for
   * Carbon's false.
   *
   * @adapted
   * @param {number} minSize Bytes needed.
   * @returns {number|null} The region's offset, or null when none fits.
   * @carbon
   */
  GetUnusedRegion(minSize)
  {
    const totalSize = this._bufferSize;

    if (!this._regions.length) return minSize <= totalSize ? 0 : null;

    const last = this._regions.at(-1);
    const offset = last.offset + last.length;
    const endOffset = this._regions[0].offset;

    if (endOffset < offset)
    {
      if (minSize < totalSize - offset) return offset;
      if (minSize < endOffset) return 0;
      return null;
    }

    return endOffset >= offset + minSize ? offset : null;
  }

  /**
   * Carbon ReleaseResources (cpp:228-238).
   *
   * @implemented
   * @carbon
   */
  ReleaseResources(_storage)
  {
    this._buffer?.Destroy();
    this._buffer = null;
    this.RemoveRegions(0, this._regions.length);
    for (const fence of this._availableFences) fence.Destroy();
    this._availableFences.length = 0;
  }

  /**
   * Carbon: Tr2DeviceResource::PrepareResources (trinity/trinity/Tr2DeviceResource.cpp:21-33).
   *
   * @adapted Explicit preparation renews JS residency; the base keeps the creation gate and readiness state.
   */
  PrepareResources()
  {
    this.KeepAlive();
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  }

  /**
   * Carbon OnPrepareResources (cpp:246-253).
   *
   * @implemented
   * @carbon
   */
  _OnPrepareResources()
  {
    if (!this._bufferSize) return true;

    return !Failed(this.CreateBuffer(this._bufferSize));
  }

  /**
   * Carbon AllocateFence (cpp:261-277): a recycled fence, or a new
   * `Tr2FenceAL` created against the main-thread context. Like Carbon's, a
   * fence whose Create failed is still returned; it answers as invalid.
   *
   * @implemented
   * @carbon
   */
  AllocateFence()
  {
    if (this._availableFences.length) return this._availableFences.pop();

    const fence = new Tr2FenceAL();
    fence.Create(Tr2RenderContext_GetMainThreadRenderContext());
    return fence;
  }

  /**
   * Carbon DeallocateFence (cpp:284-290).
   *
   * @implemented
   * @carbon
   */
  DeallocateFence(fence)
  {
    if (fence) this._availableFences.push(fence);
  }

  /**
   * Carbon RemoveRegions (cpp:298-305), by index range for its iterators.
   *
   * @adapted
   * @param {number} begin First region to remove.
   * @param {number} end One past the last.
   * @carbon
   */
  RemoveRegions(begin, end)
  {
    for (let index = begin; index < end; index++) this.DeallocateFence(this._regions[index].fence);

    this._regions.splice(begin, end - begin);
  }

  /**
   * Carbon SetSizeIncrement (cpp:312-315).
   *
   * @implemented
   * @carbon
   */
  SetSizeIncrement(sizeIncrement)
  {
    this._sizeIncrement = sizeIncrement >>> 0;
  }

  /**
   * Carbon GetBufferSize (cpp:321-324).
   *
   * @implemented
   * @carbon
   */
  GetBufferSize()
  {
    return this._bufferSize;
  }

  /**
   * Carbon SetName (cpp:326-333).
   *
   * @implemented
   * @carbon
   */
  SetName(name)
  {
    this._name = String(name ?? "");
    if (this.IsValid()) this._buffer.SetName(this._name);
  }

  /**
   * Carbon IsValid (cpp:342-345).
   *
   * @implemented
   * @carbon
   */
  IsValid()
  {
    return Boolean(this._buffer?.IsValid());
  }

  /**
   * Carbon GetBuffer (cpp:353-356): the AL buffer, null before creation.
   *
   * @adapted Binding renews JS device residency; Carbon retains the owner until destruction.
   * @carbon
   */
  GetBuffer()
  {
    this.KeepAlive();
    return this._buffer;
  }

  /**
   * Carbon's pure virtual CreateBuffer (Tr2DynamicRingBuffer.h:55): each ring
   * kind creates its own buffer.
   *
   * @abstract
   * @param {number} _size Bytes.
   * @returns {number} An `ALResult`.
   * @carbon
   */
  @meta.abstract
  CreateBuffer(_size)
  {
  }

  /**
   * Carbon UpdateBuffer (cpp:368-382): map, copy, unmap.
   *
   * @adapted The unmap names the range copied (Tr2BufferAL's
   *   `UnmapForWriting__WrittenRange`, ours). Carbon's backends write the
   *   mapped memory in place, so its plain unmap costs nothing; WebGPU must
   *   copy through `queue.writeBuffer`, and without the range it copied the
   *   whole ring on every put.
   * @returns {number} An `ALResult`.
   * @carbon
   */
  UpdateBuffer(data, offset, size, renderContext)
  {
    const { result, data: mapped } = this._buffer.MapForWriting(renderContext);
    if (Failed(result)) return result;
    if (!mapped) return ALResult.E_FAIL;

    mapped.set(new Uint8Array(data.buffer, data.byteOffset, size), offset);
    Tr2DynamicRingBuffer.bytesWritten += size;
    this._buffer.UnmapForWriting__WrittenRange(offset, size, renderContext);

    return ALResult.S_OK;
  }
}
