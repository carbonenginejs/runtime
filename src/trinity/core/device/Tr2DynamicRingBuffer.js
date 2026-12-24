// Source: trinity/trinity/Tr2DynamicRingBuffer.h
//   trinity/trinity/Tr2DynamicRingBuffer.cpp
//
// A ring of GPU memory for data written once and drawn once: PutData copies
// into the first region the GPU is no longer reading, DoneUsingData fences it,
// and regions are reused once their fence is reached. Carbon's header also
// declares Tr2RingVertexBuffer and Tr2RingIndexBuffer; each has its own file.
import { meta, type } from "#schema";
import { ALResult, Failed, Tr2FenceAL } from "#trinityal";
import { TriStorageFlags } from "#consts/graphics";
import { Tr2DeviceResource } from "./Tr2DeviceResource.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { CcpStaticStatisticsEntry } from "../../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsType_t } from "../../../global/consts/ccpStatistics.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";

// Ours (a load readout counter): what the rings' users wrote each frame, to set beside what the
// backend uploads for them ("Trinity/AL/bufferWholeUploadBytes"). Carbon declares no counter for ring writes.
const ringBytesWritten = new CcpStaticStatisticsEntry("Trinity/DynamicRingBuffer/BytesWritten", true, CcpStatisticsType_t.CST_MEMORY, "Bytes the rings' users copied in through UpdateBuffer");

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
export class Tr2DynamicRingBuffer extends Tr2DeviceResource
{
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

  /**
   * Carbon: ~Tr2DynamicRingBuffer (trinity/trinity/Tr2DynamicRingBuffer.cpp:26-29).
   * @implemented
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
      const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2DynamicRingBuffer full buffer lock");
      try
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
      finally
      {
        TelemetryZone.end(zone);
      }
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
    if (last && last.fence && Failed(last.fence.PutFence(renderContext)))
    {
      this.DeallocateFence(last.fence);
      last.fence = null;
    }
    this._lastPutSucceeded = false;
  }

  /**
   * Carbon IsRegionUsedByGpu (cpp:151-160).
   *
   * @param {{offset: number, length: number, fence: (Tr2FenceAL|null)}} region The ring region.
   * @param {object} renderContext The context the fence is queried on.
   * @returns {boolean} True while the region's fence is not reached or cannot be queried; false without a fence.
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
   * @param {object} renderContext The context the fences are queried on.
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
   * @adapted JavaScript has no reference parameters: answers the offset, or null for Carbon's false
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
   * Destroys the buffer, drops every region and destroys the spare fences.
   *
   * @param {number} _storage The `TriStorageFlags` being released; ignored.
   * @implemented
   * @carbon
   */
  ReleaseResources(_storage)
  {
    if (this._buffer !== null) this._buffer.Destroy();
    this._buffer = null;
    this.RemoveRegions(0, this._regions.length);
    const availableFences = this._availableFences;
    for (let i = 0; i < availableFences.length; i++) availableFences[i].Destroy();
    this._availableFences.length = 0;
  }

  /**
   * Carbon: Tr2DeviceResource::PrepareResources (trinity/trinity/Tr2DeviceResource.cpp:21-33).
   *
   * @adapted Explicit preparation renews JS residency; the base keeps the creation gate and readiness state.
   * @returns {boolean} What the base `Tr2DeviceResource.PrepareResources` returns.
   */
  PrepareResources()
  {
    this.KeepAlive();
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  }

  /**
   * Carbon OnPrepareResources (cpp:246-253).
   *
   * @returns {boolean} True with no size set, otherwise whether the buffer was created.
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
   * @returns {Tr2FenceAL} A recycled or new fence.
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
   * @param {Tr2FenceAL|null} fence The fence to recycle; null is ignored.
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
   * @adapted JavaScript arrays have no iterators: the range is two indices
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
   * @param {number} sizeIncrement The size increment in bytes.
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
   * @returns {number} The buffer size in bytes.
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
   * @param {string} name The name; also set on a valid buffer.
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
   * @returns {boolean} True when the buffer exists and is valid.
   * @implemented
   * @carbon
   */
  IsValid()
  {
    return this._buffer !== null && this._buffer.IsValid();
  }

  /**
   * Carbon GetBuffer (cpp:353-356): the AL buffer, null before creation.
   *
   * @adapted Binding renews JS device residency; Carbon retains the owner until destruction.
   * @returns {*} The AL buffer, or null.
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
   * @param {ArrayBufferView} data The source bytes.
   * @param {number} offset The byte offset in the buffer to write at.
   * @param {number} size How many bytes to copy.
   * @param {object} renderContext The context the buffer is mapped on.
   * @returns {number} An `ALResult`.
   * @carbon
   */
  UpdateBuffer(data, offset, size, renderContext)
  {
    const { result, data: mapped } = this._buffer.MapForWriting(renderContext);
    if (Failed(result)) return result;
    if (!mapped) return ALResult.E_FAIL;

    mapped.set(new Uint8Array(data.buffer, data.byteOffset, size), offset);
    ringBytesWritten.Add(size);
    this._buffer.UnmapForWriting__WrittenRange(offset, size, renderContext);

    return ALResult.S_OK;
  }
}
