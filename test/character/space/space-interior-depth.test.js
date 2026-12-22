// The per-avatar renderable's depth list: besides the dynamic's own depth batches, it takes the dynamic's transparent
// batches whose effect has a Depth technique, so hair's solid pixels write depth in the space depth pass; transparent
// batches without the technique stay out. The transparent and opaque lists are as before.
//
// GPU-free. The dynamic here commits real Tr2RenderBatch objects whose shaders answer GetTechniqueIndex, which is all
// the renderable asks of them.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsSpaceInteriorDynamicRenderable } from "../../../npm/dist/character/space/CjsSpaceInteriorDynamicRenderable.js";
import { Tr2RenderBatch } from "../../../npm/dist/trinity/core/batch/TriRenderBatch/Tr2RenderBatch.js";
import { TriRenderBatchAccumulator } from "../../../npm/dist/trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";

const { TRIBATCHTYPE_OPAQUE: OPAQUE, TRIBATCHTYPE_TRANSPARENT: TRANSPARENT, TRIBATCHTYPE_DEPTH: DEPTH } = TriBatchType;

/**
 * A batch whose shader has the named techniques.
 * @param {string} name A label for the assertions.
 * @param {string[]} techniques The shader's technique names.
 * @returns {Tr2RenderBatch}
 */
function Batch(name, techniques)
{
    const batch = new Tr2RenderBatch();
    batch.shader = { GetTechniqueIndex: technique => techniques.indexOf(technique) };
    batch.label = name;
    return batch;
}

/**
 * A dynamic that commits fixed batches per type.
 * @param {Object<string, Tr2RenderBatch[]>} lists Batches by TriBatchType.
 * @returns {object}
 */
function Dynamic(lists)
{
    return { GetBatches: (batches, batchType) => { for (const batch of lists[batchType] ?? []) batches.Commit(batch); } };
}

/**
 * The labels of the batches the renderable commits for one type.
 * @param {CjsSpaceInteriorDynamicRenderable} renderable The renderable.
 * @param {string} batchType A TriBatchType.
 * @returns {string[]}
 */
function Collect(renderable, batchType)
{
    const accumulator = new TriRenderBatchAccumulator();
    renderable.GetBatches(accumulator, batchType, null);
    return accumulator.GetBatches().map(batch => batch.label);
}

test("the depth list takes the transparent batches with a Depth technique and skips those without", () =>
{
    const renderable = new CjsSpaceInteriorDynamicRenderable();
    renderable.InitializeRenderable(Dynamic({
        [OPAQUE]: [ Batch("body", [ "Main", "Depth" ]) ],
        [DEPTH]: [ Batch("body depth", [ "Depth" ]) ],
        [TRANSPARENT]: [ Batch("hair", [ "Main", "Depth" ]), Batch("lashes", [ "Main" ]), Batch("hair outer", [ "Main", "Depth" ]) ]
    }));

    assert.deepEqual(Collect(renderable, DEPTH), [ "body depth", "hair", "hair outer" ], "own depth, then the Depth-technique transparents");
    assert.deepEqual(Collect(renderable, TRANSPARENT), [ "hair outer", "lashes", "hair" ], "the transparent list is unchanged: reversed, all three");
    assert.deepEqual(Collect(renderable, OPAQUE), [ "body" ], "the opaque list is unchanged");
});

test("negative control: with no Depth technique on any transparent batch, the depth list is the dynamic's own", () =>
{
    const renderable = new CjsSpaceInteriorDynamicRenderable();
    renderable.InitializeRenderable(Dynamic({
        [DEPTH]: [ Batch("body depth", [ "Depth" ]) ],
        [TRANSPARENT]: [ Batch("glass", [ "Main" ]), Batch("lashes", [ "Main", "Picking" ]) ]
    }));

    assert.deepEqual(Collect(renderable, DEPTH), [ "body depth" ]);
});
