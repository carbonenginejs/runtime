import { meta } from "#schema";
import { Tr2Effect } from "../../trinity/shader/Tr2Effect.js";
import { Tr2PostProcess2 } from "../../trinity/postProcess/Tr2PostProcess2.js";
import { Tr2PPGenericEffect } from "../../trinity/postProcess/effect/Tr2PPGenericEffect.js";
import { Tr2PPBloomEffect } from "../../trinity/postProcess/effect/Tr2PPBloomEffect.js";
import { Tr2PPFilmGrainEffect } from "../../trinity/postProcess/effect/Tr2PPFilmGrainEffect.js";
import { Tr2PPVignetteEffect } from "../../trinity/postProcess/effect/Tr2PPVignetteEffect.js";

/**
 * The view modes a scene can be drawn in instead of its own look, each one effect (`viewEffectPath`), and the
 * post-process that draws a mode (`createPostProcess`): the mode's effect over the scene's colour before upscaling, then
 * Carbon's camera look (bloom, film grain, vignette). The thermal and night-vision helpers make their post-processes
 * here.
 *
 * Custom: Carbon has no thermal or night-vision view; its visualizer keeps one effect path per mode and makes the
 * mode's effect when it is drawn.
 * Modelled on: EveSpaceScene::EnsureVisualizerEffect (trinity/trinity/Eve/EveSpaceScene.cpp:1435-1443)
 * The effect for a mode made from the mode's path (`VISUALIZER_EFFECT_PATH`, EveSpaceScene.cpp:125-132).
 */
export class TnyViewMode
{

    /** The view modes, as Carbon names its visualizer's (`EveSpaceScene::VM_*`). */
    static ViewMode = { VM_THERMAL: 0, VM_NIGHT_VISION: 1 };

    /** Each view mode's effect, by mode. */
    static viewEffectPath = [
        "res:/graphics/effect/cjs/thermal/thermalpalette.fx",
        "res:/graphics/effect/cjs/nightvision/nightvision.fx"
    ];

    /**
     * A new post-process for a view mode: the mode's effect (`viewEffectPath`) as its generic effect, drawn before
     * upscaling, then bloom, film grain and vignette. Each call makes its own chain and effect, so a host keeps its scene's
     * post-process to switch back to.
     * @param {number} mode A `ViewMode`.
     * @returns {Tr2PostProcess2}
     */
    static createPostProcess(mode)
    {
        const effect = new Tr2Effect();
        effect.effectFilePath = TnyViewMode.viewEffectPath[mode];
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

meta.define(TnyViewMode, { name: "TnyViewMode" });
