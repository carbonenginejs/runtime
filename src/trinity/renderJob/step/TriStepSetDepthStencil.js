// Source: trinity/trinity/RenderJob/TriStepSetDepthStencil.h
// Source: trinity/trinity/RenderJob/TriStepSetDepthStencil.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { TriRenderJob } from "../TriRenderJob.js";
import { TriRenderStep } from "./TriRenderStep.js";


/**
 * Step that binds a depth-stencil directly, without touching the depth-stencil
 * stack.
 */
@be.define({
  notOwned: [
    "depthStencil"
  ],
  name: "TriStepSetDepthStencil",
  // TriStepSetDepthStencil.h:12-13: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "depthStencil", be.READWRITE ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 1, "SetDepthStencil" ]
  ],
  chainTo: TriRenderStep
})
export class TriStepSetDepthStencil extends TriRenderStep
{
  /** m_depthStencil (Tr2DepthStencilPtr) [READWRITE] */
  @type.object.ref("Tr2DepthStencil")
  depthStencil = null;

  /**
   * Carbon's SetDepthStencil, exposed as "__init__": stores the depth-stencil to bind.
   *
   * @adapted
   * @param {Tr2DepthStencil|null} [depthStencil] The depth-stencil to bind; null unbinds.
   */
  SetDepthStencil(depthStencil = null)
  {
    this.depthStencil = depthStencil ?? null;
  }

  /**
   * Binds the depth-stencil's texture, Carbon's `*m_depthStencil` conversion
   * (TriStepSetDepthStencil.cpp:18-26, Tr2DepthStencil.h:63-70), or an empty
   * texture to unbind when none is set; a refused bind is RS_FAILED.
   *
   * @adapted Using the surface renews it (IsGood); a set surface that is not prepared (or was released by the idle sweep) fails the step instead of binding empty, so the job draws nothing.
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context whose effect state manager binds the depth-stencil.
   * @returns {number} RS_OK, or RS_FAILED when the set surface has no texture or the bind is refused.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    let texture = null;
    if (this.depthStencil)
    {
      texture = this.depthStencil.IsGood() ? this.depthStencil.GetDepthStencil() : null;
      if (!texture) return TriRenderJob.StepResult.RS_FAILED;
    }
    return renderContext.GetEffectStateManager().SetDepthStencilBuffer(texture) ? TriRenderJob.StepResult.RS_OK : TriRenderJob.StepResult.RS_FAILED;
  }
}
