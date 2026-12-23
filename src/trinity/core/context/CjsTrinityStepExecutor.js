import { meta } from "#schema";


/**
 * Nominal renderer contract driven by Trinity render contexts and jobs.
 */
@meta.define("CjsTrinityStepExecutor")
export class CjsTrinityStepExecutor
{

  /**
   * Begins one canonical render step.
   *
   * @param {TriRenderStep} _step The step to begin.
   * @param {number} _realTime Real time in Blue ticks.
   * @param {number} _simTime Simulation time in Blue ticks.
   * @param {TriRenderJob} _job The job the step belongs to.
   * @param {Tr2RenderContext} _context The render context.
   * @abstract
   */
  @meta.abstract
  BeginStep(_step, _realTime, _simTime, _job, _context)
  {
  }

  /**
   * Executes one canonical render step.
   *
   * @param {TriRenderStep} _step The step to execute.
   * @param {number} _realTime Real time in Blue ticks.
   * @param {number} _simTime Simulation time in Blue ticks.
   * @param {TriRenderJob} _job The job the step belongs to.
   * @param {Tr2RenderContext} _context The render context.
   * @abstract
   */
  @meta.abstract
  ExecuteStep(_step, _realTime, _simTime, _job, _context)
  {
  }

  /**
   * Ends one canonical render step.
   *
   * @param {TriRenderStep} _step The step to end.
   * @param {number} _realTime Real time in Blue ticks.
   * @param {number} _simTime Simulation time in Blue ticks.
   * @param {TriRenderJob} _job The job the step belongs to.
   * @param {Tr2RenderContext} _context The render context.
   * @abstract
   */
  @meta.abstract
  EndStep(_step, _realTime, _simTime, _job, _context)
  {
  }

  // The render context forwards BeginScene and EndScene to its backend
  // (Tr2RenderContextDx11.h:70-71). The executor handles individual steps
  // and their render-target batches.

  /**
   * Opens a render-target and depth-stencil batch bracket.
   *
   * @param {*} _owner The object opening the batch.
   * @param {Tr2RenderContext} _context The render context.
   * @abstract
   */
  @meta.abstract
  BeginBatch(_owner, _context)
  {
  }

  /**
   * Closes a render-target and depth-stencil batch bracket.
   *
   * @param {*} _owner The object closing the batch.
   * @param {Tr2RenderContext} _context The render context.
   * @abstract
   */
  @meta.abstract
  EndBatch(_owner, _context)
  {
  }

}
