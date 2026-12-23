// Source: trinity/trinity/RenderJob/TriStepUpdate.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";

/** A render step that ticks one updateable object with the frame times. */
@be.define({
  notOwned: [
    "object"
  ],
  name: "TriStepUpdate",
  // TriStepUpdate.h:12-13: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  members: [
    [ be.ATTR, "object", be.READWRITE ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 1, "SetUpdateable" ]
  ],
  chainTo: TriRenderStep
})

export class TriStepUpdate extends TriRenderStep
{

  /** m_object (ITr2UpdateablePtr) [READWRITE] */
  @type.object.ref("ITr2Updateable")
  object = null;

  /**
   * Carbon's SetUpdateable, exposed as "__init__" (TriStepUpdate_Blue.cpp:14-17, MAP_METHOD_AND_WRAP_OPTIONAL_ARGS).
   *
   * @implemented
   * @param {ITr2Updateable|null} [object] The object the step updates.
   */
  SetUpdateable(object = null)
  {
    this.object = object;
  }

  /**
   * Ticks the bound updateable object with the raw frame clocks
   * (TriStepUpdate.cpp:19-26); the render context is not forwarded.
   *
   * @implemented
   * @param {number} realTime Raw Blue real-time ticks.
   * @param {number} simTime Raw Blue simulation ticks.
   * @param {Tr2RenderContext} _renderContext Context supplied by the step executor; unused, as in Carbon.
   * @returns {number} Native render-step success result.
   * @carbon
   */
  Execute(realTime, simTime, _renderContext)
  {
    if (this.object) this.object.Update(realTime, simTime);
    return TriRenderStep.Result.RS_OK;
  }

}
