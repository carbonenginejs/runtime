// Not Carbon: a non-temporal upscaling technique that renders at the display size times a scale and resamples the
// result to the display. Modelled on Carbon's FSR1 technique (trinity/trinityal/src/upscaling/Tr2Fsr1Upscaling.cpp),
// the non-temporal one Carbon ships: no jitter, no sharpening of its own, no dispatch requirements. At scale 2 one
// linear sample at each display texel's centre is the exact 2x2 average of the render texels; other scales above 1
// would sample too few texels, so the setting takes 1, 2 or a scale below 1.
import { meta } from "#schema";
import { UpscalingSetting, UpscalingTechnique } from "../consts/upscaling.js";
import { CjsRenderScaleUpscalingContext } from "./CjsRenderScaleUpscalingContext.js";
import { Tr2UpscalingTechniqueAL } from "./Tr2UpscalingTechniqueAL.js";

/**
 * The render-scale technique. It makes no context at scale 1, so a view drawn with it enabled is drawn exactly as
 * with no technique.
 *
 * Modelled on: Tr2Fsr1UpscalingTechnique (trinity/trinityal/src/upscaling/Tr2Fsr1Upscaling.cpp:40-82)
 */
export class CjsRenderScaleUpscalingTechnique extends Tr2UpscalingTechniqueAL
{
  /**
   * @param {object} renderContext The primary render context.
   * @param {number} setting A `UpscalingSetting`.
   * @param {boolean} frameGeneration Whether frame generation is asked for; this technique has none.
   */
  constructor(renderContext, setting, frameGeneration)
  {
    super(renderContext, UpscalingTechnique.CJS_RENDER_SCALE, setting, frameGeneration);
    // As Tr2Fsr1UpscalingTechnique's constructor (Tr2Fsr1Upscaling.cpp:42-46).
    this.SanitizeState();
  }

  /**
   * The one setting: the scale comes from cjsRenderScale, not from Carbon's quality settings.
   *
   * @returns {number[]} NATIVE only.
   */
  GetAvailableSettings()
  {
    return [ UpscalingSetting.NATIVE ];
  }

  /**
   * Not temporal, as Tr2Fsr1UpscalingTechnique::IsTemporal (Tr2Fsr1Upscaling.cpp:62-65).
   *
   * @returns {boolean} False.
   */
  IsTemporal()
  {
    return false;
  }

  /**
   * A context at the setting's scale, or none at scale 1.
   *
   * @param {object} params The context params.
   * @returns {CjsRenderScaleUpscalingContext|null} The context, or null.
   */
  CreateContextInstance(params)
  {
    const scale = CjsRenderScaleUpscalingContext.renderScale;
    return scale === 1 ? null : new CjsRenderScaleUpscalingContext(this._setting, params, scale);
  }
}

meta.define(CjsRenderScaleUpscalingTechnique, { name: "CjsRenderScaleUpscalingTechnique", chainTo: Tr2UpscalingTechniqueAL });
