// Source: trinity/trinity/RenderJob/TriStepPopRenderTarget.h
// Source: trinity/trinity/RenderJob/TriStepPopRenderTarget.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { TriRenderJob } from "../TriRenderJob.js";


/**
 * Step that pops one slot off the render context's render-target stack, undoing an
 * earlier push.
 */
@be.define({
  name: "TriStepPopRenderTarget",
  // TriStepPopRenderTarget.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "slot", be.READWRITE ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 1 ]
  ],
  chainTo: TriRenderStep
})
export class TriStepPopRenderTarget extends TriRenderStep
{
  /** m_slot (uint32_t) [READWRITE] */
  @type.uint32
  slot = 0;

  /**
   * Stores the render-target slot to pop.
   *
   * @adapted
   * @param {number} [slot] The render-target slot to pop; stored as an unsigned integer.
   */
  __init__(slot = 0)
  {
    this.slot = Number(slot) >>> 0;
  }

  /**
   * Pops the recorded slot; the matching push must occur earlier in the same job
   * or the job's stack guard reports an underflow.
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
    renderContext.GetEffectStateManager().PopRenderTarget(this.slot);
    return TriRenderJob.StepResult.RS_OK;
  }
}
