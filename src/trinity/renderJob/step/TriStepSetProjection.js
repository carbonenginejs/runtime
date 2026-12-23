// Source: trinity/trinity/RenderJob/TriStepSetProjection.h
// Source: trinity/trinity/RenderJob/TriStepSetProjection.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { TriRenderJob } from "../TriRenderJob.js";
import { TriRenderStep } from "./TriRenderStep.js";


/** Step that installs an authored projection for the steps that follow. */
@be.define({
  name: "TriStepSetProjection",
  // TriStepSetProjection.h:11-12: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  // TriStepSetProjection_Blue.cpp:11-25, in Carbon's order.
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "projection", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 1, "SetProjection" ]
  ],
  chainTo: TriRenderStep
})
export class TriStepSetProjection extends TriRenderStep
{
  /** m_projection (TriProjectionPtr) [READWRITE, PERSIST] */
  @type.object.ref("TriProjection")
  projection = null;

  /**
   * Stores the projection this step installs.
   *
   * @adapted
   * @param {TriProjection|null} [projection] The projection the step sets.
   */
  __init__(projection = null)
  {
    this.SetProjection(projection);
  }

  /**
   * Replaces the projection; null makes the step a no-op rather than clearing
   * the current projection.
   *
   * @adapted
   * @param {TriProjection|null} projection The projection the step sets; null makes the step a no-op.
   */
  SetProjection(projection)
  {
    this.projection = projection ?? null;
  }

  /**
   * Sets the authored projection on the renderer, leaving the current
   * projection untouched when there is none (TriStepSetProjection.cpp:20-27).
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context the projection is set on.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    if (this.projection)
    {
      this.projection.SetProjection__RenderContext(renderContext);
    }
    return TriRenderJob.StepResult.RS_OK;
  }
}
