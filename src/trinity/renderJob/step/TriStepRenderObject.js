// Source: trinity/trinity/RenderJob/TriStepRenderObject.h
import { exposure as be } from "#be";
//   trinity/trinity/RenderJob/TriStepRenderObject.cpp
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { RenderingMode, TriBatchType } from "#consts/graphics";
import { TriRenderBatchMap } from "../../core/batch/TriRenderBatchMap.js";
import { TriRenderStep } from "./TriRenderStep.js";

/**
 * A render step that renders a single renderable, optionally overriding its material.
 *
 * No own teardown hook: Carbon's destructor (RenderJob/TriStepRenderObject.cpp:35-41) only deletes the
 * m_batches accumulators, which are GC-owned here and cleared after every Run.
 */
@be.define({
  name: "TriStepRenderObject",
  // TriStepRenderObject.h:17-18: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "renderable", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "effectOverride", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "renderOpaque", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "renderDecal", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "renderTransparent", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "renderAdditive", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 1 ]
  ],
  chainTo: TriRenderStep
})
export class TriStepRenderObject extends TriRenderStep
{

  /**
   * Carbon's file-scope `ALL_TYPES` (TriStepRenderObject.cpp:9-22): the four batch types, paired by index with
   * `renderingModes` (batch type i is drawn under rendering mode i, and m_typeEnabled[i] gates the pair). Read-only by convention.
   *
   * @type {number[]}
   */
  static allTypes = [
    TriBatchType.TRIBATCHTYPE_OPAQUE,
    TriBatchType.TRIBATCHTYPE_DECAL,
    TriBatchType.TRIBATCHTYPE_TRANSPARENT,
    TriBatchType.TRIBATCHTYPE_ADDITIVE
  ];

  /**
   * Carbon's file-scope `RENDERING_MODES` (TriStepRenderObject.cpp:9-22): the rendering mode each `allTypes` entry is
   * drawn under, by index. Read-only by convention.
   *
   * @type {number[]}
   */
  static renderingModes = [
    RenderingMode.RM_OPAQUE,
    RenderingMode.RM_DECAL,
    RenderingMode.RM_ALPHA,
    RenderingMode.RM_ALPHA_ADDITIVE
  ];

  /** m_effectOverride (Tr2MaterialPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Material")
  effectOverride = null;

  /** m_typeEnabled[3] (bool) [READWRITE, PERSIST] */
  @type.boolean
  renderAdditive = true;

  /** m_typeEnabled[1] (bool) [READWRITE, PERSIST] */
  @type.boolean
  renderDecal = true;

  /** m_typeEnabled[0] (bool) [READWRITE, PERSIST] */
  @type.boolean
  renderOpaque = true;

  /** m_typeEnabled[2] (bool) [READWRITE, PERSIST] */
  @type.boolean
  renderTransparent = true;

  /** m_renderable (ITr2RenderablePtr) [READWRITE, PERSIST] */
  @type.object.ref("ITr2Renderable")
  renderable = null;

  // m_batches (EveSpaceScene::BatchMap). Carbon builds the four accumulators in
  // the constructor from the global Tr2Renderer::GetPoolAllocator (cpp:25-32);
  // ours reaches the allocator through the render context, so the map is built
  // on first Execute instead. Instance state, never serialized: the accumulators
  // are scratch that Execute fills and empties within the one call.
  /** @carbon */
  _batches = null;

  /**
   * Carbon method __init__ -> py__init__ (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS).
   *
   * @implemented
   * @param {ITr2Renderable|null} [renderable] The renderable the step draws.
   */
  __init__(renderable = null)
  {
    this.renderable = renderable;
  }

  /**
   * Whether each of Carbon's four batch types is enabled, in `allTypes` order.
   *
   * @returns {boolean[]} The opaque, decal, transparent and additive flags.
   */
  _GetTypeEnabled()
  {
    return [ this.renderOpaque, this.renderDecal, this.renderTransparent, this.renderAdditive ];
  }

  /**
   * Collects the renderable's batches, then draws each enabled type under its
   * paired standard render state, substituting the override material when one
   * is set.
   *
   * The accumulators are cleared at the end of the call exactly as Carbon does
   * (cpp:65-68), so the step holds no batches between frames.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context the batches are collected and drawn through.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    if (!this.renderable) return TriRenderStep.Result.RS_OK;

    if (!this._batches) this._batches = new TriRenderBatchMap(TriStepRenderObject.allTypes);
    this._batches.SetTriPoolAllocator(renderContext.GetTriPoolAllocator());

    this._batches.CollectFromRenderables([ this.renderable ]);
    this._batches.Finalize();

    const esm = renderContext.GetEffectStateManager();
    const typeEnabled = this._GetTypeEnabled();

    for (let i = 0; i < TriStepRenderObject.allTypes.length; i++)
    {
      if (!typeEnabled[i]) continue;

      esm.ApplyStandardStates(TriStepRenderObject.renderingModes[i]);
      renderContext.RenderBatchesWithOverride(this._batches.GetAccumulator(TriStepRenderObject.allTypes[i]), this.effectOverride);
    }

    this._batches.Clear();

    return TriRenderStep.Result.RS_OK;
  }

}
