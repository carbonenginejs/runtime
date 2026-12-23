// Source: trinity/trinity/RenderJob/TriStepPopDepthStencil.h
// Source: trinity/trinity/RenderJob/TriStepPopDepthStencil.cpp
import { exposure as be } from "#be";
import { TriRenderStep } from "./TriRenderStep.js";
import { TriRenderJob } from "../TriRenderJob.js";


/** Step that pops the render context's depth-stencil stack, undoing an earlier push. */
@be.define({
  name: "TriStepPopDepthStencil",
  // TriStepPopDepthStencil.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  // TriStepPopDepthStencil_Blue.cpp:12-17, in Carbon's order.
  interfaces: [ TriRenderStep ],
  members: [],
  chainTo: TriRenderStep
})
export class TriStepPopDepthStencil extends TriRenderStep
{
  /**
   * Pops the depth-stencil pushed earlier in the job; popping more than was
   * pushed trips the job's stack guard.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context whose effect state manager does the pop.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    renderContext.GetEffectStateManager().PopDepthStencilBuffer();
    return TriRenderJob.StepResult.RS_OK;
  }
}
