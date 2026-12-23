// Source: trinity/trinity/RenderJob/TriStepTestBlocking.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";

/** A test step that reports itself in progress until its flag is cleared, so a job's resume path can be exercised. */
@be.define({
  name: "TriStepTestBlocking",
  // TriStepTestBlocking.h:11-12: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  // TriStepTestBlocking_Blue.cpp:11-20, in Carbon's order.
  members: [
    [ be.ATTR, "inProgress", be.READWRITE | be.PERSIST ]
  ],
  chainTo: TriRenderStep
})

export class TriStepTestBlocking extends TriRenderStep
{

  /** m_inProgress (bool) [READWRITE, PERSIST] */
  @type.boolean
  inProgress = true;

  // Carbon TriStepTestBlocking.cpp:15-26. The step exists to hold a job open:
  // it keeps returning RS_IN_PROGRESS until something clears the flag, which
  // is how the resume path - a retried step reopening its begin/execute/end
  // bracket - gets exercised. Carbon also logs each outcome; a log line is a
  // host concern and is left out.

  /**
   * Reports the step still in progress while its flag is set, and complete
   * once it is cleared.
   *
   * @adapted Carbon logs the outcome through its own logger on each call; logging is a host
   *   concern.
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} _renderContext The render context; unused.
   * @returns {number} RS_IN_PROGRESS while inProgress is set, otherwise RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, _renderContext)
  {
    return this.inProgress ? TriRenderStep.Result.RS_IN_PROGRESS : TriRenderStep.Result.RS_OK;
  }

}
