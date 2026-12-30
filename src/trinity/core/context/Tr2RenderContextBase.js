// Source: trinity/trinity/Tr2RenderContext.h:25-74
// Source: trinity/trinity/Tr2RenderContext.cpp:109-150, 353-458, 788-953
//
// The common part of Tr2RenderContext and Tr2PrimaryRenderContext: the effect
// state manager, the per-object constant buffers, the picking variables and the
// RenderBatches family. Carbon's bodies cast `this` to Tr2RenderContext
// (`reinterpret_cast<Tr2RenderContext*>( this )`, cpp:355) to reach the
// abstraction-layer verbs; ours are the same object, so they call `this`, and
// the verbs are Tr2RenderContext's, which composes the AL.
//
// Load it through Tr2RenderContext.js or the context barrel, never first: its
// imports reach Tr2RenderContext_GetMainThreadRenderContext (through the state
// manager, Tr2RingBuffer and Tr2PerObjectData's Tr2Renderer), so entering this
// module first evaluates `Tr2RenderContext extends Tr2RenderContextBase` early.
import { BeClasses } from "#exposure/registry";
import { IRoot } from "#exposure/IRoot";
import { meta, type } from "#schema";
import { ITr2RenderContextEvents } from "../../../trinityal/ITr2RenderContextEvents.js";
import { Tr2ConstantBufferAL } from "../../../trinityal/Tr2ConstantBufferAL/index.js";
import { ConstantBufferSlot, Topology } from "#consts/render-context";
import { RenderingMode } from "#consts/graphics";
import { Tr2VariableStore } from "../variable/Tr2VariableStore.js";
import { TriVariableContentType } from "../../generated/trinityCore/enums.js";
import { Tr2PerObjectData } from "../rawData/perObjectData/Tr2PerObjectData.js";
import { Tr2EffectStateManager } from "../../shader/Tr2EffectStateManager.js";
import { Tr2RingBuffer } from "../device/Tr2RingBuffer/Tr2RingBuffer.js";
import { CcpStaticStatisticsEntry } from "../../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsType_t } from "../../../global/consts/ccpStatistics.js";
import { Tr2GpuProfiler } from "../Tr2GpuProfiler.js";
import { GPU_REGION, GPU_REGION_END } from "../Tr2GpuProfilerZone.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";

// Tr2RenderContext.cpp:24-25: the batches drawn per frame. batchIndirectDraws and batchExecuteIndirectCalls (:26-27)
// count RenderGdprBatches' indirect draws, which are not ported.
const batchCount = new CcpStaticStatisticsEntry("Trinity/batchCount", true, CcpStatisticsType_t.CST_COUNTER_HIGH, "Batches rendered per frame");
const batchNormalDraws = new CcpStaticStatisticsEntry("Trinity/batchNormalDraws", true, CcpStatisticsType_t.CST_COUNTER_HIGH, "Normal batch draw calls per frame");

/** Carbon's s_passNames (Tr2RenderContext.cpp:334-344): the GPU profiler's zone label for each pass of a batch. */
const PASS_NAMES = [ "Pass #1", "Pass #2", "Pass #3", "Pass #4", "Pass #5", "Pass #6", "Pass #7", "Pass #8", "Pass #..." ];

/** Carbon DEFAULT_TECHNIQUE (Tr2RenderContext.h:37). */
const DEFAULT_TECHNIQUE = "Main";

/**
 * Common part of Tr2RenderContext and Tr2PrimaryRenderContext: the
 * Tr2EffectStateManager instance, the per-object constant buffers and the
 * batch walks. Not exposed to Blue.
 *
 * Carbon: Tr2RenderContextBase (trinity/trinity/Tr2RenderContext.h:25-74)
 *
 * @carbon
 */
@meta.define({
  name: "Tr2RenderContextBase",
  // Tr2RenderContext.h:25: the C++ base list, in Carbon's order.
  inherit: [ IRoot, ITr2RenderContextEvents ]
})
export class Tr2RenderContextBase extends IRoot
{
  // Carbon's context OWNS its state manager as a public member
  // (`Tr2RenderContext.h:35`), and its render steps reach the Trinity-level
  // verbs through it - `renderContext.m_esm.SetViewport(...)`
  // (`TriStepSetViewport.cpp:25`). Ours composes rather than inherits, so the
  // manager is bound to this context once and never rebound.

  /** m_esm (Tr2RenderContext.h:35) */
  @type.object.embed("Tr2EffectStateManager")
  _esm = new Tr2EffectStateManager().SetRenderContext(this);

  /** m_perObjectConstantBuffers[CBUFFER_COUNT] (Tr2RenderContext.h:60): value members, invalid until filled. */
  @type.object.embed.array("Tr2ConstantBufferAL", ConstantBufferSlot.CBUFFER_COUNT)
  _perObjectConstantBuffers = Array.from({ length: ConstantBufferSlot.CBUFFER_COUNT }, () => new Tr2ConstantBufferAL());

  // m_backBuffer (h:69) and the three picking TriVariable pointers (h:71-73)
  // are not held: GetBackBuffer and OnContextCreated are not implemented, and
  // the picking walks look their variables up in the global store.

  /** The objectId TriVariable, registered on first use; see GetObjectIdVariable. */
  _objectIdVariable = null;

  /**
   * Registers native picking variables before effects bind their constants
   * (Tr2RenderContext.cpp:109-120). Carbon's constructor takes the context its
   * state manager binds to; that is always this object, so the field binds it.
   *
   * @adapted Also registers the pre-92483097 objectId variable, which shipped primitive shaders still use.
   */
  constructor()
  {
    super();
    // Tr2RenderContext.cpp:112
    this._esm.Initialize();

    // The picking framework is Tr2RenderContext's setting; Carbon reaches the
    // derived class through its cast (cpp:355), and this through the instance.
    const store = Tr2VariableStore.globalStore();
    store.RegisterVariableInternal("pickingObjectLowBits", TriVariableContentType.TRIVARIABLE_INT, 0);
    store.RegisterVariableInternal("pickingObjectHighBits", TriVariableContentType.TRIVARIABLE_INT, 0);
    this._GetPickingAreaVariable(this.constructor.eveSpacePickingFramework === "objectId"
      ? TriVariableContentType.TRIVARIABLE_FLOAT : TriVariableContentType.TRIVARIABLE_INT);
    this.GetObjectIdVariable();
  }

  /**
   * Called by Tr2RenderContextAL when a primary or secondary context is created
   * (Tr2RenderContext.cpp:131-136). Carbon attaches m_backBuffer to the AL's
   * default back buffer, and m_backBuffer is not held.
   *
   * @notImplemented m_backBuffer is not held: our backend attaches the render target from outside, and no backend calls OnContextCreated.
   * @param {object} renderContext The AL render context created.
   * @returns {void}
   * @carbon
   */
  OnContextCreated(renderContext)
  {
    throw new Error("Tr2RenderContextBase.OnContextCreated is not implemented in CarbonEngineJS.");
  }

  /**
   * The back buffer render target as a Blue-exposed Tr2RenderTarget
   * (Tr2RenderContext.cpp:146-149); Blue names it GetDefaultBackBuffer.
   *
   * @notImplemented m_backBuffer is not held: our backend attaches the render target from outside, and no backend calls OnContextCreated.
   * @returns {object} The back buffer render target.
   * @carbon
   */
  GetBackBuffer()
  {
    throw new Error("Tr2RenderContextBase.GetBackBuffer is not implemented in CarbonEngineJS.");
  }

  /**
   * The effect state manager this context owns.
   *
   * @returns {Tr2EffectStateManager} The manager.
   */
  GetEffectStateManager()
  {
    return this._esm;
  }

  /**
   * Draws one finalized batch accumulator (Tr2RenderContext.cpp:788-803): one sorted by effect group by group,
   * any other in order.
   *
   * The accumulator is passed by reference, not copied. It is finalized by the
   * time it arrives - sorting and grouping are Trinity's - and copying it would
   * lose the group runs that Finalize wrote.
   *
   * @param {ITriRenderBatchAccumulator} batches Finalized accumulator.
   * @param {string} [techniqueName] Carbon's DEFAULT_TECHNIQUE.
   * @returns {void}
   * @carbon
   */
  RenderBatches(batches, techniqueName = DEFAULT_TECHNIQUE)
  {
    Tr2RingBuffer.prepareInstances(this);

    if (batches.IsChainedByEffect())
    {
      this.RenderBatchesSortedByEffect(batches, techniqueName);
    }
    else
    {
      this.RenderBatchesInOrder(batches, techniqueName);
    }
  }

  /**
   * Draws every batch with the override's pixel shader in place of its own: each batch keeps its own vertex stage, its
   * material's constants and resources, and its per-object data; the override supplies the pixel shader and its pass's
   * render states. This is how Carbon draws its visualizers and render-object steps over geometry authored for colour.
   *
   * Carbon: Tr2RenderContextBase::RenderBatchesWithOverride (Tr2RenderContext.cpp:805-880). A null override falls through
   * to RenderBatches (cpp:810-814). Per batch and per override pass: `Tr2Shader::ApplyShaderOverride` makes the batch's
   * pass-0 program with the override's pixel shader (cpp:853), the batch's material applies its pass-0 data to that
   * program (:854), the override's pass render states apply (:855), and the per-object data is set with the override's
   * stage mask (:857-860). Carbon's UseTextures (cpp:828) acts only with heap views, which no backend here has.
   *
   * @adapted returns whether there were batches to draw, where Carbon returns void; the per-object upload goes through the same dispatch as RenderBatchesInOrder.
   * @param {object} batches Finalized accumulator.
   * @param {object|null} overrideMaterial The material whose pixel shader replaces each batch's, or null.
   * @param {string} [techniqueName] Carbon's DEFAULT_TECHNIQUE.
   * @returns {boolean} Whether there were batches.
   */
  RenderBatchesWithOverride(batches, overrideMaterial = null, techniqueName = DEFAULT_TECHNIQUE)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2RenderContextBase::RenderBatchesWithOverride");
    try
    {
      if (!batches) return false;
      if (!overrideMaterial)
      {
        this.RenderBatches(batches, techniqueName);
        return true;
      }

      Tr2RingBuffer.prepareInstances(this);
      GPU_REGION(this, "Tr2RenderContextBase::RenderBatchesWithOverride");

      // Ask before drawing: renews what the effect holds, and skips it while its resource is not good.
      const overrideShader = overrideMaterial.IsGood() ? overrideMaterial.GetShaderStateInterface() : null;
      if (overrideShader)
      {
        this._RenderBatchListWithOverride(batches.GetGdprBatches(), overrideShader, techniqueName);
        this._RenderBatchListWithOverride(batches.GetBatches(), overrideShader, techniqueName);
      }

      GPU_REGION_END(this);
      return true;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon's RenderBatch lambda in RenderBatchesWithOverride (Tr2RenderContext.cpp:837-870), over one batch vector.
   *
   * @param {Array<Tr2RenderBatch>} list The batches.
   * @param {Tr2Shader} overrideShader The override material's shader.
   * @param {string} techniqueName The technique each batch's shader draws.
   * @returns {void}
   * @carbon
   */
  _RenderBatchListWithOverride(list, overrideShader, techniqueName)
  {
    const buffers = this._perObjectConstantBuffers;
    const overrideMask = overrideShader.GetShaderTypeMask(0);
    for (let i = 0; i < list.length; i++)
    {
      const batch = list[i];
      const technique = batch.shader.GetTechniqueIndex(techniqueName);
      if (technique < 0) continue;

      this._esm.ApplyStandardStates(batch.renderingMode);

      // Fix (Tr2RenderContext.cpp:848; Carbon known defect CE-515): Carbon takes the override's pass count for the batch's
      // technique index, past the end of an override with fewer techniques; we take its technique 0's, which
      // ApplyShaderOverride (Tr2Shader.cpp:176), ApplyRenderStates and GetShaderTypeMask use.
      const passCount = overrideShader.GetPassCount(0);
      for (let passIndex = 0; passIndex < passCount; passIndex++)
      {
        const program = batch.shader.ApplyShaderOverride(technique, 0, overrideShader, passIndex, this);
        batch.material.ApplyMaterialDataForPassWithOverride(technique, 0, program, this);
        overrideShader.ApplyRenderStates(0, passIndex, this);

        if (batch.objectData)
        {
          const objectData = BeClasses.DynamicCast(batch.objectData, Tr2PerObjectData);
          if (objectData) objectData.SetPerObjectDataToDevice(buffers, overrideMask, this);
          else Tr2PerObjectData.setPerObjectDataToDevice(batch.objectData, buffers, overrideMask, this);
          this._ApplyBoneBlock(batch.objectData);
        }

        Tr2GpuProfiler.GetProfiler().Begin(batch.material, Tr2RenderContextBase._GetPassName(passIndex), this);
        this.SubmitGeometry(batch);
        Tr2GpuProfiler.GetProfiler().End(this);

        batchCount.Inc();
      }
    }
  }


  /**
   * Our dispatcher between the two native single-pass picking frameworks.
   * @param {object} batches Finalized accumulator.
   * @param {string} [techniqueName] Carbon's DEFAULT_TECHNIQUE.
   * @returns {number} Number of submitted batches.
   */
  RenderBatchesForPicking(batches, techniqueName = DEFAULT_TECHNIQUE)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2RenderContextBase::RenderBatchesForPicking");
    try
    {
      // Tr2RenderContext's setting, reached through the instance as the constructor does.
      switch (this.constructor.eveSpacePickingFramework)
      {
        case "objectId": return this.RenderBatchesForPicking__ObjectId(batches, techniqueName);
        case "pointer": return this.RenderBatchesForPicking__Pointer(batches, techniqueName);
        default: throw new TypeError("Unknown eveSpacePickingFramework; expected objectId or pointer.");
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Keeps the one global area's binding identity while selecting its native
   * type for this draw. Invalidate permits re-registration without replacing
   * the TriVariable held by existing effect handles. JS can run both native
   * revisions in one process, unlike Carbon's compile-time choice.
   * @param {number} contentType FLOAT for objectId, INT for pointer words.
   * @returns {TriVariable} The existing or newly registered area variable.
   */
  _GetPickingAreaVariable(contentType)
  {
    const store = Tr2VariableStore.globalStore();
    const current = store.FindLocalVariable("areaId");
    if (current && current.GetType() !== contentType) current.Invalidate();
    return store.RegisterVariableInternal("areaId", contentType, 0);
  }

  /**
   * Pre-92483097 Tr2RenderContext.cpp:887-946: request-local object and area
   * indices are FLOAT globals. Material application owns texture binding here.
   *
   * @adapted The pre-92483097 objectId walk, kept beside the pointer walk for shipped float-output effects.
   * @param {object} batches Finalized accumulator.
   * @param {string} [techniqueName] Carbon's DEFAULT_TECHNIQUE.
   * @returns {number} Number of submitted batches.
   */
  RenderBatchesForPicking__ObjectId(batches, techniqueName = DEFAULT_TECHNIQUE)
  {
    Tr2RingBuffer.prepareInstances(this);
    const objectId = this.GetObjectIdVariable();
    const area = this._GetPickingAreaVariable(TriVariableContentType.TRIVARIABLE_FLOAT);
    const buffers = this._perObjectConstantBuffers;
    const list = batches.GetBatches();
    let currentObjectData = null, drawn = 0;
    for (let i = 0; i < list.length; i++)
    {
      const batch = list[i];
      const technique = batch.shader.GetTechniqueIndex(techniqueName);
      if (technique < 0) continue;
      if (batch.objectData)
      {
        if (batch.objectData !== currentObjectData)
        {
          batch.objectData.SetPerObjectDataToDevice(buffers, batch.shader.GetShaderTypeMask(technique), this);
          this._ApplyBoneBlock(batch.objectData);
          currentObjectData = batch.objectData;
        }
        objectId.SetValue(batch.objectData.GetUserData());
        area.SetValue(batch.pickingData >>> 0);
      }
      if (batch.shader.GetPassCount(technique) !== 1) throw new Error("Picking requires a single-pass technique.");
      batch.shader.ApplyAllStateForPass(technique, 0, this);
      batch.material.ApplyMaterialDataForPass(technique, 0, this);
      Tr2GpuProfiler.GetProfiler().Begin(batch.material, "", this);
      this.SubmitGeometry(batch);
      Tr2GpuProfiler.GetProfiler().End(this);
      batchCount.Inc();
      drawn++;
    }
    return drawn;
  }

  /**
   * Carbon 92483097's single-pass picking walk. The uint64 identity is split into two
   * integer variables without ever converting the full value to Number.
   * Texture binding occurs through ApplyMaterialDataForPass in this port.
   *
   * @adapted The variables are looked up in the global store, and texture binding is the material's.
   * @param {object} batches Finalized accumulator.
   * @param {string} [techniqueName] Carbon's DEFAULT_TECHNIQUE.
   * @returns {number} Number of submitted batches.
   */
  RenderBatchesForPicking__Pointer(batches, techniqueName = DEFAULT_TECHNIQUE)
  {
    Tr2RingBuffer.prepareInstances(this);
    const store = Tr2VariableStore.globalStore();
    const low = store.RegisterVariableInternal("pickingObjectLowBits", TriVariableContentType.TRIVARIABLE_INT, 0);
    const high = store.RegisterVariableInternal("pickingObjectHighBits", TriVariableContentType.TRIVARIABLE_INT, 0);
    const area = this._GetPickingAreaVariable(TriVariableContentType.TRIVARIABLE_INT);
    const buffers = this._perObjectConstantBuffers;
    const list = batches.GetBatches();
    let currentObjectData = null;
    let drawn = 0;
    for (let i = 0; i < list.length; i++)
    {
      const batch = list[i];
      const technique = batch.shader.GetTechniqueIndex(techniqueName);
      if (technique < 0) continue;
      if (batch.objectData)
      {
        if (batch.objectData !== currentObjectData)
        {
          batch.objectData.SetPerObjectDataToDevice(buffers, batch.shader.GetShaderTypeMask(technique), this);
          this._ApplyBoneBlock(batch.objectData);
          currentObjectData = batch.objectData;
        }
        const pointer = batch.objectData.GetPickingPointer();
        // Carbon tests each variable (cpp:926-939): registration returns null on a type conflict (Tr2VariableStore.cpp:419-424).
        if (low) low.SetValue(Number(pointer & 0xffffffffn) | 0);
        if (high) high.SetValue(Number((pointer >> 32n) & 0xffffffffn) | 0);
        if (area) area.SetValue(batch.pickingData | 0);
      }
      if (batch.shader.GetPassCount(technique) !== 1) throw new Error("Picking requires a single-pass technique.");
      batch.shader.ApplyAllStateForPass(technique, 0, this);
      batch.material.ApplyMaterialDataForPass(technique, 0, this);
      Tr2GpuProfiler.GetProfiler().Begin(batch.material, "", this);
      this.SubmitGeometry(batch);
      Tr2GpuProfiler.GetProfiler().End(this);
      batchCount.Inc();
      drawn++;
    }
    return drawn;
  }

  /**
   * Draws every batch in the accumulator's own order.
   *
   * Carbon `Tr2RenderContextBase::RenderBatchesInOrder`
   * (`Tr2RenderContext.cpp:357-430`). THE WALK IS TRINITY'S, and that is the
   * whole point of it being here: Carbon declares this on `Tr2RenderContext.h`,
   * not on any abstraction-layer header, and a grep of `trinity/trinityal/`
   * finds no `RenderBatches` at all. The backend is handed verbs - topology,
   * resource set, constants, draw - and never a batch, a material or an
   * accumulator.
   *
   * Carbon's three `Tr2RingBuffer::PrepareBuffer` calls at the top
   * (cpp:360-362) are trinity's too: the ring is a trinity-core class and
   * prepares through its buffer's own `UpdateBuffer`, as any trinity upload
   * does. They are ported as `Tr2RingBuffer.prepareInstances`, which prepares
   * each ring that exists - without it a skinned draw read a ring nothing ever
   * reached the GPU from.
   *
   * @adapted Takes an override material whose whole program and parameters draw every batch: ours, for callers whose override needs its own vertex stage or parameters, which Carbon's RenderBatchesWithOverride (cpp:805-880) does not give.
   * @param {object} batches A finalized accumulator.
   * @param {string} [techniqueName] The technique to draw.
   * @param {object|null} [overrideMaterial] A material drawn in place of every batch's, or null.
   * @returns {number} How many passes were submitted.
   */
  RenderBatchesInOrder(batches, techniqueName = DEFAULT_TECHNIQUE, overrideMaterial = null)
  {
    Tr2RingBuffer.prepareInstances(this);

    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Direct drawing (sorted)");
    // cpp:365-367: Carbon's platforms other than Metal mark the walk, ours among them.
    GPU_REGION(this, "Direct drawing (sorted)");
    try
    {
      if (!batches) return 0;
      // An override material draws every batch, so it is asked once here.
      // Ask before drawing: renews what the effect holds, and skips it while its resource is not good.
      if (overrideMaterial && !overrideMaterial.IsGood()) return 0;

      // The override material and its shader stand in for every batch's (see
      // the @adapted above); the geometry and per-object data stay the batch's
      // own. The shader is asked once; without one, nothing is drawn (cpp:822-826).
      const overrideShader = overrideMaterial ? overrideMaterial.GetShaderStateInterface() : null;
      if (overrideMaterial && !overrideShader) return 0;

      // Carbon's pointer array into m_perObjectConstantBuffers, filled once
      // before the loop (cpp:371-375); ours holds the same objects.
      const buffers = this._perObjectConstantBuffers;
      const list = batches.GetBatches();

      let lastShader = null;
      let currentObjectData = null;
      let technique = 0;
      let passCount = 0;
      let shaderMask = 0;
      let drawn = 0;

      for (let i = 0; i < list.length; i++)
      {
        const batch = list[i];

        // RM_ANY means "whatever is already set", so Carbon skips the apply
        // rather than applying a mode called any.
        if (batch.renderingMode !== RenderingMode.RM_ANY)
        {
          this._esm.ApplyStandardStates(batch.renderingMode);
        }

        const shader = overrideMaterial ? overrideShader : batch.shader;
        const material = overrideMaterial ? overrideMaterial : batch.material;

        if (shader !== lastShader)
        {
          // Direct, as Carbon is: a batch with no shader is not valid, and
          // Tr2RenderBatch.IsValid uses the shader as its key.
          const found = shader.GetTechniqueIndex(techniqueName);

          // Carbon `continue`s on both of these, which SKIPS THE BATCH and
          // leaves lastShader unchanged, so the next batch re-tests. Reproduced
          // rather than tidied into a cached failure.
          //
          // AND `technique` MUST NOT BE CLOBBERED ON THE WAY OUT. Carbon's
          // GetTechniqueIndex is an out-parameter that it does NOT write when it
          // returns false (`Tr2Shader.cpp:28-46`), so the variable keeps the
          // previous batch's value. Assigning -1 here was wrong in a way only a
          // three-batch sequence shows: S1, S2, S1 - the middle one fails and
          // leaves -1 behind, and the third takes the `shader === lastShader`
          // fast path and draws with technique -1.
          if (found < 0) continue;

          technique = found;

          passCount = shader.GetPassCount(technique);

          if (passCount === 0) continue;

          shaderMask = shader.GetShaderTypeMask(technique);
          lastShader = shader;
        }

        if (batch.objectData && batch.objectData !== currentObjectData)
        {
          // Native instances need virtual dispatch: skinned area data writes a
          // partial palette and delegates the object's PS upload. The static
          // payload path remains for producers returning RawData or { vs, ps }.
          const objectData = BeClasses.DynamicCast(batch.objectData, Tr2PerObjectData);
          if (objectData) objectData.SetPerObjectDataToDevice(buffers, shaderMask, this);
          else Tr2PerObjectData.setPerObjectDataToDevice(batch.objectData, buffers, shaderMask, this);
          this._ApplyBoneBlock(batch.objectData);
          currentObjectData = batch.objectData;
        }

        for (let passIndex = 0; passIndex < passCount; passIndex += 1)
        {
          shader.ApplyAllStateForPass(technique, passIndex, this);
          material.ApplyMaterialDataForPass(technique, passIndex, this);

          const wireframe = this.ApplyGeometry(batch);
          if (!overrideMaterial && !this.IsPipelineStateLoaded()) continue;
          Tr2GpuProfiler.GetProfiler().Begin(batch.material, Tr2RenderContextBase._GetPassName(passIndex), this);
          this.DrawGeometry(batch, wireframe);
          Tr2GpuProfiler.GetProfiler().End(this);

          // COUNTED PER PASS, INSIDE THE LOOP, which is where Carbon counts
          // (`Tr2RenderContext.cpp:429-430`, batchCount and batchNormalDraws;
          // the override walk counts batchCount alone, :868). Counting after the
          // loop counted a batch whose passCount was zero - reachable through a
          // stale passCount left by a previous batch on the same shader - as a
          // batch that drew.
          batchCount.Inc();
          if (!overrideMaterial) batchNormalDraws.Inc();
          drawn += 1;
        }
      }

      return drawn;
    }
    finally
    {
      GPU_REGION_END(this);
      TelemetryZone.end(zone);
    }
  }

  /**
   * Renders batches from an accumulator sorted by effect: the GDPR batches, then the sorted batches, each run of
   * binnable batches as one group (Tr2RenderContext.cpp:771-786).
   *
   * Carbon's UseTextures (cpp:34-73, called at :781) acts only where TRINITY_PLATFORM_SUPPORTS_HEAP_VIEW is set,
   * and no backend here has heap views, so it is not called, as in RenderBatchesInOrder.
   *
   * @param {ITriRenderBatchAccumulator} batches A finalized accumulator.
   * @param {string} [techniqueName] Carbon's DEFAULT_TECHNIQUE.
   * @returns {void}
   * @carbon
   */
  RenderBatchesSortedByEffect(batches, techniqueName = DEFAULT_TECHNIQUE)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2RenderContextBase::RenderBatchesSortedByEffect");
    Tr2RingBuffer.prepareInstances(this);

    this.RenderGdprBatches(batches, techniqueName);
    this.RenderSortedBatches(batches.GetBatches(), techniqueName);
    TelemetryZone.end(zone);
  }

  /**
   * Carbon RenderGdprBatches (Tr2RenderContext.cpp:604-769): sets the topology to triangles and draws the GDPR
   * batches as sorted batches.
   *
   * @adapted the indirect path (cpp:614-767), which Carbon takes on DX12 and Metal with g_gdrEnabled, is not ported:
   *   core WebGPU draws one indirect call at a time
   * @param {ITriRenderBatchAccumulator} batches A finalized accumulator.
   * @param {string} techniqueName The technique to draw.
   * @returns {void}
   * @carbon
   */
  RenderGdprBatches(batches, techniqueName)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2RenderContextBase::RenderGdprBatches");
    this.SetTopology(Topology.TOP_TRIANGLES);
    this.RenderSortedBatches(batches.GetGdprBatches(), techniqueName);
    TelemetryZone.end(zone);
  }

  /**
   * Carbon RenderSortedBatches (Tr2RenderContext.cpp:537-602): draws a finalized vector group by group.
   *
   * @adapted no parallel encoding (cpp:549-585), which needs Carbon's parallel render contexts
   * @param {Array<Tr2RenderBatch>} list The finalized batches.
   * @param {string} techniqueName The technique to draw.
   * @returns {void}
   * @carbon
   */
  RenderSortedBatches(list, techniqueName)
  {
    if (list.length === 0) return;

    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Direct drawing");
    // cpp:545-547: Carbon's platforms other than Metal mark the walk, ours among them.
    GPU_REGION(this, "Direct drawing");
    try
    {
      // Carbon's pointer array into m_perObjectConstantBuffers (cpp:588-592); ours holds the same objects.
      const buffers = this._perObjectConstantBuffers;
      for (let i = 0; i < list.length; i += list[i].groupCount)
      {
        this.RenderBatchGroup(list, i, techniqueName, buffers);
      }
    }
    finally
    {
      GPU_REGION_END(this);
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon RenderBatchGroup (Tr2RenderContext.cpp:460-535): draws one run of binnable batches. The leader's
   * rendering mode and geometry are bound once and each pass's state once per pass; each batch then applies its
   * material and per-object data and draws.
   *
   * @adapted takes the vector and the leader's index, where Carbon takes an iterator. Per-object data that is not a
   *   Tr2PerObjectData uploads through the static form, and bones go to the bone block, as in RenderBatchesInOrder.
   *   In wireframe view each batch is submitted with its own edge indices, since no browser backend has a fill mode.
   * @param {Array<Tr2RenderBatch>} list The finalized batches.
   * @param {number} start The group leader's index.
   * @param {string} techniqueName The technique to draw.
   * @param {Array<Tr2ConstantBufferAL>} buffers The per-object constant buffers.
   * @returns {void}
   * @carbon
   */
  RenderBatchGroup(list, start, techniqueName, buffers)
  {
    const first = list[start];
    const end = start + first.groupCount;

    if (first.renderingMode !== RenderingMode.RM_ANY)
    {
      this._esm.ApplyStandardStates(first.renderingMode);
    }

    const shader = first.shader;
    const technique = shader.GetTechniqueIndex(techniqueName);
    if (technique < 0) return;
    const passCount = shader.GetPassCount(technique);
    if (passCount === 0) return;

    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), first.material.GetEffectPathName());
    const shaderMask = shader.GetShaderTypeMask(technique);

    this._esm.ApplyVertexDeclaration(first.vertexDeclaration);
    if (first.vertexStreams[0]) this._esm.ApplyStreamSource(0, first.vertexStreams[0], 0, first.stride[0]);
    if (first.vertexStreams[1]) this._esm.ApplyStreamSource(1, first.vertexStreams[1], 0, first.stride[1]);
    if (first.indexBuffer) this._esm.ApplyIndexBuffer__Stride(first.indexBuffer, first.indexStride);

    const wireframe = this._esm.IsWireframeRendering();
    for (let passIndex = 0; passIndex < passCount; passIndex++)
    {
      shader.ApplyAllStateForPass(technique, passIndex, this);

      for (let i = start; i < end; i++)
      {
        const batch = list[i];
        batch.material.ApplyMaterialDataForPass(technique, passIndex, this);
        if (batch.objectData)
        {
          const objectData = BeClasses.DynamicCast(batch.objectData, Tr2PerObjectData);
          if (objectData) objectData.SetPerObjectDataToDevice(buffers, shaderMask, this);
          else Tr2PerObjectData.setPerObjectDataToDevice(batch.objectData, buffers, shaderMask, this);
          this._ApplyBoneBlock(batch.objectData);
        }
        const edges = wireframe ? this.ApplyGeometry(batch) : null;
        if (!wireframe) this.SetTopology(batch.topology);
        // @adapted Both normal and GDPR groups submit individual draws here.
        if (!this.IsPipelineStateLoaded()) continue;

        Tr2GpuProfiler.GetProfiler().Begin(batch.material, Tr2RenderContextBase._GetPassName(passIndex), this);
        if (wireframe)
        {
          this.DrawGeometry(batch, edges);
        }
        else if (first.indexBuffer)
        {
          this.DrawIndexedInstanced(batch.indexCountPerInstance, batch.instanceCount, batch.startIndexLocation, batch.baseVertexLocation, batch.startInstanceLocation);
        }
        else
        {
          this.DrawInstanced(batch.indexCountPerInstance, batch.instanceCount, batch.startIndexLocation, batch.startInstanceLocation);
        }
        Tr2GpuProfiler.GetProfiler().End(this);
      }
      batchCount.Add(first.groupCount);
      batchNormalDraws.Add(first.groupCount);
    }
    TelemetryZone.end(zone);
  }

  /**
   * The GPU profiler's label for a pass of a batch (Tr2RenderContext.cpp:346-349).
   *
   * Bug (Tr2RenderContext.cpp:346-349; Carbon known defect CE-322): the index is clamped to the table's length, not
   * its last index, so a tenth pass or later reads one past the table (undefined here) instead of "Pass #...".
   *
   * @param {number} passIndex The pass.
   * @returns {string} Its label.
   */
  static _GetPassName(passIndex)
  {
    return PASS_NAMES[Math.min(passIndex, PASS_NAMES.length)];
  }

  /**
   * True when any batch's shader implements the technique with at least one
   * pass - Carbon's cheap "can this pass be skipped entirely" pre-check
   * (Tr2RenderContext.cpp:435-458). Consecutive batches sharing a shader are
   * tested once.
   *
   * @param {Array<object>} batches Tr2RenderBatch entries.
   * @param {string} techniqueName The technique to look for.
   * @returns {boolean} Whether any batch draws the technique.
   */
  static TechniqueInBatch(batches, techniqueName)
  {
    let prevShader = null;
    for (let i = 0; i < batches.length; i++)
    {
      const shader = batches[i].shader;
      if (shader === prevShader)
      {
        continue;
      }
      prevShader = shader;
      const technique = shader.GetTechniqueIndex(techniqueName);
      if (technique < 0)
      {
        continue;
      }
      if (shader.GetPassCount(technique) > 0)
      {
        return true;
      }
    }
    return false;
  }

  /**
   * The per-object constant buffer for one slot.
   *
   * Carbon `Tr2RenderContextBase::GetConstantBuffer` (`Tr2RenderContext.h:54-57`),
   * which returns a pointer into `m_perObjectConstantBuffers` - an array of
   * `CBUFFER_COUNT` value members, one per shader stage plus a GUI slot.
   *
   * THE CONTEXT OWNING THESE IS THE POINT, not an implementation detail.
   * `RenderBatchGroup` collects them once and hands the same array to every
   * batch in a group, so a group of two hundred objects refills one buffer per
   * stage rather than allocating two hundred. A per-draw allocation would be
   * correct and unusably slow.
   *
   * Carbon default-constructs them as value members and they are invalid until
   * `FillAndSetConstants` creates one at the size it needs
   * (`Tr2RenderUtils.cpp:106-110`); ours are the same backend-neutral
   * `Tr2ConstantBufferAL` values.
   *
   * @param {number} slot A `ShaderType`, or `CBUFFER_GUI`.
   * @returns {object} A `Tr2ConstantBufferAL`.
   */
  GetConstantBuffer(slot)
  {
    return this._perObjectConstantBuffers[slot];
  }

  /**
   * The global "objectId" TriVariable Carbon registers at context
   * construction and stamps per batch during picking in the donor before
   * 92483097. Retained for shipped primitive shaders using that scalar name.
   *
   * @returns {TriVariable} The global float variable, registered and set to 0 on first call.
   */
  GetObjectIdVariable()
  {
    if (!this._objectIdVariable)
    {
      const variable = Tr2VariableStore.globalStore().RegisterVariableType("objectId", TriVariableContentType.TRIVARIABLE_FLOAT);
      variable.SetValue(0);
      this._objectIdVariable = variable;
    }
    return this._objectIdVariable;
  }
}
