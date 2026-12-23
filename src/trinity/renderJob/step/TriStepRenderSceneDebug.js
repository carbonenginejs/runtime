// Source: trinity/trinity/RenderJob/TriStepRenderSceneDebug.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";

/** A render step that draws a scene through its debug representation rather than its normal path. */
@be.define({
  notOwned: [
    "scene"
  ],
  name: "TriStepRenderSceneDebug",
  // TriStepRenderSceneDebug.h:12-13: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "scene", be.READWRITE ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 1 ]
  ],
  chainTo: TriRenderStep
})
export class TriStepRenderSceneDebug extends TriRenderStep
{

  /** m_scene (ITr2ScenePtr) [READWRITE] */
  @type.object.ref("ITr2Scene")
  scene = null;

  /**
   * Carbon method __init__ -> py__init__ (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS).
   *
   * @implemented
   * @param {ITr2Scene|null} [scene] The scene whose debug information is rendered.
   */
  __init__(scene = null)
  {
    this.scene = scene;
  }

  /**
   * Renders the bound scene through its debug representation and reports the step complete.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context the debug information renders through.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    if (this.scene) this.scene.RenderDebugInfo(renderContext);
    return TriRenderStep.Result.RS_OK;
  }

}
