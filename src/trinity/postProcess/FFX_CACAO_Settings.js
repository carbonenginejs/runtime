// FidelityFX CACAO v1.2's settings struct (ffx_cacao.h, commit 0ddca95e), by way of Tr2SSAO.cpp, which builds
// FidelityFX CACAO into PerformPass (THIRD-PARTY-NOTICES.md, "AMD FidelityFX CACAO").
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

/**
 * CACAO's settings (ffx_cacao.h:52-70), defaulting to
 * FFX_CACAO_DEFAULT_SETTINGS (ffx_cacao.h:72-90).
 */
export class FFX_CACAO_Settings
{
  /** World (view) space size of the occlusion sphere. */
  radius = 1.2;

  /** Effect strength linear multiplier. */
  shadowMultiplier = 1.0;

  /** Effect strength pow modifier. */
  shadowPower = 1.50;

  /** Effect max limit, applied after the multiplier but before the blur. */
  shadowClamp = 0.98;

  /** Limits self-shadowing. */
  horizonAngleThreshold = 0.06;

  /** Distance to start fading out the effect. */
  fadeOutFrom = 50.0;

  /** Distance at which the effect is faded out. */
  fadeOutTo = 300.0;

  /** An FFX_CACAO_Quality value (FfxCacao.FFX_CACAO_Quality); 4 is FFX_CACAO_QUALITY_HIGHEST. */
  qualityLevel = 4;

  /** Adaptive quality limit, for FFX_CACAO_QUALITY_HIGHEST only. */
  adaptiveQualityLimit = 0.45;

  /** Number of edge-sensitive smart blur passes, 0 to 8. */
  blurPassCount = 2;

  /** How much to bleed over edges; 1: not at all, 0: ignore edges. */
  sharpness = 0.98;

  /** Rotates the sampling kernel, for temporal supersampling. */
  temporalSupersamplingAngleOffset = 0.0;

  /** Scales the sampling kernel, for temporal supersampling. */
  temporalSupersamplingRadiusOffset = 0.0;

  /** High-resolution detail AO from neighbouring depth pixels. */
  detailShadowStrength = 0.5;

  /** Whether CACAO reconstructs normals from depth; required with no normal buffer. */
  generateNormals = false;

  /** Sigma squared of the bilateral upsampler's gaussian term. */
  bilateralSigmaSquared = 5.0;

  /** Sigma squared of the bilateral upsampler's similarity weighting. */
  bilateralSimilarityDistanceSigma = 0.01;

  /**
   * The struct assignment `*this = *other`.
   *
   * @param {FFX_CACAO_Settings} other The settings to copy.
   * @returns {FFX_CACAO_Settings} this
   */
  Copy(other)
  {
    this.radius = other.radius;
    this.shadowMultiplier = other.shadowMultiplier;
    this.shadowPower = other.shadowPower;
    this.shadowClamp = other.shadowClamp;
    this.horizonAngleThreshold = other.horizonAngleThreshold;
    this.fadeOutFrom = other.fadeOutFrom;
    this.fadeOutTo = other.fadeOutTo;
    this.qualityLevel = other.qualityLevel;
    this.adaptiveQualityLimit = other.adaptiveQualityLimit;
    this.blurPassCount = other.blurPassCount;
    this.sharpness = other.sharpness;
    this.temporalSupersamplingAngleOffset = other.temporalSupersamplingAngleOffset;
    this.temporalSupersamplingRadiusOffset = other.temporalSupersamplingRadiusOffset;
    this.detailShadowStrength = other.detailShadowStrength;
    this.generateNormals = other.generateNormals;
    this.bilateralSigmaSquared = other.bilateralSigmaSquared;
    this.bilateralSimilarityDistanceSigma = other.bilateralSimilarityDistanceSigma;
    return this;
  }

  /**
   * Builds settings from each field's value, in the struct's order, as the
   * presets' initializers list them (Common.h:44-275).
   *
   * @param {Array<number|boolean>} values The seventeen values.
   * @returns {FFX_CACAO_Settings} The settings.
   */
  static create__Values(values)
  {
    const settings = new FFX_CACAO_Settings();

    settings.radius = values[0];
    settings.shadowMultiplier = values[1];
    settings.shadowPower = values[2];
    settings.shadowClamp = values[3];
    settings.horizonAngleThreshold = values[4];
    settings.fadeOutFrom = values[5];
    settings.fadeOutTo = values[6];
    settings.qualityLevel = values[7];
    settings.adaptiveQualityLimit = values[8];
    settings.blurPassCount = values[9];
    settings.sharpness = values[10];
    settings.temporalSupersamplingAngleOffset = values[11];
    settings.temporalSupersamplingRadiusOffset = values[12];
    settings.detailShadowStrength = values[13];
    settings.generateNormals = values[14];
    settings.bilateralSigmaSquared = values[15];
    settings.bilateralSimilarityDistanceSigma = values[16];
    return settings;
  }
}
