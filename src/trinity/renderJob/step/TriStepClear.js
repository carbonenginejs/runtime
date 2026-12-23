// Source: trinity/trinity/RenderJob/TriStepClear.h
// Source: trinity/trinity/RenderJob/TriStepClear.cpp
// Source: trinity/trinity/RenderJob/TriStepClear_Blue.cpp
import { exposure as be } from "#be";
import { vec4 } from "#math/vec4";
import { type } from "#schema";
import { TriRenderJob } from "../TriRenderJob.js";
import { TriRenderStep } from "./TriRenderStep.js";


/**
 * Step that clears the bound colour, depth and stencil attachments, each
 * independently enabled with its own clear value.
 */
@be.define({
  name: "TriStepClear",
  // TriStepClear.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "color", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "depth", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "stencil", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isColorCleared", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isDepthCleared", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isStencilCleared", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "__init__" ]
  ],
  chainTo: TriRenderStep
})
export class TriStepClear extends TriRenderStep
{

  /** m_color (Color) [READWRITE, PERSIST] */
  @type.color
  color = vec4.fromValues(0, 0, 0, 1);


  /** m_depth (float) [READWRITE, PERSIST] */
  @type.float32
  depth = 1;


  /** m_stencil (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  stencil = 0;


  /** m_isColorCleared (bool) [READWRITE, PERSIST] */
  @type.boolean
  isColorCleared = true;


  /** m_isDepthCleared (bool) [READWRITE, PERSIST] */
  @type.boolean
  isDepthCleared = true;


  /** m_isStencilCleared (bool) [READWRITE, PERSIST] */
  @type.boolean
  isStencilCleared = false;

  /**
   * Enables each clear channel according to whether its argument was supplied
   * and non-null, so constructing with a colour alone clears colour only.
   *
   * @adapted
   * @param {vec4} [color] The clear colour; omitted or null leaves colour uncleared.
   * @param {number} [depth] The clear depth; omitted or null leaves depth uncleared.
   * @param {number} [stencil] The clear stencil value; omitted or null leaves stencil uncleared.
   */
  __init__(color, depth, stencil)
  {
    this.isColorCleared = arguments.length >= 1 && color != null;
    this.isDepthCleared = arguments.length >= 2 && depth != null;
    this.isStencilCleared = arguments.length >= 3 && stencil != null;
    if (this.isColorCleared) vec4.copy(this.color, color);
    if (this.isDepthCleared) this.depth = Number(depth) || 0;
    if (this.isStencilCleared) this.stencil = Number(stencil) >>> 0;
  }

  /**
   * Hands the render context a clear description with the colour clamped to 0..1 and
   * one enable flag per channel; which attachments those apply to is the
   * render context's decision.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context the clear goes to.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    renderContext.Clear({
      color: Array.from(this.color, TriStepClear._clampColor),
      depth: this.depth,
      stencil: this.stencil,
      clearColor: this.isColorCleared,
      clearDepth: this.isDepthCleared,
      clearStencil: this.isStencilCleared
    });
    return TriRenderJob.StepResult.RS_OK;
  }

  /**
   * Clamps one colour component into 0..1, mapping non-numeric values to 0.
   *
   * @param {number} value The colour component.
   * @returns {number} The component clamped to 0..1.
   */
  static _clampColor(value)
  {
    return Math.max(0, Math.min(1, Number(value) || 0));
  }
}
