// Source: trinity/trinity/Tr2DynamicRingBuffer.h
//   trinity/trinity/Tr2DynamicRingBuffer.cpp
//
// A ring vertex buffer, declared beside Tr2DynamicRingBuffer in Carbon's header.
import { meta } from "#schema";
import { Tr2BufferDescriptionAL, ALResult } from "#trinityal";
import { Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { Tr2DynamicRingBuffer } from "./Tr2DynamicRingBuffer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";

/**
 * Carbon `Tr2RingVertexBuffer`: the ring as a vertex buffer.
 *
 * @carbon
 */
@meta.define({
  name: "Tr2RingVertexBuffer",
  chainTo: Tr2DynamicRingBuffer
})
export class Tr2RingVertexBuffer extends Tr2DynamicRingBuffer
{
  /**
   * Carbon Create (cpp:395-400).
   *
   * @param {number} bufferSize The ring's capacity in bytes.
   * @returns {boolean} What `PrepareResources` returns.
   * @implemented
   * @carbon
   */
  Create(bufferSize)
  {
    this.ReleaseResources();
    this._bufferSize = bufferSize >>> 0;

    return this.PrepareResources();
  }

  /**
   * Carbon CreateBuffer (cpp:411-421): a stride-1 WRITE_OFTEN vertex buffer.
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
      Tr2BufferDescriptionAL.create__Stride(1, size, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.WRITE_OFTEN | Tr2CpuUsage.NON_SYNCRONIZED_WRITE),
      null
    );

    return this._buffer ? ALResult.S_OK : ALResult.E_FAIL;
  }
}
