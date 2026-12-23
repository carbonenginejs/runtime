// Source: trinity/trinity/RenderJob/TriStepSetDebugRenderer.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";

/** A render step that installs the debug renderer subsequent debug drawing routes through. */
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
   * Installs the bound debug renderer on the render context.
   *
   * @adapted
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context that takes the debug renderer.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    renderContext.SetDebugRenderer(this.renderer);
    return TriRenderStep.Result.RS_OK;
  }

}
