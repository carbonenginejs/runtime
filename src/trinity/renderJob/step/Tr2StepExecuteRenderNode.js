// Source: trinity/trinity/RenderJob/Tr2StepExecuteRenderNode.h
// Source: trinity/trinity/RenderJob/Tr2StepExecuteRenderNode.cpp
// Source: trinity/trinity/RenderJob/Tr2StepExecuteRenderNode_Blue.cpp
import { exposure as be } from "#be";
// Promoted from generated source to supply TriRenderStep.Execute.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";


/**
 * Executes one render-graph node into a destination target, optionally clearing
 * the target when the node is absent or fails validation.
 */
@be.define({
  notOwned: [
    "destinationTarget"
  ],
  name: "Tr2StepExecuteRenderNode",
  // Tr2StepExecuteRenderNode.h:10-11: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  // Tr2StepExecuteRenderNode_Blue.cpp:16-35, in Carbon's order.
  interfaces: [ TriRenderStep ],
  members: [
    [ be.ATTR, "destinationTarget", be.READWRITE ],
    [ be.ATTR, "node", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "clearTargetOnFailure", be.READWRITE ]
  ],
  chainTo: TriRenderStep
})
export class Tr2StepExecuteRenderNode extends TriRenderStep
{

  /** m_destinationTarget (Tr2RenderTargetPtr) [READWRITE] */
  @type.object.ref("Tr2RenderTarget")
  destinationTarget = null;

  /** m_clearTargetOnFailure (bool) [READWRITE] */
  @type.boolean
  clearTargetOnFailure = true;

  /** m_node (ITr2RenderNodePtr) [READWRITE, PERSIST] */
  @type.object.ref("ITr2RenderNode")
  node = null;

  /**
   * Validates and executes the owned render-node contract. The runtime render
   * context records Carbon's failure clear as engine-consumable intents.
   *
   * @adapted dimension spans contain JS value records. The destination is the
   *   underlying texture, and the node's root timer is this step's, as in
   *   Tr2StepExecuteRenderNode.cpp:35-49.
   * @param {number} realTime Real time in Blue ticks, passed to the node.
   * @param {number} simTime Simulation time in Blue ticks, passed to the node.
   * @param {object} renderContext The render context the node executes through.
   * @returns {number} RS_FAILED when the destination is missing or invalid, or when the node is missing or fails to
   *   validate and clearTargetOnFailure is off; otherwise RS_OK.
   * @carbon
   */
  Execute(realTime, simTime, renderContext)
  {
    const target = this.destinationTarget;
    if (!target || !target.isValid)
    {
      return TriRenderStep.Result.RS_FAILED;
    }

    if (!this.node)
    {
      if (this.clearTargetOnFailure)
      {
        this._ClearOnFailure(renderContext);
        return TriRenderStep.Result.RS_OK;
      }
      return TriRenderStep.Result.RS_FAILED;
    }

    const dimensions = {
      width: target.width,
      height: target.height,
      depth: 1,
      arraySize: target.arraySize,
      mipCount: target.mipCount,
      multiSampleType: target.multiSampleType,
      multiSampleQuality: target.multiSampleQuality,
      format: target.format,
      type: target.type
    };

    if (!this.node.Validate([dimensions], [], realTime, simTime))
    {
      if (this.clearTargetOnFailure)
      {
        this._ClearOnFailure(renderContext);
        return TriRenderStep.Result.RS_OK;
      }
      return TriRenderStep.Result.RS_FAILED;
    }

    this.node.Execute([target.GetRenderTarget()], [], realTime, simTime, this._timer, renderContext);
    return TriRenderStep.Result.RS_OK;
  }

  /**
   * Carbon's black target-only clear after a recoverable failure (Tr2StepExecuteRenderNode.cpp:54-61), through the
   * effect state manager: the destination's texture is bound, as Carbon's m_esm.SetRenderTarget takes it.
   *
   * @implemented
   * @param {object} renderContext The render context the clear goes to.
   * @carbon
   */
  _ClearOnFailure(renderContext)
  {
    const esm = renderContext.GetEffectStateManager();
    esm.SetRenderTarget(0, this.destinationTarget.GetRenderTarget());
    esm.SetDepthStencilBuffer(null);
    esm.SetFullScreenViewport();
    renderContext.Clear({
      color: [0, 0, 0, 1],
      depth: 0,
      stencil: 0,
      clearColor: true,
      clearDepth: false,
      clearStencil: false
    });
  }

}
