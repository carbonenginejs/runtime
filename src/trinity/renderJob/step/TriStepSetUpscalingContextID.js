// Source: trinity/trinity/RenderJob/TriStepSetUpscalingContextID.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { INVALID_UPSCALING_CONTEXT_ID } from "#consts/render-context";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { TriRenderStep } from "./TriRenderStep.js";

/**
 * A render step that selects which upscaling context subsequent work resolves against.
 */
@be.define({
  name: "TriStepSetUpscalingContextID",
  // TriStepSetUpscalingContextID.h:7-8: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "upscalingContextID", be.READ ]
  ],
  chainTo: TriRenderStep
})
export class TriStepSetUpscalingContextID extends TriRenderStep
{

  /** m_upscalingContextID (uint32_t) [READ] */
  @type.uint32
  upscalingContextID = INVALID_UPSCALING_CONTEXT_ID;

  /**
   * Resets the renderer's upscaling context id.
   *
   * Carbon: ~TriStepSetUpscalingContextID (trinity/trinity/RenderJob/TriStepSetUpscalingContextID.cpp:13-16).
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  _Destructor()
  {
    Tr2Renderer.SetUpscalingContextID(INVALID_UPSCALING_CONTEXT_ID);
  }

  /**
   * Selects the upscaling context subsequent steps resolve against.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} _renderContext The render context; unused.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, _renderContext)
  {
    Tr2Renderer.SetUpscalingContextID(this.upscalingContextID);
    return TriRenderStep.Result.RS_OK;
  }

}
