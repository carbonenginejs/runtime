// The view modes' post-process: each mode's effect as the generic effect before upscaling, then Carbon's camera look;
// the thermal and night-vision helpers make theirs through it, thermal adding its heat values.
import assert from "node:assert/strict";
import { test } from "node:test";
import { TnyViewMode } from "../../npm/dist/wrap/view/TnyViewMode.js";
import { Tr2PPGenericEffect } from "../../npm/dist/trinity/postProcess/effect/Tr2PPGenericEffect.js";

test("each view mode's post-process draws its effect before upscaling, then bloom, film grain and vignette", () =>
{
    for (const [ mode, path ] of [ [ TnyViewMode.ViewMode.VM_THERMAL, "res:/graphics/effect/cjs/thermal/thermalpalette.fx" ],
        [ TnyViewMode.ViewMode.VM_NIGHT_VISION, "res:/graphics/effect/cjs/nightvision/nightvision.fx" ] ])
    {
        const post = TnyViewMode.createPostProcess(mode);
        assert.equal(post.genericEffect.effect.effectFilePath, path);
        assert.equal(post.genericEffect.executionSlot, Tr2PPGenericEffect.ExecutionSlot.BEFORE_UPSCALING);
        assert.ok(post.bloom && post.filmGrain && post.vignette, "Carbon's camera look");
    }
});
