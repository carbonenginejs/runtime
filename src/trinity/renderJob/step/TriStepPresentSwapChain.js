// Source: trinity/trinity/RenderJob/TriStepPresentSwapChain.h
// Source: trinity/trinity/RenderJob/TriStepPresentSwapChain.cpp
import { exposure as be } from "#be";
import { type } from "#schema";
import { TriRenderJob } from "../TriRenderJob.js";
import { TriRenderStep } from "./TriRenderStep.js";


/**
 * Step that presents a swap chain, publishing the frame that the preceding steps
 * produced.
 */
@be.define({
  notOwned: [
    "swapChain"
  ],
  name: "TriStepPresentSwapChain",
  // TriStepPresentSwapChain.h:12: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "swapChain", be.READWRITE ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 1 ]
  ],
  chainTo: TriRenderStep
})
export class TriStepPresentSwapChain extends TriRenderStep
{
  /** m_swapChain (Tr2SwapChainPtr) [READWRITE] */
  @type.object.ref("Tr2SwapChain")
  swapChain = null;

  /**
   * Stores the swap chain to present.
   *
   * @adapted
   * @param {Tr2SwapChain|null} [swapChain] The swap chain to present.
   */
  __init__(swapChain = null)
  {
    this.swapChain = swapChain ?? null;
  }

  /**
   * Asks the swap chain to present itself; with none set the step is a no-op.
   *
   * Carbon calls `m_swapChain->Present( renderContext )` (`cpp:12-15`). Until
   * 2026-09-09 this called `renderContext.PresentSwapChain(...)`, a method
   * Carbon does not have, which reached an AL present that ignored the argument.
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {object} renderContext The render context the swap chain presents through.
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute(_realTime, _simTime, renderContext)
  {
    if (this.swapChain) this.swapChain.Present(renderContext);
    return TriRenderJob.StepResult.RS_OK;
  }
}
