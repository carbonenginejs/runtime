// Source: trinity/trinity/RenderJob/TriStepPopProjection.h
// Source: trinity/trinity/RenderJob/TriStepPopProjection.cpp
import { exposure as be } from "#be";
import { TriRenderStep } from "./TriRenderStep.js";
import { TriRenderJob } from "../TriRenderJob.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";

// Carbon: RenderJob/TriStepPopProjection.cpp — Execute pops the projection
// (Tr2Renderer::PopProjection).

/**
 * Step that pops the render context's projection stack, restoring the projection saved
 * by an earlier push.
 */
@be.define({
  name: "TriStepPopProjection",
  // TriStepPopProjection.h:11-12: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  // TriStepPopProjection_Blue.cpp:11-16, in Carbon's order.
  interfaces: [ TriRenderStep ],
  members: [],
  chainTo: TriRenderStep
})
export class TriStepPopProjection extends TriRenderStep
{
  /**
   * Restores the projection saved by the matching push step.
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
    // TriStepPopProjection.cpp:9.
    Tr2Renderer.PopProjection();
    return TriRenderJob.StepResult.RS_OK;
  }
}
