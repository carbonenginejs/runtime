// The per-avatar renderable of a space interior: its transparent batches sort by the key Tr2IntSkinnedObject.GetBatches
// gives them (Tr2IntSkinnedObject.cpp:205-218), with the box placed at the renderable's composed world transform, and a
// pick resolved after its dynamic was removed finds no owner, as EveSwarmRenderable::GetID (EveSwarm.cpp:205-212).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsSpaceInteriorDynamicRenderable } from "../../../npm/dist/character/space/CjsSpaceInteriorDynamicRenderable.js";
import { Tr2IntSkinnedObject } from "../../../npm/dist/character/trinity/interior/Tr2IntSkinnedObject.js";
import { TriRenderBatchAccumulator } from "../../../npm/dist/trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { Tr2Renderer } from "../../../npm/dist/trinity/core/Tr2Renderer.js";
import { TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { mat4 } from "../../../npm/dist/global/math/mat4.js";
import { Area, Dynamic, Mesh } from "./spaceInteriorFakes.js";

const { TRIBATCHTYPE_OPAQUE: OPAQUE, TRIBATCHTYPE_TRANSPARENT: TRANSPARENT } = TriBatchType;

test("a transparent batch's sort key is Tr2IntSkinnedObject's, its box placed at the composed world transform", t =>
{
    const previous = Tr2Renderer._frustumRadius;
    Tr2Renderer._frustumRadius = 100;
    t.after(() => { Tr2Renderer._frustumRadius = previous; });

    const dynamic = Dynamic([ Mesh({ [TRANSPARENT]: [ Area("hair") ] }) ], { transform: mat4.fromTranslation(mat4.create(), [ 3, 4, -40 ]) });
    dynamic.depthOffset = 0.25;
    const renderable = new CjsSpaceInteriorDynamicRenderable();
    renderable.InitializeRenderable(null, dynamic);
    renderable.UpdateSyncronous(null, { localToWorldTransform: mat4.fromTranslation(mat4.create(), [ 0, 0, -10 ]) });

    const accumulator = new TriRenderBatchAccumulator();
    const perObjectData = renderable.GetPerObjectData(accumulator);
    renderable.GetBatches(accumulator, TRANSPARENT, perObjectData);
    const [ batch ] = accumulator.GetBatches();
    const key = Tr2IntSkinnedObject.transparentDepth(dynamic, perObjectData.worldTransform);
    assert.ok(key > 0 && key < 0xfffffff, "a key between the near and far ends");
    assert.equal(batch.depth, key);
});

test("a pick resolved after its dynamic was removed finds no owner", () =>
{
    const dynamic = Dynamic([ Mesh({ [OPAQUE]: [ Area("body") ] }) ]);
    const renderable = new CjsSpaceInteriorDynamicRenderable();
    renderable.InitializeRenderable(null, dynamic);
    assert.equal(renderable.GetID(0), dynamic);

    // CjsSpaceInterior.RemoveDynamic unbinds the renderable so.
    renderable.InitializeRenderable(null, null);
    assert.equal(renderable.GetID(0), null);
});
