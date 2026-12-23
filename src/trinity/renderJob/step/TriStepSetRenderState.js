// Source: trinity/trinity/RenderJob/TriStepSetRenderState.cpp
// Source: trinity/trinity/RenderJob/TriStepSetRenderState_Blue.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { TriRenderJob } from "../TriRenderJob.js";
import { TriRenderStep } from "./TriRenderStep.js";
import { RenderState } from "#consts/render-context";


/**
 * Step that sets a single render state to a single value for the steps that
 * follow.
 */
@be.define({
  name: "TriStepSetRenderState",
  // TriStepSetRenderState.h:12: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR_CHOOSER, "state", be.READWRITE | be.PERSIST | be.ENUM, "blue.TriD3DRenderState" ],
    [ be.ATTR, "value", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "__init__" ]
  ],
  chainTo: TriRenderStep
})
export class TriStepSetRenderState extends TriRenderStep
{
  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/RenderJob/TriStepSetRenderState_Blue.cpp:58); chooser TriD3DRenderState (trinity/trinity/TriConstants.cpp:304). */
  @type.int32
  @type.enum("blue.TriD3DRenderState")
  state = 0;


  /** m_value (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  value = 0;

  /**
   * Accepts either no arguments or both a state and a value; supplying only one
   * of the pair throws.
   *
   * @adapted
   * @param {number} [state] The TriD3DRenderState value to set.
   * @param {number} [value] The value for that state.
   */
  __init__(state, value)
  {
    const hasState = arguments.length > 0 && state !== undefined;
    const hasValue = arguments.length > 1 && value !== undefined;
    if (hasState !== hasValue)
    {
      throw new Error("You must set both the state and the value.");
    }
    if (hasState)
    {
      this.SetStateAndValue(state, value);
    }
  }

  /**
   * Sets the state selector and its value together, both coerced to unsigned
   * 32-bit.
   *
   * @param {number} state The TriD3DRenderState value; stored as an unsigned integer.
   * @param {number} value The value for that state; stored as an unsigned integer.
   * @carbon
   */
  SetStateAndValue(state, value)
  {
    this.state = Number(state) >>> 0;
    this.value = Number(value) >>> 0;
  }

  /**
   * Forwards the state/value pair to the render context, which owns the mapping onto
   * real pipeline state.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context that takes the state and value.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    renderContext.SetRenderState(this.state, this.value);
    return TriRenderJob.StepResult.RS_OK;
  }

  static RenderState = RenderState;

}
