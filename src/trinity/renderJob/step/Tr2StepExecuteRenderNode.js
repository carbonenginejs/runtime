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
   * @adapted dimension spans contain JS value records and the unported
   *   profile timer is null. The destination is the underlying texture, as in
   *   Tr2StepExecuteRenderNode.cpp:35-49.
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

    this.node.Execute([target.GetRenderTarget()], [], realTime, simTime, null, renderContext);
    return TriRenderStep.Result.RS_OK;
  }

  /**
   * Records Carbon's black target-only clear after a recoverable failure.
   *
   * @carbon
   */

  _ClearOnFailure(renderContext)
  {
    renderContext.SetRenderTarget(0, this.destinationTarget);
    renderContext.SetDepthStencil(null);
    renderContext.SetFullScreenViewport();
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
