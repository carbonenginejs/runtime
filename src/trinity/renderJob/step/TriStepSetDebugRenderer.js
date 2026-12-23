// Source: trinity/trinity/RenderJob/TriStepSetDebugRenderer.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { trinity } from "../../CjsTrinity.js";

/** A render step that makes its debug renderer the one debug drawing goes to (trinity's debugRenderer). */
@be.define({
  notOwned: [
    "renderer"
  ],
  name: "TriStepSetDebugRenderer",
  // TriStepSetDebugRenderer.h:19-20: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  // TriStepSetDebugRenderer_Blue.cpp:11-21, in Carbon's order.
  members: [
    [ be.ATTR, "renderer", be.READWRITE ]
  ],
  chainTo: TriRenderStep
})

export class TriStepSetDebugRenderer extends TriRenderStep
{

  /** m_debugRenderer (ITr2DebugRendererPtr) [READWRITE] */
  @type.object.ref("ITr2DebugRenderer")
  renderer = null;

  /**
   * Binds the debug renderer this step installs; null detaches it.
   *
   * @implemented
   * @param {ITr2DebugRenderer|null} renderer The debug renderer the step installs; null detaches it.
   */
  SetDebugRenderer(renderer)
  {
    this.renderer = renderer ?? null;
  }

  /**
   * Makes the bound debug renderer Trinity's, Carbon's g_debugRenderer (TriStepSetDebugRenderer.cpp:25-30).
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} _renderContext The render context; unused.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, _renderContext)
  {
    trinity.debugRenderer = this.renderer;
    return TriRenderStep.Result.RS_OK;
  }

}
