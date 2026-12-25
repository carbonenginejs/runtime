// FidelityFX CACAO v1.2's host code (ffx_cacao.cpp and ffx_cacao_defines.h, commit 0ddca95e) and the presets of its
// sample's Common.h, by way of Tr2SSAO.cpp, which builds them into PerformPass (THIRD-PARTY-NOTICES.md,
// "AMD FidelityFX CACAO").
//
// Modifications Copyright (c) 2021 Advanced Micro Devices, Inc. All Rights Reserved.
// Copyright (c) 2016, Intel Corporation
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, including without limitation
// the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
// permit persons to whom the Software is furnished to do so, subject to the following conditions:
// The above copyright notice and this permission notice shall be included in all copies or substantial portions of
// the Software.
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
// THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
// TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.
//
// The presets: AMD Sample sample code, Copyright(c) 2021 Advanced Micro Devices, Inc. All rights reserved., under the
// same permission notice.
//
// AMD's code computes in single precision; each float step here is rounded
// with Math.fround, which gives the same result for +, -, * and /.

import { mat4 } from "#math/mat4";
import { FFX_CACAO_Settings } from "./FFX_CACAO_Settings.js";

/** @typedef {import("./FFX_CACAO_BufferSizeInfo.js").FFX_CACAO_BufferSizeInfo} FFX_CACAO_BufferSizeInfo */
/** @typedef {import("./FFX_CACAO_Constants.js").FFX_CACAO_Constants} FFX_CACAO_Constants */

/** Single-precision rounding, the C++ `float` every step below computes in. */
const F = Math.fround;

/** FFX_CACAO_IDENTITY_MATRIX (ffx_cacao.cpp:41-46). */
const FFX_CACAO_IDENTITY_MATRIX = mat4.create();

/** ffx_cacao.cpp:40: the matrices are row major. */
const MATRIX_ROW_MAJOR_ORDER = 1;

/** The sub-pass order of the sampling pattern (ffx_cacao.cpp:247). */
const SUB_PASS_MAP = [ 0, 1, 4, 3, 2 ];

/**
 * The quality levels CACAO generates SSAO at (ffx_cacao.h:34-40).
 *
 * @enum {number}
 */
const FFX_CACAO_Quality = {
  FFX_CACAO_QUALITY_LOWEST: 0,
  FFX_CACAO_QUALITY_LOW: 1,
  FFX_CACAO_QUALITY_MEDIUM: 2,
  FFX_CACAO_QUALITY_HIGH: 3,
  FFX_CACAO_QUALITY_HIGHEST: 4
};

const Q = FFX_CACAO_Quality;

/**
 * FFX_CACAO_CLAMP (ffx_cacao.cpp:35-37), in floats.
 *
 * @param {number} value The value.
 * @param {number} lower The lower bound.
 * @param {number} upper The upper bound.
 * @returns {number} value clamped to [lower, upper].
 */
function FFX_CACAO_CLAMP(value, lower, upper)
{
  const max = value > lower ? value : lower;
  return max < upper ? max : upper;
}

/**
 * FidelityFX CACAO's host code as Carbon builds it into Tr2SSAO: AMD's three
 * functions under their own names, its kernels' thread-group edges and its
 * sample's presets. It holds no state and is not constructed.
 */
export class FfxCacao
{
  /** ffx_cacao_defines.h:29: the prepare kernels' thread-group edges. */
  static FFX_CACAO_PREPARE_DEPTHS_AND_MIPS_WIDTH = 8;

  /** ffx_cacao_defines.h:30. */
  static FFX_CACAO_PREPARE_DEPTHS_AND_MIPS_HEIGHT = 8;

  /** ffx_cacao_defines.h:32. */
  static FFX_CACAO_PREPARE_DEPTHS_WIDTH = 8;

  /** ffx_cacao_defines.h:33. */
  static FFX_CACAO_PREPARE_DEPTHS_HEIGHT = 8;

  /** ffx_cacao_defines.h:35. */
  static FFX_CACAO_PREPARE_DEPTHS_HALF_WIDTH = 8;

  /** ffx_cacao_defines.h:36. */
  static FFX_CACAO_PREPARE_DEPTHS_HALF_HEIGHT = 8;

  /** ffx_cacao_defines.h:38. */
  static FFX_CACAO_PREPARE_NORMALS_WIDTH = 8;

  /** ffx_cacao_defines.h:39. */
  static FFX_CACAO_PREPARE_NORMALS_HEIGHT = 8;

  /** ffx_cacao_defines.h:41. */
  static PREPARE_NORMALS_FROM_INPUT_NORMALS_WIDTH = 8;

  /** ffx_cacao_defines.h:42. */
  static PREPARE_NORMALS_FROM_INPUT_NORMALS_HEIGHT = 8;

  /** ffx_cacao_defines.h:47: the sparse generate kernel's edges. */
  static FFX_CACAO_GENERATE_SPARSE_WIDTH = 4;

  /** ffx_cacao_defines.h:48. */
  static FFX_CACAO_GENERATE_SPARSE_HEIGHT = 16;

  /** ffx_cacao_defines.h:50: the generate kernels' edges. */
  static FFX_CACAO_GENERATE_WIDTH = 8;

  /** ffx_cacao_defines.h:51. */
  static FFX_CACAO_GENERATE_HEIGHT = 8;

  /** ffx_cacao_defines.h:56: the importance map kernels' edges. */
  static IMPORTANCE_MAP_WIDTH = 8;

  /** ffx_cacao_defines.h:57. */
  static IMPORTANCE_MAP_HEIGHT = 8;

  /** ffx_cacao_defines.h:59. */
  static IMPORTANCE_MAP_A_WIDTH = 8;

  /** ffx_cacao_defines.h:60. */
  static IMPORTANCE_MAP_A_HEIGHT = 8;

  /** ffx_cacao_defines.h:62. */
  static IMPORTANCE_MAP_B_WIDTH = 8;

  /** ffx_cacao_defines.h:63. */
  static IMPORTANCE_MAP_B_HEIGHT = 8;

  /** ffx_cacao_defines.h:68: the edge-sensitive blur's edges. */
  static FFX_CACAO_BLUR_WIDTH = 16;

  /** ffx_cacao_defines.h:69. */
  static FFX_CACAO_BLUR_HEIGHT = 16;

  /** ffx_cacao_defines.h:74: the apply kernels' edges. */
  static FFX_CACAO_APPLY_WIDTH = 8;

  /** ffx_cacao_defines.h:75. */
  static FFX_CACAO_APPLY_HEIGHT = 8;

  /** ffx_cacao_defines.h:80: the bilateral upscale's edges. */
  static FFX_CACAO_BILATERAL_UPSCALE_WIDTH = 8;

  /** ffx_cacao_defines.h:81. */
  static FFX_CACAO_BILATERAL_UPSCALE_HEIGHT = 8;

  /** The quality levels CACAO generates SSAO at (ffx_cacao.h:34-40). */
  static FFX_CACAO_Quality = FFX_CACAO_Quality;

  /** FFX_CACAO_DEFAULT_SETTINGS (ffx_cacao.h:72-90): the settings' defaults. */
  static FFX_CACAO_DEFAULT_SETTINGS = new FFX_CACAO_Settings();

  /** FFX_CACAO_PRESET_NAMES (Common.h:30-42). */
  static FFX_CACAO_PRESET_NAMES = [
    "Native - Adaptive Quality",
    "Native - High Quality",
    "Native - Medium Quality",
    "Native - Low Quality",
    "Native - Lowest Quality",
    "Downsampled - Adaptive Quality",
    "Downsampled - High Quality",
    "Downsampled - Medium Quality",
    "Downsampled - Low Quality",
    "Downsampled - Lowest Quality",
    "Custom"
  ];

  /**
   * FFX_CACAO_PRESETS (Common.h:44-275): `{ useDownsampledSsao, settings }`,
   * native then downsampled, adaptive (highest) quality first.
   */
  static FFX_CACAO_PRESETS = [
    // Native - Adaptive Quality
    { useDownsampledSsao: false, settings: FFX_CACAO_Settings.create__Values([ 1.2, 1.0, 1.50, 0.98, 0.06, 20.0, 40.0, Q.FFX_CACAO_QUALITY_HIGHEST, 0.75, 2, 0.98, 0.0, 0.0, 0.5, false, 5.0, 0.1 ]) },
    // Native - High Quality
    { useDownsampledSsao: false, settings: FFX_CACAO_Settings.create__Values([ 1.2, 1.0, 1.50, 0.98, 0.06, 20.0, 40.0, Q.FFX_CACAO_QUALITY_HIGH, 0.75, 2, 0.98, 0.0, 0.0, 0.5, false, 5.0, 0.1 ]) },
    // Native - Medium Quality
    { useDownsampledSsao: false, settings: FFX_CACAO_Settings.create__Values([ 1.2, 1.0, 1.50, 0.98, 0.06, 20.0, 40.0, Q.FFX_CACAO_QUALITY_MEDIUM, 0.75, 2, 0.98, 0.0, 0.0, 0.5, false, 5.0, 0.1 ]) },
    // Native - Low Quality
    { useDownsampledSsao: false, settings: FFX_CACAO_Settings.create__Values([ 1.2, 1.0, 1.50, 0.98, 0.06, 20.0, 40.0, Q.FFX_CACAO_QUALITY_LOW, 0.75, 6, 0.98, 0.0, 0.0, 0.5, false, 5.0, 0.1 ]) },
    // Native - Lowest Quality
    { useDownsampledSsao: false, settings: FFX_CACAO_Settings.create__Values([ 1.2, 1.0, 1.50, 0.98, 0.06, 20.0, 40.0, Q.FFX_CACAO_QUALITY_LOWEST, 0.75, 6, 0.98, 0.0, 0.0, 0.5, false, 5.0, 0.1 ]) },
    // Downsampled - Highest Quality
    { useDownsampledSsao: true, settings: FFX_CACAO_Settings.create__Values([ 1.2, 1.0, 1.50, 0.98, 0.06, 20.0, 40.0, Q.FFX_CACAO_QUALITY_HIGHEST, 0.75, 2, 0.98, 0.0, 0.0, 0.5, false, 5.0, 0.1 ]) },
    // Downsampled - High Quality
    { useDownsampledSsao: true, settings: FFX_CACAO_Settings.create__Values([ 1.2, 1.0, 1.50, 0.98, 0.06, 20.0, 40.0, Q.FFX_CACAO_QUALITY_HIGH, 0.75, 2, 0.98, 0.0, 0.0, 0.5, false, 5.0, 0.1 ]) },
    // Downsampled - Medium Quality
    { useDownsampledSsao: true, settings: FFX_CACAO_Settings.create__Values([ 1.2, 1.0, 1.50, 0.98, 0.06, 20.0, 40.0, Q.FFX_CACAO_QUALITY_MEDIUM, 0.75, 3, 0.98, 0.0, 0.0, 0.5, false, 5.0, 0.2 ]) },
    // Downsampled - Low Quality
    { useDownsampledSsao: true, settings: FFX_CACAO_Settings.create__Values([ 1.2, 1.0, 1.50, 0.98, 0.06, 20.0, 40.0, Q.FFX_CACAO_QUALITY_LOW, 0.75, 6, 0.98, 0.0, 0.0, 0.5, false, 8.0, 0.8 ]) },
    // Downsampled - Lowest Quality
    { useDownsampledSsao: true, settings: FFX_CACAO_Settings.create__Values([ 1.2, 1.0, 1.50, 0.98, 0.06, 20.0, 40.0, Q.FFX_CACAO_QUALITY_LOWEST, 0.75, 6, 0.98, 0.0, 0.0, 0.5, false, 8.0, 0.8 ]) }
  ];

  /**
   * Fills the buffer sizes for a width x height input (ffx_cacao.cpp:48-104):
   * half-resolution SSAO, or quarter with downsampling.
   *
   * @implemented
   * @param {number} width Screen width.
   * @param {number} height Screen height.
   * @param {boolean} useDownsampledSsao Whether CACAO downsamples.
   * @param {FFX_CACAO_BufferSizeInfo} bsi Receives the sizes.
   */
  static FFX_CACAO_UpdateBufferSizeInfo(width, height, useDownsampledSsao, bsi)
  {
    const halfWidth = Math.floor((width + 1) / 2);
    const halfHeight = Math.floor((height + 1) / 2);
    const quarterWidth = Math.floor((halfWidth + 1) / 2);
    const quarterHeight = Math.floor((halfHeight + 1) / 2);
    const eighthWidth = Math.floor((quarterWidth + 1) / 2);
    const eighthHeight = Math.floor((quarterHeight + 1) / 2);

    const depthBufferWidth = width;
    const depthBufferHeight = height;
    const depthBufferHalfWidth = halfWidth;
    const depthBufferHalfHeight = halfHeight;
    const depthBufferQuarterWidth = quarterWidth;
    const depthBufferQuarterHeight = quarterHeight;

    const depthBufferXOffset = 0;
    const depthBufferYOffset = 0;
    const depthBufferHalfXOffset = 0;
    const depthBufferHalfYOffset = 0;
    const depthBufferQuarterXOffset = 0;
    const depthBufferQuarterYOffset = 0;

    bsi.inputOutputBufferWidth = width;
    bsi.inputOutputBufferHeight = height;
    bsi.depthBufferXOffset = depthBufferXOffset;
    bsi.depthBufferYOffset = depthBufferYOffset;
    bsi.depthBufferWidth = depthBufferWidth;
    bsi.depthBufferHeight = depthBufferHeight;

    if (useDownsampledSsao)
    {
      bsi.ssaoBufferWidth = quarterWidth;
      bsi.ssaoBufferHeight = quarterHeight;
      bsi.deinterleavedDepthBufferXOffset = depthBufferQuarterXOffset;
      bsi.deinterleavedDepthBufferYOffset = depthBufferQuarterYOffset;
      bsi.deinterleavedDepthBufferWidth = depthBufferQuarterWidth;
      bsi.deinterleavedDepthBufferHeight = depthBufferQuarterHeight;
      bsi.importanceMapWidth = eighthWidth;
      bsi.importanceMapHeight = eighthHeight;
      bsi.downsampledSsaoBufferWidth = halfWidth;
      bsi.downsampledSsaoBufferHeight = halfHeight;
    }
    else
    {
      bsi.ssaoBufferWidth = halfWidth;
      bsi.ssaoBufferHeight = halfHeight;
      bsi.deinterleavedDepthBufferXOffset = depthBufferHalfXOffset;
      bsi.deinterleavedDepthBufferYOffset = depthBufferHalfYOffset;
      bsi.deinterleavedDepthBufferWidth = depthBufferHalfWidth;
      bsi.deinterleavedDepthBufferHeight = depthBufferHalfHeight;
      bsi.importanceMapWidth = quarterWidth;
      bsi.importanceMapHeight = quarterHeight;
      bsi.downsampledSsaoBufferWidth = 1;
      bsi.downsampledSsaoBufferHeight = 1;
    }
  }

  /**
   * Fills CACAO's constants, all but the per-pass ones (ffx_cacao.cpp:106-230).
   *
   * @implemented
   * @param {FFX_CACAO_Constants} consts Receives the constants.
   * @param {FFX_CACAO_Settings} settings The settings.
   * @param {FFX_CACAO_BufferSizeInfo} bufferSizeInfo The buffer sizes.
   * @param {Float32Array} proj The frame's projection, elements[r][c] at [r * 4 + c].
   * @param {Float32Array} normalsToView World-to-view for normals, laid out as proj.
   */
  static FFX_CACAO_UpdateConstants(consts, settings, bufferSizeInfo, proj, normalsToView)
  {
    consts.BilateralSigmaSquared = settings.bilateralSigmaSquared;
    consts.BilateralSimilarityDistanceSigma = settings.bilateralSimilarityDistanceSigma;

    if (settings.generateNormals)
    {
      consts.NormalsWorldToViewspaceMatrix.set(FFX_CACAO_IDENTITY_MATRIX);
    }
    else
    {
      consts.NormalsWorldToViewspaceMatrix.set(normalsToView);
    }

    // used to get average load per pixel; 9.0 is there to compensate for only doing every 9th InterlockedAdd in PSPostprocessImportanceMapB for performance reasons
    consts.LoadCounterAvgDiv = F(9.0 / F(((bufferSizeInfo.importanceMapWidth * bufferSizeInfo.importanceMapHeight) >>> 0) * 255.0));

    const depthLinearizeMul = (MATRIX_ROW_MAJOR_ORDER) ? (-proj[14]) : (-proj[11]); // float depthLinearizeMul = ( clipFar * clipNear ) / ( clipFar - clipNear );
    let depthLinearizeAdd = (MATRIX_ROW_MAJOR_ORDER) ? (proj[10]) : (proj[10]); // float depthLinearizeAdd = clipFar / ( clipFar - clipNear );
    // correct the handedness issue. need to make sure this below is correct, but I think it is.
    if (depthLinearizeMul * depthLinearizeAdd < 0)
    {
      depthLinearizeAdd = -depthLinearizeAdd;
    }
    consts.DepthUnpackConsts[0] = depthLinearizeMul;
    consts.DepthUnpackConsts[1] = depthLinearizeAdd;

    const tanHalfFOVY = F(1.0 / proj[5]); // = tanf( drawContext.Camera.GetYFOV( ) * 0.5f );
    const tanHalfFOVX = F(1.0 / proj[0]); // = tanHalfFOVY * drawContext.Camera.GetAspect( );
    consts.CameraTanHalfFOV[0] = tanHalfFOVX;
    consts.CameraTanHalfFOV[1] = tanHalfFOVY;

    consts.NDCToViewMul[0] = consts.CameraTanHalfFOV[0] * 2.0;
    consts.NDCToViewMul[1] = consts.CameraTanHalfFOV[1] * -2.0;
    consts.NDCToViewAdd[0] = consts.CameraTanHalfFOV[0] * -1.0;
    consts.NDCToViewAdd[1] = consts.CameraTanHalfFOV[1] * 1.0;

    const ratio = F(F(bufferSizeInfo.inputOutputBufferWidth) / F(bufferSizeInfo.depthBufferWidth));
    const border = F(F(1.0 - ratio) / 2.0);
    for (let i = 0; i < 2; ++i)
    {
      consts.DepthBufferUVToViewMul[i] = consts.NDCToViewMul[i] / ratio;
      consts.DepthBufferUVToViewAdd[i] = consts.NDCToViewAdd[i] - F(F(consts.NDCToViewMul[i] * border) / ratio);
    }

    consts.EffectRadius = FFX_CACAO_CLAMP(F(settings.radius), 0.0, 100000.0);
    consts.EffectShadowStrength = FFX_CACAO_CLAMP(F(F(settings.shadowMultiplier) * F(4.3)), 0.0, 10.0);
    consts.EffectShadowPow = FFX_CACAO_CLAMP(F(settings.shadowPower), 0.0, 10.0);
    consts.EffectShadowClamp = FFX_CACAO_CLAMP(F(settings.shadowClamp), 0.0, 1.0);
    consts.EffectFadeOutMul = F(-1.0 / F(F(settings.fadeOutTo) - F(settings.fadeOutFrom)));
    consts.EffectFadeOutAdd = F(F(F(settings.fadeOutFrom) / F(F(settings.fadeOutTo) - F(settings.fadeOutFrom))) + 1.0);
    consts.EffectHorizonAngleThreshold = FFX_CACAO_CLAMP(F(settings.horizonAngleThreshold), 0.0, 1.0);

    // 1.2 seems to be around the best trade off - 1.0 means on-screen radius will stop/slow growing when the camera is at 1.0 distance, so, depending on FOV, basically filling up most of the screen
    // This setting is viewspace-dependent and not screen size dependent intentionally, so that when you change FOV the effect stays (relatively) similar.
    let effectSamplingRadiusNearLimit = F(F(settings.radius) * F(1.2));

    // if the depth precision is switched to 32bit float, this can be set to something closer to 1 (0.9999 is fine)
    consts.DepthPrecisionOffsetMod = 0.9992;

    // Special settings for lowest quality level - just nerf the effect a tiny bit
    if (settings.qualityLevel <= FFX_CACAO_Quality.FFX_CACAO_QUALITY_LOW)
    {
      //consts.EffectShadowStrength     *= 0.9f;
      effectSamplingRadiusNearLimit = F(effectSamplingRadiusNearLimit * F(1.50));

      if (settings.qualityLevel === FFX_CACAO_Quality.FFX_CACAO_QUALITY_LOWEST)
      {
        consts.EffectRadius = consts.EffectRadius * F(0.8);
      }
    }

    effectSamplingRadiusNearLimit = F(effectSamplingRadiusNearLimit / tanHalfFOVY); // to keep the effect same regardless of FOV

    consts.EffectSamplingRadiusNearLimitRec = F(1.0 / effectSamplingRadiusNearLimit);

    consts.AdaptiveSampleCountLimit = settings.adaptiveQualityLimit;

    consts.NegRecEffectRadius = F(-1.0 / consts.EffectRadius);

    consts.InvSharpness = FFX_CACAO_CLAMP(F(1.0 - F(settings.sharpness)), 0.0, 1.0);

    consts.DetailAOStrength = settings.detailShadowStrength;

    // set buffer size constants.
    consts.SSAOBufferDimensions[0] = bufferSizeInfo.ssaoBufferWidth;
    consts.SSAOBufferDimensions[1] = bufferSizeInfo.ssaoBufferHeight;
    consts.SSAOBufferInverseDimensions[0] = F(1.0 / F(bufferSizeInfo.ssaoBufferWidth));
    consts.SSAOBufferInverseDimensions[1] = F(1.0 / F(bufferSizeInfo.ssaoBufferHeight));

    consts.DepthBufferDimensions[0] = bufferSizeInfo.depthBufferWidth;
    consts.DepthBufferDimensions[1] = bufferSizeInfo.depthBufferHeight;
    consts.DepthBufferInverseDimensions[0] = F(1.0 / F(bufferSizeInfo.depthBufferWidth));
    consts.DepthBufferInverseDimensions[1] = F(1.0 / F(bufferSizeInfo.depthBufferHeight));

    consts.DepthBufferOffset[0] = bufferSizeInfo.depthBufferXOffset;
    consts.DepthBufferOffset[1] = bufferSizeInfo.depthBufferYOffset;

    consts.InputOutputBufferDimensions[0] = bufferSizeInfo.inputOutputBufferWidth;
    consts.InputOutputBufferDimensions[1] = bufferSizeInfo.inputOutputBufferHeight;
    consts.InputOutputBufferInverseDimensions[0] = F(1.0 / F(bufferSizeInfo.inputOutputBufferWidth));
    consts.InputOutputBufferInverseDimensions[1] = F(1.0 / F(bufferSizeInfo.inputOutputBufferHeight));

    consts.ImportanceMapDimensions[0] = bufferSizeInfo.importanceMapWidth;
    consts.ImportanceMapDimensions[1] = bufferSizeInfo.importanceMapHeight;
    consts.ImportanceMapInverseDimensions[0] = F(1.0 / F(bufferSizeInfo.importanceMapWidth));
    consts.ImportanceMapInverseDimensions[1] = F(1.0 / F(bufferSizeInfo.importanceMapHeight));

    consts.DeinterleavedDepthBufferDimensions[0] = bufferSizeInfo.deinterleavedDepthBufferWidth;
    consts.DeinterleavedDepthBufferDimensions[1] = bufferSizeInfo.deinterleavedDepthBufferHeight;
    consts.DeinterleavedDepthBufferInverseDimensions[0] = F(1.0 / F(bufferSizeInfo.deinterleavedDepthBufferWidth));
    consts.DeinterleavedDepthBufferInverseDimensions[1] = F(1.0 / F(bufferSizeInfo.deinterleavedDepthBufferHeight));

    consts.DeinterleavedDepthBufferOffset[0] = bufferSizeInfo.deinterleavedDepthBufferXOffset;
    consts.DeinterleavedDepthBufferOffset[1] = bufferSizeInfo.deinterleavedDepthBufferYOffset;
    consts.DeinterleavedDepthBufferNormalisedOffset[0] = F(F(bufferSizeInfo.deinterleavedDepthBufferXOffset) / F(bufferSizeInfo.deinterleavedDepthBufferWidth));
    consts.DeinterleavedDepthBufferNormalisedOffset[1] = F(F(bufferSizeInfo.deinterleavedDepthBufferYOffset) / F(bufferSizeInfo.deinterleavedDepthBufferHeight));

    if (!settings.generateNormals)
    {
      consts.NormalsUnpackMul = 2.0; // inputs->NormalsUnpackMul;
      consts.NormalsUnpackAdd = -1.0; // inputs->NormalsUnpackAdd;
    }
    else
    {
      consts.NormalsUnpackMul = 2.0;
      consts.NormalsUnpackAdd = -1.0;
    }
  }

  /**
   * Fills one pass's constants (ffx_cacao.cpp:232-263): its full-resolution UV
   * offset, its index and its five rotated, scaled sampling patterns.
   *
   * @adapted JS has no single-precision cos/sin; Math.cos and Math.sin rounded by fround can differ from the CRT's cosf and sinf by one ulp
   * @param {FFX_CACAO_Constants} consts Receives the pass's constants.
   * @param {FFX_CACAO_Settings} settings The settings.
   * @param {FFX_CACAO_BufferSizeInfo} bufferSizeInfo The buffer sizes.
   * @param {number} pass The pass, 0 to 3.
   */
  static FFX_CACAO_UpdatePerPassConstants(consts, settings, bufferSizeInfo, pass)
  {
    consts.PerPassFullResUVOffset[0] = F(F(pass % 2) / F(bufferSizeInfo.ssaoBufferWidth));
    consts.PerPassFullResUVOffset[1] = F(F(Math.trunc(pass / 2)) / F(bufferSizeInfo.ssaoBufferHeight));

    consts.PassIndex = pass;

    const subPassCount = 5;
    for (let subPass = 0; subPass < subPassCount; subPass++)
    {
      const a = pass;
      const b = SUB_PASS_MAP[subPass];

      const angle0 = F(F(F(F(a) + F(F(b) / F(subPassCount))) * F(3.1415926535897932384626433832795)) * 0.5);

      const ca = F(Math.cos(angle0));
      const sa = F(Math.sin(angle0));

      const scale = F(1.0 + F(F(F(a) - 1.5 + F(F(F(b) - F(F(subPassCount - 1.0) * 0.5)) / F(subPassCount))) * F(0.07)));

      consts.PatternRotScaleMatrices[subPass][0] = scale * ca;
      consts.PatternRotScaleMatrices[subPass][1] = scale * -sa;
      consts.PatternRotScaleMatrices[subPass][2] = -scale * sa;
      consts.PatternRotScaleMatrices[subPass][3] = -scale * ca;
    }
  }
}
