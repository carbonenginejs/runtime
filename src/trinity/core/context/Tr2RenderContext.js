// Source: trinity/trinity/Tr2RenderContext.h (name/role)
import { exposure as be } from "#be";
//   trinity/trinityal/*/Tr2RenderContext*.h (command surface)
// Combines two Carbon context surfaces.
// 1. The command surface (PushRenderTarget/Clear/SetViewport/Present/
//    SetRenderState/...) mirrors the backend AL context classes and CALLS the
//    installed backend, as Carbon does.
//
//    THE BACKEND IS NEVER ABSENT. Carbon's context INHERITS Tr2RenderContextAL,
//    a compile-time platform typedef, so it cannot be missing one; ours
//    defaults the field to the stub for the same guarantee. A bare context is
//    therefore headless, not broken - see the field's own comment.
// 2. Carbon's actual Tr2RenderContext.h surface. The state manager, the
//    per-object constant buffers and the RenderBatches family are
//    Tr2RenderContextBase's (h:25-74), its first base.
//    Fork/Join parallel encoding is deliberately omitted - it exists to spread
//    batch encoding across threads, and there is one.
import { meta, SettingCategory, type } from "#schema";
import { ClassInfo } from "#exposure/ClassInfo";
import { ALResult, Failed } from "../../../trinityal/ALResult.js";
import { TextureAddressMode, TextureFilter, Topology, Tr2ColorSpace } from "#consts/render-context";
import { TriStorageFlags } from "#consts/graphics";
import { TriPoolAllocator } from "../rawData/TriPoolAllocator.js";
import { CjsDirectTrinityStepExecutor } from "./CjsDirectTrinityStepExecutor.js";
import { Tr2RenderContextBase } from "./Tr2RenderContextBase.js";
import { Tr2RenderContextALStub } from "../../../trinityal/stub/Tr2RenderContextALStub/index.js";
import { RealizeBatchGeometry, ReleaseSharedGeometryBuffer, ResolveWireframeDraw } from "../mesh/TriGeometryResAllocations.js";

const DIRECT_STEP_EXECUTOR = Object.freeze(new CjsDirectTrinityStepExecutor());

/** Tr2RenderContext (trinityCore) - generated from schema shapeHash 73e2a4e7.... */
@be.define({
  name: "Tr2RenderContext",
  // Tr2RenderContext.h:84-86: the C++ base list, in Carbon's order, less Tr2RenderContextAL (h:86), ported per backend
  // and held as a field, since one JS class cannot inherit every backend.
  inherit: [ Tr2RenderContextBase ],
  // Tr2RenderContext_Blue.cpp:330-338: on a platform without a primary context (all of ours) these two rows close
  // Tr2RenderContext's exposure, not Tr2PrimaryRenderContext's (the #if at :315-328).
  members: [
    [ be.METHOD, "GetDefaultBackBuffer", be.WRAP, "GetBackBuffer" ],
    [ be.METHOD, "GetBackBufferFormat", be.WRAP ]
  ]
})
export class Tr2RenderContext extends Tr2RenderContextBase
{
  /**
   * Our selection between Carbon's pre-92483097 objectId picking and its
   * pointer-word successor. Shipped effects use objectId, so it is the default.
   * Pointer picking requires shaders authored with native uint outputs; selecting
   * it with shipped float-output effects produces an expected pipeline mismatch.
   * The setting registry records this non-Carbon name with carbon: false.
   */
  @meta.setting({
    name: "eveSpacePickingFramework",
    category: SettingCategory.PICKING,
    values: [ "objectId", "pointer" ]
  })
  static eveSpacePickingFramework = "objectId";

  /** Ours: the diagnostics recorded through AddDiagnostic, read with GetDiagnostics. */
  _diagnostics = [];

  /** Ours: the CjsTrinityStepExecutor that runs render steps (SetStepExecutor); the direct executor by default. */
  _stepExecutor = DIRECT_STEP_EXECUTOR;

  /**
   * The abstraction-layer backend. THERE IS ALWAYS ONE.
   *
   * Carbon's context does not hold a backend, it IS one:
   *
   *     BLUE_CLASS( Tr2RenderContext ) :
   *         public Tr2RenderContextBase,
   *         public Tr2RenderContextAL      // Tr2RenderContext.h:85-87
   *
   * `Tr2RenderContextAL` is a compile-time platform typedef - dx11, dx12, metal
   * or stub - so a context without a backend is structurally impossible there.
   * Carbon therefore has no fallback for the case AND no error for it either.
   *
   * We compose rather than inherit, so the field could be empty; defaulting it
   * to the stub is how the state stays impossible. A bare `new
   * Tr2RenderContext()` then behaves exactly as Carbon compiled against its
   * stub backend does: real render-target and depth-stencil stacks, real sizes,
   * draws counted, nothing drawn, and `IsValid()` false until `CreateDevice`.
   *
   * Declared as an embed of Carbon's base, so it ends with this object: after
   * this level's body and before Tr2RenderContextBase's, as C++ destroys the
   * bases in reverse order (h:85-86).
   */
  @type.object.embed("Tr2RenderContextAL")
  _al = new Tr2RenderContextALStub();

  /** The depth stencil last bound through SetDepthStencil, or null. */
  _depthStencil = null;

  /** The viewport last set through SetViewport, or null. */
  _viewport = null;

  // Tr2Renderer owns the view and projection state and sets it per pass
  // (Tr2Renderer.cpp:51-118).

  /**
   * Carbon keeps ONE pool allocator as a Tr2Renderer static, created in Initialize (Tr2Renderer.cpp:345), read
   * through GetPoolAllocator (cpp:1083) and Clear()ed in EndRenderContext (cpp:1072-1081). Those renderer statics
   * relocated onto this context (Tr2Renderer.EndRenderContext records the open work), so the pool lives here, per
   * context rather than per process. Created on first request: constructing a context is not a frame, and the arena
   * retains its chunks once it exists.
   */
  _poolAllocator = null;

  // TriDevice advances the frame clock. Tr2Renderer exposes the frame times
  // through its statics (Tr2Renderer.h:125-133).

  /** The debug renderer, or null. */
  _debugRenderer = null;

  // Tr2RenderContextEnum's filter and address modes, from global/consts: one
  // identity for every layer, not a second copy on the class.
  static TextureFilter = TextureFilter;

  static TextureAddressMode = TextureAddressMode;

  // Carbon's constructor (Tr2RenderContext.cpp:153-166) sets the parallel
  // context mutex and semaphore, which Fork/Join need and which are omitted, and
  // `m_events = this`, which no backend of ours calls back through.

  /**
   * Installs a step executor; null restores the shared `CjsDirectTrinityStepExecutor`.
   *
   * The context calls the executor's methods directly and passes itself as the
   * fifth argument of each step call. A concrete executor that omits a method
   * reaches the `CjsTrinityStepExecutor` base, which throws; nothing falls back
   * or skips the step.
   *
   * @param {CjsTrinityStepExecutor|null} executor The executor, or null for the shared direct one.
   * @returns {Tr2RenderContext} This context.
   */
  SetStepExecutor(executor)
  {
    this._stepExecutor = executor ?? DIRECT_STEP_EXECUTOR;
    return this;
  }

  /**
   * Delegates step setup to the installed nominal executor.
   *
   * @param {TriRenderStep} step The step to begin.
   * @param {number} realTime Real time in Blue ticks.
   * @param {number} simTime Simulation time in Blue ticks.
   * @param {TriRenderJob} job The job the step belongs to.
   * @returns {*} What the executor's `BeginStep` returns.
   */
  BeginStep(step, realTime, simTime, job)
  {
    return this._stepExecutor.BeginStep(step, realTime, simTime, job, this);
  }

  /**
   * Delegates step execution to the installed nominal executor.
   */
  /**
   * Installs the abstraction-layer backend this context drives.
   *
   * `Tr2RenderContextALStub` gives a headless context that still carries
   * correct data; an engine installs its own. Passing null restores the stub.
   *
   * @param {object|null} al The backend.
   * @returns {object|null} The backend now installed.
   */
  SetRenderContextAL(al = null)
  {
    // Null RESTORES THE STUB rather than emptying the field: Carbon cannot
    // detach a backend, so neither can this.
    this._al = al ?? new Tr2RenderContextALStub();

    // EVERYTHING THE OLD BACKEND MADE IS THE OLD BACKEND'S. A device is
    // acquired asynchronously, so "context constructed, effects loaded, AL
    // installed later" is the ordinary order - and the per-object constant
    // buffers and the realized programs and layouts the state manager keeps per
    // context were all created through the stub. Left in place, WebGPU met a
    // stub buffer at a uniform slot and a stub program at the resource set.
    // The by-value handles are reset, so the next fill creates against the new
    // backend (FillAndSetConstants, Tr2RenderUtils.cpp:106-110). A new backend
    // is a device replacement, where Carbon releases the state manager's device
    // resources (TriDevice.cpp:528, Tr2EffectStateManager.cpp:982-1023).
    this._esm.ReleaseDeviceResources(TriStorageFlags.TRISTORAGE_ALL);

    return this._al;
  }

  /**
   * Releases the shared geometry buffer, which is ours. Carbon writes no ~Tr2RenderContext: the backend (`_al`) and
   * the base's state manager and constant buffers are embedded members, which member release ends in C++'s order.
   *
   * @param {object} [options] What Destruct was given.
   */
  OnDestruct(options)
  {
    ReleaseSharedGeometryBuffer(this);
  }

  /**
   * The installed backend; never null.
   *
   * @returns {Tr2RenderContextAL} The backend render context.
   */
  GetRenderContextAL()
  {
    return this._al;
  }

  /**
   * Delegates step execution to the installed nominal executor.
   *
   * @param {object} step The step to run.
   * @param {number} realTime Wall-clock time.
   * @param {number} simTime Simulation time.
   * @param {object} job The render job the step belongs to.
   * @returns {*} Whatever the executor reports.
   */
  ExecuteStep(step, realTime, simTime, job)
  {
    return this._stepExecutor.ExecuteStep(step, realTime, simTime, job, this);
  }

  /**
   * Delegates step teardown to the installed nominal executor.
   *
   * @param {TriRenderStep} step The step to end.
   * @param {number} realTime Real time in Blue ticks.
   * @param {number} simTime Simulation time in Blue ticks.
   * @param {TriRenderJob} job The job the step belongs to.
   * @returns {*} What the executor's `EndStep` returns.
   */
  EndStep(step, realTime, simTime, job)
  {
    return this._stepExecutor.EndStep(step, realTime, simTime, job, this);
  }

  /**
   * Opens the render-job batch scope through the installed executor.
   *
   * @param {*} owner The object opening the batch.
   * @returns {*} What the executor's `BeginBatch` returns.
   */
  BeginBatch(owner)
  {
    return this._stepExecutor.BeginBatch(owner, this);
  }

  /**
   * Closes the render-job batch scope through the installed executor.
   *
   * @param {*} owner The object closing the batch.
   * @returns {*} What the executor's `EndBatch` returns.
   */
  EndBatch(owner)
  {
    return this._stepExecutor.EndBatch(owner, this);
  }

  // Carbon's context INHERITS BeginScene/EndScene from the abstraction layer
  // (`Tr2RenderContextDx11.h:67-68`, and the same pair on dx12, metal and the
  // stub), and `Tr2Renderer::BeginRenderContext` is a one-line forward to them
  // (`Tr2Renderer.cpp:1066-1081`). The frame bracket therefore belongs to the
  // backend, not to a step executor: the AL stub's own comment already says so,
  // and the WebGPU backend opens its command encoder in BeginScene and submits
  // in EndScene.

  /**
   * Opens the backend's scene for this frame.
   *
   * @returns {number} The backend's `ALResult`.
   */
  BeginScene()
  {
    return this._requireAL("BeginScene").BeginScene();
  }

  /**
   * Closes the backend's scene, submitting whatever it recorded.
   *
   * @returns {number} The backend's `ALResult`.
   */
  EndScene()
  {
    return this._requireAL("EndScene").EndScene();
  }

  // Carbon: Tr2Renderer::GetPoolAllocator (Tr2Renderer.cpp:1083). The store
  // this returns is the one CjsBatchManager binds onto the batch map, so every
  // GetPerObjectData Alloc leases from it. Every catalogued Carbon struct is
  // registered on it already - Trinity owns the offsets, so an engine supplies
  // nothing to make per-object data work.

  /**
   * The per-object constant-data pool for this context, created on first use;
   * an engine or host may replace it with SetTriPoolAllocator.
   *
   * @returns {TriPoolAllocator} The pool allocator.
   */
  GetTriPoolAllocator()
  {
    if (!this._poolAllocator)
    {
      this._poolAllocator = new TriPoolAllocator().RegisterCatalog();
    }
    return this._poolAllocator;
  }

  /**
   * Replaces the per-object constant-data pool, for a host that shares one
   * arena across contexts or registers extra structs; passing null restores
   * lazy creation. Returns this for chaining.
   *
   * @param {TriPoolAllocator|null} allocator The pool allocator, or null.
   * @returns {Tr2RenderContext} This context.
   */
  SetTriPoolAllocator(allocator)
  {
    this._poolAllocator = allocator ?? null;
    return this;
  }

  /**
   * Saves the target currently bound to a slot, and binds a new one if given.
   *
   * TWO CARBON CALLS IN ONE, AND THAT SPLIT MATTERS. Carbon's abstraction layer
   * takes only a SLOT and saves whatever is bound there
   * (`Tr2RenderContextDx11.cpp:2178-2188`). The two-argument form is the effect
   * state manager's convenience, and it is push THEN set
   * (`Tr2EffectStateManager.cpp:1048-1052`). This context carries the state
   * manager's verbs, so it does both here and asks the backend only to push.
   *
   * This previously pushed the SUPPLIED target and bound nothing, which meant a
   * render job that pushed a target went on drawing into the previous one -
   * silently, and exactly where an offscreen pass would notice least.
   *
   * @param {number} [slot=0] The render-target slot.
   * @returns {number} The backend's `ALResult`: whether the target was saved.
   */
  PushRenderTarget(slot = 0)
  {
    const index = Number(slot) >>> 0;

    return this._requireAL("PushRenderTarget").PushRenderTarget(index);
  }

  /**
   * Restores the target saved for a slot, binding it again.
   *
   * Carbon's pop rebinds (`Tr2RenderContextDx11.cpp:2190-2206` ends in
   * `SetRtDsToDevice`), so restoring without binding would leave the pushed
   * target live for the rest of the frame.
   *
   * @param {number} [slot=0] The render-target slot.
   * @returns {number} `E_FAIL` when nothing was pushed for that slot.
   */
  PopRenderTarget(slot = 0)
  {
    return this._requireAL("PopRenderTarget").PopRenderTarget(slot);
  }

  /**
   * Depth of one slot's render-target stack; zero for a slot never pushed to.
   *
   * @param {number} [slot=0] The render-target slot.
   * @returns {number} The stack depth.
   */
  GetStackSizeRT(slot = 0)
  {
    return this._requireAL("GetStackSizeRT").GetStackSizeRT(slot);
  }

  /**
   * Saves the bound depth-stencil, and binds a new one if given.
   *
   * The same split as `PushRenderTarget`: Carbon's AL push takes no argument
   * and saves what is bound, while the state manager's one-argument form is
   * push then set (`Tr2EffectStateManager.cpp:1031-1036`).
   *
   * @returns {number} What the backend's `PushDepthStencil` returns.
   */
  PushDepthStencil()
  {
    return this._requireAL("PushDepthStencil").PushDepthStencil();
  }

  /**
   * Restores the saved depth-stencil, binding it again.
   *
   * @returns {number} `E_FAIL` when nothing was pushed.
   */
  PopDepthStencil()
  {
    return this._requireAL("PopDepthStencil").PopDepthStencil();
  }

  /**
   * Depth of the depth-stencil stack.
   *
   * @returns {number} The stack depth.
   */
  GetStackSizeDS()
  {
    return this._requireAL("GetStackSizeDS").GetStackSizeDS();
  }

  /**
   * Binds a render target to a slot on the backend.
   *
   * @param {number} slot The render-target slot.
   * @param {object|null} renderTarget The target to bind.
   * @param {number} [slice=0] The array slice to bind.
   * @returns {number} The backend's `ALResult`: whether it was bound.
   */
  SetRenderTarget(slot, renderTarget, slice = 0)
  {
    // THE BACKEND OWNS THE BINDING, as Carbon's do (m_boundRenderTarget), and
    // GetRenderTarget below reads it back from there.
    return this._requireAL("SetRenderTarget").SetRenderTarget(Number(slot) >>> 0, renderTarget, Number(slice) >>> 0);
  }

  // THE BACKEND'S FRAME CLOCK, WHICH IS NOT TRINITY'S.
  // `Tr2Renderer.GetCurrentFrameCounter` counts frames the render path has
  // begun. These two count frames the BACKEND has recorded and retired, and the
  // gap between them is what a ring buffer fences against: rows recorded for a frame cannot
  // be reused until the device reports that frame finished. Carbon keeps them
  // per backend (`Tr2PrimaryRenderContextDx11.h:46-47`), so they are the
  // abstraction layer's to answer and this only forwards.

  /**
   * The frame the device is recording now.
   *
   * @returns {number} The frame number, or zero with no backend installed.
   */
  GetRecordingFrameNumber()
  {
    return this._al ? this._al.GetRecordingFrameNumber() : 0;
  }

  /**
   * The last frame the device has finished.
   *
   * @returns {number} The frame number, or zero with no backend installed.
   */
  GetRenderedFrameNumber()
  {
    return this._al ? this._al.GetRenderedFrameNumber() : 0;
  }

  /**
   * Whether the GPU is so far behind that no frame should be started.
   *
   * @adapted see Tr2RenderContextAL.IsFrameLimitReached
   * @returns {boolean} Whether the backend's frame limit is reached; false with no backend installed.
   */
  IsFrameLimitReached()
  {
    return this._al ? this._al.IsFrameLimitReached() : false;
  }

  /**
   * Whether a device exists behind this context.
   *
   * Carbon's context answers this because it INHERITS the abstraction layer,
   * so every AL call that takes a context - a buffer create, a texture map -
   * can be handed the Trinity one. Ours composes instead, so the question is
   * forwarded rather than inherited, and the callers read the same.
   *
   * @returns {boolean} True once a backend is installed and has a device.
   */
  IsValid()
  {
    return this._al ? this._al.IsValid() : false;
  }

  /**
   * The extent of a bound render target.
   *
   * Carbon's context answers this because it IS the abstraction layer
   * (`Tr2RenderContextDx11.cpp` GetRenderTargetSize), and the effect state
   * manager asks it rather than measuring a texture, because a bound target
   * may be a null one.
   *
   * @param {number} [slot] Target slot.
   * @returns {{result: number, width: number, height: number}} The extent.
   */
  GetRenderTargetSize(slot = 0)
  {
    return this._requireAL("GetRenderTargetSize").GetRenderTargetSize(slot);
  }

  /**
   * The render target currently bound to a slot, or null when that slot was
   * never set.
   *
   * THE BACKEND OWNS THE BINDING WHEN THERE IS ONE. Carbon has no split to
   * bridge here - its `Tr2RenderContext` IS `Tr2RenderContextBase` plus
   * `Tr2RenderContextAL`, so there is one piece of state; ours composes the
   * two and reads the binding from the backend.
   *
   * @param {number} [slot=0] The render-target slot.
   * @returns {object|null} The bound target, or null.
   */
  GetRenderTarget(slot = 0)
  {
    return this._requireAL("GetRenderTarget").GetRenderTarget(slot);
  }

  /**
   * Binds the depth-stencil surface on the backend.
   *
   * @param {object|null} depthStencil The surface, or null.
   * @returns {number} The backend's `ALResult`: whether it was bound.
   */
  SetDepthStencil(depthStencil)
  {
    this._depthStencil = depthStencil ?? null;

    return this._requireAL("SetDepthStencil").SetDepthStencil(this._depthStencil);
  }

  /**
   * The currently bound depth-stencil surface, or null.
   *
   * @returns {object|null} The bound surface, or null.
   */
  GetDepthStencil()
  {
    return this._requireAL("GetDepthStencil").GetDepthStencil();
  }

  /**
   * Clears the bound attachments, with separate colour, depth and stencil
   * enables.
   *
   * @param {object} options `{ color, depth, stencil, clearColor, clearDepth,
   *   clearStencil }`.
   * @returns {number} An `ALResult`: whether the backend accepted the clear.
   */
  Clear(options)
  {
    return this._requireAL("Clear").Clear(options);
  }

  /**
   * Binds the depth buffer read-only, so it can be sampled while still tested.
   *
   * Carbon reaches this straight off the context because its Tr2RenderContext IS
   * the backend context; ours forwards, like every other device verb here.
   *
   * @param {boolean} enable Whether depth is read-only.
   * @returns {boolean} Whether the backend accepted it.
   */
  SetReadOnlyDepth(enable)
  {
    return this._requireAL("SetReadOnlyDepth").SetReadOnlyDepth(enable);
  }

  /**
   * Sets the coverage-discard mode for later draws: 0 off, 1 alpha, 2 colour.
   * Not Carbon: the depth-of-field layer pass uses it so transparent and
   * additive materials write depth only where visible (after ccpwgl 89973207).
   *
   * @param {number} mode 0, 1, 2 or 3.
   * @returns {*} What the backend's `SetCoverageDiscard` returns.
   */
  SetCoverageDiscard(mode)
  {
    return this._requireAL("SetCoverageDiscard").SetCoverageDiscard(mode);
  }

  /**
   * Sets the depth-of-field layer pass (`CjsDofLayerPass`) whose states
   * replace the authored ones for following draws. Not Carbon: the separated
   * depth-of-field layers (after ccpwgl 89973207).
   *
   * @param {number} pass A `CjsDofLayerPass` value.
   * @returns {*} What the backend's `SetDepthOfFieldLayerPass` returns.
   */
  SetDepthOfFieldLayerPass(pass)
  {
    return this._requireAL("SetDepthOfFieldLayerPass").SetDepthOfFieldLayerPass(pass);
  }

  /**
   * Declares what the next render pass does with its attachments.
   *
   * Carbon calls this on the render context (`Tr2Denoiser.cpp:106` and each
   * pass after it). It is a BACKEND concept - Metal names the record
   * `MetalRenderPassHint` and WebGPU spells the same thing as loadOp/storeOp on
   * a pass descriptor - so this forwards, exactly as SetReadOnlyDepth does.
   *
   * Declaring DONT_CARE for a target about to be fully overwritten is the
   * difference between the driver preserving its previous contents and
   * discarding them; on a tiler that is the whole cost of the pass.
   *
   * @param {...object} attachments Colour attachments, then depth.
   * @returns {*} Whatever the backend reports.
   */
  RenderPassHint(...attachments)
  {
    return this._requireAL("RenderPassHint").RenderPassHint(...attachments);
  }

  /**
   * Ends the pass a hint declared, so the next work opens a new one; a
   * pending hint or clear still runs, in a pass of its own. Forwards, as
   * RenderPassHint does (Carbon calls it where the platform supports hints,
   * `EveSpaceScene.cpp:2311-2313`).
   *
   * @returns {*} Whatever the backend reports.
   */
  EndRenderPassHint()
  {
    return this._requireAL("EndRenderPassHint").EndRenderPassHint();
  }

  /**
   * What the installed backend can do.
   *
   * Carbon reaches capabilities through the context and nowhere else
   * (`TriDevice.cpp:1295-1300,1399-1403` both read
   * `renderContext.GetCaps().SupportsX()`), so this is the only door.
   *
   * With no backend there is nothing to ask, and answering anyway would mean
   * inventing a capability set - so it fails rather than guessing.
   *
   * @returns {object} The backend capabilities.
   */
  GetCaps()
  {
    if (!this._al)
    {
      throw new Error("Tr2RenderContext has no render-context AL installed; capabilities belong to one.");
    }

    return this._al.GetCaps();
  }

  /**
   * The pixel format of the default back buffer: Tr2RenderContextAL's
   * (Tr2RenderContextStub.h:239, cpp:245), which Carbon's context inherits and
   * ours forwards. Blue maps it on Tr2RenderContext (Tr2RenderContext_Blue.cpp:335-338).
   *
   * @implemented
   * @returns {number} A `PixelFormat` value.
   * @carbon
   */
  GetBackBufferFormat()
  {
    return this._al.GetBackBufferFormat();
  }

  // THE GEOMETRY BINDING FAMILY, which forwards to the AL. Carbon's
  // `SubmitGeometry` (`Tr2RenderContext.cpp:83-103`) is the sequence they
  // exist for: topology, then the declaration, streams and indices through the
  // state manager's `Apply*` redundancy filter, then the draw.

  /**
   * Sets the primitive topology for following draws.
   *
   * @param {number} topology A `Topology` value, NOT a `D3dPrimitiveTopology`.
   * @returns {number} An `ALResult`: whether the AL accepted it.
   */
  SetTopology(topology)
  {
    return this._requireAL("SetTopology").SetTopology(topology);
  }

  /**
   * Binds a buffer SRV by shader stage and register.
   * Carbon: Tr2RenderContextAL (trinityal/metal/Tr2RenderContextMetal.h:95; 1bcd480b).
   * @adapted Explicit BufferAL overload replaces C++ static overload resolution.
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The SRV register.
   * @param {object} buffer A `Tr2BufferAL`.
   * @returns {number} An ALResult.
   */
  SetSrv__BufferAL(stage, registerIndex, buffer)
  {
    return this._al.SetSrv__BufferAL(stage, registerIndex, buffer);
  }

  /**
   * Binds a texture SRV with its native colour-space selection.
   * Carbon: Tr2RenderContextAL (trinityal/metal/Tr2RenderContextMetal.h:96-99; 1bcd480b).
   * @adapted Explicit TextureAL overload replaces C++ static overload resolution.
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The SRV register.
   * @param {object} texture A `Tr2TextureAL`.
   * @param {number} [colorSpace] A `Tr2ColorSpace`; Carbon's default is COLOR_SPACE_LINEAR.
   * @returns {number} An ALResult.
   */
  SetSrv__TextureAL(stage, registerIndex, texture, colorSpace = Tr2ColorSpace.COLOR_SPACE_LINEAR)
  {
    return this._al.SetSrv__TextureAL(stage, registerIndex, texture, colorSpace);
  }

  /**
   * Binds a buffer UAV by shader stage and register.
   * Carbon: Tr2RenderContextAL (trinityal/metal/Tr2RenderContextMetal.h:100; 1bcd480b).
   * @adapted Explicit BufferAL overload replaces C++ static overload resolution.
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The UAV register.
   * @param {object} buffer A `Tr2BufferAL`.
   * @returns {number} An ALResult.
   */
  SetUav__BufferAL(stage, registerIndex, buffer)
  {
    return this._al.SetUav__BufferAL(stage, registerIndex, buffer);
  }

  /**
   * Binds a texture UAV at the selected mip.
   * Carbon: Tr2RenderContextAL (trinityal/metal/Tr2RenderContextMetal.h:101-104; 1bcd480b).
   * @adapted Explicit TextureAL overload replaces C++ static overload resolution.
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The UAV register.
   * @param {object} texture A `Tr2TextureAL`.
   * @param {number} [mip] The mip level bound; Carbon's default is 0.
   * @returns {number} An ALResult.
   */
  SetUav__TextureAL(stage, registerIndex, texture, mip = 0)
  {
    return this._al.SetUav__TextureAL(stage, registerIndex, texture, mip);
  }

  /**
   * Binds an SRV descriptor heap view.
   * Carbon: Tr2RenderContextAL (trinityal/metal/Tr2RenderContextMetal.h:105; 1bcd480b).
   * @adapted Delegates to the composed AL backend instead of C++ inheritance.
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The SRV register.
   * @returns {number} An ALResult.
   */
  SetSrvHeapView(stage, registerIndex)
  {
    return this._al.SetSrvHeapView(stage, registerIndex);
  }

  /**
   * Binds a UAV descriptor heap view.
   * Carbon: Tr2RenderContextAL (trinityal/metal/Tr2RenderContextMetal.h:106; 1bcd480b).
   * @adapted Delegates to the composed AL backend instead of C++ inheritance.
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The UAV register.
   * @returns {number} An ALResult.
   */
  SetUavHeapView(stage, registerIndex)
  {
    return this._al.SetUavHeapView(stage, registerIndex);
  }

  /**
   * Binds a sampler descriptor heap view.
   * Carbon: Tr2RenderContextAL (trinityal/metal/Tr2RenderContextMetal.h:107; 1bcd480b).
   * @adapted Delegates to the composed AL backend instead of C++ inheritance.
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The sampler register.
   * @returns {number} An ALResult.
   */
  SetSamplerHeapView(stage, registerIndex)
  {
    return this._al.SetSamplerHeapView(stage, registerIndex);
  }

  /**
   * Binds a sampler by shader stage and register.
   * Carbon: Tr2RenderContextAL (trinityal/metal/Tr2RenderContextMetal.h:108; 1bcd480b).
   * @adapted Delegates to the composed AL backend instead of C++ inheritance.
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The sampler register.
   * @param {object} sampler A `Tr2SamplerStateAL`.
   * @returns {number} An ALResult.
   */
  SetSampler(stage, registerIndex, sampler)
  {
    return this._al.SetSampler(stage, registerIndex, sampler);
  }

  /**
   * Clears bindings for the selected program.
   * Carbon: Tr2RenderContextAL (trinityal/metal/Tr2RenderContextMetal.h:110; 1bcd480b).
   * @adapted Delegates to the composed AL backend instead of C++ inheritance.
   * @returns {number} An ALResult.
   */
  ResetResourceBindings()
  {
    return this._al.ResetResourceBindings();
  }

  /**
   * Binds a constant buffer to one shader stage at one register.
   *
   * @param {object} buffer A `Tr2ConstantBufferAL`.
   * @param {number} constantType A `ShaderType`.
   * @param {number} registerIndex The constant-buffer register.
   * @param {number} [maxRegisterCount] Carbon's optional bound.
   * @returns {number} An `ALResult`: whether the AL accepted it.
   */
  SetConstants(buffer, constantType, registerIndex, maxRegisterCount = 0)
  {
    return this._requireAL("SetConstants").SetConstants(buffer, constantType, registerIndex, maxRegisterCount);
  }

  /**
   * Binds one vertex stream. Reached through `ApplyStreamSource`, which filters
   * a redundant bind out first.
   *
   * @param {number} stream The stream index.
   * @param {object} buffer A `Tr2BufferAL`.
   * @param {number} offset Byte offset into the buffer.
   * @param {number} stride Bytes per vertex.
   * @returns {number} An `ALResult`: whether the AL accepted it.
   */
  SetStreamSource(stream, buffer, offset, stride)
  {
    return this._requireAL("SetStreamSource").SetStreamSource(stream, buffer, offset, stride);
  }

  /**
   * Binds the index buffer. Reached through `ApplyIndexBuffer`.
   *
   * @param {object} buffer A `Tr2BufferAL`.
   * @returns {number} An `ALResult`: whether the AL accepted it.
   */
  SetIndices(buffer)
  {
    return this._requireAL("SetIndices").SetIndices(buffer);
  }

  /**
   * Binds the index buffer with an explicit stride: Carbon's
   * SetIndices( buffer, stride ).
   *
   * @param {object} buffer A `Tr2BufferAL`.
   * @param {number} stride Bytes per index.
   * @returns {number} An `ALResult`: whether the AL accepted it.
   */
  SetIndices__Stride(buffer, stride)
  {
    return this._requireAL("SetIndices__Stride").SetIndices__Stride(buffer, stride);
  }

  /**
   * Creates a buffer of the running backend's kind.
   *
   * Carbon's `Tr2BufferAL` is a compile-time platform typedef, so a Trinity
   * class declares one and the build picks the implementation. Here the context
   * picks it, which is the same authority: Carbon's `Create` already takes a
   * `Tr2PrimaryRenderContextAL&`. A Trinity class that imports a concrete
   * buffer instead picks a backend at authoring time.
   *
   * @param {object} description A `Tr2BufferDescriptionAL`.
   * @param {ArrayBufferView|null} [initialData] Initial contents, if any.
   * @returns {object|null} The buffer, or null when the backend refused.
   */
  CreateBuffer(description, initialData = null)
  {
    return this._requireAL("CreateBuffer").CreateBuffer(description, initialData);
  }

  /**
   * Creates a texture of the running backend's kind.
   *
   * Carbon's `Tr2TextureAL::Create( desc, usage, cpuUsage, initialData, ctx )`
   * on a default-constructed member (`Tr2ImageIOHelpers.cpp:126`); the context
   * makes it here for the reason `CreateBuffer` is here.
   *
   * @param {object} desc A `Tr2BitmapDimensions`.
   * @param {object} options `{ gpuUsage, cpuUsage, msaa, initialData }`.
   * @returns {object|null} A `Tr2TextureAL`, or null when Create refused.
   */
  CreateTexture(desc, options)
  {
    return this._requireAL("CreateTexture").CreateTexture(desc, options);
  }

  /**
   * Binds the shader program following draws use.
   *
   * Carbon's effect state manager calls this from `ApplyShaderProgram`
   * (`Tr2EffectStateManager.cpp:770-776`). A default-constructed program unbinds
   * the active program.
   *
   * @param {object} shaderProgram A `Tr2ShaderProgramAL`; a default one unbinds.
   * @returns {number} An `ALResult`: whether the backend accepted it.
   */
  SetShaderProgram(shaderProgram)
  {
    return this._requireAL("SetShaderProgram").SetShaderProgram(shaderProgram);
  }

  // Carbon's four immediate draws (Tr2RenderContext.h). Trinity calls these
  // directly - Tr2Blitter ends DrawHelper with SetTopology + DrawPrimitive, and
  // TriStepRenderDebug draws its line vertices with DrawPrimitiveUP - so the
  // context needs them even though the AL is what does the work. They were
  // missing for the usual reason: the batch path never reaches them, and the
  // batch path was all that had been driven.

  /**
   * Draws non-indexed from the bound stream source.
   *
   * @param {number} startVertex First vertex to read.
   * @param {number} primitiveCount Primitives to draw.
   * @returns {number} An `ALResult`: whether the AL accepted the draw.
   */
  DrawPrimitive(startVertex, primitiveCount)
  {
    return this._requireAL("DrawPrimitive").DrawPrimitive(startVertex, primitiveCount);
  }

  /**
   * Draws indexed from the bound stream source and index buffer.
   *
   * @param {number} numVertices Vertices the index range spans.
   * @param {number} startIndex First index to read.
   * @param {number} primitiveCount Primitives to draw.
   * @param {number} [minimumIndex] Smallest index value in the range.
   * @returns {number} An `ALResult`: whether the AL accepted the draw.
   */
  DrawIndexedPrimitive(numVertices, startIndex, primitiveCount, minimumIndex = 0)
  {
    return this._requireAL("DrawIndexedPrimitive").DrawIndexedPrimitive(numVertices, startIndex, primitiveCount, minimumIndex);
  }

  /**
   * Draws non-indexed straight from caller memory, with no buffer bound.
   *
   * @param {number} primitiveCount Primitives to draw.
   * @param {ArrayBufferView} vertexStreamZeroData The vertices.
   * @param {number} vertexStreamZeroStride Bytes per vertex.
   * @returns {number} An `ALResult`: whether the AL accepted the draw.
   */
  DrawPrimitiveUP(primitiveCount, vertexStreamZeroData, vertexStreamZeroStride)
  {
    return this._requireAL("DrawPrimitiveUP").DrawPrimitiveUP(primitiveCount, vertexStreamZeroData, vertexStreamZeroStride);
  }

  /**
   * Draws indexed straight from caller memory. The index width is carried by
   * the array's own type rather than Carbon's two separate overloads.
   *
   * @param {number} numVertices Vertices the index data spans.
   * @param {number} primitiveCount Primitives to draw.
   * @param {ArrayBufferView} indexData The indices.
   * @param {ArrayBufferView} vertexStreamZeroData The vertices.
   * @param {number} vertexStreamZeroStride Bytes per vertex.
   * @returns {number} An `ALResult`: whether the AL accepted the draw.
   */
  DrawIndexedPrimitiveUP(numVertices, primitiveCount, indexData, vertexStreamZeroData, vertexStreamZeroStride)
  {
    return this._requireAL("DrawIndexedPrimitiveUP")
      .DrawIndexedPrimitiveUP(numVertices, primitiveCount, indexData, vertexStreamZeroData, vertexStreamZeroStride);
  }

  /**
   * Binds the vertex declaration. Reached through `ApplyVertexDeclaration`.
   *
   * @param {object} layout A `Tr2VertexLayoutAL`.
   * @returns {number} An `ALResult`: whether the AL accepted it.
   */
  SetVertexLayout(layout)
  {
    return this._requireAL("SetVertexLayout").SetVertexLayout(layout);
  }

  /**
   * Draws the bound geometry, indexed.
   *
   * @param {number} indexCountPerInstance Indices each instance reads.
   * @param {number} instanceCount Instances to draw.
   * @param {number} startIndexLocation First index to read.
   * @param {number} baseVertexLocation Value added to every index.
   * @param {number} startInstanceLocation First instance id.
   * @returns {number} An `ALResult`: whether the AL accepted it.
   */
  DrawIndexedInstanced(
    indexCountPerInstance,
    instanceCount,
    startIndexLocation,
    baseVertexLocation,
    startInstanceLocation
  )
  {
    return this._requireAL("DrawIndexedInstanced").DrawIndexedInstanced(
      indexCountPerInstance,
      instanceCount,
      startIndexLocation,
      baseVertexLocation,
      startInstanceLocation
    );
  }

  /**
   * Draws the bound geometry, non-indexed.
   *
   * @param {number} vertexCountPerInstance Vertices each instance reads.
   * @param {number} instanceCount Instances to draw.
   * @param {number} startVertexLocation First vertex to read.
   * @param {number} startInstanceLocation First instance id.
   * @returns {number} An `ALResult`: whether the AL accepted it.
   */
  DrawInstanced(vertexCountPerInstance, instanceCount, startVertexLocation, startInstanceLocation)
  {
    return this._requireAL("DrawInstanced").DrawInstanced(
      vertexCountPerInstance,
      instanceCount,
      startVertexLocation,
      startInstanceLocation
    );
  }

  /**
   * Draws non-indexed with the arguments read from a buffer at a byte offset
   * (`Tr2RenderContextDx11.h:130`). Carbon passes a `Tr2GpuBuffer` through its
   * `operator Tr2BufferAL&` (`Tr2GpuBuffer.h:61`); callers here pass its
   * `GetGpuBuffer()`.
   *
   * @param {object} params A `Tr2BufferAL` holding the draw arguments.
   * @param {number} [offset] Byte offset of them.
   * @returns {number} An `ALResult`: whether the AL accepted it.
   */
  DrawInstancedIndirect(params, offset = 0)
  {
    return this._requireAL("DrawInstancedIndirect").DrawInstancedIndirect(params, offset);
  }

  /**
   * Draws indexed with the arguments read from a buffer at a byte offset
   * (`Tr2RenderContextDx11.h:129`).
   *
   * @param {object} params A `Tr2BufferAL` holding the draw arguments.
   * @param {number} [offset] Byte offset of them.
   * @returns {number} An `ALResult`: whether the AL accepted it.
   */
  DrawIndexedInstancedIndirect(params, offset = 0)
  {
    return this._requireAL("DrawIndexedInstancedIndirect").DrawIndexedInstancedIndirect(params, offset);
  }

  /**
   * The installed backend, or a failure naming the verb that needed one.
   *
   * @param {string} verb The verb being forwarded.
   * @returns {object} The render-context AL.
   */
  // There is no "no backend" case to guard - the field defaults to the stub and
  // a null assignment restores it. What remains worth checking is whether the
  // installed backend implements the verb: without this, a backend that has not
  // yet ported one fails as "this._al.Foo is not a function" from inside a
  // pass-through, which reads like a typo in Trinity rather than a gap in the
  // backend.
  _requireAL(verb)
  {
    if (typeof this._al[verb] !== "function")
    {
      throw new Error(`${ClassInfo.exposeToBlue(this._al.constructor).classId} does not implement ${verb}.`);
    }

    return this._al;
  }

  /**
   * Binds one batch's geometry and draws it.
   *
   * Carbon's free function `SubmitGeometry` (`Tr2RenderContext.cpp:83-103`),
   * verbatim in order: topology, declaration, both streams, then either the
   * index buffer and an indexed draw or a non-indexed one.
   *
   * A STREAM HERE MAY BE A DESCRIPTOR RATHER THAN A BUFFER. Carbon's batches
   * carry realized allocations because `Tr2MeshBase::CreateGeometryBatch` bakes
   * them in during collection; ours carry a geometry-resource descriptor that
   * something realizes later (`Tr2RenderBatch.geometrySource`). This passes
   * whatever the batch holds, exactly as Carbon does, and it is the backend's
   * business what it receives - which is the point of the boundary.
   *
   * @param {object} batch A `Tr2RenderBatch`.
   * @returns {boolean} Whether the draw was accepted.
   */
  SubmitGeometry(batch)
  {
    // A MESH BATCH ARRIVES WITH A DESCRIPTOR, NOT BUFFERS. Carbon's
    // TriGeometryRes suballocates a LOD's vertex and index data into the shared
    // geometry buffer at LOAD, through the main-thread context
    // (TriGeometryRes.cpp:2019-2140), and the batch carries the allocations'
    // buffers. Our geometry resource cannot reach a context, so the LOD's
    // allocations are made here, at the first submit through THIS context, and
    // the batch's streams and draw arguments are set from them exactly as
    // CreateGeometryBatch sets them in Carbon (Tr2MeshBase.cpp:372-392).
    //
    // A LOD that cannot be realized yet (its geometry still loading) is not
    // drawn: Carbon's CreateGeometryBatch returns an invalid batch when
    // `!lod->m_allocationsValid` (Tr2MeshBase.cpp:345-347), so it never reaches
    // a submit. Falling through drew non-indexed on the previous batch's
    // streams, which WebGPU refused, dropping the frame.
    if (batch.geometrySource && !batch.vertexStreams[0] && !RealizeBatchGeometry(batch, this)) return false;

    // Wireframe as a line list over the LOD's edge buffer, since no browser
    // backend has Carbon's fill mode (Tr2EffectStateManager's wireframe note).
    // The batch itself is left as built.
    const wireframe = this._esm.IsWireframeRendering()
      && batch.geometrySource
      && batch.indexBuffer
      && batch.topology === Topology.TOP_TRIANGLES
      ? ResolveWireframeDraw(batch, this)
      : null;

    this.SetTopology(wireframe ? Topology.TOP_LINES : batch.topology);
    this._esm.ApplyVertexDeclaration(batch.vertexDeclaration);

    if (batch.vertexStreams[0]) this._esm.ApplyStreamSource(0, batch.vertexStreams[0], 0, batch.stride[0]);
    if (batch.vertexStreams[1]) this._esm.ApplyStreamSource(1, batch.vertexStreams[1], 0, batch.stride[1]);

    if (wireframe)
    {
      this._esm.ApplyIndexBuffer__Stride(wireframe.indexBuffer, wireframe.indexStride);

      return !Failed(this.DrawIndexedInstanced(
        wireframe.indexCountPerInstance,
        batch.instanceCount,
        wireframe.startIndexLocation,
        batch.baseVertexLocation,
        batch.startInstanceLocation
      ));
    }

    if (batch.indexBuffer)
    {
      this._esm.ApplyIndexBuffer__Stride(batch.indexBuffer, batch.indexStride);

      return !Failed(this.DrawIndexedInstanced(
        batch.indexCountPerInstance,
        batch.instanceCount,
        batch.startIndexLocation,
        batch.baseVertexLocation,
        batch.startInstanceLocation
      ));
    }

    return !Failed(this.DrawInstanced(
      batch.indexCountPerInstance,
      batch.instanceCount,
      batch.startIndexLocation,
      batch.startInstanceLocation
    ));
  }

  /**
   * Clears an unordered-access view on the backend; clearWithFloat selects
   * float rather than integer clearing.
   *
   * @param {*} buffer The buffer whose unordered-access view is cleared.
   * @param {*} value The clear value.
   * @param {boolean} [clearWithFloat=false] Whether to clear with floats rather than integers.
   * @returns {number} The backend's `ALResult`: whether the clear was encoded.
   */
  ClearUav(buffer, value, clearWithFloat = false)
  {
    return this._requireAL("ClearUav").ClearUav(buffer, value, clearWithFloat);
  }

  /**
   * Hands a draw's bones to a backend that carries them in a uniform block.
   *
   * Carbon's shaders read the ring; see `BONE_BLOCK_CAPACITY`.
   *
   * @param {object|null} objectData The draw's per-object data, a record or a `{ vs, ps }` pair.
   * @returns {void}
   */
  _ApplyBoneBlock(objectData)
  {
    if (!this.GetCaps().BONE_BLOCK_CAPACITY) return;

    if (objectData && objectData.boneBlock) this._al.SetBoneBlock(objectData.boneBlock, objectData.boneBlockCount);
    else this._al.SetBoneBlock(null, 0);
  }

  /**
   * Dispatches the bound compute program with a thread-group count per axis.
   *
   * Carbon's AL verb (`Tr2RenderContextDx11.h:151`). The effect is not an
   * argument: `Tr2Renderer.runComputeShader` binds each pass, then calls this.
   *
   * @param {number} groupDimX Thread groups along x.
   * @param {number} groupDimY Thread groups along y.
   * @param {number} groupDimZ Thread groups along z.
   * @returns {number} The backend's `ALResult`: whether the dispatch was encoded.
   */
  RunComputeShader(groupDimX, groupDimY, groupDimZ)
  {
    return this._requireAL("RunComputeShader").RunComputeShader(groupDimX, groupDimY, groupDimZ);
  }

  /**
   * Dispatches the bound compute program with its group counts read from a
   * buffer at a byte offset (`Tr2RenderContextDx11.h:152`); see
   * `Tr2Renderer.runComputeShaderIndirect`.
   *
   * @param {*} indirectParams The buffer holding the group counts.
   * @param {number} offset The byte offset of the group counts in the buffer.
   * @returns {number} The backend's `ALResult`.
   */
  RunComputeShaderIndirect(indirectParams, offset)
  {
    return this._requireAL("RunComputeShaderIndirect").RunComputeShaderIndirect(indirectParams, offset);
  }

  /**
   * Records the upscaler context the following work belongs to.
   *
   * @param {number} upscalingContextID The upscaler context; the body does not store it.
   * @returns {boolean} Always true.
   */
  SetUpscalingContextID(upscalingContextID)
  {
    return true;
  }

  /**
   * Records the debug renderer to route subsequent debug drawing through; null
   * detaches it. The renderer is retained because EndFrame clears it, as
   * Carbon clears its s_debugTextRenderer static.
   *
   * @param {object|null} renderer The debug renderer, or null.
   * @returns {boolean} Always true.
   */
  SetDebugRenderer(renderer)
  {
    this._debugRenderer = renderer ?? null;
    return true;
  }

  /**
   * The debug renderer installed on this context, or null.
   *
   * Carbon has no getter because its equivalent is a `Tr2Renderer` static the
   * clearing code reads directly; ours lives here, so `Tr2Renderer.EndFrame`
   * needs a way to reach it.
   *
   * @returns {object|null} The installed debug renderer.
   */
  GetDebugRenderer()
  {
    return this._debugRenderer;
  }

  /**
   * Ends the frame at the device level.
   *
   * THIS IS NOT THE SWAP CHAIN'S PRESENT. Carbon has two, and they are reached
   * from different places: `TriDevice::HandleRenderTick` calls
   * `renderContext.Present()` (`TriDeviceStub.cpp:25`), which is the AL
   * context's frame boundary and what advances the frame number. Native DX11
   * also presents its primary swap chain there (Tr2PrimaryRenderContextDx11.cpp:624-632).
   * Standalone surfaces use Tr2SwapChain::Present via TriStepPresentSwapChain.
   * Browser backends publish completed canvas work in EndScene instead.
   *
   * Forwards presentation to the composed abstraction-layer context. Carbon
   * inherits the same operation from `Tr2RenderContextAL`.
   *
   * @returns {number} An `ALResult` value.
   */
  Present()
  {
    return this._requireAL("Present").Present();
  }

  /**
   * Sets the viewport. The viewport object is held by reference, not copied.
   *
   * @param {object} viewport `{ x, y, width, height, minZ, maxZ }`.
   * @returns {number} An `ALResult`: whether the backend accepted it.
   */
  SetViewport(viewport)
  {
    this._viewport = viewport ?? null;

    return this._requireAL("SetViewport").SetViewport(viewport);
  }

  /**
   * Sets the viewport to the whole of the bound render target.
   *
   * @returns {boolean} False when the backend cannot report the target's size.
   */
  SetFullScreenViewport()
  {
    // The backend knows the bound target's extent, so "full screen" resolves
    // here and now.
    const size = this._requireAL("GetRenderTargetSize").GetRenderTargetSize(0);

    if (Failed(size.result)) return false;

    this._esm.UpdateRenderTargetViewport(size.width, size.height);
    this._esm.SetupViewport();

    return true;
  }

  /**
   * The viewport last set, or null while the context is in fullscreen-viewport
   * mode.
   *
   * @returns {object|null} A copy of the viewport, or null.
   */
  GetViewport()
  {
    return this._requireAL("GetViewport").GetViewport();
  }

  // The viewport save stack is the effect state manager's, not this context's
  // (`TriStepPushViewport.cpp:9` pushes through `renderContext.m_esm`). It used
  // to live here, which put the authored viewport in one place and the stack
  // that saves it in another.

  /**
   * Sets a single render state, as `TriStepSetRenderState` does
   * (`TriStepSetRenderState.cpp:10-14`). Both arguments are coerced to
   * unsigned integers.
   *
   * @param {number} state A `RenderState` value.
   * @param {number} value The value to set.
   * @returns {number} An `ALResult`: whether the backend accepted it.
   */
  SetRenderState(state, value)
  {
    return this._requireAL("SetRenderState").SetRenderState(Number(state) >>> 0, Number(value) >>> 0);
  }

  /**
   * Applies a whole render-state setup, with the state manager's overrides.
   *
   * Carbon's `DoApplyRenderStates` ends with
   * `m_renderContext.SetRenderStates( &kv[0], kv.size() / 2 )`
   * (`Tr2EffectStateManager.cpp:753`), where its context IS the backend. Ours
   * composes, so this forwards - and carries the interpreted setup rather than
   * a resolved pair list, because a registered setup is interpreted once at
   * registration here and the backend projects it.
   *
   * @param {object} setup A `Tr2RenderStateSetup`.
   * @param {object} [overrides] The state manager's render-state overrides.
   * @returns {number} An `ALResult`: whether the backend accepted it.
   */
  SetRenderStates(setup, overrides = null)
  {
    return this._requireAL("SetRenderStates").SetRenderStates(setup, overrides);
  }

  /**
   * Applies the standard state block for a rendering mode, through the state manager.
   *
   * @param {number} renderingMode The `RenderingMode`.
   * @returns {boolean} What the state manager returns: whether the mode carries states to apply.
   */
  ApplyStandardStates(renderingMode)
  {
    return this._esm.ApplyStandardStates(Number(renderingMode) >>> 0);
  }

  /**
   * Toggles wireframe rendering.
   *
   * THE STATE MANAGER OWNS THIS, as it owns the cull-mode and depth-test
   * overrides beside it. Carbon's own step goes straight there -
   * `renderContext.m_esm.SetWireframeRendering( m_enableWireframe )`
   * (`TriStepEnableWireframeMode.cpp:...`) - and never through the context at
   * all. This forwards for callers that already hold a context.
   *
   * @param {boolean} enabled Whether to draw wireframe.
   * @returns {boolean} Whether the override was applied.
   */
  SetWireframeRendering(enabled)
  {
    return this._esm.SetWireframeRendering(!!enabled);
  }

  /**
   * Appends a diagnostic record for the frame.
   *
   * @param {*} diagnostic The record to append.
   */
  AddDiagnostic(diagnostic)
  {
    this._diagnostics.push(diagnostic);
  }

  /**
   * A copy of the diagnostics recorded since the last ClearDiagnostics.
   *
   * @returns {Array} The recorded diagnostics.
   */
  GetDiagnostics()
  {
    return this._diagnostics.slice();
  }

  /**
   * Drops all recorded diagnostics.
   *
   * Empties the diagnostics list in place.
   */
  ClearDiagnostics()
  {
    this._diagnostics.length = 0;
  }

  /**
   * Releases the main-thread render context, as Carbon does
   * (`Tr2RenderContext.cpp:310-318`). The next reach for it builds a new one.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  static DestroyMainThreadRenderContext()
  {
    if (s_mainThreadRenderContext) s_mainThreadRenderContext.Destruct();
    s_mainThreadRenderContext = null;
  }
}

// Tr2RenderContext.h:113-148, TrinityALForward.h:48-53. Tr2PrimaryRenderContext is a class of its own only where
// TRINITY_PLATFORM_HAS_PRIMARY_CONTEXT, which is DirectX 11 and 12. On every other platform, and so on all of ours
// (the stub, WebGPU, WebGL2), Carbon writes `#define Tr2PrimaryRenderContext Tr2RenderContext` (h:146) and neither
// BLUE_DEFINEs (Tr2RenderContext_Blue.cpp:291-293) nor exposes it: its two methods close Tr2RenderContext's exposure.
// This export is that define.
export { Tr2RenderContext as Tr2PrimaryRenderContext };

// Source: trinity/trinity/Tr2RenderContext.cpp:300-329
//
// Carbon's file-scope `s_mainThreadRenderContext`, and the free function that
// fills it on first reach. This is the ambient render context: the one a
// caller with no context of its own gets, and the one every `Tr2Renderer`
// static acts on.
//
// Lazy construction follows Carbon and lets module initialization finish
// before a render context is created.
let s_mainThreadRenderContext = null;

/**
 * The main-thread render context, created on first reach.
 *
 * Carbon guards this with a macro (`USE_MAIN_THREAD_RENDER_CONTEXT`) whose
 * whole purpose is to make the site visible, and its header says why: if you
 * are tempted to call this, first make sure no context is available higher up
 * the callstack, and pass that one down instead. The same applies here. The
 * legitimate callers are the `Tr2Renderer` frame statics and `TriDevice`,
 * because Carbon's are the same ones.
 *
 * @returns {Tr2RenderContext} The process-wide context, never null.
 */
export function Tr2RenderContext_GetMainThreadRenderContext()
{
  if (!s_mainThreadRenderContext)
  {
    s_mainThreadRenderContext = new Tr2RenderContext();
  }
  return s_mainThreadRenderContext;
}
