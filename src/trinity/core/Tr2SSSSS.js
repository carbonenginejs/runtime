// Source: trinity/trinity/Tr2SSSSS.h
// Source: trinity/trinity/Tr2SSSSS.cpp
// Source: trinity/trinity/Tr2SSSSS_Blue.cpp
//
// Copyright (C) 2012 Jorge Jimenez (jorge@iryoku.com)
// Copyright (C) 2012 Diego Gutierrez (diegog@unizar.es)
// All rights reserved.
//
// Redistribution and use in source and binary forms, with or without
// modification, are permitted provided that the following conditions are met:
//
//    1. Redistributions of source code must retain the above copyright notice,
//       this list of conditions and the following disclaimer.
//
//    2. Redistributions in binary form must reproduce the following disclaimer
//       in the documentation and/or other materials provided with the
//       distribution:
//
//       "Uses Separable SSS. Copyright (C) 2012 by Jorge Jimenez and Diego
//        Gutierrez."
//
// THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS ``AS
// IS'' AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO,
// THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR
// PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL COPYRIGHT HOLDERS OR CONTRIBUTORS
// BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
// CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
// SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
// INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
// CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
// ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
// POSSIBILITY OF SUCH DAMAGE.
//
// The views and conclusions contained in the software and documentation are
// those of the authors and should not be interpreted as representing official
// policies, either expressed or implied, of the copyright holders.
import { IRoot } from "#exposure/IRoot";
import { exposure as be } from "#be";
import { meta, type } from "#schema";
import { vec2 } from "#math/vec2";
import { vec4 } from "#math/vec4";
import { PixelFormat, Tr2GpuUsage } from "#consts/render-context";
import { RenderingMode } from "#consts/graphics";
import { Tr2Renderer } from "./Tr2Renderer.js";
import { Tr2RenderContextBase } from "./context/Tr2RenderContextBase.js";
import { Tr2GpuStructuredBuffer } from "./device/Tr2GpuStructuredBuffer.js";
import { Tr2Effect } from "../shader/Tr2Effect.js";

/** The technique a material draws its separable specular with, and that marks it for the pass (cpp:76). */
const SSSSS = "SSSSS";

/** Tr2SSSSS::MAX_BLUR_KERNALS (Tr2SSSSS.h:21): the kernel entries the front scatter buffer holds. */
const MAX_BLUR_KERNALS = 25;

/** The kernel's sample count (cpp:191); Carbon notes it will become a quality setting. */
const N_SAMPLES = 17;

/** The skin profile's falloff per channel (cpp:28): big falloffs widen the profile. */
const FALLOFF = [ 1.0, 0.37, 0.3 ];

/**
 * Screen-space subsurface scattering. Each frame the materials with an SSSSS technique draw their separable specular
 * into a target of its own; the opaque colour is then blurred horizontally into the scene colour and vertically back
 * into the opaque copy by a 17-tap skin profile, and the specular is recombined on top. The profile's kernel is built
 * from the front scatter colour and uploaded to a structured buffer the blur reads.
 *
 * Carbon: Tr2SSSSS (trinity/trinity/Tr2SSSSS.h:17-48)
 */
@be.define({
  name: "Tr2SSSSS",
  // Tr2SSSSS.h:17-18: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2SSSSS_Blue.cpp:10-24, in Carbon's order.
  members: [
    [ be.ATTR, "enabled", be.READWRITE ],
    [ be.ATTR, "subSurfaceScatteringWidth", be.READWRITE ],
    [ be.ATTR, "subSurfaceFrontScatterColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "hasSSSSSInScene", be.READ ]
  ]
})
export class Tr2SSSSS extends IRoot
{

  /** m_enabled (bool) [READWRITE] */
  @type.boolean
  @meta.ui({
    group: "Settings"
  })
  enabled = true;

  /** m_hasSSSSSInScene (bool) [READ]: whether this frame's opaque batches hold an SSSSS technique. */
  @type.boolean
  hasSSSSSInScene = true;

  /** m_subSurfaceFrontScatterColor (Color) [READWRITE, PERSIST]: the scene's front scatter colour, the kernel's strength per channel. */
  @type.color
  @meta.ui({
    group: "Settings"
  })
  subSurfaceFrontScatterColor = vec4.fromValues(1, 1, 1, 1);

  /** m_subSurfaceScatteringWidth (float) [READWRITE]: the blur's sample radius. */
  @type.float32
  @meta.ui({
    group: "Settings"
  })
  subSurfaceScatteringWidth = 0.1277;

  /**
   * m_screenSpaceSubSurfaceScatteringEffect (Tr2EffectPtr, Tr2SSSSS.h:42): the blur, made on first use.
   *
   * @carbon
   */
  @type.object.ref("Tr2Effect")
  _screenSpaceSubSurfaceScatteringEffect = null;

  /**
   * m_specularRecombineEffect (Tr2EffectPtr, Tr2SSSSS.h:43): the recombine, made on first use.
   *
   * @carbon
   */
  @type.object.ref("Tr2Effect")
  _specularRecombineEffect = null;

  /**
   * m_subSurfaceFrontScatterColorBuffer (Tr2GpuStructuredBufferPtr, Tr2SSSSS.h:45): the kernel the blur reads.
   *
   * @carbon
   */
  @type.object.ref("Tr2GpuStructuredBuffer")
  _subSurfaceFrontScatterColorBuffer = null;

  /**
   * Runs the pass when an SSSSS technique is in the opaque batches: the separable specular into a pooled
   * R16G16B16A16_FLOAT target, the blur in x from the opaque copy into the scene colour, the blur in y back into the
   * opaque copy, then the specular recombined over it.
   *
   * @implemented
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @param {object} batches The scene's primary opaque accumulator.
   * @param {object} colorMap The scene colour.
   * @param {object} opaqueColorMap The opaque colour copy.
   * @param {object} depthMap The scene depth.
   * @param {Tr2GpuResourcePool} gpuResourcePool The frame's pool.
   * @returns {void}
   * Carbon: Tr2SSSSS::SetupScreenSpaceSubSurfaceScattering (trinity/trinity/Tr2SSSSS.cpp:66-185).
   * @carbon
   */
  SetupScreenSpaceSubSurfaceScattering(renderContext, batches, colorMap, opaqueColorMap, depthMap, gpuResourcePool)
  {
    if (!this.enabled)
    {
      return;
    }

    this.hasSSSSSInScene = Tr2RenderContextBase.TechniqueInBatch(batches.GetGdprBatches(), SSSSS) || Tr2RenderContextBase.TechniqueInBatch(batches.GetBatches(), SSSSS);
    if (!this.hasSSSSSInScene)
    {
      return;
    }

    const esm = renderContext.GetEffectStateManager();
    const seprableSpecularColorMap = gpuResourcePool.GetTempTexture__WidthHeight("SeprableSpecularColorMap", colorMap.GetWidth(), colorMap.GetHeight(),
      PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT, Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE);
    const specular = seprableSpecularColorMap.Get();

    // Update RT
    esm.PushViewport();
    esm.PushRenderTarget__TextureAL(specular);
    esm.UpdateRenderTargetViewport(specular.GetWidth(), specular.GetHeight());
    renderContext.Clear({ clearColor: true, color: 0 });

    esm.ApplyStandardStates(RenderingMode.RM_OPAQUE);
    renderContext.RenderBatches(batches, SSSSS);

    // Reset render target back to OG
    esm.PopRenderTarget();
    esm.PopViewport();

    // Setup the blur effect as well as the buffers required for the blur
    if (this._screenSpaceSubSurfaceScatteringEffect === null)
    {
      this._subSurfaceFrontScatterColorBuffer = new Tr2GpuStructuredBuffer();

      // Currently we only have once instance of the front scatter data, this can be scaled in the future if needed
      this._subSurfaceFrontScatterColorBuffer.Create(1, MAX_BLUR_KERNALS * 16, Tr2GpuStructuredBuffer.CreationFlag.CPU_WRITABLE, renderContext);
      this._subSurfaceFrontScatterColorBuffer.SetName("SubSurface Front Scatter Color Buffer");

      this._screenSpaceSubSurfaceScatteringEffect = new Tr2Effect();
      this._screenSpaceSubSurfaceScatteringEffect.SetEffectPathName("res:/Graphics/Effect/Managed/Space/SpaceObject/V5/PBR/Global/SSSSSBlur.fx");
      this._screenSpaceSubSurfaceScatteringEffect.SetParameter__GpuBuffer("SubSurfaceFrontScatterColorBuffer", this._subSurfaceFrontScatterColorBuffer);
    }

    // Generate from the incoming data defined via blue the blur kernal
    this.UpdateSubSurfaceFrontScatterData(renderContext);

    const blur = this._screenSpaceSubSurfaceScatteringEffect;

    // 1: Blur X
    blur.SetParameter("SSSWidth", this.subSurfaceScatteringWidth);
    blur.SetParameter__Vector2("SSSDirection", Tr2SSSSS._directionX);
    blur.SetParameter__TextureAL("BlitCurrent", opaqueColorMap);
    blur.SetParameter__TextureAL("DepthMap", depthMap);
    blur.SetParameter__TextureAL("SeprableSpecularMap", specular);
    Tr2Renderer.drawScreenQuad(renderContext, blur);

    // 2: Blur Y
    esm.PushViewport();
    esm.PushRenderTarget__TextureAL(opaqueColorMap);
    esm.UpdateRenderTargetViewport(opaqueColorMap.GetWidth(), opaqueColorMap.GetHeight());

    blur.SetParameter("SSSWidth", this.subSurfaceScatteringWidth);
    blur.SetParameter__Vector2("SSSDirection", Tr2SSSSS._directionY);
    blur.SetParameter__TextureAL("BlitCurrent", colorMap);
    blur.SetParameter__TextureAL("DepthMap", depthMap);
    blur.SetParameter__TextureAL("SeprableSpecularMap", specular);
    Tr2Renderer.drawScreenQuad(renderContext, blur);

    esm.PopRenderTarget();
    esm.PopViewport();

    blur.SetParameter__TextureAL("BlitCurrent", null);
    blur.SetParameter__TextureAL("DepthMap", null);
    blur.SetParameter__TextureAL("SeprableSpecularMap", null);

    // 3: Specular Recombine after blur
    if (this._specularRecombineEffect === null)
    {
      this._specularRecombineEffect = new Tr2Effect();
      this._specularRecombineEffect.StartUpdate();
      this._specularRecombineEffect.SetEffectPathName("res:/Graphics/Effect/Managed/Space/SpaceObject/V5/PBR/Global/SSSSSRecombine.fx");
      this._specularRecombineEffect.EndUpdate();
    }

    this._specularRecombineEffect.SetParameter__TextureAL("BlitCurrent", opaqueColorMap);
    this._specularRecombineEffect.SetParameter__TextureAL("SeprableSpecularMap", specular);
    Tr2Renderer.drawScreenQuad(renderContext, this._specularRecombineEffect);
    this._specularRecombineEffect.SetParameter__TextureAL("SeprableSpecularMap", null);

    // The pooled target goes back as Carbon's handle does at the end of its scope.
    gpuResourcePool.Free(seprableSpecularColorMap);
  }

  /**
   * Builds the 17-tap front scatter kernel and uploads it: offsets spread by a squared falloff over two units, weights
   * from the skin profile times each tap's area, the centre tap moved first, the weights normalized, then scaled
   * per channel by the front scatter colour, the centre tap towards one.
   *
   * Carbon: Tr2SSSSS::UpdateSubSurfaceFrontScatterData (trinity/trinity/Tr2SSSSS.cpp:187-267).
   *
   * @adapted the kernel is computed in doubles and rounded once on upload, where Carbon computes in float.
   * @param {Tr2RenderContext} renderContext The context to map the buffer on.
   * @returns {void}
   * @carbon
   * @see Jimenez et al. 2015, Separable Subsurface Scattering (REFERENCES.md)
   */
  UpdateSubSurfaceFrontScatterData(renderContext)
  {
    // FUTUREWORK this will be exposed via a "quality" setting
    // Update front scattering kernal
    const kernel = Array.from({ length: N_SAMPLES }, () => [ 0, 0, 0, 0 ]);

    const RANGE = N_SAMPLES > 20 ? 3.0 : 2.0;
    const EXPONENT = 2.0;

    // Calculate the offsets
    const step = 2.0 * RANGE / (N_SAMPLES - 1);
    for (let i = 0; i < N_SAMPLES; i++)
    {
      const o = -RANGE + i * step;
      const sign = o < 0.0 ? -1.0 : 1.0;
      kernel[i][3] = RANGE * sign * Math.abs(Math.pow(o, EXPONENT)) / Math.pow(RANGE, EXPONENT);
    }

    // Calculate the weights
    for (let i = 0; i < N_SAMPLES; i++)
    {
      const w0 = i > 0 ? Math.abs(kernel[i][3] - kernel[i - 1][3]) : 0.0;
      const w1 = i < N_SAMPLES - 1 ? Math.abs(kernel[i][3] - kernel[i + 1][3]) : 0.0;
      const area = (w0 + w1) / 2.0;
      const t = Tr2SSSSS._profile(kernel[i][3]);
      kernel[i][0] = t[0] * area;
      kernel[i][1] = t[1] * area;
      kernel[i][2] = t[2] * area;
    }

    // We want the offset 0.0 to come first
    const t = kernel[N_SAMPLES >> 1];
    for (let i = N_SAMPLES >> 1; i > 0; i--)
    {
      kernel[i] = kernel[i - 1];
    }
    kernel[0] = t;

    // Calculate the sum of the weights, we will need to normalize them below
    const sum = [ 0.0, 0.0, 0.0 ];
    for (let i = 0; i < N_SAMPLES; i++)
    {
      sum[0] += kernel[i][0];
      sum[1] += kernel[i][1];
      sum[2] += kernel[i][2];
    }

    // Normalize the weights
    for (let i = 0; i < N_SAMPLES; i++)
    {
      kernel[i][0] /= sum[0];
      kernel[i][1] /= sum[1];
      kernel[i][2] /= sum[2];
    }

    // Tweak them using the desired strength. The first one is
    //     lerp(1.0, kernel[0].rgb, strength)
    kernel[0][0] = (1.0 - this.subSurfaceFrontScatterColor[0]) * 1.0 + this.subSurfaceFrontScatterColor[0] * kernel[0][0];
    kernel[0][1] = (1.0 - this.subSurfaceFrontScatterColor[1]) * 1.0 + this.subSurfaceFrontScatterColor[1] * kernel[0][1];
    kernel[0][2] = (1.0 - this.subSurfaceFrontScatterColor[2]) * 1.0 + this.subSurfaceFrontScatterColor[2] * kernel[0][2];

    // The others
    //     lerp(0.0, kernel[0].rgb, m_subSurfaceFrontScatterColor)
    for (let i = 1; i < N_SAMPLES; i++)
    {
      kernel[i][0] *= this.subSurfaceFrontScatterColor[0];
      kernel[i][1] *= this.subSurfaceFrontScatterColor[1];
      kernel[i][2] *= this.subSurfaceFrontScatterColor[2];
    }

    // Update the kernal data for the gpu to consume
    const buffer = this._subSurfaceFrontScatterColorBuffer.GetGpuBuffer(0);
    const { data } = buffer.MapForWriting(renderContext);
    const floats = new Float32Array(data.buffer, data.byteOffset, MAX_BLUR_KERNALS * 4); // alloc: float view of the mapping.
    // Bug (Tr2SSSSS.cpp:266; Carbon known defect CE-238): copies 25 entries from the 17-entry kernel, reading 8 past
    // the array's end into the last 8 slots. What it reads there is undefined and cannot be reproduced; here they are zeros.
    floats.fill(0);
    for (let i = 0; i < N_SAMPLES; i++) floats.set(kernel[i], i * 4);
    buffer.UnmapForWriting(renderContext);
  }

  /**
   * The skin profile at an offset: the red channel of d'Eon's profile used for all three channels, scaled per channel
   * by the falloff, without its directly bounced first gaussian.
   *
   * Carbon: profile, anonymous namespace (trinity/trinity/Tr2SSSSS.cpp:39-55).
   *
   * @adapted computed in doubles, where Carbon computes in float.
   * @param {number} r The offset.
   * @returns {number[]} The three channel values.
   * @carbon
   * @see d'Eon and Luebke 2007, Advanced Techniques for Realistic Real-Time Skin Rendering (REFERENCES.md)
   */
  static _profile(r)
  {
    const result = [ 0, 0, 0 ];
    const terms = [ [ 0.0484, 0.100 ], [ 0.187, 0.118 ], [ 0.567, 0.113 ], [ 1.99, 0.358 ], [ 7.41, 0.078 ] ];
    for (let i = 0; i < terms.length; i++)
    {
      const term = terms[i], variance = term[0], weight = term[1];
      const g = Tr2SSSSS._gaussian(variance, r);
      result[0] += g[0] * weight;
      result[1] += g[1] * weight;
      result[2] += g[2] * weight;
    }
    return result;
  }

  /**
   * One gaussian of the profile per channel, its width scaled by the falloff. 3.14 is Carbon's constant, not pi.
   *
   * Carbon: gaussian, anonymous namespace (trinity/trinity/Tr2SSSSS.cpp:21-37).
   *
   * @adapted computed in doubles, where Carbon computes in float.
   * @param {number} variance The gaussian's variance.
   * @param {number} r The offset.
   * @returns {number[]} The three channel values.
   * @carbon
   */
  static _gaussian(variance, r)
  {
    const g = [ 0, 0, 0 ];
    for (let i = 0; i < 3; i++)
    {
      const rr = r / (0.001 + FALLOFF[i]);
      g[i] = Math.exp((-(rr * rr)) / (2.0 * variance)) / (2.0 * 3.14 * variance);
    }
    return g;
  }

  /** Vector2( 1.0f, 0.0f ) (cpp:134). */
  static _directionX = vec2.fromValues(1, 0);

  /** Vector2( 0.0f, 1.0f ) (cpp:153). */
  static _directionY = vec2.fromValues(0, 1);

}
