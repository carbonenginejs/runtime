// Not Carbon: a non-temporal upscaling technique that renders at the display size times a scale and resamples the
// result to the display. Modelled on Carbon's FSR1 technique (trinity/trinityal/src/upscaling/Tr2Fsr1Upscaling.cpp),
// the non-temporal one Carbon ships: no jitter, no sharpening of its own, no dispatch requirements. At scale 2 one
// linear sample at each display texel's centre is the exact 2x2 average of the render texels; other scales above 1
// would sample too few texels, so the setting takes 1, 2 or a scale below 1.
import { meta, SettingCategory } from "#schema";
import { UpscalingResult } from "../consts/upscaling.js";
import { ConvertDisplaySizeToRenderSize } from "./upscalingAL.js";
import { Tr2UpscalingContextAL } from "./Tr2UpscalingContextAL.js";

/**
 * The render-scale technique's context: its render size is the display size times the scale.
 *
 * Modelled on: Tr2Fsr1UpscalingContext (trinity/trinityal/src/upscaling/Tr2Fsr1Upscaling.cpp:84-197)
 */
export class CjsRenderScaleUpscalingContext extends Tr2UpscalingContextAL
{
  /**
   * The scale the scene renders at: 2 renders twice the display width and height and averages each 2x2 down, a
   * scale below 1 renders smaller and scales up, 1 renders at the display size.
   */
  @meta.setting({
    name: "cjsRenderScale",
    category: SettingCategory.GRAPHICS,
    values: [ 0.5, 0.75, 1, 2 ]
  })
  static renderScale = 1;

  /** The scale this context renders at: the render size over the display size. */
  _scale = 1;

  /**
   * As Tr2Fsr1UpscalingContext's constructor (Tr2Fsr1Upscaling.cpp:84-108), with the upscaling amount from the scale.
   * @adapted The 2x supersampler needs exactly two render texels per display texel on each axis.
   *
   * @param {number} setting A `UpscalingSetting`.
   * @param {object} params The context params.
   * @param {number} scale The render size over the display size.
   */
  constructor(setting, params, scale)
  {
    super(setting, false, params);
    this._scale = scale;
    this._upscaling = Math.fround(1 / scale);

    // Preserving odd display parity would add a texel and shift the sampling grid across the image.
    if (scale === 2)
    {
      this._renderWidth = this._displayWidth * 2;
      this._renderHeight = this._displayHeight * 2;
    }
    else
    {
      this._renderWidth = ConvertDisplaySizeToRenderSize(this._displayWidth, this._upscaling);
      this._renderHeight = ConvertDisplaySizeToRenderSize(this._displayHeight, this._upscaling);
    }
  }

  /**
   * The base's comparison, and the setting's scale is still this context's.
   *
   * @param {object} params The params a new context would be made for.
   * @returns {boolean} Whether this context serves them.
   */
  Reuse(params)
  {
    return super.Reuse(params) && this._scale === CjsRenderScaleUpscalingContext.renderScale;
  }

  /**
   * No sharpening of its own, as Tr2Fsr1UpscalingContext::HasSharpening (Tr2Fsr1Upscaling.cpp:158-161), so the post
   * process's own sharpening runs after the resample.
   *
   * @returns {boolean} False.
   */
  HasSharpening()
  {
    return false;
  }

  /**
   * No jitter, as Tr2Fsr1UpscalingContext::UpdateJitter (Tr2Fsr1Upscaling.cpp:163-165).
   *
   * @returns {void}
   */
  UpdateJitter()
  {
  }

  /**
   * Only the input and output, as Tr2Fsr1UpscalingContext::GetDispatchRequirements (Tr2Fsr1Upscaling.cpp:167-170).
   *
   * @returns {number} No `DispatchRequirements` bits.
   */
  GetDispatchRequirements()
  {
    return 0;
  }

  /**
   * Resamples the render-size input into the display-size output with linear filtering, where FSR1 runs its EASU
   * shader (Tr2Fsr1Upscaling.cpp:172-197).
   *
   * @param {object} dispatchParameters The dispatch parameters; input and output are read.
   * @returns {number} A `UpscalingResult`.
   */
  Dispatch(dispatchParameters)
  {
    if (!this.AreDispatchParametersValid(dispatchParameters)) return UpscalingResult.INCORRECT_INPUT;
    this._params.renderContext.ResampleTexture(dispatchParameters.input, dispatchParameters.output);
    return UpscalingResult.OK;
  }
}

meta.define(CjsRenderScaleUpscalingContext, { name: "CjsRenderScaleUpscalingContext", chainTo: Tr2UpscalingContextAL });
