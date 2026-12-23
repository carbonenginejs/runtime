import { CjsTrinityStepExecutor } from "./CjsTrinityStepExecutor.js";


/**
 * Direct GPU-free executor used whenever no engine recorder is installed.
 */
export class CjsDirectTrinityStepExecutor extends CjsTrinityStepExecutor
{

  /**
   * Delegates step setup to the step's direct implementation.
   *
   * @param {TriRenderStep} step The step to begin.
   * @param {number} _realTime Real time in Blue ticks; ignored.
   * @param {number} _simTime Simulation time in Blue ticks; ignored.
   * @param {TriRenderJob} _job The job the step belongs to; ignored.
   * @param {Tr2RenderContext} context The render context, passed to the step.
   * @returns {*} What the step's `BeginExecute` returns.
   */
  BeginStep(step, _realTime, _simTime, _job, context)
  {
    return step.BeginExecute(context);
  }

  /**
   * Delegates step execution to the step's direct implementation.
   *
   * @param {TriRenderStep} step The step to execute.
   * @param {number} realTime Real time in Blue ticks.
   * @param {number} simTime Simulation time in Blue ticks.
   * @param {TriRenderJob} _job The job the step belongs to; ignored.
   * @param {Tr2RenderContext} context The render context, passed to the step.
   * @returns {*} What the step's `Execute` returns.
   */
  ExecuteStep(step, realTime, simTime, _job, context)
  {
    return step.Execute(realTime, simTime, context);
  }

  /**
   * Delegates step teardown to the step's direct implementation.
   *
   * @param {TriRenderStep} step The step to end.
   * @param {number} _realTime Real time in Blue ticks; ignored.
   * @param {number} _simTime Simulation time in Blue ticks; ignored.
   * @param {TriRenderJob} _job The job the step belongs to; ignored.
   * @param {Tr2RenderContext} context The render context, passed to the step.
   * @returns {*} What the step's `EndExecute` returns.
   */
  EndStep(step, _realTime, _simTime, _job, context)
  {
    return step.EndExecute(context);
  }

  /**
   * Pushes the default render-target and depth-stencil batch state.
   *
   * When the depth-stencil push throws, the render target is popped again before the error is rethrown.
   *
   * @param {*} _owner The object opening the batch; ignored.
   * @param {Tr2RenderContext} context The render context to push on.
   */
  BeginBatch(_owner, context)
  {
    context.PushRenderTarget(0);
    try
    {
      context.PushDepthStencil();
    }
    catch (error)
    {
      context.PopRenderTarget(0);
      throw error;
    }
  }

  /**
   * Pops the default depth-stencil and render-target batch state.
   *
   * @param {*} _owner The object closing the batch; ignored.
   * @param {Tr2RenderContext} context The render context to pop on.
   */
  EndBatch(_owner, context)
  {
    context.PopDepthStencil();
    context.PopRenderTarget(0);
  }

}
