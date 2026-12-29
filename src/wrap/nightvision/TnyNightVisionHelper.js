import { meta } from "#schema";
import { TnyViewMode } from "../view/TnyViewMode.js";

/**
 * The night-vision view: a post-process whose generic effect raises the lit frame's luminance and draws it in a
 * phosphor green (`nightvision.fx`; its gain, tint and shoulder are the effect's parameters), followed by Carbon's
 * camera look, as the thermal view's is (`TnyViewMode.createPostProcess`). It needs no pass of its own: switch the
 * scene's post-process to the one `CreatePostProcess` makes while the view is on, and back after.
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
        return TnyViewMode.createPostProcess(TnyViewMode.ViewMode.VM_NIGHT_VISION);
    }
}

meta.define(TnyNightVisionHelper, { name: "TnyNightVisionHelper" });
