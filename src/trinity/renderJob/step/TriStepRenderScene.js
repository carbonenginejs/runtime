// Source: trinity/trinity/RenderJob/TriStepRenderScene.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";

/** A render step that renders one scene at its point in the job order. */
@be.define({
  name: "TriStepRenderScene",
  // TriStepRenderScene.h:12-13: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "scene", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 1 ]
  ],
  chainTo: TriRenderStep
})
export class TriStepRenderScene extends TriRenderStep
{

  /** m_scene (ITr2ScenePtr) [READWRITE, PERSIST] */
  @type.object.ref("ITr2Scene")
  scene = null;

  /**
   * Carbon method __init__ -> py__init__ (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS).
   *
   * @implemented
   * @param {ITr2Scene|null} [scene] The scene to render.
   */
  __init__(scene = null)
  {
    this.scene = scene;
  }

  /**
   * Renders a present scene directly and reports the step complete.
   * Carbon TriStepRenderScene.cpp:19-26 retains the nullable scene branch.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context the scene renders through.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    if (this.scene) this.scene.Render(renderContext);
    return TriRenderStep.Result.RS_OK;
  }

}
