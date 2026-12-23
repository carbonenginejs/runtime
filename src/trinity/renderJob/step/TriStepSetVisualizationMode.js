// Source: trinity/trinity/RenderJob/TriStepSetVisualizationMode.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { TriRenderJob } from "../TriRenderJob.js";
import { TriRenderStep } from "./TriRenderStep.js";


/**
 * Step that switches a renderer object into a debug visualization mode for the
 * remainder of the frame.
 */
@be.define({
  notOwned: [
    "object"
  ],
  name: "TriStepSetVisualizationMode",
  // TriStepSetVisualizationMode.h:19-20: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  members: [
    [ be.ATTR, "object", be.READWRITE ],
    [ be.ATTR, "mode", be.READWRITE ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 2 ]
  ],
  chainTo: TriRenderStep
})

export class TriStepSetVisualizationMode extends TriRenderStep
{
  /** m_object (ITr2VisualizationModeRendererPtr) [READWRITE] */
  @type.object.ref("ITr2VisualizationModeRenderer")
  object = null;

  /** m_mode (int) [READWRITE] */
  @type.int32
  mode = 0;

  /**
   * Stores the target object and the visualization mode to apply to it.
   *
   * @adapted
   * @param {ITr2VisualizationModeRenderer|null} [object] The renderer whose visualization mode is set.
   * @param {number} [mode] The visualization mode.
   */
  __init__(object = null, mode = 0)
  {
    this.SetObject(object);
    this.SetVisualizationMode(mode);
  }

  /**
   * Sets the renderer whose visualization mode this step changes.
   *
   * @param {ITr2VisualizationModeRenderer|null} object The renderer whose visualization mode is set.
   * @carbon
   */
  SetObject(object)
  {
    this.object = object ?? null;
  }

  /**
   * Sets the mode value, coerced to a 32-bit integer; its meaning is defined by
   * the target renderer.
   *
   * @param {number} mode The visualization mode; stored as a 32-bit integer.
   * @carbon
   */
  SetVisualizationMode(mode)
  {
    this.mode = Number(mode) | 0;
  }

  /**
   * Pushes the mode straight onto the target object; unlike most steps this one
   * does not go through the render context. Carbon
   * TriStepSetVisualizationMode.cpp:33-41 null-checks only the renderer.
   *
   * @implemented
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute()
  {
    if (this.object) this.object.SetVisualizationMode(this.mode);
    return TriRenderJob.StepResult.RS_OK;
  }
}
