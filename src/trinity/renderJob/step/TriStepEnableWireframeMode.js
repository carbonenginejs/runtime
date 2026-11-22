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
    [ be.ATTR, "enableWireframe", be.READWRITE ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 1 ]
  ],
  chainTo: TriRenderStep
})

export class TriStepEnableWireframeMode extends TriRenderStep
{
  @type.boolean
  enableWireframe = false;

  /**
   * Stores the wireframe flag, defaulting to off.
   *
   * @adapted
   */
  __init__(value = false)
  {
    this.enableWireframe = !!value;
  }

  /**
   * Forwards the flag to the render context; nothing restores the previous mode, so a
   * matching step is needed to turn wireframe back off.
   *
   * @implemented
   * @carbon
   */

  Execute(_realTime, _simTime, renderContext)
  {
    renderContext.SetWireframeRendering(this.enableWireframe);
    return TriRenderJob.StepResult.RS_OK;
  }
}
