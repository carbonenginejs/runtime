import { TriDevice } from "../core/device/TriDevice.js";
import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Particle/Tr2GpuParticleSystem.h
// Source: trinity/trinity/Particle/Tr2GpuParticleSystem.cpp
// Source: trinity/trinity/Particle/Tr2GpuParticleSystem_Blue.cpp
import { IsMatch, INotify, CcpTime } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Hand-maintained from Carbon source, promoted out of generated intake.
//
// The GPU particle system: emitters queue emit requests during the scene
// update (`Emit`), the render driver runs `Update` once per frame after the
// scene update, and the scene draws it with `Render` after its transparent
// and distortion batches. Every stage is a compute effect the system's nine
// effect slots name (res:/fisfx/gpuparticles/system.black); the effects read
// the system's buffers through its local variable store.
//
// Carbon's structs are packed into the byte layouts its shaders read:
// `EmitterGpu` (112 bytes, the emit constant buffer's array element),
// `EmitterParamsGpu` (128 bytes, the `Emitters` structured-buffer stride) and
// the update constants (160 bytes).
import { type } from "#schema";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { RenderingMode, TriStorageFlags } from "#consts/graphics";
import { PixelFormat, ShaderType, Topology } from "#consts/render-context";
import { Tr2GpuBuffer } from "../core/device/Tr2GpuBuffer.js";
import { Tr2GpuStructuredBuffer } from "../core/device/Tr2GpuStructuredBuffer.js";
import { Tr2DeviceResource } from "../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../core/device/deviceResourceState.js";
import { IRenderCallback } from "../core/IRenderCallback.js";
import { Tr2Renderer, PER_OBJECT_VS } from "../core/Tr2Renderer.js";
import { Tr2RenderUtils } from "../core/Tr2RenderUtils.js";
import { Failed, Tr2ConstantBufferAL } from "#trinityal";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../core/context/Tr2RenderContext.js";
import { Tr2VariableStore } from "../core/variable/Tr2VariableStore.js";
import { Tr2EffectStateManager } from "../shader/Tr2EffectStateManager.js";
import { MAX_TURBULENCE_LENGTH, Tr2GpuParticleSystemEmitterParamsGpu } from "./Tr2GpuParticleSystemEmitterParamsGpu.js";
import { TriVariableContentType } from "../generated/trinityCore/enums.js";
import { Tr2GpuParticleSystemNoCompute } from "./Tr2GpuParticleSystemNoCompute.js";
import { Tr2ProfileTimer } from "../core/Tr2ProfileTimer.js";

/** Carbon DEFAULT_MAX_PARTICLES (cpp:19). */
const DEFAULT_MAX_PARTICLES = 1024 * 1024;

/** Carbon `const float MAXIMUM_FRAME_TIME = 1.f / 15.f` (cpp:21): the float clamp on a frame delta. */
const MAXIMUM_FRAME_TIME = Math.fround(1 / 15);

/** Carbon TURBULENCE_ANIMATION_SPEED (cpp:23). */
const TURBULENCE_ANIMATION_SPEED = 0.05;

/**
 * Carbon TRINITY_PLATFORM_MAX_CONSTANT_BUFFER_SIZE on dx11 and dx12
 * (`Tr2CapsALDx11.h:17`): a compile-time constant per backend there. The
 * shaders here are the dx11 translation, whose emit constant buffer is this
 * size, and it is WebGPU's guaranteed uniform binding size.
 */
const MAX_CONSTANT_BUFFER_SIZE = 64 * 1024;

/** sizeof(EmitterGpu) (Tr2GpuParticleSystem.h:72-94). */
const EMITTER_GPU_SIZE = 112;

/** sizeof(EmitterParamsGpu) (Tr2GpuParticleSystem.h:179-201). */
const EMITTER_PARAMS_GPU_SIZE = 128;

/** sizeof(ParticleData) (Tr2GpuParticleSystem.h:137-143). */
const PARTICLE_DATA_SIZE = 32;

/** sizeof(EmitterCBPrefix) (cpp:564-568). */
const EMITTER_CB_PREFIX_SIZE = 16;

/** Carbon emitsPerDispatch (cpp:571). */
const EMITS_PER_DISPATCH = Math.floor((MAX_CONSTANT_BUFFER_SIZE - EMITTER_CB_PREFIX_SIZE) / EMITTER_GPU_SIZE);

/** The byte offset of EmitterGpu::emitterSeed, which UpdateEmitterParams ORs the params index into. */
const EMITTER_SEED_OFFSET = 60;

/** The update dispatch's constants (cpp:419-436). */
const UPDATE_CB_SIZE = 160;

/** Carbon's constant-type mask for the compute stage (the ShaderType overload of FillAndSetConstants, Tr2RenderUtils.h:46-54). */
const COMPUTE_MASK = 1 << ShaderType.COMPUTE_SHADER;

/** The effect slots, as Blue names them; each is given the system's variable store. */
const EFFECT_SLOTS = [ "emit", "update", "render", "clear", "setDrawParameters", "setSortParameters", "sort", "sortStep", "sortInner" ];

/**
 * Carbon CheckEffect (cpp:51-54): whether the effect is usable.
 * Adapted: asks `IsGood()`, which also renews what the effect holds and is
 * false while its resource is not good (Tr2Effect.IsGood).
 *
 * @param {object|null} effect A Tr2Effect.
 * @returns {boolean} Whether it can be used now.
 */
function CheckEffect(effect)
{
  return !!effect && effect.IsGood();
}

/** Describes the GPU particle pipeline's capacity, visible-count controls, and compute and render effect stages. */
@be.define({
  name: "Tr2GpuParticleSystem",
  // Tr2GpuParticleSystem.h:25-29: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, INotify, IRenderCallback, Tr2DeviceResource ],
  // Tr2GpuParticleSystem_Blue.cpp:11-122, in Carbon's order.
  interfaces: [ IInitialize, INotify ],
  members: [
    [ be.ATTR, "emit", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "update", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "render", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "clear", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "setDrawParameters", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "setSortParameters", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "sort", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "sortStep", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "sortInner", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "enableEmit", be.READWRITE ],
    [ be.ATTR, "enableUpdate", be.READWRITE ],
    [ be.ATTR, "enableSort", be.READWRITE ],
    [ be.ATTR, "display", be.READWRITE ],
    [ be.ATTR, "maxParticles", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.PROP_RO, "emitTime" ],
    [ be.PROP_RO, "updateTime" ],
    [ be.PROP_RO, "sortTime" ],
    [ be.PROP_RO, "renderTime" ],
    [ be.ATTR, "updateVisibleCount", be.READWRITE ],
    [ be.ATTR, "visibleCount", be.READ ],
    [ be.PROP_RO, "hasParticles" ],
    [ be.METHOD, "Clear", be.WRAP ]
  ]
})
export class Tr2GpuParticleSystem extends IInitialize
{
  /** m_enableEmit (bool) [READWRITE] */
  @type.boolean
  enableEmit = true;

  /** m_enableRender (bool) [READWRITE] */
  @type.boolean
  display = true;

  /** m_enableSort (bool) [READWRITE] */
  @type.boolean
  enableSort = true;

  /** m_enableUpdate (bool) [READWRITE] */
  @type.boolean
  enableUpdate = true;

  /** m_updateVisibleCount (bool) [READWRITE] */
  @type.boolean
  updateVisibleCount = false;

  /** m_maxParticles (uint32_t) [READWRITE, PERSIST, NOTIFY]; the constructor's DEFAULT_MAX_PARTICLES (cpp:81). */


  @type.uint32
  maxParticles = DEFAULT_MAX_PARTICLES;

  /** m_visibleCount (uint32_t) [READ] */
  @type.uint32
  visibleCount = 0;

  /** m_clear (Tr2EffectPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2Effect")
  clear = null;

  /** m_emit (Tr2EffectPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2Effect")
  emit = null;

  /** m_sortInner (Tr2EffectPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2Effect")
  sortInner = null;

  /** m_sortStep (Tr2EffectPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2Effect")
  sortStep = null;

  /** m_sort (Tr2EffectPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2Effect")
  sort = null;

  /** m_render (Tr2EffectPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2Effect")
  render = null;

  /** m_update (Tr2EffectPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2Effect")
  update = null;

  /** m_setDrawParameters (Tr2EffectPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2Effect")
  setDrawParameters = null;

  /** m_setSortParameters (Tr2EffectPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2Effect")
  setSortParameters = null;

  /** The passes standing in for compute; see `_GetNoCompute`. */
  _noCompute = null;

  /**
   * m_particleData: per-particle data (ParticleData).
   *
   * @carbon
   */
  _particleData = null;

  /**
   * m_deadList: indices of dead particles, re-populated during Update and Clear.
   *
   * @carbon
   */
  _deadList = null;

  /**
   * m_visibleList: indices of visible (and alive) particles.
   *
   * @carbon
   */
  _visibleList = null;

  /**
   * m_drawParameters: DrawInstancedIndirect arguments.
   *
   * @carbon
   */
  _drawParameters = null;

  /**
   * m_sortParameters: the sort dispatch's indirect arguments.
   *
   * @carbon
   */
  _sortParameters = null;

  /**
   * m_emitterParamsBuffer: persistent emitter data (EmitterParamsGpu).
   *
   * @carbon
   */
  _emitterParamsBuffer = null;

  /**
   * m_counters: the dead and visible counts.
   *
   * @carbon
   */
  _counters = null;

  /**
   * m_emitterParamsIndex: params id to `{ index, hash, lifetime }`.
   *
   * @carbon
   */
  _emitterParamsIndex = new Map();

  /**
   * m_expiredEmitters: free slots in m_emitterParams.
   *
   * @carbon
   */
  _expiredEmitters = [];

  /**
   * m_emitterParams: the CPU mirror of the params buffer, EMITTER_PARAMS_GPU_SIZE bytes per entry.
   *
   * @carbon
   */
  _emitterParams = new Uint8Array(64 * EMITTER_PARAMS_GPU_SIZE);

  /** How many entries of `_emitterParams` are in use (m_emitterParams.size()). */
  _emitterParamsCount = 0;

  /**
   * m_emitRequests: the frame's emit requests. Records are kept and reused
   * (Tr2AddSafeGrowableBuffer grows and is cleared, not freed); only the first
   * `_emitRequestCount` are live.
   *
   * @carbon
   */
  _emitRequests = [];

  /** How many of `_emitRequests` are live. */
  _emitRequestCount = 0;

  /**
   * m_emitCB (Tr2GpuParticleSystem.h:241), held by value and created with the
   * system; invalid until FillAndSetConstants creates it at the size it needs
   * (Tr2RenderUtils.cpp:106-110, called at Tr2GpuParticleSystem.cpp:589).
   *
   * @carbon
   */
  _emitCB = new Tr2ConstantBufferAL();

  /**
   * m_updateCB (h:243), by value; filled at cpp:403 and cpp:451.
   *
   * @carbon
   */
  _updateCB = new Tr2ConstantBufferAL();

  /**
   * m_sortCB (h:245), by value; filled at cpp:671.
   *
   * @carbon
   */
  _sortCB = new Tr2ConstantBufferAL();

  /**
   * m_liveTime: time until the last particle in the system dies.
   *
   * @carbon
   */
  _liveTime = 0;

  /**
   * m_turbulenceOffset: turbulence origin offset in world space, from origin shifts.
   *
   * @carbon
   */
  _turbulenceOffset = vec3.create();

  /**
   * m_turbulenceAnimation: turbulence animation in local turbulence space.
   *
   * @carbon
   */
  _turbulenceAnimation = vec3.create();

  /**
   * m_clearRequested
   *
   * @carbon
   */
  _clearRequested = true;

  /**
   * m_previousTime (Be::Time, Blue 100ns ticks); -1 until the first Update.
   *
   * @carbon
   */
  _previousTime = -1;

  /**
   * m_variableStore: the local store the effects read the buffers from.
   *
   * @carbon
   */
  _variableStore = new Tr2VariableStore();

  /**
   * m_emitTimer (h:273): times EmitParticles on the GPU.
   *
   * @carbon
   */
  @type.object.embed("Tr2ProfileTimer")
  _emitTimer = new Tr2ProfileTimer();

  /**
   * m_updateTimer (h:274): times RunSimulation on the GPU.
   *
   * @carbon
   */
  @type.object.embed("Tr2ProfileTimer")
  _updateTimer = new Tr2ProfileTimer();

  /**
   * m_sortTimer (h:275): times Sort on the GPU.
   *
   * @carbon
   */
  @type.object.embed("Tr2ProfileTimer")
  _sortTimer = new Tr2ProfileTimer();

  /**
   * m_renderTimer (h:276): times Render on the GPU.
   *
   * @carbon
   */
  @type.object.embed("Tr2ProfileTimer")
  _renderTimer = new Tr2ProfileTimer();

  /** The emit constants: prefix plus EMITS_PER_DISPATCH emitters. */
  _emitData = new Uint8Array(EMITTER_CB_PREFIX_SIZE + EMITS_PER_DISPATCH * EMITTER_GPU_SIZE);

  /** The emit constants' prefix (EmitterCBPrefix: the count). */
  _emitPrefix = new DataView(this._emitData.buffer, 0, EMITTER_CB_PREFIX_SIZE);

  /** The update constants. */
  _updateData = new DataView(new ArrayBuffer(UPDATE_CB_SIZE));

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2GpuParticleSystem.h:25-29).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Infrastructure lives until explicit teardown, never idle purge. */
  _neverPurge = true;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: the whole second of Blue frame time of the last use; an integer, so reads never box. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;


  /**
   * Carbon's nested EmitterParamsGpu (Tr2GpuParticleSystem.h:179-201): the
   * persistent emitter parameters as the GPU reads them, 128 bytes, the
   * `Emitters` structured-buffer stride.
   *
   * A nested TYPE, held as a static the way class-owned types are. The Carbon
   * scanner lists its constructor as a native method of this class, and the
   * parity audit counts only methods, so the audit's
   * "omitted Tr2GpuParticleSystem.EmitterParamsGpu" is baselined: the member is
   * this type, and its constructor is `write`.
   *
   * @carbon
   */
  static EmitterParamsGpu = Tr2GpuParticleSystemEmitterParamsGpu;

  /**
   * Per-call scratch: the clear and
   * sort constants' four u32 words, and a frustum plane. No method here calls
   * back into another system while holding a slot.
   */
  static scratch = { words4_0: new Uint32Array(4), vec4_0: vec4.create() };

  /**
   * Carbon's constructor (cpp:79-104): the buffers and their variables, the
   * default capacity, then GPU time captured by all four timers.
   *
   * Infrastructure, one per scene: on Carbon's registry from here to `Destruct`, as the
   * Tr2DeviceResource base constructor registers (Tr2DeviceResource.cpp:10-13), and never
   * swept.
   */
  constructor()
  {
    super();
    TriDevice.RegisterResource(this);
    this.InitializeBuffers();
    this.RegisterVariables();
    this.SetMaxParticles(this.maxParticles);

    this._emitTimer.SetCaptureGpuTime(true);
    this._updateTimer.SetCaptureGpuTime(true);
    this._sortTimer.SetCaptureGpuTime(true);
    this._renderTimer.SetCaptureGpuTime(true);
  }

  /**
   * Ends this system's owned lifetime: detaches all effect stores as the native
   * destructor does (Tr2GpuParticleSystem.cpp:106-119), then unregisters as its
   * base destructor does (Tr2DeviceResource.cpp:15-18).
   *
   * JavaScript has no deterministic destructor, so the final owner calls this
   * explicitly. Device ReleaseResources is a separate reset operation. This
   * does not destroy buffers or effects that may still be shared by callers.
   *
   * Carbon: ~Tr2GpuParticleSystem (trinity/trinity/Particle/Tr2GpuParticleSystem.cpp:106-119).
   * @adapted Explicit Destroy releases by-value constant-buffer shares (Tr2GpuParticleSystem.h:241-245); the graph dispatches base teardown.
   * @adapted The existing no-compute backend owns extra rendering resources, released through its private helper.
   * @adapted Native reference buffers/effects (h:146-176) remain shared; CPU emitter records (h:225-237) need no active release.
   * @returns {void}
   */
  _Destructor()
  {
    if (this._variableStore)
    {
      this._variableStore = null;
      for (let i = 0; i < EFFECT_SLOTS.length; i++)
      {
        const slot = EFFECT_SLOTS[i];
        this.SetVariableStore(this[slot]);
      }
    }
    this._emitCB.Destroy();
    this._updateCB.Destroy();
    this._sortCB.Destroy();
    if (this._noCompute) this._noCompute.Destroy();
  }

  /**
   * Carbon InitializeBuffers (cpp:125-134): the GPU buffer objects, created empty.
   *
   * @implemented
   * @carbon
   */
  InitializeBuffers()
  {
    this._particleData = new Tr2GpuStructuredBuffer();
    this._deadList = new Tr2GpuStructuredBuffer();
    this._visibleList = new Tr2GpuStructuredBuffer();
    this._emitterParamsBuffer = new Tr2GpuStructuredBuffer();
    this._drawParameters = new Tr2GpuBuffer();
    this._sortParameters = new Tr2GpuBuffer();
    this._counters = new Tr2GpuBuffer();
  }

  /**
   * Carbon RegisterVariables (cpp:140-149): the buffers, by the names the
   * effects bind them under.
   *
   * @implemented
   * @carbon
   */
  RegisterVariables()
  {
    const store = this._variableStore;
    store.RegisterVariableInternal("ParticleBuffer", TriVariableContentType.TRIVARIABLE_GPUBUFFER, this._particleData);
    store.RegisterVariableInternal("DeadBuffer", TriVariableContentType.TRIVARIABLE_GPUBUFFER, this._deadList);
    store.RegisterVariableInternal("VisibleBuffer", TriVariableContentType.TRIVARIABLE_GPUBUFFER, this._visibleList);
    store.RegisterVariableInternal("DrawParameters", TriVariableContentType.TRIVARIABLE_GPUBUFFER, this._drawParameters);
    store.RegisterVariableInternal("SortParameters", TriVariableContentType.TRIVARIABLE_GPUBUFFER, this._sortParameters);
    store.RegisterVariableInternal("Emitters", TriVariableContentType.TRIVARIABLE_GPUBUFFER, this._emitterParamsBuffer);
    store.RegisterVariableInternal("ParticleCounters", TriVariableContentType.TRIVARIABLE_GPUBUFFER, this._counters);
  }

  /**
   * Carbon IInitialize::Initialize (cpp:151-167): every effect gets the local
   * store, and a loaded capacity other than the default is applied.
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    for (let i = 0; i < EFFECT_SLOTS.length; i++)
    {
      const slot = EFFECT_SLOTS[i];
      this.SetVariableStore(this[slot]);
    }
    if (this.maxParticles !== DEFAULT_MAX_PARTICLES) this.SetMaxParticles(this.maxParticles);
    return true;
  }

  /**
   * Carbon SetMaxParticles (cpp:169-178).
   *
   * Carbon quirk, kept: the four buffers' ReleaseResources is empty
   * (Tr2GpuStructuredBuffer.cpp:160-162, Tr2GpuBuffer.cpp:179-181) and
   * OnPrepareResources creates only invalid buffers, so buffers made at an
   * earlier capacity keep their size; only the dispatch sizes follow the new
   * value. A capacity loaded before the device exists is the one created.
   *
   * @implemented
   * @param {number} maxParticles The capacity.
   * @carbon
   */
  SetMaxParticles(maxParticles)
  {
    this.maxParticles = maxParticles >>> 0;
    this.PrepareResources();
    this.Clear();
  }

  /**
   * Carbon ReleaseResources (cpp:180-198): the constant buffers of the
   * released memory class, and a clear when managed memory goes.
   *
   * @implemented
   * @param {number} storage The TriStorage mask being released.
   * @carbon
   */
  ReleaseResources(storage)
  {
    // m_xCB = Tr2ConstantBufferAL() (cpp:182-192).
    if (storage & this._emitCB.GetMemoryClass()) this._emitCB.Destroy();
    if (storage & this._updateCB.GetMemoryClass()) this._updateCB.Destroy();
    if (storage & this._sortCB.GetMemoryClass()) this._sortCB.Destroy();
    if (storage & TriStorageFlags.TRISTORAGE_MANAGEDMEMORY) this.Clear();
  }

  /**
   * Carbon OnPrepareResources (cpp:200-242): each buffer that is not valid is
   * created, which asks for a clear; the emitter params are uploaded.
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  _OnPrepareResources()
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    const noCompute = this._GetNoCompute();
    if (noCompute)
    {
      noCompute.Prepare(DEFAULT_MAX_PARTICLES, renderContext);
      this.UpdateGpuEmitterParams(renderContext);
      return true;
    }

    const { GPU_WRITABLE, DRAW_INDIRECT } = Tr2GpuBuffer.CreationFlags;
    const structured = Tr2GpuStructuredBuffer.CreationFlag;

    if (!this._drawParameters.IsValid())
    {
      this._drawParameters.Create(4, PixelFormat.PIXEL_FORMAT_R32_UINT, GPU_WRITABLE | DRAW_INDIRECT, renderContext);
      this._drawParameters.SetName("GPU Particle Draw Params");
      this._clearRequested = true;
    }
    if (!this._sortParameters.IsValid())
    {
      this._sortParameters.Create(4, PixelFormat.PIXEL_FORMAT_R32_UINT, GPU_WRITABLE | DRAW_INDIRECT, renderContext);
      this._sortParameters.SetName("GPU Particle Sort Params");
      this._clearRequested = true;
    }
    if (!this._particleData.IsValid())
    {
      this._particleData.Create(this.maxParticles, PARTICLE_DATA_SIZE, structured.GPU_WRITABLE, renderContext);
      this._particleData.SetName("GPU Particles");
      this._clearRequested = true;
    }
    if (!this._deadList.IsValid())
    {
      this._deadList.Create(this.maxParticles, 4, structured.GPU_WRITABLE, renderContext);
      this._deadList.SetName("GPU Particle Dead List");
      this._clearRequested = true;
    }
    if (!this._visibleList.IsValid())
    {
      this._visibleList.Create(this.maxParticles, 8, structured.GPU_WRITABLE, renderContext);
      this._visibleList.SetName("GPU Particle Visible List");
      this._clearRequested = true;
    }
    if (!this._counters.IsValid())
    {
      this._counters.Create(2, PixelFormat.PIXEL_FORMAT_R32_SINT, GPU_WRITABLE, renderContext);
      this._counters.SetName("GPU Particle Counters");
      this._clearRequested = true;
    }
    this.UpdateGpuEmitterParams(renderContext);
    return true;
  }

  /**
   * Carbon OnModified (cpp:244-288): an effect slot that changed gets the
   * local store; a changed capacity is applied.
   *
   * @param {string} propertyName The Blue name that changed.
   * @returns {boolean} True.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    for (let i = 0; i < EFFECT_SLOTS.length; i++)
    {
      const slot = EFFECT_SLOTS[i];
      if (IsMatch(propertyName, slot)) this.SetVariableStore(this[slot]);
    }
    if (IsMatch(propertyName, "maxParticles")) this.SetMaxParticles(this.maxParticles);
    return true;
  }

  /**
   * Carbon SetVariableStore (cpp:290-298).
   *
   * @implemented
   * @param {object|null} effect A Tr2Effect.
   * @carbon
   */
  SetVariableStore(effect)
  {
    if (!effect) return;
    effect.StartUpdate();
    effect.SetVariableStore(this._variableStore);
    effect.EndUpdate();
  }

  /**
   * Carbon Clear (cpp:305-308): the clear happens during the next Update.
   *
   * @implemented
   */
  Clear()
  {
    this._clearRequested = true;
  }

  /**
   * Carbon Update (cpp:318-375): clears if asked, emits the frame's requests,
   * simulates, sorts and prepares the draw arguments.
   *
   * @implemented
   * @param {number} time The scene's update time (Be::Time, Blue 100ns ticks); the frame delta is TimeAsFloat of
   *   the tick difference.
   * @param {Float32Array|number[]} originShift The world origin shift since the previous frame.
   * @param {object} renderContext The Tr2RenderContext.
   * @carbon
   */
  Update(time, originShift, renderContext)
  {
    const noCompute = this._GetNoCompute();
    if (noCompute ? !noCompute.IsGood() : !CheckEffect(this.emit) || !CheckEffect(this.update) || !CheckEffect(this.clear) || !CheckEffect(this.setDrawParameters))
    {
      return;
    }

    let dt = (this._previousTime === -1 || !this.enableUpdate) ? 0 : CcpTime.timeAsFloat(time - this._previousTime);
    dt = Math.min(dt, MAXIMUM_FRAME_TIME);
    this._previousTime = time;

    if (this._clearRequested)
    {
      if (noCompute ? !noCompute.Clear(renderContext) : !this.DoClear(renderContext)) return;
      this._clearRequested = false;
      this._turbulenceOffset.fill(0);
    }

    const offset = this._turbulenceOffset;
    for (let i = 0; i < 3; i++)
    {
      let value = (offset[i] - originShift[i]) / MAX_TURBULENCE_LENGTH;
      value -= Math.floor(value);
      offset[i] = value * MAX_TURBULENCE_LENGTH;
    }

    this._turbulenceAnimation[2] += dt * TURBULENCE_ANIMATION_SPEED;

    this.ExpireEmitterParams(dt);
    if (this.enableEmit)
    {
      this.UpdateEmitterParams(renderContext);
      this.EmitParticles(renderContext);
    }
    this._emitRequestCount = 0;

    // No particles left alive.
    if (this._liveTime <= 0) return;

    if (noCompute)
    {
      noCompute.Simulate(dt, originShift, this._turbulenceOffset, this._turbulenceAnimation, false, renderContext);
      this._liveTime -= dt;
      return;
    }

    this.RunSimulation(dt, originShift, renderContext);

    this._liveTime -= dt;

    if (this.enableSort) this.Sort(renderContext);

    // The draw arguments for Render.
    Tr2Renderer.runComputeShader(this.setDrawParameters, 1, 1, 1, renderContext);

    this.UpdateLiveCount(renderContext);
  }

  /**
   * Carbon UpdateLiveCount (cpp:381-390): with `updateVisibleCount` on, maps the indirect draw arguments for reading
   * and stores their first word, the vertex count, divided by the six vertices a particle draws. A failed map leaves
   * the count as it was. The WebGPU backend answers the map one frame late (CjsWebgpuBufferAL.MapForReading).
   *
   * @implemented
   * @param {object} renderContext The Tr2RenderContext.
   * @carbon
   */
  UpdateLiveCount(renderContext)
  {
    if (this.updateVisibleCount)
    {
      const buffer = this._drawParameters.GetGpuBuffer(0);
      const { result, data } = buffer.MapForReading(renderContext);
      if (Failed(result)) return;
      this.visibleCount = Math.trunc(new DataView(data.buffer, data.byteOffset, 4).getUint32(0, true) / 6);
      buffer.UnmapForReading(renderContext);
    }
  }

  /**
   * Carbon DoClear (cpp:396-405): zeroes the counters and runs the clear
   * kernel over the whole particle buffer.
   *
   * @implemented
   * @param {object} renderContext The Tr2RenderContext.
   * @returns {boolean} Whether the clear kernel ran.
   * @carbon
   */
  DoClear(renderContext)
  {
    this._liveTime = 0;
    const { words4_0 } = Tr2GpuParticleSystem.scratch;
    words4_0.fill(0);
    renderContext.ClearUav(this._counters.GetGpuBuffer(0), words4_0);

    words4_0[0] = this._particleData.GetCount();
    Tr2RenderUtils.fillAndSetConstants(this._updateCB, words4_0, 16, COMPUTE_MASK, PER_OBJECT_VS, renderContext);
    return Tr2Renderer.runComputeShader(this.clear, 1, 1, 1, renderContext);
  }

  /**
   * Carbon RunSimulation (cpp:411-454): the update constants, the counter
   * reset technique, then the update kernel over the whole capacity, timed by
   * the update timer (cpp:413-414).
   *
   * @adapted the timer is renewed before it starts: our device resources register on use, where Carbon's register
   *   when made (Tr2DeviceResource.cpp:10-13).
   * @param {number} dt The frame time.
   * @param {Float32Array|number[]} originShift The world origin shift.
   * @param {object} renderContext The Tr2RenderContext.
   * @carbon
   */
  RunSimulation(dt, originShift, renderContext)
  {
    this._updateTimer.KeepAlive();
    this._updateTimer.Begin(renderContext);

    const { vec4_0 } = Tr2GpuParticleSystem.scratch;
    const numthreadsX = 16;
    const numthreadsY = 16;
    const data = this._updateData;
    const groupX = 32;
    const groupY = Math.max(Math.floor(this.maxParticles / 32 / numthreadsX / numthreadsY), 1);
    const groupZ = Math.max(Math.floor(this.maxParticles / 32 / 32 / numthreadsX / numthreadsY), 1);

    data.setUint32(0, groupX, true);
    data.setUint32(4, groupY, true);
    data.setUint32(8, groupZ, true);
    data.setFloat32(12, dt, true);
    for (let i = 0; i < 3; i++) data.setFloat32(16 + i * 4, originShift[i], true);
    data.setUint32(28, this._particleData.GetCount(), true);
    for (let i = 0; i < 3; i++) data.setFloat32(32 + i * 4, this._turbulenceOffset[i], true);
    data.setFloat32(44, 0, true);
    for (let i = 0; i < 3; i++) data.setFloat32(48 + i * 4, this._turbulenceAnimation[i], true);
    data.setFloat32(60, 0, true);
    for (let plane = 0; plane < 6; plane++)
    {
      Tr2Renderer.GetFrustumPlane(plane, vec4_0);
      for (let i = 0; i < 4; i++) data.setFloat32(64 + plane * 16 + i * 4, vec4_0[i], true);
    }

    Tr2RenderUtils.fillAndSetConstants(this._updateCB, data, UPDATE_CB_SIZE, COMPUTE_MASK, PER_OBJECT_VS, renderContext);
    Tr2Renderer.runComputeShader(this.update, "ClearCounters", 1, 1, 1, renderContext);
    Tr2Renderer.runComputeShader(this.update, groupX, groupY, groupZ, renderContext);
    this._updateTimer.End(renderContext);
  }

  /**
   * Carbon ExpireEmitterParams (cpp:461-480): counts down each params entry's
   * lifetime and frees the slots of those that ran out.
   *
   * @adapted Carbon walks a std::map in key order, so expired slots are freed
   *   in ascending-id order; a Map walks in insertion order. The order only
   *   decides which free slot the next new params entry reuses, and that slot
   *   is always rewritten before the GPU reads it.
   * @param {number} dt The frame time.
   * @carbon
   */
  ExpireEmitterParams(dt)
  {
    for (const [ id, entry ] of this._emitterParamsIndex)
    {
      if (entry.lifetime > 0)
      {
        entry.lifetime -= dt;
        if (entry.lifetime < 0)
        {
          this._expiredEmitters.push(entry.index);
          this._emitterParamsIndex.delete(id);
        }
      }
    }
  }

  /**
   * Carbon UpdateEmitterParams (cpp:486-532): gives each request's params a
   * slot, uploads the params when any changed, and extends the live time.
   *
   * @implemented
   * @param {object} renderContext The Tr2RenderContext.
   * @carbon
   */
  UpdateEmitterParams(renderContext)
  {
    let maxLiveTime = 0;
    let emitterBufferDirty = false;

    for (let r = 0; r < this._emitRequestCount; r++)
    {
      const request = this._emitRequests[r];
      const params = request.params;
      const lifeTime = Math.max(params[0], params[1]) + 1;
      maxLiveTime = Math.max(maxLiveTime, lifeTime);

      const found = this._emitterParamsIndex.get(request.id);
      let index;

      if (found === undefined)
      {
        let slot;
        if (!this._expiredEmitters.length)
        {
          slot = this._AppendEmitterParams();
        }
        else
        {
          slot = this._expiredEmitters.pop();
        }
        this._SetEmitterParams(slot, request.paramsBytes);
        this._emitterParamsIndex.set(request.id, { index: slot, hash: request.hash, lifetime: lifeTime });
        index = slot;
        emitterBufferDirty = true;
      }
      else
      {
        emitterBufferDirty ||= found.hash !== request.hash;
        found.hash = request.hash;
        found.lifetime = Math.max(found.lifetime, lifeTime);
        index = found.index;
        this._SetEmitterParams(found.index, request.paramsBytes);
      }

      request.emitterWords.setUint32(EMITTER_SEED_OFFSET, (request.emitterWords.getUint32(EMITTER_SEED_OFFSET, true) | index) >>> 0, true);
    }

    if (emitterBufferDirty) this.UpdateGpuEmitterParams(renderContext);
    this._liveTime = Math.max(this._liveTime, maxLiveTime);
  }

  /**
   * Carbon UpdateGpuEmitterParams (cpp:538-555): grows the params buffer to
   * hold the mirror (at least 64 entries) and uploads it.
   *
   * @implemented
   * @param {object} renderContext The Tr2RenderContext.
   * @carbon
   */
  UpdateGpuEmitterParams(renderContext)
  {
    const noCompute = this._GetNoCompute();
    if (noCompute)
    {
      noCompute.UpdateEmitterParams(this._emitterParams, this._emitterParamsCount * EMITTER_PARAMS_GPU_SIZE, renderContext);
      return;
    }

    const buffer = this._emitterParamsBuffer;

    if (!buffer.IsValid() || buffer.GetCount() < this._emitterParamsCount)
    {
      buffer.Create(Math.max(64, this._emitterParamsCount), EMITTER_PARAMS_GPU_SIZE, Tr2GpuStructuredBuffer.CreationFlag.CPU_WRITABLE, renderContext);
    }

    if (this._emitterParamsCount === 0) return;
    if (!buffer.IsValid()) return;

    const size = this._emitterParamsCount * EMITTER_PARAMS_GPU_SIZE;
    buffer.GetGpuBuffer(0).UpdateBuffer(0, size, this._emitterParams.subarray(0, size), renderContext);
  }

  /**
   * Carbon EmitParticles (cpp:562-598): the requests' emitters in batches of
   * EMITS_PER_DISPATCH, one emit dispatch per batch with a group per emitter,
   * timed by the emit timer (cpp:578-579).
   *
   * @adapted the timer is renewed before it starts: our device resources register on use, where Carbon's register
   *   when made (Tr2DeviceResource.cpp:10-13).
   * @param {object} renderContext The Tr2RenderContext.
   * @carbon
   */
  EmitParticles(renderContext)
  {
    this._emitTimer.KeepAlive();
    this._emitTimer.Begin(renderContext);

    const noCompute = this._GetNoCompute();
    if (noCompute)
    {
      noCompute.Emit(this._emitRequests, this._emitRequestCount, renderContext);
      this._emitTimer.End(renderContext);
      return;
    }

    const data = this._emitData;
    const prefix = this._emitPrefix;

    for (let i = 0; i < this._emitRequestCount; i += EMITS_PER_DISPATCH)
    {
      const count = Math.min(this._emitRequestCount - i, EMITS_PER_DISPATCH);
      prefix.setUint32(0, count, true);
      for (let j = 0; j < count; j++)
      {
        data.set(this._emitRequests[i + j].emitterBytes, EMITTER_CB_PREFIX_SIZE + j * EMITTER_GPU_SIZE);
      }

      Tr2RenderUtils.fillAndSetConstants(this._emitCB, data, EMITTER_CB_PREFIX_SIZE + count * EMITTER_GPU_SIZE, COMPUTE_MASK, PER_OBJECT_VS, renderContext);
      Tr2Renderer.runComputeShader(this.emit, count, 1, 1, renderContext);
    }
    this._emitTimer.End(renderContext);
  }

  /**
   * Carbon Sort (cpp:604-630): the sort arguments, an indirect pre-sort, then
   * incremental merges up to the capacity, timed by the sort timer (cpp:611-612).
   *
   * @adapted the timer is renewed before it starts: our device resources register on use, where Carbon's register
   *   when made (Tr2DeviceResource.cpp:10-13).
   * @param {object} renderContext The Tr2RenderContext.
   * @carbon
   */
  Sort(renderContext)
  {
    if (!CheckEffect(this.setSortParameters) || !CheckEffect(this.sort) || !CheckEffect(this.sortStep) || !CheckEffect(this.sortInner))
    {
      return;
    }

    this._sortTimer.KeepAlive();
    this._sortTimer.Begin(renderContext);

    Tr2Renderer.runComputeShader(this.setSortParameters, 1, 1, 1, renderContext);
    if (this._sortParameters.IsValid())
    {
      // Carbon passes the Tr2GpuBuffer through its operator Tr2BufferAL& (Tr2GpuBuffer.h:61).
      Tr2Renderer.runComputeShaderIndirect(this.sort, this._sortParameters.GetGpuBuffer(0), 0, renderContext);

      if (this.maxParticles > 512)
      {
        let presorted = 512;
        let done = false;
        while (!done)
        {
          done = this.SortIncremental(presorted, renderContext);
          presorted *= 2;
        }
      }
    }
    this._sortTimer.End(renderContext);
  }

  /**
   * Carbon SortIncremental (cpp:636-676): one merge level.
   *
   * The fourth sort constant is written as the neutral 0: Carbon leaves it
   * unset (Tr2GpuParticleSystem.cpp:655-669).
   *
   * @implemented
   * @param {number} presorted The size already sorted.
   * @param {object} renderContext The Tr2RenderContext.
   * @returns {boolean} Whether this was the last level.
   * @carbon
   */
  SortIncremental(presorted, renderContext)
  {
    const maxSize = this.maxParticles;
    const done = maxSize <= presorted * 2;
    let numThreadGroups = 0;

    if (maxSize > presorted)
    {
      let pow2 = presorted;
      while (pow2 < maxSize) pow2 *= 2;
      numThreadGroups = pow2 >>> 9;
    }

    const mergeSize = presorted * 2;
    const { words4_0 } = Tr2GpuParticleSystem.scratch;
    for (let mergeSubSize = mergeSize >>> 1; mergeSubSize > 256; mergeSubSize >>>= 1)
    {
      words4_0[0] = mergeSubSize;
      if (mergeSubSize === mergeSize / 2)
      {
        words4_0[1] = 2 * mergeSubSize - 1;
        words4_0[2] = 0xFFFFFFFF;
      }
      else
      {
        words4_0[1] = mergeSubSize;
        words4_0[2] = 1;
      }
      // Carbon leaves it unset (Tr2GpuParticleSystem.cpp:655-669).
      words4_0[3] = 0;

      Tr2RenderUtils.fillAndSetConstants(this._sortCB, words4_0, 16, COMPUTE_MASK, PER_OBJECT_VS, renderContext);
      Tr2Renderer.runComputeShader(this.sortStep, numThreadGroups, 1, 1, renderContext);
    }
    Tr2Renderer.runComputeShader(this.sortInner, numThreadGroups, 1, 1, renderContext);
    return done;
  }

  /**
   * Carbon Render (cpp:682-694): additive standard states, then the render
   * effect draws through this system's SubmitGeometry, timed by the render
   * timer (cpp:689-690).
   *
   * @adapted the timer is renewed before it starts: our device resources register on use, where Carbon's register
   *   when made (Tr2DeviceResource.cpp:10-13).
   * @param {object} renderContext The Tr2RenderContext.
   * @carbon
   */
  Render(renderContext)
  {
    if (!this.render || !this.display || this._liveTime <= 0) return;

    this._renderTimer.KeepAlive();
    this._renderTimer.Begin(renderContext);

    renderContext.GetEffectStateManager().ApplyStandardStates(RenderingMode.RM_ALPHA_ADDITIVE);
    const noCompute = this._GetNoCompute();
    if (noCompute)
    {
      noCompute.Render(this, renderContext);
      this._renderTimer.End(renderContext);
      return;
    }

    this.render.Render(this, renderContext);
    this._renderTimer.End(renderContext);
  }

  /**
   * Carbon SubmitGeometry (cpp:696-704), the IRenderCallback: two triangles
   * per visible particle, generated in the vertex shader, with the count read
   * from the draw arguments.
   *
   * @implemented
   * @param {object} renderContext The Tr2RenderContext.
   * @carbon
   */
  SubmitGeometry(renderContext)
  {
    const noCompute = this._GetNoCompute();
    if (noCompute)
    {
      noCompute.SubmitGeometry(renderContext);
      return;
    }

    if (!this._drawParameters.IsValid()) return;

    renderContext.SetTopology(Topology.TOP_TRIANGLES);
    renderContext.GetEffectStateManager().ApplyVertexDeclaration(Tr2EffectStateManager.NullDeclaration);
    renderContext.DrawInstancedIndirect(this._drawParameters.GetGpuBuffer(0), 0);
  }

  /**
   * Carbon Emit (cpp:716-730): queues an emit request for the next Update,
   * copying its inputs, with the count capped at the capacity and a random
   * seed in the high half.
   *
   * @adapted the request is packed into the EmitterGpu and EmitterParamsGpu
   *   byte layouts here, where Carbon copies the structs. The seed uses the shared CRT stream.
   * @param {object} emitter A Tr2GpuSharedEmitter emitter record.
   * @param {number} id The params' semi-unique id.
   * @param {number} hash The params' hash.
   * @param {object} params A Tr2GpuSharedEmitter params record.
   * @carbon
   */
  Emit(emitter, id, hash, params)
  {
    if (!this.enableEmit) return;

    const request = this._NextEmitRequest();
    const words = request.emitterWords;

    WriteVec3(words, 0, emitter.position);
    words.setUint32(12, Math.min(emitter.count >>> 0, this.maxParticles), true);
    WriteVec3(words, 16, emitter.positionPrevious);
    words.setFloat32(28, emitter.radius, true);
    WriteVec3(words, 32, emitter.direction);
    words.setFloat32(44, emitter.angle, true);
    WriteVec3(words, 48, emitter.directionPrevious);
    words.setUint32(EMITTER_SEED_OFFSET, (carbonRandom.crtRand() << 16) >>> 0, true);
    WriteVec3(words, 64, emitter.velocity);
    words.setFloat32(76, emitter.minSpeed, true);
    WriteVec3(words, 80, emitter.velocityPrevious);
    words.setFloat32(92, emitter.maxSpeed, true);
    words.setFloat32(96, emitter.innerAngle, true);
    WriteVec3(words, 100, emitter.unused);

    request.id = id >>> 0;
    request.hash = hash >>> 0;
    Tr2GpuParticleSystem.EmitterParamsGpu.write(request.params, params);
  }

  /**
   * Carbon GetEmitTime (cpp:732-735), the Blue "emitTime" property: the emit
   * timer's last GPU time in milliseconds, or -1 without a GPU timer.
   *
   * @returns {number}
   * @carbon
   */
  GetEmitTime()
  {
    return this._emitTimer.GpuTime();
  }

  /**
   * emitTime (MAP_PROPERTY_READONLY): Carbon's property over GetEmitTime, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Particle/Tr2GpuParticleSystem_Blue.cpp:89).
   *
   * @returns {number} The emit timer's last GPU time in milliseconds, or -1 without a GPU timer.
   */
  @type.float32
  get emitTime()
  {
    return this.GetEmitTime();
  }

  /**
   * Carbon GetUpdateTime (cpp:737-740), the Blue "updateTime" property; see GetEmitTime.
   *
   * @returns {number}
   * @carbon
   */
  GetUpdateTime()
  {
    return this._updateTimer.GpuTime();
  }

  /**
   * updateTime (MAP_PROPERTY_READONLY): Carbon's property over GetUpdateTime, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Particle/Tr2GpuParticleSystem_Blue.cpp:93).
   *
   * @returns {number} The update timer's last GPU time in milliseconds, or -1 without a GPU timer.
   */
  @type.float32
  get updateTime()
  {
    return this.GetUpdateTime();
  }

  /**
   * Carbon GetSortTime (cpp:742-745), the Blue "sortTime" property; see GetEmitTime.
   *
   * @returns {number}
   * @carbon
   */
  GetSortTime()
  {
    return this._sortTimer.GpuTime();
  }

  /**
   * sortTime (MAP_PROPERTY_READONLY): Carbon's property over GetSortTime, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Particle/Tr2GpuParticleSystem_Blue.cpp:97).
   *
   * @returns {number} The sort timer's last GPU time in milliseconds, or -1 without a GPU timer.
   */
  @type.float32
  get sortTime()
  {
    return this.GetSortTime();
  }

  /**
   * Carbon GetRenderTime (cpp:747-750), the Blue "renderTime" property; see GetEmitTime.
   *
   * @returns {number}
   * @carbon
   */
  GetRenderTime()
  {
    return this._renderTimer.GpuTime();
  }

  /**
   * renderTime (MAP_PROPERTY_READONLY): Carbon's property over GetRenderTime, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Particle/Tr2GpuParticleSystem_Blue.cpp:101).
   *
   * @returns {number} The render timer's last GPU time in milliseconds, or -1 without a GPU timer.
   */
  @type.float32
  get renderTime()
  {
    return this.GetRenderTime();
  }

  /**
   * Carbon HasParticles (cpp:752-755): an estimate, which can report particles
   * that have already died.
   *
   * @implemented
   * @returns {boolean} Whether any particle may be alive.
   * @carbon
   */
  HasParticles()
  {
    return this._liveTime > 0;
  }

  /**
   * Carbon MAP_PROPERTY_READONLY "hasParticles" over HasParticles (Tr2GpuParticleSystem_Blue.cpp:117).
   *
   * @returns {boolean} Whether any particle may be alive.
   */
  @type.boolean
  get hasParticles()
  {
    return this.HasParticles();
  }

  /**
   * The passes that stand in for compute where the backend has none, or null.
   *
   * Carbon's backends all have compute.
   *
   * @returns {Tr2GpuParticleSystemNoCompute|null} The passes.
   */
  _GetNoCompute()
  {
    if (Tr2RenderContext_GetMainThreadRenderContext().GetCaps().SUPPORTS_COMPUTE !== false) return null;
    this._noCompute ??= new Tr2GpuParticleSystemNoCompute(this);
    return this._noCompute;
  }

  /**
   * The next emit request record, growing the pool when every record is live.
   *
   * @returns {object} The pooled request record: its emitter and params bytes and views, id and hash.
   */
  _NextEmitRequest()
  {
    if (this._emitRequestCount === this._emitRequests.length)
    {
      const emitterBytes = new Uint8Array(EMITTER_GPU_SIZE); // alloc: pooled request record, kept for reuse
      const paramsBytes = new Uint8Array(EMITTER_PARAMS_GPU_SIZE); // alloc: pooled request record, kept for reuse
      this._emitRequests.push({
        emitterBytes,
        emitterWords: new DataView(emitterBytes.buffer),
        paramsBytes,
        params: new Float32Array(paramsBytes.buffer), // alloc: pooled request record, kept for reuse
        id: 0,
        hash: 0
      });
    }
    return this._emitRequests[this._emitRequestCount++];
  }

  /**
   * Appends a params slot to the mirror, growing it (m_emitterParams.push_back).
   *
   * @returns {number} The new slot's index.
   */
  _AppendEmitterParams()
  {
    const needed = (this._emitterParamsCount + 1) * EMITTER_PARAMS_GPU_SIZE;
    if (needed > this._emitterParams.length)
    {
      const grown = new Uint8Array(this._emitterParams.length * 2); // alloc: the mirror grows by doubling
      grown.set(this._emitterParams);
      this._emitterParams = grown;
    }
    return this._emitterParamsCount++;
  }

  /**
   * Copies a request's packed params into mirror slot `index`.
   *
   * @param {number} index The mirror slot.
   * @param {Uint8Array} paramsBytes The packed params.
   */
  _SetEmitterParams(index, paramsBytes)
  {
    this._emitterParams.set(paramsBytes, index * EMITTER_PARAMS_GPU_SIZE);
  }


  /**
   * Carbon GetDescription (Tr2DeviceResource.h:33-38, TRINITYDEV): the resource's description
   * for device diagnostics.
   *
   * @adapted returned rather than written to an output string, as the other
   *   resource descriptions are (TriDebugResourceHelper.GetDescription).
   * @returns {string} "<Unknown>" unless a resource says otherwise.
   * @delegates Tr2DeviceResource#GetDescription
   */
  GetDescription()
  {
    return Tr2DeviceResource.prototype.GetDescription.call(this);
  }

  /**
   * Carbon PrepareResources (Tr2DeviceResource.cpp:21-33): creates the resource's device
   * objects through OnPrepareResources, but only while resource creation is
   * allowed - nothing is created in the middle of an attempted reset, and
   * that counts as success.
   *
   * @implemented
   * @returns {boolean} False when OnPrepareResources fails.
   * @delegates Tr2DeviceResource#PrepareResources
   */
  PrepareResources()
  {
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  }

  /**
   * Renews use and answers readiness, without preparing device objects.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {boolean} Whether device resources are prepared.
   * @delegates Tr2DeviceResource#IsGood
   */
  IsGood()
  {
    return Tr2DeviceResource.prototype.IsGood.call(this);
  }

  /**
   * Stamps use and registers for device-tick preparation; destroyed resources stay dead.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {void}
   * @delegates Tr2DeviceResource#KeepAlive
   */
  KeepAlive()
  {
    return Tr2DeviceResource.prototype.KeepAlive.call(this);
  }
}

/** Writes three floats at a byte offset, little-endian. */
function WriteVec3(view, offset, value)
{
  view.setFloat32(offset, value[0], true);
  view.setFloat32(offset + 4, value[1], true);
  view.setFloat32(offset + 8, value[2], true);
}
