// FidelityFX CACAO v1.2's buffer-size struct (ffx_cacao.h, commit 0ddca95e), by way of Tr2SSAO.cpp, which builds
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

/** The sizes of each of CACAO's buffers (ffx_cacao.h:159-183). */
export class FFX_CACAO_BufferSizeInfo
{
  /** The input and output width. */
  inputOutputBufferWidth = 0;

  /** The input and output height. */
  inputOutputBufferHeight = 0;

  /** Each SSAO pass's width. */
  ssaoBufferWidth = 0;

  /** Each SSAO pass's height. */
  ssaoBufferHeight = 0;

  /** The depth buffer's x offset. */
  depthBufferXOffset = 0;

  /** The depth buffer's y offset. */
  depthBufferYOffset = 0;

  /** The depth buffer's width. */
  depthBufferWidth = 0;

  /** The depth buffer's height. */
  depthBufferHeight = 0;

  /** The deinterleaved depth's x offset. */
  deinterleavedDepthBufferXOffset = 0;

  /** The deinterleaved depth's y offset. */
  deinterleavedDepthBufferYOffset = 0;

  /** Each deinterleaved depth pass's width. */
  deinterleavedDepthBufferWidth = 0;

  /** Each deinterleaved depth pass's height. */
  deinterleavedDepthBufferHeight = 0;

  /** The importance map's width. */
  importanceMapWidth = 0;

  /** The importance map's height. */
  importanceMapHeight = 0;

  /** The downsampled SSAO's width, 1 at native resolution. */
  downsampledSsaoBufferWidth = 0;

  /** The downsampled SSAO's height, 1 at native resolution. */
  downsampledSsaoBufferHeight = 0;

}
