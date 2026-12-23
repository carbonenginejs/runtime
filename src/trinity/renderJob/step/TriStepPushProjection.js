// Source: trinity/trinity/RenderJob/TriStepPushProjection.h
// Source: trinity/trinity/RenderJob/TriStepPushProjection.cpp
import { exposure as be } from "#be";
import { TriRenderStep } from "./TriRenderStep.js";
import { TriRenderJob } from "../TriRenderJob.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";

// Carbon: RenderJob/TriStepPushProjection.cpp — Execute pushes the current
// projection (Tr2Renderer::PushProjection).

/** Step that saves the current projection so a later pop can restore it. */
@be.define({
  name: "TriStepPushProjection",
  // TriStepPushProjection.h:11-12: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  // TriStepPushProjection_Blue.cpp:11-16, in Carbon's order.
  interfaces: [ TriRenderStep ],
  members: [],
  chainTo: TriRenderStep
})
export class TriStepPushProjection extends TriRenderStep
{
  /**
   * Pushes the render context's current projection; the value is not supplied by the
   * step, only the intent to save it.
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
    // TriStepPushProjection.cpp:9.
    Tr2Renderer.PushProjection();
    return TriRenderJob.StepResult.RS_OK;
  }
}
