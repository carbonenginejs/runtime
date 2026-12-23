// Source: trinity/trinity/RenderJob/TriStepPushDepthStencil.h
// Source: trinity/trinity/RenderJob/TriStepPushDepthStencil.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { TriRenderJob } from "../TriRenderJob.js";


/**
 * Step that pushes either a named depth-stencil or the currently bound one onto
 * the render context's depth-stencil stack.
 */
@be.define({
  notOwned: [
    "depthStencil"
  ],
  name: "TriStepPushDepthStencil",
  // TriStepPushDepthStencil.h:12-13: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "depthStencil", be.READWRITE ],
    [ be.ATTR, "pushCurrent", be.READWRITE ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 1 ]
  ],
  chainTo: TriRenderStep
})
export class TriStepPushDepthStencil extends TriRenderStep
{
  /** m_pushCurrent (bool) [READWRITE] */
  @type.boolean
  pushCurrent = false;

  /** m_depthStencil (Tr2DepthStencilPtr) [READWRITE] */
  @type.object.ref("Tr2DepthStencil")
  depthStencil = null;

  /**
   * Constructing with no arguments selects push-current mode, meaning re-push
   * whatever is bound at execution time; passing an argument - including null -
   * pushes that value instead.
   *
   * @adapted
   * @param {Tr2DepthStencil|null} [depthStencil] The depth-stencil to push; omitted selects push-current mode.
   */
  __init__(depthStencil)
  {
    this.pushCurrent = arguments.length === 0;
    this.depthStencil = this.pushCurrent ? null : depthStencil ?? null;
  }

  /**
   * Pushes the depth-stencil in Carbon's order (TriStepPushDepthStencil.cpp:36-50):
   * the authored surface's texture first (`*m_depthStencil`, Tr2DepthStencil.h:63-70),
   * else the current one when pushCurrent, else an empty texture. A false from
   * the texture push is RS_FAILED. Every push needs a matching pop in the same
   * job or the job's stack guard unwinds it.
   *
   * @adapted Using the surface renews it (IsGood); a set surface that is not prepared (or was released by the idle sweep) fails the step before pushing, instead of binding empty, so the job draws nothing.
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context whose effect state manager does the push.
   * @returns {number} RS_OK, or RS_FAILED when the set surface has no texture or the push fails.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    const esm = renderContext.GetEffectStateManager();
    if (this.depthStencil)
    {
      const texture = this.depthStencil.IsGood() ? this.depthStencil.GetDepthStencil() : null;
      if (!texture) return TriRenderJob.StepResult.RS_FAILED;
      return esm.PushDepthStencilBuffer__TextureAL(texture) ? TriRenderJob.StepResult.RS_OK : TriRenderJob.StepResult.RS_FAILED;
    }
    if (this.pushCurrent)
    {
      esm.PushDepthStencilBuffer__Current();
      return TriRenderJob.StepResult.RS_OK;
    }
    esm.PushDepthStencilBuffer__TextureAL(null);
    return TriRenderJob.StepResult.RS_OK;
  }
}
