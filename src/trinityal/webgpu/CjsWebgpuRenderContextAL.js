import { BeClasses } from "#exposure/registry";
import { Tr2BufferAL } from "../Tr2BufferAL/index.js";
import { Tr2TextureAL } from "../Tr2TextureAL/index.js";
import { Tr2ConstantBufferAL } from "../Tr2ConstantBufferAL/index.js";
import { Tr2SamplerStateAL } from "../Tr2SamplerStateAL/index.js";
import { Tr2FenceAL } from "../Tr2FenceAL/index.js";
import { Tr2VertexLayoutAL } from "../Tr2VertexLayoutAL/index.js";
import { Tr2ShaderAL } from "../Tr2ShaderAL/index.js";
import { Tr2ShaderProgramAL } from "../Tr2ShaderProgramAL/index.js";
import { Tr2SwapChainAL } from "../Tr2SwapChainAL/index.js";
import { Tr2GpuTimerAL } from "../Tr2GpuTimerAL/index.js";
import { Tr2OcclusionQueryAL } from "../Tr2OcclusionQueryAL/index.js";
import { Tr2PipelineStatsQueryAL } from "../Tr2PipelineStatsQueryAL/index.js";
// Source: trinity/trinityal/metal/Tr2RenderContextMetal.h
// Source: trinity/trinityal/metal/Tr2RenderContextMetal.mm
// Source: trinity/trinityal/stub/Tr2RenderContextStub.h
//
// The WebGPU backend behind Carbon's abstraction layer.
//
// WHAT THIS REPLACED. `Tr2RenderContext` used to RECORD what Trinity asked for
// into an intent list, which `framePlan.js` partitioned and `frameExecutor.js`
// encoded. That mechanism had no Carbon counterpart - Carbon gives the same job
// to the abstraction layer, and a backend is simply called - and it is now
// deleted, along with all three of those files (runtime `1e881dec`).
//
// THE DIVISION OF LABOUR IS CARBON'S. `Tr2RenderContextAL` (metal) holds the
// bound state and validates; `MetalWorkQueue` owns the command buffer and the
// encoder lifetime. `DrawIndexedInstanced` there checks its index buffer,
// converts a primitive count to a vertex count, then calls the work queue,
// whose draw opens a render encoder if none is current
// (`Tr2RenderContextMetal.mm:414-436`, `MetalWorkQueue.mm:2922-2945`). This
// keeps that split, so `CjsWebgpuWorkQueue` is the only thing that knows when a
// pass begins.
//
// DEVICE-FREE, AS CARBON'S STUB IS. Every verb here is argument validation,
// state, and delegation - none of it needs a GPU, and Carbon ships a whole
// backend (`TrinityAL_stub`) on that basis. The device arrives when the work
// queue's recorded transitions are applied to a real command encoder.
//
// SCOPE. The verbs `Tr2RenderContext` forwards to a backend: the geometry and
// draw path Carbon's `SubmitGeometry` touches (`Tr2RenderContext.cpp:83-103`),
// the render-target and depth-stencil families with their per-slot stacks, the
// viewport, clear, compute and present. That is what installing this backend
// requires, because the context prefers the AL per verb and a missing one is a
// crash rather than a fallback.
//
// NOT HERE YET: texture creation, copies and mip generation. Absent rather than
// faked. Buffer creation IS here (`CreateBuffer`), because a Trinity class that
// fills a buffer per frame cannot pick its own backend.
//
// WHAT CARBON'S METAL BACKEND HAS THAT THIS DOES NOT, AND WHY.
//
// The parity check compares this file against the donors it cites, which
// includes all of metal - so Metal-only members are reported against a backend
// that has no reason to carry them. These are decisions, not a queue:
//
// - `BeginParallelEncoding`/`EndParallelEncoding`/`ForkContext` spread batch
//   encoding across threads. There is one thread here, and `Tr2RenderContext`
//   already records the same omission for the same reason.
// - `BufferRewritten` notifies the context that a buffer allocation was RENAMED
//   under it, so bound state picks up the new one. A WRITE_OFTEN
//   `CjsWebgpuBufferAL` does rename (see its head comment), but draws read
//   `GetDeviceBuffer` when they bind, so there is no stale binding to notify.
// - `CheckDrawResources` does not validate, which the first version of this
//   note claimed. Carbon BINDS dummy resources into unfilled slots and installs
//   the vertex descriptor, on every draw (`Tr2RenderContextMetal.mm:524-541`).
//   WebGPU has the same requirement and will reject a draw with an unfilled
//   binding, so the browser is not doing this for us - it is the thing that
//   rejects us. WE DO IT, under Metal's other name: `EmitRenderEncoderState`
//   resolves the pipeline, fills unbound slots with dummies and binds the
//   layout, inside every draw verb. A NAME divergence, not an absence. (Until
//   2026-09-10 this note said the divergence held "because the dispatcher fills
//   bindings before the draw reaches here"; there is no dispatcher.)
// - `ReleaseLater` defers destruction until the GPU has finished reading. A
//   `GPUBuffer` stays alive as long as a submitted command references it, so
//   the deferral has nothing to defer.
// - `UseConstantBuffer` is Metal-only and makes a constant buffer resident on
//   the COMPUTE encoder (`:1658-1673`); its only callers build the ray-tracing
//   shader table. No compute dispatches here and there is no ray tracing, so
//   there is nothing to make resident. (This note used to lump it with
//   `UploadConstants` and claim "there is no arena", which stopped being true
//   the day the arena landed. `UploadConstants` IS ported, above.)
// - `GetMetalContext` and `GetMetalWorkQueue` are Metal's native escape
//   hatches. Ours are `GetWebgpu` and `GetWorkQueue` - Carbon names these per
//   backend too, so a WebGPU spelling is the faithful thing, not a divergence.

import { meta, SettingBackend, SettingCategory } from "#schema";
import { registerSetting } from "#exposure/meta";
import { Tr2RenderContextAL, g_ccpStatistics_gpuFrameTime } from "../Tr2RenderContextAL.js";
import * as CcpLog from "#logging";
import { CjsWebgpuResourceBindings } from "./CjsWebgpuResourceBindings.js";
import { num } from "#math/num";
import { PixelFormat, RenderState, ShaderType, TextureType, Topology, Tr2CpuUsage, Tr2GpuUsage, Tr2LoadAction, Tr2StoreAction } from "#consts/render-context";
import { Tr2ColorAttachment, Tr2ConstantUsageAL, Tr2DepthAttachment, Tr2VertexLayoutALStub, resolveBindingPlan, ALResult, Failed, Tr2DrawUPHelper } from "#trinityal";
import { CjsWebgpuWorkQueue, DEPTH_WRITING_PIPELINES, EncoderType } from "./core/CjsWebgpuWorkQueue.js";
import { RegisterBindingUse, UnregisterBindingUse } from "./core/bindingIndex.js";
import { CjsWebgpuMipGenerator } from "./core/CjsWebgpuMipGenerator.js";
import { CjsWebgpuBufferAL } from "./CjsWebgpuBufferAL.js";
import { CjsWebgpuConstantBufferAL, CONSTANT_BUFFER_REGISTERS } from "./CjsWebgpuConstantBufferAL.js";
import { CjsWebgpuFenceAL } from "./CjsWebgpuFenceAL.js";
import { CjsWebgpuGpuTimerAL } from "./CjsWebgpuGpuTimerAL.js";
import { CjsWebgpuDevice, g_ccpStatistics_computePipelinesCreated, g_ccpStatistics_renderPipelinesCreated } from "./CjsWebgpuDevice.js";
import { CARBON_BACKEND_ADDRESS_MODES_SYMBOL } from "#resource/format";
import { CjsWebgpuSamplerStateAL } from "./CjsWebgpuSamplerStateAL.js";
import { CjsWebgpuTextureAL, DEPTH_SHADOW_VIEWS } from "./CjsWebgpuTextureAL.js";
import { CANVAS_PIXEL_FORMAT } from "./core/CjsWebgpuRenderTarget.js";
import { CjsWebgpuConstantArena } from "./core/CjsWebgpuConstantArena.js";
import { CjsWebgpuUtils } from "./core/CjsWebgpuUtils.js";
import { TOPOLOGIES } from "./core/topology.js";
import { SamplerDescriptionKey } from "../Tr2HalHelperStructures/Tr2SamplerDescription.js";
import { Tr2MsaaDesc } from "../Tr2HalHelperStructures/Tr2MsaaDesc.js";
import { CjsWebgpuCapsAL, CjsWebgpuPlatformCaps } from "./CjsWebgpuCapsAL.js";
import { CjsWebgpuPsoDescription, MAX_VERTEX_STREAMS } from "./core/CjsWebgpuPsoDescription.js";
import { CjsWebgpuShaderAL, WEBGPU_ENTRY_POINT } from "./CjsWebgpuShaderAL.js";
import { CjsWebgpuShaderProgramAL } from "./CjsWebgpuShaderProgramAL.js";
import { WebgpuVertexBufferLayout } from "./core/vertexFormat.js";
import { g_ccpStatistics_primitiveCount, g_ccpStatistics_sceneDrawcallCount, g_ccpStatistics_vertexCount } from "../Tr2RenderContextAL.js";
import { CcpStaticStatisticsEntry } from "../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsType_t } from "../../global/consts/ccpStatistics.js";

/**
 * Presented frames the GPU has not finished. Ours: Metal counts them in m_frameSemaphore (`MetalWorkQueue.mm:97, 557`)
 * and publishes no statistic.
 */
const framesInFlight = new CcpStaticStatisticsEntry("Trinity/AL/FramesInFlight", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Presented frames the GPU has not finished");

// MetalContext.mm:11-15: the constant data a frame uploads, which the constant arena holds.
const constantDataSize = new CcpStaticStatisticsEntry("Trinity/AL/constantDataSize", true, CcpStatisticsType_t.CST_MEMORY, "Total size of constant data uploaded per frame");

/** WebGPU's index format for a Carbon index stride, or null for one it lacks. */
const INDEX_FORMAT = Object.freeze({ 2: "uint16", 4: "uint32" });

/** Bind groups kept before the cache is dropped and rebuilt. */
const MAX_CACHED_BIND_GROUPS = 1024;

/**
 * Ours: how many input sets, with their keys, each bind-group state remembers, so the sets a frame's draws alternate
 * between (one per drawn object) find their key without building it again. A state whose draws cycle through more sets
 * than this misses every time. Measured with six avatars on the interior stage (sampled heap profile, 480 frames): the
 * key join allocated 32.4 KB a frame with no memory, 7.8 KB with 16 entries, and nothing with 32.
 */
const RECENT_BIND_GROUP_KEYS = 32;

/**
 * Ours: whether two bind-group input lists hold the same entries over their first `count`.
 *
 * @param {Array} a One list.
 * @param {Array} b The other.
 * @param {number} count The entries to compare.
 * @returns {boolean} Whether they match.
 */
function SameInputs(a, b, count)
{
  for (let i = 0; i < count; i += 1)
  {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/** Scenes a cached bind group may go unused before the sweep drops it (_SweepBindGroups). */
const BIND_GROUP_MAX_IDLE_SCENES = 120;

/** How often, in scenes, _SweepBindGroups looks. */
const BIND_GROUP_SWEEP_SCENES = 60;

/** The dummy texture format per binding sample type; float and unfilterable-float use rgba8unorm. */
const DUMMY_TEXTURE_FORMAT = { uint: "r8uint", sint: "r8sint", depth: "depth32float" };

// The dummy textures' keys, `viewDimension:sampleType`, made once each: every unfilled slot of every draw asks.
const DUMMY_TEXTURE_KEYS = new Map();

/**
 * The dummy-texture cache key for a view dimension and sample type, made once.
 *
 * @param {string} viewDimension A `GPUTextureViewDimension`.
 * @param {string} sampleType A `GPUTextureSampleType`.
 * @returns {string} The key.
 */
function DummyTextureKey(viewDimension, sampleType)
{
  let keys = DUMMY_TEXTURE_KEYS.get(viewDimension);
  if (keys === undefined)
  {
    keys = new Map();
    DUMMY_TEXTURE_KEYS.set(viewDimension, keys);
  }

  let key = keys.get(sampleType);
  if (key === undefined)
  {
    key = `${viewDimension}:${sampleType}`;
    keys.set(sampleType, key);
  }
  return key;
}

/**
 * The `GPUBuffer` behind a bound stream, or null.
 *
 * A stream is whatever Trinity bound: a `Tr2BufferAL` answers; anything else
 * does not, and the draw refuses. Trinity realizes a mesh batch's geometry
 * descriptor into suballocated buffers before binding it
 * (`RealizeBatchGeometry`, called from `Tr2RenderContext.SubmitGeometry`).
 */
function DeviceBufferOf(bound)
{
  return bound && bound.IsValid() ? bound.TrinityALImpl_GetObject().GetDeviceBuffer() : null;
}

/**
 * A clear colour as a `GPUColor`. `Tr2ColorAttachment.clearColor` is Carbon's
 * packed ARGB word (`Color_inline.h:15-22`); Trinity's clears also pass a
 * four-float colour, which is taken as r, g, b, a.
 */
function gpuColor(value)
{
  if (typeof value === "number")
  {
    return {
      r: ((value >>> 16) & 0xff) / 255,
      g: ((value >>> 8) & 0xff) / 255,
      b: (value & 0xff) / 255,
      a: ((value >>> 24) & 0xff) / 255
    };
  }

  if (value && value.length >= 4) return { r: value[0], g: value[1], b: value[2], a: value[3] };

  return value ?? { r: 0, g: 0, b: 0, a: 0 };
}

function fail(message)
{
  const error = new Error(`CjsWebgpuRenderContextAL: ${message}`);
  error.code = "CJS_WEBGPU_AL_INVALID";
  throw error;
}

/**
 * Whether two render-state override records (Tr2EffectStateManager's
 * `GetRenderStateOverrides`) are equal by value. Null is all-off.
 */
function SameOverrides(a, b)
{
  const first = a ?? NO_OVERRIDES, second = b ?? NO_OVERRIDES;
  return !!first.invertedDepthTest === !!second.invertedDepthTest
    && !!first.invertedCullMode === !!second.invertedCullMode
    && !!first.wireframe === !!second.wireframe;
}

/** What a null override record means. */
const NO_OVERRIDES = { invertedDepthTest: false, invertedCullMode: false, wireframe: false };

/**
 * How many vertices a primitive count describes, per topology.
 *
 * CARBON'S DRAW VERBS TAKE PRIMITIVES AND ITS BACKENDS DRAW VERTICES, so every
 * one of them converts (`Tr2RenderContextMetal.mm:424`, `ComputeVertexCount`).
 * The conversion depends on the bound topology, which is why the AL holds it.
 */
const VERTICES_PER_PRIMITIVE = Object.freeze({
  [Topology.TOP_TRIANGLES]: count => count * 3,
  [Topology.TOP_TRIANGLE_STRIP]: count => count + 2,
  [Topology.TOP_TRIANGLE_FAN]: count => count + 2,
  [Topology.TOP_LINES]: count => count * 2,
  [Topology.TOP_LINE_STRIP]: count => count + 1,
  [Topology.TOP_POINTS]: count => count
});

/** Carbon's `MAX_RENDER_TARGET`; the bound-target array is fixed width. */
const MAX_RENDER_TARGET = 8;

/**
 * The dummy vertex element's format for a missing input, by the input's
 * declared Tr2ShaderPipelineInputAL::Type (FLOAT 0, INT 1, UINT 2; the string
 * form is vertexLayoutMatch's FALLBACK_INPUT_TYPE): Metal's Char4 / UChar4 /
 * Float4 (Tr2VertexLayoutALMetal.mm:147-156).
 */
const DUMMY_VERTEX_FORMAT = Object.freeze({
  0: "float32x4",
  1: "sint8x4",
  2: "uint8x4",
  FLOAT: "float32x4",
  INT: "sint8x4",
  UINT: "uint8x4"
});


/**
 * The primary render context, Carbon's process-wide one.
 *
 * A MODULE-LEVEL BINDING, matching the stub, because Carbon's is a static on
 * the class and a JavaScript static field would be per-subclass. There is one
 * primary context per process in Carbon and there is one here.
 */
let primaryRenderContext = null;

// CONSTANT_BUFFER_REGISTERS (Metal's `METAL_CONST_BUFFER_COUNT`) is declared beside
// the constant buffer, whose `SetConstants` keys the bound table with it too.

// Each arena page's key part in a bind group's key, made once per page.
const PAGE_KEYS = [];

/**
 * An arena page's key part.
 *
 * @param {number} page The page.
 * @returns {string} `p<page>`.
 */
function PageKey(page)
{
  return PAGE_KEYS[page] ?? (PAGE_KEYS[page] = `p${page}`);
}

// The stages a uniform binding's visibility bits name, in the order _ConstantBufferFor tries them.
const CONSTANT_STAGE_BITS = [ 1, 2, 4 ];
const CONSTANT_STAGES = [ ShaderType.VERTEX_SHADER, ShaderType.PIXEL_SHADER, ShaderType.COMPUTE_SHADER ];

/**
 * One texel of a UAV clear value in a storage format, as D3D converts it: ClearUnorderedAccessViewFloat into a float,
 * unorm or snorm format (IEEE halves, saturated and rounded norms), ClearUnorderedAccessViewUint's bits into an integer
 * format. Null for a format and value kind that do not go together.
 *
 * @param {string} format The texture's `GPUTextureFormat`, one of the storage formats.
 * @param {ArrayLike<number>} value The four channels.
 * @param {boolean} clearWithFloat Whether the value is float or integer.
 * @returns {Uint8Array|null} The texel's bytes.
 */
function ClearTexel(format, value, clearWithFloat)
{
  const channels = format.startsWith("rgba") ? 4 : format.startsWith("rg") ? 2 : 1;
  const bits = format.includes("32") ? 32 : format.includes("16") ? 16 : 8;
  const float = format.endsWith("float"), unorm = format.endsWith("unorm"), snorm = format.endsWith("snorm");
  if (clearWithFloat !== (float || unorm || snorm)) return null;

  const bytes = new Uint8Array(channels * bits / 8); // alloc: one texel, made per clear
  const view = new DataView(bytes.buffer); // alloc: its view, made per clear
  for (let channel = 0; channel < channels; channel++)
  {
    const v = Number(value[channel]);
    const offset = channel * bits / 8;
    if (float && bits === 32) view.setFloat32(offset, v, true);
    else if (float) view.setUint16(offset, num.toHalfFloatIEEE(v), true);
    else if (unorm) view.setUint8(offset, Math.round(Math.min(1, Math.max(0, v)) * 255));
    else if (snorm) view.setInt8(offset, Math.round(Math.min(1, Math.max(-1, v)) * 127));
    else if (bits === 32) view.setUint32(offset, v >>> 0, true);
    else if (bits === 16) view.setUint16(offset, v & 0xffff, true);
    else view.setUint8(offset, v & 0xff);
  }
  return bytes;
}

/** WebGPU behind the abstraction layer, holding a work queue as Metal does.
 *
 * Carbon: Tr2RenderContextAL (trinity/trinityal/metal/Tr2RenderContextMetal.h:55)
 */
export class CjsWebgpuRenderContextAL extends Tr2RenderContextAL
{
  /**
   * The shader stages this backend runs, a bit per stage: `SHADER_TYPE_MASK`,
   * which `SHADER_TYPE_EXISTS` tests (`Tr2RenderContextEnum.h:413`). Vertex,
   * pixel and compute, as Metal's (`Tr2RenderContextMetal.h:190-191`).
   */
  static SHADER_TYPE_MASK = (1 << ShaderType.VERTEX_SHADER) | (1 << ShaderType.PIXEL_SHADER) | (1 << ShaderType.COMPUTE_SHADER);

  /** m_workQueue */
  _workQueue = new CjsWebgpuWorkQueue();

  /** m_isValid */
  _isValid = false;

  /** m_metalPrimitiveInfo - the topology following draws use. */
  _topology = Topology.TOP_TRIANGLES;

  /** m_metalIndexBuffer */
  _indexBuffer = null;

  /** The bound index buffer's stride in bytes, which picks the index format. */
  _indexStride = 0;

  /** Vertex streams by slot, as SetStreamSource fills them. */
  _streams = [];

  /** m_vertexLayout */
  _vertexLayout = null;

  /** m_shaderProgram */
  _shaderProgram = null;

  /** Direct bindings for the currently selected shader program. */
  _resourceBindings = new CjsWebgpuResourceBindings();

  // Carbon's m_psoDescription half that exists so far: the authored setup and
  // the overrides it must be projected through, plus m_dirtyPso. The rest of
  // the description - shader program, vertex layout, topology, target formats -
  // is already held by the fields above and around; assembling and caching it
  // is the next piece of the immediate-draw route.

  /** The render-state setup set last; setting the same setup and overrides again changes nothing. */
  _renderStateSetup = null;

  /** The render-state overrides set with the setup. */
  _renderStateOverrides = null;

  /** m_dirtyPso */
  _pipelineDirty = true;

  /**
   * m_drawUPHelper, DX12's name for it; DX11 calls the same thing m_drawUP.
   *
   * Owned rather than shared, as every backend owns its own: the ring's slots
   * are only safe because one context advances one cursor.
   */
  _drawUP = new Tr2DrawUPHelper();

  /**
   * m_frameTimer (Tr2PrimaryRenderContextDx11.h:95): the GPU time of each frame, for `Trinity/AL/GpuFrameTime`.
   * Metal reads its frame command buffer's GPU times instead (MetalWorkQueue.mm:636-648), which WebGPU does not
   * report, so this follows dx11's timer.
   */
  _frameTimer = new Tr2GpuTimerAL();

  /**
   * m_psoDescription. Carbon's setters accumulate into one of these and mark it
   * dirty; every draw entry then calls `SetAllState`, which resolves a pipeline
   * from a cache keyed on the description's hash and binds it
   * (`Tr2RenderContextDx12.cpp:763-806`, `:810-880`).
   *
   * The class was written for this and wired to nothing until 2026-09-09. It is
   * filled here so the description is always current; RESOLVING it is the next
   * step, and needs the bound program to carry its effect package.
   */
  _psoDescription = new CjsWebgpuPsoDescription();

  /** m_boundRenderTarget[MAX_RENDER_TARGET] */
  _boundRenderTargets = new Array(MAX_RENDER_TARGET).fill(null);

  /** The array slice or cube face each slot's target is bound at. */
  _boundRenderTargetSlices = new Array(MAX_RENDER_TARGET).fill(0);

  /** m_stackRT[MAX_RENDER_TARGET] - one stack per slot, as Carbon has. */
  _renderTargetStacks = Array.from({ length: MAX_RENDER_TARGET }, () => []);

  /** The bound depth-stencil target, a copy the context owns; null for none. */
  _depthStencil = null;

  /** The depth-stencil targets saved by PushDepthStencil, a copy or null each, popped in reverse. */
  _depthStencilStack = [];

  /** A copy of the viewport set last, or null for the whole target. */
  _viewport = null;

  // THE DEVICE HALF, AND WHY IT IS OPTIONAL. Composed, this backend draws:
  // `BeginScene` opens a command encoder, the work queue turns it into real
  // render passes, the draw verbs resolve a pipeline and bind groups from the
  // bound state and record into the live pass, and `EndScene` submits.
  // Uncomposed it validates verbs and records transitions - the stub backend
  // Carbon ships, and the thing every headless test relies on.
  //
  // IT IS HANDED VERBS, NEVER A BATCH. Until 2026-09-10 it also declared
  // `RenderBatches`, a Trinity method, and needed a resolver and a dispatcher
  // to turn the batches it was handed into bindings - the inversion this lane
  // was opened to undo. Trinity's own walk (`Tr2RenderContext.RenderBatchesInOrder`)
  // now calls the same verbs Carbon's does.

  /** The WebGPU device holder the context draws with, or null before it is created. */
  _webgpu = null;

  /** The canvas render target the context presents to, from which each frame is acquired. */
  _renderTarget = null;

  /**
   * The backend's translation tables, `MetalContext::m_utils` (`MetalContext.h:34`),
   * reached as Metal reaches its own: `context.m_utils.GetGPUTextureFormat(...)`.
   */
  _utils = new CjsWebgpuUtils();

  /** The frame's command encoder, from `CreateCommandBuffer` to EndScene's submit. */
  _commandEncoder = null;

  /** The acquired swap-chain frame, valid only within one scene. */
  _frame = null;

  /**
   * @param {object} [composition] The device half; omit for the stub backend.
   * @param {object} [composition.webgpu] A `CjsWebgpuDevice`.
   * @param {object} [composition.renderTarget] A `CjsWebgpuRenderTarget`.
   */
  constructor({ webgpu = null, renderTarget = null } = {})
  {
    super();
    if (webgpu && !renderTarget)
    {
      fail("a composed backend needs a render target as well as a device");
    }

    this._webgpu = webgpu;
    this._renderTarget = renderTarget;
    this._workQueue.SetCommandQueue(() => this.CreateCommandBuffer());

    // The description starts in step with the state it describes. Carbon's
    // struct is constructed with the same defaults its context has, so a
    // description read before any setter runs describes what is actually bound
    // rather than an empty pipeline.
    this._psoDescription.topology = this._topology;
  }

  /**
   * Whether this backend can actually draw.
   *
   * @returns {boolean} True once a device has been composed in.
   */
  IsComposed()
  {
    return this._webgpu !== null;
  }

  /**
   * The device this context draws through.
   *
   * Carbon's buffer and texture AL types take a `Tr2PrimaryRenderContextAL&` in
   * `Create` and reach the device through it (`Tr2BufferAL.h:47`), so the
   * context being the way to the device is Carbon's shape, not a shortcut.
   *
   * @returns {object|null} The `CjsWebgpuDevice`, or null before composition.
   */
  GetWebgpu()
  {
    return this._webgpu;
  }

  /**
   * Creates a device-backed buffer, this backend's kind of `Tr2BufferAL`.
   *
   * The stub context answers the same call with a `Tr2BufferALStub`, which is
   * how a Trinity class gets the right buffer for the running backend without
   * importing either - see the note on the stub's `CreateBuffer`.
   *
   * @param {object} description A `Tr2BufferDescriptionAL`.
   * @param {ArrayBufferView|null} [initialData] Initial contents, if any.
   * @param {boolean} [implementationOnly=false] When true, returns `{ result, implementation }` with this backend's implementation, for a `Tr2BufferAL` handle to own; otherwise a created `Tr2BufferAL`.
   * @returns {object|null} The created buffer, or null when Create refused.
   */
  CreateBuffer(description, initialData = null, implementationOnly = false)
  {
    if (implementationOnly)
    {
      const implementation = new CjsWebgpuBufferAL();
      const result = implementation.Create(description, initialData, this);
      if (Failed(result)) implementation.Destroy();
      return { result, implementation };
    }
    const value = new Tr2BufferAL();
    return Failed(value.Create(description, initialData, this)) ? null : value;
  }

  /**
   * Creates a vertex layout; with `implementationOnly`, this backend's
   * implementation and its result, for the `Tr2VertexLayoutAL` handle to own.
   *
   * The handle's `Create` asks here because this is where Carbon's platform
   * include resolves (`Tr2VertexLayoutAL.cpp:5`); the implementation is
   * created against this context as `m_layout->Create( definition,
   * renderContext )` is (`Tr2VertexLayoutAL.cpp:21-30`). Without
   * `implementationOnly` it returns a created handle for probes and tests.
   *
   * IT HOLDS THE DEFINITION AND NOTHING DEVICE-SIDE, and that is not a stub
   * standing in for real work. WebGPU has no input-layout object: the vertex
   * buffer layouts are part of the render pipeline descriptor and are fixed at
   * pipeline creation, so a layout here can only be the definition a pipeline
   * will later be built from. That is why `Tr2VertexLayoutALStub` is the right
   * implementation for this backend too rather than a placeholder for a WebGPU one.
   *
   * @param {object[]|object} definition The vertex element list or definition.
   * @param {boolean} [implementationOnly] Whether the handle is asking.
   * @returns {object|null} `{ result, implementation }`, a handle, or null when Create refused.
   */
  CreateVertexLayout(definition, implementationOnly = false)
  {
    if (!implementationOnly)
    {
      const value = new Tr2VertexLayoutAL();
      return Failed(value.Create(definition, this)) ? null : value;
    }

    const implementation = new Tr2VertexLayoutALStub();
    const result = implementation.Create(definition, this);
    if (Failed(result)) implementation.Destroy();
    return { result, implementation };
  }

  /**
   * Creates a constant buffer; with `implementationOnly`, this backend's
   * implementation and its result, for the `Tr2ConstantBufferAL` handle to own.
   *
   * The handle's `Create` asks here because this is where Carbon's platform
   * include resolves (`Tr2ConstantBufferAL.cpp:6`), so the handle's size
   * ceiling (`Tr2ConstantBufferAL.cpp:30-34`) is applied here against this
   * backend's `MAX_CONSTANT_BUFFER_SIZE` (`CjsWebgpuPlatformCaps`, WebGPU's
   * guaranteed uniform binding size). Without `implementationOnly` it returns a
   * created handle - an empty one for no size - for probes and tests.
   *
   * @param {number} [size] Bytes; zero returns an empty, invalid handle.
   * @param {number} [usage] A `Tr2ConstantUsageAL`.
   * @param {ArrayBufferView|null} [initialData] Initial contents, if any.
   * @param {boolean} [implementationOnly] Whether the handle is asking.
   * @returns {object|null} `{ result, implementation }`, a handle, or null when a sized Create refused.
   */
  CreateConstantBuffer(size = 0, usage = Tr2ConstantUsageAL.REUSABLE, initialData = null, implementationOnly = false)
  {
    if (implementationOnly)
    {
      if (size > CjsWebgpuPlatformCaps.MAX_CONSTANT_BUFFER_SIZE) return { result: ALResult.E_INVALIDARG, implementation: null };

      const implementation = new CjsWebgpuConstantBufferAL();
      const result = implementation.Create(size, usage, initialData, this);
      if (Failed(result)) implementation.Destroy();
      return { result, implementation };
    }

    const value = new Tr2ConstantBufferAL();
    return size > 0 && Failed(value.Create(size, usage, initialData, this)) ? null : value;
  }

  /**
   * Creates a fence; with `implementationOnly`, this backend's implementation
   * and its result, for the `Tr2FenceAL` handle to own.
   *
   * The handle's `Create` asks here because this is where Carbon's platform
   * include resolves (`Tr2FenceAL.cpp:5`); the implementation is created
   * against this context as `m_fence->Create( renderContext )` is
   * (`Tr2FenceAL.cpp:22-31`). Without `implementationOnly` it returns a created
   * handle for probes and tests; Trinity creates its handles itself.
   *
   * @param {boolean} [implementationOnly] Whether the handle is asking.
   * @returns {object|null} `{ result, implementation }`, a handle, or null when Create refused.
   */
  CreateFence(implementationOnly = false)
  {
    if (!implementationOnly)
    {
      const value = new Tr2FenceAL();
      return Failed(value.Create(this)) ? null : value;
    }

    const implementation = new CjsWebgpuFenceAL();
    const result = implementation.Create(this);
    if (Failed(result)) implementation.Destroy();
    return { result, implementation };
  }

  /**
   * Creates a swap chain; with `implementationOnly`, this backend's
   * implementation and its result, for the `Tr2SwapChainAL` handle to own.
   *
   * The handle's `Create` asks here because this is where Carbon's platform
   * include resolves (`Tr2SwapChainAL.cpp:5`; the implementation is created as
   * `m_swapChain->Create( windowHandle, renderContext )` is, `:21-31`).
   * Without `implementationOnly` it returns a created handle for probes and
   * tests.
   *
   * REFUSED WITH `E_FAIL`: this backend's caps report no standalone swap chain
   * (`SupportsStandaloneSwapChain`), because the browser owns presentation of
   * the one canvas the context draws to. Every Carbon backend supports one, so
   * there is no donor refusal; Carbon's own tests gate on the cap
   * (`trinityal/tests/SwapChain.cpp:28`), and `E_FAIL` is the answer its
   * backends give for a capability the device lacks (`Tr2GpuTimerALMetal.mm:48-51`).
   *
   * @param {number|object} windowHandle The window to present into.
   * @param {boolean} [implementationOnly] Whether the handle is asking.
   * @returns {object|null} `{ result, implementation }`, a handle, or null when Create refused.
   */
  CreateSwapChain(windowHandle, implementationOnly = false)
  {
    if (!implementationOnly)
    {
      const value = new Tr2SwapChainAL();
      return Failed(value.Create(windowHandle, this)) ? null : value;
    }

    return { result: ALResult.E_FAIL, implementation: null };
  }

  /**
   * Creates a GPU timer; with `implementationOnly`, this backend's
   * implementation and its result, for the `Tr2GpuTimerAL` handle to own.
   *
   * The handle's `Create` asks here because this is where Carbon's platform
   * include resolves (`Tr2GpuTimerAl.cpp:6`; the implementation is created as
   * `m_gpu_timer->Create( renderContext )` is, `:20-35`). Without
   * `implementationOnly` it returns a created handle for probes and tests.
   *
   * The implementation is `CjsWebgpuGpuTimerAL`, on the optional `timestamp-query`
   * feature; without it `Create` refuses with `E_FAIL`, as Metal's does when the
   * device cannot sample counters (`Tr2GpuTimerALMetal.mm:48-51`).
   *
   * @param {boolean} [implementationOnly] Whether the handle is asking.
   * @returns {object|null} `{ result, implementation }`, a handle, or null when Create refused.
   */
  CreateGpuTimer(implementationOnly = false)
  {
    if (!implementationOnly)
    {
      const value = new Tr2GpuTimerAL();
      return Failed(value.Create(this)) ? null : value;
    }

    const implementation = new CjsWebgpuGpuTimerAL();
    const result = implementation.Create(this);
    if (Failed(result)) implementation.Destroy();
    return { result, implementation };
  }

  /**
   * Creates an occlusion query; with `implementationOnly`, this backend's
   * implementation and its result, for the `Tr2OcclusionQueryAL` handle to own.
   *
   * The handle's `Create` asks here because this is where Carbon's platform
   * include resolves (`Tr2OcclusionQueryAL.cpp:5`; the implementation is
   * created as `m_query->Create( renderContext )` is, `:23-32`). Without
   * `implementationOnly` it returns a created handle for probes and tests.
   *
   * REFUSED WITH `E_FAIL`, the answer Carbon's backends give for a query the
   * device cannot make (`Tr2GpuTimerALMetal.mm:48-51`). This backend has no
   * occlusion query implementation; WebGPU's would sit on an `occlusion`
   * `GPUQuerySet`.
   *
   * @param {boolean} [implementationOnly] Whether the handle is asking.
   * @returns {object|null} `{ result, implementation }`, a handle, or null when Create refused.
   */
  CreateOcclusionQuery(implementationOnly = false)
  {
    if (!implementationOnly)
    {
      const value = new Tr2OcclusionQueryAL();
      return Failed(value.Create(this)) ? null : value;
    }

    return { result: ALResult.E_FAIL, implementation: null };
  }

  /**
   * Creates a pipeline statistics query; with `implementationOnly`, this backend's
   * implementation and its result, for the `Tr2PipelineStatsQueryAL` handle to own.
   *
   * The handle's `Create` asks here because this is where Carbon's platform
   * include resolves (`Tr2PipelineStatsQueryAL.h:48`; the implementation is
   * created as `m_query->Create( renderContext )` is,
   * `Tr2PipelineStatsQueryAL.cpp:24-33`). Without `implementationOnly` it
   * returns a created handle for probes and tests.
   *
   * REFUSED WITH `E_FAIL`, as Metal's `Create` refuses when the device has no
   * statistics counter set (`Tr2PipelineStatsQueryALMetal.mm:69-72`,
   * `:107-110`). WebGPU has no pipeline statistics query at all.
   *
   * @param {boolean} [implementationOnly] Whether the handle is asking.
   * @returns {object|null} `{ result, implementation }`, a handle, or null when Create refused.
   */
  CreatePipelineStatsQuery(implementationOnly = false)
  {
    if (!implementationOnly)
    {
      const value = new Tr2PipelineStatsQueryAL();
      return Failed(value.Create(this)) ? null : value;
    }

    return { result: ALResult.E_FAIL, implementation: null };
  }

  /**
   * Carbon's `Tr2SamplerStateALFactory` (`Tr2SamplerStateAL.h:41-43`), keyed on
   * the description: equal descriptions are one state.
   */
  _samplerStates = new Map();

  /**
   * Carbon's `Tr2ObjectFactory::Get` on `m_samplerStateFactory`
   * (`Tr2ObjectFactory.h:14-33`, reached from `Tr2SamplerStateAL.cpp:25-28`):
   * one implementation per distinct description, an invalid cached one erased
   * and recreated, a refused create not cached. The primary context owns the
   * factory and hands back the shared object, which is why a bind group's key
   * can compare sampler states by identity.
   *
   * With `implementationOnly` it returns `{ result, implementation }` for the
   * `Tr2SamplerStateAL` handle; otherwise a new handle sharing it, or null.
   *
   * Adapted: `SamplerDescriptionKey` stands in for Carbon's hash of
   * `Tr2SamplerDescription`; a missing description, which C++ cannot pass, is
   * refused with `E_INVALIDARG`.
   *
   * @param {object} description A `Tr2SamplerDescription`, either spelling.
   * @param {boolean} [implementationOnly] Whether the handle is asking.
   * @returns {object|null} `{ result, implementation }`, a handle, or null.
   */
  CreateSamplerState(description, implementationOnly = false)
  {
    if (!implementationOnly)
    {
      const value = new Tr2SamplerStateAL();
      return Failed(value.Create(description, this)) ? null : value;
    }

    const key = SamplerDescriptionKey(description);
    if (key === null) return { result: ALResult.E_INVALIDARG, implementation: null };

    const existing = this._samplerStates.get(key);
    if (existing && existing.IsValid()) return { result: ALResult.S_OK, implementation: existing };
    if (existing) this._samplerStates.delete(key);

    const implementation = new CjsWebgpuSamplerStateAL();
    const result = implementation.Create(description, this);
    if (Failed(result)) return { result, implementation: null };

    this._samplerStates.set(key, implementation);
    return { result, implementation };
  }

  /**
   * Creates one shader stage; with `implementationOnly`, this backend's
   * implementation and its result, for the `Tr2ShaderAL` handle to own.
   *
   * The handle's `Create` asks here because this is where Carbon's platform
   * include resolves (`Tr2ShaderAL.cpp:6`); the implementation is created
   * against this context as `m_shader->Create( type, bytecode, signature,
   * shaderPath, renderContext )` is (`Tr2ShaderAL.cpp:142-156`). Without
   * `implementationOnly` it returns a created handle for probes and tests.
   *
   * THE FIRST CONSTRUCTION OF THESE CLASSES. `CjsWebgpuShaderAL` and
   * `CjsWebgpuShaderProgramAL` were written for the immediate-draw route and
   * nothing built one, because the state manager had no way to ask a backend
   * for a shader. This is that way.
   *
   * @param {number} stageType A Carbon `ShaderType`.
   * @param {ArrayBufferView|string} bytecode WGSL source, as this backend's
   *   bytecode; see the head comment on `CjsWebgpuShaderAL`.
   * @param {object|null} signature The reflected signature.
   * @param {string} [shaderPath] A debug label.
   * @param {boolean} [implementationOnly] Whether the handle is asking.
   * @returns {object|null} `{ result, implementation }`, a handle, or null when Create refused.
   */
  CreateShader(stageType, bytecode, signature, shaderPath = "", implementationOnly = false)
  {
    if (!implementationOnly)
    {
      const value = new Tr2ShaderAL();
      return Failed(value.Create(stageType, bytecode, signature, shaderPath, this)) ? null : value;
    }

    const implementation = new CjsWebgpuShaderAL();
    const result = implementation.Create(stageType, bytecode, signature, shaderPath, this);
    if (Failed(result)) implementation.Destroy();
    return { result, implementation };
  }

  /**
   * Links `Tr2ShaderAL` values into a program; with `implementationOnly`, this
   * backend's implementation and its result, for the `Tr2ShaderProgramAL`
   * handle to own.
   *
   * The handle's `Create` asks here because this is where Carbon's platform
   * include resolves (`Tr2ShaderProgramAL.cpp:5`); the implementation links
   * the handles as `m_program->Create( shaders, count, renderContext )` does
   * (`Tr2ShaderProgramAL.cpp:23-32`). Without `implementationOnly` it returns
   * a created handle for probes and tests.
   *
   * @param {object[]} shaders The `Tr2ShaderAL` stages to link.
   * @param {number} [count] How many to link; all of them by default.
   * @param {boolean} [implementationOnly] Whether the handle is asking.
   * @returns {object|null} `{ result, implementation }`, a handle, or null when Create refused.
   */
  CreateShaderProgram(shaders, count = shaders.length, implementationOnly = false)
  {
    if (!implementationOnly)
    {
      const value = new Tr2ShaderProgramAL();
      return Failed(value.Create(shaders, count, this)) ? null : value;
    }

    const implementation = new CjsWebgpuShaderProgramAL();
    const result = implementation.Create(shaders, count, this);
    if (Failed(result)) implementation.Destroy();
    return { result, implementation };
  }

  /**
   * How many batches this backend has encoded since it was created.
   *
   * A HARNESS NEEDS THIS AND A FRAME DOES NOT, which is why it counts batches
   * rather than reporting them: "did anything draw" is the question a test asks
   * when the alternative is trusting an empty canvas. Carbon answers it with
   * `CCP_STATS_INC( batchCount )` for the same reason.
   *
   * @returns {number} Batches encoded.
   */
  GetDrawnBatchCount()
  {
    return this._drawnBatchCount;
  }

  /** Ours: the draws issued, counted for statistics. */
  _drawnBatchCount = 0;

  /**
   * The work queue this backend records through.
   *
   * @returns {CjsWebgpuWorkQueue} The queue.
   */
  GetWorkQueue()
  {
    return this._workQueue;
  }

  /** m_caps, built once against whatever device this backend was composed with. */
  _caps = null;

  /**
   * What this backend can do.
   *
   * Carbon returns a reference to a member (`Tr2RenderContextMetal.mm:855-858`),
   * so the object is stable across calls; built lazily here because the device
   * is a constructor argument and the caps read its limits.
   *
   * @implemented
   * @returns {CjsWebgpuCapsAL} The capabilities.
   */
  GetCaps()
  {
    this._caps ??= new CjsWebgpuCapsAL(this._webgpu);

    return this._caps;
  }

  /**
   * m_frameNumber. Carbon's Metal backend keeps this on the context behind it
   * (`Tr2RenderContextMetal.mm:1686-1694`); there is no such object here, so it
   * lives on the backend, exactly as the stub keeps it.
   */
  _frameNumber = 0;

  /**
   * The most frames the GPU may have unfinished before the next one waits. Metal's m_frameSemaphore starts at the same 2
   * (`MetalWorkQueue.mm:97`). Higher keeps a busy GPU fuller, and shows older frames.
   */
  static maxFramesInFlight = 2;

  /**
   * The scenes ended so far. Ours, beside Carbon's frame number: WebGPU submits at every EndScene, and a pick or a
   * capture is a scene of its own between two frames.
   */
  _sceneNumber = 0;

  /**
   * A promise per presented frame the GPU has not finished, oldest first: what Metal's m_frameSemaphore counts down.
   * A scene that drew into the canvas is one, since the browser presents the canvas after its submit; a pick is not.
   */
  _framesInFlight = [];

  /**
   * Whether the GPU has `maxFramesInFlight` frames unfinished.
   *
   * @adapted Metal waits on m_frameSemaphore in BlitToDrawableAndPresent (`MetalWorkQueue.mm:557`) and its completed
   *   handler signals it (`:654-667`). JavaScript cannot wait, so the caller starts no frame while this is true.
   * @returns {boolean} Whether the limit is reached.
   */
  IsFrameLimitReached()
  {
    return this._framesInFlight.length >= CjsWebgpuRenderContextAL.maxFramesInFlight;
  }

  /**
   * Settles when the GPU finishes its oldest frame. A host whose frame reached the limit waits for this before it asks
   * the browser for the next one: Chrome calls back late after callbacks that draw nothing.
   *
   * @adapted DX12's WaitForFenceDx12 (`Tr2PrimaryRenderContextDx12.cpp:1097-1120`) blocks; this returns the wait.
   * @returns {Promise<void>} The oldest unfinished frame's promise. Ask only while IsFrameLimitReached.
   */
  WaitForFrame()
  {
    return this._framesInFlight[0];
  }

  /**
   * The frame being recorded now.
   *
   * @implemented
   * @returns {number} One past the last frame presented.
   */
  GetRecordingFrameNumber()
  {
    return this._frameNumber + 1;
  }

  /**
   * The scene being recorded now, for what is safe to write again once its scene is submitted: WebGPU orders a
   * `writeBuffer` after every earlier submit, and before the submit of the scene being recorded.
   *
   * @returns {number} One past the last scene submitted.
   */
  GetRecordingSceneNumber()
  {
    return this._sceneNumber + 1;
  }

  /**
   * The last frame presented (`Present`), as Metal counts it (`MetalContext.mm:465-470`).
   *
   * @adapted PRESENTED, NOT COMPLETED. `GPUQueue.submit` returns without waiting, and the only handle on actual
   *   completion is `onSubmittedWorkDone`, a promise - so a truthful "rendered" count would lag by an unbounded
   *   amount and could not be read synchronously. A presented frame was submitted before, so a ring buffer fencing
   *   against this number is protected by submission order rather than by GPU completion.
   * @returns {number} Frames presented.
   */
  GetRenderedFrameNumber()
  {
    return this._frameNumber;
  }

  /**
   * Creates the device. Carbon gates every resource create on this.
   *
   * After a device loss this is Carbon's `CreateDeviceInt` on the recovery
   * path (`TriDevice::ChangeDevice`, TriDevice.cpp:340-420): it asks the
   * WebGPU boundary for a replacement device.
   *
   * @adapted `requestAdapter`/`requestDevice` are
   *   asynchronous, while Carbon's device creation is synchronous. The first
   *   call after a loss starts the replacement and answers `E_DEVICELOST`;
   *   TriDevice retries `ChangeDevice` every tick while its device is lost, as
   *   Carbon's does (TriDevice12.cpp:308-315), and a later call answers `S_OK`
   *   once the new device exists. A failed replacement is logged, answered with
   *   `E_FAIL`, and retried on the next call. When it lands, the sampler
   *   factory's states are created again against the new device, keeping their
   *   identity, since pass descriptions compare them by identity.
   * @returns {number} An `ALResult`: `S_OK`, `E_DEVICELOST` while a
   *   replacement is pending, or `E_FAIL` when one failed.
   */
  CreateDevice()
  {
    if (this._webgpu && this._webgpu.IsLost())
    {
      if (this._recreateFailure)
      {
        const failure = this._recreateFailure;
        this._recreateFailure = null;
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "WebGPU device recreation failed: %s", failure.message);
        return ALResult.E_FAIL;
      }

      if (!this._recreating)
      {
        // No device until a CreateDevice answers S_OK again, as Carbon has
        // none between DestroyMainThreadRenderContext and CreateDeviceInt.
        this._isValid = false;
        this._recreating = this._webgpu.Recreate().then(
          () => { this._recreating = null; },
          error => { this._recreating = null; this._recreateFailure = error; }
        );
      }
      return ALResult.E_DEVICELOST;
    }

    if (this._recreating) return ALResult.E_DEVICELOST;

    this._isValid = true;

    if (this._webgpu && this._samplerGeneration !== this._webgpu.GetGeneration())
    {
      // A state whose GPU object came from an earlier device generation is
      // created again in place (its Create needs a valid context).
      for (const state of this._samplerStates.values()) state.Create(state.GetDescription(), this);
      this._samplerGeneration = this._webgpu.GetGeneration();
    }

    // dx11 makes the frame timer with the device (Tr2PrimaryRenderContextDx11.cpp:444).
    this._frameTimer.Create(this);

    return ALResult.S_OK;
  }

  /** A device replacement in flight after a loss, or null. */
  _recreating = null;

  /** The error a finished replacement failed with, reported once by CreateDevice. */
  _recreateFailure = null;

  /** The device generation the sampler factory's GPU objects belong to. */
  _samplerGeneration = 1;

  /**
   * Whether a device exists.
   *
   * @adapted Carbon's DX backends learn of a removed device by asking it
   *   (`GetDeviceRemovedReason()`, TriDevice11.cpp:43, TriDevice12.cpp:290); the
   *   neutral abstraction layer has no such query. Here a lost WebGPU device
   *   makes the context invalid, which is how TriDevice's tick learns of it.
   * @returns {boolean} Whether a usable device exists.
   */
  IsValid()
  {
    return this._isValid && !(this._webgpu && this._webgpu.IsLost());
  }

  /**
   * Makes the frame's command encoder when there is none, and hands it to the work queue; one that exists is kept.
   * Metal's `MetalWorkQueue::CreateCommandBuffer` (`MetalWorkQueue.mm:362-378`). A timer sample taken before the
   * scene, as the profiler's root zone is (`TriDevice.cpp:1169-1174`), makes it, and the scene then records into it.
   *
   * @adapted the context owns the encoder, not the work queue; no reuse warning, as BeginScene calls it where Metal's callers check first.
   * @returns {void}
   */
  CreateCommandBuffer()
  {
    if (this._commandEncoder) return;

    this._commandEncoder = this._webgpu.GetDevice().createCommandEncoder({ label: "CjsWebgpuRenderContextAL" });
    this._workQueue.SetCommandEncoder(this._commandEncoder, attachments => this._Descriptor(attachments));
  }

  /**
   * Opens the frame's command buffer.
   *
   * @adapted makes the WebGPU command encoder unless a sample before the scene made it; the frame's texture is acquired at the first pass, not here.
   * @returns {number} `S_OK`.
   */
  BeginScene()
  {
    if (!this._isValid) fail("BeginScene before CreateDevice");

    if (this._webgpu)
    {
      // THE FRAME IS ACQUIRED LAZILY, AT THE FIRST PASS, AND NOT HERE. A canvas
      // texture is valid only within one synchronous turn: awaiting anything -
      // and preparation awaits - lets the browser swap the surface and destroy
      // it underneath. Acquiring in BeginScene therefore encoded into a dead
      // texture, and the only symptom was a submit warning and a blank canvas
      // while the draw itself reported success.
      this._frame = null;
      this.CreateCommandBuffer();
    }

    this._workQueue.BeginFrame();

    // dx11 begins the frame timer after Present (Tr2PrimaryRenderContextDx11.cpp:703), which is the next frame's
    // start; WebGPU records only between BeginScene and EndScene, so it begins here.
    this._frameTimer.Begin(this);

    // The constant arena starts the frame empty (`MetalContext.mm:469-476`), the
    // previous frame's total going to the statistic first; its regions were
    // consumed at its submit.
    if (this._constantArena)
    {
      constantDataSize.Set(this._constantArena.GetTotalUploadedSize());
      this._constantArena.Reset();
    }

    // Carbon's BeginScene is exactly these two calls
    // (`Tr2RenderContextMetal.mm:860-864`). The reset is what stops a frame
    // inheriting the previous frame's bound targets.
    this.ResetRenderTargets();

    return ALResult.S_OK;
  }

  /**
   * The render-pass descriptor for a set of folded attachments.
   *
   * `attachments` IS NULL FOR AN UNHINTED PASS, which is most of them: Carbon
   * applies load and store actions only when a hint is pending and otherwise
   * leaves the backend's own defaults alone. Ours are the render target's.
   * @adapted Converts Carbon packed ARGB (Tr2RenderContextDx11.cpp Clear) to GPUColor at the canvas boundary.
   * @param {{colors: object[], depth: object|null}|null} attachments The pending hint's colour and depth attachments, or null.
   * @returns {object} A `GPURenderPassDescriptor`: the canvas frame's, or the bound textures' when the pass is not the canvas's.
   */
  _Descriptor(attachments)
  {
    if (!this._IsCanvasPass()) return this._TextureDescriptor(attachments);

    // First pass of the scene acquires; later passes share the one view.
    this._frame ??= this._renderTarget.AcquireFrame();

    const color = attachments ? attachments.colors[0] : undefined;
    const depth = attachments ? attachments.depth : null;

    return this._renderTarget.CreateRenderPassDescriptor(this._frame, {
      label: `pass ${this._workQueue.GetPassCount()}`,
      clearColor: color && color.loadOp === "clear" ? gpuColor(color.clearValue) : undefined,
      clearDepth: depth && depth.loadOp === "clear" ? depth.clearValue : undefined
    });
  }

  /**
   * The render-pass descriptor when textures are bound: every bound colour
   * slot and the bound depth stencil, as Metal's pass descriptor holds the
   * textures `SetRenderAttachments` and `SetDepthAttachment` put there
   * (`MetalWorkQueue.mm:2000-2096`). Unhinted attachments LOAD and STORE, the
   * backend default the canvas path also keeps. The hint's colours are the
   * bound slots in order, which is how `Clear` builds them.
   *
   * @param {{colors: object[], depth: object|null}|null} attachments The pending hint's colour and depth attachments, or null.
   * @returns {object} A `GPURenderPassDescriptor` with a colour attachment per bound slot and the bound depth stencil, if any.
   */
  _TextureDescriptor(attachments)
  {
    const bound = this._workQueue.GetAttachments();
    const hinted = attachments ? attachments.colors : [];
    let next = 0;

    const colorAttachments = bound.colors.map(color =>
    {
      if (!color) return null;

      const hint = hinted[next++] ?? null;
      const clear = hint !== null && hint.loadOp === "clear";

      return {
        view: color.texture.GetDeviceRenderTargetView(color.slice),
        loadOp: clear ? "clear" : "load",
        storeOp: hint === null ? "store" : hint.storeOp,
        ...(clear ? { clearValue: gpuColor(hint.clearValue) } : {})
      };
    });

    while (colorAttachments.length && !colorAttachments[colorAttachments.length - 1]) colorAttachments.pop();

    const descriptor = { label: `pass ${this._workQueue.GetPassCount()}`, colorAttachments };
    if (bound.depth)
    {
      const depth = bound.depth.texture;
      const hint = attachments ? attachments.depth : null;
      const clear = hint !== null && hint.loadOp === "clear";
      const stencil = depth.GetDeviceFormat().includes("stencil");

      descriptor.depthStencilAttachment = {
        view: depth.GetDeviceRenderTargetView(0),
        depthLoadOp: clear ? "clear" : "load",
        depthStoreOp: hint === null ? "store" : hint.storeOp,
        ...(clear ? { depthClearValue: hint.clearValue } : {}),
        ...(stencil
          ? { stencilLoadOp: clear ? "clear" : "load", stencilStoreOp: "store", ...(clear ? { stencilClearValue: 0 } : {}) }
          : {})
      };
    }

    return descriptor;
  }

  /** Releases platform storage after queued commands have been submitted. */
  _pendingResourceReleases = [];

  /**
   * Metal's ReleaseLater retains API storage until its frame completes.
   * WebGPU destroy is safe after submit; a callback captures either a texture
   * or an engine buffer handle without retaining a cleared AL value.
   *
   * @adapted WebGPU keeps storage alive for work already submitted, so a release waits for the submit, not the GPU
   * @param {Function} release Destroys the storage; run after the frame's submit while an encoder is open, otherwise now.
   */
  ReleaseLater(release)
  {
    if (this._commandEncoder) this._pendingResourceReleases.push(release);
    else release();
  }

  /**
   * Drains storage releases after submission or after abandoning the encoder.
   *
   * Runs every queued release once and empties the queue.
   */
  _ReleaseSubmittedResources()
  {
    const pending = this._pendingResourceReleases;
    this._pendingResourceReleases = [];
    for (const release of pending) release();
  }

  /**
   * Closes and submits the current frame before releasing retired API storage.
   *
   * Closes the frame's last pass and submits the command buffer.
   *
   * SYNCHRONOUS, AS CARBON'S IS. The first version awaited the dispatcher's
   * preparation here, because the backend had been handed batches it still had
   * to turn into pipelines. It is handed verbs now, every draw resolved inside
   * the verb that issued it, and there is nothing left to wait for: `finish()`
   * and `queue.submit()` are synchronous calls. A caller that awaits this
   * still may; awaiting a non-promise costs nothing.
   *
   * @adapted WebGPU finishes and submits the frame's command buffer here, then releases the storage the frame retired.
   * @returns {number} `S_OK`, always.
   */
  EndScene()
  {
    // dx11 ends the frame timer at Present (Tr2PrimaryRenderContextDx11.cpp:567); the frame is submitted here.
    this._frameTimer.End(this);
    this._workQueue.EndFrame();

    // UNBINDS WHAT THE FRAME BOUND, AS CARBON DOES
    // (`Tr2RenderContextMetal.mm:880-889`): vertex layout, resource bindings and
    // shader program go back to empty and the draw check is forced on. Without
    // it the next frame inherits the last frame's program and declaration, and
    // the early-return in `SetShaderProgram` then SKIPS the rebind because the
    // incoming program compares equal to the stale one - so the first draw of a
    // frame runs against state nobody in that frame asked for. Same shape as
    // the render-target inheritance `ResetRenderTargets` fixes at BeginScene.
    //
    // The pipeline description's program reference goes with it, because the
    // description and the field are two halves of one binding: leaving it set
    // while the field is null would resolve a pipeline for a program the
    // context does not consider bound. `_pipelineDirty` is this backend's
    // `m_needsDrawResourceCheck` - nothing is assumed resolved across frames.
    this._vertexLayout = null;
    this._psoDescription.vertexLayout = null;
    this._resourceBindings.Discard();
    this._shaderProgram = null;
    this._psoDescription.shaderProgram = null;
    this._pipelineDirty = true;

    this._sceneNumber += 1;
    this._SweepBindGroups();

    if (this._commandEncoder)
    {
      // EndFrame has already closed the last pass, so finishing here is safe.
      // The frame's constant regions are staged in the arena; one write per
      // page lands them before the submit that reads them.
      if (this._constantArena) this._constantArena.Flush();
      this._webgpu.Submit([ this._commandEncoder.finish() ]);

      // Counted here rather than at Present, which runs at the start of the next tick: that tick asks for the count
      // before it presents, and a skipped one does not present at all.
      if (this._frame !== null)
      {
        this._framesInFlight.push(this._webgpu.OnSubmittedWorkDone().then(() =>
        {
          this._framesInFlight.shift();
          framesInFlight.Set(this._framesInFlight.length);
        }));
        framesInFlight.Set(this._framesInFlight.length);
      }
      this._ReleaseSubmittedResources();
      this._workQueue.SetCommandEncoder(null);
      this._commandEncoder = null;
      this._frame = null;
    }

    return ALResult.S_OK;
  }

  /**
   * Declares what the next render pass does with its attachments.
   *
   * Carbon's two overloads differ only in how many colour attachments they
   * carry, so they collapse into one variadic list. The depth attachment is
   * always last.
   *
   * @adapted
   * @param {...object} attachments `Tr2ColorAttachment`s then a `Tr2DepthAttachment`.
   */
  RenderPassHint(...attachments)
  {
    const depth = attachments.length ? attachments[attachments.length - 1] : null;
    const colors = attachments.slice(0, -1);

    this._workQueue.RenderPassHint(colors, depth);
  }

  /**
   * Ends the declared pass, so following work opens a new one.
   *
   * @implemented
   */
  EndRenderPassHint()
  {
    this._workQueue.EndRenderPassHint();
  }

  /**
   * The value a slot retains for a bound target: the canvas render target as it is, any other target as an owned copy.
   *
   * @param {Tr2TextureAL|object|null} target A `Tr2TextureAL`, the canvas render target, or null.
   * @returns {Tr2TextureAL|object|null} The canvas render target, a new `Tr2TextureAL` sharing the target's implementation, or null.
   */
  _CopyTarget(target)
  {
    return target === this._renderTarget ? target : (target ? new Tr2TextureAL({ copy: target }) : null);
  }

  /**
   * Drops an owned AL attachment; the canvas adapter belongs to the context.
   *
   * @param {Tr2TextureAL|object|null} target A retained `Tr2TextureAL`, the canvas render target, or null.
   */
  _ReleaseTarget(target)
  {
    if (target && target !== this._renderTarget) target.Destroy();
  }

  /**
   * Compares attachment implementation identity, including the canvas adapter.
   *
   * @param {Tr2TextureAL|object|null} a One attachment: a `Tr2TextureAL`, the canvas render target, or null.
   * @param {Tr2TextureAL|object|null} b The other attachment.
   * @returns {boolean} True when both are the same object or both empty, or two texture values share one implementation; false when only one is the canvas render target.
   */
  _SameTarget(a, b)
  {
    if (a === b || (!a && !b)) return true;
    if (!a || !b || a === this._renderTarget || b === this._renderTarget) return false;
    return a.Equals(b);
  }

  /**
   * Binds a retained texture value at one color slot.
   *
   * RESETS THE VIEWPORT TO SLOT ZERO'S TARGET, which Carbon's Metal backend does
   * here after a set on any slot while slot zero holds a valid target
   * (`Tr2RenderContextMetal.mm:773-779`). Leaving it alone is the defect where a
   * 2048 shadow pass leaves the viewport at 2048 for the rest of the frame.
   *
   * @adapted the slot keeps a retained copy of the target (_CopyTarget), and a changed attachment dirties the pipeline, as DX12 dirties its PSO.
   * @param {number} slot The slot.
   * @param {object|null} renderTarget A `Tr2TextureAL`, or null to detach.
   * @param {number} [slice] The array slice or cube face.
   * @returns {number} `E_INVALIDARG` for a slot at or past `MAX_RENDER_TARGET`; otherwise `S_OK`.
   */
  SetRenderTarget(slot, renderTarget, slice = 0)
  {
    if (renderTarget && renderTarget !== this._renderTarget && !renderTarget.IsValid()) renderTarget = null;
    if (slot >= MAX_RENDER_TARGET) return ALResult.E_INVALIDARG;

    this._workQueue.SetRenderAttachments(renderTarget === this._renderTarget ? renderTarget : (renderTarget ? renderTarget.TrinityALImpl_GetObject() : null), slot, slice);

    // The attachment formats are part of the pipeline; DX12 dirties its PSO
    // here too (`Tr2RenderContextDx12.cpp:456`).
    if (!this._SameTarget(this._boundRenderTargets[slot], renderTarget)) this._pipelineDirty = true;

    const next = this._CopyTarget(renderTarget);
    this._ReleaseTarget(this._boundRenderTargets[slot]);
    this._boundRenderTargets[slot] = next;
    this._boundRenderTargetSlices[slot] = slice;

    const primary = this._boundRenderTargets[0];

    if (primary)
    {
      this.SetViewport({ x: 0, y: 0, width: primary.GetWidth(), height: primary.GetHeight() });
    }

    return ALResult.S_OK;
  }

  /**
   * The target bound at one slot.
   *
   * @param {number} [slot] The slot.
   * @returns {object|null} The target.
   */
  GetRenderTarget(slot = 0)
  {
    return this._boundRenderTargets[slot] ?? null;
  }

  /**
   * Saves the target bound at one slot, with its slice.
   *
   * ONE STACK PER SLOT, as Carbon has (`m_stackRT[MAX_RENDER_TARGET]`). A single
   * shared stack pops the most recent push whatever its slot, so pushing slot 0
   * then slot 1 and popping slot 0 restores the wrong surface.
   *
   * @implemented
   * @param {number} [slot] The slot.
   * @returns {number} `S_OK`, or `E_INVALIDARG` for a slot past the last.
   */
  PushRenderTarget(slot = 0)
  {
    if (slot >= MAX_RENDER_TARGET) return ALResult.E_INVALIDARG;

    this._renderTargetStacks[slot].push({
      texture: this._CopyTarget(this._boundRenderTargets[slot]),
      slice: this._boundRenderTargetSlices[slot]
    });

    return ALResult.S_OK;
  }

  /**
   * Restores the target saved for one slot, at the slice it was saved with
   * (Tr2RenderContextMetal.mm:1248-1268).
   *
   * @adapted JavaScript has no destructors, so the saved copy is released by hand once it is bound again
   * @param {number} [slot] The slot.
   * @returns {number} `SetRenderTarget`'s result, `E_FAIL` when nothing was saved, or `E_INVALIDARG` for a slot past the last.
   */
  PopRenderTarget(slot = 0)
  {
    if (slot >= MAX_RENDER_TARGET) return ALResult.E_INVALIDARG;

    const stack = this._renderTargetStacks[slot];

    if (stack.length === 0) return ALResult.E_FAIL;

    const { texture, slice } = stack.pop();
    const result = this.SetRenderTarget(slot, texture, slice);
    this._ReleaseTarget(texture);

    return result;
  }

  /**
   * Depth of one slot's stack.
   *
   * @implemented
   * @param {number} [slot] The slot.
   * @returns {number} The depth.
   */
  GetStackSizeRT(slot = 0)
  {
    return this._renderTargetStacks[slot].length;
  }

  /**
   * Binds the depth-stencil target, returning at once for the bound one, as
   * Metal's (`Tr2RenderContextMetal.mm:742-760`).
   *
   * @adapted a WebGPU pipeline carries the depth format, so a new depth target marks the pipeline dirty; null detaches
   * @param {object|null} depthStencil A `Tr2TextureAL`, or null to detach.
   * @returns {number} `S_OK`.
   */
  SetDepthStencil(depthStencil)
  {
    if (depthStencil && !depthStencil.IsValid()) depthStencil = null;
    if (this._SameTarget(this._depthStencil, depthStencil)) return ALResult.S_OK;

    // Metal's E_INVALIDARG for a valid texture with no Metal texture has no case here: IsValid tests the texture.
    this._workQueue.SetDepthAttachment(depthStencil ? depthStencil.TrinityALImpl_GetObject() : null);

    // A sampled depth's float shadow is not copied at unbind: the work queue
    // copies it before the draw or dispatch that reads it, when the depth has
    // changed (CjsWebgpuWorkQueue._RefreshDepthShadows).
    this._pipelineDirty = true;

    const next = depthStencil ? new Tr2TextureAL({ copy: depthStencil }) : null;
    if (this._depthStencil) this._depthStencil.Destroy();
    this._depthStencil = next;

    return ALResult.S_OK;
  }

  /**
   * The depth-stencil target `SetDepthStencil` bound.
   *
   * @returns {object|null} The bound depth-stencil target.
   */
  GetDepthStencil()
  {
    return this._depthStencil;
  }

  /**
   * Saves the bound depth-stencil target. @returns {number} `S_OK`.
   *
   * @implemented
   */
  PushDepthStencil()
  {
    this._depthStencilStack.push(this._depthStencil ? new Tr2TextureAL({ copy: this._depthStencil }) : null);

    return ALResult.S_OK;
  }

  /**
   * Restores the saved depth-stencil target. @returns {number} An `ALResult`: whether one was saved.
   *
   * @implemented
   */
  PopDepthStencil()
  {
    if (!this._depthStencilStack.length) return ALResult.E_FAIL;

    const previous = this._depthStencilStack.pop();
    this.SetDepthStencil(previous);
    if (previous) previous.Destroy();

    return ALResult.S_OK;
  }

  /**
   * @implemented
   * @returns {number} Depth of the depth-stencil stack.
   */
  GetStackSizeDS()
  {
    return this._depthStencilStack.length;
  }

  /**
   * The size of the target at one slot.
   *
   * @adapted
   * @param {number} [slot] The slot.
   * @returns {object} `{ result, width, height }`.
   */
  GetRenderTargetSize(slot = 0)
  {
    const target = this._boundRenderTargets[slot];

    if (!target) return { result: ALResult.E_INVALIDCALL, width: 0, height: 0 };

    return { result: ALResult.S_OK, width: target.GetWidth(), height: target.GetHeight() };
  }

  /**
   * Sets the viewport following draws use.
   *
   * @adapted
   * @param {object} viewport `{ x, y, width, height }`.
   * @returns {number} `S_OK`.
   */
  SetViewport(viewport)
  {
    this._viewport = viewport ? { ...viewport } : null;

    // Metal hands every viewport to its work queue (`Tr2RenderContextMetal.mm:1180-1186`).
    // A viewport without depth bounds has Tr2Viewport's defaults, 0 and 1.
    if (viewport) this._workQueue.SetViewport(viewport.x, viewport.y, viewport.width, viewport.height, viewport.minZ ?? 0, viewport.maxZ ?? 1);

    return ALResult.S_OK;
  }

  /**
   * @adapted
   * @returns {object|null} The current viewport.
   */
  GetViewport()
  {
    return this._viewport ? { ...this._viewport } : null;
  }

  /**
   * Clears the bound attachments.
   *
   * A CLEAR IS A LOAD OPERATION, not a command. WebGPU has no mid-pass clear,
   * so this ends the current pass and makes the clear the next one's load
   * actions, ON THE ATTACHMENTS BOUND NOW: Metal's `ClearAttachment`
   * (`MetalWorkQueue.mm:2845-2881`). Binding other targets first runs the
   * clear in a pass of its own, so it never lands on them; a pending hint
   * wins, and the clear is ignored.
   *
   * CARBON'S FLAGS AND SLOT (`Tr2RenderContextMetal.mm:297-351`): the colour
   * clear names ONE slot, and depth is cleared only when asked. Every other
   * attached colour slot loads, so clearing the velocity target at slot 1
   * leaves slot 0 alone. `clearColor`/`clearDepth`/`clearStencil` are
   * CLEARFLAGS_TARGET/ZBUFFER/STENCIL; a call naming none of them clears the
   * target and depth, which is what every caller without flags meant. As in
   * Metal, a cleared target or depth that is not bound is a failure.
   *
   * @adapted canvas passes obtain depth from the presentation target rather
   *   than a Tr2TextureAL binding. Validate that same effective attachment used
   *   by _Descriptor, and include its requested clear in the pass load actions.
   * @param {object} [options] `{ color, depth, stencil, clearColor, clearDepth, clearStencil, slot }`.
   * @returns {number} An `ALResult`: whether the clear was declared.
   */
  Clear(options = {})
  {
    const flagged = "clearColor" in options || "clearDepth" in options || "clearStencil" in options;
    const clearTarget = flagged ? !!options.clearColor : true;
    const clearDepth = flagged ? !!(options.clearDepth || options.clearStencil) : true;
    const slot = options.slot ?? 0;
    const attachments = this._workQueue.GetAttachments();
    const hasDepth = this._IsCanvasPass()
      ? this._renderTarget !== null && !!this._renderTarget.GetDepthFormat()
      : !!attachments.depth;

    if (clearTarget && !attachments.colors[slot]) return ALResult.E_FAIL;
    if (flagged && clearDepth && !hasDepth) return ALResult.E_FAIL;

    const colors = [];

    attachments.colors.forEach((attachment, index) =>
    {
      if (!attachment) return;
      colors.push(clearTarget && index === slot
        ? new Tr2ColorAttachment(Tr2LoadAction.CLEAR, Tr2StoreAction.STORE, options.color ?? 0)
        : new Tr2ColorAttachment(Tr2LoadAction.LOAD, Tr2StoreAction.STORE));
    });

    const depth = hasDepth
      ? (clearDepth
        ? new Tr2DepthAttachment(Tr2LoadAction.CLEAR, Tr2StoreAction.STORE, Number(options.depth ?? 1))
        : new Tr2DepthAttachment(Tr2LoadAction.LOAD, Tr2StoreAction.STORE))
      : null;

    this._workQueue.ClearAttachment(colors, depth);

    return ALResult.S_OK;
  }

  /**
   * Dispatches the bound compute program.
   *
   * Carbon's AL verb (`Tr2RenderContextDx11.h:151`); Metal's is the compute
   * encoder's `DispatchThreadgroups`. The program, its resource bindings and its
   * constants are whatever `Tr2Renderer.runComputeShader` bound for the pass.
   * WebGPU needs a `GPUComputePipeline`, made once per program here, where a
   * D3D context binds the compute shader directly.
   *
   * @adapted makes a GPUComputePipeline once per program and dispatches on the work queue's compute pass.
   * @param {number} x Thread groups along x.
   * @param {number} y Thread groups along y.
   * @param {number} z Thread groups along z.
   * @returns {number} An `ALResult`: whether the dispatch was encoded.
   */
  RunComputeShader(x, y, z)
  {
    if (!this._webgpu || !this._EmitComputeState()) return ALResult.E_FAIL;

    this._workQueue.DispatchThreadgroups(x, y, z);

    return ALResult.S_OK;
  }

  /**
   * Resolves the bound compute program's pipeline and binds its resources for
   * the next dispatch, direct or indirect.
   *
   * @returns {boolean} Whether a dispatch can be encoded.
   */
  _EmitComputeState()
  {
    const program = this._shaderProgram;
    const module = program ? program.GetModuleFor(ShaderType.COMPUTE_SHADER) : null;

    if (!module)
    {
      this._RefusePipeline("a compute program");
      return false;
    }

    let pipeline = this._computePipelines.get(program) ?? null;

    if (!pipeline)
    {
      pipeline = this._webgpu.GetDevice().createComputePipeline({
        label: `Tr2RenderContextAL compute ${program.GetIdentity()}`,
        layout: program.GetPipelineLayout(),
        compute: { module, entryPoint: WEBGPU_ENTRY_POINT }
      });
      this._computePipelines.set(program, pipeline);
      g_ccpStatistics_computePipelinesCreated.Inc();
    }

    if (!this._EmitBindGroups()) return false;

    this._workQueue.SetComputePipeline(pipeline);

    return true;
  }

  /** Compute pipelines by program; a program's compute pipeline has no other state. */
  _computePipelines = new WeakMap();

  /** The mip generator textures on this context use, made on first ask. */
  _mipGenerator = null;

  /**
   * The mip generator, standing in for the blit encoder's `generateMipmaps`
   * that Metal's work queue calls (see CjsWebgpuMipGenerator).
   *
   * @returns {CjsWebgpuMipGenerator} The generator.
   */
  GetMipGenerator()
  {
    this._mipGenerator ??= new CjsWebgpuMipGenerator(this._webgpu.GetDevice());
    return this._mipGenerator;
  }

  /**
   * Resamples one texture into another with linear filtering, on the frame's command encoder (the mip generator's
   * blit pass). Ours: the render-scale upscaling technique's dispatch.
   *
   * @param {object} source The `Tr2TextureAL` read.
   * @param {object} destination The `Tr2TextureAL` written, a render target.
   * @returns {void}
   */
  ResampleTexture(source, destination)
  {
    this.GetWorkQueue().Resample(source.TrinityALImpl_GetObject().GetDeviceTexture(), destination.TrinityALImpl_GetObject().GetDeviceTexture(), this.GetMipGenerator());
  }

  /**
   * Dispatches the bound compute program with group counts the GPU reads from
   * a buffer: three u32 words at `offset`, D3D's DispatchIndirect layout.
   *
   * Carbon's AL verb in every backend with the same shape: dx11 refuses an
   * invalid buffer and calls `DispatchIndirect` (`Tr2RenderContextDx11.cpp:1160-1169`),
   * dx12 `ExecuteIndirect` with its dispatch signature (`Tr2RenderContextDx12.cpp:699-719`),
   * Metal its work queue's `Dispatch( buffer, offset )` (`Tr2RenderContextMetal.mm:625-635`).
   * This is Metal's route: the work queue's `DispatchThreadgroupsIndirect`.
   * The buffer needs `Tr2GpuUsage.DRAW_INDIRECT_ARGS`, which WebGPU spells
   * `INDIRECT` (CjsWebgpuBufferAL); Carbon's particle system creates its sort
   * arguments that way (`Tr2GpuParticleSystem.cpp:212`).
   *
   * @adapted dispatches through the work queue's DispatchThreadgroupsIndirect.
   * @param {object} indirectParams A `Tr2BufferAL` holding the group counts.
   * @param {number} [offset] Byte offset of them, a multiple of 4.
   * @returns {number} An `ALResult`: `E_FAIL` for an invalid buffer or no compute program.
   */
  RunComputeShaderIndirect(indirectParams, offset = 0)
  {
    const buffer = indirectParams && indirectParams.IsValid() ? DeviceBufferOf(indirectParams) : null;

    if (!this._webgpu || !buffer || !this._EmitComputeState()) return ALResult.E_FAIL;

    this._workQueue.DispatchThreadgroupsIndirect(buffer, offset);

    return ALResult.S_OK;
  }

  /**
   * Clears an unordered-access resource. A texture is cleared by `_ClearUavTexture`.
   *
   * A BUFFER CLEARED TO ZERO is encoded: Metal's `ClearUav` hands it to
   * `MetalWorkQueue::ClearBuffer` (`Tr2RenderContextMetal.mm:237-257`), whose
   * zero fast path is a blit fill (`MetalWorkQueue.mm:1216-1225`), and WebGPU's
   * `clearBuffer` is that fill. A float zero is the same bits, so it takes the
   * same path; negative zero does not.
   *
   * A BUFFER CLEARED TO ANYTHING ELSE REFUSES RATHER THAN PRETENDS: a non-zero
   * value needs Metal's clear compute shader, which does not exist here.
   * Reporting success would leave a caller reading stale contents it believes
   * are cleared, which a compute pass cannot detect. Carbon's stub refuses the
   * same way (`Tr2RenderContextALStub.ClearUav`).
   *
   * @adapted WebGPU's clearBuffer writes only zero, so a buffer clears only to zero.
   * @param {object} resource The buffer or texture to clear.
   * @param {number[]} value The clear value, four components.
   * @param {boolean} [clearWithFloat] Whether the value is float or integer.
   * @returns {number} An `ALResult`: whether the clear was encoded.
   */
  ClearUav(resource, value, clearWithFloat = false)
  {
    if (BeClasses.DynamicCast(resource, Tr2TextureAL)) return this._ClearUavTexture(resource, value, clearWithFloat);
    if (!BeClasses.DynamicCast(resource, Tr2BufferAL)) return ALResult.E_FAIL;
    const buffer = DeviceBufferOf(resource);

    if (!buffer) return ALResult.E_FAIL;

    for (let index = 0; index < 4; index += 1)
    {
      if (!Object.is(Number(value[index]), 0)) return ALResult.E_FAIL;
    }

    this._workQueue.ClearBuffer(buffer);

    return ALResult.S_OK;
  }

  /**
   * Clears mip 0 of every layer of a UAV texture to a value: Metal's texture ClearUav
   * (`Tr2RenderContextMetal.mm:258-277`), which runs `MetalWorkQueue::ClearTexture`'s compute fill
   * (`MetalWorkQueue.mm:1256-1333`). The value is converted as D3D's ClearUnorderedAccessViewFloat and Uint convert
   * it: floats into a float, unorm or snorm format, integers into an integer one.
   *
   * @adapted WebGPU has no texture fill: one layer of the value, in the storage format, is copied into each layer.
   * @param {Tr2TextureAL} resource The UAV texture.
   * @param {ArrayLike<number>} value The four channels.
   * @param {boolean} clearWithFloat Whether the value is float or integer.
   * @returns {number} An `ALResult`: whether the clear was encoded.
   */
  _ClearUavTexture(resource, value, clearWithFloat)
  {
    if (!resource.IsValid()) return ALResult.E_INVALIDARG;
    const texture = resource.TrinityALImpl_GetObject();
    const texel = ClearTexel(texture.GetDeviceFormat(), value, clearWithFloat);
    if (texel === null) return ALResult.E_FAIL;

    const width = resource.GetWidth(), height = resource.GetHeight();
    const layers = resource.GetType() === TextureType.TEX_TYPE_3D ? resource.GetDepth() : resource.GetArraySize();
    const bytesPerRow = Math.ceil(width * texel.length / 256) * 256;
    const bytes = new Uint8Array(bytesPerRow * height); // alloc: one layer of the clear value, made per clear
    for (let y = 0; y < height; y++)
    {
      for (let x = 0; x < width; x++) bytes.set(texel, y * bytesPerRow + x * texel.length);
    }

    const device = this._webgpu.GetDevice();
    const usage = this._webgpu.GetBufferUsage();
    const size = bytes.byteLength;
    const buffer = device.createBuffer({ label: "ClearUav", size, usage: usage.COPY_SRC | usage.COPY_DST });
    device.queue.writeBuffer(buffer, 0, bytes);
    for (let layer = 0; layer < layers; layer++)
    {
      this._workQueue.UploadTexture(texture.GetDeviceTexture(), buffer, layer, 0, { x: 0, y: 0, z: 0 },
        { width, height, depthOrArrayLayers: 1 }, bytesPerRow, bytesPerRow * height, 0, device);
    }
    // Copies already recorded read the buffer until the frame is submitted.
    this.ReleaseLater(() => buffer.destroy());
    return ALResult.S_OK;
  }

  /**
   * Presents the frame (`Tr2RenderContextMetal.mm:879-886`): the swap chain
   * presents and the render targets reset. It does NOT end the scene. Carbon's
   * TriDevice::HandleRenderTick presents the previous frame, which EndScene
   * already submitted, before Render opens the next. This called EndScene, so
   * a Present during an open frame closed it underneath its owner.
   *
   * The browser presents a configured canvas after the submission that drew
   * into its current texture, so the swap-chain half has nothing to do. The
   * frame number advances here and nowhere else, as in every Carbon backend
   * (`Tr2PrimaryRenderContextDx11.cpp:652`, `MetalContext.mm:465-470`,
   * `Tr2RenderContextStub.cpp:277-281`): what ages by it, such as the pool
   * that holds the exposure buffer, must not age with a pick.
   *
   * The frame timer's last time becomes `Trinity/AL/GpuFrameTime`, as dx11's
   * Present sets it (`Tr2PrimaryRenderContextDx11.cpp:567-574`).
   *
   * @adapted the frame timer brackets BeginScene to EndScene, the frame WebGPU records, where dx11 times Present to
   *   Present.
   * @returns {number} `S_OK`.
   */
  Present()
  {
    const frameTime = this._frameTimer.GetTime(this);
    if (frameTime > 0) g_ccpStatistics_gpuFrameTime.Set__double(frameTime);

    this._frameNumber += 1;
    this.ResetRenderTargets();

    return ALResult.S_OK;
  }

  /**
   * Sets the primitive topology following draws use.
   *
   * @adapted
   * @param {number} topology A `Topology` value.
   * @returns {number} An `ALResult`: whether the AL knows it.
   */
  SetTopology(topology)
  {
    if (topology >= Topology.TOP_MAX_TOPOLOGY || !VERTICES_PER_PRIMITIVE[topology]) return ALResult.E_FAIL;

    // Compared before dirtying, as Carbon's is (`Tr2RenderContextDx12.cpp:341`).
    if (this._topology === topology) return ALResult.S_OK;

    this._topology = topology;
    this._psoDescription.topology = topology;
    this._pipelineDirty = true;

    return ALResult.S_OK;
  }

  /**
   * Binds the vertex declaration (`Tr2RenderContextMetal.mm:894-899`).
   *
   * @adapted Metal copies the handle; this records its implementation, read
   *   as Metal's friend reads `m_layout`, and null for an invalid handle, so the
   *   draw tests one pointer as `CheckDrawResources` tests
   *   `m_vertexLayout.IsValid()` (`:532-539`). The redundancy test and the
   *   pipeline dirtying are DX12's (`Tr2RenderContextDx12.cpp:321`).
   * @param {Tr2VertexLayoutAL} vertexLayout The vertex layout.
   * @returns {number} `S_OK`.
   */
  SetVertexLayout(vertexLayout)
  {
    const layout = vertexLayout.IsValid() ? vertexLayout._layout.implementation : null;

    if (this._vertexLayout === layout) return ALResult.S_OK;

    // DIRTIES THE PIPELINE, AS DX12'S DOES (`Tr2RenderContextDx12.cpp:321`).
    // The descriptor itself is built at the draw, not here: Metal's
    // SetVertexLayout only stores the layout (`Tr2RenderContextMetal.mm:894`)
    // and CheckDrawResources matches it against the BOUND PROGRAM's inputs at
    // draw time (`:524-541`), because the same declaration yields a different
    // descriptor under a shader that reads a different subset of it.
    this._vertexLayout = layout;
    this._psoDescription.vertexLayout = layout;
    this._pipelineDirty = true;

    return ALResult.S_OK;
  }

  /**
   * Binds one vertex stream.
   *
   * @adapted
   * @param {number} stream The slot.
   * @param {object} buffer A `Tr2BufferAL`.
   * @param {number} offset Byte offset.
   * @param {number} stride Bytes per vertex.
   * @returns {number} `S_OK`.
   */
  SetStreamSource(stream, buffer, offset, stride)
  {
    // The stride is part of the pipeline on WebGPU - `arrayStride` lives in the
    // vertex buffer layout - exactly as it is on Metal, where each active
    // stream's stride feeds the vertex-descriptor hash
    // (`MetalWorkQueue.mm:1512-1531`). The buffer itself is not.
    const bound = this._streams[stream];
    if (!bound || bound.stride !== stride) this._pipelineDirty = true;
    if (stream < MAX_VERTEX_STREAMS) this._psoDescription.streamStrides[stream] = stride;

    this._streams[stream] = { buffer: buffer ? buffer.TrinityALImpl_GetObject() : null, offset, stride };

    return ALResult.S_OK;
  }

  /**
   * Carbon's SetIndices( buffer ) (Tr2RenderContextDx11.cpp:1508): binds the
   * index buffer with its own description's stride.
   *
   * @implemented
   * @param {object} buffer A `Tr2BufferAL`.
   * @returns {number} `S_OK`.
   */
  SetIndices(buffer)
  {
    return this.SetIndices__Stride(buffer, buffer ? buffer.GetDesc().stride : 0);
  }

  /**
   * Carbon's SetIndices( buffer, stride ): binds the index buffer.
   *
   * @adapted WebGPU takes the index format when the draw binds the buffer, so this only records buffer and stride
   * @param {object} buffer A `Tr2BufferAL`.
   * @param {number} stride Bytes per index.
   * @returns {number} `S_OK`.
   */
  SetIndices__Stride(buffer, stride)
  {
    this._indexBuffer = buffer ? buffer.TrinityALImpl_GetObject() : null;
    this._indexStride = stride;

    return ALResult.S_OK;
  }

  /**
   * Binds the shader program following draws run
   * (`Tr2RenderContextMetal.mm:901-920`): an unchanged program is skipped.
   *
   * @adapted Metal copies the handle; this records its implementation, read
   *   as Metal's friend reads `m_program`, and null for an invalid handle, so
   *   the draw tests one pointer.
   * @param {Tr2ShaderProgramAL} value The shader program.
   * @returns {number} `S_OK`.
   */
  SetShaderProgram(value)
  {
    const shaderProgram = value.IsValid() ? value.TrinityALImpl_GetObject() : null;

    if (this._shaderProgram === shaderProgram) return ALResult.S_OK;

    this._shaderProgram = shaderProgram;
    this._resourceBindings.SetProgram(shaderProgram);
    this._psoDescription.shaderProgram = shaderProgram;
    this._pipelineDirty = true;

    return ALResult.S_OK;
  }

  /**
   * Takes the render-state setup a pass authored, with the state manager's
   * overrides applied.
   *
   * Carbon's backends receive a resolved state-PAIR list here and set each pair
   * on the device (`Tr2EffectStateManager.cpp:753`). WebGPU has no per-state
   * setter - state is folded into a pipeline at creation - so the setup is held
   * and projected when a pipeline is resolved, which is also why the projection
   * needs the depth format only this backend knows.
   *
   * THE PROJECTION IS NOT DONE HERE. `Tr2RenderStateSetup.GetWebgpuRecipe`
   * already does it and the batch resolver already uses it; a second translator
   * would be the mistake this whole lane exists to undo. This stores the inputs
   * and marks the pipeline dirty, as Carbon's setters do.
   *
   * @adapted
   * @param {object} setup A `Tr2RenderStateSetup`.
   * @param {object} [overrides] The state manager's render-state overrides.
   * @returns {number} An `ALResult`: whether a setup was supplied.
   */
  SetRenderStates(setup, overrides = null)
  {
    if (!setup) return ALResult.E_FAIL;

    // Carbon's setters compare before dirtying, so a redundant apply costs
    // nothing (Tr2RenderContextDx12.cpp:315-338). The overrides are compared BY
    // VALUE: the state manager hands a new copy after each change, and comparing
    // references would dirty the pipeline for an equal copy.
    if (this._renderStateSetup === setup && SameOverrides(this._renderStateOverrides, overrides)) return ALResult.S_OK;

    this._renderStateSetup = setup;
    this._renderStateOverrides = overrides;
    this._psoDescription.renderStateSetup = setup;
    this._psoDescription.renderStateOverrides = overrides;
    this._pipelineDirty = true;

    return ALResult.S_OK;
  }

  /**
   * m_renderStates - single states set by name rather than through a setup.
   *
   * A DIFFERENT AXIS FROM `overrides`, which is a flags object the PSO
   * description reads (`core/psoDescription.js:113-114`). These are Carbon's
   * raw `RenderState` values, which `TriStepSetRenderState` sets one at a time.
   */
  _renderStates = new Map();

  /**
   * Sets one render state.
   *
   * Carbon's Metal backend stores the value and applies it when the pipeline is
   * assembled, and says so in a comment above the method: "we'll remove the
   * actual setting here and just store the values in some state and we'll do a
   * wholesale setting of state in some combined function just before we draw"
   * (`Tr2RenderContextMetal.mm:925-928`). This stores.
   *
   * THE PSO RESOLVER DOES NOT READ THESE YET. `GetWebgpuRecipe` projects the
   * setup and the flags, and nothing consumes the single-state map, so a state
   * set this way is recorded and not yet honoured. Recorded rather than dropped,
   * because the resolver is where the projection belongs and adding a second
   * translator here is the mistake this file already carries a warning about.
   *
   * @adapted
   * @param {number} state A `RenderState` value.
   * @param {number} value The value to set.
   * @returns {number} `S_OK`.
   */
  SetRenderState(state, value)
  {
    const key = state >>> 0;

    if (this._renderStates.get(key) === (value >>> 0)) return ALResult.S_OK;

    this._renderStates.set(key, value >>> 0);
    this._pipelineDirty = true;

    // Depth clip is honoured where the device can: the shadow cascades draw
    // with it off, so a caster in front of the light's near plane still
    // writes depth. Without depth-clip-control it stays on.
    if (key === RenderState.RS_DEPTH_CLIP_ENABLE)
    {
      this._psoDescription.unclippedDepth = value === 0 && this._webgpu.GetDevice().features.has("depth-clip-control");
    }

    return ALResult.S_OK;
  }

  /**
   * The setup, overrides and single states a pipeline should be resolved from.
   *
   * @returns {{setup: object|null, overrides: object|null, states: Map<number, number>}} The context's own render-state setup, overrides and single `RenderState` values, not copies.
   */
  GetRenderStateInputs()
  {
    return {
      setup: this._renderStateSetup,
      overrides: this._renderStateOverrides,
      states: this._renderStates
    };
  }

  /**
   * Whether the pipeline description changed since it was last resolved.
   *
   * @returns {boolean} The dirty flag.
   */
  IsPipelineDirty()
  {
    return this._pipelineDirty;
  }

  /**
   * The pipeline description the setters have accumulated.
   *
   * Carbon's `m_psoDescription`, and `GetMissing()` on it answers the question
   * `GetPipelineState` answers by returning null: what this state does not yet
   * name. Reading it does not resolve anything.
   *
   * @returns {CjsWebgpuPsoDescription} The live description.
   */
  GetPsoDescription()
  {
    this._RefreshAttachmentFormats();

    return this._psoDescription;
  }

  /** The pipeline the last resolve produced, or null. */
  _pipeline = null;

  /**
   * Resolved pipelines by description hash: each bucket holds the entries whose
   * blocks hashed alike, `{ block, pipeline, vertexBufferLayouts,
   * dummyVertexStream }`, and a hit
   * compares the block (`CjsWebgpuPsoDescription.BlockEquals`).
   *
   * Carbon keeps this on the DEVICE (`m_ownerDevice->m_pipelineStates`,
   * `Tr2PrimaryRenderContextDx12.h:319`; Metal's `GetCachedRenderPipelineState`)
   * so every context shares one. It lives here because `CjsWebgpuDevice` has no
   * pipeline cache, and a draw verb cannot await one. Cleared with the device
   * resources.
   */
  _pipelines = new Map();

  /**
   * Why the last `EmitRenderEncoderState` refused, or null when it did not.
   *
   * Carbon asserts at these points; a JS frame must not die at a draw, so the
   * reason is kept where a harness can read it instead.
   */
  _pipelineFailure = null;

  /**
   * Resolves and binds the pipeline the bound state describes.
   *
   * METAL'S `EmitRenderPipelineState` (`MetalWorkQueue.mm:1595-1747`) AND
   * DX12'S `SetAllState` (`Tr2RenderContextDx12.cpp:810-878`): called from
   * inside every draw verb, keyed on the description's hash, creating on a miss
   * and otherwise reusing, and clearing the dirty flag once resolved
   * (`:870`). Pipeline creation is SYNCHRONOUS here as it is there -
   * `createRenderPipeline` returns immediately, and the first-use stall it can
   * carry is the same one `newRenderPipelineStateWithDescriptor` carries.
   *
   * The vertex half of the description is built here rather than by
   * `SetVertexLayout`, because it depends on three bound things at once: the
   * declaration, the program whose inputs select from it, and the stream
   * strides (`Tr2RenderContextMetal.mm:524-541`, `MetalWorkQueue.mm:1842-1863`).
   *
   * Uncomposed, there is no device and nothing to resolve; the verbs record as
   * the stub's do.
   *
   * @returns {boolean} Whether a pipeline is bound for the next draw.
   */
  EmitRenderPipelineState()
  {
    if (!this._webgpu) return true;
    if (!this._ResolveRenderPipeline(false)) return false;
    this._workQueue.SetRenderPipeline(this._pipeline);
    return true;
  }

  /** Outstanding requests in the current cache. */
  _pendingPipelineCount = 0;

  /** @returns {number} Outstanding render pipeline requests. */
  GetPendingPipelineCount()
  {
    return this._pendingPipelineCount;
  }

  /**
   * @adapted PLAT-12565. WebGPU schedules its own compilation workers.
   * @param {number} workers Zero keeps the draw-time synchronous path.
   * @returns {boolean} Whether a batch can proceed.
   */
  IsPipelineStateLoaded(workers = 0)
  {
    return !(workers > 0) || !this._webgpu || this._ResolveRenderPipeline(true);
  }

  /**
   * @adapted RequestGraphics and GetOrCreateGraphics share a cache. Only the draw binds the pipeline.
   * @param {boolean} request Allow deferral while a pipeline is compiling.
   * @returns {boolean} Whether the selected pipeline is available.
   */
  _ResolveRenderPipeline(request)
  {
    if (!this._pipelineDirty && this._pipeline) return true;

    const description = this.GetPsoDescription();
    const program = description.shaderProgram;
    const missing = description.GetMissing();

    if (missing) return this._RefusePipeline(missing);

    if (!program.GetModuleFor(ShaderType.VERTEX_SHADER)) return this._RefusePipeline("a vertex stage");

    // An indexed strip needs its index format baked into the pipeline
    // (`primitive.stripIndexFormat`), so the bound index stride is part of the
    // identity for strips and nothing else.
    const topology = TOPOLOGIES[this._topology];

    description.stripIndexFormat = topology && topology.endsWith("-strip") ? INDEX_FORMAT[this._indexStride] ?? null : null;

    // DX12's lookup (`Tr2RenderContextDx12.cpp:793-800`): hash, then compare
    // the block against each entry that hashed alike.
    const key = description.UpdateHash();
    let bucket = this._pipelines.get(key);
    let entry = null;

    if (bucket)
    {
      for (let i = 0; i < bucket.length; i++)
      {
        const candidate = bucket[i];
        if (description.BlockEquals(candidate.block))
        {
          entry = candidate;
          break;
        }
      }
    }

    const created = entry === null;

    if (created)
    {
      // Only a pipeline being created needs the WebGPU descriptor; every input
      // to it is in the block, so a hit skips building it.
      const vertexBufferLayouts = this.BuildVertexBufferLayouts();

      if (typeof vertexBufferLayouts === "string") return this._RefusePipeline(vertexBufferLayouts);

      description.vertexBufferLayouts = vertexBufferLayouts;

      let recipe;

      // `GetWebgpuRecipe` refuses a state it cannot project - a non-solid fill,
      // depth state against no depth attachment - by THROWING. A draw verb is not
      // where a frame may die, so the refusal becomes this verb's reason.
      try
      {
        recipe = description.BuildRecipe();
      }
      catch (error)
      {
        return this._RefusePipeline(`a projectable state: ${error.message}`);
      }

      // The buffer layouts and the dummy vertex stream slot come out of the
      // layout build, and EmitRenderEncoderState binds streams by them; a hit
      // restores both from the entry, or the draw binds the streams of
      // whichever pipeline missed last.
      entry = {
        block: description.CopyBlock(),
        pipeline: null,
        descriptor: this._RenderPipelineDescriptor(program, recipe),
        failure: null,
        vertexBufferLayouts,
        dummyVertexStream: this._dummyVertexStream
      };

      if (!bucket)
      {
        bucket = [];
        this._pipelines.set(key, bucket);
      }

      bucket.push(entry);
      if (request)
      {
        this._RequestGraphics(key, bucket, entry);
        return false;
      }
    }
    else
    {
      description.vertexBufferLayouts = entry.vertexBufferLayouts;
      this._dummyVertexStream = entry.dummyVertexStream;
    }

    if (entry.failure) return this._RefusePipeline(entry.failure);
    if (!entry.pipeline)
    {
      if (request) return false;
      // A mandatory draw cannot block on a JS promise. Install its synchronous
      // result immediately and let the original request drain without rebinding.
      g_ccpStatistics_renderPipelinesCreated.Inc();
      this._StoreRenderPipeline(entry, this._webgpu.GetDevice().createRenderPipeline(entry.descriptor));
    }

    this._pipeline = entry.pipeline;
    this._pipelineDirty = false;
    this._pipelineFailure = null;

    return true;
  }

  /**
   * Binds everything a draw needs on the encoder: pipeline, then buffers.
   *
   * Metal's `EmitRenderEncoderState` (`MetalWorkQueue.mm:1750-1890`), which
   * the draw verbs call first and skip the draw when it fails. Bindings are
   * deferred to here rather than set in `SetStreamSource`, as Metal defers
   * them (`:2570-2598` stores, `:2613-2690` binds).
   *
   * WHAT IT CANNOT HONOUR, IT REFUSES. A pipeline or bind group that cannot be
   * resolved, or a stream or index buffer that is not a device buffer, would
   * be a validation error on the GPU, so the draw is refused here and says why.
   *
   * @param {boolean} indexed Whether the draw reads the bound index buffer.
   * @returns {boolean} Whether the encoder is ready to draw.
   */
  EmitRenderEncoderState(indexed)
  {
    if (!this._webgpu) return true;

    // A reason describes THIS attempt; one left from an earlier refusal would
    // outlive the draw that succeeded after it.
    this._pipelineFailure = null;

    if (!this.EmitRenderPipelineState()) return false;

    if (!this._EmitBindGroups()) return false;

    const layouts = this._psoDescription.vertexBufferLayouts;

    for (let slot = 0; slot < layouts.length; slot += 1)
    {
      if (!layouts[slot]) continue;

      if (slot === this._dummyVertexStream)
      {
        this._workQueue.SetVertexBuffer(slot, this._DummyVertexBuffer(), 0);
        continue;
      }

      const stream = this._streams[slot];
      const buffer = stream && stream.buffer ? stream.buffer.GetDeviceBuffer() : null;

      if (!buffer) return this._RefusePipeline(`a device buffer on vertex stream ${slot}`);

      this._workQueue.SetVertexBuffer(slot, buffer, stream.offset ?? 0);
    }

    if (indexed)
    {
      const format = INDEX_FORMAT[this._indexStride] ?? null;
      const buffer = this._indexBuffer ? this._indexBuffer.GetDeviceBuffer() : null;

      if (!format) return this._RefusePipeline(`an index format for a ${this._indexStride}-byte stride`);
      if (!buffer) return this._RefusePipeline("a device buffer for the indices");

      this._workQueue.SetIndexBuffer(buffer, format, 0);
    }

    return true;
  }

  /**
   * The vertex buffer layouts the bound declaration, program and strides
   * describe, one per stream slot.
   *
   * Metal's `Tr2VertexLayoutAL::SetVertexLayout` (`Tr2VertexLayoutALMetal.mm:205-245`):
   * match the program's pipeline inputs against the declaration's items, and
   * stamp each active stream's stride. An input the declaration lacks gets no
   * attribute - Metal points it at a dummy stream - and a stream no input
   * reads gets no layout.
   *
   * @returns {Array<object|null>|string} The layouts by slot, or what is
   *   missing when they cannot be built.
   */
  BuildVertexBufferLayouts()
  {
    const layout = this._vertexLayout;

    if (!layout) return [];

    const elements = layout.GetDefinition() ?? [];
    const inputs = this._shaderProgram.GetInputs();
    const plan = resolveBindingPlan(elements, inputs);
    const byStream = new Map();

    // Inputs the declaration lacks; they are fed from the dummy stream below.
    const missing = plan.entries.filter(entry => !entry.element);

    this._dummyVertexStream = null;

    for (const entry of plan.entries)
    {
      if (!entry.element) continue;

      const stream = entry.element.stream ?? 0;

      if (!byStream.has(stream)) byStream.set(stream, []);
      byStream.get(stream).push(entry);
    }

    const layouts = new Array(byStream.size ? Math.max(...byStream.keys()) + 1 : 0).fill(null);

    for (const [ stream, entries ] of byStream)
    {
      const bound = this._streams[stream];

      if (!bound || !bound.stride) return `a stride for vertex stream ${stream}`;

      try
      {
        layouts[stream] = WebgpuVertexBufferLayout(bound.stride, entries);
      }
      catch (error)
      {
        return `a vertex format for stream ${stream}: ${error.message}`;
      }
    }

    // AN INPUT THE DECLARATION LACKS READS A CONSTANT DUMMY STREAM, as Metal's
    // does (Tr2VertexLayoutALMetal.mm:145-165): every missing input at offset
    // 0 of one stream that does not step, in a format from the input's
    // declared type - INT char4, UINT uchar4, anything else float4. WebGPU
    // spells "does not step" as arrayStride 0, and requires every vertex-stage
    // location to be fed, so leaving the hole is an invalid pipeline. The
    // stream takes the first slot after the mesh's own.
    if (missing.length)
    {
      this._dummyVertexStream = layouts.length;
      layouts.push({
        arrayStride: 0,
        stepMode: "vertex",
        attributes: missing
          .map(entry => ({ shaderLocation: entry.registerIndex, offset: 0, format: DUMMY_VERTEX_FORMAT[entry.fallbackType] ?? "float32x4" }))
          .sort((a, b) => a.shaderLocation - b.shaderLocation)
      });
    }

    return layouts;
  }

  /** The slot of the constant dummy vertex stream this layout added, or null. */
  _dummyVertexStream = null;

  /**
   * Metal's dummy vertex buffer (the METAL_VERTEX_STREAM_DUMMY stream): 16
   * zero bytes, the widest dummy element, read by every missing input.
   * WebGPU zero-fills a new buffer.
   *
   * @returns {GPUBuffer} The dummy vertex buffer, made on first use.
   */
  _DummyVertexBuffer()
  {
    const usage = this._webgpu.GetBufferUsage();

    this._dummies.vertexBuffer ??= this._webgpu.GetDevice().createBuffer({
      label: "Tr2RenderContextAL dummy vertex stream",
      size: 16,
      usage: usage.VERTEX | usage.COPY_DST
    });

    return this._dummies.vertexBuffer;
  }

  /**
   * Bind groups by `program | group | bound resources | constant buffers`.
   *
   * DX12's descriptor tables live on the CONTEXT, per back buffer
   * (`Tr2RenderContextDx12.h:269`), and are committed at `SetAllState`
   * (`:875`); Metal binds per stage inside `EmitRenderEncoderState`
   * (`MetalWorkQueue.mm:2613-2690`). A WebGPU bind group is an immutable object
   * made of both the resource bindings and the bound constant buffers, so it is
   * made here, at the draw, and kept by the identities that produced it.
   */
  _bindGroups = new Map();

  /**
   * Per program, one state per bind group: the group's bindings with what is fixed about them, and what the group's
   * last draw bound (the inputs its key was built from, the key and its cache entry). `_EmitBindGroups` compares a
   * draw's inputs with these slot by slot and reuses the group when none changed, as DX12's descriptor cache rebinds
   * only what differs from what is bound (`DescriptorStateCacheDx12.cpp:186-221`).
   * @type {WeakMap<object, Array<object>>}
   */
  _bindGroupStates = new WeakMap();

  /**
   * Binds everything set for the current program through its register map; with no program there is nothing to bind.
   * Carbon: Tr2RenderContextAL::UseResourceBindings (Tr2RenderContextMetal.mm:1207-1214).
   * @implemented
   * @returns {number} An `ALResult` value.
   */
  UseResourceBindings()
  {
    if (!this._resourceBindings.GetProgram()) return ALResult.S_OK;
    return this._resourceBindings.Commit(this);
  }

  /**
   * Builds or reuses one bind group per program group and names them for the
   * draw.
   *
   * The program's uniform slots read the constant buffers `SetConstants` bound
   * at that stage and register - Carbon's parallel road for CBs - uploading
   * each buffer's shadow if it changed, which is where Carbon's token is
   * consumed. Every other slot reads the selected program's resource bindings;
   * unbound slots take the backend's typed dummy resources.
   *
   * A group whose inputs (each uniform's arena page, each other slot's
   * resource and range) are the ones its last draw bound, and whose cache
   * entry is still held, reuses that bind group without building its key, as
   * DX12's descriptor cache rebinds only the slots that differ from what is
   * bound (`DescriptorStateCacheDx12.cpp:186-221`). The uploads and dynamic
   * offsets are the draw's own either way.
   *
   * @adapted uploads only the bytes the slot binds (its minBindingSize), not the whole shadow as Carbon's Metal and DX12 do (`DescriptorStateCacheDx12.cpp:133-155`): each region is staged and copied again by writeBuffer across the process boundary, where Metal copies once into mapped memory; Carbon's DX11 path also copies only the payload (`Tr2RenderUtils.cpp:102-124`)
   * @returns {boolean} Whether every group could be built.
   */
  _EmitBindGroups()
  {
    const program = this._shaderProgram;
    const layouts = program.GetBindGroupLayouts();
    this.UseResourceBindings();
    const resources = this._resourceBindings;
    const entries = resources.GetEntries();
    const device = this._webgpu.GetDevice();
    const states = this._BindGroupStates(program);

    for (let group = 0; group < layouts.length; group += 1)
    {
      const state = states[group];
      const slots = state.bindings, inputs = state.inputs, values = state.values, dynamicOffsets = state.dynamicOffsets;
      let unchanged = state.entry !== null;
      // Each storage dummy in the group its own (GetDummyStorageTexture).
      let storageDummies = 0;
      // Written by index: emptying the array would drop its storage, and every draw would allocate it again.
      let dynamicCount = 0;

      for (let s = 0; s < slots.length; s += 1)
      {
        const binding = slots[s];
        let input = null, offset = null, size = null;

        if (state.uniform[s])
        {
          // METAL'S `SetConstants` + `UploadConstants` (`MetalWorkQueue.mm:2396-2439`):
          // the shadow is copied into the frame's arena if its token is stale,
          // and the bind is the PAGE with the region's offset as a dynamic
          // offset - `setVertexBufferOffset:` (`:2656-2659`). The bind group
          // therefore keys on the page and not on the buffer: two objects
          // drawn through one program share one bind group and differ only in
          // their offsets, which is the whole economy of the arena.
          const constantBuffer = binding.generatedSymbol === CARBON_BACKEND_ADDRESS_MODES_SYMBOL
            ? this._AddressModesBuffer(resources, state.sizes[s])
            : this._ConstantBufferFor(binding);

          if (constantBuffer)
          {
            // Only the bytes the slot binds: a shared per-object buffer is grown to its largest payload.
            const region = this._UploadConstants(constantBuffer.GetShadowPrefix(state.sizes[s]), state.sizes[s], constantBuffer._token);

            dynamicOffsets[dynamicCount++] = region.offset;
            input = region.page;
          }
          else
          {
            // DX12 substitutes a null CB for an unbound root CBV
            // (`DescriptorStateCacheDx12.cpp:234-242`).
            dynamicOffsets[dynamicCount++] = 0;
            input = -1;
          }
        }
        else
        {
          let resource = entries[state.entryIndices[s]];
          resource ??= this._DummyFor(binding, binding.storageTexture ? storageDummies++ : 0);
          values[s] = resource;
          if (state.buffer[s] === 1)
          {
            input = resource.buffer;
            offset = resource.offset ?? 0;
            size = resource.size ?? "all";
          }
          else
          {
            input = resource;
          }
        }

        const at = s * 3;
        if (inputs[at] !== input || inputs[at + 1] !== offset || inputs[at + 2] !== size)
        {
          unchanged = false;
          inputs[at] = input;
          inputs[at + 1] = offset;
          inputs[at + 2] = size;
        }
      }

      dynamicOffsets.length = dynamicCount;

      if (unchanged && this._bindGroups.get(state.key) === state.entry)
      {
        state.entry.scene = this._sceneNumber;
        this._workQueue.SetBindGroup(group, state.entry.bindGroup, dynamicOffsets, state.entry.depthShadows);
        continue;
      }

      // The key is the program's identity and group with each input, so a set of inputs this group bound recently
      // gives back the key it had. Only a new set builds one: from parts made once (each page's and each resource's
      // key), in an array the context keeps; the entries are resolved only when no group has that key.
      const count = slots.length * 3;
      const recent = state.recent;
      let key = null;

      for (let r = 0; r < recent.length; r += 1)
      {
        if (SameInputs(recent[r].inputs, inputs, count))
        {
          key = recent[r].key;
          break;
        }
      }

      if (key === null)
      {
        const keyParts = this._bindGroupKeyParts;
        let parts = 0;
        keyParts[parts++] = state.identity;
        keyParts[parts++] = group;

        for (let s = 0; s < slots.length; s += 1)
        {
          if (state.uniform[s])
          {
            const page = inputs[s * 3];
            keyParts[parts++] = page >= 0 ? PageKey(page) : "null";
          }
          else
          {
            keyParts[parts++] = this._BindingResourceKey(values[s]);
          }
        }
        keyParts.length = parts;
        key = keyParts.join("|");

        // Remembered in the next slot, round the ring, its list refilled.
        if (recent.length < RECENT_BIND_GROUP_KEYS) recent.push({ inputs: inputs.slice(0, count), key });
        else
        {
          const slot = recent[state.recentNext];
          for (let i = 0; i < count; i += 1) slot.inputs[i] = inputs[i];
          slot.key = key;
          state.recentNext = (state.recentNext + 1) % RECENT_BIND_GROUP_KEYS;
        }
      }

      let cached = this._bindGroups.get(key) ?? null;

      if (cached)
      {
        cached.scene = this._sceneNumber;
      }
      else
      {
        const boundObjects = [];
        const resolved = [];

        for (let s = 0; s < slots.length; s += 1)
        {
          const binding = slots[s];
          let resource;

          if (state.uniform[s])
          {
            const page = inputs[s * 3];
            const size = state.sizes[s];
            resource = { buffer: page >= 0 ? this._Arena().GetPage(page) : this.GetNullBuffer(size, "UNIFORM"), offset: 0, size };
          }
          else
          {
            resource = values[s];
            boundObjects.push(resource && typeof resource === "object" && "buffer" in resource ? resource.buffer : resource);
          }

          resolved.push({ binding: binding.binding, resource });
        }

        // Identities are monotonic, so a key never comes back once its set or
        // buffer is gone; without a bound the map grows with every rebuild.
        // DX12's descriptor cache is per back buffer and rebuilt each frame
        // (`Tr2RenderContextDx12.h:269`); dropping everything and rebuilding
        // what the next draws need is the same cost profile.
        if (this._bindGroups.size >= MAX_CACHED_BIND_GROUPS) this._ClearBindGroups();

        const bindGroup = device.createBindGroup({
          label: `Tr2RenderContextAL ${program.GetIdentity()} group${group}`,
          layout: layouts[group],
          entries: resolved
        });
        // The depth textures whose float shadow this group reads, so the work
        // queue can copy them before it is used (CjsWebgpuWorkQueue._RefreshDepthShadows).
        let depthShadows = null;
        for (let r = 0; r < resolved.length; r += 1)
        {
          const resource = resolved[r].resource;
          const shadowed = resource && typeof resource === "object" ? DEPTH_SHADOW_VIEWS.get(resource) : undefined;
          if (shadowed) (depthShadows ??= []).push(shadowed);
        }
        cached = { bindGroup, scene: this._sceneNumber, depthShadows, objects: boundObjects };
        this._bindGroups.set(key, cached);
        // A destroyed texture or buffer drops the groups binding it
        // (bindingIndex.js); the age sweep in EndScene catches the rest.
        for (const object of boundObjects) RegisterBindingUse(object, this._bindGroups, key);
      }

      state.key = key;
      state.entry = cached;
      this._workQueue.SetBindGroup(group, cached.bindGroup, dynamicOffsets, cached.depthShadows);
    }

    return true;
  }

  /**
   * The bind-group states of a program, made on its first draw: each group's bindings in the program's order, with
   * whether each is a uniform or a buffer, its size and its index in the program's bindings (where the resolved
   * entries hold it), and room for what its last draw bound.
   * A state keeps its last bind group, values and inputs after the sweep or clear() drops the cache entry, until the
   * program draws again (which rechecks the entry) or is collected. The states are made once per program object,
   * which holds while every Create makes a new program implementation, as the context does.
   *
   * @param {object} program The backend shader program.
   * @returns {Array<object>} One state per bind group.
   */
  _BindGroupStates(program)
  {
    let states = this._bindGroupStates.get(program);
    if (states) return states;

    const bindings = program.GetBindings();
    states = program.GetBindGroupLayouts().map((_, group) =>
    {
      const list = bindings.filter(binding => binding.group === group);
      return {
        bindings: list,
        uniform: list.map(binding => Boolean(binding.buffer) && binding.buffer.type === "uniform"),
        sizes: list.map(binding => binding.buffer ? binding.buffer.minBindingSize ?? 16 : 0),
        entryIndices: list.map(binding => bindings.indexOf(binding)),
        buffer: Uint8Array.from(list, binding => !binding.sampler && !binding.texture && !binding.storageTexture
          && !(binding.buffer && binding.buffer.type === "uniform") ? 1 : 0),
        identity: program.GetIdentity(),
        inputs: [],
        values: new Array(list.length).fill(null),
        dynamicOffsets: [],
        key: null,
        entry: null,
        // The input sets this group bound recently, with their keys (RECENT_BIND_GROUP_KEYS), and the slot the next
        // new set takes once the ring is full.
        recent: [],
        recentNext: 0
      };
    });
    this._bindGroupStates.set(program, states);
    return states;
  }

  /**
   * One bound resource's part of a bind group's cache key: the view, sampler
   * or buffer object's identity (and a buffer binding's range).
   *
   * Adapted: keyed on what is bound, not on which call bound it. A
   * post-process pass re-points one effect's texture parameters at a different
   * target for every draw (BlitCurrent, LastMip...); keyed on the resources,
   * the same few targets reuse their bind groups from the second frame on.
   * Carbon's DX12 rewrites descriptors into frame-local heaps at each commit
   * (DescriptorStateCacheDx12), which costs nothing like an immutable WebGPU
   * GPUBindGroup.
   *
   * @param {object} resource A GPUTextureView, GPUSampler, or `{ buffer, offset, size }`.
   * @returns {string} The key part.
   */
  _BindingResourceKey(resource)
  {
    if (resource && typeof resource === "object" && "buffer" in resource)
    {
      return `b${this._ResourceKeyId(resource.buffer)}@${resource.offset ?? 0}+${resource.size ?? "all"}`;
    }

    let key = this._resourceKeys.get(resource);
    if (key === undefined) this._resourceKeys.set(resource, key = `r${this._ResourceKeyId(resource)}`);
    return key;
  }

  /**
   * A bound resource object's stable id.
   *
   * @param {object} object A view, sampler or buffer.
   * @returns {number} Its id.
   */
  _ResourceKeyId(object)
  {
    let id = this._resourceKeyIds.get(object);
    if (id === undefined)
    {
      id = this._nextResourceKeyId++;
      this._resourceKeyIds.set(object, id);
    }
    return id;
  }

  /**
   * Empties the bind-group cache, dropping each group's objects from the binding index.
   */
  _ClearBindGroups()
  {
    for (const [ key, entry ] of this._bindGroups)
    {
      for (let i = 0; i < entry.objects.length; i++) UnregisterBindingUse(entry.objects[i], key);
    }
    this._bindGroups.clear();
  }

  /**
   * Drops cached bind groups no draw has used for BIND_GROUP_MAX_IDLE_SCENES.
   * A resized render target makes new views and simply stops binding the old
   * ones - nothing destroys them explicitly - so an explicit forget alone would
   * keep those groups, and the objects they bind, until the size cap cleared
   * everything. DX12's frame-local descriptor heaps are reset each frame
   * (DescriptorStateCacheDx12::Reset); ageing keeps the working set and lets
   * the rest go. Swept every BIND_GROUP_SWEEP_SCENES scenes. By scene and not
   * by frame: the sweep runs where a scene ends, and losing a group early only
   * costs making it again.
   *
   * @returns {number} How many groups were dropped.
   */
  _SweepBindGroups()
  {
    if (this._sceneNumber % BIND_GROUP_SWEEP_SCENES !== 0) return 0;
    const oldest = this._sceneNumber - BIND_GROUP_MAX_IDLE_SCENES;
    let dropped = 0;
    for (const [ key, entry ] of this._bindGroups)
    {
      if (entry.scene < oldest)
      {
        this._bindGroups.delete(key);
        for (let i = 0; i < entry.objects.length; i++) UnregisterBindingUse(entry.objects[i], key);
        dropped += 1;
      }
    }
    return dropped;
  }

  /** Stable ids for bound resource objects (_BindingResourceKey); weak, so a dropped view leaves. */
  _resourceKeyIds = new WeakMap();

  /** Each view or sampler's key part, made once (_BindingResourceKey); weak, as the ids are. */
  _resourceKeys = new WeakMap();

  /** The parts _EmitBindGroups joins into a bind group's key, kept and refilled. */
  _bindGroupKeyParts = [];

  /** The next id _BindingResourceKey hands out. */
  _nextResourceKeyId = 1;

  /** Carbon's `ConstantBufferAllocator`, owned by the context (`MetalContext.h:104`). */
  _constantArena = null;

  /**
   * The frame's constant arena, made on first use.
   *
   * @returns {CjsWebgpuConstantArena} The arena.
   */
  _Arena()
  {
    this._constantArena ??= new CjsWebgpuConstantArena(this._webgpu);

    return this._constantArena;
  }

  /**
   * Carbon's bare `UploadConstants`, for literal ports: routes on the first
   * argument, bytes selecting `UploadConstants__DataSize` and a
   * `Tr2ConstantBufferAL` `UploadConstants__Buffer`
   * (`Tr2RenderContextMetal.h:159-160`). Engine code calls the specific names;
   * this inspects its argument only because JavaScript cannot overload.
   *
   * @param {ArrayBufferView|Tr2ConstantBufferAL} dataOrBuffer The bytes, or the buffer.
   * @param {number} [size] Bytes, for the bytes overload.
   * @returns {{page: number, offset: number, size: number}|null} The region.
   */
  UploadConstants(dataOrBuffer, size)
  {
    return ArrayBuffer.isView(dataOrBuffer)
      ? this.UploadConstants__DataSize(dataOrBuffer, size)
      : this.UploadConstants__Buffer(dataOrBuffer);
  }

  /**
   * Carbon's UploadConstants( data, size ) (`Tr2RenderContextMetal.h:159`,
   * `Tr2RenderContextMetal.mm:679-686`): copies the bytes into this frame's
   * arena under a fresh, zeroed token, so every call takes a new region.
   *
   * @adapted Carbon returns a `uint64_t` packing Metal's page and offset; the
   *   region is that pair unpacked, which is what a bind group needs. Null with
   *   no device, where Carbon always has one.
   * @param {ArrayBufferView} data The constants.
   * @param {number} size Bytes to upload.
   * @returns {{page: number, offset: number, size: number}|null} The region.
   */
  UploadConstants__DataSize(data, size)
  {
    if (!this._webgpu) return null;

    const token = { scene: 0, page: 0, offset: 0, size: 0, written: 0 };
    return this._UploadConstants(data, size, token);
  }

  /**
   * Carbon's UploadConstants( buffer ) (`Tr2RenderContextMetal.h:160`,
   * `Tr2RenderContextMetal.mm:688-697`): uploads the buffer's shadow under the
   * buffer's OWN token, so a buffer bound twice in a frame without a Lock
   * between keeps one region. Carbon reaches straight into the impl for it
   * (`buffer.m_buffer->m_token`), which is why the impl's token is public.
   *
   * @adapted the packed `uint64_t` is returned unpacked, and Carbon's
   *   `return 0` for no storage is null. An implementation of another backend's
   *   kind has no shadow this arena can read and answers null too; Carbon's
   *   handle can only hold the one compiled backend's.
   * @param {Tr2ConstantBufferAL} buffer The constant buffer.
   * @returns {{page: number, offset: number, size: number}|null} The region.
   */
  UploadConstants__Buffer(buffer)
  {
    if (!this._webgpu) return null;

    const implementation = buffer.TrinityALImpl_GetObject();
    if (BeClasses.DynamicCast(implementation, CjsWebgpuConstantBufferAL) === null || !implementation.IsValid()) return null;

    return this._UploadConstants(implementation._shadowCopy, implementation._shadowCopy.length, implementation._token);
  }

  /**
   * Metal's work-queue `UploadConstants( constantBuffer, size, token )`
   * (`MetalWorkQueue.h:298`, `MetalWorkQueue.mm:2426-2437`): a token from this
   * frame is left alone, otherwise the bytes take a new arena region and the
   * token records it. Both context overloads and the draw's constant binding
   * (Metal's `MetalWorkQueue::SetConstants`, `:2396-2424`) reach it.
   *
   * Adapted: it lives on the context because our work queue is device-free and
   * holds no arena. The size test is ours - a layout may demand more than an
   * earlier binding reserved, and a short region is a validation error rather
   * than a wrong picture. The draw's binding uploads only the shadow's prefix
   * its slot reads (GetShadowPrefix), so the token also keeps the bytes
   * WRITTEN: a later binding that reads further than an earlier one in the same
   * scene takes a new region instead of reading the region's unwritten tail,
   * which holds an earlier frame's staging.
   *
   * @param {ArrayBufferView} constantBuffer The bytes.
   * @param {number} size Bytes the region must hold at least.
   * @param {{scene: number, page: number, offset: number, size: number, written: number}} token The token to refresh.
   * @returns {{scene: number, page: number, offset: number, size: number, written: number}} The token.
   */
  _UploadConstants(constantBuffer, size, token)
  {
    // The arena starts each scene empty (BeginScene), so a region from an earlier scene of the same frame is gone.
    const sceneNo = this.GetRecordingSceneNumber();
    const wanted = Math.max(size, constantBuffer.byteLength);

    if (token.scene !== sceneNo || token.size < wanted || token.written < constantBuffer.byteLength)
    {
      this._Arena().Allocate(constantBuffer, wanted, token);
      token.scene = sceneNo;
      token.written = constantBuffer.byteLength;
    }

    return token;
  }

  /**
   * NOT PORTED, and Metal-only in Carbon. `UseConstantBuffer` makes a constant
   * buffer resident on the COMPUTE encoder (`useResource:`,
   * `Tr2RenderContextMetal.mm:1658-1673`) and its only callers build the
   * ray-tracing shader table (`Tr2RtShaderTableALMetal.mm:61-68`). DX12 has no
   * such method. This backend dispatches no compute and has no ray tracing, so
   * there is nothing to make resident.
   */

  /**
   * The constant buffer `SetConstants` bound for a uniform binding, by any visible stage.
   *
   * Stages are tried vertex, pixel, then compute; a buffer no longer valid is skipped.
   *
   * @param {object} binding A program binding with `visibility` stage bits and a `registerIndex`.
   * @returns {CjsWebgpuConstantBufferAL|null} The first valid bound buffer, or null.
   */
  _ConstantBufferFor(binding)
  {
    for (let index = 0; index < CONSTANT_STAGES.length; index++)
    {
      if ((binding.visibility & CONSTANT_STAGE_BITS[index]) === 0) continue;

      const buffer = this._constantBuffers[CONSTANT_STAGES[index] * CONSTANT_BUFFER_REGISTERS + binding.registerIndex];

      // Only this backend's implementations reach the table (SetConstants
      // filters by kind). One destroyed since its bind is skipped, and the slot
      // takes the null buffer, which is DX12's answer to an unbound CBV.
      if (buffer && buffer.IsValid()) return buffer;
    }

    return null;
  }

  /**
   * The emulated-addressing modes buffer: WebGPU has no border or mirror-once
   * address mode, so a translated shader tests them from this buffer
   * (`emulatedAddressing.js`). It is the backend's own, not the effect's, and
   * is filled here, per draw, from the sampler states the resource bindings
   * hold, so an override that rebinds a sampler is what the shader reads.
   *
   * @param {CjsWebgpuResourceBindings} resources Supplies the draw’s authored sampler modes.
   * @param {number} size The binding's size in bytes, a vec4 per sampler register.
   * @returns {object} The constant buffer, filled.
   */
  _AddressModesBuffer(resources, size)
  {
    if (this._addressModes === null || !this._addressModes.IsValid() || this._addressModes.GetSize() < size)
    {
      this._addressModes = new CjsWebgpuConstantBufferAL();
      this._addressModes.Create(size, Tr2ConstantUsageAL.REUSABLE, null, this);
      this._addressModeValues = new Float32Array(size / 4); // alloc: made with the buffer, reused every draw
      this._addressModeBytes = new Uint8Array(this._addressModeValues.buffer); // alloc: byte view of it
    }

    resources.GetAddressModes(size / 16, this._addressModeValues);

    const locked = this._addressModes.Lock(this);
    locked.data.set(this._addressModeBytes);
    this._addressModes.Unlock(this);

    return this._addressModes;
  }

  /** The emulated-addressing modes buffer, made on first need. */
  _addressModes = null;

  /** The modes written into _addressModes, one vec4 per sampler register; sized with it. */
  _addressModeValues = null;

  /** A byte view of _addressModeValues, copied into the locked buffer. */
  _addressModeBytes = null;

  /**
   * Metal's dummy for a slot no set filled; `storageIndex` picks a storage dummy of its own.
   *
   * @param {object} binding A program binding; its `sampler`, `texture`, `storageTexture` or `buffer` entry picks the dummy.
   * @param {number} [storageIndex=0] Which storage-texture dummy to use, so two storage slots do not share one.
   * @returns {object} A dummy sampler, texture view or storage texture view, or `{ buffer }` holding a null storage buffer.
   */
  _DummyFor(binding, storageIndex = 0)
  {
    if (binding.sampler) return this.GetDummySampler(binding.sampler.type);
    if (binding.texture) return this.GetDummyTexture(binding.texture.viewDimension ?? "2d", binding.texture.sampleType);
    if (binding.storageTexture) return this.GetDummyStorageTexture(binding.storageTexture.format, binding.storageTexture.viewDimension, storageIndex);

    return { buffer: this.GetNullBuffer(binding.buffer.minBindingSize ?? 16, "STORAGE") };
  }

  /** The dummies, created once each: `MetalContext::m_dummyTexture[]`, `m_dummySampler`. */
  _dummies = { textures: new Map(), storageTextures: new Map(), samplers: new Map(), buffers: new Map(), vertexBuffer: null };

  /**
   * A 1x1 texture view of the given dimension and sample type, for a slot
   * nothing filled.
   *
   * `MetalContext::GetDummyTexture( MTLTextureType )` (`MetalContext.mm:306-320`):
   * one per texture type, because a sampler of the wrong dimension is a
   * validation error rather than a black texel. WebGPU also checks the
   * view's sample type against the layout, so a uint, sint or depth slot
   * gets a format of that kind. Every dummy is zero-initialised, which is
   * Carbon's colour-0 fallback (`Tr2Renderer.cpp:252-263`) in any format.
   *
   * @param {string} [viewDimension] A `GPUTextureViewDimension`.
   * @param {string} [sampleType] The binding's `texture.sampleType`.
   * @returns {object} A `GPUTextureView`.
   */
  GetDummyTexture(viewDimension = "2d", sampleType = "float")
  {
    const key = DummyTextureKey(viewDimension, sampleType);
    const existing = this._dummies.textures.get(key);

    if (existing) return existing.view;

    const format = DUMMY_TEXTURE_FORMAT[sampleType] ?? "rgba8unorm";
    const usage = this._webgpu.GetTextureUsage();
    const layers = viewDimension === "cube" ? 6 : 1;
    const texture = this._webgpu.GetDevice().createTexture({
      label: `Tr2RenderContextAL dummy ${key}`,
      size: { width: 1, height: 1, depthOrArrayLayers: layers },
      dimension: viewDimension === "3d" ? "3d" : "2d",
      format,
      // A depth format cannot be a copy destination; nothing writes any dummy.
      usage: sampleType === "depth" ? usage.TEXTURE_BINDING : usage.TEXTURE_BINDING | usage.COPY_DST
    });
    const view = texture.createView({ dimension: viewDimension });

    this._dummies.textures.set(key, { texture, view });

    return view;
  }

  /**
   * A 1x1 storage view for a UAV slot nothing filled.
   *
   * D3D binds a null UAV and drops its writes; WebGPU has no null binding and
   * checks the view's format against the layout, so the stand-in is one per
   * format and dimension, written to and never read. And one per `index`:
   * WebGPU refuses two writable bindings of one texture in a dispatch, so a
   * set needing several asks for distinct ones.
   *
   * @param {string} format The binding's `storageTexture.format`.
   * @param {string} viewDimension The binding's `storageTexture.viewDimension`.
   * @param {number} [index] Which of that kind, for a set needing several.
   * @returns {object} A `GPUTextureView`.
   */
  GetDummyStorageTexture(format, viewDimension, index = 0)
  {
    const key = `${format}:${viewDimension}:${index}`;
    const existing = this._dummies.storageTextures.get(key);

    if (existing) return existing.view;

    const usage = this._webgpu.GetTextureUsage();
    const texture = this._webgpu.GetDevice().createTexture({
      label: `Tr2RenderContextAL dummy storage ${key}`,
      size: { width: 1, height: 1, depthOrArrayLayers: 1 },
      dimension: viewDimension === "3d" ? "3d" : "2d",
      format,
      usage: usage.STORAGE_BINDING
    });
    const view = texture.createView({ dimension: viewDimension });

    this._dummies.storageTextures.set(key, { texture, view });
    return view;
  }

  /**
   * `MetalContext::GetDummySampler()`: a default sampler for a slot nothing
   * filled. A comparison slot needs a comparison sampler, which WebGPU makes
   * by giving the sampler a compare function.
   *
   * @param {string} [type] The binding's `sampler.type`.
   * @returns {object} A `GPUSampler`.
   */
  GetDummySampler(type = "filtering")
  {
    const comparison = type === "comparison";
    const key = comparison ? "comparison" : "default";
    let sampler = this._dummies.samplers.get(key);

    if (!sampler)
    {
      sampler = this._webgpu.GetDevice().createSampler(comparison
        ? { label: "Tr2RenderContextAL dummy comparison sampler", compare: "less" }
        : { label: "Tr2RenderContextAL dummy sampler" });
      this._dummies.samplers.set(key, sampler);
    }

    return sampler;
  }

  /**
   * A zeroed buffer of at least `size` bytes for a slot nothing filled.
   *
   * DX12's null CB / null SRV substitution, one per size and usage.
   *
   * @param {number} size Bytes the layout demands.
   * @param {"UNIFORM"|"STORAGE"} usageName The usage flag's name.
   * @returns {object} A `GPUBuffer`.
   */
  GetNullBuffer(size, usageName)
  {
    const aligned = Math.max(16, Math.ceil(size / 16) * 16);
    const key = `${usageName}:${aligned}`;
    const existing = this._dummies.buffers.get(key);

    if (existing) return existing;

    const usage = this._webgpu.GetBufferUsage();
    const buffer = this._webgpu.GetDevice().createBuffer({
      label: `Tr2RenderContextAL null ${usageName.toLowerCase()} ${aligned}`,
      size: aligned,
      usage: usage[usageName] | usage.COPY_DST
    });

    this._dummies.buffers.set(key, buffer);

    return buffer;
  }

  /**
   * Creates a texture, this backend's kind of `Tr2TextureAL`.
   * JavaScript selects the implementation through this factory instead of a
   * compile-time platform include. Explicit cleanup substitutes for Carbon's
   * destructor on both failed ALResults and thrown capability/upload errors.
   *
   * @param {object} desc A `Tr2BitmapDimensions`.
   * @param {object} options `{ gpuUsage, cpuUsage, msaa, initialData }`.
   * @param {boolean} [implementationOnly=false] When true, returns `{ result, implementation }` with this backend's implementation, for a `Tr2TextureAL` handle to own; otherwise a created `Tr2TextureAL`.
   * @returns {object|null} The texture, or null when Create refused.
   */
  CreateTexture(desc, options, implementationOnly = false)
  {
    const { gpuUsage = Tr2GpuUsage.NONE, cpuUsage = Tr2CpuUsage.NONE, msaa = new Tr2MsaaDesc(), initialData = null } = options ?? {};
    if (implementationOnly)
    {
      const implementation = new CjsWebgpuTextureAL();
      try
      {
        const result = implementation.Create(desc, msaa, gpuUsage, cpuUsage, initialData, this);
        if (Failed(result)) implementation.Destroy();
        return { result, implementation };
      }
      catch (error)
      {
        implementation.Destroy();
        throw error;
      }
    }
    const value = new Tr2TextureAL();
    return Failed(value.Create(desc, msaa, gpuUsage, cpuUsage, initialData, this)) ? null : value;
  }

  /**
   * Records why a draw cannot proceed and says no.
   *
   * @param {string} reason What the draw lacks, kept as the pipeline failure.
   * @returns {boolean} False.
   */
  _RefusePipeline(reason)
  {
    this._pipelineFailure = reason;

    return false;
  }

  /**
   * Describes the `GPURenderPipeline` a program and recipe describe.
   *
   * A program without a pixel stage is a depth-only pipeline, which WebGPU
   * spells by omitting `fragment` - Carbon's shadow passes are exactly this.
   *
   * @param {object} program The bound shader program implementation: its stage modules, pipeline layout and identity.
   * @param {object} recipe What the pipeline description built: vertex buffers, primitive, depth-stencil, multisample and fragment targets.
   * @returns {GPURenderPipelineDescriptor} The descriptor shared by both creation paths.
   */
  _RenderPipelineDescriptor(program, recipe)
  {
    const fragmentModule = program.GetModuleFor(ShaderType.PIXEL_SHADER);
    return {
      label: `Tr2RenderContextAL ${program.GetIdentity()}`,
      layout: program.GetPipelineLayout(),
      vertex: {
        module: program.GetModuleFor(ShaderType.VERTEX_SHADER),
        entryPoint: WEBGPU_ENTRY_POINT,
        buffers: recipe.vertex.buffers
      },
      primitive: recipe.primitive,
      ...(recipe.depthStencil ? { depthStencil: recipe.depthStencil } : {}),
      ...(recipe.multisample ? { multisample: recipe.multisample } : {}),
      ...(fragmentModule
        ? {
          fragment: {
            module: fragmentModule,
            entryPoint: WEBGPU_ENTRY_POINT,
            targets: recipe.fragment.targets,
            ...(recipe.fragment.constants ? { constants: recipe.fragment.constants } : {})
          }
        }
        : {})
    };
  }

  /**
   * @param {object} entry The owned cache entry.
   * @param {GPURenderPipeline} pipeline The completed pipeline.
   */
  _StoreRenderPipeline(entry, pipeline)
  {
    const depth = entry.descriptor.depthStencil;
    if (depth && depth.depthWriteEnabled) DEPTH_WRITING_PIPELINES.add(pipeline);
    entry.pipeline = pipeline;
    entry.descriptor = null;
  }

  /**
   * @adapted RequestGraphics uses the device promise instead of a native worker.
   * @param {number} key Description hash.
   * @param {Array} bucket Identity changes when the device cache is cleared.
   * @param {object} entry Single request for this exact block.
   */
  async _RequestGraphics(key, bucket, entry)
  {
    this._pendingPipelineCount++;
    g_ccpStatistics_renderPipelinesCreated.Inc();
    try
    {
      const pipeline = await this._webgpu.GetDevice().createRenderPipelineAsync(entry.descriptor);
      if (this._pipelines.get(key) === bucket && !entry.pipeline) this._StoreRenderPipeline(entry, pipeline);
    }
    catch (error)
    {
      if (this._pipelines.get(key) !== bucket || entry.pipeline) return;
      entry.failure = String(error);
      entry.descriptor = null;
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "WebGPU render pipeline creation failed: %s", entry.failure);
    }
    finally
    {
      if (this._pipelines.get(key) === bucket) this._pendingPipelineCount--;
    }
  }

  /**
   * Copies the bound attachments' formats onto the description.
   *
   * Deferred to the read rather than done in `SetRenderTarget`, because the
   * canvas format is only known once the target is configured and a target can
   * be bound before that. Carbon has no equivalent hop: a DX12 render-target
   * format is written straight into the description by `SetRenderState`
   * (`Tr2RenderContextDx12.cpp:453`), because a D3D texture knows its format
   * from creation.
   */
  _RefreshAttachmentFormats()
  {
    // THE DESCRIPTION DESCRIBES THE PASS `_Descriptor` OPENS, as Metal's
    // pipeline key reads the formats off the pass descriptor's own textures
    // (`MetalWorkQueue.mm:1681-1698`). With the canvas at slot zero the pass is
    // the canvas's, depth included; otherwise it is the bound textures and the
    // bound depth stencil, each in the format it was CREATED in. A texture's
    // `GetFormat` is Carbon's PixelFormat number, not a GPUTextureFormat, and a
    // UAV texture may have been created in a substitute (`GetDeviceFormat`).
    //
    // Filled in place, by index: this runs on every dirty draw, and emptying
    // the arrays would drop their storage. They are only read to hash and, on a
    // miss, to build the recipe.
    const description = this._psoDescription;
    const formats = description.colorFormats;
    const unorm = description.unormTargets;

    if (this._IsCanvasPass())
    {
      unorm.length = 0;
      if (!this._renderTarget)
      {
        formats.length = 0;
        description.depthFormat = null;
        description.sampleCount = 1;
        return;
      }

      formats[0] = this._renderTarget.GetFormat();
      formats.length = 1;
      description.depthFormat = this._renderTarget.GetDepthFormat();
      description.sampleCount = this._renderTarget.GetSampleCount();
      return;
    }

    const targets = this._boundRenderTargets;
    for (let slot = 0; slot < targets.length; slot++)
    {
      const target = targets[slot];
      formats[slot] = target ? target.TrinityALImpl_GetObject().GetDeviceFormat() : null;
      unorm[slot] = Boolean(target && target.TrinityALImpl_GetObject().IsUnormSubstitute());
    }
    unorm.length = targets.length;

    let length = targets.length;
    while (length && !formats[length - 1]) length--;
    formats.length = length;

    description.depthFormat = this._depthStencil ? this._depthStencil.TrinityALImpl_GetObject().GetDeviceFormat() : null;
    description.sampleCount = 1;
  }

  /**
   * Whether the next pass is the canvas's: the canvas render target at slot
   * zero, or nothing bound at all (the canvas stays the pass of last resort,
   * as it was before textures could be targets).
   *
   * @returns {boolean} Whether the next pass draws to the canvas.
   */
  _IsCanvasPass()
  {
    const primary = this._boundRenderTargets[0] ?? null;

    if (primary) return primary === this._renderTarget;

    return !this._depthStencil && !this._boundRenderTargets.some(Boolean);
  }

  /**
   * Sets a buffer SRV at a stage register.
   * Carbon: Tr2RenderContextAL::SetSrv (trinityal/metal/Tr2RenderContextMetal.mm:1149-1154).
   * @adapted Named overload of Carbon's SetSrv.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2BufferAL|null} buffer The buffer.
   * @returns {number} An ALResult.
   */
  SetSrv__BufferAL(stage, registerIndex, buffer)
  {
    return this._resourceBindings.SetSrv__BufferAL(stage, registerIndex, buffer);
  }

  /**
   * Sets a texture SRV at a stage register.
   * Carbon: Tr2RenderContextAL::SetSrv (trinityal/metal/Tr2RenderContextMetal.mm:1156-1162).
   * @adapted Named overload of Carbon's SetSrv.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2TextureAL|null} texture The texture.
   * @param {number} [colorSpace] The `Tr2ColorSpace` it is read in.
   * @returns {number} An ALResult.
   */
  SetSrv__TextureAL(stage, registerIndex, texture, colorSpace = 0)
  {
    return this._resourceBindings.SetSrv__TextureAL(stage, registerIndex, texture, colorSpace);
  }

  /**
   * Sets a buffer UAV at a stage register.
   * Carbon: Tr2RenderContextAL::SetUav (trinityal/metal/Tr2RenderContextMetal.mm:1164-1169).
   * @adapted Named overload of Carbon's SetUav.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2BufferAL|null} buffer The buffer.
   * @returns {number} An ALResult.
   */
  SetUav__BufferAL(stage, registerIndex, buffer)
  {
    return this._resourceBindings.SetUav__BufferAL(stage, registerIndex, buffer);
  }

  /**
   * Sets a texture mip UAV at a stage register.
   * Carbon: Tr2RenderContextAL::SetUav (trinityal/metal/Tr2RenderContextMetal.mm:1171-1177).
   * @adapted Named overload of Carbon's SetUav.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2TextureAL|null} texture The texture.
   * @param {number} [mip] The mip level.
   * @returns {number} An ALResult.
   */
  SetUav__TextureAL(stage, registerIndex, texture, mip = 0)
  {
    return this._resourceBindings.SetUav__TextureAL(stage, registerIndex, texture, mip);
  }

  /**
   * Sets a sampler at a stage register.
   * Carbon: Tr2RenderContextAL::SetSampler (trinityal/metal/Tr2RenderContextMetal.mm:1195-1200).
   * @implemented
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @param {Tr2SamplerStateAL|null} sampler The sampler state.
   * @returns {number} An ALResult.
   */
  SetSampler(stage, registerIndex, sampler)
  {
    return this._resourceBindings.SetSampler(stage, registerIndex, sampler);
  }

  /**
   * Refuses a shader resource heap view, as dx11 does
   * (Tr2RenderContextDx11.cpp:1970-1973).
   * Carbon: Tr2RenderContextAL::SetSrvHeapView (trinityal/metal/Tr2RenderContextMetal.mm:1179-1182).
   * @notSupported WebGPU has no Carbon descriptor heap views.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @returns {number} `E_INVALIDCALL`.
   */
  SetSrvHeapView(stage, registerIndex)
  {
    return this._resourceBindings.SetSrvHeapView(stage, registerIndex);
  }

  /**
   * Refuses an unordered-access heap view, as dx11 does
   * (Tr2RenderContextDx11.cpp:1976-1979).
   * Carbon: Tr2RenderContextAL::SetUavHeapView (trinityal/metal/Tr2RenderContextMetal.mm:1184-1187).
   * @notSupported WebGPU has no Carbon descriptor heap views.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @returns {number} `E_INVALIDCALL`.
   */
  SetUavHeapView(stage, registerIndex)
  {
    return this._resourceBindings.SetUavHeapView(stage, registerIndex);
  }

  /**
   * Refuses a sampler heap view, as dx11 does
   * (Tr2RenderContextDx11.cpp:1982-1985).
   * Carbon: Tr2RenderContextAL::SetSamplerHeapView (trinityal/metal/Tr2RenderContextMetal.mm:1189-1193).
   * @notSupported WebGPU has no Carbon descriptor heap views.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @returns {number} `E_INVALIDCALL`.
   */
  SetSamplerHeapView(stage, registerIndex)
  {
    return this._resourceBindings.SetSamplerHeapView(stage, registerIndex);
  }

  /**
   * Clears the resources of the selected program.
   * Carbon: Tr2RenderContextAL::ResetResourceBindings (trinityal/metal/Tr2RenderContextMetal.mm:1202-1205).
   * @adapted Releases retained JavaScript resource handles.
   * @returns {number} S_OK.
   */
  ResetResourceBindings()
  {
    return this._resourceBindings.Reset();
  }

  /**
   * m_constantBuffers[stage][register], as Metal keeps them: one array indexed by
   * `stage * CONSTANT_BUFFER_REGISTERS + register`, null where nothing is bound.
   */
  _constantBuffers = new Array(ShaderType.SHADER_TYPE_COUNT * CONSTANT_BUFFER_REGISTERS).fill(null);

  /**
   * Binds a constant buffer to one shader stage at one register.
   *
   * Metal's (`Tr2RenderContextMetal.mm:664-677`): a register past the
   * backend's constant-buffer count is refused, otherwise the buffer's
   * implementation binds itself (`Tr2ConstantBufferALMetal.mm:81-92`). The
   * bound state is what the draw reads when it assembles its bind groups.
   *
   * @adapted an implementation of another backend's kind binds nothing, since JavaScript ships several backends
   * @param {Tr2ConstantBufferAL} buffer The constant buffer.
   * @param {number} constantType A `ShaderType`.
   * @param {number} registerIndex The constant-buffer register.
   * @param {number} [_maxRegisterCount] Carbon's optional bound.
   * @returns {number} An `ALResult`: whether the AL accepted it.
   */
  SetConstants(buffer, constantType, registerIndex, _maxRegisterCount = 0)
  {
    if (registerIndex < 0 || registerIndex >= CONSTANT_BUFFER_REGISTERS) return ALResult.E_INVALIDARG;

    // An implementation of another backend's kind - a stub made before this
    // backend was installed - or the null one has no shadow this arena can
    // upload, so it binds nothing, as Metal's impl does with no `m_buffer`
    // (`Tr2ConstantBufferALMetal.mm:85-89`). Asked by TYPE, which is the
    // question: Carbon has one constant buffer class per compiled backend.
    const implementation = buffer.TrinityALImpl_GetObject();
    if (BeClasses.DynamicCast(implementation, CjsWebgpuConstantBufferAL) !== null) implementation.SetConstants(constantType, registerIndex, this);

    return ALResult.S_OK;
  }

  /**
   * The constant-buffer implementation bound to one stage and register.
   *
   * @param {number} constantType A `ShaderType`.
   * @param {number} registerIndex The constant-buffer register.
   * @returns {object|null} The buffer, or null when nothing is bound.
   */
  GetConstants(constantType, registerIndex)
  {
    return this._constantBuffers[constantType * CONSTANT_BUFFER_REGISTERS + registerIndex];
  }

  // ---------------------------------------------------------------------------
  // THE REST OF CARBON'S RENDER-CONTEXT SURFACE.
  //
  // A backend is only interchangeable if the whole surface answers, and the
  // governing test for this layer is "swap the backend; nothing in Trinity
  // changes". Each one either does what WebGPU can do or reports what the stub
  // reports, and says which.

  /**
   * The encoder debug markers go to: the open pass, else the frame.
   *
   * @returns {GPURenderPassEncoder|GPUCommandEncoder|null} The open render pass, else the frame's command encoder, or null outside a frame.
   */
  _MarkerTarget()
  {
    return this._workQueue.GetRenderPass() ?? this._commandEncoder;
  }

  /**
   * Inserts a one-off marker into the capture. Carbon's DX11 and DX12 send it
   * to their crash trackers, and Metal's body is empty
   * (`Tr2RenderContextMetal.mm:1333-1335`); WebGPU has no crash tracker, so
   * the marker goes to `insertDebugMarker`, which a capture tool shows.
   *
   * @adapted WebGPU has no crash tracker; capture tools show the marker
   * @param {string} marker The label.
   */
  AddGpuMarker(marker)
  {
    const target = this._MarkerTarget();

    if (target) target.insertDebugMarker(String(marker));
  }

  /**
   * Opens a named debug group through the work queue, as Metal's (`Tr2RenderContextMetal.mm:1337-1340`).
   *
   * @implemented
   * @param {string} marker The label.
   */
  PushGpuMarker(marker)
  {
    this._workQueue.PushDebugGroup(marker);
  }

  /**
   * Closes the innermost debug group through the work queue, as Metal's (`Tr2RenderContextMetal.mm:1342-1345`).
   *
   * @implemented
   */
  PopGpuMarker()
  {
    this._workQueue.PopDebugGroup();
  }

  /**
   * Marks a point in the frame for a profiler.
   *
   * @adapted
   * @param {string} frameEvent The event name.
   */
  MarkFrameEvent(frameEvent)
  {
    this.AddGpuMarker(frameEvent);
  }

  /**
   * Tears the device down, dropping every piece of bound state.
   *
   * @adapted JavaScript has no destructors, so Destroy also releases what Metal's destructor frees with the device objects
   * @returns {boolean} True.
   */
  Destroy()
  {
    for (const target of this._boundRenderTargets) { this._ReleaseTarget(target); }
    this._boundRenderTargets.fill(null);
    if (this._depthStencil) this._depthStencil.Destroy();
    this._depthStencil = null;
    for (const stack of this._renderTargetStacks)
    {
      for (const { texture } of stack) { this._ReleaseTarget(texture); }
      stack.length = 0;
    }
    for (const texture of this._depthStencilStack) if (texture) texture.Destroy();
    this._depthStencilStack.length = 0;
    this._constantBuffers.fill(null);
    this._renderStates.clear();
    this._commandEncoder = null;
    this._workQueue.SetCommandEncoder(null);
    this._ReleaseSubmittedResources();
    this._frame = null;
    this._ReleasePipelines();
    this._samplerStates.clear();
    if (this._constantArena !== null) this._constantArena.Destruct();
    this._constantArena = null;
    // Carbon's backends destroy the helper with the context too (DX12's
    // destructor runs `Tr2DrawUPHelper::Destroy`), and its scratch buffers are
    // real device buffers that must not outlive the device they came from.
    this._drawUP.Destroy();
    this._frameTimer.Destroy();
    // Bound state goes too; the description describes nothing bound.
    this._streams = [];
    this._vertexLayout = null;
    this._psoDescription.vertexLayout = null;
    this._psoDescription.streamStrides.fill(0);
    this._shaderProgram = null;
    this._psoDescription.shaderProgram = null;
    // Carbon: m_bindings.Discard() (Tr2RenderContextMetal.mm:154).
    this._resourceBindings.Discard();
    this._indexBuffer = null;
    this._indexStride = 0;
    this._isValid = false;

    return true;
  }

  /**
   * C++ destruction: the bound targets, swap chain and device objects go.
   *
   * Carbon: ~Tr2RenderContextAL (trinity/trinityal/metal/Tr2RenderContextMetal.mm:85-111).
   * @adapted Destroy releases this backend's bound state and device objects, as the dx11 and dx12 destructors call Destroy (Tr2RenderContextDx11.cpp:796-799).
   * @returns {void}
   */
  _Destructor()
  {
    this.Destroy();
  }

  /**
   * Binds the default back buffer at slot zero and clears every other slot.
   *
   * Carbon calls this from `BeginScene` (`Tr2RenderContextMetal.mm:860-864`),
   * which is why a frame there never inherits the previous frame's targets.
   * This backend did not, so bound targets survived across frames and the first
   * pass of a frame drew into whatever the last pass of the previous one had
   * left bound - the same shape as the 2048 shadow-map defect one layer up.
   *
   * @implemented
   * @returns {boolean} True.
   */
  ResetRenderTargets()
  {
    this.SetDepthStencil(null);
    this.SetRenderTarget(0, this._renderTarget);

    for (let slot = 1; slot < MAX_RENDER_TARGET; slot++) this.SetRenderTarget(slot, null);

    return true;
  }

  /**
   * Marks this context as the process-wide primary one.
   *
   * Carbon's Metal version also constructs the device-side context and the
   * default back buffer (`Tr2RenderContextMetal.mm:114-124`); ours receive both
   * through the constructor, so what remains is the registration.
   *
   * @adapted
   * @returns {boolean} True.
   */
  SetAsPrimary()
  {
    CjsWebgpuRenderContextAL.SetPrimaryRenderContext(this);

    return true;
  }

  /**
   * The present parameters last applied.
   *
   * CARBON'S MISSPELLING IS KEPT (`Tr2RenderContextMetal.h:230`). It is the
   * name on the abstraction-layer contract, and a backend that spells it
   * correctly is a backend the contract cannot reach.
   *
   * @implemented
   * @returns {object|null} The parameters, or null before any were set.
   */
  GetPresentParamaters()
  {
    return this._presentParameters;
  }

  /** m_presentParameters */
  _presentParameters = null;

  /**
   * Releases what a device reset would invalidate, keeping the context alive.
   * TriDevice calls it last in `ReleaseDeviceResources` (TriDevice.cpp:594).
   *
   * Besides the bound targets and pipelines, everything this context made from
   * the device itself goes: compute pipelines, the mip generator (it holds the
   * device it was made with), the constant arena's pages and the draw-UP
   * helper's scratch buffers. Each is made again on first use. TriDevice calls
   * this between frames, so no command encoder is open. The sampler factory keeps its states, which pass descriptions compare
   * by identity; their GPU objects are created again when the device is
   * (CreateDevice).
   *
   * @adapted a new GPUDevice cannot use objects made by the old one, so everything made from the device goes too
   * @returns {boolean} True.
   */
  ReleaseDeviceResources()
  {
    this.SetDepthStencil(null);
    for (const target of this._boundRenderTargets) { this._ReleaseTarget(target); }
    this._boundRenderTargets.fill(null);
    this._frame = null;
    this._ReleasePipelines();
    this._computePipelines = new WeakMap();
    this._mipGenerator = null;
    this._resourceBindings.Reset();
    if (this._constantArena) this._constantArena.Destruct();
    this._constantArena = null;
    this._drawUP.Destroy();

    return true;
  }

  /**
   * Drops every resolved pipeline; the next draw resolves afresh.
   *
   * Also clears the cached bind groups and queues every dummy texture and buffer for release.
   */
  _ReleasePipelines()
  {
    this._pipelines.clear();
    this._pendingPipelineCount = 0;
    this._pipeline = null;
    this._pipelineDirty = true;
    this._ClearBindGroups();
    // Native MetalContext destroys the owned dummy textures and buffers.
    // Keep their raw storage until any commands using their views are submitted.
    for (const { texture } of this._dummies.textures.values()) this.ReleaseLater(() => texture.destroy());
    for (const { texture } of this._dummies.storageTextures.values()) this.ReleaseLater(() => texture.destroy());
    for (const buffer of this._dummies.buffers.values()) this.ReleaseLater(() => buffer.destroy());
    const vertexBuffer = this._dummies.vertexBuffer;
    if (vertexBuffer) this.ReleaseLater(() => vertexBuffer.destroy());
    this._dummies = { textures: new Map(), storageTextures: new Map(), samplers: new Map(), buffers: new Map(), vertexBuffer: null };
    // The sampler factory is NOT cleared here: Carbon's lives for the primary
    // context's lifetime, and every seeded pass description still holds the
    // states it handed out - clearing it made an equal description create a
    // second state and report a change it had not made.
  }

  /**
   * The back buffer this context presents into.
   *
   * Carbon: Tr2RenderContextDx11::GetDefaultBackBuffer (trinity/trinityal/dx11/Tr2RenderContextDx11.h:307), a
   * `Tr2TextureAL&`.
   *
   * @adapted the back buffer is the render target that owns the canvas, not a texture: it answers `Tr2TextureAL`'s
   *   size and read side (`GetWidth`, `GetHeight`, `GetDesc`, `IsValid`, `CreateReadback`) for this frame's canvas
   *   texture, so it binds at slot zero and copies out like one.
   * @returns {object|null} The render target, or null before composition.
   */
  GetDefaultBackBuffer()
  {
    return this._renderTarget;
  }

  /**
   * The back buffer's pixel format, as a Carbon `PixelFormat`.
   *
   * @adapted the back buffer is the canvas, whose format is a WebGPU format name, so it is mapped to a PixelFormat
   * @returns {number} The format, or `PIXEL_FORMAT_UNKNOWN` before composition
   *   or for a canvas format outside the four the spec allows.
   */
  GetBackBufferFormat()
  {
    if (!this._renderTarget) return PixelFormat.PIXEL_FORMAT_UNKNOWN;

    return CANVAS_PIXEL_FORMAT[this._renderTarget.GetFormat()] ?? PixelFormat.PIXEL_FORMAT_UNKNOWN;
  }

  /**
   * Applies present parameters by resizing the presentation surface.
   *
   * The stub CREATES a back buffer at the requested size; here the canvas
   * already exists and is reconfigured instead, which is the same act against a
   * surface the page owns rather than one the backend allocates.
   *
   * @adapted
   * @param {number} _adapter Which adapter; not read, as a page has the one.
   * @param {object} presentParameters Carbon's `Tr2PresentParametersAL`.
   * @returns {number} An `ALResult` value.
   */
  SetPresentParameters(_adapter, presentParameters)
  {
    if (!presentParameters || !presentParameters.mode) return ALResult.E_INVALIDARG;
    if (!this._renderTarget) return ALResult.E_INVALIDCALL;

    const { width, height } = presentParameters.mode;

    this._renderTarget.Configure({ width, height });
    this._presentParameters = presentParameters;

    // As dx11's does (Tr2PrimaryRenderContextDx11.cpp:511).
    this._frameTimer.Create(this);

    return ALResult.S_OK;
  }

  /**
   * Whether textures can be reached without a binding.
   *
   * @implemented
   * @returns {boolean} False. WebGPU has no bindless path at all: every
   *   resource is reached through a bind group.
   */
  SupportsBindlessTextures()
  {
    return false;
  }

  /**
   * How much video memory the adapter has.
   *
   * @implemented
   * @returns {number} Zero, as the stub reports. WebGPU deliberately exposes no
   *   memory size - it is a fingerprinting surface - so this is not a gap that
   *   a later browser fills in.
   */
  GetTotalVideoMemory()
  {
    return 0;
  }

  /** m_readOnlyDepth - Metal keeps this and folds it into ZWRITEENABLE. */
  _readOnlyDepth = false;

  /**
   * Whether depth is bound read-only.
   *
   * @implemented
   * @returns {boolean} The flag.
   */
  GetReadOnlyDepth()
  {
    return this._readOnlyDepth;
  }

  /**
   * Sets the coverage-discard mode later draws' pipelines are built with
   * (CARBON_BACKEND_COVERAGE_DISCARD_OVERRIDE): 0 off, 1 discard where target
   * 0's alpha is invisible, 2 where its colour is, 3 where its colour times
   * alpha is. Not Carbon: the
   * depth-of-field layer pass sets it so transparent and additive materials
   * write depth only where they are visible (after ccpwgl 89973207).
   *
   * @param {number} mode 0, 1, 2 or 3.
   */
  SetCoverageDiscard(mode)
  {
    this._psoDescription.coverageDiscard = Number(mode) >>> 0;
  }

  /**
   * Sets the depth-of-field layer pass (`CjsDofLayerPass`) later draws'
   * pipelines are built with; its states replace the authored ones
   * (`CjsWebgpuPsoDescription.dofLayerTarget`). Not Carbon: the separated
   * depth-of-field layers (after ccpwgl 89973207).
   *
   * @param {number} pass A `CjsDofLayerPass` value.
   */
  SetDepthOfFieldLayerPass(pass)
  {
    this._psoDescription.dofLayerPass = Number(pass) >>> 0;
  }

  /**
   * Binds depth read-only, so it can be sampled while still testing.
   *
   * Carbon enables it exactly where a pass is about to read the depth it has
   * written with the depth still bound: SSAO, the light lists, the lens-flare
   * queries (EveSpaceSceneRenderDriver.cpp:365, 543, 589). Shaders here read
   * the r32float shadow (`CjsWebgpuTextureAL._depthShadow`), which the work
   * queue copies before the first draw or dispatch that binds it after the
   * depth changed (`CjsWebgpuWorkQueue._RefreshDepthShadows`), so turning
   * this on copies nothing itself.
   *
   * Carbon's Metal folds the flag into the depth write state
   * (Tr2RenderContextMetal.mm:720, :962), and so does this: the pipeline
   * description turns depth writes off while it is set and back on after.
   * Their resource barriers have no WebGPU counterpart: the shadow copy above
   * is what the shaders read.
   *
   * @adapted WebGPU has no resource barrier; the depth write state is the pipeline's.
   * @param {boolean} enable Whether depth is read-only.
   */
  SetReadOnlyDepth(enable)
  {
    if (this._readOnlyDepth === enable) return;

    this._readOnlyDepth = enable;
    this._psoDescription.readOnlyDepth = enable;
    this._pipelineDirty = true;
  }

  /**
   * Copies a byte range between two buffers.
   *
   * As Metal's (`Tr2RenderContextMetal.mm:281-294`), it goes through the work
   * queue, which submits it at once on its own encoder so that it stays in order
   * with the buffer writes before and after it. The destination's CPU shadow
   * takes the same range from the source's (`CjsWebgpuBufferAL.CopyShadowRange`).
   *
   * @adapted WebGPU's queue writes run ahead of the frame's encoder, so the copy is submitted at once on its own encoder; the CPU shadow is copied with it
   * @param {object} destination The destination `Tr2BufferAL`.
   * @param {number} destinationOffset Byte offset into it.
   * @param {object} source The source `Tr2BufferAL`.
   * @param {number} sourceOffset Byte offset into it.
   * @param {number} size Bytes to copy.
   * @returns {number} `E_INVALIDARG` for an invalid buffer, else `S_OK`.
   */
  CopySubBuffer(destination, destinationOffset, source, sourceOffset, size)
  {
    if (!destination.IsValid() || !source.IsValid())
    {
      return ALResult.E_INVALIDARG;
    }

    const destinationBuffer = destination.TrinityALImpl_GetObject(), sourceBuffer = source.TrinityALImpl_GetObject();

    this._workQueue.CopyBufferToBuffer(
      destinationBuffer.GetDeviceBuffer(),
      destinationOffset,
      sourceBuffer.GetDeviceBuffer(),
      sourceOffset,
      size,
      this._webgpu.GetDevice()
    );
    destinationBuffer.CopyShadowRange(destinationOffset, sourceBuffer, sourceOffset, size);

    return ALResult.S_OK;
  }

  /**
   * Draws the bound geometry, non-indexed, with arguments the GPU reads from a
   * buffer: four u32 words at `offset` (vertex count, instance count, first
   * vertex, first instance), D3D's DrawInstancedIndirect layout.
   *
   * Metal's verb (`Tr2RenderContextMetal.mm:508-521`): refuses an invalid
   * buffer with `E_INVALIDARG`, checks draw resources, and hands the buffer to
   * the work queue's indirect `DrawPrimitives`; here `DrawPrimitivesIndirect`,
   * so every draw still goes through the queue. dx11 (`Tr2RenderContextDx11.cpp:1078-1091`)
   * and dx12 (`Tr2RenderContextDx12.cpp:667-697`) take the same arguments.
   * Carbon's particle system draws its quads this way
   * (`Tr2GpuParticleSystem.cpp:692-702`).
   *
   * @adapted draws through the work queue's DrawPrimitivesIndirect and counts a draw call only, as Metal does.
   * @param {object} params A `Tr2BufferAL` with `DRAW_INDIRECT_ARGS` usage.
   * @param {number} [offset] Byte offset of the arguments, a multiple of 4.
   * @returns {number} An `ALResult`: whether the draw was recorded.
   */
  DrawInstancedIndirect(params, offset = 0)
  {
    const buffer = params && params.IsValid() ? DeviceBufferOf(params) : null;

    if (!buffer) return ALResult.E_INVALIDARG;
    if (!this._shaderProgram) return ALResult.E_FAIL;

    this._workQueue.GetRenderEncoder();

    if (!this.EmitRenderEncoderState(false)) return ALResult.E_FAIL;

    // A draw call and nothing more (Tr2RenderContextMetal.mm:514): the counts are in the GPU's buffer.
    g_ccpStatistics_sceneDrawcallCount.Inc();
    this._workQueue.DrawPrimitivesIndirect(buffer, offset);
    this._drawnBatchCount += 1;

    return ALResult.S_OK;
  }

  /**
   * Draws the bound geometry, indexed, with arguments the GPU reads from a
   * buffer: five u32 words at `offset` (index count, instance count, first
   * index, base vertex, first instance), D3D's DrawIndexedInstancedIndirect
   * layout.
   *
   * Metal's verb (`Tr2RenderContextMetal.mm:487-506`), through the work queue's
   * `DrawIndexedPrimitivesIndirect`; dx11 (`Tr2RenderContextDx11.cpp:1061-1076`)
   * and dx12 (`Tr2RenderContextDx12.cpp:641-665`) take the same arguments.
   *
   * @adapted draws through the work queue's DrawIndexedPrimitivesIndirect and counts a draw call only, as Metal does.
   * @param {object} params A `Tr2BufferAL` with `DRAW_INDIRECT_ARGS` usage.
   * @param {number} [offset] Byte offset of the arguments, a multiple of 4.
   * @returns {number} An `ALResult`: whether the draw was recorded.
   */
  DrawIndexedInstancedIndirect(params, offset = 0)
  {
    const buffer = params && params.IsValid() ? DeviceBufferOf(params) : null;

    if (!buffer) return ALResult.E_INVALIDARG;
    if (!this._shaderProgram) return ALResult.E_FAIL;

    this._workQueue.GetRenderEncoder();

    if (!this.EmitRenderEncoderState(true)) return ALResult.E_FAIL;

    // A draw call and nothing more (Tr2RenderContextMetal.mm:493): the counts are in the GPU's buffer.
    g_ccpStatistics_sceneDrawcallCount.Inc();
    this._workQueue.DrawIndexedPrimitivesIndirect(buffer, offset);
    this._drawnBatchCount += 1;

    return ALResult.S_OK;
  }

  /**
   * Declares that a batch of resources is about to be used.
   *
   * @implemented
   * @param {object} _destination Where they are used.
   * @param {number} _usage How they are used.
   * @param {object[]} _resources The resources.
   * @returns {number} `S_OK`. This is a residency and barrier hint for backends
   *   that place their own memory; WebGPU tracks both itself, so honouring it
   *   is nothing rather than unimplemented.
   */
  UseResources(_destination, _usage, _resources)
  {
    return ALResult.S_OK;
  }

  /**
   * Declares a ray-tracing acceleration structure in use.
   *
   * @implemented
   * @param {object} _tlas The top-level structure.
   * @returns {number} `S_OK`, as the stub reports.
   */
  UseAccelerationStructure(_tlas)
  {
    return ALResult.S_OK;
  }

  /**
   * Dispatches rays.
   *
   * @notSupported WebGPU has no ray-tracing pipeline
   * @returns {number} `E_FAIL`; WebGPU has no ray-tracing pipeline.
   */
  DispatchRays()
  {
    return ALResult.E_FAIL;
  }

  /**
   * Whether the device recorded a GPU state marker after a fault.
   *
   * @implemented
   * @returns {number} `E_FAIL`; WebGPU surfaces device loss as a promise and a
   *   reason string, with no marker or breadcrumb to read.
   */
  GetGpuStateMarker()
  {
    return ALResult.E_FAIL;
  }

  // THE UPSCALING FAMILY. Every answer is the stub's, and the stub's are
  // Carbon's: the family is live only in the DX backends. WebGPU has no
  // upscaler to reach, so these are complete rather than pending.

  /**
   * The techniques an adapter supports.
   *
   * @implemented
   * @returns {Array} Empty.
   */
  GetSupportedUpscalingTechniques()
  {
    return [];
  }

  // THE PRIMARY RENDER CONTEXT. Carbon keeps one per process as a static and
  // reaches it from resource creation; these are the same three accessors the
  // stub carries, over the same module-level binding.

  /**
   * Records the primary render context.
   *
   * @implemented
   * @param {object} renderContext The context to make primary.
   */
  static SetPrimaryRenderContext(renderContext)
  {
    primaryRenderContext = renderContext;
  }

  /**
   * The primary render context, which must exist.
   *
   * @implemented
   * @returns {object} The primary context.
   */
  static GetPrimaryRenderContext()
  {
    if (primaryRenderContext === null) fail("there is no primary render context");

    return primaryRenderContext;
  }

  /**
   * The primary render context, or null.
   *
   * @implemented
   * @returns {object|null} The primary context.
   */
  static GetPrimaryRenderContextPointer()
  {
    return primaryRenderContext;
  }

  /**
   * Draws the bound geometry, indexed.
   *
   * REFUSES WITHOUT AN INDEX BUFFER, as Metal does - `E_INVALIDARG` at
   * `Tr2RenderContextMetal.mm:419-422`. An indexed draw with nothing to index
   * is a caller error a backend can catch without a device.
   *
   * @adapted the draw is recorded on the WebGPU work queue after the render encoder's state is emitted.
   * @param {number} indexCountPerInstance Indices each instance reads.
   * @param {number} instanceCount Instances to draw.
   * @param {number} startIndexLocation First index.
   * @param {number} baseVertexLocation Value added to every index.
   * @param {number} startInstanceLocation First instance id.
   * @returns {number} An `ALResult`: whether the draw was recorded.
   */
  DrawIndexedInstanced(
    indexCountPerInstance,
    instanceCount,
    startIndexLocation = 0,
    baseVertexLocation = 0,
    startInstanceLocation = 0
  )
  {
    return this._DrawIndexedInstanced(
      indexCountPerInstance,
      instanceCount,
      startIndexLocation,
      baseVertexLocation,
      startInstanceLocation,
      Math.trunc(indexCountPerInstance * instanceCount / 3)
    );
  }

  /**
   * The indexed draw DrawIndexedInstanced and DrawIndexedPrimitive make. It
   * counts the draw once the state is set, as DX12 does (cpp:620-627), with the
   * primitives its caller counts.
   *
   * @param {number} indexCountPerInstance Indices each instance reads.
   * @param {number} instanceCount Instances to draw.
   * @param {number} startIndexLocation First index.
   * @param {number} baseVertexLocation Value added to every index.
   * @param {number} startInstanceLocation First instance id.
   * @param {number} primitives The primitives the caller's Carbon method counts.
   * @returns {number} An `ALResult`: whether the draw was recorded.
   */
  _DrawIndexedInstanced(indexCountPerInstance, instanceCount, startIndexLocation, baseVertexLocation, startInstanceLocation, primitives)
  {
    if (!this._indexBuffer) return ALResult.E_FAIL;
    if (!this._shaderProgram) return ALResult.E_FAIL;

    // Metal (`MetalWorkQueue.mm:2922-2944`): `GetRenderEncoder()` FIRST, then
    // `if( EmitRenderEncoderState() ) { [renderEncoder drawIndexed...] }`. The
    // pass opens whether or not the draw can proceed. DX12 is
    // `CR_RETURN_HR( SetAllState() )` at the top of the verb.
    this._workQueue.GetRenderEncoder();

    if (!this.EmitRenderEncoderState(true)) return ALResult.E_FAIL;

    g_ccpStatistics_primitiveCount.Add(primitives);
    g_ccpStatistics_vertexCount.Add(indexCountPerInstance * instanceCount);
    g_ccpStatistics_sceneDrawcallCount.Inc();

    this._workQueue.DrawIndexedPrimitives(
      indexCountPerInstance,
      instanceCount,
      startIndexLocation,
      baseVertexLocation,
      startInstanceLocation
    );
    this._drawnBatchCount += 1;

    return ALResult.S_OK;
  }

  /**
   * Draws the bound geometry, non-indexed.
   *
   * @adapted the draw is recorded on the WebGPU work queue after the render encoder's state is emitted.
   * @param {number} vertexCountPerInstance Vertices each instance reads.
   * @param {number} instanceCount Instances to draw.
   * @param {number} startVertexLocation First vertex.
   * @param {number} startInstanceLocation First instance id.
   * @returns {number} An `ALResult`: whether the draw was recorded.
   */
  DrawInstanced(vertexCountPerInstance, instanceCount, startVertexLocation = 0, startInstanceLocation = 0)
  {
    return this._DrawInstanced(
      vertexCountPerInstance,
      instanceCount,
      startVertexLocation,
      startInstanceLocation,
      Math.trunc(vertexCountPerInstance * instanceCount / 3)
    );
  }

  /**
   * The non-indexed draw DrawInstanced and DrawPrimitive make, counted as
   * `_DrawIndexedInstanced` counts (DX12 cpp:640-645).
   *
   * @param {number} vertexCountPerInstance Vertices each instance reads.
   * @param {number} instanceCount Instances to draw.
   * @param {number} startVertexLocation First vertex.
   * @param {number} startInstanceLocation First instance id.
   * @param {number} primitives The primitives the caller's Carbon method counts.
   * @returns {number} An `ALResult`: whether the draw was recorded.
   */
  _DrawInstanced(vertexCountPerInstance, instanceCount, startVertexLocation, startInstanceLocation, primitives)
  {
    if (!this._shaderProgram) return ALResult.E_FAIL;

    this._workQueue.GetRenderEncoder();

    if (!this.EmitRenderEncoderState(false)) return ALResult.E_FAIL;

    g_ccpStatistics_primitiveCount.Add(primitives);
    g_ccpStatistics_vertexCount.Add(vertexCountPerInstance * instanceCount);
    g_ccpStatistics_sceneDrawcallCount.Inc();

    this._workQueue.DrawPrimitives(
      vertexCountPerInstance,
      instanceCount,
      startVertexLocation,
      startInstanceLocation
    );
    this._drawnBatchCount += 1;

    return ALResult.S_OK;
  }

  /**
   * Draws a primitive COUNT, converting it to vertices first.
   *
   * @adapted the draw is recorded on the WebGPU work queue after the render encoder's state is emitted.
   * @param {number} numVertices Vertices the index range spans.
   * @param {number} startIndex First index.
   * @param {number} primitiveCount Primitives to draw.
   * @param {number} [minimumIndex] Lowest index present.
   * @returns {number} An `ALResult`: whether the draw was recorded.
   */
  DrawIndexedPrimitive(numVertices, startIndex, primitiveCount, minimumIndex = 0)
  {
    // DX12 cpp:569-573.
    return this._DrawIndexedInstanced(this.ComputeVertexCount(primitiveCount), 1, startIndex, minimumIndex, 0, primitiveCount);
  }

  /**
   * Draws a primitive count, non-indexed.
   *
   * @adapted the draw is recorded on the WebGPU work queue after the render encoder's state is emitted.
   * @param {number} startVertex First vertex.
   * @param {number} primitiveCount Primitives to draw.
   * @returns {number} An `ALResult`: whether the draw was recorded.
   */
  DrawPrimitive(startVertex, primitiveCount)
  {
    // DX12 cpp:584-588.
    return this._DrawInstanced(this.ComputeVertexCount(primitiveCount), 1, startVertex, 0, primitiveCount);
  }

  /**
   * Draws non-indexed straight from caller memory, with no buffer bound.
   *
   * Carbon does not draw this itself either: every backend hands it to
   * `Tr2DrawUPHelper` (Metal at `Tr2RenderContextMetal.mm:558-571`, DX12 at
   * `Tr2RenderContextDx12.cpp:1219-1224`), which stages the caller's vertices
   * into a ring of scratch buffers and issues an ordinary draw. WebGPU cannot
   * read caller memory either - every vertex must reach a `GPUBuffer` first -
   * so the helper IS the implementation rather than a detail of it, and the
   * port is shared rather than written again here.
   *
   * @adapted
   * @param {number} primitiveCount Primitives to draw.
   * @param {ArrayBufferView} vertexStreamZeroData The vertices.
   * @param {number} vertexStreamZeroStride Bytes per vertex.
   * @returns {number} An `ALResult`: whether the draw was encoded.
   */
  DrawPrimitiveUP(primitiveCount, vertexStreamZeroData, vertexStreamZeroStride)
  {
    return this._drawUP.DrawPrimitiveUP(
      this._topology,
      primitiveCount,
      vertexStreamZeroData,
      vertexStreamZeroStride,
      this,
      CjsWebgpuRenderContextAL.GetPrimaryRenderContext()
    );
  }

  /**
   * Draws indexed straight from caller memory.
   *
   * The same helper, staging indices as well as vertices. Carbon has an
   * overload per index width; the width is read off the array here instead.
   *
   * @adapted
   * @param {number} numVertices Vertices the index data spans.
   * @param {number} primitiveCount Primitives to draw.
   * @param {Uint16Array|Uint32Array} indexData The indices.
   * @param {ArrayBufferView} vertexStreamZeroData The vertices.
   * @param {number} vertexStreamZeroStride Bytes per vertex.
   * @returns {number} An `ALResult`: whether the draw was encoded.
   */
  DrawIndexedPrimitiveUP(numVertices, primitiveCount, indexData, vertexStreamZeroData, vertexStreamZeroStride)
  {
    return this._drawUP.DrawIndexedPrimitiveUP(
      this._topology,
      numVertices,
      primitiveCount,
      indexData,
      vertexStreamZeroData,
      vertexStreamZeroStride,
      this,
      CjsWebgpuRenderContextAL.GetPrimaryRenderContext()
    );
  }

  /**
   * How many vertices a primitive count describes at the bound topology.
   *
   * @implemented
   * @param {number} primitiveCount Primitives.
   * @returns {number} Vertices.
   */
  ComputeVertexCount(primitiveCount)
  {
    return VERTICES_PER_PRIMITIVE[this._topology](primitiveCount);
  }

  /**
   * What a following draw would bind, for a caller that must encode it.
   *
   * @returns {object} A copy of the bound state.
   */
  GetBoundState()
  {
    return {
      topology: this._topology,
      indexBuffer: this._indexBuffer,
      indexStride: this._indexStride,
      streams: this._streams.map(stream => (stream ? { ...stream } : stream)),
      vertexLayout: this._vertexLayout,
      shaderProgram: this._shaderProgram
    };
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
// Donor: metal/Tr2RenderContextMetal.mm and Tr2PrimaryRenderContextMetal.mm, with stub/Tr2RenderContextStub.cpp where Metal does platform work WebGPU has no counterpart for (bindless resources, acceleration structures, upscaling, GPU state markers: the stub answers are the ones used). Implemented: Metal's (or the stub's) bodies, including the render-target and depth-stencil stacks and the frame numbers. NotSupported: DispatchRays (WebGPU has no ray tracing). Adapted: everything that drives the WebGPU command encoder or the raster pipeline state, the one place WebGPU departs from Carbon's AL, as it needs a raster pipeline state (program, vertex layout, render states and attachment formats) built before the draw (SetRenderStates, SetRenderState, SetTopology, SetStreamSource, SetIndices__Stride, the draws, which also record no CCP_STATS counters), device loss and recreation (CreateDevice, IsValid), the canvas back buffer (SetPresentParameters, GetDefaultBackBuffer, GetBackBufferFormat, Present), BeginScene/EndScene (command encoder creation and submit, the bind-group sweep), the out-parameter getters, and the markers (WebGPU has debug markers where Metal's AddGpuMarker is empty).
meta.define({
  name: "CjsWebgpuRenderContextAL",
  inherit: [ Tr2RenderContextAL ]
})(CjsWebgpuRenderContextAL);

// A call, as the define above is. At 0 no frame would ever start, so the values begin at 1.
registerSetting(CjsWebgpuRenderContextAL, "maxFramesInFlight", {
  name: "webgpuMaxFramesInFlight",
  category: SettingCategory.DEVICE,
  backend: SettingBackend.WEBGPU,
  values: [ 1, 2, 3, 4 ]
}, false);
