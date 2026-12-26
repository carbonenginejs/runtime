// Source: trinity/trinity/RenderJob/TriStepSetView.h
// Source: trinity/trinity/RenderJob/TriStepSetView.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { TriRenderJob } from "../TriRenderJob.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { TriRenderStep } from "./TriRenderStep.js";
import { mat4 } from "#math/mat4";


/**
 * Step that installs the view transform for the steps that follow, taken either
 * from an authored view or from a camera updated against the current viewport.
 */
@be.define({
  name: "TriStepSetView",
  // TriStepSetView.h:13-14: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  // TriStepSetView_Blue.cpp:12-27, in Carbon's order.
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "view", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "camera", be.READWRITE | be.PERSIST ]
  ],
  chainTo: TriRenderStep
})
export class TriStepSetView extends TriRenderStep
{
  /** m_view (TriViewPtr) [READWRITE, PERSIST] */
  @type.object.ref("TriView")
  view = null;

  /** m_camera (EveCameraPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveCamera")
  camera = null;

  /**
   * Replaces both operands; either may be null, and the view takes precedence
   * when both are set.
   *
   * @adapted
   * @param {TriView|null} view The view whose transform is set.
   * @param {EveCamera|null} camera The camera used when no view is set.
   */
  SetViewCameraParent(view, camera)
  {
    this.view = view ?? null;
    this.camera = camera ?? null;
  }

  /**
   * Sets the renderer's view transform from the view when one is authored;
   * otherwise updates the camera using the render context viewport's aspect
   * ratio (1 when the viewport is missing or has no height) and sets the
   * resulting view matrix (TriStepSetView.cpp:21-33).
   *
   * @implemented
   * @param {number} realTime Real time in Blue ticks, passed to the camera's update.
   * @param {number} simTime Simulation time in Blue ticks, passed to the camera's update.
   * @param {object} renderContext The render context whose viewport gives the camera's aspect ratio.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(realTime, simTime, renderContext)
  {
    const mat4_0 = TriStepSetView.scratch.mat4_0;
    if (this.view)
    {
      Tr2Renderer.SetViewTransform(this.view.GetTransform(mat4_0));
    }
    else if (this.camera)
    {
      const viewport = renderContext.GetViewport();
      const aspectRatio = viewport && viewport.height ? viewport.width / viewport.height : 1;
      this.camera.Update(simTime, aspectRatio, realTime);
      // The camera's view is a TriView; its transform is the matrix (TriStepSetView.cpp:31).
      Tr2Renderer.SetViewTransform(this.camera.GetViewMatrix().GetTransform(mat4_0));
    }
    return TriRenderJob.StepResult.RS_OK;
  }

  /** Execute's view matrix, which SetViewTransform copies. */
  static scratch = { mat4_0: mat4.create() };
}
