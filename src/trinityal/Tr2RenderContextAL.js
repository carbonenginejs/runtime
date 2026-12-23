// Source: trinity/trinityal/include/Tr2RenderContextAL.h:5
// Source: trinity/trinityal/stub/Tr2RenderContextStub.h:52
// Source: trinity/trinityal/dx11/Tr2RenderContextDx11.h:59
// Source: trinity/trinityal/dx12/Tr2RenderContextDx12.h:49
// Source: trinity/trinityal/metal/Tr2RenderContextMetal.h:53
//
// Carbon has one `Tr2RenderContextAL` per backend, chosen at compile time by
// `TRINITY_AL_PLATFORM_INCLUDE( Tr2RenderContext )`. We ship every backend at
// once under its own class name, so this record is the name they share: each
// backend extends it and lists it in its define's `inherit`, and a member that
// holds "a backend" (Tr2RenderContext's `_al`) declares this type.
import { meta } from "#schema";
import { CcpStaticStatisticsEntry } from "../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsType_t } from "../global/consts/ccpStatistics.js";

// Tr2RenderContextDx11.cpp:22-24 (and each backend's): the draws a frame makes. Each Carbon backend declares them in
// its own file, as only one is built; ours are all built, so they are declared once, here, for every backend.
export const g_ccpStatistics_primitiveCount = new CcpStaticStatisticsEntry("Trinity/AL/primitiveCount", true, CcpStatisticsType_t.CST_COUNTER_HIGH, "Primitive count in DrawPrimitive calls.");
export const g_ccpStatistics_vertexCount = new CcpStaticStatisticsEntry("Trinity/AL/vertexCount", true, CcpStatisticsType_t.CST_COUNTER_HIGH, "Vertex count in DrawPrimitive calls.");
export const g_ccpStatistics_sceneDrawcallCount = new CcpStaticStatisticsEntry("Trinity/AL/sceneDrawcallCount", true, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of DrawPrimitive calls.");

// Tr2PrimaryRenderContextDx11.cpp:32 (and dx12's :33, Metal's MetalWorkQueue.mm:22): the GPU time of a frame, set at
// Present from the primary context's frame timer.
export const g_ccpStatistics_gpuFrameTime = new CcpStaticStatisticsEntry("Trinity/AL/GpuFrameTime", false, CcpStatisticsType_t.CST_TIME, "Time spent on GPU processing a frame");

/**
 * The base every abstraction-layer backend context extends: Carbon's platform `Tr2RenderContextAL`. It declares,
 * as abstract methods that throw until overridden, the Carbon methods every backend implements; a backend that
 * lacks one fails at its call. Methods only one platform declares stay on that backend.
 *
 * Modelled on: Tr2RenderContextAL (trinity/trinityal/stub/Tr2RenderContextStub.h:52)
 */
export class Tr2RenderContextAL
{
  /**
   * Carbon: Tr2RenderContextAL::SetPrimaryRenderContext (trinity/trinityal/stub/Tr2RenderContextStub.h:59). Each
   * backend overrides it.
   *
   * @abstract
   * @param {object|null} _renderContext The context to make primary.
   * @returns {void}
   * @carbon
   */
  @meta.abstract
  static SetPrimaryRenderContext(_renderContext)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetPrimaryRenderContext (trinity/trinityal/stub/Tr2RenderContextStub.h:60). Each
   * backend overrides it.
   *
   * @abstract
   * @returns {object} The primary context, which must exist.
   * @carbon
   */
  @meta.abstract
  static GetPrimaryRenderContext()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetPrimaryRenderContextPointer (trinity/trinityal/stub/Tr2RenderContextStub.h:61).
   * Each backend overrides it.
   *
   * @abstract
   * @returns {object|null} The primary context, or null.
   * @carbon
   */
  @meta.abstract
  static GetPrimaryRenderContextPointer()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::AddGpuMarker (trinity/trinityal/stub/Tr2RenderContextStub.h:263). Each backend overrides it.
   *
   * @abstract
   * @param {string} _marker The label.
   * @carbon
   */
  @meta.abstract
  AddGpuMarker(_marker)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::BeginScene (trinity/trinityal/stub/Tr2RenderContextStub.h:71). Each backend overrides it.
   *
   * @abstract
   * @returns {number} `S_OK`.
   * @carbon
   */
  @meta.abstract
  BeginScene()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::Clear (trinity/trinityal/stub/Tr2RenderContextStub.h:43). Each backend overrides it.
   *
   * @abstract
   * @param {object} [_options] `{ color, depth, stencil, clearColor, clearDepth, clearStencil, slot }`.
   * @returns {number} `S_OK`.
   * @carbon
   */
  @meta.abstract
  Clear(_options)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::ClearUav (trinity/trinityal/stub/Tr2RenderContextStub.h:89). Each backend overrides it.
   *
   * @abstract
   * @param {object} _resource The buffer or texture to clear.
   * @param {number[]} _value The clear value, four components.
   * @param {boolean} [_clearWithFloat] Whether the value is float or integer.
   * @returns {number} An `ALResult`: whether the clear was encoded.
   * @carbon
   */
  @meta.abstract
  ClearUav(_resource, _value, _clearWithFloat)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::ComputeVertexCount (trinity/trinityal/dx11/Tr2RenderContextDx11.h:297). Each backend overrides it.
   *
   * @abstract
   * @param {number} _primitiveCount Primitives.
   * @returns {number} Vertices.
   * @carbon
   */
  @meta.abstract
  ComputeVertexCount(_primitiveCount)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::CopySubBuffer (trinity/trinityal/stub/Tr2RenderContextStub.h:92). Each backend overrides it.
   *
   * @abstract
   * @param {object} _destination The destination buffer.
   * @param {number} _destinationOffset Byte offset into it.
   * @param {object} _source The source buffer.
   * @param {number} _sourceOffset Byte offset into it.
   * @param {number} _length Bytes.
   * @returns {number} An `ALResult` value.
   * @carbon
   */
  @meta.abstract
  CopySubBuffer(_destination, _destinationOffset, _source, _sourceOffset, _length)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::CreateUpscalingContext (trinity/trinityal/stub/Tr2RenderContextStub.h:286). Each backend overrides it.
   *
   * @abstract
   * @returns {null} None is created.
   * @carbon
   */
  @meta.abstract
  CreateUpscalingContext()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::DeleteUpscalingContext (trinity/trinityal/stub/Tr2RenderContextStub.h:287). Each backend overrides it.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  DeleteUpscalingContext()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::Destroy (trinity/trinityal/stub/Tr2RenderContextStub.h:57). Each backend overrides it.
   *
   * @abstract
   * @returns {boolean} True.
   * @carbon
   */
  @meta.abstract
  Destroy()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::DispatchRays (trinity/trinityal/stub/Tr2RenderContextStub.h:188). Each backend overrides it.
   *
   * @abstract
   * @returns {number} An `ALResult`.
   * @carbon
   */
  @meta.abstract
  DispatchRays()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::DrawIndexedInstancedIndirect (trinity/trinityal/stub/Tr2RenderContextStub.h:169). Each backend overrides it.
   *
   * @abstract
   * @param {object} _params A `Tr2BufferAL` with `DRAW_INDIRECT_ARGS` usage.
   * @param {number} [_offset] Byte offset of the arguments, a multiple of 4.
   * @returns {number} An `ALResult`.
   * @carbon
   */
  @meta.abstract
  DrawIndexedInstancedIndirect(_params, _offset)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::DrawInstancedIndirect (trinity/trinityal/stub/Tr2RenderContextStub.h:174). Each backend overrides it.
   *
   * @abstract
   * @param {object} _params A `Tr2BufferAL` with `DRAW_INDIRECT_ARGS` usage.
   * @param {number} [_offset] Byte offset of the arguments, a multiple of 4.
   * @returns {number} An `ALResult`.
   * @carbon
   */
  @meta.abstract
  DrawInstancedIndirect(_params, _offset)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::DrawPrimitive (trinity/trinityal/stub/Tr2RenderContextStub.h:130). Each backend overrides it.
   *
   * @abstract
   * @param {number} _startVertex First vertex.
   * @param {number} _primitiveCount Primitives.
   * @returns {number} An `ALResult` value.
   * @carbon
   */
  @meta.abstract
  DrawPrimitive(_startVertex, _primitiveCount)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::DrawPrimitiveUP (trinity/trinityal/stub/Tr2RenderContextStub.h:164). Each backend overrides it.
   *
   * @abstract
   * @param {number} _primitiveCount Primitives to draw.
   * @param {ArrayBufferView} _vertexStreamZeroData The vertices.
   * @param {number} _vertexStreamZeroStride Bytes per vertex.
   * @returns {number} An `ALResult` value.
   * @carbon
   */
  @meta.abstract
  DrawPrimitiveUP(_primitiveCount, _vertexStreamZeroData, _vertexStreamZeroStride)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::EnableUpscaling (trinity/trinityal/stub/Tr2RenderContextStub.h:284). Each backend overrides it.
   *
   * @abstract
   * @returns {number} An `ALResult`.
   * @carbon
   */
  @meta.abstract
  EnableUpscaling()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::EndRenderPassHint (trinity/trinityal/metal/Tr2RenderContextMetal.h:187). Each backend overrides it.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  EndRenderPassHint()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::EndScene (trinity/trinityal/stub/Tr2RenderContextStub.h:72). Each backend overrides it.
   *
   * @abstract
   * @returns {number} An ALResult; fails on a lost or destroyed context.
   * @carbon
   */
  @meta.abstract
  EndScene()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetBackBufferFormat (trinity/trinityal/stub/Tr2RenderContextStub.h:239). Each backend overrides it.
   *
   * @abstract
   * @returns {number} A `PixelFormat` value.
   * @carbon
   */
  @meta.abstract
  GetBackBufferFormat()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetCaps (trinity/trinityal/stub/Tr2RenderContextStub.h:69). Each backend overrides it.
   *
   * @abstract
   * @returns {object} The backend's capabilities.
   * @carbon
   */
  @meta.abstract
  GetCaps()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetDefaultBackBuffer (trinity/trinityal/stub/Tr2RenderContextStub.h:258). Each backend overrides it.
   *
   * @abstract
   * @returns {object} The backend's back-buffer texture.
   * @carbon
   */
  @meta.abstract
  GetDefaultBackBuffer()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetGpuStateMarker (trinity/trinityal/stub/Tr2RenderContextStub.h:266). Each backend overrides it.
   *
   * @abstract
   * @returns {number} An `ALResult`.
   * @carbon
   */
  @meta.abstract
  GetGpuStateMarker()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetPresentParamaters (trinity/trinityal/metal/Tr2RenderContextMetal.h:244). Each backend overrides it.
   *
   * @abstract
   * @returns {object|null} The parameters.
   * @carbon
   */
  @meta.abstract
  GetPresentParamaters()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetReadOnlyDepth (trinity/trinityal/stub/Tr2RenderContextStub.h:219). Each backend overrides it.
   *
   * @abstract
   * @returns {boolean} The flag.
   * @carbon
   */
  @meta.abstract
  GetReadOnlyDepth()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetRecordingFrameNumber (trinity/trinityal/stub/Tr2RenderContextStub.h:280). Each backend overrides it.
   *
   * @abstract
   * @returns {number} The frame number.
   * @carbon
   */
  @meta.abstract
  GetRecordingFrameNumber()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetRenderTargetSize (trinity/trinityal/stub/Tr2RenderContextStub.h:232). Each backend overrides it.
   *
   * @abstract
   * @param {number} [_slot] The slot.
   * @returns {{result: number, width: number, height: number}} Carbon's out arguments come back here.
   * @carbon
   */
  @meta.abstract
  GetRenderTargetSize(_slot)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetRenderedFrameNumber (trinity/trinityal/stub/Tr2RenderContextStub.h:281). Each backend overrides it.
   *
   * @abstract
   * @returns {number} The frame number.
   * @carbon
   */
  @meta.abstract
  GetRenderedFrameNumber()
  {
  }

  /**
   * Whether the GPU is so far behind that no frame should be started. False here: only WebGPU
   * answers for itself, since the browser holds a WebGL2 page back on its own and the stub has no GPU.
   *
   * @adapted Carbon blocks inside Present until an earlier frame is done (MetalWorkQueue.mm:557,
   *   Tr2PrimaryRenderContextDx12.cpp:972). JavaScript cannot block, so TriDevice.ShouldSkipFrame asks this instead.
   * @returns {boolean} Whether the frame limit is reached.
   */
  IsFrameLimitReached()
  {
    return false;
  }

  /**
   * Carbon: Tr2RenderContextAL::GetStackSizeDS (trinity/trinityal/stub/Tr2RenderContextStub.h:250). Each backend overrides it.
   *
   * @abstract
   * @returns {number} The stack depth.
   * @carbon
   */
  @meta.abstract
  GetStackSizeDS()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetStackSizeRT (trinity/trinityal/stub/Tr2RenderContextStub.h:246). Each backend overrides it.
   *
   * @abstract
   * @param {number} [_slot] The slot.
   * @returns {number} The stack depth.
   * @carbon
   */
  @meta.abstract
  GetStackSizeRT(_slot)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetSupportedUpscalingTechniques (trinity/trinityal/stub/Tr2RenderContextStub.h:289). Each backend overrides it.
   *
   * @abstract
   * @returns {Array} Empty.
   * @carbon
   */
  @meta.abstract
  GetSupportedUpscalingTechniques()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetTotalVideoMemory (trinity/trinityal/stub/Tr2RenderContextStub.h:237). Each backend overrides it.
   *
   * @abstract
   * @returns {number} Bytes of video memory, or zero where the backend cannot tell.
   * @carbon
   */
  @meta.abstract
  GetTotalVideoMemory()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetUpscalingContext (trinity/trinityal/stub/Tr2RenderContextStub.h:285). Each backend overrides it.
   *
   * @abstract
   * @returns {null} None exists.
   * @carbon
   */
  @meta.abstract
  GetUpscalingContext()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetUpscalingInfo (trinity/trinityal/stub/Tr2RenderContextStub.h:288). Each backend overrides it.
   *
   * @abstract
   * @returns {object} "No upscaling", as the stub answers.
   * @carbon
   */
  @meta.abstract
  GetUpscalingInfo()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetUpscalingSetup (trinity/trinityal/stub/Tr2RenderContextStub.h:290). Each backend overrides it.
   *
   * @abstract
   * @returns {object} "No upscaling".
   * @carbon
   */
  @meta.abstract
  GetUpscalingSetup()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::GetViewport (trinity/trinityal/stub/Tr2RenderContextStub.h:226). Each backend overrides it.
   *
   * @abstract
   * @returns {object|null} A copy of it.
   * @carbon
   */
  @meta.abstract
  GetViewport()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::IsValid (trinity/trinityal/stub/Tr2RenderContextStub.h:75). Each backend overrides it.
   *
   * @abstract
   * @returns {boolean} The flag.
   * @carbon
   */
  @meta.abstract
  IsValid()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::MarkFrameEvent (trinity/trinityal/stub/Tr2RenderContextStub.h:291). Each backend overrides it.
   *
   * @abstract
   * @param {string} _frameEvent The event name.
   * @carbon
   */
  @meta.abstract
  MarkFrameEvent(_frameEvent)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::PopDepthStencil (trinity/trinityal/stub/Tr2RenderContextStub.h:231). Each backend overrides it.
   *
   * @abstract
   * @returns {number} An `ALResult`: whether one was restored.
   * @carbon
   */
  @meta.abstract
  PopDepthStencil()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::PopGpuMarker (trinity/trinityal/stub/Tr2RenderContextStub.h:265). Each backend overrides it.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  PopGpuMarker()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::PopRenderTarget (trinity/trinityal/stub/Tr2RenderContextStub.h:229). Each backend overrides it.
   *
   * @abstract
   * @param {number} [_slot] The slot.
   * @returns {number} An `ALResult`: whether one was restored.
   * @carbon
   */
  @meta.abstract
  PopRenderTarget(_slot)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::Present (trinity/trinityal/stub/Tr2RenderContextStub.h:73). Each backend overrides it.
   *
   * @abstract
   * @returns {number} An ALResult; fails on a lost or destroyed context.
   * @carbon
   */
  @meta.abstract
  Present()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::PushDepthStencil (trinity/trinityal/stub/Tr2RenderContextStub.h:230). Each backend overrides it.
   *
   * @abstract
   * @returns {number} `S_OK`.
   * @carbon
   */
  @meta.abstract
  PushDepthStencil()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::PushGpuMarker (trinity/trinityal/stub/Tr2RenderContextStub.h:264). Each backend overrides it.
   *
   * @abstract
   * @param {string} _marker The label.
   * @carbon
   */
  @meta.abstract
  PushGpuMarker(_marker)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::PushRenderTarget (trinity/trinityal/stub/Tr2RenderContextStub.h:228). Each backend overrides it.
   *
   * @abstract
   * @param {number} [_slot] The slot.
   * @returns {number} An `ALResult`: whether it was saved.
   * @carbon
   */
  @meta.abstract
  PushRenderTarget(_slot)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::ReleaseDeviceResources (trinity/trinityal/stub/Tr2RenderContextStub.h:77). Each backend overrides it.
   *
   * @abstract
   * @returns {boolean} True.
   * @carbon
   */
  @meta.abstract
  ReleaseDeviceResources()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::RenderPassHint (trinity/trinityal/stub/Tr2RenderContextStub.h:222). Each backend overrides it.
   *
   * @abstract
   * @param {...object} _attachments `Tr2ColorAttachment`s then a `Tr2DepthAttachment`.
   * @carbon
   */
  @meta.abstract
  RenderPassHint(_attachments)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::RunComputeShader (trinity/trinityal/stub/Tr2RenderContextStub.h:179). Each backend overrides it.
   *
   * @abstract
   * @param {number} _x Thread groups along x.
   * @param {number} _y Thread groups along y.
   * @param {number} _z Thread groups along z.
   * @returns {number} An `ALResult`: whether the dispatch was encoded.
   * @carbon
   */
  @meta.abstract
  RunComputeShader(_x, _y, _z)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::RunComputeShaderIndirect (trinity/trinityal/stub/Tr2RenderContextStub.h:183). Each backend overrides it.
   *
   * @abstract
   * @param {object} _indirectParams A `Tr2BufferAL` holding the group counts.
   * @param {number} [_offset] Byte offset of them, a multiple of 4.
   * @returns {number} An `ALResult`: `E_FAIL` for an invalid buffer or no compute program.
   * @carbon
   */
  @meta.abstract
  RunComputeShaderIndirect(_indirectParams, _offset)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::SetDepthStencil (trinity/trinityal/stub/Tr2RenderContextStub.h:217). Each backend overrides it.
   *
   * @abstract
   * @param {object|null} _depthStencil The backend's texture, or null to unbind.
   * @returns {number} An `ALResult`: whether it was bound.
   * @carbon
   */
  @meta.abstract
  SetDepthStencil(_depthStencil)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::SetIndices (trinity/trinityal/stub/Tr2RenderContextStub.h:87). Each backend overrides it.
   *
   * @abstract
   * @param {object} _buffer A `Tr2BufferAL`.
   * @returns {number} `S_OK`.
   * @carbon
   */
  @meta.abstract
  SetIndices(_buffer)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::SetIndices (trinity/trinityal/stub/Tr2RenderContextStub.h:87). Each backend overrides it.
   *
   * @abstract
   * @param {object} _buffer The backend's buffer.
   * @param {number} _stride Bytes per index.
   * @returns {number} `S_OK`.
   * @carbon
   */
  @meta.abstract
  SetIndices__Stride(_buffer, _stride)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::SetPresentParameters (trinity/trinityal/stub/Tr2RenderContextStub.h:67). Each backend overrides it.
   *
   * @abstract
   * @param {number} _adapter Which adapter.
   * @param {object} _presentParameters `{ mode: { width, height } }`.
   * @returns {number} An `ALResult` value.
   * @carbon
   */
  @meta.abstract
  SetPresentParameters(_adapter, _presentParameters)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::SetReadOnlyDepth (trinity/trinityal/stub/Tr2RenderContextStub.h:218). Each backend overrides it.
   *
   * @abstract
   * @param {boolean} _enable Whether depth is read-only.
   * @carbon
   */
  @meta.abstract
  SetReadOnlyDepth(_enable)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::SetRenderState (trinity/trinityal/stub/Tr2RenderContextStub.h:200). Each backend overrides it.
   *
   * @abstract
   * @param {number} _state A `RenderState` value.
   * @param {number} _value Its value.
   * @returns {number} An `ALResult` value.
   * @carbon
   */
  @meta.abstract
  SetRenderState(_state, _value)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::SetRenderStates (trinity/trinityal/stub/Tr2RenderContextStub.h:201). Each backend overrides it.
   *
   * @abstract
   * @param {object} _setup A `Tr2RenderStateSetup`.
   * @param {object} [_overrides] `{ invertedDepthTest, invertedCullMode, wireframe }`.
   * @returns {number} An `ALResult` value
   * @carbon
   */
  @meta.abstract
  SetRenderStates(_setup, _overrides)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::SetRenderTarget (trinity/trinityal/stub/Tr2RenderContextStub.h:220). Each backend overrides it.
   *
   * @abstract
   * @param {number} _slot The slot.
   * @param {object|null} _renderTarget The backend's texture, or null to unbind.
   * @param {number} [_slice] The array slice or cube face.
   * @returns {number} An `ALResult`: whether it was bound.
   * @carbon
   */
  @meta.abstract
  SetRenderTarget(_slot, _renderTarget, _slice)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::SetShaderProgram (trinity/trinityal/stub/Tr2RenderContextStub.h:100). Each backend overrides it.
   *
   * @abstract
   * @param {Tr2ShaderProgramAL} _shaderProgram The shader program.
   * @returns {number} `S_OK`.
   * @carbon
   */
  @meta.abstract
  SetShaderProgram(_shaderProgram)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::SetStreamSource (trinity/trinityal/stub/Tr2RenderContextStub.h:82). Each backend overrides it.
   *
   * @abstract
   * @param {number} _stream The slot.
   * @param {object} _buffer The backend's buffer.
   * @param {number} _offset Byte offset.
   * @param {number} _stride Bytes per vertex.
   * @returns {number} `S_OK`.
   * @carbon
   */
  @meta.abstract
  SetStreamSource(_stream, _buffer, _offset, _stride)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::SetTopology (trinity/trinityal/stub/Tr2RenderContextStub.h:99). Each backend overrides it.
   *
   * @abstract
   * @param {number} _topology A `Topology` value.
   * @returns {number} An `ALResult` value.
   * @carbon
   */
  @meta.abstract
  SetTopology(_topology)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::SetVertexLayout (trinity/trinityal/stub/Tr2RenderContextStub.h:198). Each backend overrides it.
   *
   * @abstract
   * @param {Tr2VertexLayoutAL} _layout The vertex layout.
   * @returns {number} `S_OK`.
   * @carbon
   */
  @meta.abstract
  SetVertexLayout(_layout)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::SetViewport (trinity/trinityal/stub/Tr2RenderContextStub.h:225). Each backend overrides it.
   *
   * @abstract
   * @param {object} _viewport `{ x, y, width, height, minZ, maxZ }`.
   * @returns {number} `S_OK`.
   * @carbon
   */
  @meta.abstract
  SetViewport(_viewport)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::SupportsBindlessTextures (trinity/trinityal/stub/Tr2RenderContextStub.h:278). Each backend overrides it.
   *
   * @abstract
   * @returns {boolean} Whether the backend binds textures without descriptor tables.
   * @carbon
   */
  @meta.abstract
  SupportsBindlessTextures()
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::UseAccelerationStructure (trinity/trinityal/stub/Tr2RenderContextStub.h:276). Each backend overrides it.
   *
   * @abstract
   * @param {object} _tlas The top-level structure.
   * @returns {number} `S_OK`, as the stub answers.
   * @carbon
   */
  @meta.abstract
  UseAccelerationStructure(_tlas)
  {
  }

  /**
   * Carbon: Tr2RenderContextAL::UseResources (trinity/trinityal/stub/Tr2RenderContextStub.h:275). Each backend overrides it.
   *
   * @abstract
   * @param {object} _destination Where they are used.
   * @param {number} _usage How they are used.
   * @param {object[]} _resources The resources.
   * @returns {number} `S_OK`: a residency hint with nothing to do here.
   * @carbon
   */
  @meta.abstract
  UseResources(_destination, _usage, _resources)
  {
  }
}

meta.define("Tr2RenderContextAL")(Tr2RenderContextAL);
