// Source: trinity/trinityal/include/upscaling/Tr2UpscalingAL.h
// Source: trinity/trinityal/src/upscaling/Tr2UpscalingAL.cpp
//
// The free functions and records of Carbon's Tr2UpscalingAL namespace that the contexts and techniques use.
import { UpscalingSetting, UpscalingTechnique } from "../consts/upscaling.js";

/**
 * Carbon: Tr2UpscalingAL::ConvertDisplaySizeToRenderSize (src/upscaling/Tr2UpscalingAL.cpp:65-70). The render size
 * for a display size and an upscaling amount, made the same parity as the display size.
 *
 * @param {number} displaySize The display width or height.
 * @param {number} upscaling The upscaling amount, display over render.
 * @returns {number} The render width or height.
 */
export function ConvertDisplaySizeToRenderSize(displaySize, upscaling)
{
  const renderSize = Math.trunc(Math.fround(displaySize) / Math.fround(upscaling)) >>> 0;
  const addition = displaySize % 2 !== renderSize % 2 ? 1 : 0;
  return renderSize + addition;
}

/**
 * Carbon: Tr2UpscalingAL::UpscalingInfo::UpscalingInfo (src/upscaling/Tr2UpscalingAL.cpp:72-87): no upscaling.
 *
 * @returns {object} A new info record with Carbon's defaults.
 */
export function CreateUpscalingInfo()
{
  return {
    displayWidth: 0,
    displayHeight: 0,
    renderWidth: 0,
    renderHeight: 0,
    technique: UpscalingTechnique.NONE,
    setting: UpscalingSetting.NATIVE,
    frameGeneration: false,
    temporal: false,
    hasSharpening: false,
    upscalingAmount: 1,
    jitterX: 0,
    jitterY: 0,
    mipLevelBias: 0
  };
}

/**
 * Carbon: Tr2UpscalingAL::UpscalingContextParams::operator== (src/upscaling/Tr2UpscalingAL.cpp:100-107). The render
 * context is not compared.
 *
 * @param {object} a Context params: displayWidth, displayHeight, sourceFormat, depthFormat, allowFramegen.
 * @param {object} b The other.
 * @returns {boolean} Whether they ask for the same context.
 */
export function UpscalingContextParamsEqual(a, b)
{
  return a.displayWidth === b.displayWidth && a.displayHeight === b.displayHeight && a.sourceFormat === b.sourceFormat
    && a.depthFormat === b.depthFormat && a.allowFramegen === b.allowFramegen;
}
