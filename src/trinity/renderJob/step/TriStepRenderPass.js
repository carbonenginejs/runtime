// Source: trinity/trinity/RenderJob/TriStepRenderPass.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { PassType } from "../../generated/include/enums.js";
import { blue } from "#blue";

/** A render step that renders one named pass of a multi-pass scene. */
@be.define({
  name: "TriStepRenderPass",
  // TriStepRenderPass.h:18-19: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "scene", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "passType", be.READWRITE | be.PERSIST | be.ENUM, "trinity.ITr2MultiPassScene.PassType" ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 2 ]
  ],
  chainTo: TriRenderStep
})
export class TriStepRenderPass extends TriRenderStep
{

  /**
   * m_pass (ITr2MultiPassScene::PassType - enum PassType) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/RenderJob/TriStepRenderPass_Blue.cpp:41); chooser TriMultiPassScenePassTypeChooser (trinity/trinity/RenderJob/TriStepRenderPass_Blue.cpp:6).
   */
  @type.int32
  @type.enum("trinity.ITr2MultiPassScene.PassType")
  passType = 0;

  /** m_scene (ITr2MultiPassScenePtr) [READWRITE, PERSIST] */
  @type.object.ref("ITr2MultiPassScene")
  scene = null;

  /**
   * Carbon method __init__ -> py__init__ (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS).
   *
   * @implemented
   * @param {ITr2MultiPassScene|null} [scene] The multi-pass scene to render.
   * @param {number} [passType] The PassType value of the pass to render.
   */
  __init__(scene = null, passType = 0)
  {
    this.scene = scene;
    this.passType = Number(passType) | 0;
  }

  /**
   * Renders a present multi-pass scene directly and observes its terminate result.
   * Carbon TriStepRenderPass.cpp:16-27 retains the nullable scene branch.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context the pass renders through.
   * @returns {number} RS_TERMINATE when the scene's RenderPass returns 1, otherwise RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    if (!this.scene) return TriRenderStep.Result.RS_OK;
    const result = this.scene.RenderPass(this.passType, renderContext);
    return result === 1 ? TriRenderStep.Result.RS_TERMINATE : TriRenderStep.Result.RS_OK;
  }

  static PassType = PassType;

}
