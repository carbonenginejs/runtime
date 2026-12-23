// Source: trinity/trinity/RenderJob/TriStepSetStandardRenderStates.h
// Source: trinity/trinity/RenderJob/TriStepSetStandardRenderStates.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { TriRenderJob } from "../TriRenderJob.js";
import { TriRenderStep } from "./TriRenderStep.js";
import { RenderingMode } from "#consts/graphics";
import "#consts/graphics/trinityEnums";


/**
 * Step that selects one of Carbon's standard rendering-mode state blocks -
 * opaque, decal, alpha, additive, depth-only, picking and so on - instead of
 * setting states individually.
 */
@be.define({
  name: "TriStepSetStdRndStates",
  // TriStepSetStandardRenderStates.h:15: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR_CHOOSER, "renderingMode", be.READWRITE | be.PERSIST | be.ENUM, "trinity.Tr2EffectStateManager.RenderingMode" ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 1 ]
  ],
  chainTo: TriRenderStep
})
export class TriStepSetStdRndStates extends TriRenderStep
{
  static RenderingMode = RenderingMode;

  static RM_ANY = 0;
  static RM_OPAQUE = 1;
  static RM_DECAL = 2;
  static RM_DECAL_NO_DEPTH = 3;
  static RM_ALPHA = 4;
  static RM_ALPHA_ADDITIVE = 5;
  static RM_DEPTH_ONLY = 6;
  static RM_PICKING = 7;
  static RM_FULLSCREEN = 8;
  static RM_SPRITE2D = 9;
  static RM_CULL = 10;
  static RM_LIGHT = 11;
  static RM_ERASE = 12;
  static RM_PREPASS_COLOR = 13;
  static RM_COUNT = 14;

  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/RenderJob/TriStepSetStandardRenderStates_Blue.cpp:31); chooser TriRMChooser (trinity/trinity/RenderJob/TriStepSetStandardRenderStates_Blue.cpp:9). */
  @type.int32
  @type.enum("trinity.Tr2EffectStateManager.RenderingMode")
  renderingMode = TriStepSetStdRndStates.RM_OPAQUE;

  /**
   * Sets the rendering mode when one is supplied, otherwise leaves the default
   * opaque mode in place.
   *
   * @adapted
   * @param {number} [state] The RenderingMode value to set.
   */
  __init__(state)
  {
    if (arguments.length && state !== undefined) this.SetState(state);
  }

  /**
   * Sets the rendering mode, silently ignoring values at or above RM_COUNT.
   *
   * @param {number} state The RenderingMode value; values at or above RM_COUNT are ignored.
   * @carbon
   */
  SetState(state)
  {
    const value = Number(state) >>> 0;
    if (value < TriStepSetStdRndStates.RM_COUNT)
    {
      this.renderingMode = value;
    }
  }

  /**
   * Asks the render context to apply the standard state block for the selected
   * rendering mode; which states that block contains is the render context's concern.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context that applies the standard states.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    renderContext.ApplyStandardStates(this.renderingMode);
    return TriRenderJob.StepResult.RS_OK;
  }
}
