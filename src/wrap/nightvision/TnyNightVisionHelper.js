import { meta } from "#schema";
import { Tr2Effect } from "../../trinity/shader/Tr2Effect.js";
import { Tr2PostProcess2 } from "../../trinity/postProcess/Tr2PostProcess2.js";
import { Tr2PPGenericEffect } from "../../trinity/postProcess/effect/Tr2PPGenericEffect.js";
import { Tr2PPBloomEffect } from "../../trinity/postProcess/effect/Tr2PPBloomEffect.js";
import { Tr2PPFilmGrainEffect } from "../../trinity/postProcess/effect/Tr2PPFilmGrainEffect.js";
import { Tr2PPVignetteEffect } from "../../trinity/postProcess/effect/Tr2PPVignetteEffect.js";

/** The night-vision effect, the night-vision post-process's generic effect. */
const EFFECT = "res:/graphics/effect/cjs/nightvision/nightvision.fx";

/**
 * The night-vision view: a post-process whose generic effect raises the lit frame's luminance and draws it in a
 * phosphor green (`nightvision.fx`; its gain, tint and shoulder are the effect's parameters), followed by Carbon's
 * camera look, as the thermal view's is. It needs no pass of its own: switch the scene's post-process to the one
 * `CreatePostProcess` makes while the view is on, and back after.
 *
 * Custom: Carbon has no night-vision view; it follows the visualizer's one-effect-per-mode pattern.
 * Modelled on: EveSpaceScene::EnsureVisualizerEffect (trinity/trinity/Eve/EveSpaceScene.cpp:1435-1443)
 * One effect per view mode (the visualizer's path table, EveSpaceScene.cpp:125-132), drawn over the scene instead of
 * its own look.
 */
export class TnyNightVisionHelper
{
    /**
     * A new night-vision post-process: the night-vision effect as its generic effect, drawn before upscaling, then
     * bloom, film grain and vignette.
     * @returns {Tr2PostProcess2}
     */
    CreatePostProcess()
    {
        const effect = new Tr2Effect();
        effect.effectFilePath = EFFECT;
        effect.Initialize();

        const generic = new Tr2PPGenericEffect();
        generic.effect = effect;
        generic.executionSlot = Tr2PPGenericEffect.ExecutionSlot.BEFORE_UPSCALING;

        const post = new Tr2PostProcess2();
        post.genericEffect = generic;
        post.bloom = new Tr2PPBloomEffect();
        post.filmGrain = new Tr2PPFilmGrainEffect();
        post.vignette = new Tr2PPVignetteEffect();
        return post;
    }
}

meta.define(TnyNightVisionHelper, { name: "TnyNightVisionHelper" });
