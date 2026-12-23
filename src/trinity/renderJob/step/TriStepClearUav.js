// Source: trinity/trinity/RenderJob/TriStepClearUav.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { vec4 } from "#math/vec4";

/** A render step that clears an unordered-access buffer to a fixed value. */
@be.define({
  name: "TriStepClearUav",
  // TriStepClearUav.h:18-19: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "buffer", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "clearWithFloat", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "floatValue", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bitValue0", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bitValue1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bitValue2", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "bitValue3", be.READWRITE | be.PERSIST ]
  ],
  chainTo: TriRenderStep
})
export class TriStepClearUav extends TriRenderStep
{

  /** m_buffer (ITr2GpuBufferPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITr2GpuBuffer")
  buffer = null;

  /** m_clearWithFloat (bool) [READWRITE, PERSIST] */
  @type.boolean
  clearWithFloat = false;

  /** m_floatValue (Vector4) [READWRITE, PERSIST] */
  @type.vec4
  floatValue = vec4.create();

  /** m_uintValue[0] (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  bitValue0 = 0;

  /** m_uintValue[1] (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  bitValue1 = 0;

  /** m_uintValue[2] (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  bitValue2 = 0;

  /** m_uintValue[3] (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  bitValue3 = 0;

  /**
   * Clears the bound buffer's first GPU buffer to its configured value, and does nothing when there is none
   * (TriStepClearUav.cpp:27-44). The clear's result is ignored, as Carbon's release CR is the bare call
   * (ALResult.h:93).
   *
   * @adapted no overloads: one ClearUav call takes the float or integer clear as a flag.
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context the clear goes to.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    if (this.buffer !== null)
    {
      const buffer = this.buffer.GetGpuBuffer(0);
      if (buffer !== null)
      {
        const value = this.clearWithFloat
          ? this.floatValue
          : [this.bitValue0, this.bitValue1, this.bitValue2, this.bitValue3];
        renderContext.ClearUav(buffer, value, this.clearWithFloat);
      }
    }
    return TriRenderStep.Result.RS_OK;
  }

}
