import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/RenderJob/Tr2RenderJobs.h
// Source: trinity/trinity/RenderJob/Tr2RenderJobs.cpp
import { type } from "#schema";
import { Tr2RenderContext, Tr2RenderContext_GetMainThreadRenderContext } from "../core/context/Tr2RenderContext.js";
import { TriRenderJob } from "./TriRenderJob.js";
import { BlueList } from "#blue";
import { CcpStaticStatisticsEntry } from "../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsStopwatch } from "../../global/statistics/CcpStatisticsStopwatch.js";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../global/statistics/trinityTelemetryCategory.js";
import { CcpStatisticsType_t } from "../../global/consts/ccpStatistics.js";

// Tr2RenderJobs.cpp:9-12: the render jobs' statistics, named for the device for compatibility.
const deviceRenderJobs = new CcpStaticStatisticsEntry("Trinity/device/RenderJobs", true, CcpStatisticsType_t.CST_TIME, "Time taken for render job processing");
const deviceChainedRenderJobsCount = new CcpStaticStatisticsEntry("Trinity/device/ChainedRenderJobsCount", true, CcpStatisticsType_t.CST_COUNTER_LOW, "Count of scheduled chained render jobs");
const deviceOnceRenderJobsCount = new CcpStaticStatisticsEntry("Trinity/device/OnceRenderJobsCount", true, CcpStatisticsType_t.CST_COUNTER_LOW, "Count of scheduled once render jobs");


/**
 * The four render-job schedules a frame draws from - recurring, one-off, chained
 * and update-recurring - and the order in which they are run.
 */
@be.define({
  name: "Tr2RenderJobs",
  // Tr2RenderJobs.h:14-15: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "recurring", be.READ | be.PERSIST ],
    [ be.ATTR, "once", be.READ | be.PERSIST ],
    [ be.ATTR, "chained", be.READ | be.PERSIST ],
    [ be.ATTR, "updateRecurring", be.READ | be.PERSIST ]
  ]
})

export class Tr2RenderJobs extends IRoot
{

  /** m_scheduledRecurring (PTriRenderJobVector) [READ, PERSIST] */
  @type.list("TriRenderJob")
  recurring = new BlueList();


  /** m_scheduledOnce (PTriRenderJobVector) [READ, PERSIST] */
  @type.list("TriRenderJob")
  once = new BlueList();


  /** m_scheduledChained (PTriRenderJobVector) [READ, PERSIST] */
  @type.list("TriRenderJob")
  chained = new BlueList();


  /** m_updateRecurring (PTriRenderJobVector) [READ, PERSIST] */
  @type.list("TriRenderJob")
  updateRecurring = new BlueList();

  /**
   * Carbon Tr2RenderJobs::Run (cpp:23-98): runs every recurring job, then every one-off job keeping only those still RJ_IN_PROGRESS for the next frame, then chained jobs until one reports RJ_IN_PROGRESS, at which point that job and all remaining ones are carried over.
   * The whole pass is bracketed by a render-target/depth-stencil batch so no job can leak a binding past the frame.
   *
   * @adapted the context may be given, where Carbon always uses the main thread's; a batch stands for its push-pop scopes.
   * @param {number} realTime Real time in Blue ticks, passed to each job.
   * @param {number} simTime Simulation time in Blue ticks, passed to each job.
   * @param {object} [executor] performs the work the jobs describe; defaults to the shared Tr2RenderContext
   * @carbon
   */
  Run(realTime, simTime, executor = null)
  {
    // TRINITY_STATS_SCOPED_TIME (cpp:25).
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), deviceRenderJobs.GetName());
    const stopwatchStart = CcpStatisticsStopwatch.begin();
    deviceChainedRenderJobsCount.Set(this.chained.length);
    deviceOnceRenderJobsCount.Set(this.once.length);

    const context = executor ?? Tr2RenderContext_GetMainThreadRenderContext();
    context.BeginBatch(this);
    try
    {
      for (const job of this.recurring.slice()) Tr2RenderJobs._runJob(job, realTime, simTime, context);

      const continuedOnce = [];
      for (const job of this.once.slice())
      {
        const status = Tr2RenderJobs._runJob(job, realTime, simTime, context);
        if (status === TriRenderJob.Status.RJ_IN_PROGRESS) continuedOnce.push(job);
      }
      this.once.Clear();
      for (const job of continuedOnce) this.once.push(job);

      const chained = this.chained.slice();
      const continuedChained = [];
      for (let index = 0; index < chained.length; index++)
      {
        const job = chained[index];
        const status = Tr2RenderJobs._runJob(job, realTime, simTime, context);
        if (status === TriRenderJob.Status.RJ_IN_PROGRESS)
        {
          continuedChained.push(...chained.slice(index));
          break;
        }
      }
      this.chained.Clear();
      for (const job of continuedChained) this.chained.push(job);
    }
    finally
    {
      context.EndBatch(this);
      CcpStatisticsStopwatch.end(deviceRenderJobs, stopwatchStart);
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon Tr2RenderJobs::RunUpdate (cpp:100-111): runs the update-recurring
   * jobs only; unlike Run this pass reschedules nothing and is not bracketed by
   * a batch.
   *
   * @adapted
   * @param {number} realTime Real time in Blue ticks, passed to each job.
   * @param {number} simTime Simulation time in Blue ticks, passed to each job.
   * @param {Tr2RenderContext|null} [executor] The render context the jobs run against; null selects the main-thread
   *   render context, and anything that is not a Tr2RenderContext throws.
   * @carbon
   */
  RunUpdate(realTime, simTime, executor = null)
  {
    const context = executor ?? Tr2RenderContext_GetMainThreadRenderContext();
    if (!(context instanceof Tr2RenderContext))
    {
      throw new TypeError("Tr2RenderJobs.RunUpdate expects a Tr2RenderContext.");
    }
    for (const job of this.updateRecurring.slice()) Tr2RenderJobs._runJob(job, realTime, simTime, context);
  }

  /**
   * Runs one scheduled job and rejects entries outside the owned job contract.
   *
   * @param {TriRenderJob} job The job to run; anything else throws.
   * @param {number} realTime Real time in Blue ticks.
   * @param {number} simTime Simulation time in Blue ticks.
   * @param {Tr2RenderContext} executor The render context the job runs against.
   * @returns {number} The job's TriRenderJob.Status.
   */
  static _runJob(job, realTime, simTime, executor)
  {
    if (!(job instanceof TriRenderJob))
    {
      throw new TypeError("Tr2RenderJobs schedules must contain TriRenderJob instances.");
    }
    return job.Run(realTime, simTime, executor);
  }
}
