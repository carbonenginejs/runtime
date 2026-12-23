// Source: trinity/trinity/RenderJob/TriStepGenerateMipMaps.h
// Source: trinity/trinity/RenderJob/TriStepGenerateMipMaps.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { TriRenderJob } from "../TriRenderJob.js";
import { TriRenderStep } from "./TriRenderStep.js";


/** Step that requests regeneration of a render target's mip chain. */
@be.define({
  notOwned: [
    "renderTarget"
  ],
  name: "TriStepGenerateMipMaps",
  // TriStepGenerateMipMaps.h:11-12: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "renderTarget", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 1 ]
  ],
  chainTo: TriRenderStep
})
export class TriStepGenerateMipMaps extends TriRenderStep
{

  /** m_renderTarget (Tr2RenderTargetPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2RenderTarget")
  renderTarget = null;

  /**
   * Stores the render target whose mip chain is regenerated.
   *
   * @adapted
   * @param {Tr2RenderTarget|null} [renderTarget] The render target whose mip chain is regenerated.
   */
  __init__(renderTarget = null)
  {
    this.renderTarget = renderTarget ?? null;
  }

  /**
   * Carbon Execute (TriStepGenerateMipMaps.cpp:15-22): regenerate the render
   * target texture's mip chain; with no target set the step is a no-op.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context the surface generates its mips through.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    // A released target has no surface until the device tick prepares it; there is nothing to generate from.
    const surface = this.renderTarget ? this.renderTarget.GetRenderTarget() : null;
    if (surface) surface.GenerateMipMaps(renderContext);
    return TriRenderJob.StepResult.RS_OK;
  }
}
