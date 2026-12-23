// Source: trinity/trinity/RenderJob/TriStepEnableWireframeMode.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { TriRenderJob } from "../TriRenderJob.js";
import { TriRenderStep } from "./TriRenderStep.js";


/** Step that turns wireframe rasterization on or off for the steps that follow. */
@be.define({
  name: "TriStepEnableWireframeMode",
  // TriStepEnableWireframeMode.h:20-21: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  members: [
    [ be.ATTR, "enableWireframe", be.READWRITE ]
  ],
  chainTo: TriRenderStep
})

export class TriStepEnableWireframeMode extends TriRenderStep
{
  /** m_enableWireframe (bool) [READWRITE] */
  @type.boolean
  enableWireframe = false;

  /**
   * Forwards the flag to the render context; nothing restores the previous mode, so a
   * matching step is needed to turn wireframe back off.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context that takes the wireframe flag.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    renderContext.SetWireframeRendering(this.enableWireframe);
    return TriRenderJob.StepResult.RS_OK;
  }
}
