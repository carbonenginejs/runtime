// The per-avatar renderable's depth list: besides the model's own depth areas, it takes the model's transparent areas
// whose effect has a Depth technique, so hair's solid pixels write depth in the space depth pass; transparent areas
// without the technique stay out. The transparent and opaque lists are as before.
//
// GPU-free. The model here (spaceInteriorFakes.js) makes real Tr2RenderBatch objects; its areas' effects answer IsGood
// and their shaders GetTechniqueIndex, which is all the renderable asks of them.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsSpaceInteriorDynamicRenderable } from "../../../npm/dist/character/space/CjsSpaceInteriorDynamicRenderable.js";
import { TriRenderBatchAccumulator } from "../../../npm/dist/trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { Area, Dynamic, Mesh } from "./spaceInteriorFakes.js";

const { TRIBATCHTYPE_OPAQUE: OPAQUE, TRIBATCHTYPE_TRANSPARENT: TRANSPARENT, TRIBATCHTYPE_DEPTH: DEPTH } = TriBatchType;

/**
 * A renderable drawing a model of one mesh with these areas, posed once.
 * @param {Object<string, object[]>} lists Areas by TriBatchType.
 * @returns {CjsSpaceInteriorDynamicRenderable}
 */
function Renderable(lists)
{
    const renderable = new CjsSpaceInteriorDynamicRenderable();
    renderable.InitializeRenderable(null, Dynamic([ Mesh(lists) ]));
    renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.create() });
    return renderable;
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
    renderable.GetBatches(accumulator, batchType, renderable.GetPerObjectData(accumulator));
    return accumulator.GetBatches().map(batch => batch.shader.label);
}

test("the depth list takes the transparent areas with a Depth technique and skips those without", () =>
{
    const renderable = Renderable({
        [OPAQUE]: [ Area("body", { techniques: [ "Main", "Depth" ] }) ],
        [DEPTH]: [ Area("body depth", { techniques: [ "Depth" ] }) ],
        [TRANSPARENT]: [ Area("hair", { techniques: [ "Main", "Depth" ] }), Area("lashes"), Area("hair outer", { techniques: [ "Main", "Depth" ] }) ]
    });

    assert.deepEqual(Collect(renderable, DEPTH), [ "body depth", "hair", "hair outer" ], "own depth, then the Depth-technique transparents");
    assert.deepEqual(Collect(renderable, TRANSPARENT), [ "hair outer", "lashes", "hair" ], "the transparent list is unchanged: reversed, all three");
    assert.deepEqual(Collect(renderable, OPAQUE), [ "body" ], "the opaque list is unchanged");
});

test("negative control: with no Depth technique on any transparent area, the depth list is the model's own", () =>
{
    const renderable = Renderable({
        [DEPTH]: [ Area("body depth", { techniques: [ "Depth" ] }) ],
        [TRANSPARENT]: [ Area("glass"), Area("lashes", { techniques: [ "Main", "Picking" ] }) ]
    });

    assert.deepEqual(Collect(renderable, DEPTH), [ "body depth" ]);
});

test("the depth list asks a transparent area's effect before filling the area: one without Depth is asked, never filled", () =>
{
    const hair = Area("hair", { techniques: [ "Main", "Depth" ] }), lashes = Area("lashes");
    const renderable = Renderable({ [TRANSPARENT]: [ hair, lashes ] });
    const asked = lashes.GetMaterialInterface().asked;

    assert.deepEqual(Collect(renderable, DEPTH), [ "hair" ]);
    assert.equal(renderable._areaData.has(lashes), false, "no joints are copied for an area the list leaves out");
    assert.equal(renderable._areaData.has(hair), true);
    assert.equal(lashes.GetMaterialInterface().asked, asked + 1, "its effect is still asked, so it renews");
});
