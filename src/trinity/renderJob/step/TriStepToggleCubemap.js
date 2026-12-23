// Source: trinity/trinity/RenderJob/TriStepToggleCubemap.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";

/** A render step that turns a scene cubemap display on or off. */
@be.define({
  name: "TriStepToggleCubemap",
  // TriStepToggleCubemap.h:21-22: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  members: [
    [ be.ATTR, "m_showCubemap", be.READWRITE, "showCubemap" ]
  ],
  chainTo: TriRenderStep
})

export class TriStepToggleCubemap extends TriRenderStep
{

  /**
   * Carbon-private Tr2InteriorScene pointer; runtime-only and not serialized.
   *
   * @carbon
   */
  _scene = null;

  /** m_showCubemap (bool) [READWRITE]; Carbon exposes the member name itself (TriStepToggleCubemap_Blue.cpp:17). */
  @type.boolean
  showCubemap = true;

  /**
   * Enables or disables the interior scene's background cubemap.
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
    if (this._scene)
    {
      this._scene.SetRenderBackgroundCubeMap(this.showCubemap);
    }
    return TriRenderStep.Result.RS_OK;
  }

}
