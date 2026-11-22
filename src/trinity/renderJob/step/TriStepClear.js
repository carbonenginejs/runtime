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

  @type.color
  color = vec4.fromValues(0, 0, 0, 1);


  @type.float32
  depth = 1;


  @type.uint32
  stencil = 0;


  @type.boolean
  isColorCleared = true;


  @type.boolean
  isDepthCleared = true;


  @type.boolean
  isStencilCleared = false;

  /**
   * Enables each clear channel according to whether its argument was supplied
   * and non-null, so constructing with a colour alone clears colour only.
   *
   * @adapted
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

  /** Clamps one colour component into 0..1, mapping non-numeric values to 0. */
  static _clampColor(value)
  {
    return Math.max(0, Math.min(1, Number(value) || 0));
  }
}
