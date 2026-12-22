// The batch lists `createSpaceSceneDriver` collects from a space scene's renderables: Carbon's scene gathers its
// opaque, decal, additive, depth and distortion lists from every renderable (EveSpaceScene::GetAllBatchesFromRenderables,
// EveSpaceScene.cpp:1037-1043) and keeps a depth list (cpp:229), which its depth pass draws with the depth technique
// (cpp:2196-2201). Without a depth list the depth pass draws no renderable's depth batches.
import test from "node:test";
import assert from "node:assert/strict";
import { createSpaceSceneDriver } from "../../npm/dist/core/scene/createSpaceSceneDriver.js";
import { TriBatchType } from "../../npm/dist/global/consts/graphics/index.js";

/**
 * A renderable that records each batch type it is asked for and commits nothing.
 * @param {number[]} asked Receives the batch types.
 * @returns {object}
 */
function Renderable(asked)
{
    return {
        GetPerObjectData: () => null,
        GetBatches: (accumulator, batchType) => asked.push(batchType),
        HasTransparentBatches: () => false
    };
}

test("the space driver collects each renderable's depth list, as Carbon's scene does", () =>
{
    const batchManager = createSpaceSceneDriver().GetBatchManager();
    const asked = [];
    const map = batchManager.Collect([ Renderable(asked) ]);

    const { TRIBATCHTYPE_OPAQUE, TRIBATCHTYPE_DECAL, TRIBATCHTYPE_ADDITIVE, TRIBATCHTYPE_DEPTH, TRIBATCHTYPE_DISTORTION } = TriBatchType;
    for (const batchType of [ TRIBATCHTYPE_OPAQUE, TRIBATCHTYPE_DECAL, TRIBATCHTYPE_ADDITIVE, TRIBATCHTYPE_DEPTH, TRIBATCHTYPE_DISTORTION ])
    {
        assert.ok(asked.includes(batchType), "the renderable is asked for batch type " + batchType);
    }
    assert.notEqual(map.GetAccumulator(TRIBATCHTYPE_DEPTH), null, "a depth list the depth pass draws");
});
