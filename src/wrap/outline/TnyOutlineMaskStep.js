import { meta } from "#schema";
import { TriRenderBatchMap } from "../../trinity/core/batch/TriRenderBatchMap.js";
import { TriRenderStep } from "../../trinity/renderJob/step/TriRenderStep.js";
import { TriStepRenderObject } from "../../trinity/renderJob/step/TriStepRenderObject.js";

/**
 * The outline helper's mask step: `TriStepRenderObject`, drawing its renderable through the selection-mask effect.
 *
 * Modelled on: TriStepRenderObject (trinity/trinity/RenderJob/TriStepRenderObject.h:16-39)
 * It extends the step and changes only how the override draws (see `Execute`).
 */
@meta.define({
    name: "TnyOutlineMaskStep",
    chainTo: TriStepRenderObject
})
export class TnyOutlineMaskStep extends TriStepRenderObject
{
    /**
     * `TriStepRenderObject.Execute` (TriStepRenderObject.cpp:43-72), drawing each enabled batch type under its paired
     * standard rendering mode through the override effect, then emptying the accumulators.
     * @adapted the override draws with its whole program (`RenderBatchesInOrder` with the override), not Carbon's
     *   pixel-shader override (`RenderBatchesWithOverride`): the mask's pixel shader writes its own `SelectionChannel`
     *   parameter, and its skinned variant brings its own vertex stage.
     * @param {number} _realTime Real time in Blue ticks; unused.
     * @param {number} _simTime Simulation time in Blue ticks; unused.
     * @param {object} renderContext The render context the batches are collected and drawn through.
     * @returns {number} RS_OK.
     */
    Execute(_realTime, _simTime, renderContext)
    {
        if (!this.renderable) return TriRenderStep.Result.RS_OK;

        if (!this._batches) this._batches = new TriRenderBatchMap(TriStepRenderObject.allTypes);
        this._batches.SetTriPoolAllocator(renderContext.GetTriPoolAllocator());

        this._batches.CollectFromRenderables([ this.renderable ]);
        this._batches.Finalize();

        const esm = renderContext.GetEffectStateManager();
        const typeEnabled = this._GetTypeEnabled();
        for (let i = 0; i < TriStepRenderObject.allTypes.length; i++)
        {
            if (!typeEnabled[i]) continue;
            esm.ApplyStandardStates(TriStepRenderObject.renderingModes[i]);
            const batches = this._batches.GetAccumulator(TriStepRenderObject.allTypes[i]);
            if (this.effectOverride) renderContext.RenderBatchesInOrder(batches, undefined, this.effectOverride);
            else renderContext.RenderBatches(batches);
        }

        this._batches.Clear();
        return TriRenderStep.Result.RS_OK;
    }
}
