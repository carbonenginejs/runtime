// FidelityFX CACAO v1.2's constant-buffer struct (ffx_cacao.h, commit 0ddca95e), by way of Tr2SSAO.cpp, which
// builds FidelityFX CACAO into PerformPass (THIRD-PARTY-NOTICES.md, "AMD FidelityFX CACAO").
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
 * CACAO's constant buffer (ffx_cacao.h:95-154), its fields at their byte
 * offsets in one 384-byte block, so a fill is the buffer's bytes. Arrays are
 * views into the block; scalars read and write their slot, so a float field
 * holds a float and an int field an int, as the struct's do.
 */
export class FFX_CACAO_Constants
{
  /** The struct's bytes. */
  bytes = new Uint8Array(FFX_CACAO_Constants.SIZE);

  /** The block as floats. */
  _f32 = new Float32Array(this.bytes.buffer);

  /** The block as ints, for PassIndex and DepthBufferOffset. */
  _i32 = new Int32Array(this.bytes.buffer);

  /** float DepthUnpackConsts[2], at byte 0. */
  DepthUnpackConsts = this._f32.subarray(0, 2);

  /** float CameraTanHalfFOV[2], at byte 8. */
  CameraTanHalfFOV = this._f32.subarray(2, 4);

  /** float NDCToViewMul[2], at byte 16. */
  NDCToViewMul = this._f32.subarray(4, 6);

  /** float NDCToViewAdd[2], at byte 24. */
  NDCToViewAdd = this._f32.subarray(6, 8);

  /** float DepthBufferUVToViewMul[2], at byte 32. */
  DepthBufferUVToViewMul = this._f32.subarray(8, 10);

  /** float DepthBufferUVToViewAdd[2], at byte 40. */
  DepthBufferUVToViewAdd = this._f32.subarray(10, 12);

  /** float PatternRotScaleMatrices[5][4], at byte 112: one view per sub-pass. */
  PatternRotScaleMatrices = [
    this._f32.subarray(28, 32),
    this._f32.subarray(32, 36),
    this._f32.subarray(36, 40),
    this._f32.subarray(40, 44),
    this._f32.subarray(44, 48)
  ];

  /** float SSAOBufferDimensions[2], at byte 208. */
  SSAOBufferDimensions = this._f32.subarray(52, 54);

  /** float SSAOBufferInverseDimensions[2], at byte 216. */
  SSAOBufferInverseDimensions = this._f32.subarray(54, 56);

  /** float DepthBufferDimensions[2], at byte 224. */
  DepthBufferDimensions = this._f32.subarray(56, 58);

  /** float DepthBufferInverseDimensions[2], at byte 232. */
  DepthBufferInverseDimensions = this._f32.subarray(58, 60);

  /** int DepthBufferOffset[2], at byte 240. */
  DepthBufferOffset = this._i32.subarray(60, 62);

  /** float PerPassFullResUVOffset[2], at byte 248. */
  PerPassFullResUVOffset = this._f32.subarray(62, 64);

  /** float InputOutputBufferDimensions[2], at byte 256. */
  InputOutputBufferDimensions = this._f32.subarray(64, 66);

  /** float InputOutputBufferInverseDimensions[2], at byte 264. */
  InputOutputBufferInverseDimensions = this._f32.subarray(66, 68);

  /** float ImportanceMapDimensions[2], at byte 272. */
  ImportanceMapDimensions = this._f32.subarray(68, 70);

  /** float ImportanceMapInverseDimensions[2], at byte 280. */
  ImportanceMapInverseDimensions = this._f32.subarray(70, 72);

  /** float DeinterleavedDepthBufferDimensions[2], at byte 288. */
  DeinterleavedDepthBufferDimensions = this._f32.subarray(72, 74);

  /** float DeinterleavedDepthBufferInverseDimensions[2], at byte 296. */
  DeinterleavedDepthBufferInverseDimensions = this._f32.subarray(74, 76);

  /** float DeinterleavedDepthBufferOffset[2], at byte 304. */
  DeinterleavedDepthBufferOffset = this._f32.subarray(76, 78);

  /** float DeinterleavedDepthBufferNormalisedOffset[2], at byte 312. */
  DeinterleavedDepthBufferNormalisedOffset = this._f32.subarray(78, 80);

  /** FFX_CACAO_Matrix4x4 NormalsWorldToViewspaceMatrix, at byte 320: elements[r][c] at [r * 4 + c]. */
  NormalsWorldToViewspaceMatrix = this._f32.subarray(80, 96);

  /**
   * float EffectRadius, at byte 48.
   *
   * @returns {number} The field.
   */
  get EffectRadius()
  {
    return this._f32[12];
  }

  /**
   * float EffectRadius, at byte 48.
   *
   * @param {number} value The field.
   */
  set EffectRadius(value)
  {
    this._f32[12] = value;
  }

  /**
   * float EffectShadowStrength, at byte 52.
   *
   * @returns {number} The field.
   */
  get EffectShadowStrength()
  {
    return this._f32[13];
  }

  /**
   * float EffectShadowStrength, at byte 52.
   *
   * @param {number} value The field.
   */
  set EffectShadowStrength(value)
  {
    this._f32[13] = value;
  }

  /**
   * float EffectShadowPow, at byte 56.
   *
   * @returns {number} The field.
   */
  get EffectShadowPow()
  {
    return this._f32[14];
  }

  /**
   * float EffectShadowPow, at byte 56.
   *
   * @param {number} value The field.
   */
  set EffectShadowPow(value)
  {
    this._f32[14] = value;
  }

  /**
   * float EffectShadowClamp, at byte 60.
   *
   * @returns {number} The field.
   */
  get EffectShadowClamp()
  {
    return this._f32[15];
  }

  /**
   * float EffectShadowClamp, at byte 60.
   *
   * @param {number} value The field.
   */
  set EffectShadowClamp(value)
  {
    this._f32[15] = value;
  }

  /**
   * float EffectFadeOutMul, at byte 64.
   *
   * @returns {number} The field.
   */
  get EffectFadeOutMul()
  {
    return this._f32[16];
  }

  /**
   * float EffectFadeOutMul, at byte 64.
   *
   * @param {number} value The field.
   */
  set EffectFadeOutMul(value)
  {
    this._f32[16] = value;
  }

  /**
   * float EffectFadeOutAdd, at byte 68.
   *
   * @returns {number} The field.
   */
  get EffectFadeOutAdd()
  {
    return this._f32[17];
  }

  /**
   * float EffectFadeOutAdd, at byte 68.
   *
   * @param {number} value The field.
   */
  set EffectFadeOutAdd(value)
  {
    this._f32[17] = value;
  }

  /**
   * float EffectHorizonAngleThreshold, at byte 72.
   *
   * @returns {number} The field.
   */
  get EffectHorizonAngleThreshold()
  {
    return this._f32[18];
  }

  /**
   * float EffectHorizonAngleThreshold, at byte 72.
   *
   * @param {number} value The field.
   */
  set EffectHorizonAngleThreshold(value)
  {
    this._f32[18] = value;
  }

  /**
   * float EffectSamplingRadiusNearLimitRec, at byte 76.
   *
   * @returns {number} The field.
   */
  get EffectSamplingRadiusNearLimitRec()
  {
    return this._f32[19];
  }

  /**
   * float EffectSamplingRadiusNearLimitRec, at byte 76.
   *
   * @param {number} value The field.
   */
  set EffectSamplingRadiusNearLimitRec(value)
  {
    this._f32[19] = value;
  }

  /**
   * float DepthPrecisionOffsetMod, at byte 80.
   *
   * @returns {number} The field.
   */
  get DepthPrecisionOffsetMod()
  {
    return this._f32[20];
  }

  /**
   * float DepthPrecisionOffsetMod, at byte 80.
   *
   * @param {number} value The field.
   */
  set DepthPrecisionOffsetMod(value)
  {
    this._f32[20] = value;
  }

  /**
   * float NegRecEffectRadius, at byte 84.
   *
   * @returns {number} The field.
   */
  get NegRecEffectRadius()
  {
    return this._f32[21];
  }

  /**
   * float NegRecEffectRadius, at byte 84.
   *
   * @param {number} value The field.
   */
  set NegRecEffectRadius(value)
  {
    this._f32[21] = value;
  }

  /**
   * float LoadCounterAvgDiv, at byte 88.
   *
   * @returns {number} The field.
   */
  get LoadCounterAvgDiv()
  {
    return this._f32[22];
  }

  /**
   * float LoadCounterAvgDiv, at byte 88.
   *
   * @param {number} value The field.
   */
  set LoadCounterAvgDiv(value)
  {
    this._f32[22] = value;
  }

  /**
   * float AdaptiveSampleCountLimit, at byte 92.
   *
   * @returns {number} The field.
   */
  get AdaptiveSampleCountLimit()
  {
    return this._f32[23];
  }

  /**
   * float AdaptiveSampleCountLimit, at byte 92.
   *
   * @param {number} value The field.
   */
  set AdaptiveSampleCountLimit(value)
  {
    this._f32[23] = value;
  }

  /**
   * float InvSharpness, at byte 96.
   *
   * @returns {number} The field.
   */
  get InvSharpness()
  {
    return this._f32[24];
  }

  /**
   * float InvSharpness, at byte 96.
   *
   * @param {number} value The field.
   */
  set InvSharpness(value)
  {
    this._f32[24] = value;
  }

  /**
   * int PassIndex, at byte 100.
   *
   * @returns {number} The field.
   */
  get PassIndex()
  {
    return this._i32[25];
  }

  /**
   * int PassIndex, at byte 100.
   *
   * @param {number} value The field.
   */
  set PassIndex(value)
  {
    this._i32[25] = value;
  }

  /**
   * float BilateralSigmaSquared, at byte 104.
   *
   * @returns {number} The field.
   */
  get BilateralSigmaSquared()
  {
    return this._f32[26];
  }

  /**
   * float BilateralSigmaSquared, at byte 104.
   *
   * @param {number} value The field.
   */
  set BilateralSigmaSquared(value)
  {
    this._f32[26] = value;
  }

  /**
   * float BilateralSimilarityDistanceSigma, at byte 108.
   *
   * @returns {number} The field.
   */
  get BilateralSimilarityDistanceSigma()
  {
    return this._f32[27];
  }

  /**
   * float BilateralSimilarityDistanceSigma, at byte 108.
   *
   * @param {number} value The field.
   */
  set BilateralSimilarityDistanceSigma(value)
  {
    this._f32[27] = value;
  }

  /**
   * float NormalsUnpackMul, at byte 192.
   *
   * @returns {number} The field.
   */
  get NormalsUnpackMul()
  {
    return this._f32[48];
  }

  /**
   * float NormalsUnpackMul, at byte 192.
   *
   * @param {number} value The field.
   */
  set NormalsUnpackMul(value)
  {
    this._f32[48] = value;
  }

  /**
   * float NormalsUnpackAdd, at byte 196.
   *
   * @returns {number} The field.
   */
  get NormalsUnpackAdd()
  {
    return this._f32[49];
  }

  /**
   * float NormalsUnpackAdd, at byte 196.
   *
   * @param {number} value The field.
   */
  set NormalsUnpackAdd(value)
  {
    this._f32[49] = value;
  }

  /**
   * float DetailAOStrength, at byte 200.
   *
   * @returns {number} The field.
   */
  get DetailAOStrength()
  {
    return this._f32[50];
  }

  /**
   * float DetailAOStrength, at byte 200.
   *
   * @param {number} value The field.
   */
  set DetailAOStrength(value)
  {
    this._f32[50] = value;
  }

  /**
   * float Dummy0, at byte 204.
   *
   * @returns {number} The field.
   */
  get Dummy0()
  {
    return this._f32[51];
  }

  /**
   * float Dummy0, at byte 204.
   *
   * @param {number} value The field.
   */
  set Dummy0(value)
  {
    this._f32[51] = value;
  }

  /**
   * The struct assignment `*this = *other`.
   *
   * @param {FFX_CACAO_Constants} other The constants to copy.
   * @returns {FFX_CACAO_Constants} this
   */
  Copy(other)
  {
    this.bytes.set(other.bytes);
    return this;
  }

  /** sizeof( FFX_CACAO_Constants ): 96 four-byte fields. */
  static SIZE = 384;

}
