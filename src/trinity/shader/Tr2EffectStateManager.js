// Source: trinity/trinity/Shader/Tr2EffectStateManager.h
import { BeClasses } from "#exposure/registry";
import { meta, type, SettingCategory, SettingBackend } from "#schema";
import { Tr2BufferAL } from "../../trinityal/Tr2BufferAL/index.js";
import { Tr2VertexLayoutAL } from "../../trinityal/Tr2VertexLayoutAL/index.js";
import { Tr2ShaderAL } from "../../trinityal/Tr2ShaderAL/index.js";
import { Tr2ShaderProgramAL } from "../../trinityal/Tr2ShaderProgramAL/index.js";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
//
// STILL INCOMPLETE, and not finished-by-design - but much less so than this
// note used to claim, and the claim was left standing long after it stopped
// being true. Implemented: the registration half (registerShader,
// registerShaderProgram, registerRenderStateSetup, getVertexDeclarationHandle),
// the m_currentValues redundancy cache, ApplyShaderProgram, ApplyRenderStates,
// ApplyVertexDeclaration, ApplyStandardStates, ApplyStreamSource,
// ApplyIndexBuffer, the viewport and render-target families, and
// RegisterShaderProgramOverride; nothing calls the pixel-shader override path
// (Tr2Shader.ApplyShaderOverride) yet. DoApplyRenderStates is present, adapted: it
// hands the backend a projection instead of Carbon's state-pair list.
//
// States: every method that is stamped here was compared with
// Tr2EffectStateManager.cpp. Most are adapted, either because the JS returns a
// value where Carbon returns void or because a class-head reason (interpreted
// setups, no override tables) changes the body; each JSDoc says which.
//
// This class declares no @carbon.method, so the parity audit cannot see it:
// an entirely unimplemented class reports clean. Do not read a green audit as
// evidence that this file is finished.

import { RenderingMode, TriStorageFlags } from "#consts/graphics";
import { Webgl2ProgramLinking } from "./webgl2ProgramLinking.js";
import {
  BlendMode,
  BlendOperation,
  CompareFunc,
  CullMode,
  FillMode,
  RenderState
} from "#consts/render-context";
import { Tr2VertexDefinition } from "../core/vertex/Tr2VertexDefinition/index.js";
import { ShaderStageType, Tr2RenderStateSetup } from "#resource/shader";
import { Failed } from "../../trinityal/ALResult.js";
import * as CcpLog from "#logging";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../core/context/Tr2RenderContext.js";
import { Tr2VariableStore } from "../core/variable/Tr2VariableStore.js";
import { TriVariableContentType } from "../generated/trinityCore/enums.js";

// Carbon's tables are file-scope statics shared across every state manager
// (Tr2EffectStateManager.cpp:17-27, "These are shared across managers."). Ours
// are module-scope for the same reason: a handle must mean the same thing to
// every consumer that compares one.
//
// The rows hold IDENTITY ONLY. Carbon's row is the Tr2ShaderAL itself, which it
// can do because its abstraction layer is compile-time selected and sits below
// Trinity in one binary. Ours is a sibling layer, so the engine keeps its own
// handle-to-object map and Trinity never has a field a device object could
// occupy. Same indirection, boundary drawn at our layering.

// Carbon's UNKNOWN (.h:56), module scope so the reset factory can reach it.
const UNKNOWN = 0xFFFFFFFF;

// Carbon's VERTEX_STREAM_MAX_COUNT (.h:55).
const VERTEX_STREAM_MAX_COUNT = 4;

/**
 * A reset redundancy cache (`CurrentValues::Reset`, cpp:415-431).
 *
 * Every handle starts UNKNOWN rather than zero, because zero is a VALID handle
 * - it is RM_ANY's empty render-state setup and the first interned program -
 * so a zeroed cache would filter out the very first bind of a span.
 */
function NewCurrentValues()
{
  const streams = [];

  for (let i = 0; i < VERTEX_STREAM_MAX_COUNT; i++)
  {
    streams.push({ vertexBuffer: new Tr2BufferAL(), offset: UNKNOWN, stride: UNKNOWN });
  }

  return {
    shaderProgram: UNKNOWN,
    vertexDeclaration: UNKNOWN,
    streams,
    indexBuffer: null,
    indexStride: 0,
    renderingMode: UNKNOWN,
    renderStateSetup: UNKNOWN
  };
}

/**
 * Carbon CurrentValues::Reset (Tr2EffectStateManager.cpp:415-431): every handle back to UNKNOWN, each stream's buffer
 * to an empty Tr2BufferAL, which drops its share.
 *
 * @adapted the cached index buffer is a share released and set to null, where Carbon assigns it an empty value
 * @param {object} values The current values (NewCurrentValues).
 * @returns {void}
 */
function ResetCurrentValues(values)
{
  values.shaderProgram = UNKNOWN;
  values.renderingMode = UNKNOWN;
  values.renderStateSetup = UNKNOWN;
  values.vertexDeclaration = UNKNOWN;
  if (values.indexBuffer) values.indexBuffer.Destroy();
  values.indexBuffer = null;
  values.indexStride = 0;
  const streams = values.streams;
  for (let i = 0; i < streams.length; i++)
  {
    streams[i].vertexBuffer.Destroy();
    streams[i].offset = UNKNOWN;
    streams[i].stride = UNKNOWN;
  }
}

/** Registered shader identities; the index is the handle. */
const shaders = [];

/**
 * The handles of registered shaders keyed by stage type, bytecode length and hash, and sampler key, in registration
 * order; a bucket's handles still compare their bytes, so a hash collision cannot merge two shaders.
 */
const shaderBuckets = new Map();

/**
 * The shaders whose handles are stamped against the current tables. Carbon stamps a shader once, while reading its
 * description (Tr2EffectDescription.cpp:592); ours stamps on the first rebuild that resolves it, once, until
 * releaseDeviceResources empties the tables. Every effect sharing the shader rebuilds, and re-stamping each time
 * compared every stage's whole body again.
 */
let stampedShaders = new WeakSet();

/** Registered shader programs; the index is the handle. */
const shaderPrograms = [];

/**
 * Empties the shader table: every context's realized shaders are destroyed, and the stamps that point into the table
 * go with it. Carbon deletes each s_shaders row and clears the table in both ReleaseDeviceResources and Shutdown
 * (Tr2EffectStateManager.cpp:995-998, :654-658).
 *
 * @returns {void}
 */
function ClearShaders()
{
  for (const realizedShaders of realizedShaderMaps)
  {
    for (const shader of realizedShaders.values()) shader.Destroy();

    realizedShaders.clear();
  }
  realizedShaderMaps.clear();
  shaders.length = 0;
  shaderBuckets.clear();
  stampedShaders = new WeakSet();
}

// Carbon s_vertexLayoutMap (Tr2EffectStateManager.cpp:863-877): file-scope,
// mutex-guarded pairs of (Tr2VertexDefinition, Tr2VertexLayoutAL*), appended on
// first sight, linear-scanned by the definition's own operator==. Ours holds
// the definition identity only - the layout half of Carbon's pair is a device
// object, and per the layering note above the engine keeps its own
// handle-to-object map (ApplyVertexDeclaration's lazy hvl.Create at cpp:895-903
// happens on that side of the boundary). Single-threaded JS needs no mutex.

/** Interned vertex declarations; the index is the handle. */
const vertexLayouts = [];

/**
 * Realized layouts per context, per handle.
 *
 * Carbon stores the created Tr2VertexLayoutAL beside the definition in its own
 * intern table, because one backend is compiled. Ours must key by CONTEXT too:
 * the table is module-level and shared, and a layout made by one backend must
 * never be handed to another. A WeakMap so a dead context takes its layouts.
 */
const vertexLayoutObjects = new WeakMap();

/** Realized shader programs per context, per handle; see vertexLayoutObjects. */
const shaderProgramObjects = new WeakMap();

/**
 * Realized shader stages per context, per shader handle; see vertexLayoutObjects.
 *
 * Carbon's `s_shaders` row holds the one created `Tr2ShaderAL` for a
 * registration (cpp:500-512), and every program that links the handle copies
 * that value (`args[i] = *s_shaders[shaders[i]]`, cpp:562). Keeping the stage
 * here, rather than one per program, is what lets the release reach it.
 */
const shaderObjects = new WeakMap();

/**
 * Every context's map in `shaderObjects` and in `shaderProgramObjects` that
 * may hold a realized object.
 *
 * The tables are shared and the realized objects are per context (multiple
 * contexts are our extension; Carbon has one table and one backend). Only one
 * backend (WebGPU or WebGL2) exists at a time, never one per context,
 * so every context realized its objects on that backend. The
 * static `releaseDeviceResources` truncates the tables, which frees every
 * handle number for the next registration, so it must release the objects
 * every context realized under those numbers - not only the calling
 * context's. A context that kept them answered a reused number with the
 * program realized for the old registration. The sets hold the maps, not the
 * contexts, so a context still dies with its WeakMap entries.
 */
const realizedShaderMaps = new Set();
const realizedShaderProgramMaps = new Set();

// Carbon interns once at asset load and stores the handle on the mesh, so its
// linear scan never runs per draw. This runtime has no load hook, so the handle
// is memoised against the element list or definition a payload already owns -
// same cost profile, no payload mutation, and it lapses with the payload.
const vertexLayoutHandles = new WeakMap();

// Carbon's built-in rendering-mode state lists, ported pair for pair from
// Tr2EffectStateManager.cpp:29-393. A mode's list occupies the render-state
// handle equal to its own enum value, which is why the table below is indexed
// by RenderingMode and why registration begins after RM_COUNT.
//
// These are the base layer of every draw. Carbon re-applies the current mode's
// list immediately before a pass's own states, every time
// (Tr2EffectStateManager.cpp:716), so a pass that authors only a blend mode
// still gets this mode's depth, cull and colour-write. Reading a pass's states
// alone yields a pipeline missing most of its state.
//
// RM_ANY is deliberately empty: it means "the caller does not care", not "no
// state", and Carbon leaves whatever was last applied in place.
const { RS_CULLMODE, RS_FILLMODE, RS_ALPHABLENDENABLE, RS_ALPHATESTENABLE, RS_ALPHAFUNC,
  RS_ALPHAREF, RS_ZENABLE, RS_ZWRITEENABLE, RS_ZFUNC, RS_COLORWRITEENABLE, RS_DEPTHBIAS,
  RS_SLOPESCALEDEPTHBIAS, RS_SEPARATEALPHABLENDENABLE, RS_SRCBLEND, RS_DESTBLEND, RS_BLENDOP,
  RS_BLENDOPALPHA, RS_SRCBLENDALPHA, RS_DESTBLENDALPHA } = RenderState;

const { CULLMODE_CW, CULLMODE_NONE } = CullMode;

/** The named override flag each overridable render state maps to (SetRenderStateOverride). */
const OVERRIDE_FLAGS = { [RS_ZFUNC]: "invertedDepthTest", [RS_CULLMODE]: "invertedCullMode", [RS_FILLMODE]: "wireframe" };
const { FM_SOLID } = FillMode;
const { CMP_LESSEQUAL, CMP_GREATER, CMP_ALWAYS, CMP_EQUAL } = CompareFunc;
const { BM_ONE, BM_SRCALPHA, BM_INVSRCALPHA } = BlendMode;
const { BO_ADD } = BlendOperation;

const ALL_CHANNELS = 0x0f;
const RGB_CHANNELS = 0x7;
const FALSE = 0;
const TRUE = 1;

/** Indexed by RenderingMode; the index IS the render-state handle. */
const STANDARD_MODE_PAIRS = Object.freeze([
  // RM_ANY
  [],
  // RM_OPAQUE
  [ RS_CULLMODE, CULLMODE_CW, RS_FILLMODE, FM_SOLID, RS_ALPHABLENDENABLE, FALSE,
    RS_ALPHATESTENABLE, FALSE, RS_ZENABLE, TRUE, RS_ZWRITEENABLE, TRUE,
    RS_ZFUNC, CMP_LESSEQUAL, RS_COLORWRITEENABLE, ALL_CHANNELS, RS_DEPTHBIAS, 0,
    RS_SLOPESCALEDEPTHBIAS, 0, RS_SEPARATEALPHABLENDENABLE, FALSE ],
  // RM_DECAL
  [ RS_CULLMODE, CULLMODE_CW, RS_FILLMODE, FM_SOLID, RS_ALPHABLENDENABLE, FALSE,
    RS_ALPHATESTENABLE, TRUE, RS_ALPHAFUNC, CMP_GREATER, RS_ALPHAREF, 127,
    RS_ZENABLE, TRUE, RS_ZWRITEENABLE, TRUE, RS_ZFUNC, CMP_LESSEQUAL,
    RS_COLORWRITEENABLE, ALL_CHANNELS, RS_DEPTHBIAS, 0, RS_SLOPESCALEDEPTHBIAS, 0,
    RS_SEPARATEALPHABLENDENABLE, FALSE ],
  // RM_DECAL_NO_DEPTH
  [ RS_CULLMODE, CULLMODE_CW, RS_FILLMODE, FM_SOLID, RS_ALPHABLENDENABLE, FALSE,
    RS_ALPHATESTENABLE, TRUE, RS_ALPHAFUNC, CMP_GREATER, RS_ALPHAREF, 127,
    RS_ZENABLE, TRUE, RS_ZWRITEENABLE, FALSE, RS_ZFUNC, CMP_LESSEQUAL,
    RS_COLORWRITEENABLE, ALL_CHANNELS, RS_DEPTHBIAS, 0, RS_SLOPESCALEDEPTHBIAS, 0,
    RS_SEPARATEALPHABLENDENABLE, FALSE ],
  // RM_ALPHA
  [ RS_CULLMODE, CULLMODE_CW, RS_FILLMODE, FM_SOLID, RS_ALPHABLENDENABLE, TRUE,
    RS_SRCBLEND, BM_SRCALPHA, RS_DESTBLEND, BM_INVSRCALPHA, RS_BLENDOP, BO_ADD,
    RS_ZENABLE, TRUE, RS_ZWRITEENABLE, FALSE, RS_ZFUNC, CMP_LESSEQUAL,
    RS_ALPHATESTENABLE, FALSE, RS_COLORWRITEENABLE, ALL_CHANNELS, RS_DEPTHBIAS, 0,
    RS_SLOPESCALEDEPTHBIAS, 0, RS_SEPARATEALPHABLENDENABLE, FALSE ],
  // RM_ALPHA_ADDITIVE - note the colour write is RGB only, alpha is left alone.
  [ RS_FILLMODE, FM_SOLID, RS_CULLMODE, CULLMODE_NONE, RS_ALPHABLENDENABLE, TRUE,
    RS_SRCBLEND, BM_ONE, RS_DESTBLEND, BM_ONE, RS_BLENDOP, BO_ADD,
    RS_ZENABLE, TRUE, RS_ZWRITEENABLE, FALSE, RS_ZFUNC, CMP_LESSEQUAL,
    RS_ALPHATESTENABLE, FALSE, RS_COLORWRITEENABLE, RGB_CHANNELS, RS_DEPTHBIAS, 0,
    RS_SLOPESCALEDEPTHBIAS, 0, RS_SEPARATEALPHABLENDENABLE, FALSE ],
  // RM_DEPTH_ONLY - writes depth and no colour at all.
  [ RS_CULLMODE, CULLMODE_CW, RS_FILLMODE, FM_SOLID, RS_ALPHABLENDENABLE, FALSE,
    RS_ALPHATESTENABLE, FALSE, RS_ZENABLE, TRUE, RS_ZWRITEENABLE, TRUE,
    RS_ZFUNC, CMP_LESSEQUAL, RS_COLORWRITEENABLE, 0, RS_DEPTHBIAS, 0,
    RS_SLOPESCALEDEPTHBIAS, 0, RS_SEPARATEALPHABLENDENABLE, FALSE ],
  // RM_PICKING
  [ RS_CULLMODE, CULLMODE_CW, RS_ALPHABLENDENABLE, FALSE, RS_ALPHATESTENABLE, FALSE,
    RS_ZENABLE, TRUE, RS_ZWRITEENABLE, TRUE, RS_ZFUNC, CMP_LESSEQUAL,
    RS_FILLMODE, FM_SOLID, RS_COLORWRITEENABLE, ALL_CHANNELS, RS_DEPTHBIAS, 0,
    RS_SLOPESCALEDEPTHBIAS, 0, RS_SEPARATEALPHABLENDENABLE, FALSE ],
  // RM_FULLSCREEN - no depth at all, and Carbon authors no separate-alpha pair.
  [ RS_FILLMODE, FM_SOLID, RS_ALPHABLENDENABLE, FALSE, RS_ALPHATESTENABLE, FALSE,
    RS_CULLMODE, CULLMODE_NONE, RS_ZENABLE, FALSE, RS_ZWRITEENABLE, FALSE,
    RS_ZFUNC, CMP_ALWAYS, RS_COLORWRITEENABLE, ALL_CHANNELS, RS_DEPTHBIAS, 0,
    RS_SLOPESCALEDEPTHBIAS, 0 ],
  // RM_SPRITE2D - Carbon writes RS_CULLMODE twice; the second wins, so the
  // effective cull is NONE. Kept verbatim rather than tidied.
  [ RS_CULLMODE, CULLMODE_CW, RS_FILLMODE, FM_SOLID, RS_ALPHABLENDENABLE, TRUE,
    RS_SRCBLEND, BM_ONE, RS_DESTBLEND, BM_INVSRCALPHA, RS_BLENDOP, BO_ADD,
    RS_ALPHATESTENABLE, FALSE, RS_CULLMODE, CULLMODE_NONE, RS_ZENABLE, FALSE,
    RS_ZWRITEENABLE, FALSE, RS_ZFUNC, CMP_ALWAYS, RS_COLORWRITEENABLE, ALL_CHANNELS,
    RS_DEPTHBIAS, 0, RS_SLOPESCALEDEPTHBIAS, 0, RS_SEPARATEALPHABLENDENABLE, FALSE ],
  // RM_CULL - the one-state mode, cull only.
  [ RS_CULLMODE, CULLMODE_CW ],
  // RM_LIGHT - the only mode authoring separate alpha blending. Carbon repeats
  // RS_SLOPESCALEDEPTHBIAS; harmless and kept.
  [ RS_FILLMODE, FM_SOLID, RS_CULLMODE, CULLMODE_NONE, RS_ALPHABLENDENABLE, TRUE,
    RS_SRCBLEND, BM_ONE, RS_DESTBLEND, BM_ONE, RS_BLENDOP, BO_ADD,
    RS_ZWRITEENABLE, FALSE, RS_ZFUNC, CMP_LESSEQUAL, RS_ZENABLE, TRUE,
    RS_ALPHATESTENABLE, FALSE, RS_COLORWRITEENABLE, ALL_CHANNELS, RS_DEPTHBIAS, 0,
    RS_SLOPESCALEDEPTHBIAS, 0, RS_SLOPESCALEDEPTHBIAS, 0,
    RS_SEPARATEALPHABLENDENABLE, TRUE, RS_BLENDOPALPHA, BO_ADD,
    RS_SRCBLENDALPHA, BM_ONE, RS_DESTBLENDALPHA, BM_ONE ],
  // RM_ERASE - always passes depth and rewrites it.
  [ RS_CULLMODE, CULLMODE_CW, RS_FILLMODE, FM_SOLID, RS_ALPHABLENDENABLE, FALSE,
    RS_ALPHATESTENABLE, FALSE, RS_ZENABLE, TRUE, RS_ZWRITEENABLE, TRUE,
    RS_ZFUNC, CMP_ALWAYS, RS_COLORWRITEENABLE, ALL_CHANNELS, RS_DEPTHBIAS, 0,
    RS_SLOPESCALEDEPTHBIAS, 0 ],
  // RM_PREPASS_COLOR - tests equal against the prepass depth and never writes.
  [ RS_CULLMODE, CULLMODE_CW, RS_FILLMODE, FM_SOLID, RS_ALPHABLENDENABLE, FALSE,
    RS_ALPHATESTENABLE, FALSE, RS_ZENABLE, TRUE, RS_ZWRITEENABLE, FALSE,
    RS_ZFUNC, CMP_EQUAL, RS_COLORWRITEENABLE, ALL_CHANNELS, RS_DEPTHBIAS, 0,
    RS_SLOPESCALEDEPTHBIAS, 0, RS_SEPARATEALPHABLENDENABLE, FALSE ]
].map(pairs => Object.freeze(pairs)));


// Carbon seeds this table with RM_COUNT built-in rendering-mode setups, so
// handle `i` IS mode `i` for i < RM_COUNT (Tr2EffectStateManager.cpp:397-410),
// and truncates back to them on device loss rather than emptying (:1012).
// The mode state lists are not ported yet, so the slots are reserved rather
// than filled: reserving now keeps every later handle stable when they land.
// Slot 0 carries RM_ANY's genuinely empty list, which is what makes an
// unauthored setup intern to 0 exactly as Carbon's does.
const renderStateSetups = STANDARD_MODE_PAIRS.map(keyValues => ({
  keyValues,
  setup: Tr2RenderStateSetup.fromKeyValues(keyValues)
}));

/**
 * Whether two byte sequences are identical.
 *
 * Carbon compares size then `memcmp` over the whole body
 * (Tr2EffectStateManager.cpp:487-491) - never by pointer, so two identical
 * bodies read from different offsets still collapse to one entry.
 *
 * @param {Uint8Array} first Left bytes.
 * @param {Uint8Array} second Right bytes.
 * @returns {boolean} Whether the bytes match.
 */
function isSameBytecode(first, second)
{
  if (first === second) return true;
  if (!first || !second || first.length !== second.length) return false;
  for (let index = 0; index < first.length; index += 1)
  {
    if (first[index] !== second[index]) return false;
  }
  return true;
}

/**
 * A canonical key for a stage's static sampler signature.
 *
 * Carbon compares `signature.samplers` and nothing else
 * (Tr2EffectStateManager.cpp:493). Registers, pipeline inputs and thread-group
 * size deliberately do not participate, which is why two effects sharing
 * bytecode but declaring different registers collapse to one entry and the
 * second signature is discarded. That is Carbon's behaviour, reproduced.
 *
 * @param {Map|null} samplers Sampler setup map keyed by register index.
 * @returns {string} Canonical identity.
 */
/**
 * A canonical key for the backend block riding a stage's signature, so two passes with the same bytecode and
 * different blocks intern as two shaders: the key the block was read with (programBytesKey), its length and hash.
 *
 * @param {object|null} block `{ bytes, size, key }`, or nothing.
 * @returns {string} The key; empty for no block.
 */
function backendBlockKey(block)
{
  if (!block || !block.bytes.length) return "";
  return block.key;
}

function samplerSignatureKey(samplers)
{
  if (!samplers || typeof samplers.entries !== "function") return "[]";
  const entries = [ ...samplers.entries() ]
    .map(([ register, setup ]) => [
      Number(register),
      // Carbon compares the setups themselves (Tr2EffectStateManager.cpp:490); their own fields are the key.
      setup ?? null
    ])
    .sort((left, right) => left[0] - right[0]);
  return JSON.stringify(entries);
}

function failState(message)
{
  const error = new Error(`Tr2EffectStateManager: ${message}`);
  error.code = "CJS_EFFECT_STATE_INVALID";
  throw error;
}

/** Tracks the portable render, stream, buffer, viewport, and override state used while applying an effect, owns the process-wide shader, shader-program and render-state registration tables its handle fields index, and filters redundant binds out of the Apply* surface that carries those handles to the abstraction layer. */
@meta.define({
  notOwned: [
    "renderContext"
  ], name: "Tr2EffectStateManager", carbon: "Tr2EffectStateManager" })
export class Tr2EffectStateManager
{

  /**
   * Ours: when WebGL2 links an effect's shader programs. FIRST_USE (the
   * default) links each at its first draw; EFFECT_READ starts every program's
   * link while the effect is read, as Carbon creates them
   * (Tr2EffectStateManager.cpp:572-574). See registerShaderHandles.
   */
  @meta.setting({
    name: "webgl2ProgramLinking",
    category: SettingCategory.DEVICE,
    backend: SettingBackend.WEBGL2,
    enum: Webgl2ProgramLinking
  })
  static webgl2ProgramLinking = Webgl2ProgramLinking.FIRST_USE;

  /** Ours: programs started at effect read whose link has not finished: `{ program, effect }`. */
  static _pendingLinks = [];

  /** Ours: the timer polling _pendingLinks, or null when none is pending. */
  static _pendingLinkTimer = null;

  /** m_renderContext (Tr2RenderContext&) */
  @type.object.ref("Tr2RenderContext")
  renderContext = null;

  /** m_perObjectConstantBuffers (Tr2ConstantBufferAL) */
  perObjectConstantBuffers = null;

  // Carbon's CurrentValues and RenderStates are PRIVATE nested structs
  // (Tr2EffectStateManager.h:171-206), and nothing serializes a state manager:
  // it is a runtime object, not a resource. The generator had flattened both
  // structs into schema properties, which declared persisted defaults for state
  // that is neither persisted nor reachable from outside. They are private
  // instance fields here, in Carbon's own shape.

  /** m_currentValues - the redundancy cache (.h:193). */
  _currentValues = NewCurrentValues();

  /** m_isManagedRendering (.h:195). */
  _isManagedRendering = false;

  /**
   * m_renderStateOverrides (.h:209), as FLAGS rather than as value tables.
   *
   * Carbon holds an array of `const uint32_t*` indexed by render state, each
   * pointing at a table indexed by the AUTHORED VALUE, and resolves authored
   * pairs through it at apply time (cpp:722-753). It caches the resolved pairs
   * per setup behind a dirty flag because it re-resolves on every draw.
   *
   * Ours cannot use that table: a registered setup is interpreted ONCE at
   * registration into named values, so there are no raw pairs left to index.
   * The equivalent tables live in interpreted space on Tr2RenderStateSetup, and
   * this holds only which of them apply. Carbon's per-setup cache has no
   * counterpart either, and needs none: the projection feeds a pipeline key
   * that already includes the flags' effect, so the two variants are distinct
   * cache entries rather than one entry that must be invalidated.
   *
   * Wireframe (`SetWireframeRendering`, cpp:801-812). Carbon overrides
   * RS_FILLMODE; neither browser backend has a fill mode (no equivalent of
   * `glPolygonMode`), so that render-state route cannot be projected. Ours uses
   * LINE TOPOLOGY (route (a)) over barycentric
   * edges in the fragment shader:
   *
   *   - this flag is stored here and read by `Tr2RenderContext.SubmitGeometry`;
   *   - an indexed triangle-list batch with a geometry source draws TOP_LINES
   *     over its LOD's edge list instead, area (start, count) mapping to
   *     (start * 2, count * 2) (`TriGeometryResAllocations.ResolveWireframeDraw`);
   *   - the edge list is built lazily from the retained CPU indices on the
   *     first wireframe draw, allocated in the shared geometry buffer, and
   *     freed with the LOD's other allocations by `TriGeometryRes.ReleasePayload`;
   *   - a LOD with no CPU indices logs once and draws solid.
   *
   * Not covered: batches without a geometry source (line sets, sprites,
   * particles, the debug renderer) draw as they are. Carbon's override also
   * reaches them, through the fill mode.
   */
  _overrides = { invertedDepthTest: false, invertedCullMode: false, wireframe: false };

  /**
   * A copy of `_overrides` that is never changed, handed to the render context with each setup, which may keep it.
   * It is made again only after an override changes, rather than on every apply.
   */
  _overridesSnapshot = null;

  /**
   * Ours: the last setup this manager handed its context's backend, which is what a D3D device would hold: the
   * states a draw under RM_ANY keeps (`_OverMode`). One per manager, so one per render context; null until the first
   * apply and again after the device's resources are released, as a new D3D device starts from its defaults.
   */
  _appliedSetup = null;

  /** m_renderTargetWidth (int) */
  @type.int32
  renderTargetWidth = 0;

  /** m_renderTargetHeight (int) */
  @type.int32
  renderTargetHeight = 0;

  /** m_viewport (CTriViewport): a default TriViewport until one is set (TriViewport.h:21-24). */
  @type.rawStruct("CTriViewport")
  viewport = { x: 0, y: 0, width: 1, height: 1, minZ: 0, maxZ: 1 };

  /** m_viewportOnDevice (Tr2Viewport) */
  viewportOnDevice = null;

  /** m_viewportStack (std::list<CTriViewport>) */
  @type.rawStruct("std::list<CTriViewport>")
  viewportStack = [];

  /**
   * m_viewportSizeVar (Tr2Variable), registered by {@link Tr2EffectStateManager#Initialize}
   * (Tr2EffectStateManager.cpp:631-637). Booster depth UVs divide by
   * ViewportSize.xy, so an unregistered variable leaves their
   * non-autoregistered b0 at zero.
   *
   * Adapted: Carbon embeds a Tr2Variable by value; there is no JS Tr2Variable
   * class, so the member is null until Initialize stores the global store's
   * variable.
   */
  @type.rawStruct("Tr2Variable")
  viewportSizeVar = null;

  /** Tr2EffectStateManager::RenderingMode (Tr2EffectStateManager.h:59) */
  static RenderingMode = RenderingMode;

  /**
   * Carbon's failure and unset handle (`UNKNOWN`, Tr2EffectStateManager.h:56).
   *
   * The same numeric value is spelled `UNINITIALIZED_DECLARATION` (.h:81) and
   * `Tr2EffectStageInput::INVALID` (Tr2EffectDescription.h:172). It must stay
   * `0xFFFFFFFF` rather than `-1`, or the unsigned range checks below flip
   * sign.
   */
  static Unknown = UNKNOWN;

  /**
   * Bind an empty vertex layout (`NULL_DECLARATION`, .h:82).
   *
   * A meaningful value, not an error, and deliberately distinct from
   * `Unknown` - do not collapse the two.
   */
  static NullDeclaration = 0xFFFFFFFE;

  /**
   * Interns one shader stage's identity and returns its handle.
   *
   * Carbon `RegisterShader` (Tr2EffectStateManager.cpp:466-513) creates the
   * device object here, on the main-thread render context. We register at
   * prepare instead of at read, so this stores identity only and the engine
   * uses the handle when it realizes the shader.
   *
   * Dedupe is Carbon's exactly: stage type, then byte-for-byte body equality,
   * then the static sampler signature. A body registered under a different
   * stage type is a different entry, and so is the same body with different
   * samplers.
   *
   * @adapted Ours: interns the stage's identity (type, bytecode, sampler key and signature), keyed also on the backend
   *   block, and the shader path for the Tr2ShaderAL GetShaderProgram creates; Carbon creates the Tr2ShaderAL here on
   *   the main thread's context and returns UNKNOWN when Create fails, which an absent or empty bytecode stands for
   *   here. Added: stageType is coerced with Number, and signature defaults to null, which keys as no samplers and no
   *   block.
   * @param {number} stageType Carbon shader stage type.
   * @param {Uint8Array} bytecode Compiled stage body.
   * @param {string} bytecodeKey The body's identity key, worked out where it was read (programBytesKey), in the place
   *   of Carbon's size.
   * @param {object} [signature] Stage signature; only `samplers` participates.
   * @param {string} shaderPath The effect's path, the created shader's name.
   * @returns {number} Stable handle, or `Unknown` when the body is absent.
   */
  static registerShader(stageType, bytecode, bytecodeKey, signature = null, shaderPath)
  {
    if (!bytecode || bytecode.length === 0) return Tr2EffectStateManager.Unknown;

    const type = Number(stageType);
    // THE BACKEND BLOCK IS PART OF THE KEY. Carbon dedupes on bytecode and
    // samplers because the signature is derived from the bytecode; ours also
    // carries the pass's per-backend block on the signature, and two passes
    // can share a stage's bytecode while laying its bindings out differently.
    // Keyed on bytecode alone, the second pass compiled against the first
    // pass's block.
    const samplerKey = signature ? `${samplerSignatureKey(signature.samplers)}|${backendBlockKey(signature.backendBlock)}` : "[]|";

    // Fix (Tr2EffectStateManager.cpp:466-497; Carbon known defect CE-472): Carbon compares a new shader with every
    // registered one of its type, by size and a memcmp of the whole body, so each registration costs more as shaders
    // accumulate; the port looks the candidates up by type, the body's key (its length and hash, worked out once where
    // the body was read) and the sampler key, and compares only those. The handle found is the one the scan found: the
    // earliest registered match.
    const bucketKey = `${type}|${bytecodeKey}|${samplerKey}`;
    let bucket = shaderBuckets.get(bucketKey);
    if (bucket === undefined)
    {
      bucket = [];
      shaderBuckets.set(bucketKey, bucket);
    }
    for (let index = 0; index < bucket.length; index += 1)
    {
      if (isSameBytecode(shaders[bucket[index]].bytecode, bytecode)) return bucket[index];
    }

    // THE SIGNATURE IS KEPT, not just its sampler key. The key is the identity
    // half - two shaders with the same bytecode and different sampler bindings
    // are different shaders - but the signature itself is what a backend needs
    // to create a shader object, and dropping it here made the row unable to
    // produce one. Carbon does not face this: its row holds the created
    // Tr2ShaderAL, which carries the signature already.
    const handle = shaders.push({ stageType: type, bytecode, samplerKey, signature, shaderPath }) - 1;
    bucket.push(handle);
    return handle;
  }

  /**
   * Interns a program over already-registered stage handles.
   *
   * Carbon `RegisterShaderProgram` (Tr2EffectStateManager.cpp:545-579). The key
   * is the exact ordered handle list, so it is length- and order-sensitive:
   * `[vs, ps]` and `[ps, vs]` are two programs. Carbon's caller fills the array
   * in the effect file's stage order, not by stage type.
   *
   * @adapted Ours: interns the ordered handle list only; Carbon creates the Tr2ShaderProgramAL here and returns UNKNOWN
   *   when Create fails. Takes one array where Carbon takes a pointer and a count. Added: each handle is coerced with
   *   Number.
   * @param {number[]} shaderHandles Handles from `registerShader`.
   * @returns {number} Stable handle, or `Unknown` for an empty or stale list.
   */
  static registerShaderProgram(shaderHandles)
  {
    const handles = [ ...shaderHandles ].map(Number);
    if (handles.length === 0) return Tr2EffectStateManager.Unknown;
    // An out-of-range member also catches Unknown and INVALID, because both are
    // 0xFFFFFFFF and every table check is a range check rather than a sentinel
    // comparison (Tr2EffectStateManager.cpp:558-561).
    if (handles.some(handle => !(handle >= 0 && handle < shaders.length)))
    {
      return Tr2EffectStateManager.Unknown;
    }

    for (let handle = 0; handle < shaderPrograms.length; handle += 1)
    {
      const existing = shaderPrograms[handle].shaderHandles;
      if (existing.length !== handles.length) continue;
      if (existing.every((value, index) => value === handles[index])) return handle;
    }

    return shaderPrograms.push({ shaderHandles: handles }) - 1;
  }

  /**
   * Carbon RegisterShaderProgramOverride (Tr2EffectStateManager.cpp:581-627): the program made from the original
   * program's stages with its pixel shader replaced by the override program's, registered as any program is.
   *
   * The override's last pixel shader replaces the original's first; a second pixel shader in the original is replaced
   * by -1 stored in a uint32_t (cpp:617-623), which fails registration.
   *
   * @adapted Ours: interns the handle list, as registerShaderProgram does.
   * @param {number} originalProgram The program whose stages are kept.
   * @param {number} overrideProgram The program whose pixel shader replaces the original's.
   * @returns {number} The combined program's handle, or `Unknown` when either program is unknown, the override has no
   *   pixel shader, or the original has no stages.
   */
  static registerShaderProgramOverride(originalProgram, overrideProgram)
  {
    if (originalProgram >= shaderPrograms.length)
    {
      return Tr2EffectStateManager.Unknown;
    }
    if (overrideProgram >= shaderPrograms.length)
    {
      return Tr2EffectStateManager.Unknown;
    }

    let pixelShader = Tr2EffectStateManager.Unknown;
    const op = shaderPrograms[overrideProgram].shaderHandles;
    for (let i = 0; i < op.length; i++)
    {
      if (op[i] >= shaders.length)
      {
        return Tr2EffectStateManager.Unknown;
      }
      if (shaders[op[i]].stageType === ShaderStageType.PIXEL_SHADER)
      {
        pixelShader = op[i];
      }
    }
    if (pixelShader === Tr2EffectStateManager.Unknown)
    {
      return Tr2EffectStateManager.Unknown;
    }

    const args = Array.from(shaderPrograms[originalProgram].shaderHandles);
    for (let i = 0; i < args.length; i++)
    {
      if (args[i] >= shaders.length)
      {
        return Tr2EffectStateManager.Unknown;
      }
      if (shaders[args[i]].stageType === ShaderStageType.PIXEL_SHADER)
      {
        args[i] = pixelShader;
        pixelShader = 0xFFFFFFFF;
      }
    }
    if (args.length === 0)
    {
      return Tr2EffectStateManager.Unknown;
    }
    return Tr2EffectStateManager.registerShaderProgram(args);
  }

  /**
   * Interns a pass's authored render states and returns its handle.
   *
   * Carbon `RegisterRenderStateSetup` (Tr2EffectStateManager.cpp:442-464) keys
   * on the authored pairs flattened in render-state order, which its
   * `std::map` gives it for free. We sort explicitly and collapse duplicate
   * ids the same way.
   *
   * Keyed on the AUTHORED pairs rather than on the interpreted
   * `Tr2RenderStateSetup.Key()`, so handles match Carbon's numbering: a pass
   * that authors a state at its default value is a distinct setup there even
   * though it draws identically.
   *
   * @adapted Ours: takes the pass and keeps its interpreted setup beside the pairs, which are collapsed by state and
   *   sorted as Carbon's std::map orders them. Added: each state and value is coerced with Number.
   * @param {object} pass Reflected pass carrying `renderStateValues`.
   * @returns {number} Stable handle. This one never fails.
   */
  static registerRenderStateSetup(pass)
  {
    const authored = new Map();
    for (const entry of pass.renderStateValues)
    {
      authored.set(Number(entry.state), Number(entry.value));
    }

    const keyValues = [ ...authored.entries() ]
      .sort((left, right) => left[0] - right[0])
      .flat();

    for (let handle = 0; handle < renderStateSetups.length; handle += 1)
    {
      const existing = renderStateSetups[handle].keyValues;
      if (existing.length !== keyValues.length) continue;
      if (existing.every((value, index) => value === keyValues[index])) return handle;
    }

    return renderStateSetups.push({
      keyValues,
      setup: Tr2RenderStateSetup.fromPass(pass)
    }) - 1;
  }

  /**
   * Stamps every pass of a resolved shader with its registration handles.
   *
   * Carbon does this inside `Tr2EffectDescription::Read`
   * (Tr2EffectDescription.cpp:587-666), because there the shader body and the
   * registration tables are on the same side of the layering. Ours are not:
   * `Tr2Pass` belongs to the resource layer's reflection, and the resource
   * layer may not import Trinity. So the stamp happens at the Trinity boundary
   * instead, on the first rebuild that resolves a shader.
   *
   * Registration here interns identity and creates nothing, so it neither needs
   * a device nor makes the reflection graph device-dependent, and interning is
   * idempotent: re-stamping the same shader yields the same handles.
   *
   * Carbon creates the program while reading and a refused Create fails the
   * read, naming the effect (Tr2EffectStateManager.cpp:572-574,
   * Tr2EffectDescription.cpp:651-656). Ours creates per context
   * (GetShaderProgram), when webgl2ProgramLinking says:
   *
   * - FIRST_USE (default): at the program's first draw. A refused program logs
   *   once and skips its draws; the effect still reads good.
   * - EFFECT_READ: here, on the main thread's context. With
   *   KHR_parallel_shader_compile every link starts now and none is waited for,
   *   so a refusal cannot fail the read: it is reported, naming the effect, as
   *   soon as the driver knows (_PollPendingLinks). Without the extension a
   *   refusal is known now and reported now. The effect still reads good.
   *
   * @adapted Linking at read is a setting, defaulting to first use. Measured
   *   on a scene of five hulls and three clouds (107 programs, 61 drawn), with
   *   synchronous linking: a cold start took 2.8 s at first use and 4.9 s at
   *   read, a warm one 46 ms and 71 ms. A refusal is reported rather than
   *   failing the read, because parallel linking learns of it later.
   *
   * Program members are collected in the pass's retained file order, not by
   * stage type, because Carbon indexes its handle array by position while
   * reading (`shaderHandles[stageIx]`, Tr2EffectDescription.cpp:592) and the
   * program key is order-sensitive. `Tr2Pass.stageOrder` exists precisely
   * because that ordering is authored rather than derivable.
   *
   * @param {object} shader Resolved `Tr2Shader`.
   * @param {string} [effectPath] The effect being read, for a refusal report under EFFECT_READ.
   * @returns {object} The same shader, stamped.
   */
  static registerShaderHandles(shader, effectPath = "")
  {
    if (stampedShaders.has(shader)) return shader;

    const techniques = shader.GetEffect().techniques;

    for (const technique of techniques)
    {
      for (const pass of technique.passes)
      {
        const stageInputs = pass.stageInputs;
        const ordered = pass.stageOrder.length
          ? pass.stageOrder
          : stageInputs.map((_, stageType) => stageType).filter(stageType => stageInputs[stageType].exists);

        const programMembers = [];

        for (const stageType of ordered)
        {
          const stage = stageInputs[stageType];
          if (!stage.exists) continue;

          const program = stage.sourceProgram;
          const handle = Tr2EffectStateManager.registerShader(
            stageType,
            program ? program.bytes : null,
            program ? program.bytesKey : "",
            stage.signature,
            effectPath
          );

          stage.shader = handle;
          programMembers.push(handle);
        }

        pass.shaderProgram = Tr2EffectStateManager.registerShaderProgram(programMembers);
        pass.renderStates = Tr2EffectStateManager.registerRenderStateSetup(pass);
      }
    }

    // Carbon packs the sort key from the handles it has just assigned
    // (Tr2Shader.cpp:235-240); until they exist the key is unavoidably zero.
    shader.ProcessEffect();
    stampedShaders.add(shader);

    if (Tr2EffectStateManager.webgl2ProgramLinking === Webgl2ProgramLinking.EFFECT_READ)
    {
      Tr2EffectStateManager._LinkAtRead(techniques, effectPath);
    }

    return shader;
  }

  /**
   * Ours: starts every pass's program on the main thread's context, for
   * webgl2ProgramLinking EFFECT_READ. A refusal known now is reported now; a
   * link still running is polled until it is good or refused.
   *
   * @param {object[]} techniques The effect's techniques.
   * @param {string} effectPath The effect, for the report.
   */
  static _LinkAtRead(techniques, effectPath)
  {
    const context = Tr2RenderContext_GetMainThreadRenderContext();
    if (!context) return;
    const esm = context.GetEffectStateManager();
    for (const technique of techniques)
    {
      for (const pass of technique.passes)
      {
        const program = esm.GetShaderProgram(pass.shaderProgram);
        if (!program || !program.IsValid()) Tr2EffectStateManager._ReportRefusedLink(effectPath);
        else if (!program.IsGood()) Tr2EffectStateManager._pendingLinks.push({ program, effect: effectPath });
      }
    }
    Tr2EffectStateManager._SchedulePendingLinks();
  }

  /**
   * Ours: polls the links EFFECT_READ started, without waiting: a good one is
   * dropped, a refused one (no longer valid) is reported.
   */
  static _PollPendingLinks()
  {
    Tr2EffectStateManager._pendingLinkTimer = null;
    const pending = Tr2EffectStateManager._pendingLinks;
    for (let i = pending.length - 1; i >= 0; i--)
    {
      const { program, effect } = pending[i];
      if (program.IsGood()) pending.splice(i, 1);
      else if (!program.IsValid())
      {
        pending.splice(i, 1);
        Tr2EffectStateManager._ReportRefusedLink(effect);
      }
    }
    Tr2EffectStateManager._SchedulePendingLinks();
  }

  /**
   * Ours: polls again shortly while any link started at read is pending.
   *
   * @returns {void}
   */
  static _SchedulePendingLinks()
  {
    if (Tr2EffectStateManager._pendingLinkTimer !== null || !Tr2EffectStateManager._pendingLinks.length) return;
    Tr2EffectStateManager._pendingLinkTimer = globalThis.setTimeout(Tr2EffectStateManager._PollPendingLinks, 16);
  }

  /**
   * Ours: reports a program refused while its effect was read. The backend has
   * already logged why; this names the effect, as Carbon's failed read does
   * (Tr2EffectDescription.cpp:651-656).
   *
   * @param {string} effectPath The effect.
   */
  static _ReportRefusedLink(effectPath)
  {
    CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Effect '%s': a shader program was refused while reading it; its passes draw nothing", effectPath || "(unnamed)");
  }

  /**
   * The stable handle for a vertex declaration, interning it on first sight.
   *
   * Carbon `GetVertexDeclarationHandle` (Tr2EffectStateManager.cpp:863-877):
   * linear-scan the intern table for an equal definition, return its index, or
   * append and return the new index. The handle is what a batch carries and
   * what binning and sorting compare.
   *
   * WHY THE TABLE HOLDS A UNION and does not normalise at the door: Carbon's
   * signature admits only Tr2VertexDefinition, so its map is uniform. Ours
   * also interns payload element lists, which speak the PRODUCER's type
   * vocabulary ("Float32" + elementCount, not "FLOAT32_3") and carry no
   * ledger. Wrapping one into a definition would either fabricate ledger
   * values the byte arithmetic cannot derive from those type names, or
   * zero-fill them - and a zero ledger then fails Carbon's own equality
   * (which compares all four slots) against an authored definition with the
   * same items. Storing what arrived keeps interning correct across both
   * producers; isSameDefinition compares the ledger only when both sides
   * carry one. Revisit if CarbonVertexElements ever normalises type names.
   *
   * @adapted single-threaded, so no mutex; the layout object is kept per context, not in the row; plain element lists
   *   are interned too, and the row holds the caller's object where Carbon copies the definition. Added: the handle is
   *   memoised in a WeakMap against the definition's items or the element list, behind a typeof test that the key is an
   *   object.
   * @param {Array|Tr2VertexDefinition} elements A definition or plain element list.
   * @returns {number} Stable handle.
   */
  static getVertexDeclarationHandle(elements)
  {
    const key = elements.items ?? elements;
    const memoised = vertexLayoutHandles.get(key);

    if (memoised !== undefined) return memoised;

    let handle = vertexLayouts.findIndex(candidate => Tr2VertexDefinition.isSameDefinition(candidate, elements));

    if (handle < 0)
    {
      handle = vertexLayouts.push(elements) - 1;
    }

    if (typeof key === "object") vertexLayoutHandles.set(key, handle);

    return handle;
  }

  /**
   * The declaration a handle was interned from, or null for an unknown handle.
   *
   * Carbon `GetVertexDeclarationElements` (Tr2EffectStateManager.cpp:912-923)
   * copies the definition into an out parameter and returns a bool; returning
   * the interned identity or null is the same contract without the copy.
   *
   * @adapted returns the interned declaration itself or null, where Carbon copies it into an output reference and
   *   returns a bool; no mutex. Carbon's CCP_ASSERT on an out-of-range handle is a debug-build check and is not ported.
   * @param {number} handle Vertex-declaration handle.
   * @returns {Array|Tr2VertexDefinition|null} The interned declaration.
   */
  static getVertexDeclarationElements(handle)
  {
    return vertexLayouts[handle] ?? null;
  }

  /**
   * The identity a shader handle was interned from, or null when out of range.
   *
   * @param {number} handle Shader handle.
   * @returns {object|null} Interned identity.
   */
  static getShaderRecord(handle)
  {
    return shaders[handle] ?? null;
  }

  /**
   * The member handles a program was interned from, or null when out of range.
   *
   * Carbon `GetShaderProgram` (Tr2EffectStateManager.cpp:780-787) returns the
   * device object and null-checks at every call site; ours returns identity for
   * the engine to realize against.
   *
   * @param {number} handle Program handle.
   * @returns {object|null} Interned identity.
   */
  static getShaderProgramRecord(handle)
  {
    return shaderPrograms[handle] ?? null;
  }

  /**
   * The interpreted setup a render-state handle was interned from.
   *
   * Null for a reserved built-in slot that has no ported state list yet, and
   * for an out-of-range handle.
   *
   * @param {number} handle Render-state handle.
   * @returns {Tr2RenderStateSetup|null} Interpreted setup.
   */
  static getRenderStateSetup(handle)
  {
    const entry = renderStateSetups[handle];
    return entry ? entry.setup : null;
  }

  /**
   * The effective render state for a pass drawn in a rendering mode.
   *
   * Carbon does not choose between the two: `ApplyRenderStates` re-applies the
   * current mode's standard states and THEN the pass's own, every time
   * (Tr2EffectStateManager.cpp:703-720). So a pass authoring only a blend mode
   * still draws with its mode's depth, cull and colour-write, and reading the
   * pass alone yields a pipeline missing most of its state.
   *
   * Merging is concatenation because a repeated state id overwrites the earlier
   * one. RM_ANY contributes nothing, which is its meaning.
   *
   * @param {number} renderingMode A `RenderingMode` member.
   * @param {number} [handle] Registered pass render-state handle.
   * @returns {Tr2RenderStateSetup|null} Merged setup, or null when neither exists.
   */
  static resolveRenderStates(renderingMode, handle = Tr2EffectStateManager.Unknown)
  {
    const standard = STANDARD_MODE_PAIRS[renderingMode] ?? [];
    const entry = renderStateSetups[handle];
    const pass = entry ? entry.keyValues : null;

    // A handle inside the reserved range IS a mode, already covered by the
    // standard half; merging it with itself would be harmless but confusing.
    if (!pass || handle < RenderingMode.RM_COUNT)
    {
      return standard.length ? Tr2RenderStateSetup.fromKeyValues(standard) : null;
    }

    return Tr2RenderStateSetup.fromKeyValues([ ...standard, ...pass ]);
  }


  /**
   * Drops every registered identity, as Carbon does on device loss.
   *
   * Carbon `ReleaseDeviceResources` (Tr2EffectStateManager.cpp:982-1023) clears
   * the shader and program tables and truncates the render-state table back to
   * its built-in modes, keeping handles 0..RM_COUNT-1 stable across a reset. It
   * leaves the vertex-layout table alone: only the device objects behind it are
   * invalidated, and the declarations survive.
   *
   * Every handle held on a pass is stale afterwards. Carbon's recovery is that
   * releasing the effect resource forces a re-parse and re-registration.
   *
   * Carbon deletes every `s_shaders` row and then every `s_shaderPrograms`
   * row before clearing them (cpp:995-1005). Ours realizes those values per
   * context (`GetShaderProgram`), so the same deletes are every context's
   * realized shaders, then every context's realized programs
   * (`realizedShaderMaps`): the numbers are reused by the next registration,
   * and an object left in any context's map would answer for it.
   *
   * @returns {void}
   */
  static releaseDeviceResources()
  {
    ClearShaders();

    // A cached null is a remembered refusal and owns nothing.
    for (const realizedPrograms of realizedShaderProgramMaps)
    {
      for (const program of realizedPrograms.values())
      {
        if (program) program.Destroy();
      }

      realizedPrograms.clear();
    }

    realizedShaderProgramMaps.clear();

    shaderPrograms.length = 0;
    renderStateSetups.length = RenderingMode.RM_COUNT;
  }

  /**
   * `Shutdown` (Tr2EffectStateManager.cpp:652-666): deletes every registered shader and shader library. The program
   * table is left as it is, as Carbon's is.
   *
   * Bug (Tr2EffectStateManager.cpp:652-666; Carbon known defect CE-497): effects keep their stamped shader and program
   * numbers, so after a re-initialise reuses those numbers an effect that lived through Shutdown draws with another
   * effect's shaders. Nothing calls Shutdown in Carbon or in ours, so no path reaches it.
   *
   * @adapted the shaders deleted are every context's realized ones (`realizedShaderMaps`), as in releaseDeviceResources; there is no shader-library table to clear (registerShaderLibrary)
   * @returns {void}
   * @carbon
   */
  Shutdown()
  {
    ClearShaders();
  }

  /**
   * `RegisterShaderLibrary` (Tr2EffectStateManager.cpp:515-534): interns a ray-tracing shader library's bytecode
   * (Tr2EffectDescription.cpp:675) and returns its handle.
   *
   * @notSupported the browser has no ray-tracing pipeline, so there are no shader libraries to register
   * @param {object} _bytecode The library bytecode; unused.
   * @returns {never}
   * @throws {Error} Always.
   * @carbon
   */
  static registerShaderLibrary(_bytecode)
  {
    throw new Error("Tr2EffectStateManager.registerShaderLibrary: the browser has no ray-tracing pipeline.");
  }

  /**
   * `GetShaderLibraryCode` (Tr2EffectStateManager.cpp:536-543): a registered shader library's bytecode, which only the
   * ray-tracing pipeline reads (Raytracing/Tr2RaytracingGeometry.cpp:94, :136).
   *
   * @notSupported the browser has no ray-tracing pipeline, so there are no shader libraries to read
   * @param {number} _handle A shader-library handle; unused.
   * @returns {never}
   * @throws {Error} Always.
   * @carbon
   */
  static getShaderLibraryCode(_handle)
  {
    throw new Error("Tr2EffectStateManager.getShaderLibraryCode: the browser has no ray-tracing pipeline.");
  }


  // ---------------------------------------------------------------------
  // The viewport family (Tr2EffectStateManager.cpp:1065-1245).
  //
  // TWO VIEWPORTS, AND THAT IS THE POINT. `viewport` is what the caller asked
  // for and is what `GetViewport` returns. `viewportOnDevice` is that CLIPPED
  // to the bound render target, and it is the only one the backend ever sees.
  // Carbon derives the second from the first on every set, so a caller may
  // author a viewport larger than its target and still produce a legal draw.
  //
  // The clip floors each edge at one pixel, with Carbon's reason attached:
  // "using zero edge length causes dx error". A browser refuses it too, so the
  // floor earns its place here rather than being D3D trivia.
  //
  // These live HERE and not on the render context because that is where Carbon
  // puts them: the context is the abstraction layer, and its `SetViewport`
  // takes the already-clipped device viewport.

  /** The render context this manager applies state to (Carbon's m_renderContext). */
  _renderContext = null;

  /**
   * Binds the render context this manager applies state through.
   *
   * Carbon constructs the manager as a member of the context
   * (`Tr2RenderContext.h:35`), so the pairing is fixed there; ours is composed,
   * so it is bound once and never rebound.
   *
   * @param {object} renderContext The owning render context.
   * @returns {Tr2EffectStateManager} This manager.
   */
  SetRenderContext(renderContext)
  {
    this._renderContext = renderContext;

    return this;
  }

  /**
   * Registers the `ViewportSize` global and resets the redundancy cache
   * (Tr2EffectStateManager.cpp:631-637). The owning context calls it from its
   * constructor, as Tr2RenderContextBase's does (Tr2RenderContext.cpp:110-112),
   * so the variable exists before any effect maps its constants.
   *
   * @adapted there is no JS `Tr2Variable` wrapper, so Carbon's
   *   `m_viewportSizeVar.Register( name, value )` registers through the global
   *   store and keeps the store's variable; a variable already reserved under the
   *   name is the one returned.
   * @returns {void}
   */
  Initialize()
  {
    this.viewportSizeVar = Tr2VariableStore.globalStore().RegisterVariableInternal(
      "ViewportSize", TriVariableContentType.TRIVARIABLE_FLOAT4, [ 0, 0, 1, 0 ]);

    this._currentValues = NewCurrentValues();
    this._isManagedRendering = false;
  }

  /**
   * Destroys every shader, program and vertex layout realized for this
   * manager's context and forgets them, so the next apply creates them
   * through whatever backend the context holds now.
   *
   * Called when the context's backend changes, on device loss and on context
   * teardown: the realized objects belong to the backend that made them, and
   * a WebGPU draw handed a stub program refuses the resource set built
   * against it.
   *
   * The release is Carbon's. `ReleaseDeviceResources` deletes every
   * `s_shaders` row and then every `s_shaderPrograms` row (cpp:998-1007), and
   * `Shutdown` deletes the shaders again at exit (cpp:652-666); each delete
   * runs the value's destructor, which drops its share of the implementation.
   * Carbon never deletes an `s_vertexLayoutMap` row: `DestroyDeviceResources`
   * (`TriDevice.cpp:592`) destroys the implementation behind it and the next
   * apply re-creates it (cpp:899-906). Ours drops the layout with its context,
   * so its share is released here too. JavaScript has no destructor, so each
   * value's `Destroy` releases the share explicitly, and the last share
   * destroys the backend object (WebGL2's `deleteShader` / `deleteProgram`).
   *
   * Ours (no blue stamp): Carbon's tables are one per process with one
   * backend; ours are per context because the backend can change under it.
   *
   * @returns {void}
   */
  ReleaseRealizedObjects()
  {
    if (!this._renderContext) return;

    // s_shaders (cpp:998-1002).
    for (const shader of (shaderObjects.get(this._renderContext) ?? new Map()).values()) shader.Destroy();

    // s_shaderPrograms (cpp:1003-1007). A cached null is a remembered refusal
    // and owns nothing.
    for (const program of (shaderProgramObjects.get(this._renderContext) ?? new Map()).values())
    {
      if (program) program.Destroy();
    }

    for (const layout of (vertexLayoutObjects.get(this._renderContext) ?? new Map()).values()) layout.Destroy();

    realizedShaderMaps.delete(shaderObjects.get(this._renderContext));
    realizedShaderProgramMaps.delete(shaderProgramObjects.get(this._renderContext));
    shaderObjects.delete(this._renderContext);
    shaderProgramObjects.delete(this._renderContext);
    vertexLayoutObjects.delete(this._renderContext);
  }

  /**
   * Carbon `ReleaseDeviceResources( s )` (Tr2EffectStateManager.cpp:982-1023),
   * which TriDevice calls on device loss and replacement. Only a release of
   * all storage does anything: unbind the streams and indices, reset the
   * redundancy cache, clear the shared shader, program and render-state tables,
   * and drop the per-object constant buffers.
   *
   * @adapted the shared tables are the static `releaseDeviceResources`, which
   *   also destroys the shaders and programs every context realized for them;
   *   the layouts realized for this context are dropped too
   *   (`ReleaseRealizedObjects`), and the per-object constant buffers are held
   *   on the render context, so they are destroyed there.
   * @param {number} s A `TriStorage` mask.
   * @returns {void}
   */
  ReleaseDeviceResources(s)
  {
    if ((s & TriStorageFlags.TRISTORAGE_ALL) !== TriStorageFlags.TRISTORAGE_ALL) return;

    this._ReleaseBufferBindings();
    this._currentValues = NewCurrentValues();
    this._appliedSetup = null;
    Tr2EffectStateManager.releaseDeviceResources();
    this.ReleaseRealizedObjects();

    // m_perObjectConstantBuffers[i] = Tr2ConstantBufferAL() (cpp:1018-1021): the
    // by-value handles are reset, not removed.
    for (const buffer of this._renderContext._perObjectConstantBuffers) buffer.Destroy();
  }

  /**
   * Binds a render target to a slot and refreshes the viewport for slot zero.
   *
   * Carbon's is `SetRenderTarget(index, rt, updateViewport, slice)`
   * (cpp:1133-1152): it sets through the abstraction layer, logs and returns
   * false when that fails, and then, for slot zero only, asks the CONTEXT for
   * the target's extent. Its comment says why the context and not the
   * texture: "don't use rt.GetWidth/Height, rt may be nullRT".
   *
   * @adapted the context's SetRenderTarget takes the slot before the target, and its GetRenderTargetSize returns the
   *   extent in an object where Carbon writes two output references.
   * @param {number} index Target slot.
   * @param {object|null} renderTarget The target.
   * @param {boolean} [updateViewport] Whether slot zero moves the viewport.
   * @param {number} [slice] The array slice or cube face to render into.
   * @returns {boolean} Whether the bind was accepted.
   */
  SetRenderTarget(index, renderTarget, updateViewport = true, slice = 0)
  {
    // SLICE IS CARBON'S FOURTH ARGUMENT (`Tr2EffectStateManager.h:147`) and it
    // was being dropped here. The WebGPU backend already accepts one, so a
    // caller rendering into a cascade or a cube face was silently writing
    // slice 0 - a correct-looking image in the wrong place.
    if (Failed(this._renderContext.SetRenderTarget(index, renderTarget, slice)))
    {
      CcpLog.CCP_LOGERR("Failed to set renderTarget to slot %d", index);
      return false;
    }

    if (index === 0 && updateViewport) this._RefreshRenderTargetViewport();

    return true;
  }

  /**
   * Carbon's PushRenderTarget( slot ) (cpp:1043): saves the target bound to a
   * slot and binds nothing, so it can be safely changed later.
   *
   * @adapted JavaScript has no overloads: Carbon's PushRenderTarget( slot ) under its own name; returns true where
   *   Carbon returns void.
   * @param {number} [slot] Target slot.
   * @returns {boolean} True.
   */
  PushRenderTarget__Current(slot = 0)
  {
    this._renderContext.PushRenderTarget(slot);
    return true;
  }

  /**
   * Carbon's PushRenderTarget( rt, slot ) (cpp:1048): saves the slot's target,
   * then binds rt. null is Carbon's default-constructed Tr2TextureAL, a real
   * argument that binds an EMPTY texture and so clears the slot
   * (`Tr2ShadowMap.cpp:238`, commented "empty texture").
   *
   * @adapted JavaScript has no overloads: Carbon's PushRenderTarget( rt, slot ) under its own name; returns true where
   *   Carbon returns void.
   * @param {object|null} renderTarget The target to bind after saving.
   * @param {number} [slot] Target slot.
   * @returns {boolean} True.
   */
  PushRenderTarget__TextureAL(renderTarget, slot = 0)
  {
    this._renderContext.PushRenderTarget(slot);
    this.SetRenderTarget(slot, renderTarget);
    return true;
  }

  /**
   * Carbon's bare PushRenderTarget, for literal ports: undefined or a number
   * as the first argument is the slot-only overload, anything else (null
   * included) is the texture overload. Engine code calls the specific names.
   *
   * @adapted JavaScript has no overloads: dispatches on the first argument to the two named forms, undefined or a
   *   number being the slot form, and returns the form's true where Carbon returns void.
   * @param {number|object|null} [first] The slot for the save-only overload, or the target to bind.
   * @param {number} [slot] Target slot, for the texture overload.
   * @returns {boolean} True.
   */
  PushRenderTarget(first = undefined, slot = 0)
  {
    return first === undefined || typeof first === "number"
      ? this.PushRenderTarget__Current(first ?? 0)
      : this.PushRenderTarget__TextureAL(first, slot);
  }

  /**
   * Restores the target saved for a slot and refreshes the viewport (cpp:1054-1063).
   *
   * @adapted returns whether a target was restored, where Carbon returns void.
   * @param {number} [slot] Target slot.
   * @returns {boolean} False when nothing was saved.
   */
  PopRenderTarget(slot = 0)
  {
    const popped = !Failed(this._renderContext.PopRenderTarget(slot));

    if (slot === 0) this._RefreshRenderTargetViewport();

    return popped;
  }

  /**
   * Binds the depth-stencil surface.
   *
   * @implemented
   * @param {object|null} depthStencil The surface, or null to unbind.
   * @returns {boolean} Whether the bind was accepted.
   */
  SetDepthStencilBuffer(depthStencil)
  {
    return !Failed(this._renderContext.SetDepthStencil(depthStencil));
  }

  /**
   * Carbon's PushDepthStencilBuffer() (h:149, cpp:1026-1029): saves the bound
   * depth-stencil and binds nothing (`TriStepPushDepthStencil.cpp:44`).
   *
   * @adapted JavaScript has no overloads: Carbon's PushDepthStencilBuffer() under its own name.
   * @returns {boolean} Whether the push succeeded.
   */
  PushDepthStencilBuffer__Current()
  {
    return !Failed(this._renderContext.PushDepthStencil());
  }

  /**
   * Carbon's PushDepthStencilBuffer( ds ) (h:150, cpp:1031-1036): saves the
   * bound depth-stencil, then binds ds; null, an explicitly EMPTY texture,
   * unbinds (`TriStepPushDepthStencil.cpp:48`).
   *
   * @adapted JavaScript has no overloads: Carbon's PushDepthStencilBuffer( ds ) under its own name.
   * @param {object|null} depthStencil The surface to bind after saving.
   * @returns {boolean} Whether the bind was accepted.
   */
  PushDepthStencilBuffer__TextureAL(depthStencil)
  {
    this._renderContext.PushDepthStencil();

    return this.SetDepthStencilBuffer(depthStencil);
  }

  /**
   * Carbon's bare PushDepthStencilBuffer, for literal ports: undefined is the
   * save-only overload, anything else (null included) the texture overload.
   * Engine code calls the specific names.
   *
   * @adapted JavaScript has no overloads: dispatches on the argument to the two named forms.
   * @param {object|null} [depthStencil] The surface to bind after saving; undefined saves only.
   * @returns {boolean} The named form's result.
   */
  PushDepthStencilBuffer(depthStencil = undefined)
  {
    return depthStencil === undefined
      ? this.PushDepthStencilBuffer__Current()
      : this.PushDepthStencilBuffer__TextureAL(depthStencil);
  }

  /**
   * Restores the saved depth-stencil.
   *
   * @adapted
   * @returns {boolean} False when nothing was saved.
   */
  PopDepthStencilBuffer()
  {
    return !Failed(this._renderContext.PopDepthStencil());
  }

  /**
   * Reads the bound target's extent and resets the viewport to it, the block SetRenderTarget and PopRenderTarget share
   * (cpp:1141-1149, :1058-1062). The backend applies the viewport as part of the target bind.
   *
   * @returns {void}
   */
  _RefreshRenderTargetViewport()
  {
    const size = this._renderContext.GetRenderTargetSize(0);

    if (Failed(size.result)) return;

    this.UpdateRenderTargetViewport(size.width, size.height);
  }

  /**
   * The viewport as authored, which is not necessarily the one being drawn.
   *
   * @implemented
   * @returns {object} The authored viewport.
   */
  GetViewport()
  {
    return this.viewport;
  }

  /**
   * The viewport actually handed to the backend, clipped to the render target.
   *
   * @implemented
   * @returns {object|null} The device viewport, or null before one is set.
   */
  GetDeviceViewport()
  {
    return this.viewportOnDevice;
  }

  /**
   * Carbon SetViewport( const TriViewport& ) (cpp:1103-1108): the six-member form with the viewport's members.
   *
   * @implemented
   * @param {TriViewport} viewport `{ x, y, width, height, minZ, maxZ }`.
   * @returns {void}
   */
  SetViewport(viewport)
  {
    this.SetViewport__Values(viewport.width, viewport.height, viewport.x, viewport.y, viewport.minZ, viewport.maxZ);
  }

  /**
   * Carbon SetViewport( int width, int height, int x, int y, float minZ, float maxZ ) (cpp:1110-1121): sets the
   * authored viewport, its four integers truncated as Carbon's int parameters are, and derives the device one.
   *
   * @adapted a new object replaces m_viewport, where Carbon assigns its members, so a viewport PushViewport saved keeps
   *   its values.
   * @param {number} width Width.
   * @param {number} height Height.
   * @param {number} x Left edge.
   * @param {number} y Top edge.
   * @param {number} minZ Near depth.
   * @param {number} maxZ Far depth.
   * @returns {void}
   */
  SetViewport__Values(width, height, x, y, minZ, maxZ)
  {
    this.viewport = { x: x | 0, y: y | 0, width: width | 0, height: height | 0, minZ, maxZ };

    this.SetupViewport();
  }

  /**
   * Sets the authored viewport to the whole render target.
   *
   * @implemented
   * @returns {void}
   */
  SetFullScreenViewport()
  {
    this.viewport = {
      x: 0,
      y: 0,
      width: this.renderTargetWidth,
      height: this.renderTargetHeight,
      minZ: 0,
      maxZ: 1
    };

    this.SetupViewport();
  }

  /**
   * Clips the authored viewport to the render target and hands it to the
   * backend (Tr2EffectStateManager.cpp:1221-1245).
   *
   * @adapted
   * @returns {void}
   */
  SetupViewport()
  {
    const authored = this.viewport;

    const x1 = authored.x + authored.width;
    const y1 = authored.y + authored.height;
    const x = Math.max(authored.x, 0);
    const y = Math.max(authored.y, 0);

    // ONE DEPARTURE, AND IT IS A REFUSAL TO INVENT. Carbon always has a render
    // target, so its extent is always known and the clip always applies. Ours
    // can be asked before anything is bound, and clipping to an extent of zero
    // would floor the viewport at ONE PIXEL - a frame that draws, in the wrong
    // place, silently. With no extent recorded the authored viewport passes
    // through unclipped; once a target is bound the clip is Carbon's exactly.
    const clipped = this.renderTargetWidth > 0 && this.renderTargetHeight > 0;

    this.viewportOnDevice = {
      x,
      y,
      // Floored at one: a zero edge is refused by the backend, not merely odd.
      width: clipped ? Math.max(Math.min(x1, this.renderTargetWidth) - x, 1) : authored.width,
      height: clipped ? Math.max(Math.min(y1, this.renderTargetHeight) - y, 1) : authored.height,
      minZ: authored.minZ,
      maxZ: authored.maxZ
    };

    // Carbon assigns a Vector4 of the AUTHORED extent and the target's
    // (cpp:1242). Note it uses the DEVICE extent in UpdateRenderTargetViewport
    // instead - transcribed as it stands rather than made consistent.
    this.viewportSizeVar.SetValue([
      authored.width,
      authored.height,
      this.renderTargetWidth,
      this.renderTargetHeight
    ]);

    this._renderContext.SetViewport(this.viewportOnDevice);
  }

  /**
   * Records the bound render target's extent and resets both viewports to it.
   *
   * Carbon writes both viewports directly here rather than going through
   * `SetupViewport`, and does NOT push to the backend: the target bind that
   * called this carries the viewport with it (cpp:1193-1214).
   *
   * @implemented
   * @param {number} width Render target width.
   * @param {number} height Render target height.
   * @returns {void}
   */
  UpdateRenderTargetViewport(width, height)
  {
    if (!(width > 0) || !(height > 0)) failState("a render target's viewport needs a non-zero extent");

    this.renderTargetWidth = width;
    this.renderTargetHeight = height;

    this.viewport = { x: 0, y: 0, width, height, minZ: 0, maxZ: 1 };
    this.viewportOnDevice = { x: 0, y: 0, width, height, minZ: 0, maxZ: 1 };
    this.viewportSizeVar.SetValue([ width, height, width, height ]);
  }

  /**
   * Saves the authored viewport.
   *
   * @implemented
   * @returns {void}
   */
  PushViewport()
  {
    this.viewportStack.push(this.viewport);
  }

  /**
   * Carbon PopViewport (cpp:1070-1078): restores the last saved viewport, deriving the device one again.
   *
   * Carbon known defect CE-471 (Tr2EffectStateManager.cpp:1072-1075): the empty stack is only asserted, and a release
   * build calls front() and pop_front() on the empty list, which is undefined behaviour with nothing defined to
   * reproduce; the port does nothing then.
   *
   * @adapted Carbon known defect CE-471: an empty stack restores nothing
   * @returns {void}
   */
  PopViewport()
  {
    if (this.viewportStack.length === 0)
    {
      return;
    }

    this.SetViewport(this.viewportStack.pop());
  }

  /**
   * Depth of the viewport save stack.
   *
   * @returns {number} Saved viewports.
   */
  GetStackSizeViewport()
  {
    return this.viewportStack.length;
  }

  /**
   * Releases the cache's shares of the bound vertex and index buffers.
   *
   * Carbon's `CurrentValues::Reset` assigns default `Tr2BufferAL` values over
   * them (cpp:423-428), and the assignment drops each share. JavaScript has
   * no destructor, so the shares are released explicitly.
   *
   * @returns {void}
   */
  _ReleaseBufferBindings()
  {
    const streams = this._currentValues.streams;
    for (let i = 0; i < streams.length; i++) streams[i].vertexBuffer.Destroy();
    if (this._currentValues.indexBuffer) this._currentValues.indexBuffer.Destroy();
    this._currentValues.indexBuffer = null;
  }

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
   * Releases the shaders, programs and layouts realized for this manager's context. Carbon's tables are process
   * statics that outlive every context; ours are per context, so they go when its manager ends.
   *
   * @param {object} [options] What Destruct was given.
   */
  OnDestruct(options)
  {
    this.ReleaseRealizedObjects();
  }

  /**
   * Explicitly releases values that Carbon releases with its state cache.
   *
   * Carbon: ~Tr2EffectStateManager, implicit: m_currentValues (trinity/trinity/Shader/Tr2EffectStateManager.h:193).
   * @adapted Preserves explicit release of cached AL buffer values in place of native member destruction.
   */
  _Destructor()
  {
    this._ReleaseBufferBindings();
    this._isManagedRendering = false;
  }

  /**
   * Begins a managed-rendering span, in which redundant applies are filtered.
   *
   * Carbon resets the redundancy cache and binds a default-constructed shader
   * program, which unbinds, before the span starts (cpp:672-676). Outside a
   * span nothing tracks what the device holds, so a stale cache would skip a
   * needed bind, and the unbind makes the device match the reset cache.
   *
   * The cull-mode argument is not a state to set: it selects mirroring, so
   * `CULLMODE_CCW` means "this span is mirrored" and `CULLMODE_NONE` leaves the
   * current setting alone. The default is Carbon's `CULLMODE_CW`
   * (`Tr2EffectStateManager.h:48`), so a bare call ends any mirroring a
   * previous span left behind; the reflection path, which draws into a
   * mirrored cube face, passes `CULLMODE_NONE` (`EveSpaceScene.cpp:1933`).
   *
   * @adapted no destructors: the cached buffer shares are released explicitly before the reset. Carbon's closing
   *   IsValid test, which returns either way, is not ported.
   * @param {number} [cullMode] A `CullMode` member.
   * @returns {void}
   */
  BeginManagedRendering(cullMode = CullMode.CULLMODE_CW)
  {
    ResetCurrentValues(this._currentValues);

    // m_renderContext.SetShaderProgram( Tr2ShaderProgramAL() ) (cpp:674).
    this._renderContext.SetShaderProgram(new Tr2ShaderProgramAL());

    this._isManagedRendering = true;

    if (cullMode === CullMode.CULLMODE_CW) this.SetInvertedCullMode(false);
    else if (cullMode === CullMode.CULLMODE_CCW) this.SetInvertedCullMode(true);
  }

  /**
   * Ends the span. The overrides survive it, as they do in Carbon.
   *
   * @implemented
   * @returns {void}
   */
  EndManagedRendering()
  {
    this._isManagedRendering = false;
  }

  /**
   * Whether redundant applies are currently being filtered.
   *
   * @returns {boolean}
   */
  IsManagedRendering()
  {
    return this._isManagedRendering;
  }

  /**
   * `AssignFrom` (Tr2EffectStateManager.cpp:1179-1191): takes another manager's span, overrides and rendering mode, as
   * a forked render context does (Tr2RenderContext.cpp:183).
   *
   * @adapted ours has no per-manager cache of setups to copy (registered setups are shared), and the overrides are the named flags (_overrides)
   * @param {Tr2EffectStateManager} other The manager to copy.
   * @returns {void}
   * @carbon
   */
  AssignFrom(other)
  {
    this.BeginManagedRendering();
    if (!other._isManagedRendering) this.EndManagedRendering();

    this._overrides.invertedDepthTest = other._overrides.invertedDepthTest;
    this._overrides.invertedCullMode = other._overrides.invertedCullMode;
    this._overrides.wireframe = other._overrides.wireframe;
    this._overridesSnapshot = null;

    this.ApplyStandardStates(other._currentValues.renderingMode);
  }

  /**
   * `SetupContextResources` (Tr2EffectStateManager.cpp:1165-1177): makes the layout of every interned vertex
   * declaration that has none, as a new render context does (Tr2RenderContext.cpp:201).
   *
   * @adapted the layouts are this manager's context's, as ours keeps a layout per context where Carbon's table holds one, made on the main thread's
   * @returns {void}
   * @carbon
   */
  SetupContextResources()
  {
    for (let handle = 0; handle < vertexLayouts.length; handle++)
    {
      this._RealizeVertexLayout(handle, Tr2EffectStateManager.getVertexDeclarationElements(handle));
    }
  }

  /**
   * `GetRenderTargetWidth` (Tr2EffectStateManager.cpp:1081-1084).
   *
   * @implemented
   * @returns {number} The bound render target's width.
   * @carbon
   */
  GetRenderTargetWidth()
  {
    return this.renderTargetWidth;
  }

  /**
   * `GetRenderTargetHeight` (Tr2EffectStateManager.cpp:1086-1089).
   *
   * @implemented
   * @returns {number} The bound render target's height.
   * @carbon
   */
  GetRenderTargetHeight()
  {
    return this.renderTargetHeight;
  }

  /**
   * `SetRenderStateOverride` (Tr2EffectStateManager.cpp:639-650): installs one render state's override; an unchanged
   * override does nothing, and a changed one marks the cached setups dirty. The three setters below call it
   * (cpp:801-856).
   *
   * @adapted the override is the named flag its render state maps to (RS_ZFUNC, RS_CULLMODE, RS_FILLMODE) where Carbon's is a value table, because a registered setup is interpreted once (_overrides); marking the setups dirty is dropping the overrides snapshot
   * @param {number} state RS_ZFUNC, RS_CULLMODE or RS_FILLMODE.
   * @param {boolean} overrides Whether the override applies.
   * @returns {void}
   * @carbon
   */
  SetRenderStateOverride(state, overrides)
  {
    const flag = OVERRIDE_FLAGS[state];
    if (this._overrides[flag] === overrides) return;
    this._overrides[flag] = overrides;
    this._overridesSnapshot = null;
  }

  /**
   * Draws this span with the depth comparison reversed.
   *
   * Carbon installs a table over RS_ZFUNC that swaps LESS with GREATER and
   * LEQUAL with GEQUAL, leaving NEVER, EQUAL, NOTEQUAL and ALWAYS untouched
   * (cpp:834-856). It is a per-manager setting rather than authored per pass,
   * because the same registered setup is drawn both ways.
   *
   * @adapted Ours: a named flag read by the interpreted setup's projection replaces Carbon's RS_ZFUNC override table;
   *   it goes through SetRenderStateOverride, as Carbon's table does.
   * @param {boolean} inverted
   * @returns {void}
   */
  SetInvertedDepthTest(inverted)
  {
    this.SetRenderStateOverride(RS_ZFUNC, !!inverted);
  }

  /**
   * @adapted Ours: reads the named flag, where Carbon tests its RS_ZFUNC override table entry.
   * @returns {boolean} Whether the depth comparison is reversed.
   */
  IsDepthTestInverted()
  {
    return this._overrides.invertedDepthTest;
  }

  /**
   * Draws this span mirrored, swapping the two winding orders and leaving NONE
   * alone (cpp:815-827).
   *
   * @adapted Ours: a named flag read by the interpreted setup's projection replaces Carbon's RS_CULLMODE override
   *   table; it goes through SetRenderStateOverride, as Carbon's table does.
   * @param {boolean} inverted
   * @returns {void}
   */
  SetInvertedCullMode(inverted)
  {
    this.SetRenderStateOverride(RS_CULLMODE, !!inverted);
  }

  /**
   * @adapted Ours: reads the named flag, where Carbon tests its RS_CULLMODE override table entry.
   * @returns {boolean} Whether the winding order is mirrored.
   */
  IsCullModeInverted()
  {
    return this._overrides.invertedCullMode;
  }

  /**
   * Draws this span as wireframe (cpp:800-812).
   *
   * Carbon sets an `RS_FILLMODE` override of
   * `{ 0, FM_POINT, FM_WIREFRAME, FM_WIREFRAME }` and clears it to turn the
   * mode off, using the same override machinery as the cull mode above. Ours
   * keeps the named flag rather than the raw table, for the reason the class
   * head gives: a registered setup is interpreted once, so there are no raw
   * pairs left to index.
   *
   * THE FLAG IS RECORDED HERE; NO BACKEND HONOURS IT YET. Neither browser API
   * has an equivalent of `glPolygonMode`, so Carbon's fill-mode route cannot be
   * projected - but wireframe does not need one (line topology, or barycentric
   * edges in the fragment shader). The blocker is which route to take.
   *
   * Until one is taken, `IsWireframeRendering` is the flag a backend must read,
   * and a backend that cannot honour it must REFUSE rather than draw solid.
   * A toggle that silently does nothing is the thing this must not become.
   *
   * @adapted Ours: a named flag replaces Carbon's RS_FILLMODE override table, because neither browser API has a fill
   *   mode; Tr2RenderContext.SubmitGeometry reads it and draws an indexed triangle list that has a geometry source as a
   *   line list, and every other batch draws solid. It goes through SetRenderStateOverride, as Carbon's table does.
   *   Returns the stored flag where Carbon returns void.
   * @param {boolean} enabled Whether to draw wireframe.
   * @returns {boolean} The flag as stored.
   */
  SetWireframeRendering(enabled)
  {
    this.SetRenderStateOverride(RS_FILLMODE, !!enabled);

    return this._overrides.wireframe;
  }

  /**
   * @returns {boolean} Whether this span is set to draw wireframe.
   */
  IsWireframeRendering()
  {
    return this._overrides.wireframe;
  }

  /**
   * Which of Carbon's render-state overrides this manager currently applies.
   *
   * This is where Carbon's DoApplyRenderStates would land, and deliberately
   * stops short of it. Carbon resolves authored pairs against its override
   * tables and submits them to the render context; a backend that bakes the
   * same states into a pipeline has no such call, and one that sets them
   * imperatively wants them in its own vocabulary. So the manager hands over
   * WHICH overrides are active and the backend's projection applies them - the
   * inversion tables live in interpreted space on Tr2RenderStateSetup, beside
   * the values they rewrite.
   *
   * Carbon's dirty-flagged per-setup cache has no counterpart and needs none: a
   * projected state set feeds a pipeline key that already includes the flags'
   * effect, so the two variants are distinct entries rather than one entry that
   * must be invalidated.
   *
   * @returns {{invertedDepthTest: boolean, invertedCullMode: boolean}} A copy.
   */
  GetRenderStateOverrides()
  {
    return { ...this._overrides };
  }

  /**
   * Records the rendering mode and returns whether its standard states must be
   * applied.
   *
   * Carbon re-applies the mode's states ahead of every pass setup rather than
   * restoring after one (cpp:703-719), which is why a pass's states leak into
   * whatever draws next without an intervening ApplyRenderStates. It then sets
   * the current setup to UNKNOWN, so the next ApplyRenderStates cannot be
   * filtered out.
   *
   * @adapted
   * @param {number} renderingMode A `RenderingMode` member.
   * @returns {boolean} Whether the mode carries states to apply.
   */
  ApplyStandardStates(renderingMode)
  {
    // THE PREDICATE IS CARBON'S, AND SO IS ACTING ON IT. This returned the
    // condition and applied nothing until 2026-09-09, so the base depth, cull
    // and colour-write block for every rendering mode was never set - and all
    // four callers discard the boolean, so nothing noticed. Carbon
    // (`cpp:790-799`):
    //
    //     if( rm > RM_ANY && rm < RM_COUNT ) { DoApplyRenderStates( uint32_t( rm ) ); }
    //
    // The mode IS the handle: the first RM_COUNT setup slots are the standard
    // states, which is why interned registration begins after RM_COUNT.
    const carriesStates = renderingMode > RenderingMode.RM_ANY && renderingMode < RenderingMode.RM_COUNT;

    if (carriesStates) this.DoApplyRenderStates(renderingMode);

    this._currentValues.renderingMode = renderingMode;
    this._currentValues.renderStateSetup = Tr2EffectStateManager.Unknown;

    // Carbon returns void; the boolean is kept because callers already take it,
    // and it now reports what was applied rather than what could have been.
    return carriesStates;
  }

  /**
   * Applies a render-state setup to the backend.
   *
   * Carbon (`cpp:703-720`) filters a redundant handle inside a managed span,
   * then does TWO things: re-applies the current rendering mode's standard
   * states, and only then the pass's own. Reading a pass's states alone yields a
   * pipeline missing most of its state, which is why the order is transcribed
   * rather than simplified.
   *
   * @adapted
   * @param {number} handle Render-state handle.
   * @returns {boolean} False when the handle is already current in a managed span.
   */
  ApplyRenderStates(handle)
  {
    if (this._isManagedRendering && handle === this._currentValues.renderStateSetup) return false;

    if (handle < Tr2EffectStateManager.getRenderStateSetupCount())
    {
      this.ApplyStandardStates(this._currentValues.renderingMode);
      this.DoApplyRenderStates(handle);

      this._currentValues.renderStateSetup = handle;

      return true;
    }

    this._currentValues.renderStateSetup = handle;

    return false;
  }

  /**
   * Resolves a setup against the current overrides and hands it to the backend.
   *
   * Carbon `DoApplyRenderStates` (`cpp:722-755`) walks the registered
   * state-PAIR list substituting `m_renderStateOverrides[state][value]`, caches
   * the resolved list per setup behind a dirty flag, and calls
   * `m_renderContext.SetRenderStates( &kv[0], kv.size() / 2 )`.
   *
   * OURS RESOLVES A PROJECTION RATHER THAN A PAIR LIST, for the reason the class
   * head gives: a registered setup is interpreted ONCE at registration, so there
   * are no raw pairs left to index. The override tables live in interpreted
   * space on `Tr2RenderStateSetup`, whose `GetWebgpuRecipe` already accepts
   * `invertedDepthTest` and `invertedCullMode`. Same substitution, one layer up.
   *
   * CARBON'S PER-SETUP CACHE HAS NO COUNTERPART HERE, and adding one would be
   * cargo. Carbon caches because it performs the substitution itself and the
   * result is a list it would otherwise rebuild every draw. We substitute
   * nothing - the setup and the overrides go to the backend, which projects
   * them - and the projection's result is already cached by the pipeline cache,
   * keyed on the recipe the overrides changed. Two caches for one derivation is
   * how they fall out of step.
   *
   * WIREFRAME REFUSES HERE, and that is the answer to this class's own note
   * about the toggle. `GetWebgpuRecipe` throws for any fill mode but solid,
   * because WebGPU has no `glPolygonMode` - so the flag reaches a backend that
   * says it cannot honour it, rather than being quietly dropped.
   *
   * @adapted hands the setup and a copy of the overrides to the backend, which projects them, where Carbon substitutes them itself.
   * @param {number} handle Render-state handle.
   * @returns {boolean} Whether a setup reached the backend.
   */
  DoApplyRenderStates(handle)
  {
    const setup = Tr2EffectStateManager.getRenderStateSetup(handle);

    if (!setup || !this._renderContext) return false;

    this._overridesSnapshot ??= { ...this._overrides };

    this._appliedSetup = this._OverMode(handle, setup);

    return !Failed(this._renderContext.SetRenderStates(this._appliedSetup, this._overridesSnapshot));
  }

  /**
   * A pass setup carrying the current rendering mode's states underneath it.
   *
   * RENDER STATES ARE STICKY IN CARBON, and reproducing that is the whole point
   * of this method. Carbon sets them one at a time through D3D, so
   * `ApplyStandardStates` lays down the rendering mode's block and a pass setup
   * then speaks only for what it changes. Ours interprets a setup ONCE into a
   * complete projection, so handing the backend a pass setup REPLACED the mode's
   * block and turned the pass's silence into interpreted defaults.
   *
   * It cost a hull. RM_OPAQUE asks for `CULLMODE_CW` - cull the FRONT faces,
   * D3D's clockwise-is-front convention - and every `quadv5` pass authors no
   * cull at all, so the default `CULLMODE_CCW` culled the back ones instead.
   * Every EVE ship drew its own interior: right silhouette, wrong surfaces,
   * which is a genuinely hard thing to see. ccpwgl sets `CULL_CW` to
   * `gl.cullFace(gl.FRONT)` against `frontFace(CW)` and agrees exactly
   * (`Tw2Device.js:272,1343-1346,1604`).
   *
   * A MODE HANDLE IS NOT OVERLAID ON ITSELF: the first `RM_COUNT` slots ARE the
   * standard states, so those apply as they are.
   *
   * A MODE THAT CARRIES NO STATES (RM_ANY, or none yet) lays nothing down, so
   * in Carbon the pass's states go over whatever the device holds from earlier
   * draws: `RenderBatchesWithOverride` applies a batch's RM_ANY and then the
   * override's pass (`Tr2RenderContext.cpp:846-853`), and the earlier cull and
   * depth states stand. Here the pass setup goes over the last setup this
   * manager applied (`_appliedSetup`). That is per manager, so per context, as a
   * D3D context's state is; it persists across frames as a device's does; and
   * before any apply, or after the device's resources are released, the pass
   * setup stands alone, its unauthored states the interpreted defaults a new
   * device has.
   *
   * Merged setups are cached per mode and handle, or per base setup and handle,
   * so the backend keeps seeing one stable object and its redundant-apply check
   * still bites.
   *
   * @adapted WebGPU pipelines carry no state between draws: an RM_ANY pass goes over the last setup applied (Tr2RenderContext.cpp:846).
   * @param {number} handle The setup being applied.
   * @param {object} setup The interpreted setup for that handle.
   * @returns {object} The setup to hand the backend.
   */
  _OverMode(handle, setup)
  {
    const mode = this._currentValues.renderingMode;
    const carriesStates = mode > RenderingMode.RM_ANY && mode < RenderingMode.RM_COUNT;

    // Only a mode applying ITS OWN block is left alone. An earlier version
    // excluded every handle below RM_COUNT, which caught the reserved RM_ANY
    // slot - and a pass that registers no states gets exactly that handle, whose
    // interpreted setup is a full projection of DEFAULTS. Applying it over the
    // mode erased the mode.
    if (handle === mode) return setup;

    if (!carriesStates)
    {
      const base = this._appliedSetup;
      if (base === null) return setup;

      let merges = this._overApplied.get(base);
      if (!merges)
      {
        merges = new Map(); // alloc: once per distinct applied setup, which are interned or cached
        this._overApplied.set(base, merges);
      }
      let merged = merges.get(handle);
      if (!merged)
      {
        merged = Tr2RenderStateSetup.Overlay(base, setup);
        merges.set(handle, merged);
      }
      return merged;
    }

    // mode < RM_COUNT, so this is unique per mode and handle, and a number allocates nothing.
    const key = handle * RenderingMode.RM_COUNT + mode;
    const cached = this._overMode.get(key);

    if (cached) return cached;

    const merged = Tr2RenderStateSetup.Overlay(Tr2EffectStateManager.getRenderStateSetup(mode), setup);

    this._overMode.set(key, merged);

    return merged;
  }

  /** Merged mode-plus-pass setups, keyed by both handles. */
  _overMode = new Map();

  /** Merged applied-plus-pass setups for modes that carry no states, by base setup, then by handle. */
  _overApplied = new WeakMap();

  /**
   * Whether this shader program needs binding.
   *
   * Carbon updates the cached value only INSIDE the managed branch (cpp:758-771)
   * and this keeps that asymmetry: outside a span nothing tracks the device, so
   * recording a value there would let the next span's first bind be skipped.
   *
   * @adapted device objects belong to one context here: the program comes from GetShaderProgram, per context, and a
   *   program it refused binds the default one, as an out-of-range handle does. Returns false when filtered and true
   *   otherwise, where Carbon returns void.
   * @param {number} handle Shader-program handle.
   * @returns {boolean}
   */
  ApplyShaderProgram(handle)
  {
    if (this._isManagedRendering)
    {
      if (handle === this._currentValues.shaderProgram) return false;

      this._currentValues.shaderProgram = handle;
    }

    // IT BINDS. This recorded the handle and reached no backend until
    // 2026-09-09. Carbon `cpp:758-778`: an in-range handle sets the interned
    // program, and an out-of-range one sets a DEFAULT-CONSTRUCTED program -
    // which unbinds. Both halves are here, because the else branch is what
    // stops a span inheriting the previous span's program.

    const program = handle >= 0 && handle < shaderPrograms.length
      ? this.GetShaderProgram(handle)
      : null;

    this._renderContext.SetShaderProgram(program ?? new Tr2ShaderProgramAL());

    return true;
  }

  /**
   * Creates the backend's program for an interned handle, once.
   *
   * Carbon's row already HOLDS the created `Tr2ShaderProgramAL`
   * (`s_shaderPrograms[ix].first`), created at registration against the main
   * thread's context. Ours holds identity plus the bytecode and signature each
   * stage registered, and creates the `Tr2ShaderAL` and `Tr2ShaderProgramAL`
   * values on first use, per context, because the table is shared and a
   * program belongs to the backend that realized it.
   *
   * Carbon's `GetShaderProgram` (`Tr2EffectStateManager.cpp:780-787`), which
   * `ApplyShaderProgram` uses to select the active program; material program
   * overrides also read it before applying bindings (`Tr2Material.cpp:235`).
   *
   * @adapted device objects belong to one context here, so this is an instance method where Carbon's is static: the
   *   stage and program objects are created on first use, per context, where Carbon's row holds them, and a refused
   *   program is remembered as null. Added: a missing shader row is treated as a refused stage, and an absent signature
   *   is passed as null.
   * @param {number} handle A shader-program handle.
   * @returns {object|null} The realized program, or null when a stage refused.
   */
  GetShaderProgram(handle)
  {
    if (!(handle >= 0 && handle < shaderPrograms.length)) return null;

    const realized = shaderProgramObjects.get(this._renderContext) ?? new Map();
    const cached = realized.get(handle);

    // A cached NULL is a remembered refusal. Without this a program whose stage
    // failed to compile is rebuilt on every apply, which turns one bad shader
    // into per-draw work.
    if (cached !== undefined) return cached;

    // Carbon's RegisterShader / RegisterShaderProgram (cpp:500-509, 572-576):
    // one `Tr2ShaderAL` value per registered stage, shared by every program
    // that links it, linked into a `Tr2ShaderProgramAL` value; a refused
    // Create leaves no program (`CR_RETURN_VAL( ..., UNKNOWN )`). A refused
    // stage is not kept, as Carbon pushes no row for it (cpp:502-510).
    const realizedShaders = shaderObjects.get(this._renderContext) ?? new Map();
    const stages = [];

    shaderObjects.set(this._renderContext, realizedShaders);
    realizedShaderMaps.add(realizedShaders);

    for (let i = 0; i < shaderPrograms[handle].shaderHandles.length; i++)
    {
      const shaderHandle = shaderPrograms[handle].shaderHandles[i];
      let stage = realizedShaders.get(shaderHandle) ?? null;

      if (!stage)
      {
        const row = shaders[shaderHandle];

        stage = new Tr2ShaderAL();
        if (!row || Failed(stage.Create(row.stageType, row.bytecode, row.signature ?? null, row.shaderPath, this._renderContext))) { stages.length = 0; break; }

        realizedShaders.set(shaderHandle, stage);
      }

      stages.push(stage);
    }

    let program = null;

    if (stages.length > 0)
    {
      program = new Tr2ShaderProgramAL();
      if (Failed(program.Create(stages, stages.length, this._renderContext))) program = null;
    }

    realized.set(handle, program);
    shaderProgramObjects.set(this._renderContext, realized);
    realizedShaderProgramMaps.add(realized);

    return program;
  }

  /**
   * Whether this vertex declaration needs binding.
   *
   * @adapted device objects belong to one context here: the layout is kept per context and created on this manager's
   *   context, where Carbon creates it on the main thread's. Returns false when filtered or when the handle is
   *   uninitialized or unknown, where Carbon asserts and returns void, and true otherwise.
   * @param {number} handle Vertex-declaration handle.
   * @returns {boolean}
   */
  ApplyVertexDeclaration(handle)
  {
    if (this._isManagedRendering && handle === this._currentValues.vertexDeclaration) return false;

    this._currentValues.vertexDeclaration = handle;

    // IT BINDS. This recorded the handle and reached no backend until
    // 2026-09-09, so a draw ran with whatever layout the abstraction layer
    // last held. Carbon `cpp:879-910`: NULL_DECLARATION unbinds with a default
    // layout, otherwise the interned layout is created ON FIRST USE and set.
    //
    // Carbon holds a `Tr2VertexLayoutAL` value in its intern table and
    // creates it on first apply. Ours holds the same value, per context
    // because the table is shared and a layout belongs to the backend that
    // realized it (see vertexLayoutObjects).

    // TWO SENTINELS, AND THEY ARE NOT THE SAME ONE. Carbon asserts against
    // UNINITIALIZED_DECLARATION and unbinds on NULL_DECLARATION
    // (`cpp:886-893`); they are `~0u` and `~0u - 1`. This tested `Unknown` -
    // the UNINITIALIZED one - which meant a batch carrying NullDeclaration fell
    // past the unbind, found no elements for 0xFFFFFFFE, and bound nothing at
    // all. And because the redundancy cache was already written above, the
    // filter suppressed every retry, so the previous layout stuck. The field's
    // own docstring says "do not collapse the two"; collapsing them is exactly
    // what this did between two commits on 2026-09-09.
    if (handle === Tr2EffectStateManager.NullDeclaration)
    {
      this._renderContext.SetVertexLayout(new Tr2VertexLayoutAL());

      return true;
    }

    // Carbon ASSERTS here rather than handling it: applying an uninitialized
    // declaration is a caller defect. We have no assert, and binding nothing
    // while reporting success is what hid the bug above, so it reports failure.
    if (handle === Tr2EffectStateManager.Unknown) return false;

    const elements = Tr2EffectStateManager.getVertexDeclarationElements(handle);

    // A HANDLE THAT WAS NEVER INTERNED NAMES NOTHING. Carbon cannot reach this:
    // every declaration handle it holds came out of `getVertexDeclarationHandle`
    // and indexes its own table. Ours can be handed a bare number, and creating
    // a layout from null would make an empty definition look like a real one -
    // which the stub layout then reports as valid, because Carbon stores the
    // definition before checking it.
    if (!elements) return false;

    this._renderContext.SetVertexLayout(this._RealizeVertexLayout(handle, elements));

    return true;
  }

  /**
   * This context's layout for an interned declaration, made on first use; one whose Create refused is made again,
   * as Carbon's `if( !hvl.IsValid() ) hvl.Create( ... )` (cpp:899-906, :1171-1175) retries it.
   *
   * @param {number} handle The declaration's handle.
   * @param {Array<object>} elements Its elements.
   * @returns {Tr2VertexLayoutAL} The layout.
   */
  _RealizeVertexLayout(handle, elements)
  {
    const realized = vertexLayoutObjects.get(this._renderContext) ?? new Map();

    let layout = realized.get(handle) ?? null;

    if (!layout)
    {
      layout = new Tr2VertexLayoutAL();

      realized.set(handle, layout);
      vertexLayoutObjects.set(this._renderContext, realized);
    }

    if (!layout.IsValid()) layout.Create(elements, this._renderContext);

    return layout;
  }

  /**
   * Binds one vertex stream unless it is already bound.
   *
   * THE FILTER ONLY RUNS INSIDE A MANAGED SPAN (cpp:930-948). Outside one
   * nothing tracks what the device holds, so every call must reach it; a
   * cached value recorded there would let the next span skip a bind it needs.
   *
   * Carbon's suballocated-buffer overload just unpacks the allocation and calls
   * this, so it is not a second method here.
   *
   * @adapted JavaScript has no operator=, so the stream's buffer value takes the share through Assign; returns false
   *   when filtered and true otherwise, where Carbon returns void.
   * @param {number} stream The stream index.
   * @param {object} buffer A `Tr2BufferAL`.
   * @param {number} offset Byte offset into the buffer.
   * @param {number} stride Bytes per vertex.
   * @returns {boolean} False when the bind was filtered out as redundant.
   */
  ApplyStreamSource(stream, buffer, offset, stride)
  {
    const current = this._currentValues.streams[stream];

    if (this._isManagedRendering)
    {
      if (buffer.Equals(current.vertexBuffer) && offset === current.offset && stride === current.stride)
      {
        return false;
      }

      current.vertexBuffer.Assign(buffer);
      current.offset = offset;
      current.stride = stride;
    }

    this._renderContext.SetStreamSource(stream, buffer, offset, stride);

    return true;
  }

  /**
   * Carbon's one-argument ApplyIndexBuffer( indices ) (Tr2EffectStateManager.cpp:951-954):
   * binds the buffer with the stride its own description carries.
   *
   * @adapted JavaScript has no overloads: Carbon's ApplyIndexBuffer( indices ) forwards to ApplyIndexBuffer__Stride and
   *   returns its result.
   * @param {object} indices A `Tr2BufferAL`.
   * @returns {boolean} False when the bind was filtered out as redundant.
   */
  ApplyIndexBuffer(indices)
  {
    return this.ApplyIndexBuffer__Stride(indices, indices.GetDesc().stride);
  }

  /**
   * Carbon's ApplyIndexBuffer( indices, stride ) (Tr2EffectStateManager.cpp:961-979): binds
   * the index buffer unless it is already bound with that stride. A one-byte
   * stride logs Carbon's warning and still binds (cpp:963-966).
   *
   * @adapted
   * @param {object} indices A `Tr2BufferAL`.
   * @param {number} stride Bytes per index.
   * @returns {boolean} False when the bind was filtered out as redundant.
   */
  ApplyIndexBuffer__Stride(indices, stride)
  {
    if (stride === 1)
    {
      CcpLog.CCP_LOGWARN("Oh no! This is a big bug!");
    }

    if (this._isManagedRendering)
    {
      if ((indices === this._currentValues.indexBuffer || (indices && this._currentValues.indexBuffer && indices.Equals(this._currentValues.indexBuffer))) && stride === this._currentValues.indexStride)
      {
        return false;
      }

      const next = indices ? new Tr2BufferAL({ copy: indices }) : null;
      if (this._currentValues.indexBuffer) this._currentValues.indexBuffer.Destroy();
      this._currentValues.indexBuffer = next;
      this._currentValues.indexStride = stride;
    }

    this._renderContext.SetIndices__Stride(indices, stride);

    return true;
  }

  /**
   * The current redundancy cache, for a caller that must reason about what is
   * bound. A copy, because it is this class's private state.
   *
   * @returns {object}
   */
  GetCurrentValues()
  {
    return { ...this._currentValues, streams: this._currentValues.streams.map(s => ({ ...s })) };
  }

  /**
   * How many render-state handles are registered, which is the range
   * `ApplyRenderStates` checks against.
   *
   * @returns {number}
   */
  static getRenderStateSetupCount()
  {
    return renderStateSetups.length;
  }
}
