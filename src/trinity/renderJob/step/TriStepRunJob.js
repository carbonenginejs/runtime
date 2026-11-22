// Source: trinity/trinity/RenderJob/TriStepRunJob.h
// Source: trinity/trinity/RenderJob/TriStepRunJob.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { TriRenderJob } from "../TriRenderJob.js";


/** Step that runs a nested render job in place, letting job graphs compose. */
@be.define({
  name: "TriStepRunJob",
  // TriStepRunJob.h:13-14: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  // TriStepRunJob_Blue.cpp:11-27, in Carbon's order.
  members: [
    [ be.ATTR, "job", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 1, "SetRenderJob" ]
  ],
  chainTo: TriRenderStep
})

export class TriStepRunJob extends TriRenderStep
{
  @type.object.ref("TriRenderJob")
  job = null;

  /**
   * Stores the nested job this step runs.
   *
   * @adapted
   */
  __init__(job = null)
  {
    this.SetRenderJob(job);
  }

  /**
   * Replaces the nested job; null makes the step a no-op.
   *
   * @adapted
   */
  SetRenderJob(job)
  {
    this.job = job ?? null;
  }

  /**
   * Runs the nested job with the same render context and maps its job status onto a
   * step result, so a nested job that is still in progress leaves the owning job
   * in progress too and resumes at this same step next frame.
   *
   * @implemented
   * @carbon
   */

  Execute(realTime, simTime, renderContext)
  {
    if (!this.job) return TriRenderJob.StepResult.RS_OK;
    switch (this.job.Run(realTime, simTime, renderContext))
    {
      case TriRenderJob.Status.RJ_DONE: return TriRenderJob.StepResult.RS_OK;
      case TriRenderJob.Status.RJ_IN_PROGRESS: return TriRenderJob.StepResult.RS_IN_PROGRESS;
      case TriRenderJob.Status.RJ_FAILED: return TriRenderJob.StepResult.RS_FAILED;
      default: return TriRenderJob.StepResult.RS_FAILED;
    }
  }
}
