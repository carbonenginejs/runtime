// Source: trinity/trinity/RenderJob/TriStepPopViewTransform.h
// Source: trinity/trinity/RenderJob/TriStepPopViewTransform.cpp
import { exposure as be } from "#be";
import { TriRenderStep } from "./TriRenderStep.js";
import { TriRenderJob } from "../TriRenderJob.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";

// Carbon: RenderJob/TriStepPopViewTransform.cpp — Execute pops the view
// transform (Tr2Renderer::PopViewTransform).

/**
 * Step that pops the render context's view-transform stack, restoring the view saved
 * by an earlier push.
 */
@be.define({
  name: "TriStepPopViewTransform",
  // TriStepPopViewTransform.h:11-12: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  // TriStepPopViewTransform_Blue.cpp:11-16, in Carbon's order.
  interfaces: [ TriRenderStep ],
  members: [],
  chainTo: TriRenderStep
})
export class TriStepPopViewTransform extends TriRenderStep
{
  /**
   * Restores the view transform saved by the matching push step.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} _renderContext The render context; unused, Tr2Renderer holds the stack.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, _renderContext)
  {
    // TriStepPopViewTransform.cpp:9.
    Tr2Renderer.PopViewTransform();
    return TriRenderJob.StepResult.RS_OK;
  }
}
