import { Tr2BufferAL } from "../Tr2BufferAL/index.js";
import { Tr2TextureAL } from "../Tr2TextureAL/index.js";
import { Tr2ConstantBufferAL, Tr2ConstantUsageAL } from "../Tr2ConstantBufferAL/index.js";
import { Tr2SamplerStateAL } from "../Tr2SamplerStateAL/index.js";
import { Tr2FenceAL } from "../Tr2FenceAL/index.js";
import { Tr2VertexLayoutAL } from "../Tr2VertexLayoutAL/index.js";
import { Tr2ShaderAL } from "../Tr2ShaderAL/index.js";
import { Tr2ShaderProgramAL } from "../Tr2ShaderProgramAL/index.js";
import { Tr2SwapChainAL } from "../Tr2SwapChainAL/index.js";
import { Tr2GpuTimerAL } from "../Tr2GpuTimerAL/index.js";
import { Tr2OcclusionQueryAL } from "../Tr2OcclusionQueryAL/index.js";
import { Tr2PipelineStatsQueryAL } from "../Tr2PipelineStatsQueryAL/index.js";
import { Tr2GpuTimerALWebgl2 } from "./Tr2GpuTimerALWebgl2.js";
import { Tr2OcclusionQueryALWebgl2 } from "./Tr2OcclusionQueryALWebgl2.js";
import { Tr2PipelineStatsQueryALWebgl2 } from "./Tr2PipelineStatsQueryALWebgl2.js";
// Source: trinity/trinityal/dx11/Tr2RenderContextDx11.h
// Source: trinity/trinityal/dx11/Tr2RenderContextDx11.cpp
// Source: trinity/trinityal/dx11/Tr2PrimaryRenderContextDx11.h
// Source: trinity/trinityal/dx11/Tr2PrimaryRenderContextDx11.cpp
//
// The WebGL2 render context: dx11's `Tr2RenderContextAL` and
// `Tr2PrimaryRenderContextAL` as one class, answering the interface the stub
// context defines (`stub/Tr2RenderContextALStub`), which the contract lint
// holds every backend to. Where that interface departs from Carbon's signatures
// - booleans for most verbs, a `Tr2RenderStateSetup` for render states, an
// options record for `Clear` - it is the stub's departure, argued there.
//
// THE BACK BUFFER IS A TEXTURE. dx11 attaches a `Tr2TextureAL` to the swap
// chain's buffer (`Tr2PrimaryRenderContextDx11.cpp:510-552`) and binds it with
// any depth buffer. WebGL2's own drawing buffer cannot share a framebuffer with
// a texture depth buffer, so the back buffer here is an ordinary render-target
// texture, created by `SetPresentParameters` as the stub creates its own, and
// `EndScene` copies it to the canvas before the browser presents it.
//
// EVERY TARGET IS STORED TOP-DOWN, AS D3D STORES IT. The GLSL emitter's
// `clipYFlip` profile negates clip-space Y when its `ssyf` uniform says so, so
// row 0 of every render target is the top row, as in D3D. Viewports and
// scissor rectangles therefore carry D3D's coordinates unchanged, and the one
// flip happens in `EndScene`'s copy to the canvas, whose row 0 is the bottom.
//
// ONE FRAMEBUFFER. dx11 binds render-target and depth-stencil views
// (`SetRtDsToDevice`, `Tr2RenderContextDx11.cpp:1305-1390`); WebGL2 attaches
// the same subresources to one framebuffer object, re-attached when a binding
// changes.
//
// ONE CLASS FOR TWO. dx11's `Tr2PrimaryRenderContextAL` derives from
// `Tr2RenderContextAL` and adds the device, the back buffer, `Present`, caps,
// frame numbers and upscaling. The stub merges them, and the contract lint
// holds every backend to the stub's class, so this merges them too; the
// primary context's donor-coverage finding is recorded for that reason.
//
// BOUND AT THE DRAW. dx11 binds a program, a constant buffer or a resource
// set on the device as it is set. A WebGL2 uniform, texture unit and vertex
// attribute belong to the bound program, so the setters record and each draw
// applies them after dx11's own state application (`ApplyShadowRenderStates`).
//
// KNOWN GAPS: sRGB writes (`RS_SRGBWRITEENABLE`) change nothing, since a
// target renders in its own format; wireframe and point fill refuse the draw;
// indirect draws and indirect dispatches refuse; a dispatch runs only a
// compute stage the translator lowered to a fragment pass (`RunComputeShader`);
// the coverage-discard mode is kept but no shader reads it yet.

import { meta } from "#schema";
import { BeClasses } from "#exposure/registry";
import { Tr2RenderContextAL } from "../Tr2RenderContextAL.js";
import { CompareFunc, CullMode, FillMode, HasFlag, PixelFormat, RenderState, ShaderType, TextureType, Topology, Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { dwordToFloat } from "#math/num";
import { ALResult, Failed } from "../ALResult.js";
import { Tr2DrawUPHelper } from "../Tr2DrawUPHelper.js";
import { BitmapDimensions as Tr2BitmapDimensions } from "#imageio";
import { Tr2ResourceBindingsWebgl2 } from "./Tr2ResourceBindingsWebgl2.js";
import { SamplerDescriptionKey } from "../Tr2HalHelperStructures/Tr2SamplerDescription.js";
import { Tr2MsaaDesc } from "../Tr2HalHelperStructures/Tr2MsaaDesc.js";
import { Tr2BufferALWebgl2 } from "./Tr2BufferALWebgl2.js";
import { Tr2CapsALWebgl2, Tr2Webgl2PlatformCaps } from "./Tr2CapsALWebgl2.js";
import { Tr2ConstantBufferALWebgl2 } from "./Tr2ConstantBufferALWebgl2.js";
import { Tr2FenceALWebgl2 } from "./Tr2FenceALWebgl2.js";
import { Tr2SamplerStateALWebgl2 } from "./Tr2SamplerStateALWebgl2.js";
import { Tr2ShaderALWebgl2 } from "./Tr2ShaderALWebgl2.js";
import { Tr2ShaderProgramALWebgl2 } from "./Tr2ShaderProgramALWebgl2.js";
import { Tr2TextureALWebgl2 } from "./Tr2TextureALWebgl2.js";
import { Tr2VertexLayoutALWebgl2 } from "./Tr2VertexLayoutALWebgl2.js";
import { g_ccpStatistics_primitiveCount, g_ccpStatistics_sceneDrawcallCount, g_ccpStatistics_vertexCount } from "../Tr2RenderContextAL.js";

/** dx11's `MAX_RENDER_TARGET` (`Tr2RenderContextDx11.h:294`). */
const MAX_RENDER_TARGET = 8;

/** `D3D11_CULL_MODE` and `D3D11_FILL_MODE` values the emulated rasterizer holds. */
const CULL_NONE = 1;
const CULL_FRONT = 2;
const CULL_BACK = 3;
const FILL_SOLID = 3;

/** dx11's default blend description (`Tr2RenderContextDx11.cpp:41-50`), as D3D11 values. */
const DEFAULT_BLEND = Object.freeze({
  blendEnable: false, srcBlend: 2, destBlend: 1, blendOp: 1,
  srcBlendAlpha: 2, destBlendAlpha: 1, blendOpAlpha: 1, writeMask: 0xf, separateAlpha: false
});

/** dx11's default depth-stencil description (`:53-69`). */
const DEFAULT_DEPTH_STENCIL = Object.freeze({
  depthEnable: true, depthWrite: true, depthFunc: CompareFunc.CMP_LESS, stencilEnable: false,
  stencilMask: 0xff, stencilRef: 0, stencilFail: 1, stencilDepthFail: 1, stencilPass: 1, stencilFunc: CompareFunc.CMP_ALWAYS
});

/** dx11's default rasterizer description (`:71-82`). */
const DEFAULT_RASTERIZER = Object.freeze({
  fillMode: FILL_SOLID, cullMode: CULL_BACK, depthBias: 0, slopeScaledDepthBias: 0, depthClipEnable: true
});

/** Carbon's `SetInvertedDepthTest` table (`Tr2EffectStateManager.cpp:834-850`), by `ZFUNC` value. */
const INVERTED_DEPTH_TEST = Object.freeze([
  0, CompareFunc.CMP_NEVER, CompareFunc.CMP_GREATER, CompareFunc.CMP_EQUAL, CompareFunc.CMP_GREATEREQUAL,
  CompareFunc.CMP_LESS, CompareFunc.CMP_NOTEQUAL, CompareFunc.CMP_LESSEQUAL, CompareFunc.CMP_ALWAYS
]);

/** Carbon's `SetInvertedCullMode` table (`:815-826`), by `CULLMODE` value. */
const INVERTED_CULL_MODE = Object.freeze([ 0, CullMode.CULLMODE_NONE, CullMode.CULLMODE_CCW, CullMode.CULLMODE_CW ]);

/** Carbon's `SetWireframeRendering` table (`:800-812`), by `FILLMODE` value. */
const WIREFRAME_FILL_MODE = Object.freeze([ 0, FillMode.FM_POINT, FillMode.FM_WIREFRAME, FillMode.FM_WIREFRAME ]);

/**
 * dx11's alpha factor for a colour factor when separate alpha blending is off
 * (`Tr2RenderStateEmulationDx11.cpp` `GetBlendState`), indexed by D3D11_BLEND
 * value and copied as it is. BUG, reproduced (CE-48 in the Carbon known-defects
 * docket): the table is two entries short of D3D11's numbering from
 * `BLEND_FACTOR` (14) on, so 14 and 15 remap to the second-source alphas
 * rather than to themselves, and 18 and 19 read past its end. The past-the-end
 * reads are undefined behaviour and cannot be reproduced; here they come back
 * undefined, which `ApplyBlendState` refuses.
 */
const ALPHA_BLEND_REMAP = Object.freeze([ 1, 1, 2, 5, 6, 5, 6, 7, 8, 7, 8, 11, 14, 15, 18, 19, 18, 19 ]);

/** dx11's `CB_SLOT_COUNT` (`Tr2RenderContextDx11.h:276`): constant-buffer registers per stage. */
const CB_SLOT_COUNT = 16;

/** The GLSL emitter's clip-space flip uniform (`clipYFlip`, `DxbcGlslEmitter.js`). */
const CLIP_Y_FLIP_UNIFORM = "ssyf";

/** Whether the first `size` bytes of two arrays match. */
function BytesEqual(a, b, size)
{
  for (let i = 0; i < size; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** The scratch PaddedFloats fills; grown to the largest constant block and kept. */
let paddedScratch = new Float32Array(256); // alloc: one scratch, grown only for a larger block

/** The bytes of paddedScratch, for the unaligned copy. */
let paddedScratchBytes = new Uint8Array(paddedScratch.buffer);

/**
 * `floats` floats read from `bytes`, the first `available` of them present, the rest zero, in a scratch array the
 * next call overwrites.
 */
function PaddedFloats(bytes, available, floats)
{
  if (paddedScratch.length < floats)
  {
    paddedScratch = new Float32Array(floats); // alloc: the scratch grows to the largest block once
    paddedScratchBytes = new Uint8Array(paddedScratch.buffer);
  }
  const byteCount = available * 4;
  for (let i = 0; i < byteCount; i++) paddedScratchBytes[i] = bytes[i];
  for (let i = available; i < floats; i++) paddedScratch[i] = 0;
  return paddedScratch;
}

/** A whole-buffer float view of each mirror's ArrayBuffer, made once, for aligned reads in place. */
const mirrorFloatViews = new WeakMap();

/**
 * The float view of a buffer, made the first time the buffer is read.
 *
 * @param {ArrayBuffer} buffer The mirror's buffer.
 * @returns {Float32Array} A view over the whole buffer.
 */
function MirrorFloats(buffer)
{
  let view = mirrorFloatViews.get(buffer);
  if (view === undefined)
  {
    view = new Float32Array(buffer, 0, buffer.byteLength >>> 2); // alloc: one view per mirror buffer
    mirrorFloatViews.set(buffer, view);
  }
  return view;
}

/** The comparison, blend-operation and stencil-operation tables of each GL context, made once. */
const glTables = new WeakMap();

/**
 * The value tables for one context.
 *
 * @param {WebGL2RenderingContext} gl The context.
 * @returns {{comparison: number[], blendOperation: Array<number|null>, stencilOperation: number[]}} The tables.
 */
function TablesOf(gl)
{
  let tables = glTables.get(gl);
  if (tables === undefined)
  {
    tables = {
      comparison: [ gl.NEVER, gl.NEVER, gl.LESS, gl.EQUAL, gl.LEQUAL, gl.GREATER, gl.NOTEQUAL, gl.GEQUAL, gl.ALWAYS ],
      blendOperation: [ null, gl.FUNC_ADD, gl.FUNC_SUBTRACT, gl.FUNC_REVERSE_SUBTRACT, gl.MIN, gl.MAX ],
      stencilOperation: [ gl.KEEP, gl.KEEP, gl.ZERO, gl.REPLACE, gl.INCR, gl.DECR, gl.INVERT, gl.INCR_WRAP, gl.DECR_WRAP ]
    };
    glTables.set(gl, tables);
  }
  return tables;
}

/** A `D3D11_COMPARISON_FUNC` as WebGL2's. */
function ComparisonOf(gl, value)
{
  return TablesOf(gl).comparison[value] ?? gl.ALWAYS;
}

/** A `D3D11_BLEND_OP` as WebGL2's, or null for none. */
function BlendOperationOf(gl, value)
{
  return TablesOf(gl).blendOperation[value] ?? null;
}

/** A `D3D11_STENCIL_OP` as WebGL2's. */
function StencilOperationOf(gl, value)
{
  return TablesOf(gl).stencilOperation[value] ?? gl.KEEP;
}

/**
 * The process-wide primary render context, as the stub and the WebGPU
 * context keep it: a module-level binding reached through the three statics.
 */
let primaryRenderContext = null;

/** The attribute locations the flag arrays cover; WebGL2 guarantees 16 and devices offer at most 32. */
const MAX_ATTRIBUTE_LOCATIONS = 32;

/**
 * A packed ARGB clear colour as four floats, in dx11's order
 * (`Tr2RenderContextDx11.cpp:1271-1277`). A four-float colour is taken as
 * r, g, b, a, as the WebGPU context takes it.
 */
function ClearColor(value)
{
  if (typeof value === "number")
  {
    const f = 1 / 255;
    return [ f * ((value >>> 16) & 0xff), f * ((value >>> 8) & 0xff), f * (value & 0xff), f * ((value >>> 24) & 0xff) ];
  }

  if (value && value.length >= 4) return [ value[0], value[1], value[2], value[3] ];

  return [ 0, 0, 0, 0 ];
}

/**
 * A render context on a WebGL2 device.
 *
 * Carbon: Tr2RenderContextAL (trinity/trinityal/dx11/Tr2RenderContextDx11.h:56)
 */
export class Tr2RenderContextALWebgl2 extends Tr2RenderContextAL
{
  /**
   * The shader stages this backend runs, a bit per stage: `SHADER_TYPE_MASK`.
   * Vertex and pixel: a compute stage runs only where the translator lowered it
   * to a fragment pass (`RunComputeShader`), so compute is not advertised.
   */
  static SHADER_TYPE_MASK = (1 << 0) | (1 << 1);

  /** The WebGL2 context. */
  _gl = null;

  /** Whether `CreateDevice` succeeded. */
  _isValid = false;

  /** m_caps */
  _caps = null;

  /** m_defaultBackBuffer; see the head comment. */
  _defaultBackBuffer = new Tr2TextureAL();

  /** m_presentParameters, kept under Carbon's misspelt accessor. */
  _presentParameters = null;

  /** m_boundRenderTarget[MAX_RENDER_TARGET]: `{ texture, slice }`. */
  _boundRenderTargets = Array.from({ length: MAX_RENDER_TARGET }, () => ({ texture: null, slice: 0 }));

  /** m_renderTargetHighWaterMark */
  _renderTargetHighWaterMark = 0;

  /** m_boundDepthStencil */
  _depthStencil = null;

  /** m_stackRT[MAX_RENDER_TARGET] */
  _renderTargetStacks = Array.from({ length: MAX_RENDER_TARGET }, () => []);

  /** m_stackDS */
  _depthStencilStack = [];

  /** The viewport last set, as `Tr2Viewport`: `{ x, y, width, height, minZ, maxZ }`. */
  _viewport = null;

  /** m_useReadOnlyDepthView */
  _readOnlyDepth = false;

  /** The framebuffer every binding is attached to; see the head comment. */
  _framebuffer = null;

  /** Scratch read and draw framebuffers a dispatch copies the UAVs it reads back through, made on first use. */
  _uavCopyFramebuffers = null;

  /** The framebuffer `Present` reads the back buffer through. */
  _presentFramebuffer = null;

  /** The uniform buffer bones are copied into, shared by every program. */
  _boneBlockBuffer = null;

  /** Its size in bytes. */
  _boneBlockByteLength = 0;

  /** The palette it holds this frame, or null. */
  _boneBlockUploaded = null;

  /** The current object's palette, or null. */
  _boneTransforms = null;

  /** How many bones that palette holds. */
  _boneCount = 0;

  /** What `_framebuffer` has attached now, so a change detaches the stale points. */
  _attached = new Map();

  /** @adapted Reused WebGL2 draw-buffer selection, independent of retained attachments. */
  _drawBuffers = [];

  /** m_allRenderStates: the last value each state was set to, 0xffffffff for unknown. */
  _allRenderStates = null;

  /** m_renderStateEmulation.m_currentBlend.RenderTarget[0], with m_separateAlphaBlendEnabled. */
  _blend = null;

  /** m_renderStateEmulation.m_currentDepthStencil, with m_currentStencilRef. */
  _depthStencilState = null;

  /** m_renderStateEmulation.m_currentRasterizer */
  _rasterizer = null;

  /** m_dirtyFlag: which emulated states the next draw sets. */
  _dirty = null;

  /** RS_SRGBWRITEENABLE as last set; see `SetRenderStatesImpl`. */
  _srgbWrite = false;

  /** m_isDepthReadOnly: the read-only flag the targets were last bound with. */
  _isDepthReadOnly = false;

  /** The depth implementation the sampled copy is current for, this read-only span. */
  _depthCopySource = null;

  /** Scratch read and draw framebuffers for that copy. */
  _depthCopyFramebuffers = null;

  /**
   * The 1x1 RGBA32UI texture of zeros a packed local-light unit with no light
   * buffers binds, or null until the first such draw.
   * @adapted WebGL2 has no null texture binding; Carbon's unbound SRV reads zeros.
   * @type {WebGLTexture|null}
   */
  _dummyPackedLocalLightsTexture = null;

  /** m_recodingFrame (sic) */
  _recordingFrame = 1;

  /** m_renderedFrame */
  _renderedFrame = 0;

  /** m_frameFences: `{ sync, recordedFrame }`. */
  _frameFences = [];

  /** Carbon's `Tr2SamplerStateALFactory`, keyed on the description. */
  _samplerStates = new Map();

  // State the verbs of later work bind. Stored now, as the stub stores it.

  /** The primitive topology set by SetTopology. */
  _topology = Topology.TOP_INVALID;

  /** The bound vertex layout's backend implementation, or null. */
  _vertexLayout = null;

  /** The bound vertex streams by slot: the WebGL buffer, its offset and stride. */
  _streams = [];

  /** The bound index buffer's WebGL buffer, or null. */
  _indexBuffer = null;

  /** The bound index buffer's stride in bytes: 2 or 4. */
  _indexStride = 0;

  /** The bound shader program's backend object, or null. */
  _shaderProgram = null;

  /** Programs awaiting parallel linking after a batch probe. */
  _pendingPrograms = new Set();

  /**
   * @adapted WebGL2 readiness is the bound program's nonblocking link poll.
   * @returns {boolean} Whether a batch can use this program.
   */
  IsPipelineStateLoaded()
  {
    const program = this._shaderProgram;
    if (!program || !program.IsValid()) return false;
    if (program.IsGood())
    {
      this._pendingPrograms.delete(program);
      return true;
    }
    this._pendingPrograms.add(program);
    return false;
  }

  /** @returns {number} Outstanding batch links, including programs no longer bound. */
  GetPendingPipelineCount()
  {
    for (const program of this._pendingPrograms)
    {
      if (!program.IsValid() || program.IsGood()) this._pendingPrograms.delete(program);
    }
    return this._pendingPrograms.size;
  }

  /** Direct bindings for the currently selected shader program. */
  _resourceBindings = new Tr2ResourceBindingsWebgl2();

  /** The render-state setup set last, read back by GetRenderState. */
  _renderStateSetup = null;

  /** Per (stage, register): `{ buffer, shared }`, what `SetConstants` bound. */
  _constantSlots = [];

  /** m_sharedConstantBuffers: per (stage, register), the copy a ONE_SHOT bind lands in. */
  _sharedConstantBuffers = [];

  /** The `WebGLProgram` last put in use. */
  _currentProgram = null;

  /** Each program's `ssyf` location, or null where it has none. */
  _clipFlipLocations = new WeakMap();

  /** Attribute locations the last draw enabled, as flags by location. */
  _enabledAttributes = new Uint8Array(MAX_ATTRIBUTE_LOCATIONS);

  /** The flags the next draw fills; swapped with _enabledAttributes after it. */
  _usedAttributes = new Uint8Array(MAX_ATTRIBUTE_LOCATIONS);

  /** The flat state pairs SetRenderStates resolves, kept across calls. */
  _statePairs = [];

  /** m_drawUP */
  _drawUP = new Tr2DrawUPHelper();

  /** Draws that reached the device. */
  _drawCount = 0;

  /** The render-state overrides set with the setup, read back by GetRenderState. */
  _renderStateOverrides = null;

  /**
   * @param {object} [composition] The device half; omit for a context with no device.
   * @param {WebGL2RenderingContext} [composition.gl] The WebGL2 context to draw through.
   */
  constructor({ gl = null } = {})
  {
    super();
    this._gl = gl;
    this._ResetRenderStates();
    primaryRenderContext = this;
  }

  /**
   * The WebGL2 context every resource reaches its device through.
   *
   * @returns {WebGL2RenderingContext|null} The context.
   */
  GetWebgl2()
  {
    return this._gl;
  }

  /**
   * Records the primary render context (`Tr2RenderContextDx11.cpp:801-804`).
   *
   * @implemented
   * @param {object|null} renderContext The context to make primary.
   */
  static SetPrimaryRenderContext(renderContext)
  {
    primaryRenderContext = renderContext;
  }

  /**
   * The primary render context, which must exist (`:809-813`, an assert).
   *
   * @implemented
   * @returns {object} The primary context.
   */
  static GetPrimaryRenderContext()
  {
    if (primaryRenderContext === null) throw new Error("Tr2RenderContextALWebgl2: there is no primary render context");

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
   * Brings the device up (`Tr2PrimaryRenderContextDx11.cpp:124-441`). The
   * WebGL2 context already exists, made by whoever owns the canvas; this checks
   * it and applies the present parameters, validity first, because creating
   * the back buffer asks this context whether it is valid.
   *
   * @adapted
   * @param {object} [presentParameters] `{ mode: { width, height } }`.
   * @returns {number} An `ALResult` value.
   */
  CreateDevice(presentParameters = null)
  {
    const gl = this._gl;
    if (!gl || gl.isContextLost()) return ALResult.E_FAIL;

    this._framebuffer = gl.createFramebuffer();
    this._presentFramebuffer = gl.createFramebuffer();
    this._caps = new Tr2CapsALWebgl2(gl);
    this._isValid = true;

    // CreateDevice takes no adapter here; a page has the one, adapter 0.
    return presentParameters ? this.SetPresentParameters(0, presentParameters) : ALResult.S_OK;
  }

  /**
   * Whether a device was created and is still usable.
   *
   * @adapted The browser can lose a WebGL2 context at any time, so validity also asks isContextLost.
   * @returns {boolean} The flag.
   */
  IsValid()
  {
    return this._isValid && !this._gl.isContextLost();
  }

  /**
   * What this backend can do.
   *
   * @implemented
   * @returns {Tr2CapsALWebgl2} The capabilities.
   */
  GetCaps()
  {
    if (!this._caps) this._caps = new Tr2CapsALWebgl2(this._gl);
    return this._caps;
  }

  // THE FACTORIES. Carbon's AL types are compile-time typedefs; we ship every
  // backend at once, so the context that knows its backend makes them. Each is
  // the stub's factory with this backend's class.

  /**
   * Creates a buffer.
   *
   * @param {object} description A `Tr2BufferDescriptionAL`.
   * @param {ArrayBufferView|null} [initialData] Initial contents.
   * @param {boolean} [implementationOnly=false] When true, returns `{ result, implementation }` with this backend's implementation, for a `Tr2BufferAL` handle to own; otherwise a created `Tr2BufferAL`.
   * @returns {Tr2BufferAL|object|null} The created buffer, or null when Create refused; with `implementationOnly`, `{ result, implementation }`.
   */
  CreateBuffer(description, initialData = null, implementationOnly = false)
  {
    if (implementationOnly)
    {
      const implementation = new Tr2BufferALWebgl2();
      const result = implementation.Create(description, initialData, this);
      if (Failed(result)) implementation.Destroy();
      return { result, implementation };
    }
    const value = new Tr2BufferAL();
    return Failed(value.Create(description, initialData, this)) ? null : value;
  }

  /**
   * Creates a constant buffer; with `implementationOnly`, this backend's
   * implementation and its result, for the `Tr2ConstantBufferAL` handle to own.
   *
   * The handle's `Create` asks here because this is where Carbon's platform
   * include resolves (`Tr2ConstantBufferAL.cpp:6`), so the handle's size
   * ceiling (`Tr2ConstantBufferAL.cpp:30-34`) is applied here against this
   * backend's `MAX_CONSTANT_BUFFER_SIZE` (`Tr2Webgl2PlatformCaps`, WebGL2's
   * guaranteed uniform-block size). Without `implementationOnly` it returns a
   * created handle - an empty one for no size - for probes and tests.
   *
   * @param {number} [size] Bytes; zero returns an empty, invalid handle.
   * @param {number} [usage] A `Tr2ConstantUsageAL`.
   * @param {ArrayBufferView|null} [initialData] Initial contents.
   * @param {boolean} [implementationOnly] Whether the handle is asking.
   * @returns {object|null} `{ result, implementation }`, a handle, or null when a sized Create refused.
   */
  CreateConstantBuffer(size = 0, usage = Tr2ConstantUsageAL.REUSABLE, initialData = null, implementationOnly = false)
  {
    if (implementationOnly)
    {
      if (size > Tr2Webgl2PlatformCaps.MAX_CONSTANT_BUFFER_SIZE) return { result: ALResult.E_INVALIDARG, implementation: null };

      const implementation = new Tr2ConstantBufferALWebgl2();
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

    const implementation = new Tr2FenceALWebgl2();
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

    const implementation = new Tr2GpuTimerALWebgl2();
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

    const implementation = new Tr2OcclusionQueryALWebgl2();
    const result = implementation.Create(this);
    if (Failed(result)) implementation.Destroy();
    return { result, implementation };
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

    const implementation = new Tr2PipelineStatsQueryALWebgl2();
    const result = implementation.Create(this);
    if (Failed(result)) implementation.Destroy();
    return { result, implementation };
  }

  /**
   * Creates a texture.
   *
   * @param {object} desc A `Tr2BitmapDimensions`.
   * @param {object} options `{ gpuUsage, cpuUsage, msaa, initialData }`.
   * @param {boolean} [implementationOnly=false] When true, returns `{ result, implementation }` with this backend's implementation, for a `Tr2TextureAL` handle to own; otherwise a created `Tr2TextureAL`.
   * @returns {Tr2TextureAL|object|null} The created texture, or null when Create refused; with `implementationOnly`, `{ result, implementation }`.
   */
  CreateTexture(desc, options, implementationOnly = false)
  {
    const { gpuUsage = Tr2GpuUsage.NONE, cpuUsage = Tr2CpuUsage.NONE, msaa = new Tr2MsaaDesc(), initialData = null } = options ?? {};
    if (implementationOnly)
    {
      const implementation = new Tr2TextureALWebgl2();
      const result = implementation.Create(desc, msaa, gpuUsage, cpuUsage, initialData, this);
      if (Failed(result)) implementation.Destroy();
      return { result, implementation };
    }
    const value = new Tr2TextureAL();
    return Failed(value.Create(desc, msaa, gpuUsage, cpuUsage, initialData, this)) ? null : value;
  }

  /**
   * Carbon's `Tr2ObjectFactory::Get` on `m_samplerStateFactory`
   * (`Tr2ObjectFactory.h:14-33`, reached from `Tr2SamplerStateAL.cpp:25-28`):
   * one implementation per distinct description, an invalid cached one erased
   * and recreated, a refused create not cached.
   *
   * With `implementationOnly` it returns `{ result, implementation }` for the
   * `Tr2SamplerStateAL` handle; otherwise a new handle sharing it, or null.
   *
   * Adapted: `SamplerDescriptionKey` stands in for Carbon's hash of
   * `Tr2SamplerDescription`; a missing description, which C++ cannot pass, is
   * refused with `E_INVALIDARG`.
   *
   * @param {object} description A `Tr2SamplerDescription`.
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

    const implementation = new Tr2SamplerStateALWebgl2();
    const result = implementation.Create(description, this);
    if (Failed(result)) return { result, implementation: null };

    this._samplerStates.set(key, implementation);
    return { result, implementation };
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

    const implementation = new Tr2VertexLayoutALWebgl2();
    const result = implementation.Create(definition, this);
    if (Failed(result)) implementation.Destroy();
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
   * @param {number} stageType A Carbon `ShaderType`.
   * @param {ArrayBufferView|string} bytecode The stage's bytecode.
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

    const implementation = new Tr2ShaderALWebgl2();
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

    const implementation = new Tr2ShaderProgramALWebgl2();
    const result = implementation.Create(shaders, count, this);
    if (Failed(result)) implementation.Destroy();
    return { result, implementation };
  }

  // THE BACK BUFFER AND PRESENT.

  /**
   * Creates the back buffer at the requested size, binds it to slot zero with
   * no depth-stencil, and sizes the canvas to match
   * (`Tr2PrimaryRenderContextDx11.cpp:443-552`). dx11 resizes the swap
   * chain's buffers and attaches the new one; here the back buffer is created
   * as the stub creates its own, `B8G8R8A8_UNORM` with one mip.
   *
   * @adapted
   * @param {number} _adapter Which adapter; not read, as a page has the one.
   * @param {object} presentParameters `{ mode: { width, height } }`.
   * @returns {number} An `ALResult` value.
   */
  SetPresentParameters(_adapter, presentParameters)
  {
    if (!presentParameters || !presentParameters.mode) return ALResult.E_INVALIDARG;
    if (!this.IsValid()) return ALResult.E_FAIL;

    const { width, height } = presentParameters.mode;
    const canvas = this._gl.canvas;
    if (canvas && (canvas.width !== width || canvas.height !== height))
    {
      canvas.width = width;
      canvas.height = height;
    }

    this._defaultBackBuffer.Destroy();
    this._defaultBackBuffer = new Tr2TextureAL();

    const result = this._defaultBackBuffer.Create__GpuUsage(
      Tr2BitmapDimensions.create__WidthHeightMipCountFormat(width, height, 1, PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM),
      Tr2GpuUsage.RENDER_TARGET,
      this
    );
    if (Failed(result)) return result;

    this._presentParameters = presentParameters;
    this.SetViewport({ x: 0, y: 0, width, height, minZ: 0, maxZ: 1 });
    if (this._depthStencil) this._depthStencil.Destroy();
    this._depthStencil = null;
    this.SetRenderTarget(0, this._defaultBackBuffer);

    return ALResult.S_OK;
  }

  /**
   * The present parameters last applied, under Carbon's misspelt name.
   *
   * @implemented
   * @returns {object|null} The parameters.
   */
  GetPresentParamaters()
  {
    return this._presentParameters;
  }

  /**
   * The default back buffer.
   *
   * @implemented
   * @returns {Tr2TextureALWebgl2} The back buffer, created or not.
   */
  GetDefaultBackBuffer()
  {
    return this._defaultBackBuffer;
  }

  /**
   * The back buffer's pixel format (`Tr2PrimaryRenderContextDx11.cpp:516-519`).
   *
   * @implemented
   * @returns {number} A `PixelFormat` value.
   */
  GetBackBufferFormat()
  {
    return this._defaultBackBuffer.GetFormat();
  }

  /**
   * Whether a texture is the default back buffer (`Tr2RenderContextDx11.cpp:2123-2126`).
   *
   * @implemented
   * @param {object} renderTarget The texture.
   * @returns {boolean} True for the back buffer.
   */
  IsBackBuffer(renderTarget)
  {
    return Boolean(renderTarget && renderTarget.Equals(this._defaultBackBuffer));
  }

  /**
   * Advances the device frame and restores the default target.
   *
   * Carbon: Tr2PrimaryRenderContextAL::Present (trinity/trinityal/dx11/Tr2PrimaryRenderContextDx11.cpp:554-696)
   *
   * @adapted The browser presents after JS returns. EndScene copies the
   *   completed scene to the canvas; this pre-render boundary only puts and
   *   collects frame fences, advances the frame number and restores the target.
   *   Native DX11 also presents its primary swap chain here (:624-632).
   * @adapted No frame timer (dx11's m_frameTimer, :567-574, :703): WebGL2's one TIME_ELAPSED query cannot nest,
   *   so a frame-long timer would make every other GPU timer refuse; Trinity/AL/GpuFrameTime stays 0 here.
   * @returns {number} An ALResult; fails on a lost or destroyed context.
   */
  Present()
  {
    if (!this.IsValid()) return ALResult.E_FAIL;

    this._PutFrameFence();
    this._recordingFrame++;
    this._CollectFrameFences();

    return this.SetRenderTarget(0, this._defaultBackBuffer);
  }

  /**
   * dx11's frame fence put, reusing a collected fence slot (`:598-622`).
   *
   * Replaces the slot's old sync with a new GPU fence and records the frame being recorded on it.
   */
  _PutFrameFence()
  {
    const gl = this._gl;
    let fence = this._frameFences.find(candidate => candidate.recordedFrame === 0);

    if (!fence)
    {
      fence = { sync: null, recordedFrame: 0 };
      this._frameFences.push(fence);
    }

    if (fence.sync) gl.deleteSync(fence.sync);
    fence.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    fence.recordedFrame = this._recordingFrame;
  }

  /**
   * dx11's frame fence collection (`:635-646`): a signalled fence's frame is rendered.
   *
   * Raises the rendered frame to the newest signalled fence's frame and frees that fence's slot.
   */
  _CollectFrameFences()
  {
    const gl = this._gl;

    for (const fence of this._frameFences)
    {
      if (!fence.recordedFrame) continue;
      if (gl.getSyncParameter(fence.sync, gl.SYNC_STATUS) !== gl.SIGNALED) continue;

      this._renderedFrame = Math.max(this._renderedFrame, fence.recordedFrame);
      fence.recordedFrame = 0;
    }
  }

  /**
   * The frame being recorded (`Tr2PrimaryRenderContextDx11.cpp:864-867`).
   *
   * @implemented
   * @returns {number} The frame number.
   */
  GetRecordingFrameNumber()
  {
    return this._recordingFrame;
  }

  /**
   * The last frame the GPU has finished (`:869-872`).
   *
   * @implemented
   * @returns {number} The frame number.
   */
  GetRenderedFrameNumber()
  {
    return this._renderedFrame;
  }

  /**
   * Opens a scene (`Tr2RenderContextDx11.cpp:891-900`): the bound program and
   * its resource bindings are forgotten, so the scene binds its own.
   *
   * @adapted WebGL2 binds units and samplers at each draw, so none are unbound here; the bone-block upload cache is cleared.
   * @returns {number} `S_OK`.
   */
  BeginScene()
  {
    this._shaderProgram = null;
    this._resourceBindings.SetProgram(null);
    this._boneBlockUploaded = null;
    return ALResult.S_OK;
  }

  /**
   * Publishes the completed back buffer without advancing the device frame.
   *
   * Carbon: Tr2RenderContextAL::EndScene (trinity/trinityal/dx11/Tr2RenderContextDx11.h:68-71)
   *
   * @adapted DX11 does nothing here. WebGL must copy the persistent texture
   *   to the browser-owned drawing buffer after drawing, before returning to
   *   the browser, so publication includes the current draw and any resize.
   *   Like the WebGPU EndScene submission, this publishes the surface without
   *   adding a second device frame tick.
   * @returns {number} An ALResult; fails on a lost or destroyed context.
   */
  EndScene()
  {
    if (!this.IsValid()) return ALResult.E_FAIL;

    const gl = this._gl;
    const backBuffer = this._defaultBackBuffer;

    if (backBuffer.IsValid())
    {
      const width = backBuffer.GetWidth();
      const height = backBuffer.GetHeight();

      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this._presentFramebuffer);
      backBuffer.TrinityALImpl_GetObject().AttachToFramebuffer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, 0, 0);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.disable(gl.SCISSOR_TEST);
      gl.blitFramebuffer(0, 0, width, height, 0, gl.drawingBufferHeight, gl.drawingBufferWidth, 0, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this._framebuffer);
    }

    return ALResult.S_OK;
  }

  /**
   * Resamples one texture into another with linear filtering: a framebuffer blit between the scratch read and draw
   * framebuffers the dispatches' UAV copies use. Ours: the render-scale upscaling technique's dispatch.
   *
   * @param {object} source The `Tr2TextureAL` read.
   * @param {object} destination The `Tr2TextureAL` written, a render target.
   * @returns {void}
   */
  ResampleTexture(source, destination)
  {
    const gl = this._gl;
    this._uavCopyFramebuffers ??= [ gl.createFramebuffer(), gl.createFramebuffer() ];
    // Scissor clips blits.
    gl.disable(gl.SCISSOR_TEST);
    this._dirty.rasterizer = true;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this._uavCopyFramebuffers[0]);
    source.TrinityALImpl_GetObject().AttachToFramebuffer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, 0, 0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this._uavCopyFramebuffers[1]);
    destination.TrinityALImpl_GetObject().AttachToFramebuffer(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, 0, 0);
    gl.blitFramebuffer(0, 0, source.GetWidth(), source.GetHeight(), 0, 0, destination.GetWidth(), destination.GetHeight(), gl.COLOR_BUFFER_BIT, gl.LINEAR);
    this._RebindFramebuffer();
  }

  // RENDER TARGETS AND DEPTH.

  /**
   * Binds a render target to a slot (`Tr2RenderContextDx11.cpp:1431-1458`),
   * refusing a texture made without render-target usage.
   *
   * @adapted
   * @param {number} slot The slot.
   * @param {object|null} renderTarget A `Tr2TextureALWebgl2`, or null to unbind.
   * @param {number} [slice] The array slice or cube face.
   * @returns {number} An `ALResult`: whether it was bound.
   */
  SetRenderTarget(slot, renderTarget, slice = 0)
  {
    if (slot >= MAX_RENDER_TARGET) return ALResult.E_INVALIDARG;

    let next = null;
    if (renderTarget && renderTarget.IsValid())
    {
      if (!HasFlag(renderTarget.GetGpuUsage(), Tr2GpuUsage.RENDER_TARGET)) return ALResult.E_INVALIDARG;
      next = new Tr2TextureAL({ copy: renderTarget });
    }
    if (this._boundRenderTargets[slot].texture) this._boundRenderTargets[slot].texture.Destroy();
    this._boundRenderTargets[slot] = { texture: next, slice: next ? slice : 0 };

    this._renderTargetHighWaterMark = Math.max(this._renderTargetHighWaterMark, slot + 1);
    this._SetRtDsToDevice(slot);
    return ALResult.S_OK;
  }

  /**
   * The target bound at a slot.
   *
   * @param {number} [slot] The slot.
   * @returns {object|null} The target.
   */
  GetRenderTarget(slot = 0)
  {
    return this._boundRenderTargets[slot].texture;
  }

  /**
   * Saves the target bound at a slot (`:2178-2188`).
   *
   * @implemented
   * @param {number} [slot] The slot.
   * @returns {number} An `ALResult`: whether it was saved.
   */
  PushRenderTarget(slot = 0)
  {
    if (slot >= MAX_RENDER_TARGET) return ALResult.E_INVALIDARG;

    this._renderTargetStacks[slot].push({ ...this._boundRenderTargets[slot], texture: this._boundRenderTargets[slot].texture ? new Tr2TextureAL({ copy: this._boundRenderTargets[slot].texture }) : null });
    return ALResult.S_OK;
  }

  /**
   * Restores the target saved for a slot (`:2190-2206`); an empty stack fails.
   *
   * @implemented
   * @param {number} [slot] The slot.
   * @returns {number} An `ALResult`: whether one was restored.
   */
  PopRenderTarget(slot = 0)
  {
    if (slot >= MAX_RENDER_TARGET) return ALResult.E_INVALIDARG;

    const stack = this._renderTargetStacks[slot];
    if (!stack.length) return ALResult.E_FAIL;

    if (this._boundRenderTargets[slot].texture) this._boundRenderTargets[slot].texture.Destroy();
    this._boundRenderTargets[slot] = stack.pop();
    this._SetRtDsToDevice(slot);
    return ALResult.S_OK;
  }

  /**
   * How many targets are saved for a slot.
   *
   * @implemented
   * @param {number} [slot] The slot.
   * @returns {number} The stack depth.
   */
  GetStackSizeRT(slot = 0)
  {
    return this._renderTargetStacks[slot].length;
  }

  /**
   * Binds the depth-stencil target (`:1442-1462`), refusing a texture made
   * without depth-stencil usage.
   *
   * @implemented
   * @param {object|null} depthStencil A `Tr2TextureALWebgl2`, or null to unbind.
   * @returns {number} An `ALResult`: whether it was bound.
   */
  SetDepthStencil(depthStencil)
  {
    let next = null;
    if (depthStencil && depthStencil.IsValid())
    {
      if (!HasFlag(depthStencil.GetGpuUsage(), Tr2GpuUsage.DEPTH_STENCIL)) return ALResult.E_INVALIDARG;
      next = new Tr2TextureAL({ copy: depthStencil });
    }
    if (this._depthStencil) this._depthStencil.Destroy();
    this._depthStencil = next;

    this._SetRtDsToDevice(MAX_RENDER_TARGET);
    return ALResult.S_OK;
  }

  /**
   * The bound depth-stencil target.
   *
   * @returns {object|null} The target.
   */
  GetDepthStencil()
  {
    return this._depthStencil;
  }

  /**
   * Saves the bound depth-stencil target (`:2208-2212`).
   *
   * @implemented
   * @returns {number} `S_OK`.
   */
  PushDepthStencil()
  {
    this._depthStencilStack.push(this._depthStencil ? new Tr2TextureAL({ copy: this._depthStencil }) : null);
    return ALResult.S_OK;
  }

  /**
   * Restores the saved depth-stencil target (`:2214-2225`); an empty stack fails.
   *
   * @implemented
   * @returns {number} An `ALResult`: whether one was restored.
   */
  PopDepthStencil()
  {
    if (!this._depthStencilStack.length) return ALResult.E_FAIL;

    if (this._depthStencil) this._depthStencil.Destroy();
    this._depthStencil = this._depthStencilStack.pop();
    this._SetRtDsToDevice(MAX_RENDER_TARGET);
    return ALResult.S_OK;
  }

  /**
   * How many depth-stencil targets are saved.
   *
   * @implemented
   * @returns {number} The stack depth.
   */
  GetStackSizeDS()
  {
    return this._depthStencilStack.length;
  }

  /**
   * The size of the target at a slot (`:2227-2252`).
   *
   * @adapted
   * @param {number} [slot] The slot.
   * @returns {{result: number, width: number, height: number}} dx11's out arguments come back here.
   */
  GetRenderTargetSize(slot = 0)
  {
    if (slot >= MAX_RENDER_TARGET) return { result: ALResult.E_INVALIDARG, width: 0, height: 0 };

    const target = this._boundRenderTargets[slot].texture;
    if (!target || !target.IsValid()) return { result: ALResult.E_FAIL, width: 0, height: 0 };

    return { result: ALResult.S_OK, width: target.GetWidth(), height: target.GetHeight() };
  }

  /**
   * Whether the bound depth is read-only.
   *
   * @implemented
   * @returns {boolean} The flag.
   */
  GetReadOnlyDepth()
  {
    return this._readOnlyDepth;
  }

  /**
   * Binds depth read-only, so a pass can sample it while it stays bound
   * (`:1425-1435`). dx11 switches to a read-only depth view.
   *
   * @adapted WebGL2 has no views, and a texture both attached and sampled is a
   *   feedback loop GL refuses to draw. The depth stays attached with writes
   *   masked, so draws still test against it, and shaders sample a copy.
   * @param {boolean} enable Whether depth is read-only.
   */
  SetReadOnlyDepth(enable)
  {
    if (this._readOnlyDepth === Boolean(enable)) return;

    this._readOnlyDepth = Boolean(enable);
    this._ApplyDepthReadOnly();
  }

  /**
   * Makes the flag current: writes follow it, and the next sample takes a fresh copy.
   *
   * Drops the depth copy's source and marks the depth-stencil state dirty.
   */
  _ApplyDepthReadOnly()
  {
    this._isDepthReadOnly = this._readOnlyDepth;
    this._depthCopySource = null;
    this._dirty.depthStencil = true;
  }

  /**
   * The texture shaders sample for the attached read-only depth, copied once per read-only span.
   *
   * @param {Tr2TextureALWebgl2} depth The attached depth's implementation.
   * @returns {WebGLTexture} The copy.
   */
  _GetDepthCopy(depth)
  {
    const gl = this._gl;
    if (this._depthCopySource === depth) return depth._depthCopy;

    this._depthCopyFramebuffers ??= [ gl.createFramebuffer(), gl.createFramebuffer() ];
    const scissor = gl.isEnabled(gl.SCISSOR_TEST);
    if (scissor) gl.disable(gl.SCISSOR_TEST);
    const copy = depth.CopyDepthForSampling(this._depthCopyFramebuffers[0], this._depthCopyFramebuffers[1]);
    if (scissor) gl.enable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this._framebuffer);
    this._depthCopySource = depth;
    return copy;
  }

  /**
   * Ours: the KHR_parallel_shader_compile extension, or null without it. With
   * it, shaders compile and programs link without being waited for
   * (Tr2ShaderProgramALWebgl2.IsGood). Asked once per context.
   *
   * @returns {object|null} The extension.
   */
  GetParallelShaderCompile()
  {
    if (this._parallelShaderCompile === undefined) this._parallelShaderCompile = this._gl ? this._gl.getExtension("KHR_parallel_shader_compile") : null;
    return this._parallelShaderCompile;
  }

  /** Ours: the cached KHR_parallel_shader_compile extension; undefined until asked. */
  _parallelShaderCompile = undefined;

  /**
   * Binds this context's framebuffer for drawing and reading again, after a
   * texture copy, resolve or read borrowed a framebuffer binding. The context
   * keeps its own framebuffer bound, so this restores it without reading the
   * binding back, which would wait for the GPU process.
   *
   * WebGL2 copies and reads through framebuffers; dx11 does neither on the bound targets.
   */
  _RebindFramebuffer()
  {
    this._gl.bindFramebuffer(this._gl.FRAMEBUFFER, this._framebuffer);
  }

  /**
   * Attaches the bound targets to the framebuffer (`:1322-1423`). As dx11,
   * a depth-stencil whose size does not match slot zero's target is not bound
   * yet - the caller is between setting the two - and changing slot zero, or
   * binding depth with no target, resets the viewport and scissor to the new
   * size, which Trinity relies on.
   *
   * @adapted WebGL2 attaches all retained targets; each draw selects its active outputs.
   * @param {number} changedSlot The slot that changed, or `MAX_RENDER_TARGET` for depth.
   */
  _SetRtDsToDevice(changedSlot)
  {
    const gl = this._gl;
    if (!this._isValid) return;


    const primary = this._boundRenderTargets[0].texture;
    const depth = this._depthStencil;
    const depthFits = !depth || !primary || (depth.GetWidth() === primary.GetWidth()
      && depth.GetHeight() === primary.GetHeight()
      && Math.max(depth.GetMsaaDesc().samples, 1) === Math.max(primary.GetMsaaDesc().samples, 1));

    if (depthFits)
    {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this._framebuffer);

      const wanted = new Map();

      for (let slot = 0; slot < this._renderTargetHighWaterMark; slot++)
      {
        const { texture, slice } = this._boundRenderTargets[slot];
        const point = gl.COLOR_ATTACHMENT0 + slot;

        if (texture && texture.IsValid())
        {
          wanted.set(point, { texture, slice });
        }
      }

      if (depth) wanted.set(depth.TrinityALImpl_GetObject().GetDepthAttachmentPoint(), { texture: depth, slice: 0 });

      this._Attach(gl, wanted);
      this._ApplyDrawBuffers(0xff);
    }

    if (changedSlot === 0 || !primary)
    {
      const sized = primary ?? depth;
      if (sized)
      {
        this.SetViewport({ x: 0, y: 0, width: sized.GetWidth(), height: sized.GetHeight(), minZ: 0, maxZ: 1 });
        gl.scissor(0, 0, sized.GetWidth(), sized.GetHeight());
      }
    }
  }

  /**
   * Enables attached colour slots selected by the current operation.
   *
   * @adapted WebGL2 rejects enabled slots without a fragment output; Carbon keeps them bound.
   * @param {number} outputMask Fragment locations, or all bits for a clear.
   */
  _ApplyDrawBuffers(outputMask)
  {
    const gl = this._gl;
    const count = Math.max(1, this._renderTargetHighWaterMark);
    let changed = this._drawBuffers.length !== count;
    this._drawBuffers.length = count;
    for (let slot = 0; slot < count; slot++)
    {
      const point = gl.COLOR_ATTACHMENT0 + slot;
      const value = (outputMask & (1 << slot)) && this._attached.has(point) ? point : gl.NONE;
      if (this._drawBuffers[slot] !== value) changed = true;
      this._drawBuffers[slot] = value;
    }
    if (changed) gl.drawBuffers(this._drawBuffers);
  }

  /**
   * Attaches what is wanted and detaches whatever was attached before and is not.
   *
   * An attachment already bound with the same texture and slice is left alone.
   *
   * @param {WebGL2RenderingContext} gl The context's GL.
   * @param {Map<number, {texture: Tr2TextureAL, slice: number}>} wanted Attachment point to texture and slice; it becomes the attached set.
   */
  _Attach(gl, wanted)
  {
    for (const [ point ] of this._attached)
    {
      if (wanted.has(point)) continue;

      if (point === gl.DEPTH_ATTACHMENT || point === gl.DEPTH_STENCIL_ATTACHMENT) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, null);
      else gl.framebufferTexture2D(gl.FRAMEBUFFER, point, gl.TEXTURE_2D, null, 0);
    }

    for (const [ point, { texture, slice } ] of wanted)
    {
      const previous = this._attached.get(point);
      if (previous && previous.texture === texture && previous.slice === slice) continue;

      texture.TrinityALImpl_GetObject().AttachToFramebuffer(gl.FRAMEBUFFER, point, 0, slice);
    }

    this._attached = wanted;
  }

  /** The coverage-discard mode following draws use; see `SetCoverageDiscard`. */
  _coverageDiscard = 0;

  /**
   * Sets which pixels following draws discard, for the depth-of-field layer
   * pass (not Carbon's: the stub's `SetCoverageDiscard` has the history).
   * 0 discards nothing, 1 discards where target 0's alpha is at most 0.001,
   * 2 where its largest absolute colour channel is. The GLSL half, a uniform
   * the program reads, is not wired yet; the mode is kept for it.
   *
   * @param {number} mode 0, 1 or 2.
   */
  SetCoverageDiscard(mode)
  {
    this._coverageDiscard = mode >>> 0;
  }

  /** The depth-of-field layer pass following draws use; see `SetDepthOfFieldLayerPass`. */
  _dofLayerPass = 0;

  /**
   * Sets the depth-of-field layer pass (`CjsDofLayerPass`) for the WebGPU
   * backend's layer path (not Carbon's). Like the coverage discard, the WebGL2
   * half is not wired; the pass is kept for it.
   *
   * @param {number} pass A `CjsDofLayerPass` value.
   */
  SetDepthOfFieldLayerPass(pass)
  {
    this._dofLayerPass = pass >>> 0;
  }

  // VIEWPORT AND CLEAR.

  /**
   * Sets the viewport (`:2164-2169`). Coordinates are D3D's and need no
   * conversion; see the head comment.
   *
   * @implemented
   * @param {object} viewport `{ x, y, width, height, minZ, maxZ }`.
   * @returns {number} `S_OK`.
   */
  SetViewport(viewport)
  {
    if (!viewport) return ALResult.E_FAIL;

    this._viewport = { x: 0, y: 0, minZ: 0, maxZ: 1, ...viewport };

    if (this._isValid)
    {
      const { x, y, width, height, minZ, maxZ } = this._viewport;
      this._gl.viewport(x, y, width, height);
      this._gl.depthRange(minZ, maxZ);
    }

    return ALResult.S_OK;
  }

  /**
   * The viewport last set.
   *
   * @adapted
   * @returns {object|null} A copy of it.
   */
  GetViewport()
  {
    return this._viewport ? { ...this._viewport } : null;
  }

  /**
   * Clears the bound targets (`:1273-1320`): the colour of one slot, and the
   * depth and stencil of the bound depth-stencil. dx11 clears ignore masks and
   * scissor; GL clears honour both, so they are opened for the clear and the
   * render states are applied again at the next draw.
   *
   * The options are the WebGPU context's: `clearColor`, `clearDepth` and
   * `clearStencil` are dx11's `CLEARFLAGS_TARGET`, `_ZBUFFER` and `_STENCIL`;
   * a call naming none of them clears the target and depth.
   *
   * @adapted WebGL2 matches the clear to the attachment type, restores draw buffers and opens GL masks.
   * @param {object} [options] `{ color, depth, stencil, clearColor, clearDepth, clearStencil, slot }`.
   * @returns {number} `S_OK`.
   */
  Clear(options = {})
  {
    if (!this._isValid) return ALResult.E_FAIL;

    const gl = this._gl;
    const flagged = "clearColor" in options || "clearDepth" in options || "clearStencil" in options;
    const clearTarget = flagged ? Boolean(options.clearColor) : true;
    const clearDepth = flagged ? Boolean(options.clearDepth) : true;
    const clearStencil = flagged ? Boolean(options.clearStencil) : false;
    const slot = options.slot ?? 0;

    // The masks a clear opens belong to the blend and depth-stencil states.
    gl.disable(gl.SCISSOR_TEST);
    this._dirty.blend = true;
    this._dirty.depthStencil = true;

    if (clearTarget && this._boundRenderTargets[slot].texture)
    {
      this._ApplyDrawBuffers(0xff);
      gl.colorMask(true, true, true, true);
      const type = this._boundRenderTargets[slot].texture.TrinityALImpl_GetObject().GetIntegerColorType();
      const color = ClearColor(options.color ?? 0);
      if (type === 0)
      {
        gl.clearBufferfv(gl.COLOR, slot, color);
      }
      else
      {
        // ClearUnorderedAccessViewUint takes the low bits of each channel, including signed lanes.
        const signed = type === gl.BYTE || type === gl.SHORT || type === gl.INT;
        const shift = type === gl.BYTE || type === gl.UNSIGNED_BYTE ? 24 : type === gl.SHORT || type === gl.UNSIGNED_SHORT ? 16 : 0;
        for (let i = 0; i < 4; i++)
        {
          const bits = color[i] << shift;
          color[i] = signed ? bits >> shift : bits >>> shift;
        }
        if (signed) gl.clearBufferiv(gl.COLOR, slot, color);
        else gl.clearBufferuiv(gl.COLOR, slot, color);
      }
    }

    const depth = this._depthStencil;
    if ((clearDepth || clearStencil) && depth && !this._isDepthReadOnly)
    {
      const value = Number(options.depth ?? 1);
      const stencil = Number(options.stencil ?? 0);
      const hasStencil = depth.TrinityALImpl_GetObject().GetDepthAttachmentPoint() === gl.DEPTH_STENCIL_ATTACHMENT;

      gl.depthMask(true);
      gl.stencilMask(0xff);

      if (clearDepth && clearStencil && hasStencil) gl.clearBufferfi(gl.DEPTH_STENCIL, 0, value, stencil);
      else if (clearDepth) gl.clearBufferfv(gl.DEPTH, 0, [ value ]);
      else if (hasStencil) gl.clearBufferiv(gl.STENCIL, 0, [ stencil ]);
    }

    return ALResult.S_OK;
  }

  /**
   * Clears mip 0 of every layer with a float or integer value
   * (`Tr2RenderContextDx11.cpp:2010-2030`).
   *
   * @adapted WebGL2 clears each layer as a render target and rejects a float or integer type mismatch before binding.
   *   A buffer cannot be a UAV here.
   * @param {Tr2TextureAL|Tr2BufferAL} resource The UAV.
   * @param {ArrayLike<number>} value The four channels.
   * @param {boolean} [clearWithFloat] Selects Carbon's float overload for float and normalized targets.
   * @returns {number} An `ALResult` value.
   */
  ClearUav(resource, value, clearWithFloat = false)
  {
    if (!this._isValid || !BeClasses.DynamicCast(resource, Tr2TextureAL) || !resource.IsValid()) return ALResult.E_FAIL;
    if (!HasFlag(resource.GetGpuUsage(), Tr2GpuUsage.UNORDERED_ACCESS)) return ALResult.E_INVALIDARG;
    if (clearWithFloat !== (resource.TrinityALImpl_GetObject().GetIntegerColorType() === 0)) return ALResult.E_FAIL;

    const layers = resource.GetType() === TextureType.TEX_TYPE_3D ? resource.GetDepth() : resource.GetArraySize();
    this.PushRenderTarget(0);
    this.PushDepthStencil();
    this.SetDepthStencil(null);
    for (let layer = 0; layer < layers; layer++)
    {
      this.SetRenderTarget(0, resource, layer);
      this.Clear({ clearColor: true, color: value, slot: 0 });
    }
    this.PopDepthStencil();
    this.PopRenderTarget(0);
    return ALResult.S_OK;
  }

  /** Scratch draw-buffer list for the pixel UAV outputs. */
  _pixelDrawBuffers = [];

  /**
   * Snapshots every pixel UAV before attaching any of them. The shader only reads the
   * fragment's own texel. Each single-sample fullscreen draw takes one blit per UAV.
   * Keep the renderer's ordinary attachments and slots intact.
   * @adapted GLSL ES 3.00 has no image load/store and sampling the draw attachment is illegal.
   * @param {object[]} outputs The program's pixel UAV routes.
   * @returns {void}
   */
  _BeginPixelUavs(outputs)
  {
    const gl = this._gl;
    const resources = this._resourceBindings;
    const buffers = this._pixelDrawBuffers;
    buffers.length = this._drawBuffers.length;
    for (let i = 0; i < buffers.length; i++) buffers[i] = this._drawBuffers[i];
    const scissor = gl.isEnabled(gl.SCISSOR_TEST);
    if (scissor) gl.disable(gl.SCISSOR_TEST);
    this._uavCopyFramebuffers ??= [ gl.createFramebuffer(), gl.createFramebuffer() ]; // alloc: one pair per context
    for (let i = 0; i < outputs.length; i++)
    {
      const output = outputs[i];
      const native = resources.GetUav(ShaderType.PIXEL_SHADER, output.registerIndex).texture.TrinityALImpl_GetObject();
      gl.activeTexture(gl.TEXTURE0 + output.unit);
      gl.bindSampler(output.unit, null);
      const copy = native.CopyForUavRead(this._uavCopyFramebuffers[0], this._uavCopyFramebuffers[1]);
      gl.bindTexture(gl.TEXTURE_2D, copy);
    }
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    this._RebindFramebuffer();
    if (scissor) gl.enable(gl.SCISSOR_TEST);
    for (let i = 0; i < outputs.length; i++)
    {
      const output = outputs[i];
      const point = gl.COLOR_ATTACHMENT0 + output.location;
      const native = resources.GetUav(ShaderType.PIXEL_SHADER, output.registerIndex).texture.TrinityALImpl_GetObject();
      native.AttachToFramebuffer(gl.FRAMEBUFFER, point, 0, 0);
      while (buffers.length <= output.location) buffers.push(gl.NONE);
      buffers[output.location] = point;
    }
    gl.drawBuffers(buffers);
    if (this._blend.blendEnable) gl.disable(gl.BLEND);
  }

  /**
   * Restores the render targets and releases the snapshot bindings. The texture owns
   * the reusable copy, as it does for compute dispatches.
   * @adapted WebGL2 pixel UAVs use colour attachments only for the duration of a draw.
   * @param {object[]} outputs The program's pixel UAV routes.
   */
  _EndPixelUavs(outputs)
  {
    const gl = this._gl;
    for (let i = 0; i < outputs.length; i++)
    {
      const output = outputs[i];
      const point = gl.COLOR_ATTACHMENT0 + output.location;
      const prior = this._attached.get(point);
      if (prior) prior.texture.TrinityALImpl_GetObject().AttachToFramebuffer(gl.FRAMEBUFFER, point, 0, prior.slice);
      else gl.framebufferTexture2D(gl.FRAMEBUFFER, point, gl.TEXTURE_2D, null, 0);
      gl.activeTexture(gl.TEXTURE0 + output.unit);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    gl.drawBuffers(this._drawBuffers);
    if (this._blend.blendEnable) gl.enable(gl.BLEND);
  }

  // GEOMETRY AND PROGRAMS. dx11 binds each on the device as it is set; a
  // WebGL2 vertex attribute and a uniform belong to the bound program, so the
  // setters record and the draw applies (`_ApplyDrawBindings`).

  /**
   * Sets the primitive topology (`Tr2RenderContextDx11.cpp:2155-2193`). As
   * dx11, a triangle fan draws as a point list: dx11 no longer supports fans
   * and its lookup gives them `POINTLIST`, which `ComputeVertexCount` matches.
   *
   * @implemented
   * @param {number} topology A `Topology` value.
   * @returns {number} An `ALResult` value.
   */
  SetTopology(topology)
  {
    if (topology >= Topology.TOP_MAX_TOPOLOGY) return ALResult.E_INVALIDARG;
    this._topology = topology;
    return this._isValid ? ALResult.S_OK : ALResult.E_FAIL;
  }

  /**
   * The vertex count a primitive count describes under the bound topology
   * (`:930-958`), dx11's table including its fan entry.
   *
   * @implemented
   * @param {number} primitiveCount Primitives.
   * @returns {number} Vertices.
   */
  ComputeVertexCount(primitiveCount)
  {
    switch (this._topology)
    {
      case Topology.TOP_TRIANGLES: return primitiveCount * 3;
      case Topology.TOP_TRIANGLE_STRIP: return primitiveCount + 2;
      case Topology.TOP_LINES: return primitiveCount * 2;
      case Topology.TOP_LINE_STRIP: return primitiveCount + 1;
      case Topology.TOP_POINTS:
      case Topology.TOP_TRIANGLE_FAN: return primitiveCount;
      default: return 0;
    }
  }

  /**
   * Binds the vertex layout (`:1562-1567`).
   *
   * @adapted dx11 copies the handle; this records its implementation, read
   *   as dx11's friend reads `m_layout`, and null for an invalid handle, so the
   *   draw tests one pointer as dx11 tests `m_vertexLayout.m_layout`.
   * @param {Tr2VertexLayoutAL} layout The vertex layout.
   * @returns {number} `S_OK`.
   */
  SetVertexLayout(layout)
  {
    this._vertexLayout = layout.IsValid() ? layout._layout.implementation : null;
    return ALResult.S_OK;
  }

  /**
   * Binds a vertex stream (`:1493-1506`).
   *
   * @adapted WebGL2 vertex attributes are bound at the draw, so the stream is recorded.
   * @param {number} stream The slot.
   * @param {object} buffer A `Tr2BufferALWebgl2`.
   * @param {number} offset Byte offset.
   * @param {number} stride Bytes per vertex.
   * @returns {number} `S_OK`.
   */
  SetStreamSource(stream, buffer, offset, stride)
  {
    this._streams[stream] = { buffer: buffer ? buffer.TrinityALImpl_GetObject() : null, offset, stride };
    return ALResult.S_OK;
  }

  /**
   * Carbon's SetIndices( buffer ) (Tr2RenderContextDx11.cpp:1475): binds the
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
   * Carbon's SetIndices( buffer, stride ) (`:1514-1518`): binds the index buffer.
   *
   * @adapted WebGL2 binds the index buffer into the vertex array at the draw, so it is recorded with its stride.
   * @param {object} buffer A `Tr2BufferALWebgl2`.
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
   * Binds the shader program (`:1569-1606`).
   *
   * @adapted dx11 copies the handle; this records its implementation, read
   *   as dx11's friend reads `m_program`, and null for an invalid handle, so the
   *   draw tests one pointer.
   * @param {Tr2ShaderProgramAL} shaderProgram The shader program.
   * @returns {number} `S_OK`.
   */
  SetShaderProgram(shaderProgram)
  {
    this._shaderProgram = shaderProgram.IsValid() ? shaderProgram.TrinityALImpl_GetObject() : null;
    this._resourceBindings.SetProgram(this._shaderProgram);
    return ALResult.S_OK;
  }

  /**
   * Sets a buffer SRV at a stage register.
   * Carbon: Tr2RenderContextAL::SetSrv (trinityal/dx11/Tr2RenderContextDx11.cpp:1946-1949).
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
   * Carbon: Tr2RenderContextAL::SetSrv (trinityal/dx11/Tr2RenderContextDx11.cpp:1952-1955).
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
   * Carbon: Tr2RenderContextAL::SetUav (trinityal/dx11/Tr2RenderContextDx11.cpp:1958-1961).
   * @adapted Named overload of Carbon's SetUav; buffer UAVs are unsupported on WebGL2.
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
   * Carbon: Tr2RenderContextAL::SetUav (trinityal/dx11/Tr2RenderContextDx11.cpp:1964-1967).
   * @adapted WebGL2 retains the texture view for a map-style dispatch or a same-pixel raster draw.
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
   * Carbon: Tr2RenderContextAL::SetSampler (trinityal/dx11/Tr2RenderContextDx11.cpp:1988-1991).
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
   * Refuses a shader resource heap view.
   * Carbon: Tr2RenderContextAL::SetSrvHeapView (trinityal/dx11/Tr2RenderContextDx11.cpp:1970-1973).
   * @notSupported WebGL2 has no Carbon descriptor heap views.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @returns {number} `E_INVALIDCALL`.
   */
  SetSrvHeapView(stage, registerIndex)
  {
    return this._resourceBindings.SetSrvHeapView(stage, registerIndex);
  }

  /**
   * Refuses an unordered-access heap view.
   * Carbon: Tr2RenderContextAL::SetUavHeapView (trinityal/dx11/Tr2RenderContextDx11.cpp:1976-1979).
   * @notSupported WebGL2 has no Carbon descriptor heap views.
   * @param {number} stage The `ShaderType` stage.
   * @param {number} registerIndex The register in that stage.
   * @returns {number} `E_INVALIDCALL`.
   */
  SetUavHeapView(stage, registerIndex)
  {
    return this._resourceBindings.SetUavHeapView(stage, registerIndex);
  }

  /**
   * Refuses a sampler heap view.
   * Carbon: Tr2RenderContextAL::SetSamplerHeapView (trinityal/dx11/Tr2RenderContextDx11.cpp:1982-1985).
   * @notSupported WebGL2 has no Carbon descriptor heap views.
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
   * Carbon: Tr2RenderContextAL::ResetResourceBindings (trinityal/dx11/Tr2RenderContextDx11.cpp:1994-1997).
   * @adapted Releases retained JavaScript resource handles.
   * @returns {number} S_OK.
   */
  ResetResourceBindings()
  {
    return this._resourceBindings.Reset();
  }

  /**
   * Binds a constant buffer to a stage register (`Tr2RenderContextDx11.cpp:1154-1254`).
   *
   * A `ONE_SHOT` buffer's bytes are copied now into the slot's shared buffer,
   * as dx11 copies them, because the caller refills it for the next bind; an
   * unchanged payload is skipped, as dx11's cache skips it. Any other buffer is
   * bound as it is and read at the draw, and it clears the slot's shared size
   * so the next one-shot bind cannot be skipped against it (`:1231-1238`). An
   * invalid handle binds nothing, as dx11 binds its null `m_buffer`.
   *
   * @adapted WebGL2 binds at the draw, so the slot records the implementation
   *   (dx11's `buffer.m_buffer->m_buffer`) instead of calling
   *   `*SSetConstantBuffers`; the register range is checked for every usage
   *   because the slot table is a JavaScript array.
   * @param {Tr2ConstantBufferAL} buffer The constant buffer.
   * @param {number} constantType A `ShaderType`.
   * @param {number} registerIndex The constant-buffer register.
   * @param {number} [_unusedArgument=0] Carbon's `unusedArgument`; ignored.
   * @returns {number} An `ALResult` value.
   */
  SetConstants(buffer, constantType, registerIndex, _unusedArgument = 0)
  {
    if (constantType < 0 || constantType >= ShaderType.SHADER_TYPE_COUNT || registerIndex >= CB_SLOT_COUNT) return ALResult.E_INVALIDARG;

    const index = constantType * CB_SLOT_COUNT + registerIndex;
    const implementation = buffer.TrinityALImpl_GetObject();

    if (implementation.GetUsage() !== Tr2ConstantUsageAL.ONE_SHOT)
    {
      if (this._sharedConstantBuffers[index]) this._sharedConstantBuffers[index].size = 0;
      this._constantSlots[index] = { buffer: implementation.IsValid() ? implementation : null, shared: null };
      return ALResult.S_OK;
    }

    const data = implementation.GetMirror();
    const size = buffer.GetSize();
    if (size === 0) return ALResult.S_OK;

    let shared = this._sharedConstantBuffers[index];
    if (!shared)
    {
      shared = { constantBuffer: new Tr2ConstantBufferAL(), mirror: new Uint8Array(0), size: 0 };
      this._sharedConstantBuffers[index] = shared;
    }

    if (shared.mirror.length < size) shared.mirror = new Uint8Array(size);
    if (shared.size === size && BytesEqual(shared.mirror, data, size)) return ALResult.S_OK;

    shared.mirror.set(data.subarray(0, size));
    shared.size = size;

    if (!shared.constantBuffer.IsValid() || shared.constantBuffer.GetSize() < size)
    {
      const created = shared.constantBuffer.Create__Size(Math.ceil(size / 16) * 16, this);
      if (Failed(created)) return created;
    }

    const lock = shared.constantBuffer.Lock(this);
    if (Failed(lock.result)) return lock.result;
    lock.data.set(data.subarray(0, size));
    const unlocked = shared.constantBuffer.Unlock(this);
    if (Failed(unlocked)) return unlocked;

    this._constantSlots[index] = { buffer: shared.constantBuffer.TrinityALImpl_GetObject(), shared };
    return ALResult.S_OK;
  }

  /**
   * Binds everything set for the current program through its register map; with no program there is nothing to bind.
   * Carbon: Tr2RenderContextAL::UseResourceBindings (Tr2RenderContextDx11.cpp:2000-2007).
   * @implemented
   * @returns {number} An `ALResult` value.
   */
  UseResourceBindings()
  {
    if (!this._resourceBindings.GetProgram()) return ALResult.S_OK;
    return this._resourceBindings.Commit();
  }

  /**
   * Binds what the setters recorded to the bound program: the program, its
   * constant buffers, its texture units, the clip-space flip, then the vertex
   * attributes. The WebGL2 half of every dx11 draw, which binds these as they
   * are set.
   *
   * @adapted Selects only attached locations active in the linked fragment shader.
   * @param {number} baseVertex Added to every non-instanced stream's offset,
   *   in vertices: WebGL2 has no base vertex.
   * @param {number} startInstance Added to every instanced stream's offset.
   * @returns {boolean} Whether the draw can proceed.
   */
  _ApplyDrawBindings(baseVertex, startInstance)
  {
    const gl = this._gl;
    const program = this._shaderProgram;
    // A program still linking in parallel is skipped, as a refused one is.
    if (!program || !program.IsValid() || !program.IsGood()) return false;

    const native = program.GetGpuResource();
    if (this._currentProgram !== native)
    {
      gl.useProgram(native);
      this._currentProgram = native;
    }

    // Every Carbon backend draws whatever UseResourceBindings answers
    // (Tr2RenderContextDx11.cpp:963-964, Tr2RenderContextMetal.mm:523-525).
    this.UseResourceBindings();
    const resources = this._resourceBindings;

    this._ApplyDrawBuffers(program._fragmentOutputMask);
    this._ApplyConstants(program, resources);
    if (!this._ApplyBoneBlocks(program)) return false;
    this._ApplyTextureUnits(resources);
    this._ApplyClipFlip(program, native);
    return this._ApplyVertexAttributes(baseVertex, startInstance);
  }

  /**
   * Each of the program's constant buffers from the slot it reads.
   *
   * @param {Tr2ShaderProgramALWebgl2} program The bound program.
   * @param {Tr2ResourceBindingsWebgl2} resources The resource bindings supplying the address modes.
   * @returns {void}
   */
  _ApplyConstants(program, resources)
  {
    const gl = this._gl;

    const records = program.GetConstantBuffers();
    for (let index = 0; index < records.length; ++index)
    {
      const record = records[index];
      if (record.addressModes)
      {
        const modes = resources.GetAddressModes(record) ?? record.addressModes.empty;
        if (record.location && record.addressModes.current !== modes)
        {
          gl.uniform4fv(record.location, modes);
          record.addressModes.current = modes;
        }
        continue;
      }
      const slot = this._constantSlots[record.stage * CB_SLOT_COUNT + record.registerIndex];
      if (!slot) continue;

      if (record.style === "std140")
      {
        if (record.bindingPoint !== undefined) gl.bindBufferBase(gl.UNIFORM_BUFFER, record.bindingPoint, slot.buffer ? slot.buffer.GetGpuResource() : null);
        continue;
      }

      if (!record.location || (!slot.shared && !slot.buffer)) continue;

      const floats = record.sizeInVec4 * 4;
      const bytes = slot.shared ? slot.shared.mirror : slot.buffer.GetMirror();
      const available = Math.min(floats, Math.floor(bytes.byteLength / 4));
      if (available === floats && bytes.byteOffset % 4 === 0) gl.uniform4fv(record.location, MirrorFloats(bytes.buffer), bytes.byteOffset >>> 2, floats);
      else gl.uniform4fv(record.location, PaddedFloats(bytes, available, floats), 0, floats);
    }
  }

  /**
   * Records the bones the next draws read, as Carbon's per-object upload records
   * their ring offset.
   *
   * Bones ride a uniform block here; see `BONE_BLOCK_CAPACITY`.
   *
   * @param {Float32Array|null} transforms The palette, or null where the object has none.
   * @param {number} count How many bones.
   * @returns {void}
   */
  SetBoneBlock(transforms, count)
  {
    this._boneTransforms = transforms;
    this._boneCount = count;
  }

  /**
   * Fills and binds the program's bone blocks from the object's palette. An object
   * sharing the last upload's palette skips the copy; BeginScene clears that, since
   * a palette is rewritten in place each frame. A draw with no palette cannot read
   * its bones, so it does not happen.
   *
   * @param {Tr2ShaderProgramALWebgl2} program The bound program.
   * @returns {boolean} Whether the draw can proceed.
   */
  _ApplyBoneBlocks(program)
  {
    const blocks = program.GetBoneBlocks();
    if (blocks.length === 0) return true;
    if (!this._boneTransforms) return false;

    const gl = this._gl;
    const byteLength = blocks[0].byteLength;
    if (byteLength > this._boneBlockByteLength)
    {
      if (this._boneBlockBuffer) gl.deleteBuffer(this._boneBlockBuffer);
      this._boneBlockBuffer = gl.createBuffer();
      this._boneBlockByteLength = byteLength;
      this._boneBlockUploaded = null;
      gl.bindBuffer(gl.UNIFORM_BUFFER, this._boneBlockBuffer);
      gl.bufferData(gl.UNIFORM_BUFFER, byteLength, gl.DYNAMIC_DRAW);
    }

    if (this._boneBlockUploaded !== this._boneTransforms)
    {
      gl.bindBuffer(gl.UNIFORM_BUFFER, this._boneBlockBuffer);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this._boneTransforms, 0, this._boneCount * 12);
      this._boneBlockUploaded = this._boneTransforms;
    }

    for (let index = 0; index < blocks.length; ++index)
    {
      gl.bindBufferBase(gl.UNIFORM_BUFFER, blocks[index].bindingPoint, this._boneBlockBuffer);
    }

    return true;
  }

  /**
   * Binds the texture/sampler pairs the resource bindings committed.
   * @adapted Single-mip raw depth with the supported authored filter uses
   *   point fetches plus shader filtering; GLES forbids native linear depth sampling.
   * @adapted A null unit reads (0,0,0,1) from GL's unbound target; a dx11 null view reads (0,0,0,0).
   * @adapted WebGL2 has no null texture binding; Carbon's unbound SRV reads zeros.
   * @param {Tr2ResourceBindingsWebgl2} resources The committed resource bindings.
   * @returns {void}
   */
  _ApplyTextureUnits(resources)
  {
    const gl = this._gl;
    const units = resources.GetUnits();
    const readOnlyDepth = this._isDepthReadOnly && this._depthStencil && this._depthStencil.IsValid()
      ? this._depthStencil.TrinityALImpl_GetObject() : null;
    for (let i = 0; i < units.length; ++i)
    {
      const unit = units[i];
      gl.activeTexture(gl.TEXTURE0 + unit.unit);

      const resource = unit.resource;
      // Carbon binds retained buffer SRVs; the WebGL pair owns its one derived
      // texture and uploads dirty ranges only after either source was written.
      // An empty packed unit binds the texture of zeros, as dx11's null SRV reads zero.
      const packed = unit.packedLocalLights;
      const implementation = !unit.isPacked && resource && resource.IsValid() ? resource.TrinityALImpl_GetObject() : null;
      const texture = unit.isPacked
        ? packed === null ? this._GetDummyPackedLocalLightsTexture() : packed.index ? packed.index._GetPackedShaderResourceTexture(packed) : null
        : implementation === null ? null
          : implementation === readOnlyDepth ? this._GetDepthCopy(implementation) : implementation.GetShaderResourceTexture(unit.colorSpace);
      gl.bindTexture(unit.isBuffer || !resource || !resource.IsValid() ? gl.TEXTURE_2D : resource.TrinityALImpl_GetObject().GetTarget(), texture);
      // A null view reads zero in Carbon. A GL unit holds one texture per
      // target, so the other targets are cleared too, or an array, cube or 3D
      // sampler on this unit reads what an earlier program left there.
      if (texture === null)
      {
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
        gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
        gl.bindTexture(gl.TEXTURE_3D, null);
      }
      const rawDepthState = unit.rawDepthLinearState;
      const depth = unit.sampler !== null && !unit.isBuffer && resource && resource.IsValid()
        && (resource.TrinityALImpl_GetObject().GetGpuUsage() & Tr2GpuUsage.DEPTH_STENCIL) !== 0;
      let rawDepthSampler = null;
      if (rawDepthState && !unit.samplerConflict && depth && resource.TrinityALImpl_GetObject().GetMipCount() === 1)
      {
        rawDepthSampler = unit.sampler.GetRawDepthLinearResource();
      }
      const rawDepthEnabled = rawDepthSampler !== null;
      if (rawDepthState && rawDepthState.current !== rawDepthEnabled)
      {
        gl.uniform1i(rawDepthState.location, rawDepthEnabled ? 1 : 0);
        rawDepthState.current = rawDepthEnabled;
      }
      // A filtering sampler leaves depth incomplete, reading 0: depth takes the nearest texel instead.
      const depthSampler = rawDepthSampler ?? (depth ? unit.sampler.GetDepthNearestResource() : null);
      gl.bindSampler(unit.unit, depthSampler ?? (unit.sampler ? unit.sampler.GetGpuResource() : null));
    }
  }

  /**
   * The texture of zeros an empty packed local-light unit binds, created on
   * first use and kept until `Destroy`. Modelled on: MetalContext::GetDummyTexture
   * (trinity/trinityal/metal/MetalContext.mm:306-320), which Tr2ResourceBindingsMetal
   * binds to a slot nothing filled (Tr2ResourceBindingsMetal.mm:378-387); Metal's
   * dummies hold a pattern, this one zeros. WebGL initialises texture storage to
   * zero, so nothing is uploaded. An integer texture needs nearest filtering to be
   * complete, and the packed unit binds no sampler.
   *
   * @adapted WebGL2 has no null texture binding; Carbon's unbound SRV reads zeros.
   * @returns {WebGLTexture} The texture.
   */
  _GetDummyPackedLocalLightsTexture()
  {
    if (this._dummyPackedLocalLightsTexture) return this._dummyPackedLocalLightsTexture;

    const gl = this._gl;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, 1, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this._dummyPackedLocalLightsTexture = texture;
    return texture;
  }

  /**
   * Sets the emitter's clip-space flip uniform (`ssyf`) so every target is
   * stored top-down; see the head comment. A program translated without
   * `clipYFlip` has no such uniform.
   *
   * @param {Tr2ShaderProgramALWebgl2} program The bound program; the key its uniform location is cached under.
   * @param {WebGLProgram} native The program's GL object, to look the uniform up in.
   */
  _ApplyClipFlip(program, native)
  {
    let location = this._clipFlipLocations.get(program);
    if (location === undefined)
    {
      location = this._gl.getUniformLocation(native, CLIP_Y_FLIP_UNIFORM);
      this._clipFlipLocations.set(program, location);
    }
    if (location) this._gl.uniform3f(location, 0, 0, -1);
  }

  /**
   * Points each attribute of the vertex layout's plan at its stream
   * (`Tr2VertexLayoutALWebgl2.GetCurrentPlan`), or sets a constant zero for
   * one nothing feeds, and disables what the plan does not use.
   *
   * @param {number} baseVertex Vertices skipped at the start of each per-vertex stream.
   * @param {number} startInstance First instance; an instanced stream skips `startInstance / divisor` elements.
   * @returns {boolean} True.
   */
  _ApplyVertexAttributes(baseVertex, startInstance)
  {
    const gl = this._gl;
    const plan = this._vertexLayout ? this._vertexLayout.GetCurrentPlan() : null;
    const count = plan ? plan.length : 0;
    const used = this._usedAttributes;
    used.fill(0);

    for (let i = 0; i < count; i++)
    {
      const entry = plan[i];
      const location = entry.location;
      // WebGL requires the pointer and constant category of the linked input.
      // DxbcGlslEmitter float-lowers integer inputs and value-converts their reads.
      const inputType = this._shaderProgram._vertexAttributeTypes.get(location);
      if (inputType === undefined) continue;
      const stream = entry.format ? this._streams[entry.stream] : null;
      used[location] = 1;

      if (!stream || !stream.buffer)
      {
        gl.disableVertexAttribArray(location);
        if (inputType === "INT") gl.vertexAttribI4i(location, 0, 0, 0, 0);
        else if (inputType === "UINT") gl.vertexAttribI4ui(location, 0, 0, 0, 0);
        else gl.vertexAttrib4f(location, 0, 0, 0, 0);
        continue;
      }

      const format = entry.format, divisor = entry.divisor;
      const skipped = divisor > 0 ? Math.floor(startInstance / divisor) : baseVertex;
      const offset = stream.offset + entry.offset + skipped * stream.stride;

      gl.bindBuffer(gl.ARRAY_BUFFER, stream.buffer.GetGpuResource());
      if (inputType !== "FLOAT") gl.vertexAttribIPointer(location, format.size, format.type, stream.stride, offset);
      else gl.vertexAttribPointer(location, format.size, format.type, format.normalized, stream.stride, offset);
      gl.vertexAttribDivisor(location, divisor);
      gl.enableVertexAttribArray(location);
    }

    const enabled = this._enabledAttributes;
    for (let location = 0; location < MAX_ATTRIBUTE_LOCATIONS; location++)
    {
      if (enabled[location] && !used[location]) gl.disableVertexAttribArray(location);
    }
    this._enabledAttributes = used;
    this._usedAttributes = enabled;

    return true;
  }

  /**
   * The GL primitive mode of the bound topology; a fan is points, as in dx11.
   *
   * @returns {number|null} A GL primitive mode, or null for an unknown topology.
   */
  _PrimitiveMode()
  {
    const gl = this._gl;
    switch (this._topology)
    {
      case Topology.TOP_TRIANGLES: return gl.TRIANGLES;
      case Topology.TOP_TRIANGLE_STRIP: return gl.TRIANGLE_STRIP;
      case Topology.TOP_LINES: return gl.LINES;
      case Topology.TOP_LINE_STRIP: return gl.LINE_STRIP;
      case Topology.TOP_POINTS:
      case Topology.TOP_TRIANGLE_FAN: return gl.POINTS;
      default: return null;
    }
  }

  // RENDER STATES: dx11's emulation (`Tr2RenderContextDx11.cpp:1576-1943`,
  // `Tr2RenderStateEmulationDx11.cpp`). D3D9-style state pairs accumulate into
  // blend, depth-stencil and rasterizer descriptions, each with a dirty flag;
  // the draw applies the dirty ones. dx11 builds a D3D11 state object per
  // description; WebGL2 sets the same fields on the context.

  /**
   * Applies a render-state setup: its authored pairs, through the state
   * manager's overrides, into `SetRenderStatesImpl`.
   *
   * Carbon's state manager maps each pair through its override tables and
   * hands the context the list (`Tr2EffectStateManager.cpp:730-755`); ours
   * hands the setup and the override flags, the stub's departure, so the
   * tables are applied here: `SetInvertedDepthTest`, `SetInvertedCullMode`
   * and `SetWireframeRendering` (`:800-858`).
   *
   * @adapted
   * @param {object} setup A `Tr2RenderStateSetup`.
   * @param {object} [overrides] `{ invertedDepthTest, invertedCullMode, wireframe }`.
   * @returns {number} An `ALResult` value; `S_OK` for no setup, as dx11 answers a null list.
   */
  SetRenderStates(setup, overrides = null)
  {
    if (!setup) return ALResult.S_OK;

    this._renderStateSetup = setup;
    this._renderStateOverrides = overrides;

    const pairs = this._statePairs;
    const authored = setup.authoredStates;
    let count = 0;
    for (let i = 0; i < authored.length; i++)
    {
      const state = authored[i][0], value = authored[i][1];
      let mapped = value;
      if (overrides !== null)
      {
        if (overrides.invertedDepthTest && state === RenderState.RS_ZFUNC) mapped = INVERTED_DEPTH_TEST[value] ?? value;
        else if (overrides.invertedCullMode && state === RenderState.RS_CULLMODE) mapped = INVERTED_CULL_MODE[value] ?? value;
        else if (overrides.wireframe && state === RenderState.RS_FILLMODE) mapped = WIREFRAME_FILL_MODE[value] ?? value;
      }
      pairs[count++] = state;
      pairs[count++] = mapped;
    }

    return this.SetRenderStatesImpl(pairs, count);
  }

  /**
   * The setup last applied, with its overrides.
   *
   * @returns {{setup: object|null, overrides: object|null}} The inputs.
   */
  GetRenderStates()
  {
    return { setup: this._renderStateSetup, overrides: this._renderStateOverrides };
  }

  /**
   * Sets one render state (`:1608-1612`).
   *
   * @implemented
   * @param {number} state A `RenderState` value.
   * @param {number} value Its value.
   * @returns {number} An `ALResult` value.
   */
  SetRenderState(state, value)
  {
    return this.SetRenderStatesImpl([ state >>> 0, value >>> 0 ]);
  }

  /**
   * Folds state pairs into the emulated descriptions (`:1624-1867`). A state
   * already at its value is skipped; each change marks its description dirty.
   * Stencil and the depth-clip flag are carried as dx11 carries them.
   *
   * @adapted WebGL2 has no texture views, so RS_SRGBWRITEENABLE is recorded and changes nothing; JavaScript has no pointers, so the pairs come as a flat array whose length is the count.
   * @param {number[]} pairs Flat `[state, value, ...]`.
   * @param {number} [count] How many entries of pairs to read: Carbon's count; all of them by default.
   * @returns {number} `S_OK`.
   */
  SetRenderStatesImpl(pairs, count = pairs.length)
  {
    const rt0 = this._blend;
    const ds = this._depthStencilState;
    const rs = this._rasterizer;
    const RS = RenderState;

    for (let i = 0; i + 1 < count; i += 2)
    {
      const state = pairs[i] >>> 0;
      const value = pairs[i + 1] >>> 0;

      if (state >= RS.RS_MAX_STATE || this._allRenderStates[state] === value) continue;
      this._allRenderStates[state] = value;

      switch (state)
      {
        case RS.RS_ALPHABLENDENABLE: this._SetBlend("blendEnable", value !== 0); break;
        case RS.RS_SRCBLEND: this._SetBlend("srcBlend", value); break;
        case RS.RS_DESTBLEND: this._SetBlend("destBlend", value); break;
        case RS.RS_SRCBLENDALPHA: this._SetBlend("srcBlendAlpha", value); break;
        case RS.RS_DESTBLENDALPHA: this._SetBlend("destBlendAlpha", value); break;
        case RS.RS_BLENDOP: this._SetBlend("blendOp", value); break;
        case RS.RS_BLENDOPALPHA: this._SetBlend("blendOpAlpha", value); break;
        case RS.RS_COLORWRITEENABLE: this._SetBlend("writeMask", value & 0xf); break;
        case RS.RS_SEPARATEALPHABLENDENABLE: this._SetBlend("separateAlpha", value !== 0); break;

        case RS.RS_ZENABLE: this._SetDepthStencil("depthEnable", value !== 0); break;
        case RS.RS_ZWRITEENABLE: this._SetDepthStencil("depthWrite", value !== 0); break;
        case RS.RS_ZFUNC: this._SetDepthStencil("depthFunc", value); break;
        case RS.RS_STENCILENABLE: this._SetDepthStencil("stencilEnable", value !== 0); break;
        case RS.RS_STENCILMASK: this._SetDepthStencil("stencilMask", value & 0xff); break;
        case RS.RS_STENCILREF: this._SetDepthStencil("stencilRef", value); break;
        case RS.RS_STENCILFAIL: this._SetDepthStencil("stencilFail", value); break;
        case RS.RS_STENCILZFAIL: this._SetDepthStencil("stencilDepthFail", value); break;
        case RS.RS_STENCILPASS: this._SetDepthStencil("stencilPass", value); break;
        case RS.RS_STENCILFUNC: this._SetDepthStencil("stencilFunc", value); break;

        case RS.RS_FILLMODE: this._SetRasterizer("fillMode", value); break;
        // D3DCULL_NONE 1, CW 2, CCW 3; dx11's front face is clockwise.
        case RS.RS_CULLMODE: this._SetRasterizer("cullMode", value === 1 ? CULL_NONE : (value === 3 ? CULL_BACK : CULL_FRONT)); break;
        // dx11 truncates the authored float to D3D's integer bias.
        case RS.RS_DEPTHBIAS:
        case RS.RS_ZBIAS: this._SetRasterizer("depthBias", Math.trunc(dwordToFloat(value))); break;
        case RS.RS_SLOPESCALEDEPTHBIAS: this._SetRasterizer("slopeScaledDepthBias", dwordToFloat(value)); break;
        case RS.RS_DEPTH_CLIP_ENABLE: this._SetRasterizer("depthClipEnable", value !== 0); break;
        // dx11 rebinds its targets through their sRGB views. WebGL2 has no
        // views: a target renders in its own format, so the flag is kept and
        // changes nothing (see the head comment's known gaps).
        case RS.RS_SRGBWRITEENABLE: this._srgbWrite = value !== 0; break;
        default: break;
      }
    }

    return ALResult.S_OK;
  }

  /**
   * One blend field, dirtying the blend state when it changes.
   *
   * @param {string} field The blend state field to set.
   * @param {number|boolean} value Its new value.
   */
  _SetBlend(field, value)
  {
    if (this._blend[field] === value) return;
    this._blend[field] = value;
    this._dirty.blend = true;
  }

  /**
   * One depth-stencil field, dirtying the depth-stencil state when it changes.
   *
   * @param {string} field The depth-stencil state field to set.
   * @param {number|boolean} value Its new value.
   */
  _SetDepthStencil(field, value)
  {
    if (this._depthStencilState[field] === value) return;
    this._depthStencilState[field] = value;
    this._dirty.depthStencil = true;
  }

  /**
   * One rasterizer field, dirtying the rasterizer state when it changes.
   *
   * @param {string} field The rasterizer state field to set.
   * @param {number|boolean} value Its new value.
   */
  _SetRasterizer(field, value)
  {
    if (this._rasterizer[field] === value) return;
    this._rasterizer[field] = value;
    this._dirty.rasterizer = true;
  }

  /**
   * Sets the blend state on the context (`:1925-1938`,
   * `Tr2RenderStateEmulationDx11.cpp` `GetBlendState`). Without separate
   * alpha blending the alpha factors are derived from the colour ones through
   * dx11's remap table, defect and all (`ALPHA_BLEND_REMAP`). The blend
   * constant is always (1, 1, 1, 1), as dx11 sets it.
   *
   * @adapted WebGL2 has no state objects, so the fields are set on the context; a factor WebGL2 lacks fails the draw.
   * @returns {boolean} False when a factor has no WebGL2 equivalent.
   */
  ApplyBlendState()
  {
    if (!this._dirty.blend) return true;

    const gl = this._gl;
    const blend = this._blend;
    const srcAlpha = blend.separateAlpha ? blend.srcBlendAlpha : ALPHA_BLEND_REMAP[blend.srcBlend];
    const destAlpha = blend.separateAlpha ? blend.destBlendAlpha : ALPHA_BLEND_REMAP[blend.destBlend];
    const opAlpha = blend.separateAlpha ? blend.blendOpAlpha : blend.blendOp;

    if (blend.blendEnable)
    {
      const factors = [ blend.srcBlend, blend.destBlend, srcAlpha, destAlpha ].map(factor => this._BlendFactor(factor));
      const ops = [ blend.blendOp, opAlpha ].map(op => BlendOperationOf(gl, op));
      if (factors.includes(null) || ops.includes(null)) return false;

      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(factors[0], factors[1], factors[2], factors[3]);
      gl.blendEquationSeparate(ops[0], ops[1]);
      gl.blendColor(1, 1, 1, 1);
    }
    else
    {
      gl.disable(gl.BLEND);
    }

    const mask = blend.writeMask;
    gl.colorMask((mask & 1) !== 0, (mask & 2) !== 0, (mask & 4) !== 0, (mask & 8) !== 0);

    this._dirty.blend = false;
    return true;
  }

  /**
   * Sets the depth-stencil state on the context (`:1940-1955`).
   *
   * @adapted
   * @returns {boolean} True.
   */
  ApplyDepthStencilState()
  {
    if (!this._dirty.depthStencil) return true;

    const gl = this._gl;
    const ds = this._depthStencilState;

    if (ds.depthEnable) gl.enable(gl.DEPTH_TEST);
    else gl.disable(gl.DEPTH_TEST);
    // Read-only depth stays attached here, where dx11's read-only view ignores writes.
    gl.depthMask(ds.depthWrite && !this._isDepthReadOnly);
    gl.depthFunc(ComparisonOf(gl, ds.depthFunc));

    if (ds.stencilEnable)
    {
      gl.enable(gl.STENCIL_TEST);
      gl.stencilFunc(ComparisonOf(gl, ds.stencilFunc), ds.stencilRef, ds.stencilMask);
      gl.stencilOp(StencilOperationOf(gl, ds.stencilFail), StencilOperationOf(gl, ds.stencilDepthFail), StencilOperationOf(gl, ds.stencilPass));
    }
    else
    {
      gl.disable(gl.STENCIL_TEST);
    }
    gl.stencilMask(this._isDepthReadOnly ? 0 : ds.stencilMask);

    this._dirty.depthStencil = false;
    return true;
  }

  /**
   * Sets the rasterizer state on the context (`:1957-1975`).
   *
   * Winding: dx11's front face is clockwise. Every target here is stored
   * upside down in GL's terms (see the head comment), which mirrors winding,
   * so a D3D clockwise triangle is counter-clockwise to GL: the front face is
   * `CCW`. The depth bias is `polygonOffset`, in GL's units, which the
   * specification leaves to the implementation as D3D's are left to the
   * format. Turning depth clip off needs `EXT_depth_clamp`.
   *
   * @adapted WebGL2 has no state objects or wireframe fill: fields are set on the context, and non-solid fill fails the draw.
   * @returns {boolean} False for a fill mode other than solid, which WebGL2
   *   cannot rasterize.
   */
  ApplyRasterizerState()
  {
    if (!this._dirty.rasterizer) return true;

    const gl = this._gl;
    const rs = this._rasterizer;
    if (rs.fillMode !== FILL_SOLID) return false;

    gl.frontFace(gl.CCW);
    if (rs.cullMode === CULL_NONE)
    {
      gl.disable(gl.CULL_FACE);
    }
    else
    {
      gl.enable(gl.CULL_FACE);
      gl.cullFace(rs.cullMode === CULL_BACK ? gl.BACK : gl.FRONT);
    }

    if (rs.depthBias !== 0 || rs.slopeScaledDepthBias !== 0)
    {
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(rs.slopeScaledDepthBias, rs.depthBias);
    }
    else
    {
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }

    const clamp = gl.getExtension("EXT_depth_clamp");
    if (clamp)
    {
      if (rs.depthClipEnable) gl.disable(clamp.DEPTH_CLAMP_EXT);
      else gl.enable(clamp.DEPTH_CLAMP_EXT);
    }

    this._dirty.rasterizer = false;
    return true;
  }

  /**
   * Re-applies read-only depth and sRGB writes when they changed
   * (`:960-969`). sRGB writes change nothing here, so only read-only depth
   * can rebind the targets.
   *
   * @adapted WebGL2 has no texture views, so sRGB writes change nothing and only read-only depth is re-applied.
   */
  ApplyReadOnlyDepth()
  {
    if (this._readOnlyDepth === this._isDepthReadOnly) return;

    this._ApplyDepthReadOnly();
  }

  /**
   * Everything a draw needs set that the setters only recorded
   * (`:1869-1923`): the vertex layout's plan for the bound vertex shader, and
   * the dirty blend, depth-stencil and rasterizer states. dx11 also switches
   * the topology to patches for a hull shader; WebGL2 has none.
   *
   * @adapted WebGL2 has no input-layout object or hull stage: the layout plan is selected and the states applied per draw.
   * @returns {boolean} Whether the draw can proceed.
   */
  ApplyShadowRenderStates()
  {
    if (!this._isValid) return false;

    const program = this._shaderProgram;
    const layout = this._vertexLayout;

    if (layout && layout.IsValid())
    {
      // dx11 reads the program's vertex shader as a friend (`m_program->m_shaders.vertexShader`).
      const vertexShader = program ? program._vertexShader : null;
      if (!vertexShader) return false;
      if (Failed(layout.SetLayout(vertexShader, this))) return false;
    }

    return this.ApplyBlendState() && this.ApplyDepthStencilState() && this.ApplyRasterizerState();
  }

  /**
   * Forgets every cached state, so the next draw sets all of them
   * (`:2268-2284`).
   *
   * @implemented
   */
  ResetCapturePlayback()
  {
    this._ResetRenderStates();
  }

  /**
   * dx11's defaults (`:42-82`) and an unknown value for every state (`:872-874`).
   *
   * Every recorded state becomes 0xffffffff except sRGB write, which becomes 0; the blend,
   * depth-stencil and rasterizer states return to their defaults and are all marked dirty.
   */
  _ResetRenderStates()
  {
    this._allRenderStates = new Uint32Array(RenderState.RS_MAX_STATE).fill(0xffffffff);
    this._allRenderStates[RenderState.RS_SRGBWRITEENABLE] = 0;
    this._blend = { ...DEFAULT_BLEND };
    this._depthStencilState = { ...DEFAULT_DEPTH_STENCIL };
    this._rasterizer = { ...DEFAULT_RASTERIZER };
    this._srgbWrite = false;
    this._dirty = { blend: true, depthStencil: true, rasterizer: true };
  }

  /**
   * A D3D11 blend factor as WebGL2's, or null for one it lacks. The two
   * second-source factors need `WEBGL_blend_func_extended`.
   *
   * @param {number} factor A `D3D11_BLEND` value.
   * @returns {number|null} The GL blend factor, or null when WebGL2 has none.
   */
  _BlendFactor(factor)
  {
    const gl = this._gl;
    switch (factor)
    {
      case 1: return gl.ZERO;
      case 2: return gl.ONE;
      case 3: return gl.SRC_COLOR;
      case 4: return gl.ONE_MINUS_SRC_COLOR;
      case 5: return gl.SRC_ALPHA;
      case 6: return gl.ONE_MINUS_SRC_ALPHA;
      case 7: return gl.DST_ALPHA;
      case 8: return gl.ONE_MINUS_DST_ALPHA;
      case 9: return gl.DST_COLOR;
      case 10: return gl.ONE_MINUS_DST_COLOR;
      case 11: return gl.SRC_ALPHA_SATURATE;
      case 14: return gl.CONSTANT_COLOR;
      case 15: return gl.ONE_MINUS_CONSTANT_COLOR;
      default:
      {
        const extended = gl.getExtension("WEBGL_blend_func_extended");
        if (!extended) return null;
        return { 16: extended.SRC1_COLOR_WEBGL, 17: extended.ONE_MINUS_SRC1_COLOR_WEBGL, 18: extended.SRC1_ALPHA_WEBGL, 19: extended.ONE_MINUS_SRC1_ALPHA_WEBGL }[factor] ?? null;
      }
    }
  }

  // DRAWS (`Tr2RenderContextDx11.cpp:945-1152`): apply the recorded states,
  // then the bindings, then draw.

  /**
   * Draws indexed and instanced, dx11's five-argument overload (`:993-1014`).
   *
   * @adapted WebGL2 draws after applying its own recorded states and bindings, where dx11 draws on its context.
   * @param {number} indexCountPerInstance Indices per instance.
   * @param {number} instanceCount Instances.
   * @param {number} [startIndexLocation] First index.
   * @param {number} [baseVertexLocation] Added to every index.
   * @param {number} [startInstanceLocation] First instance.
   * @returns {number} An `ALResult` value.
   */
  DrawIndexedInstanced(indexCountPerInstance, instanceCount, startIndexLocation = 0, baseVertexLocation = 0, startInstanceLocation = 0)
  {
    // :1000-1002, counted on entry as dx11 counts; Carbon's integers divide whole.
    g_ccpStatistics_primitiveCount.Add(Math.trunc(indexCountPerInstance * instanceCount / 3));
    g_ccpStatistics_vertexCount.Add(indexCountPerInstance * instanceCount);
    g_ccpStatistics_sceneDrawcallCount.Inc();

    return this._DrawIndexed(indexCountPerInstance, instanceCount, startIndexLocation, baseVertexLocation, startInstanceLocation);
  }

  /**
   * Draws instanced without indices (`:1016-1036`).
   *
   * @adapted WebGL2 draws after applying its own recorded states and bindings, where dx11 draws on its context.
   * @param {number} vertexCountPerInstance Vertices per instance.
   * @param {number} instanceCount Instances.
   * @param {number} [startVertexLocation] First vertex.
   * @param {number} [startInstanceLocation] First instance.
   * @returns {number} An `ALResult` value.
   */
  DrawInstanced(vertexCountPerInstance, instanceCount, startVertexLocation = 0, startInstanceLocation = 0)
  {
    // :1022-1024; Carbon's integers divide whole.
    g_ccpStatistics_primitiveCount.Add(Math.trunc(vertexCountPerInstance * instanceCount / 3));
    g_ccpStatistics_vertexCount.Add(vertexCountPerInstance * instanceCount);
    g_ccpStatistics_sceneDrawcallCount.Inc();

    return this._DrawInstanced(vertexCountPerInstance, instanceCount, startVertexLocation, startInstanceLocation);
  }

  /**
   * The non-indexed draw DrawInstanced and DrawPrimitive make, each having counted it.
   *
   * @param {number} vertexCountPerInstance Vertices per instance.
   * @param {number} instanceCount Instances.
   * @param {number} startVertexLocation First vertex.
   * @param {number} startInstanceLocation First instance.
   * @returns {number} An `ALResult` value.
   */
  _DrawInstanced(vertexCountPerInstance, instanceCount, startVertexLocation, startInstanceLocation)
  {
    if (!this.ApplyShadowRenderStates()) return ALResult.E_FAIL;
    this.ApplyReadOnlyDepth();

    const mode = this._PrimitiveMode();
    if (mode === null || !this._ApplyDrawBindings(0, startInstanceLocation)) return ALResult.E_FAIL;

    const outputs = this._shaderProgram._pixelUavs;
    if (outputs.length) this._BeginPixelUavs(outputs);
    this._gl.drawArraysInstanced(mode, startVertexLocation, vertexCountPerInstance, instanceCount);
    if (outputs.length) this._EndPixelUavs(outputs);
    this._drawCount++;
    return ALResult.S_OK;
  }

  /**
   * Draws indexed (`:945-967`). dx11's fourth argument is the base vertex,
   * whatever the stub calls it.
   *
   * @adapted WebGL2 draws after applying its own recorded states and bindings, where dx11 draws on its context.
   * @param {number} _numVertices Unused, as in dx11.
   * @param {number} startIndex First index.
   * @param {number} primitiveCount Primitives.
   * @param {number} [baseVertexLocation] Added to every index.
   * @returns {number} An `ALResult` value.
   */
  DrawIndexedPrimitive(_numVertices, startIndex, primitiveCount, baseVertexLocation = 0)
  {
    const vc = this.ComputeVertexCount(primitiveCount);

    // :953-955.
    g_ccpStatistics_primitiveCount.Add(primitiveCount);
    g_ccpStatistics_vertexCount.Add(vc);
    g_ccpStatistics_sceneDrawcallCount.Inc();

    return this._DrawIndexed(vc, 1, startIndex, baseVertexLocation, 0);
  }

  /**
   * Draws without indices (`:1075-1093`).
   *
   * @adapted WebGL2 draws after applying its own recorded states and bindings, where dx11 draws on its context.
   * @param {number} startVertex First vertex.
   * @param {number} primitiveCount Primitives.
   * @returns {number} An `ALResult` value.
   */
  DrawPrimitive(startVertex, primitiveCount)
  {
    const vc = this.ComputeVertexCount(primitiveCount);

    // :1079-1081.
    g_ccpStatistics_primitiveCount.Add(primitiveCount);
    g_ccpStatistics_vertexCount.Add(vc);
    g_ccpStatistics_sceneDrawcallCount.Inc();

    return this._DrawInstanced(vc, 1, startVertex, 0);
  }

  /**
   * Draws indexed from caller memory, through the shared helper (`:1122-1148`).
   *
   * @adapted
   * @param {number} numVertices Vertices the index data spans.
   * @param {number} primitiveCount Primitives to draw.
   * @param {Uint16Array|Uint32Array} indexData The indices.
   * @param {ArrayBufferView} vertexStreamZeroData The vertices.
   * @param {number} vertexStreamZeroStride Bytes per vertex.
   * @returns {number} An `ALResult` value.
   */
  DrawIndexedPrimitiveUP(numVertices, primitiveCount, indexData, vertexStreamZeroData, vertexStreamZeroStride)
  {
    return this._drawUP.DrawIndexedPrimitiveUP(this._topology, numVertices, primitiveCount, indexData, vertexStreamZeroData, vertexStreamZeroStride, this, Tr2RenderContextALWebgl2.GetPrimaryRenderContext());
  }

  /**
   * Draws from caller memory, through the shared helper (`:1114-1120`).
   *
   * @implemented
   * @param {number} primitiveCount Primitives to draw.
   * @param {ArrayBufferView} vertexStreamZeroData The vertices.
   * @param {number} vertexStreamZeroStride Bytes per vertex.
   * @returns {number} An `ALResult` value.
   */
  DrawPrimitiveUP(primitiveCount, vertexStreamZeroData, vertexStreamZeroStride)
  {
    return this._drawUP.DrawPrimitiveUP(this._topology, primitiveCount, vertexStreamZeroData, vertexStreamZeroStride, this, Tr2RenderContextALWebgl2.GetPrimaryRenderContext());
  }

  /**
   * Refused: WebGL2 has no indirect draw.
   *
   * @notSupported WebGL2 has no indirect draws, so the draw is refused.
   * @param {Tr2BufferAL} _params The indirect argument buffer; unused.
   * @param {number} _offset Byte offset of the arguments; unused.
   * @returns {number} `E_FAIL`.
   */
  DrawIndexedInstancedIndirect(_params, _offset)
  {
    return ALResult.E_FAIL;
  }

  /**
   * Refused: WebGL2 has no indirect draw.
   *
   * @notSupported WebGL2 has no indirect draws, so the draw is refused.
   * @param {Tr2BufferAL} _params The indirect argument buffer; unused.
   * @param {number} _offset Byte offset of the arguments; unused.
   * @returns {number} `E_FAIL`.
   */
  DrawInstancedIndirect(_params, _offset)
  {
    return ALResult.E_FAIL;
  }

  /**
   * The indexed draw every indexed verb comes to.
   * @adapted Combined vertex/index buffers have a separate WebGL2 index allocation.
   * @param {number} indexCount Indices per instance.
   * @param {number} instanceCount Instances.
   * @param {number} startIndex First index read from the index buffer.
   * @param {number} baseVertex Vertices skipped at the start of each per-vertex stream.
   * @param {number} startInstance First instance.
   * @returns {number} An `ALResult` value: `E_FAIL` when the states, topology, index buffer or bindings refuse the draw, else `S_OK`.
   */
  _DrawIndexed(indexCount, instanceCount, startIndex, baseVertex, startInstance)
  {
    if (!this.ApplyShadowRenderStates()) return ALResult.E_FAIL;
    this.ApplyReadOnlyDepth();

    const gl = this._gl;
    const mode = this._PrimitiveMode();
    const indices = this._indexBuffer;
    if (mode === null || !indices || !indices.IsValid()) return ALResult.E_FAIL;
    if (!this._ApplyDrawBindings(baseVertex, startInstance)) return ALResult.E_FAIL;

    const stride = this._indexStride === 2 ? 2 : 4;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices._indexBuffer || indices.GetGpuResource());
    const outputs = this._shaderProgram._pixelUavs;
    if (outputs.length) this._BeginPixelUavs(outputs);
    gl.drawElementsInstanced(mode, indexCount, stride === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT, startIndex * stride, instanceCount);
    if (outputs.length) this._EndPixelUavs(outputs);
    this._drawCount++;
    return ALResult.S_OK;
  }

  /**
   * How many draws reached the device.
   *
   * @returns {number} The count.
   */
  GetDrawCount()
  {
    return this._drawCount;
  }

  /**
   * How many clears reached the device; this backend does not count them.
   *
   * @returns {number} Zero; clears are not counted on a device.
   */
  GetClearCount()
  {
    return 0;
  }

  /**
   * Runs the bound compute stage over a grid of thread groups
   * (`Tr2RenderContextDx11.cpp:1131-1140`).
   *
   * The translator lowers a map-style compute stage to a fragment shader whose
   * thread id is the fragment's coordinate plus `cjsDispatchOrigin`, and whose
   * UAV stores are its colour outputs (`Tr2ShaderALWebgl2`). The dispatch is
   * one full-target triangle per layer: each output's UAV texture is attached
   * at its slice, or at the layer the draw covers, and the viewport covers the
   * dispatched threads clipped to the UAV, so a thread outside it stores
   * nothing, as D3D discards an out-of-range store. A stage whose stores add a
   * uniform to the thread id draws over the whole UAV and is told the dispatch
   * size (`cjsDispatchSize`), so it can leave texels no thread lands on. A
   * stage whose store runs once per layer in a loop (`cjsTargetLayer`) draws every layer of its UAV
   * with that layer as the target. A UAV the stage reads back is copied before
   * the first draw and read through the copy.
   *
   * @adapted WebGL2 has no compute: a dispatch is one fragment draw per UAV layer, into the UAVs as render targets.
   * @param {number} groupDimX Thread groups along x.
   * @param {number} groupDimY Thread groups along y.
   * @param {number} groupDimZ Thread groups along z.
   * @returns {number} An `ALResult` value.
   */
  RunComputeShader(groupDimX, groupDimY, groupDimZ)
  {
    const program = this._shaderProgram;
    if (!this._isValid || !program || !program.IsValid() || !program.IsGood()) return ALResult.E_FAIL;
    const recipe = program.GetComputeFragment();
    if (recipe === null || recipe.uavOutputs.length === 0) return ALResult.E_FAIL;

    this.UseResourceBindings();
    const gl = this._gl;
    const resources = this._resourceBindings;
    const outputs = recipe.uavOutputs;
    const first = resources.GetUav(ShaderType.COMPUTE_SHADER, outputs[0].register);
    if (first === null || !first.texture.IsValid()) return ALResult.E_FAIL;

    const texture = first.texture;
    const [ threadsX, threadsY, threadsZ ] = recipe.threadGroup;
    // Threads stored away from the origin by a uniform cover texels past the dispatch: the stage discards the rest.
    const dispatchSize = program.GetDispatchSizeLocation();
    const width = dispatchSize !== null ? texture.GetWidth() : Math.min(groupDimX * threadsX, texture.GetWidth());
    const height = dispatchSize !== null ? texture.GetHeight() : Math.min(groupDimY * threadsY, texture.GetHeight());
    const layers = texture.GetType() === TextureType.TEX_TYPE_3D ? texture.GetDepth() : texture.GetArraySize();
    const targetLayer = program.GetTargetLayerLocation();
    const draws = targetLayer !== null ? layers : Math.min(groupDimZ * threadsZ, layers);

    // The UAVs read back are copied before anything is drawn into them.
    const textures = program.GetTextures();
    for (let i = 0; i < textures.length; i++)
    {
      const read = textures[i];
      if (read.kind !== "uavRead") continue;
      const source = resources.GetUav(ShaderType.COMPUTE_SHADER, read.registerIndex);
      if (source === null || !source.texture.IsValid()) return ALResult.E_FAIL;
      this._uavCopyFramebuffers ??= [ gl.createFramebuffer(), gl.createFramebuffer() ];
      gl.disable(gl.SCISSOR_TEST);
      source.texture.TrinityALImpl_GetObject().CopyForUavRead(this._uavCopyFramebuffers[0], this._uavCopyFramebuffers[1]);
    }
    this._RebindFramebuffer();

    const viewport = this._viewport;
    for (let i = 0; i < outputs.length; i++) this.PushRenderTarget(outputs[i].location);
    this.PushDepthStencil();
    this.SetDepthStencil(null);
    for (let i = 0; i < outputs.length; i++)
    {
      const uav = resources.GetUav(ShaderType.COMPUTE_SHADER, outputs[i].register);
      this.SetRenderTarget(outputs[i].location, uav === null ? null : uav.texture, outputs[i].slice ?? 0);
    }

    // A dispatch has no raster state: no blending, depth, stencil, culling or scissor, every channel written.
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    this._dirty.blend = true;
    this._dirty.depthStencil = true;
    this._dirty.rasterizer = true;
    gl.viewport(0, 0, width, height);

    let result = ALResult.S_OK;
    for (let layer = 0; layer < draws; layer++)
    {
      for (let i = 0; i < outputs.length; i++)
      {
        const output = outputs[i];
        if (output.slice !== null || layer === 0) continue;
        const bound = this._boundRenderTargets[output.location];
        const point = gl.COLOR_ATTACHMENT0 + output.location;
        bound.texture.TrinityALImpl_GetObject().AttachToFramebuffer(gl.FRAMEBUFFER, point, 0, layer);
        bound.slice = layer;
        this._attached.get(point).slice = layer;
      }

      if (!this._ApplyDrawBindings(0, 0))
      {
        result = ALResult.E_FAIL;
        break;
      }
      gl.uniform3i(program.GetDispatchOriginLocation(), 0, 0, targetLayer !== null ? 0 : layer);
      if (dispatchSize !== null) gl.uniform3i(dispatchSize, groupDimX * threadsX, groupDimY * threadsY, groupDimZ * threadsZ);
      if (targetLayer !== null) gl.uniform1i(targetLayer, layer);
      // The draw bindings left these units empty: they read the copies.
      for (let i = 0; i < textures.length; i++)
      {
        const read = textures[i];
        if (read.kind !== "uavRead") continue;
        const source = resources.GetUav(ShaderType.COMPUTE_SHADER, read.registerIndex).texture.TrinityALImpl_GetObject();
        gl.activeTexture(gl.TEXTURE0 + read.unit);
        gl.bindTexture(source.GetUavReadCopyTarget(), source.GetUavReadCopy());
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    this.PopDepthStencil();
    for (let i = outputs.length - 1; i >= 0; i--) this.PopRenderTarget(outputs[i].location);
    if (viewport !== null) this.SetViewport(viewport);
    return result;
  }

  /**
   * @notSupported WebGL2 has no compute shaders or indirect dispatch.
   * @returns {number} `E_FAIL`; see `RunComputeShader`.
   */
  RunComputeShaderIndirect()
  {
    return ALResult.E_FAIL;
  }

  /**
   * Copies a byte range between buffers (`:1532-1560`), with
   * `copyBufferSubData`.
   *
   * @adapted WebGL2 requires matching buffer types for GPU copies; incompatible types
   *   upload the retained CPU bytes. Both allocations and the shader view stay current.
   * @param {object} destination The destination buffer.
   * @param {number} destinationOffset Byte offset into it.
   * @param {object} source The source buffer.
   * @param {number} sourceOffset Byte offset into it.
   * @param {number} length Bytes.
   * @returns {number} An `ALResult` value.
   */
  CopySubBuffer(destination, destinationOffset, source, sourceOffset, length)
  {
    if (!this.IsValid() || !destination || !source || !destination.IsValid() || !source.IsValid()) return ALResult.E_FAIL;

    const gl = this._gl;
    const sourceImpl = source.TrinityALImpl_GetObject();
    const destinationImpl = destination.TrinityALImpl_GetObject();
    const sourceBytes = sourceImpl.GetCpuBytes();
    const destinationBytes = destinationImpl.GetCpuBytes();
    if (sourceOffset < 0 || destinationOffset < 0 || length < 0
      || sourceOffset + length > sourceBytes.length || destinationOffset + length > destinationBytes.length)
    {
      return ALResult.E_INVALIDARG;
    }
    if (length === 0) return ALResult.S_OK;
    if (sourceImpl === destinationImpl && sourceOffset < destinationOffset + length && destinationOffset < sourceOffset + length)
    {
      return ALResult.E_INVALIDARG;
    }

    // Tr2RenderContextAL is Carbon's buffer friend (Tr2BufferALDx11.h:59).
    destinationBytes.set(sourceBytes.subarray(sourceOffset, sourceOffset + length), destinationOffset);
    const count = destinationImpl._indexBuffer ? 2 : 1;
    for (let index = 0; index < count; index++)
    {
      const target = index === 0 ? destinationImpl._target : gl.ELEMENT_ARRAY_BUFFER;
      const sourceBuffer = target === sourceImpl._target ? sourceImpl.GetGpuResource()
        : target === gl.ELEMENT_ARRAY_BUFFER ? sourceImpl._indexBuffer : null;
      gl.bindBuffer(gl.COPY_WRITE_BUFFER, index === 0 ? destinationImpl.GetGpuResource() : destinationImpl._indexBuffer);
      if (sourceBuffer)
      {
        gl.bindBuffer(gl.COPY_READ_BUFFER, sourceBuffer);
        gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, sourceOffset, destinationOffset, length);
      }
      else
      {
        gl.bufferSubData(gl.COPY_WRITE_BUFFER, destinationOffset, destinationBytes, destinationOffset, length);
      }
    }
    gl.bindBuffer(gl.COPY_READ_BUFFER, null);
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
    destinationImpl._InvalidateShaderResources(destinationOffset, length);
    return ALResult.S_OK;
  }

  /**
   * Declared by dx11 and never defined there; dx12's is empty (`Tr2RenderContextDx12.h:159-161`).
   *
   * @implemented
   */
  static DestroyMainThreadRenderContext()
  {
  }

  // THE REST: dx11's answers, which are mostly nothing.

  /**
   * dx11's is empty (`:2414-2420`).
   *
   * @adapted
   * @param {...object} _attachments The colour attachments and the depth attachment; unused.
   */
  RenderPassHint(..._attachments)
  {
  }

  /**
   * Metal's end of `RenderPassHint` (Tr2RenderContextMetal.h:187); nothing to end.
   *
   * @adapted only Metal declares it; the backend is picked at run time, so WebGL2 answers it with no pass to end.
   */
  EndRenderPassHint()
  {
  }

  /**
   * A marker for a GPU debugger; WebGL2 has none to name.
   *
   * @notSupported WebGL2 has no GPU debugger markers.
   * @param {string} _marker The marker text; unused.
   */
  AddGpuMarker(_marker)
  {
  }

  /**
   * Opens a GPU debugger marker scope; does nothing here.
   *
   * @implemented
   * @see AddGpuMarker
   * @param {string} _marker The marker text; unused.
   */
  PushGpuMarker(_marker)
  {
  }

  /**
   * @implemented
   * @see AddGpuMarker
   */
  PopGpuMarker()
  {
  }

  /**
   * @implemented
   * @returns {boolean} False (`Tr2PrimaryRenderContextDx11.cpp:859-862`).
   */
  SupportsBindlessTextures()
  {
    return false;
  }

  /**
   * @implemented
   * @returns {number} Zero; WebGL2 does not expose video memory.
   */
  GetTotalVideoMemory()
  {
    return 0;
  }

  /**
   * Declares bindless resources a pass will use; nothing to do here.
   *
   * @implemented
   * @param {number} _destination A `Tr2UseResourceDestination` value; unused.
   * @param {number} _usage A `Tr2GpuUsage` bit set; unused.
   * @param {object} _resources The bindless resources; unused.
   * @returns {number} `S_OK`: a residency hint with nothing to do here.
   */
  UseResources(_destination, _usage, _resources)
  {
    return ALResult.S_OK;
  }

  /**
   * Declares a ray-tracing acceleration structure a pass will use; nothing to do here.
   *
   * @implemented
   * @param {object} _tlas The top-level acceleration structure; unused.
   * @returns {number} `S_OK`, as the stub answers.
   */
  UseAccelerationStructure(_tlas)
  {
    return ALResult.S_OK;
  }

  /**
   * @implemented
   * @returns {number} `E_FAIL`; WebGL2 has no ray tracing.
   */
  DispatchRays()
  {
    return ALResult.E_FAIL;
  }

  /**
   * @notSupported WebGL2 has no GPU crash markers; this is dx11's answer without Aftermath.
   * @returns {number} `E_FAIL`; WebGL2 reports context loss with no marker.
   */
  GetGpuStateMarker()
  {
    return ALResult.E_FAIL;
  }

  /**
   * A profiler frame event; nothing records it here.
   *
   * @implemented
   * @param {number} _frameEvent A `FrameEvent` value; unused.
   */
  MarkFrameEvent(_frameEvent)
  {
  }

  /**
   * @implemented
   * @returns {Array} Empty.
   */
  GetSupportedUpscalingTechniques()
  {
    return [];
  }

  /**
   * Releases what a lost device invalidates (`Tr2RenderContextDx11.cpp:2133-2135`
   * is empty); the bound targets are forgotten, as the stub forgets them.
   *
   * @adapted
   * @returns {boolean} True.
   */
  ReleaseDeviceResources()
  {
    this._resourceBindings.Reset();
    for (const bound of this._boundRenderTargets)
    {
      if (bound.texture) bound.texture.Destroy();
      bound.texture = null;
      bound.slice = 0;
    }

    return true;
  }

  /**
   * Releases the context (`Tr2RenderContextDx11.cpp:817-883`,
   * `Tr2PrimaryRenderContextDx11.cpp:63-105`).
   *
   * @adapted Releases GL state and resets the retained draw-buffer selection.
   * @returns {boolean} True.
   */
  Destroy()
  {
    this._pendingPrograms.clear();
    this.ReleaseDeviceResources();
    for (const stack of this._renderTargetStacks)
    {
      for (const entry of stack) if (entry.texture) entry.texture.Destroy();
      stack.length = 0;
    }
    for (const texture of this._depthStencilStack) if (texture) texture.Destroy();
    this._depthStencilStack.length = 0;
    const gl = this._gl;

    if (gl && this._isValid)
    {
      for (const fence of this._frameFences) if (fence.sync) gl.deleteSync(fence.sync);
      if (this._framebuffer) gl.deleteFramebuffer(this._framebuffer);
      if (this._depthCopyFramebuffers) for (const framebuffer of this._depthCopyFramebuffers) gl.deleteFramebuffer(framebuffer);
      if (this._uavCopyFramebuffers) for (const framebuffer of this._uavCopyFramebuffers) gl.deleteFramebuffer(framebuffer);
      if (this._presentFramebuffer) gl.deleteFramebuffer(this._presentFramebuffer);
      if (this._boneBlockBuffer) gl.deleteBuffer(this._boneBlockBuffer);
      if (this._dummyPackedLocalLightsTexture) gl.deleteTexture(this._dummyPackedLocalLightsTexture);
    }

    this._defaultBackBuffer.Destroy();
    for (const shared of this._sharedConstantBuffers) if (shared) shared.constantBuffer.Destroy();
    this._sharedConstantBuffers = [];
    this._constantSlots = [];
    this._drawUP.Destroy();
    this._currentProgram = null;
    this._enabledAttributes.fill(0);
    this._frameFences = [];
    this._framebuffer = null;
    this._depthCopyFramebuffers = null;
    this._uavCopyFramebuffers = null;
    this._depthCopySource = null;
    this._dummyPackedLocalLightsTexture = null;
    this._drawBuffers = [];
    this._presentFramebuffer = null;
    this._boneBlockBuffer = null;
    this._boneBlockByteLength = 0;
    this._boneBlockUploaded = null;
    this._boneTransforms = null;
    this._boneCount = 0;
    this._attached = new Map();
    this._boundRenderTargets = Array.from({ length: MAX_RENDER_TARGET }, () => ({ texture: null, slice: 0 }));
    this._renderTargetHighWaterMark = 0;
    this._renderTargetStacks = Array.from({ length: MAX_RENDER_TARGET }, () => []);
    if (this._depthStencil) this._depthStencil.Destroy();
    this._depthStencil = null;
    this._depthStencilStack = [];
    this._samplerStates.clear();
    this._shaderProgram = null;
    // Carbon: m_bindings.Discard() (Tr2RenderContextDx11.cpp:879).
    this._resourceBindings.Discard();
    this._vertexLayout = null;
    this._streams = [];
    this._indexBuffer = null;
    this._recordingFrame = 0;
    this._renderedFrame = 0;
    this._isValid = false;

    return true;
  }

  /**
   * C++ destruction: Carbon's dx11 destructor calls Destroy.
   *
   * Carbon: ~Tr2RenderContextAL (trinity/trinityal/dx11/Tr2RenderContextDx11.cpp:796-799).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this.Destroy();
  }
}

// States against dx11/Tr2RenderContextDx11.cpp and Tr2PrimaryRenderContextDx11.cpp (stub/Tr2RenderContextStub.cpp:325 for GetTotalVideoMemory, dx12/Tr2RenderContextDx12.h:159 for DestroyMainThreadRenderContext, metal/Tr2RenderContextMetal.h:230 for GetPresentParamaters, which only metal declares). Implemented: the dx11 checks, return codes and bookkeeping on the GL context. Adapted: IsValid (also fails on a lost GL context), BeginScene, SetRenderTarget (slot first, as every AL port here), the out-parameter getters, and the calls whose binding the GL context defers to the draw (SetStreamSource, SetIndices__Stride, SetSrv and SetSampler), SetRenderStatesImpl (an array, not a pair pointer and count), the draw calls (no CCP_STATS counters), RenderPassHint and EndRenderPassHint (metal-only; GL has no render-pass object), EnableUpscaling (accepts any technique), ReleaseDeviceResources (dx11 does nothing), Destroy, and RunComputeShader and ClearUav (fragment draws into the UAV textures as render targets). NotSupported: WebGL2 has no indirect dispatch (RunComputeShaderIndirect) and no NVIDIA Aftermath (GetGpuStateMarker, AddGpuMarker).
meta.define({
  name: "Tr2RenderContextALWebgl2",
  inherit: [ Tr2RenderContextAL ]
})(Tr2RenderContextALWebgl2);
