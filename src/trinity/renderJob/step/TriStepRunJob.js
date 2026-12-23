// Source: trinity/trinity/RenderJob/TriStepRunJob.h
// Source: trinity/trinity/RenderJob/TriStepRunJob.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { TriRenderJob } from "../TriRenderJob.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";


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
  /** m_job (TriRenderJobPtr) [READWRITE, PERSIST] */
  @type.object.ref("TriRenderJob")
  job = null;

  /**
   * Stores the nested job this step runs.
   *
   * @adapted
   * @param {TriRenderJob|null} [job] The nested job the step runs.
   */
  __init__(job = null)
  {
    this.SetRenderJob(job);
  }

  /**
   * Replaces the nested job; null makes the step a no-op.
   *
   * @adapted
   * @param {TriRenderJob|null} job The nested job the step runs; null makes the step a no-op.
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
   * @param {number} realTime Real time in Blue ticks, passed to the nested job.
   * @param {number} simTime Simulation time in Blue ticks, passed to the nested job.
   * @param {object} renderContext The render context the nested job runs with.
   * @returns {number} RS_OK when the job is done or absent, RS_IN_PROGRESS while it is in progress, otherwise RS_FAILED.
   * @carbon
   */
  Execute(realTime, simTime, renderContext)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), this.name);
    try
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
    finally
    {
      TelemetryZone.end(zone);
    }
  }
}
