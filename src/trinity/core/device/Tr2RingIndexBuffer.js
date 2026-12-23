// Source: trinity/trinity/Tr2DynamicRingBuffer.h
//   trinity/trinity/Tr2DynamicRingBuffer.cpp
//
// A ring index buffer, declared beside Tr2DynamicRingBuffer in Carbon's header.
import { meta, type } from "#schema";
import { Tr2BufferDescriptionAL, ALResult } from "#trinityal";
import { Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { Tr2DynamicRingBuffer } from "./Tr2DynamicRingBuffer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";

/**
 * Carbon `Tr2RingIndexBuffer`: the ring as an index buffer.
 *
 * @carbon
 */
@meta.define({
  name: "Tr2RingIndexBuffer",
  chainTo: Tr2DynamicRingBuffer
})
export class Tr2RingIndexBuffer extends Tr2DynamicRingBuffer
{
  /**
   * _indexSize
   *
   * @carbon
   */
  @type.uint32
  _indexSize = 4;

  /**
   * Carbon Create (cpp:440-447).
   *
   * @param {number} numberOfIndices The ring's capacity in indices.
   * @param {number} indexSize Bytes per index.
   * @returns {boolean} What `PrepareResources` returns.
   * @implemented
   * @carbon
   */
  Create(numberOfIndices, indexSize)
  {
    this.ReleaseResources();
    this._indexSize = indexSize;
    this._bufferSize = numberOfIndices * this._indexSize;

    return this.PrepareResources();
  }

  /**
   * Carbon CreateBuffer (cpp:458-468).
   *
   * @param {number} size The buffer size in bytes.
   * @returns {number} `S_OK`, or `E_FAIL` when the context created no buffer.
   * @implemented
   * @carbon
   */
  CreateBuffer(size)
  {
    if (this._buffer !== null) this._buffer.Destroy();
    this._buffer = Tr2RenderContext_GetMainThreadRenderContext().CreateBuffer(
      Tr2BufferDescriptionAL.create__Stride(this._indexSize, size / this._indexSize, Tr2GpuUsage.INDEX_BUFFER, Tr2CpuUsage.WRITE_OFTEN | Tr2CpuUsage.NON_SYNCRONIZED_WRITE),
      null
    );

    return this._buffer ? ALResult.S_OK : ALResult.E_FAIL;
  }
}
