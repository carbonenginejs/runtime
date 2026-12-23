// Source: trinity/trinity/RenderJob/TriStepPopViewport.h
// Source: trinity/trinity/RenderJob/TriStepPopViewport.cpp
import { exposure as be } from "#be";
import { TriRenderStep } from "./TriRenderStep.js";
import { TriRenderJob } from "../TriRenderJob.js";

// Carbon: RenderJob/TriStepPopViewport.cpp — Execute pops the viewport off the
// render context's ESM stack.

/**
 * Step that pops the render context's viewport stack, restoring the viewport saved by
 * an earlier push.
 */
@be.define({
  name: "TriStepPopViewport",
  // TriStepPopViewport.h:11-12: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  // TriStepPopViewport_Blue.cpp:11-16, in Carbon's order.
  interfaces: [ TriRenderStep ],
  members: [],
  chainTo: TriRenderStep
})
export class TriStepPopViewport extends TriRenderStep
{
  /**
   * Restores the viewport saved by the matching push step.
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
    // The manager owns the viewport save stack (`TriStepPopViewport.cpp:9`).
    renderContext.GetEffectStateManager().PopViewport();
    return TriRenderJob.StepResult.RS_OK;
  }
}
