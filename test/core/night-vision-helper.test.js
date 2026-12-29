// The night-vision view's post-process: the night-vision effect as its generic effect, drawn before upscaling, then
// Carbon's camera look; each call makes a new chain, so a host can keep its scene's own post-process to switch back.
import assert from "node:assert/strict";
import { test } from "node:test";
import { TnyNightVisionHelper } from "../../npm/dist/wrap/nightvision/TnyNightVisionHelper.js";
import { Tr2PPGenericEffect } from "../../npm/dist/trinity/postProcess/effect/Tr2PPGenericEffect.js";

test("the night-vision post-process: the effect before upscaling, then bloom, film grain and vignette", () =>
{
    const post = new TnyNightVisionHelper().CreatePostProcess();
    assert.equal(post.genericEffect.executionSlot, Tr2PPGenericEffect.ExecutionSlot.BEFORE_UPSCALING);
    assert.equal(post.genericEffect.effect.effectFilePath, "res:/graphics/effect/cjs/nightvision/nightvision.fx");
    assert.ok(post.bloom && post.filmGrain && post.vignette, "Carbon's camera look");
});

test("each call makes its own chain and effect", () =>
{
    const helper = new TnyNightVisionHelper();
    const a = helper.CreatePostProcess(), b = helper.CreatePostProcess();
    assert.notEqual(a, b);
    assert.notEqual(a.genericEffect.effect, b.genericEffect.effect);
});
