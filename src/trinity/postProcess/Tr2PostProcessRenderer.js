import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/PostProcess/Tr2PostProcessRenderer.h
// Source: trinity/trinity/PostProcess/Tr2PostProcessRenderer.cpp
// Source: trinity/trinity/PostProcess/Tr2PostProcessRenderer_Blue.cpp
//
// The post-process chain Carbon runs between the scene and the back buffer.
// Carbon's anonymous-namespace helpers (DrawInto, TEMP_PARAM,
// GetUavCompatibleFormat, the Tonemapping:: appliers) are statics here.
//
// PASSES NOT PORTED YET throw by name from their own method, and each runs
// only when the scene's Tr2PostProcess2 enables that effect, so a scene
// without them runs the chain end to end: copy, sharpening, tonemapping.
import * as CcpLog from "#logging";
import { meta, type } from "#schema";
import { BloomDebugMode, Quality } from "../generated/postProcess/enums.js";
import { blue } from "#blue";
import { num } from "#math/num";
import { Succeeded, Tr2ColorAttachment, Tr2BufferDescriptionAL, Tr2ConstantBufferAL, Tr2SubresourceData } from "#trinityal";
import { BeClasses } from "#exposure/registry";
import {
  INVALID_UPSCALING_CONTEXT_ID,
  PixelFormat,
  ShaderType,
  Tr2CpuUsage,
  Tr2GpuUsage,
  Tr2LoadAction,
  Tr2StoreAction,
  UpscalingTechnique,
  UpscalingResult,
  DispatchRequirements,
  CjsDofLayerPass
} from "#consts/render-context";
import { RenderingMode } from "#consts/graphics";
import { PostProcessEffectPaths } from "#consts/effectPaths";
import { Tr2Effect } from "../shader/Tr2Effect.js";
import { TriTextureParameter } from "../shader/parameter/TriTextureParameter.js";
import { TriDebugFont, TriDebugFontStyle } from "../core/TriDebugTextRenderer.js";
import { Tr2Renderer } from "../core/Tr2Renderer.js";
import { GPU_REGION, GPU_REGION_END } from "../core/Tr2GpuProfilerZone.js";
import { Tr2VariableStore } from "../core/variable/Tr2VariableStore.js";
import { EveSpaceScene } from "../eve/scene/EveSpaceScene.js";
import { mat4 } from "#math/mat4";
import { CcpTime } from "#blue/CcpTime";
import { Tr2PPTonemappingEffect } from "./effect/Tr2PPTonemappingEffect.js";
import { Tr2PPTaaEffect } from "./effect/Tr2PPTaaEffect.js";
import { BlurContext } from "./BlurContext.js";
import { GaussianData } from "./GaussianData.js";
import { Tr2PPBloomEffect } from "./effect/Tr2PPBloomEffect.js";
import { Tr2PPGenericEffect } from "./effect/Tr2PPGenericEffect.js";
/** @import { GenericEffectInstance } from "./effect/GenericEffectInstance.js" */
import { Tr2RenderUtils } from "../core/Tr2RenderUtils.js";
import { vec2 } from "#math/vec2";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import "./effect/Tr2PPEffect.js";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../global/statistics/trinityTelemetryCategory.js";

/** `RENDER_TARGET` in Carbon's anonymous namespace (cpp:150). */
const RENDER_TARGET = Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE;

/** Carbon's file-scope s_lastUpscalingResult (cpp:37): the last upscaling dispatch result, so a failure is logged once. */
let lastUpscalingResult = UpscalingResult.OK;

/** RenderUpscaling's scratch: the inverse projection and the inverse reprojection. */
const UPSCALING_INVERSE_PROJECTION = mat4.create();
const UPSCALING_INVERSE_REPROJECTION = mat4.create();

/** `MAX_LUTS` (Tr2PostProcessRenderer.h). */
const MAX_LUTS = 4;

/** The textures RenderTaa binds on its effect and lets go of afterwards. */
const TAA_TEXTURE_NAMES = [ "CurrentFrame", "CurrentFrameOpaque", "AccumulationBuffer", "CooldownMap", "VelocityMap" ];

/** Carbon's histogram tiling for dynamic exposure (cpp:33-35). */
const HISTOGRAM_TILE_SIZE_X = 16;
const HISTOGRAM_TILE_SIZE_Y = 16;
const NUM_TILES_PER_THREAD_GROUP = 256;

/** Carbon's thread-group edge for the CAS dispatch (cpp:865). */
const CAS_THREAD_GROUP_WORK_REGION_DIM = 16;

/** Builds one effect pointed at its path, with options set inside Start/EndUpdate. */
function effectAt(path, options = null)
{
  const effect = new Tr2Effect();

  if (!options)
  {
    effect.SetEffectPathName(path);
    return effect;
  }

  effect.StartUpdate();
  effect.SetEffectPathName(path);
  for (const [ option, value ] of Object.entries(options)) effect.SetOption(option, value);
  effect.EndUpdate();
  return effect;
}


/** GetJitter's TAA sampling pattern, in pixels (PostProcess/Tr2PostProcessRenderer.cpp:648-651). */
const JITTER_SAMPLING_PATTERNS = [
  [ 0.125, -0.375 ],
  [ -0.125, 0.375 ],
  [ 0.375, 0.125 ],
  [ -0.375, -0.125 ]
];

/**
 * Carbon's post-process renderer: the chain from the scene's colour buffer to
 * the back buffer, driven by the scene's combined Tr2PostProcess2.
 */
@be.define({
  name: "Tr2PostProcessRenderer",
  // Tr2PostProcessRenderer.h:104-105: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2PostProcessRenderer_Blue.cpp:24-48, in Carbon's order.
  members: [
    [ be.ATTR, "bloomHighPassFilter", be.READWRITE ],
    [ be.ATTR, "godrayEffect", be.READWRITE ],
    [ be.ATTR, "signalLossEffect", be.READWRITE ],
    [ be.ATTR, "tonemappingEffect", be.READWRITE ],
    [ be.ATTR, "dynamicExposureCreateHistogramShader", be.READWRITE ],
    [ be.ATTR, "dynamicExposureMergeHistogramShader", be.READWRITE ],
    [ be.ATTR, "dynamicExposureMeasureExposureShader", be.READWRITE ],
    [ be.ATTR, "fogColorEffect", be.READWRITE ],
    [ be.ATTR, "fogCompositeEffect", be.READWRITE ],
    [ be.ATTR, "taaEffect", be.READWRITE ],
    [ be.ATTR, "bloomDebugShader", be.READWRITE ],
    [ be.ATTR, "depthOfFieldCoCShader", be.READWRITE ],
    [ be.ATTR, "depthOfFieldBokehBlurShader", be.READWRITE ],
    [ be.ATTR, "depthOfFieldBokehFillShader", be.READWRITE ],
    [ be.ATTR, "dynamicExposureToTextureShader", be.READWRITE ],
    [ be.ATTR_CHOOSER, "quality", be.READWRITE | be.ENUM | be.NOTIFY, "trinity.PostProcess.Quality" ],
    [ be.ATTR_CHOOSER, "bloomDebugMode", be.READWRITE | be.NOTIFY | be.ENUM, "trinity.Tr2PostProcessRenderer.BloomDebugMode" ],
    [ be.ATTR, "useNewBloom", be.READWRITE | be.NOTIFY ]
  ]
})
export class Tr2PostProcessRenderer extends IRoot
{
  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/PostProcess/Tr2PostProcessRenderer_Blue.cpp:47); chooser BloomDebugChooser (trinity/trinity/PostProcess/Tr2PostProcessRenderer_Blue.cpp:9). */
  @type.int32
  @type.enum("trinity.Tr2PostProcessRenderer.BloomDebugMode")
  @meta.ui({
    group: "Debug"
  })
  bloomDebugMode = BloomDebugMode.BLOOM_DEBUG_NONE;

  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/PostProcess/Tr2PostProcessRenderer_Blue.cpp:46); chooser PostProcessQualityChooser (trinity/trinity/PostProcess/Effects/Tr2PPEffect_Blue.cpp:7). */
  @type.int32
  @type.enum("trinity.PostProcess.Quality")
  quality = Quality.HIGH;

  // THE EFFECTS CARBON'S CONSTRUCTOR CREATES (cpp:537-635), in its order.

  /** m_tonemappingEffect (Tr2EffectPtr) [READWRITE] */
  @type.object.ref("Tr2Effect")
  tonemappingEffect = effectAt(PostProcessEffectPaths.ToneMapping);

  /** m_lastFrameTime (Be::Time): the frame time of the last upscaling dispatch. */
  _lastFrameTime = 0;

  /** @carbon */
  _reactiveMaskEffect = effectAt(PostProcessEffectPaths.ReactiveMask);

  /** @carbon */
  _transparencyMaskEffect = effectAt(PostProcessEffectPaths.TransparencyMask);

  /** m_bloomHighPassFilter (Tr2EffectPtr) [READWRITE] */
  @type.object.ref("Tr2Effect")
  bloomHighPassFilter = effectAt(PostProcessEffectPaths.HighPassFilter);

  /** @carbon */
  _downSamplerLuminancePreserve = effectAt(PostProcessEffectPaths.Downsample, { LUNINANCE_PRESERVE: "LUNINANCE_PRESERVE_ON" });

  /** @carbon */
  _downSampler = effectAt(PostProcessEffectPaths.Downsample, { LUNINANCE_PRESERVE: "LUNINANCE_PRESERVE_OFF" });

  /** @carbon */
  _upsamplerHorizontal = effectAt(PostProcessEffectPaths.Upsample);

  /** @carbon */
  _upsamplerVertical = effectAt(PostProcessEffectPaths.Upsample, { UPSAMPLING_STEP: "UPSAMPLING_STEP_SECOND" });

  /** m_dynamicExposureToTextureShader (Tr2EffectPtr) [READWRITE] */
  @type.object.ref("Tr2Effect")
  dynamicExposureToTextureShader = effectAt(PostProcessEffectPaths.ExposureToTexture);

  /** m_dynamicExposureCreateHistogramShader (Tr2EffectPtr) [READWRITE] */
  @type.object.ref("Tr2Effect")
  dynamicExposureCreateHistogramShader = effectAt(PostProcessEffectPaths.CreateHistograms);

  /** m_dynamicExposureMergeHistogramShader (Tr2EffectPtr) [READWRITE] */
  @type.object.ref("Tr2Effect")
  dynamicExposureMergeHistogramShader = effectAt(PostProcessEffectPaths.MergeHistograms);

  /** m_dynamicExposureMeasureExposureShader (Tr2EffectPtr) [READWRITE] */
  @type.object.ref("Tr2Effect")
  dynamicExposureMeasureExposureShader = effectAt(PostProcessEffectPaths.MeasureExposure);

  /** @carbon */
  _fidelityFxCasShader = effectAt(PostProcessEffectPaths.CAS);

  /** @carbon */
  _downsampleDepthEffect = effectAt(PostProcessEffectPaths.DownsampleDepth);

  /** m_fogColorEffect (Tr2EffectPtr) [READWRITE] */
  @type.object.ref("Tr2Effect")
  fogColorEffect = effectAt(PostProcessEffectPaths.EnvironmentFogColor);

  /** m_fogCompositeEffect (Tr2EffectPtr) [READWRITE] */
  @type.object.ref("Tr2Effect")
  fogCompositeEffect = effectAt(PostProcessEffectPaths.EnvironmentFogComposit);

  /** m_depthOfFieldBokehBlurShader (Tr2EffectPtr) [READWRITE] */
  @type.object.ref("Tr2Effect")
  depthOfFieldBokehBlurShader = effectAt(PostProcessEffectPaths.Bokeh, { BOKEH_PIXEL_METHOD: "BOKEH_PIXEL_AVERAGE" });

  /** m_depthOfFieldBokehFillShader (Tr2EffectPtr) [READWRITE] */
  @type.object.ref("Tr2Effect")
  depthOfFieldBokehFillShader = effectAt(PostProcessEffectPaths.Bokeh, { BOKEH_PIXEL_METHOD: "BOKEH_PIXEL_MAX" });

  /** @carbon */
  _depthOfFieldBokehTAAShader = effectAt(PostProcessEffectPaths.BokehTAA);

  /** m_depthOfFieldCoCShader (Tr2EffectPtr) [READWRITE] */
  @type.object.ref("Tr2Effect")
  depthOfFieldCoCShader = effectAt(PostProcessEffectPaths.CircleOfConfusion);

  /** m_godrayEffect (Tr2EffectPtr) [READWRITE] */
  @type.object.ref("Tr2Effect")
  godrayEffect = effectAt(PostProcessEffectPaths.Godrays);

  /** m_signalLossEffect (Tr2EffectPtr) [READWRITE] */
  @type.object.ref("Tr2Effect")
  signalLossEffect = effectAt(PostProcessEffectPaths.SignalLoss);

  /** @carbon */
  _grainShader = Tr2PostProcessRenderer._createGrainShader();

  /** m_taaEffect (Tr2EffectPtr) [READWRITE] */
  @type.object.ref("Tr2Effect")
  taaEffect = effectAt(PostProcessEffectPaths.TAA);

  /** m_taaCopyEffect (Tr2EffectPtr) @carbon */
  _taaCopyEffect = effectAt(PostProcessEffectPaths.TAACopy);

  /** Created on first use by RenderBloomDebug (cpp:1115-1144). */
  @type.object.ref("Tr2Effect")
  bloomDebugShader = null;

  /**
   * Created while the exposure debug is on (cpp:1256-1260), dropped when off.
   *
   * @carbon
   */
  _dynamicExposureDebugShader = null;

  /** m_useNewBloom, from the newBloom setting at construction (cpp:525). */
  @type.boolean
  useNewBloom = Tr2PostProcessRenderer.newBloom;

  /**
   * Selects Carbon HEAD's sharpening (2276880b, cpp:681, 805-848, 876-899):
   * CAS at the post process's `sharpeningStrength`, after tonemapping and off
   * at 0, with the tonemap dither off while it sharpens. Off, the chain is
   * v7.0.1's, which this port follows: CAS at a fixed intensity of 0 on the HDR
   * image before tonemapping (cpp:790, 875).
   *
   * An option between the two Carbon versions, which carry no switch; HEAD's at strength 1 is much closer to the in-game crop. On by default, as HEAD's sharpening is, at the post process's own strength, Carbon's default 0.5.
   */
  useSharpeningStrength = true;

  /**
   * The depth-of-field layers the space render driver drew this frame, each
   * `{ colour, depth, mask }` pool handles (mask null for a layer that is
   * its own coverage), or null. Set by SetDepthOfFieldLayers, consumed by
   * RenderDepthOfFieldLayers.
   *
   * Separate depth lets the blur use each layer's own coverage instead of opaque depth.
   */
  _depthOfFieldLayers = null;

  /**
   * m_blurEffects: the horizontal/vertical Blur.fx pair per BlurContext hash (cpp:897-931).
   *
   * @carbon
   */
  _blurEffects = new Map();

  /**
   * m_bloomConstantBuffer (h:166), by value: invalid until FillAndSetConstants sizes it.
   *
   * @carbon
   */
  _bloomConstantBuffer = new Tr2ConstantBufferAL();

  /**
   * Final owner teardown releases effect member values and the bloom constants.
   *
   * Carbon: ~Tr2PostProcessRenderer, implicit: m_bloomConstantBuffer and the effect members (trinity/trinity/PostProcess/Tr2PostProcessRenderer.h:161-255).
   * @adapted Preserves explicit deduplicated effect and constant-buffer release in place of native member destruction.
   */
  _Destructor()
  {
    const effects = new Set([ this.tonemappingEffect, this._reactiveMaskEffect, this._transparencyMaskEffect, this.bloomHighPassFilter, this._downSamplerLuminancePreserve, this._downSampler, this._upsamplerHorizontal, this._upsamplerVertical, this.dynamicExposureToTextureShader, this.dynamicExposureCreateHistogramShader, this.dynamicExposureMergeHistogramShader, this.dynamicExposureMeasureExposureShader, this._fidelityFxCasShader, this._downsampleDepthEffect, this.fogColorEffect, this.fogCompositeEffect, this.depthOfFieldBokehBlurShader, this.depthOfFieldBokehFillShader, this._depthOfFieldBokehTAAShader, this.depthOfFieldCoCShader, this.godrayEffect, this.signalLossEffect, this.taaEffect, this._taaCopyEffect, this._grainShader, this.bloomDebugShader, this._dynamicExposureDebugShader ]);
    for (const pair of this._blurEffects.values()) for (const effect of pair) effects.add(effect);
    for (const effect of effects) if (effect) effect.Destruct();
    this._blurEffects.clear();
    this._bloomConstantBuffer.Destroy();
  }

  /** @carbon */
  _taaFrameCounter = 0;

  /** @carbon */
  _bokehFrameCounter = 0;

  /** Ours: the bokeh effect descriptions whose colour sampler `_FixBokehColourSampler` has fixed. */
  _bokehSamplerFixed = new WeakSet();

  /**
   * Returns the active Carbon post-process quality.
   *
   * @implemented
   * @returns {number} The quality: a Quality value.
   * @carbon
   */
  GetPostProcessingQuality()
  {
    return this.quality;
  }

  /**
   * Selects the active Carbon post-process quality.
   *
   * @implemented
   * @param {number} quality The quality: a Quality value.
   * @carbon
   */
  SetPostProcessingQuality(quality)
  {
    this.quality = quality;
  }

  /**
   * Runs the post-process chain from the scene's colour buffer into
   * `destination` (cpp:659-903). Every step Carbon gates on an effect of the
   * scene's post process is gated the same way.
   *
   * @adapted Carbon reaches the blitter through the static Tr2Renderer; ours
   *   is an instance, so the renderer is passed in, as for Tr2Denoiser. Carbon's
   *   pool handles release themselves when overwritten or out of scope; here
   *   each is freed explicitly at the same point. The upscaling query goes to
   *   the render context's AL, which Carbon's Tr2RenderContext inherits.
   * @param {object} destination The back buffer or target texture.
   * @param {GpuResourceHandle} sourceBuffer The scene colour, owned from here on.
   * @param {GpuResourceHandle|null} depthMap The scene depth.
   * @param {GpuResourceHandle|null} velocity The velocity map, if rendered.
   * @param {GpuResourceHandle|null} opaqueColor The opaque colour copy, if rendered.
   * @param {EveSpaceScene} scene The scene whose post process drives the chain.
   * @param {object|null} upscalingContext The upscaling context, if any.
   * @param {Tr2GpuResourcePool} gpuResourcePool The frame's pool.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {Tr2Renderer} renderer The renderer owning the blitter.
   * @returns {void}
   * Carbon declaration: Tr2PostProcessRenderer::Execute (trinity/trinity/PostProcess/Tr2PostProcessRenderer.h:124).
   * @carbon
   */
  Execute(destination, sourceBuffer, depthMap, velocity, opaqueColor, scene, upscalingContext, gpuResourcePool, renderContext, renderer)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2PostProcessRenderer::Execute");
    try
    {
      if (!sourceBuffer || !sourceBuffer.IsValid())
      {
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "%s", "Tr2PostProcessRenderer::Execute: Source buffer is invalid!");
        return;
      }

      const release = handle => Tr2PostProcessRenderer._release(gpuResourcePool, handle);
      const source = sourceBuffer.Get();
      const renderSize = { width: source.GetWidth(), height: source.GetHeight() };
      let displaySize = renderSize;

      GPU_REGION(renderContext, "Post-processing");

      const postProcess = scene.GetPostProcess();
      const esm = renderContext.GetEffectStateManager();
      const al = renderContext.GetRenderContextAL();
      const destinationFormat = Tr2PostProcessRenderer.destinationFormatOf(destination, al);

      esm.ApplyStandardStates(RenderingMode.RM_FULLSCREEN);
      esm.PushRenderTarget__Current();
      esm.PushDepthStencilBuffer__TextureAL(null);

      const upscalingInfo = al.GetUpscalingInfo(upscalingContext ? upscalingContext.GetID() : INVALID_UPSCALING_CONTEXT_ID);
      const upscalingEnabled = upscalingInfo.technique !== UpscalingTechnique.NONE;
      // Adapted: CAS is a compute pass writing a UAV, so a backend without compute skips it.
      const sharpeningRequired = !upscalingInfo.hasSharpening && al.GetCaps().SUPPORTS_COMPUTE !== false;
      // Carbon HEAD (2276880b, cpp:681): sharpening after tonemapping, by the
      // post process's strength and off at 0. Only under useSharpeningStrength.
      const sharpenAfterTonemapping = this.useSharpeningStrength && (postProcess ? sharpeningRequired && postProcess.sharpeningStrength > 0 : false);

      if (upscalingEnabled) displaySize = { width: upscalingInfo.displayWidth, height: upscalingInfo.displayHeight };

      // HEAD (cpp:687-691): CAS writes the final result, so it must take a UAV,
      // in the destination's UAV-compatible format. Adapted: WGSL fixes one
      // storage format per binding, and CAS's untyped float4 OutputTexture
      // translates as rgba16float (lowerBindingLayout.js, STORAGE_TEXTURE_FORMAT),
      // which v7.0.1's HDR pass needs; an 8-bit target here fails the bind group
      // and the dispatch is dropped. So the result is that float format, and is
      // drawn to the destination as Carbon's is.
      let output = sharpenAfterTonemapping
        ? gpuResourcePool.GetTempTexture__Size("Final Result", displaySize, PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT, RENDER_TARGET | Tr2GpuUsage.UNORDERED_ACCESS)
        : gpuResourcePool.GetTempTexture__Size("Final Result", displaySize, destinationFormat, RENDER_TARGET);

      // Always copy (cpp:691-693).
      let nonMsaaSource = gpuResourcePool.GetTempTexture__Size("Pre-upscaling Composite", renderSize, source.GetFormat(), RENDER_TARGET);
      source.Resolve(nonMsaaSource.Get(), renderContext);

      let dynamicExposure = null;
      let histogramBuffer = null;
      let upscaledSource = null;
      let bloomTexture = null;
      let exposure = null;

      try
      {
        if (postProcess)
        {
          const fog = postProcess.GetFogIfAvailable(this.quality);
          if (fog) this.RenderFog(nonMsaaSource.Get(), source, gpuResourcePool, renderContext, fog, renderer);
        }
        sourceBuffer = release(sourceBuffer);

        if (postProcess)
        {
          const godrays = postProcess.GetGodRaysIfAvailable(this.quality);
          if (godrays) this.RenderGodRays(nonMsaaSource.Get(), Tr2PostProcessRenderer._textureOf(depthMap), gpuResourcePool, renderContext, godrays, renderer);

          // After fog and god rays (cpp:724).
          const generic = this.RenderGenericEffects(postProcess.genericEffects.effects[Tr2PPGenericEffect.ExecutionSlot.BEFORE_UPSCALING], nonMsaaSource, gpuResourcePool, renderContext, renderer);
          if (generic !== nonMsaaSource)
          {
            release(nonMsaaSource);
            nonMsaaSource = generic;
          }

          const dof = postProcess.GetDepthOfFieldIfAvailable(this.quality);
          if (dof)
          {
            const temporal = upscalingInfo.temporal || postProcess.GetTaaIfAvailable(this.quality) !== null;
            const bokehFrame = this._bokehFrameCounter;
            this.RenderDepthOfField(nonMsaaSource.Get(), gpuResourcePool, renderContext, dof, temporal, upscalingInfo.upscalingAmount, renderer);
            // Ours: the transparent and additive layers, after the opaque DoF.
            if (this._depthOfFieldLayers) this.RenderDepthOfFieldLayers(nonMsaaSource.Get(), gpuResourcePool, renderContext, dof, temporal, upscalingInfo.upscalingAmount, renderer, bokehFrame);
          }

          dynamicExposure = postProcess.GetDynamicExposureIfAvailable(this.quality);
          const taa = postProcess.GetTaaIfAvailable(this.quality);

          if (taa && !upscalingInfo.temporal)
          {
            this.RenderTaa(nonMsaaSource.Get(), Tr2PostProcessRenderer._textureOf(velocity), Tr2PostProcessRenderer._textureOf(opaqueColor), gpuResourcePool, renderContext, taa, dynamicExposure, renderer);
            if (!upscalingContext)
            {
              velocity = release(velocity);
              opaqueColor = release(opaqueColor);
            }
          }
          else
          {
            this._taaFrameCounter = 0;
          }

          if (dynamicExposure)
          {
            histogramBuffer = this.RenderDynamicExposure(nonMsaaSource.Get(), gpuResourcePool, renderContext, dynamicExposure);
            if (!dynamicExposure.debug) histogramBuffer = release(histogramBuffer);
          }
        }

        if (upscalingContext && upscalingInfo.temporal)
        {
          upscalingContext.SetHudLessTexture(output.Get());
          upscaledSource = this.RenderUpscaling(nonMsaaSource.Get(), Tr2PostProcessRenderer._textureOf(depthMap), Tr2PostProcessRenderer._textureOf(velocity), Tr2PostProcessRenderer._textureOf(opaqueColor), scene.GetReprojectionMatrix(), gpuResourcePool, renderContext, upscalingContext, dynamicExposure, renderer);
          nonMsaaSource = release(nonMsaaSource);
          depthMap = release(depthMap);
          velocity = release(velocity);
          opaqueColor = release(opaqueColor);
          scene.ApplyUpscalingToPerFrameData(displaySize.width, displaySize.height, renderContext);
        }
        else
        {
          upscaledSource = nonMsaaSource;
          nonMsaaSource = null;
          if (!upscalingContext)
          {
            depthMap = release(depthMap);
            velocity = release(velocity);
            opaqueColor = release(opaqueColor);
          }
        }

        // After dynamic exposure, since bloom can be exposure dependent (cpp:760).
        bloomTexture = this.GetBlackTexture(gpuResourcePool);
        if (postProcess)
        {
          const bloom = postProcess.GetBloomIfAvailable(this.quality);
          if (bloom)
          {
            release(bloomTexture);
            bloomTexture = this.RenderBloom(upscaledSource, gpuResourcePool, renderContext, bloom, dynamicExposure, renderer);
          }
        }

        // v7.0.1's pass on the HDR image; HEAD has none here.
        const sharpened = this.RenderSharpening(sharpeningRequired && !this.useSharpeningStrength, upscaledSource, gpuResourcePool, renderContext);
        if (sharpened !== upscaledSource)
        {
          release(upscaledSource);
          upscaledSource = sharpened;
        }

        // TEMP_PARAM (cpp:771-774): set now, reset to empty when Execute ends.
        exposure = this.GetExposureBuffer(gpuResourcePool);
        this.tonemappingEffect.SetParameter__TextureAL("BlitCurrent", bloomTexture.Get());
        this.tonemappingEffect.SetParameter__TextureAL("BlitOriginal", upscaledSource.Get());
        this.tonemappingEffect.SetParameter__BufferAL("Exposure", exposure.Get());
        this.tonemappingEffect.SetParameter__BufferAL("Histogram", Tr2PostProcessRenderer._textureOf(histogramBuffer));
        // HEAD (cpp:792): no tonemap dither while CAS sharpens the result.
        if (this.useSharpeningStrength) this.tonemappingEffect.SetParameter("DitherStrength", sharpenAfterTonemapping ? 0 : 1);

        const filmGrain = postProcess ? postProcess.GetFilmGrainIfAvailable(this.quality) : null;

        if (!upscalingInfo.temporal || filmGrain)
        {
          GPU_REGION(renderContext, "Tonemapping");
          if (upscalingContext && !upscalingInfo.temporal)
          {
            const tonemappedOutput = gpuResourcePool.GetTempTexture__Size("Tonemapping Result", renderSize, sharpenAfterTonemapping ? upscaledSource.Get().GetFormat() : destinationFormat, RENDER_TARGET);

            this.RenderTonemapping(tonemappedOutput.Get(), postProcess, renderContext, renderer);

            const upscaled = this.RenderUpscaling(tonemappedOutput.Get(), Tr2PostProcessRenderer._textureOf(depthMap), Tr2PostProcessRenderer._textureOf(velocity), Tr2PostProcessRenderer._textureOf(opaqueColor), scene.GetReprojectionMatrix(), gpuResourcePool, renderContext, upscalingContext, dynamicExposure, renderer);
            release(tonemappedOutput);
            // Kept for the effects after the tonemap (cpp:814-819).
            if (!postProcess || postProcess.genericEffects.effects[Tr2PPGenericEffect.ExecutionSlot.AFTER_TONEMAP].length === 0)
            {
              depthMap = release(depthMap);
              velocity = release(velocity);
              opaqueColor = release(opaqueColor);
            }
            scene.ApplyUpscalingToPerFrameData(displaySize.width, displaySize.height, renderContext);
            if (sharpenAfterTonemapping)
            {
              this.RenderSharpening__Strength(postProcess.sharpeningStrength, upscaled.Get(), output.Get(), renderContext);
              release(upscaled);
            }
            else
            {
              release(output);
              output = upscaled;
            }
          }
          else if (sharpenAfterTonemapping)
          {
            const tonemappedOutput = gpuResourcePool.GetTempTexture__Size("Tonemapping Result", displaySize, upscaledSource.Get().GetFormat(), RENDER_TARGET);
            this.RenderTonemapping(tonemappedOutput.Get(), postProcess, renderContext, renderer);
            this.RenderSharpening__Strength(postProcess.sharpeningStrength, tonemappedOutput.Get(), output.Get(), renderContext);
            release(tonemappedOutput);
          }
          else
          {
            this.RenderTonemapping(output.Get(), postProcess, renderContext, renderer);
          }

          if (postProcess)
          {
            const newOutput = this.RenderGenericEffects(postProcess.genericEffects.effects[Tr2PPGenericEffect.ExecutionSlot.AFTER_TONEMAP], output, gpuResourcePool, renderContext, renderer);
            if (newOutput !== output)
            {
              Tr2PostProcessRenderer.drawTextureInto(output.Get(), Tr2LoadAction.DONT_CARE, newOutput.Get(), renderContext, renderer);
              release(newOutput);
            }
          }

          esm.SetRenderTarget(0, destination);
          if (filmGrain)
          {
            this.RenderFilmGrain(output.Get(), renderContext, filmGrain, renderer);
          }
          else
          {
            Tr2Renderer.drawTexture(renderContext, output.Get());
          }
          GPU_REGION_END(renderContext);
        }
        else if (sharpenAfterTonemapping)
        {
          const tonemappedOutput = gpuResourcePool.GetTempTexture__Size("Tonemapping Result", displaySize, upscaledSource.Get().GetFormat(), RENDER_TARGET);
          this.RenderTonemapping(tonemappedOutput.Get(), postProcess, renderContext, renderer);
          this.RenderSharpening__Strength(postProcess.sharpeningStrength, tonemappedOutput.Get(), output.Get(), renderContext);
          release(tonemappedOutput);
          if (postProcess)
          {
            const newOutput = this.RenderGenericEffects(postProcess.genericEffects.effects[Tr2PPGenericEffect.ExecutionSlot.AFTER_TONEMAP], output, gpuResourcePool, renderContext, renderer);
            if (newOutput !== output)
            {
              Tr2PostProcessRenderer.drawTextureInto(output.Get(), Tr2LoadAction.DONT_CARE, newOutput.Get(), renderContext, renderer);
              release(newOutput);
            }
          }
          Tr2Renderer.drawTexture(renderContext, output.Get());
        }
        else
        {
          this.RenderTonemapping(output.Get(), postProcess, renderContext, renderer);
          if (postProcess)
          {
            const newOutput = this.RenderGenericEffects(postProcess.genericEffects.effects[Tr2PPGenericEffect.ExecutionSlot.AFTER_TONEMAP], output, gpuResourcePool, renderContext, renderer);
            if (newOutput !== output)
            {
              Tr2PostProcessRenderer.drawTextureInto(output.Get(), Tr2LoadAction.DONT_CARE, newOutput.Get(), renderContext, renderer);
              release(newOutput);
            }
          }
          Tr2Renderer.drawTexture(renderContext, output.Get());
        }

        if (postProcess)
        {
          const signalLoss = postProcess.GetSignalLossIfAvailable(this.quality);
          if (signalLoss) this.RenderSignalLoss(output.Get(), renderContext, signalLoss, renderer);
        }

        this.RenderDynamicExposureDebug(gpuResourcePool, renderContext, dynamicExposure, Tr2PostProcessRenderer._textureOf(histogramBuffer));
      }
      finally
      {
        this.tonemappingEffect.SetParameter__TextureAL("BlitCurrent", null);
        this.tonemappingEffect.SetParameter__TextureAL("BlitOriginal", null);
        this.tonemappingEffect.SetParameter__BufferAL("Exposure", null);
        this.tonemappingEffect.SetParameter__BufferAL("Histogram", null);

        release(output);
        release(nonMsaaSource);
        release(upscaledSource);
        release(bloomTexture);
        release(exposure);
        release(histogramBuffer);
        release(sourceBuffer);
        release(depthMap);
        release(velocity);
        release(opaqueColor);

        esm.PopDepthStencilBuffer();
        esm.PopRenderTarget();
      }
      GPU_REGION_END(renderContext);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Hands over the depth-of-field layers the driver drew this frame, for
   * RenderDepthOfFieldLayers; a previous frame's unconsumed layers are freed.
   *
   * The renderer owns the layer handles from this point and releases them after use.
   *
   * @param {Array<{colour: GpuResourceHandle, depth: GpuResourceHandle, mask: GpuResourceHandle|null}>|null} layers The layers.
   * @param {Tr2GpuResourcePool} gpuResourcePool The pool they came from.
   * @returns {void}
   */
  SetDepthOfFieldLayers(layers, gpuResourcePool)
  {
    this.ReleaseDepthOfFieldLayers(gpuResourcePool);
    this._depthOfFieldLayers = layers && layers.length ? layers : null;
  }

  /**
   * Frees layers no post process consumed (depth of field went unavailable,
   * or the chain did not run).
   *
   * @param {Tr2GpuResourcePool} gpuResourcePool The pool they came from.
   * @returns {void}
   */
  ReleaseDepthOfFieldLayers(gpuResourcePool)
  {
    const layers = this._depthOfFieldLayers;
    this._depthOfFieldLayers = null;
    if (!layers) return;
    for (let index = 0; index < layers.length; index++)
    {
      Tr2PostProcessRenderer._release(gpuResourcePool, layers[index].colour);
      Tr2PostProcessRenderer._release(gpuResourcePool, layers[index].depth);
      Tr2PostProcessRenderer._release(gpuResourcePool, layers[index].mask);
    }
  }

  /**
   * Blurs each depth-of-field layer with Carbon's own RenderDepthOfField and
   * composites it onto `dest`, the opaque result: a masked layer multiplies
   * `dest` by its blurred transmittance, then every layer adds its colour. The circle of confusion
   * reads the global DepthMap, so its provider is pointed at the layer's
   * coverage depth for the layer and restored after. The TAA-friendly bokeh's
   * rotation counter is held, so every layer and the opaque pass share the
   * frame's rotation.
   *
   * Layer compositing follows `Tw2DofLayerRenderer.RenderLayers` (ccpwgl 89973207).
   *
   * @param {object} dest The opaque scene colour, already through DoF.
   * @param {Tr2GpuResourcePool} gpuResourcePool The frame's pool.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {Tr2PPDepthOfFieldEffect} depthOfField The merged DoF settings.
   * @param {boolean} temporal Whether TAA or a temporal upscaler follows.
   * @param {number} upscalingAmount The upscaler's ratio, 1 without one.
   * @param {Tr2Renderer} renderer The renderer owning the blitter.
   * @param {number} bokehFrame The bokeh rotation counter the opaque pass started from.
   * @returns {void}
   */
  RenderDepthOfFieldLayers(dest, gpuResourcePool, renderContext, depthOfField, temporal, upscalingAmount, renderer, bokehFrame)
  {
    const layers = this._depthOfFieldLayers;
    const variable = Tr2VariableStore.globalStore().FindVariable("DepthMap");
    const provider = variable ? variable.GetValue() : null;
    const sceneDepth = provider ? provider.GetTexture() : null;
    const counter = this._bokehFrameCounter;
    try
    {
      for (let index = 0; index < layers.length; index++)
      {
        const layer = layers[index];
        if (provider) provider.SetTexture(layer.depth.Get());
        this._bokehFrameCounter = bokehFrame;
        this.RenderDepthOfField(layer.colour.Get(), gpuResourcePool, renderContext, depthOfField, temporal, upscalingAmount, renderer);
        if (layer.mask)
        {
          this._bokehFrameCounter = bokehFrame;
          this.RenderDepthOfField(layer.mask.Get(), gpuResourcePool, renderContext, depthOfField, temporal, upscalingAmount, renderer);
        }
        try
        {
          if (layer.mask)
          {
            renderContext.SetDepthOfFieldLayerPass(CjsDofLayerPass.COMPOSITE_MULTIPLY);
            Tr2PostProcessRenderer.drawTextureInto(dest, Tr2LoadAction.LOAD, layer.mask.Get(), renderContext, renderer);
          }
          renderContext.SetDepthOfFieldLayerPass(CjsDofLayerPass.COMPOSITE_ADD);
          Tr2PostProcessRenderer.drawTextureInto(dest, Tr2LoadAction.LOAD, layer.colour.Get(), renderContext, renderer);
        }
        finally
        {
          renderContext.SetDepthOfFieldLayerPass(CjsDofLayerPass.NONE);
        }
      }
    }
    finally
    {
      if (provider) provider.SetTexture(sceneDepth);
      this._bokehFrameCounter = counter;
      this.ReleaseDepthOfFieldLayers(gpuResourcePool);
    }
  }

  /**
   * Carbon SetupExposureConversion (cpp:851-857).
   *
   * @implemented
   * @param {boolean} enable Whether exposure conversion runs.
   * @param {number} middleValue The exposure middle value.
   * @returns {void}
   * @carbon
   */
  SetupExposureConversion(enable, middleValue)
  {
    if (enable) this.dynamicExposureToTextureShader.SetParameter("ExposureMiddleValue", middleValue);
  }

  /**
   * AMD CAS sharpening (cpp:859-891): a compute pass into a UAV-compatible copy,
   * or the input unchanged when the upscaler already sharpens.
   *
   * @implemented
   * @param {boolean} enable Whether to sharpen.
   * @param {GpuResourceHandle} input The texture to sharpen.
   * @param {Tr2GpuResourcePool} gpuResourcePool The frame's pool.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @returns {GpuResourceHandle} The sharpened texture, or `input`.
   * @carbon
   */
  RenderSharpening(enable, input, gpuResourcePool, renderContext)
  {
    if (!enable) return input;

    const texture = input.Get();
    const format = Tr2PostProcessRenderer.getUavCompatibleFormat(texture.GetFormat());
    const output = gpuResourcePool.GetTempTexture__WidthHeight("Sharpening Output",
      texture.GetWidth(), texture.GetHeight(),
      format,
      RENDER_TARGET | Tr2GpuUsage.UNORDERED_ACCESS
    );
    const casIntensity = 0;
    this.RenderSharpening__Strength(casIntensity, texture, output.Get(), renderContext);
    return output;
  }

  /**
   * Carbon HEAD's RenderSharpening (2276880b, cpp:876-899): AMD CAS from
   * `input` into `output` at `strength`, clamped to 0-1. The output must allow
   * unordered access. Like Carbon, it ignores whether the dispatch ran.
   *
   * @implemented
   * @param {number} strength CAS sharpness, 0 to 1.
   * @param {object} input The texture to sharpen.
   * @param {object} output The UAV-compatible texture to write.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @returns {void}
   * @carbon
   */
  RenderSharpening__Strength(strength, input, output, renderContext)
  {
    GPU_REGION(renderContext, "CAS Sharpening");

    const renderWidth = output.GetWidth();
    const renderHeight = output.GetHeight();
    const { const0, const1 } = Tr2PostProcessRenderer.casSetup(Math.min(1, Math.max(0, strength)), renderWidth, renderHeight, renderWidth, renderHeight);

    this._fidelityFxCasShader.SetParameter__Vector4("const0", const0);
    this._fidelityFxCasShader.SetParameter__Vector4("const1", const1);
    this._fidelityFxCasShader.SetParameter__TextureAL("InputTexture", input);
    this._fidelityFxCasShader.SetParameter__TextureAL("OutputTexture", output);

    try
    {
      const dispatchX = Math.floor((renderWidth + (CAS_THREAD_GROUP_WORK_REGION_DIM - 1)) / CAS_THREAD_GROUP_WORK_REGION_DIM);
      const dispatchY = Math.floor((renderHeight + (CAS_THREAD_GROUP_WORK_REGION_DIM - 1)) / CAS_THREAD_GROUP_WORK_REGION_DIM);

      // CE-229 quirk reproduced: the result is ignored, so a dropped dispatch leaves `output` unwritten (cpp:898).
      Tr2Renderer.runComputeShader(this._fidelityFxCasShader, dispatchX, dispatchY, 1, renderContext);
    }
    finally
    {
      this._fidelityFxCasShader.SetParameter__TextureAL("InputTexture", null);
      this._fidelityFxCasShader.SetParameter__TextureAL("OutputTexture", null);
    }
    GPU_REGION_END(renderContext);
  }

  /**
   * Tonemapping (cpp:1531-1583): stamps every effect of the post process onto
   * the tonemapping shader, picks the method, and draws it into `dest`.
   *
   * @adapted the renderer whose blitter draws is a parameter where Carbon's Tr2Renderer is static.
   * @param {object} dest The texture to render into.
   * @param {Tr2PostProcess2|null} postprocess The active post process.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {Tr2Renderer} renderer The renderer owning the blitter.
   * @returns {void}
   * Carbon declaration: Tr2PostProcessRenderer::RenderTonemapping (trinity/trinity/PostProcess/Tr2PostProcessRenderer.h:228).
   * @carbon
   */
  RenderTonemapping(dest, postprocess, renderContext, renderer)
  {
    GPU_REGION(renderContext, "Tonemapping");

    const effect = this.tonemappingEffect;

    effect.SetParameter("OutputGamma", EveSpaceScene.eveSpaceSceneGammaBrightness);

    Tr2PostProcessRenderer.applyColorCorrection(postprocess ? postprocess.GetColorCorrectionIfAvailable(this.quality) : null, effect);
    Tr2PostProcessRenderer.applyBloom(postprocess ? postprocess.GetBloomIfAvailable(this.quality) : null, effect, this.useNewBloom, this.bloomDebugMode);
    Tr2PostProcessRenderer.applyDynamicExposure(postprocess ? postprocess.GetDynamicExposureIfAvailable(this.quality) : null, effect, postprocess ? postprocess.exposureAdjustment : 0);
    Tr2PostProcessRenderer.applyVignette(postprocess ? postprocess.GetVignetteIfAvailable(this.quality) : null, effect);
    Tr2PostProcessRenderer.applyDesaturate(postprocess ? postprocess.GetDesaturateIfAvailable(this.quality) : null, effect);
    Tr2PostProcessRenderer.applyFade(postprocess ? postprocess.GetFadeIfAvailable(this.quality) : null, effect);

    const luts = [];
    if (postprocess) postprocess.GetAvilableSortedLuts(luts);
    Tr2PostProcessRenderer.applyLuts(luts, effect);

    const tonemapping = postprocess ? postprocess.GetTonemappingIfAvailable() : null;
    if (!tonemapping)
    {
      Tr2PostProcessRenderer.applyNoTonemappingMethod(effect);
    }
    else if (tonemapping.method === Tr2PPTonemappingEffect.Aces)
    {
      Tr2PostProcessRenderer.applyAcesTonemappingMethod(tonemapping, effect);
    }
    else if (tonemapping.method === Tr2PPTonemappingEffect.AgX)
    {
      Tr2PostProcessRenderer.applyAgxTonemappingMethod(effect);
    }
    else
    {
      Tr2PostProcessRenderer.applyUncharted2TonemappingMethod(tonemapping, effect);
    }

    renderContext.GetEffectStateManager().ApplyStandardStates(RenderingMode.RM_FULLSCREEN);
    Tr2PostProcessRenderer.drawInto(dest, Tr2LoadAction.DONT_CARE, effect, renderContext, renderer);
    GPU_REGION_END(renderContext);
  }

  /**
   * Draws one slot's generic effects in order, each skipped below its quality, with its blended values swapped in
   * for the draw. An effect that reads its source (Blit) draws into a new target that the next one reads; any
   * other draws over the current one. Returns the texture the last effect left the image in: `src` itself, or a
   * new target the caller then owns.
   *
   * @adapted the renderer is passed in for the blitter, and the intermediate targets are freed explicitly where Carbon's handles free themselves.
   * @param {Array<GenericEffectInstance>} effects One slot of Tr2PostProcess2.genericEffects.
   * @param {GpuResourceHandle} src The image to draw over.
   * @param {Tr2GpuResourcePool} gpuResourcePool The frame's pool.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {Tr2Renderer} renderer The renderer owning the blitter.
   * @returns {GpuResourceHandle} The result.
   * Carbon: Tr2PostProcessRenderer::RenderGenericEffects (trinity/trinity/PostProcess/Tr2PostProcessRenderer.cpp:1749-1775).
   * @carbon
   */
  RenderGenericEffects(effects, src, gpuResourcePool, renderContext, renderer)
  {
    let effectSrc = src;
    for (let i = 0; i < effects.length; i++)
    {
      const genericEffect = effects[i];
      if (genericEffect.effect.quality > this.quality)
      {
        continue;
      }

      GPU_REGION(renderContext, "GenericEffect");
      renderContext.GetEffectStateManager().ApplyStandardStates(RenderingMode.RM_FULLSCREEN);

      genericEffect.SetParameters();
      const effect = genericEffect.effect.effect;
      if (genericEffect.effect.RequiresSourceTexture())
      {
        const source = src.Get();
        const dest = gpuResourcePool.GetTempTexture__Size("", { width: source.GetWidth(), height: source.GetHeight() }, source.GetFormat(), RENDER_TARGET);
        effect.SetParameter__TextureAL("Blit", effectSrc.Get());
        try
        {
          Tr2PostProcessRenderer.drawInto(dest.Get(), Tr2LoadAction.DONT_CARE, effect, renderContext, renderer);
        }
        finally
        {
          effect.SetParameter__TextureAL("Blit", null);
        }
        if (effectSrc !== src) Tr2PostProcessRenderer._release(gpuResourcePool, effectSrc);
        effectSrc = dest;
      }
      else
      {
        Tr2PostProcessRenderer.drawInto(effectSrc.Get(), Tr2LoadAction.LOAD, effect, renderContext, renderer);
      }
      genericEffect.RestoreParameters();
      GPU_REGION_END(renderContext);
    }
    return effectSrc;
  }

  /**
   * Film grain over the final image (cpp:1392-1404).
   *
   * @adapted takes a renderer parameter the body does not read.
   * @param {object} dest The texture the grain shader reads as its input.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {Tr2PPFilmGrainEffect} filmGrain The film grain settings.
   * @param {Tr2Renderer} renderer The renderer; the body does not read it.
   * @returns {void}
   * @carbon
   */
  RenderFilmGrain(dest, renderContext, filmGrain, renderer)
  {
    GPU_REGION(renderContext, "Film grain");
    const shader = this._grainShader;

    renderContext.GetEffectStateManager().ApplyStandardStates(RenderingMode.RM_FULLSCREEN);
    shader.SetParameter("GrainColorAmount", filmGrain.colored ? filmGrain.colorAmount : 0);
    shader.SetParameter("GrainSize", filmGrain.grainSize);
    shader.SetParameter("GrainIntensity", filmGrain.intensity);
    shader.SetParameter("GrainThreshold", 1 - filmGrain.grainDensity);
    shader.SetParameter("GrainEdge", 1 / (filmGrain.grainContrast * filmGrain.grainSize));
    shader.SetParameter("BrightnessModifier", filmGrain.brightnessModifier);
    shader.SetParameter__TextureAL("InputTexture", dest);
    Tr2Renderer.drawScreenQuad(renderContext, shader);
    GPU_REGION_END(renderContext);
  }

  /**
   * Signal loss over the final image (cpp:1173-1179).
   *
   * @adapted takes a renderer parameter the body does not read.
   * @param {object} dest The texture drawn through the signal loss effect.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {Tr2PPSignalLossEffect} signalLoss The signal loss settings; its strength sets the noise strength.
   * @param {Tr2Renderer} renderer The renderer; the body does not read it.
   * @returns {void}
   * @carbon
   */
  RenderSignalLoss(dest, renderContext, signalLoss, renderer)
  {
    GPU_REGION(renderContext, "Signal Loss");
    this.signalLossEffect.SetParameter("NoiseStrength", signalLoss.strength);
    Tr2Renderer.drawTexture(renderContext, dest, { material: this.signalLossEffect });
    GPU_REGION_END(renderContext);
  }

  /**
   * The dynamic exposure debug overlay (cpp:1289-1330). With the debug on, ExposureDebug.fx draws the exposure and
   * histogram buffers over the bottom 30% of the viewport, and the middle grey, minimum and maximum read back from the
   * exposure buffer are printed over it when the map succeeds; the WebGPU backend answers that map one frame late
   * (CjsWebgpuBufferAL.MapForReading). With the debug off this drops the debug shader, which is all Carbon does then.
   *
   * @implemented
   * @param {Tr2GpuResourcePool} gpuResourcePool The frame's pool.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {Tr2PPDynamicExposureEffect|null} dynamicExposure The exposure settings.
   * @param {object} histogramBuffer The histogram buffer, a Tr2BufferAL.
   * @returns {void}
   * @carbon
   */
  RenderDynamicExposureDebug(gpuResourcePool, renderContext, dynamicExposure, histogramBuffer)
  {
    if (dynamicExposure && dynamicExposure.debug)
    {
      GPU_REGION(renderContext, "Dynamic Exposure Debug");

      const vp = renderContext.GetEffectStateManager().GetViewport();
      const rect = {
        left: vp.x,
        top: vp.y + Math.trunc(Math.fround(Math.fround(0.7) * vp.height)),
        right: vp.x + vp.width,
        bottom: vp.y + vp.height
      };

      if (!this._dynamicExposureDebugShader)
      {
        this._dynamicExposureDebugShader = effectAt(PostProcessEffectPaths.ExposureDebug);
      }
      const shader = this._dynamicExposureDebugShader;
      const exposure = this.GetExposureBuffer(gpuResourcePool);
      try
      {
        shader.SetParameter__BufferAL("Exposure", exposure.Get());
        shader.SetParameter__BufferAL("Histogram", histogramBuffer);
        shader.SetParameter("MinLuminance", Math.log(dynamicExposure.minLuminance));
        shader.SetParameter("MaxLuminance", Math.log(dynamicExposure.maxLuminance));
        shader.SetParameter__Vector2("RectSize", [ rect.left - rect.right, rect.bottom - rect.top ]);

        Tr2Renderer.drawTexture__EffectTextureVertexCoords(renderContext, shader, null, [ 0, 0 ], [ 1, 1 ], [ 0, 0.7 ], [ 1, 1 ]);

        const { result, data } = exposure.Get().MapForReading(renderContext);
        if (Succeeded(result))
        {
          const exposureData = new DataView(data.buffer, data.byteOffset, data.byteLength);
          const { TRI_DBG_FONT_SMALL } = TriDebugFont;
          Tr2Renderer.printfImmediate__Rect(renderContext, TRI_DBG_FONT_SMALL, rect, TriDebugFontStyle.TRI_DFS_CENTER, 0xff00ff00, "Middle gray: %.2f", exposureData.getFloat32(0, true));
          Tr2Renderer.printfImmediate__Rect(renderContext, TRI_DBG_FONT_SMALL, rect, TriDebugFontStyle.TRI_DFS_LEFT, 0xff00ff00, "Min: %.2f", exposureData.getFloat32(20, true));
          Tr2Renderer.printfImmediate__Rect(renderContext, TRI_DBG_FONT_SMALL, rect, TriDebugFontStyle.TRI_DFS_RIGHT, 0xff00ff00, "Max: %.2f", exposureData.getFloat32(24, true));

          exposure.Get().UnmapForReading(renderContext);
        }
      }
      finally
      {
        Tr2PostProcessRenderer._release(gpuResourcePool, exposure);
      }
      GPU_REGION_END(renderContext);
      return;
    }

    if (this._dynamicExposureDebugShader) this._dynamicExposureDebugShader.Destruct();
    this._dynamicExposureDebugShader = null;
  }

  /**
   * The persistent 8 x R32_FLOAT exposure buffer (cpp:1700-1706).
   *
   * @implemented
   * @param {Tr2GpuResourcePool} gpuResourcePool The pool.
   * @returns {GpuResourceHandle} The buffer.
   * @carbon
   */
  GetExposureBuffer(gpuResourcePool)
  {
    return gpuResourcePool.GetPersistentBuffer(
      "Exposure Buffer",
      Tr2BufferDescriptionAL.create__Format(
        PixelFormat.PIXEL_FORMAT_R32_FLOAT,
        8,
        Tr2GpuUsage.UNORDERED_ACCESS | Tr2GpuUsage.SHADER_RESOURCE,
        Tr2CpuUsage.READ
      ),
      new Float32Array(8)
    );
  }

  /**
   * The persistent 4 x 4 black texture (cpp:1708-1713).
   *
   * @implemented
   * @param {Tr2GpuResourcePool} gpuResourcePool The pool.
   * @returns {GpuResourceHandle} The texture.
   * @carbon
   */
  GetBlackTexture(gpuResourcePool)
  {
    return gpuResourcePool.GetPersistentTexture__WidthHeight("Black", 4, 4, PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM,
      Tr2GpuUsage.SHADER_RESOURCE, [ new Tr2SubresourceData(new Uint32Array(4 * 4), 4 * 4, 4 * 4 * 4) ]);
  }

  // THE PASSES NOT PORTED YET. Each runs only when the post process enables it.

  /**
   * Carbon Blur (cpp:893-946): a horizontal then a vertical pass of Blur.fx,
   * each effect pair built once per BlurContext hash and cached.
   *
   * Takes ownership of `src` and frees it after the first pass, as Carbon's
   * `src = {}` does (cpp:940).
   *
   * @adapted no scope guards: finally clears each TEMP_PARAM and releases the pool textures; the renderer whose blitter
   *   draws is a parameter where Carbon's Tr2Renderer is static.
   * @param {GpuResourceHandle} src The texture to blur, owned from here on.
   * @param {Tr2GpuResourcePool} gpuResourcePool The frame's pool.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {BlurContext} blurContext The blur variant.
   * @param {Tr2Renderer} renderer The renderer owning the blitter.
   * @returns {GpuResourceHandle} The blurred texture.
   * @carbon
   */
  Blur(src, gpuResourcePool, renderContext, blurContext, renderer)
  {
    GPU_REGION(renderContext, "Blur");

    const hash = blurContext.Hash();
    let effects = this._blurEffects.get(hash);

    if (!effects)
    {
      // Horizontal and vertical, IN THAT ORDER (cpp:899).
      effects = [ new Tr2Effect(), new Tr2Effect() ];
      const [ horizontal, vertical ] = effects;

      horizontal.StartUpdate();
      horizontal.SetEffectPathName(PostProcessEffectPaths.Blur);
      vertical.StartUpdate();
      vertical.SetEffectPathName(PostProcessEffectPaths.Blur);
      vertical.SetParameter__Vector2("Direction", vec2.fromValues(0, 1));

      const blurTypeOption = BlurContext.getBlurTypeOptionValue(blurContext.type);
      horizontal.SetOption("BLUR_TYPE", blurTypeOption);
      vertical.SetOption("BLUR_TYPE", blurTypeOption);

      const blurChannelOption = BlurContext.getBlurChannelOptionValue(blurContext.channel);
      horizontal.SetOption("BLUR_CHANNEL", blurChannelOption);
      vertical.SetOption("BLUR_CHANNEL", blurChannelOption);

      const processOption = BlurContext.getProcessTypeOptionValue(blurContext.process);
      horizontal.SetOption("BLUR_PROCESS_TYPE", processOption);
      vertical.SetOption("BLUR_PROCESS_TYPE", processOption);

      horizontal.SetOption("BLUR_FINALIZE_TYPE", BlurContext.getFinalizeTypeOptionValue(BlurContext.BlurFinalize.BF_None));
      vertical.SetOption("BLUR_FINALIZE_TYPE", BlurContext.getFinalizeTypeOptionValue(blurContext.finalize));

      horizontal.EndUpdate();
      vertical.EndUpdate();
      this._blurEffects.set(hash, effects);
    }

    const [ horizontal, vertical ] = effects;
    const source = src.Get();

    const rt2 = gpuResourcePool.GetTempTexture__WidthHeight("Blur Temp 1", source.GetWidth(), source.GetHeight(), source.GetFormat(), RENDER_TARGET);
    horizontal.SetParameter__TextureAL("BlitCurrent", source);
    try
    {
      Tr2PostProcessRenderer.drawInto(rt2.Get(), Tr2LoadAction.DONT_CARE, horizontal, renderContext, renderer);
    }
    finally
    {
      horizontal.SetParameter__TextureAL("BlitCurrent", null);
      Tr2PostProcessRenderer._release(gpuResourcePool, src);
    }

    const second = rt2.Get();
    const rt1 = gpuResourcePool.GetTempTexture__WidthHeight("Blur Temp 2", second.GetWidth(), second.GetHeight(), second.GetFormat(), RENDER_TARGET);
    vertical.SetParameter__TextureAL("BlitCurrent", second);
    try
    {
      Tr2PostProcessRenderer.drawInto(rt1.Get(), Tr2LoadAction.DONT_CARE, vertical, renderContext, renderer);
    }
    finally
    {
      vertical.SetParameter__TextureAL("BlitCurrent", null);
      Tr2PostProcessRenderer._release(gpuResourcePool, rt2);
    }

    GPU_REGION_END(renderContext);
    return rt1;
  }

  /**
   * Carbon RenderBloom (cpp:957-1113). The new bloom (the default, `g_newBloom`)
   * downsamples the scene through up to six half-size steps, then walks back
   * up: a horizontal gaussian into each step's upsample texture, and a
   * vertical gaussian that adds the previous (coarser) result, tinted per
   * step, back into the step's downsample texture. The finest step is the
   * bloom texture tonemapping reads as `BlitCurrent`. The old bloom is a
   * high-pass at half size and one Blur.
   *
   * Carbon's per-pass constants (DownsampleData, GaussianData) go through
   * FillAndSetConstants into `m_bloomConstantBuffer` at the per-object PS
   * register; so do these. With a bloom debug mode the upsample passes keep
   * the downsample textures for RenderBloomDebug, whose view is returned.
   *
   * @adapted the renderer is passed in for the blitter; with no step the bloom is the black texture, as dest stays the caller's.
   * @param {GpuResourceHandle} dest The scene colour to bloom (not consumed).
   * @param {Tr2GpuResourcePool} gpuResourcePool The frame's pool.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {Tr2PPBloomEffect} bloom The bloom settings.
   * @param {Tr2PPDynamicExposureEffect|null} dynamicExposure The exposure settings, if any.
   * @param {Tr2Renderer} renderer The renderer owning the blitter.
   * @returns {GpuResourceHandle} The bloom texture, owned by the caller.
   * @carbon
   */
  RenderBloom(dest, gpuResourcePool, renderContext, bloom, dynamicExposure, renderer)
  {
    GPU_REGION(renderContext, "Bloom");
    try
    {
      const esm = renderContext.GetEffectStateManager();
      const release = handle => Tr2PostProcessRenderer._release(gpuResourcePool, handle);
      const destination = dest.Get();
      const destinationSize = { width: destination.GetWidth(), height: destination.GetHeight() };

      esm.ApplyStandardStates(RenderingMode.RM_FULLSCREEN);

      const hasDynamicExposure = dynamicExposure !== null;
      const exposureDependant = bloom.exposureDependency && hasDynamicExposure;

      if (!this.useNewBloom)
      {
        const highPass = this.bloomHighPassFilter;
        highPass.SetParameter("LuminanceThreshold", Math.max(0, bloom.luminanceThreshold));
        highPass.SetParameter("LuminanceScale", bloom.luminanceScale);
        highPass.SetParameter("ExposureDependency", exposureDependant ? 1 : 0);

        const rt1 = gpuResourcePool.GetTempTexture__Size("Bloom", Tr2PostProcessRenderer.scaledSize(destination, 0.5), destination.GetFormat(), RENDER_TARGET);
        const exposure = this.GetExposureBuffer(gpuResourcePool);
        highPass.SetParameter__TextureAL("BlitCurrent", destination);
        highPass.SetParameter__BufferAL("Exposure", exposure.Get());
        try
        {
          Tr2PostProcessRenderer.drawInto(rt1.Get(), Tr2LoadAction.DONT_CARE, highPass, renderContext, renderer);
        }
        finally
        {
          highPass.SetParameter__TextureAL("BlitCurrent", null);
          highPass.SetParameter__BufferAL("Exposure", null);
          release(exposure);
        }

        return this.Blur(rt1, gpuResourcePool, renderContext, new BlurContext(), renderer);
      }

      const MAX_BLOOM_STEPS = Tr2PPBloomEffect.MAX_BLOOM_STEPS;
      const black = this.GetBlackTexture(gpuResourcePool);
      const minDim = Math.min(destinationSize.width, destinationSize.height);
      let currentSize = 0.5;
      let depth = 0;

      this._downSamplerLuminancePreserve.SetOption("EXPOSURE_DEPENDANCE", hasDynamicExposure ? "EXPOSURE_DEPENDANCE_ON" : "EXPOSURE_DEPENDANCE_OFF");
      this._downSamplerLuminancePreserve.SetParameter("LuminanceThreshold", bloom.luminanceThreshold);

      const downsampleTexture = new Array(MAX_BLOOM_STEPS).fill(null);
      const upsampleHorizontalTexture = new Array(MAX_BLOOM_STEPS).fill(null);
      const upsampleTexture = new Array(MAX_BLOOM_STEPS).fill(null);
      const debug = this.bloomDebugMode !== BloomDebugMode.BLOOM_DEBUG_NONE;
      let result = null;

      try
      {
        for (let i = 0; i < MAX_BLOOM_STEPS; ++i)
        {
          if (Math.trunc(minDim * currentSize) === 0) break;

          const size = Tr2PostProcessRenderer.scaledSize(destination, currentSize);
          downsampleTexture[i] = gpuResourcePool.GetTempTexture__Size(`Downsample_${i}`, size, destination.GetFormat(), RENDER_TARGET);
          upsampleTexture[i] = gpuResourcePool.GetTempTexture__Size(`Upsample_${i}`, size, destination.GetFormat(), RENDER_TARGET);

          if (debug)
          {
            upsampleHorizontalTexture[i] = gpuResourcePool.GetTempTexture__Size(`Upsample_Horizontal_${i}`, size, destination.GetFormat(), RENDER_TARGET);
          }

          currentSize *= 0.5;
          ++depth;
        }

        const pixelShaderMask = 1 << ShaderType.PIXEL_SHADER;
        const perObjectRegister = renderer.GetPerObjectPSStartRegister();

        // Downsample (cpp:1016-1039).
        let lastRt = destination;
        GPU_REGION(renderContext, "Downsample");
        for (let i = 0; i < depth; ++i)
        {
          GPU_REGION(renderContext, `Downsample Step ${i}`);
          const rt = downsampleTexture[i].Get();
          const effect = i === 0 && bloom.luminanceThreshold > -1 ? this._downSamplerLuminancePreserve : this._downSampler;
          const exposure = this.GetExposureBuffer(gpuResourcePool);

          // DownsampleData: Vector2 invSourceSize + two floats of padding (h:139-144).
          const downsampleInfo = new Float32Array([ 1 / lastRt.GetWidth(), 1 / lastRt.GetHeight(), 0, 0 ]);

          effect.SetParameter__TextureAL("BlitCurrent", lastRt);
          effect.SetParameter__BufferAL("Exposure", exposure.Get());
          try
          {
            Tr2RenderUtils.fillAndSetConstants(this._bloomConstantBuffer, downsampleInfo, downsampleInfo.byteLength, pixelShaderMask, perObjectRegister, renderContext);
            Tr2PostProcessRenderer.drawInto(rt, Tr2LoadAction.DONT_CARE, effect, renderContext, renderer);
          }
          finally
          {
            effect.SetParameter__TextureAL("BlitCurrent", null);
            effect.SetParameter__BufferAL("Exposure", null);
            release(exposure);
          }

          lastRt = rt;
          GPU_REGION_END(renderContext);
        }
        GPU_REGION_END(renderContext);

        // Upsample (cpp:1041-1105): every horizontal pass, then every vertical.
        GPU_REGION(renderContext, "Upsample");
        const tintScale = (1 / MAX_BLOOM_STEPS) * bloom.brightness;
        const directionalWeight = [ Math.max(bloom.directionalWeight, 0), Math.abs(bloom.directionalWeight) ];
        const gaussianBytes = new Uint8Array(GaussianData.byteSize);
        const stepSize = i => bloom[`step${i + 1}Size`];
        const stepTint = i => bloom[`step${i + 1}Tint`];

        for (let i = depth - 1; i >= 0; --i)
        {
          const currentMip = downsampleTexture[i].Get();
          const currentUpsampled = (debug ? upsampleHorizontalTexture[i] : upsampleTexture[i]).Get();
          const radiusInPixels = Math.max(currentMip.GetWidth(), currentMip.GetHeight()) * bloom.sizeScale * stepSize(i) * 0.01;
          const invTexelSizeX = 1 / currentMip.GetWidth();

          GPU_REGION(renderContext, `Horizontal Step ${i}`);
          this._upsamplerHorizontal.SetParameter__TextureAL("BlitCurrent", currentMip);
          const gaussianOutput = GaussianData.calculateGaussianPassParameters(radiusInPixels, directionalWeight[0], invTexelSizeX, Tr2PostProcessRenderer._gaussianWhite, Tr2PostProcessRenderer._gaussianHorizontal, Tr2PostProcessRenderer._gaussianScratch);
          GaussianData.pack(gaussianOutput, gaussianBytes);
          Tr2RenderUtils.fillAndSetConstants(this._bloomConstantBuffer, gaussianBytes, gaussianBytes.byteLength, pixelShaderMask, perObjectRegister, renderContext);
          Tr2PostProcessRenderer.drawInto(currentUpsampled, Tr2LoadAction.DONT_CARE, this._upsamplerHorizontal, renderContext, renderer);
          GPU_REGION_END(renderContext);
        }

        let lastHandle = null;
        for (let i = depth - 1; i >= 0; --i)
        {
          if (i === depth - 1) lastRt = black.Get();

          // A debug view keeps the downsamples: the horizontal result goes into the upsample texture (cpp:1121-1125).
          const mipHandle = debug ? upsampleTexture[i] : downsampleTexture[i];
          const currentMip = mipHandle.Get();
          const currentUpsampled = (debug ? upsampleHorizontalTexture[i] : upsampleTexture[i]).Get();
          const radiusInPixels = Math.max(currentMip.GetWidth(), currentMip.GetHeight()) * bloom.sizeScale * stepSize(i) * 0.01;
          const invTexelSizeY = 1 / currentMip.GetHeight();

          GPU_REGION(renderContext, `Vertical Step ${i}`);
          // The horizontally blurred mip, plus the coarser result below it.
          this._upsamplerVertical.SetParameter__TextureAL("BlitCurrent", currentUpsampled);
          this._upsamplerVertical.SetParameter__TextureAL("LastMip", lastRt);

          const tint = vec4.scale(Tr2PostProcessRenderer._gaussianTint4, stepTint(i), tintScale);
          const gaussianTint = vec3.set(Tr2PostProcessRenderer._gaussianTint3, tint[0], tint[1], tint[2]);
          const gaussianOutput = GaussianData.calculateGaussianPassParameters(radiusInPixels, directionalWeight[1], invTexelSizeY, gaussianTint, Tr2PostProcessRenderer._gaussianVertical, Tr2PostProcessRenderer._gaussianScratch);
          GaussianData.pack(gaussianOutput, gaussianBytes);
          Tr2RenderUtils.fillAndSetConstants(this._bloomConstantBuffer, gaussianBytes, gaussianBytes.byteLength, pixelShaderMask, perObjectRegister, renderContext);

          // Into the downsample texture, which is not read again (cpp:1100).
          Tr2PostProcessRenderer.drawInto(currentMip, Tr2LoadAction.DONT_CARE, this._upsamplerVertical, renderContext, renderer);

          lastRt = currentMip;
          lastHandle = mipHandle;
          GPU_REGION_END(renderContext);
        }
        GPU_REGION_END(renderContext);

        if (debug)
        {
          result = this.RenderBloomDebug(downsampleTexture, upsampleTexture, dest, gpuResourcePool, renderContext, renderer);
          return result;
        }

        // Carbon returns lastRt, the finest downsample texture; with no step at
        // all it is `dest` itself (cpp:1016, 1112), which the caller still owns,
        // so the bloom is then the black texture instead.
        result = lastHandle ?? black;
        return result;
      }
      finally
      {
        this._upsamplerHorizontal.SetParameter__TextureAL("BlitCurrent", null);
        this._upsamplerVertical.SetParameter__TextureAL("BlitCurrent", null);
        this._upsamplerVertical.SetParameter__TextureAL("LastMip", null);

        for (const handle of [ ...downsampleTexture, ...upsampleHorizontalTexture, ...upsampleTexture, black ])
        {
          if (handle && handle !== result) release(handle);
        }
      }
    }
    finally
    {
      GPU_REGION_END(renderContext);
    }
  }

  /**
   * Carbon RenderBloomDebug (cpp:1160-1190): draws the scene and each bloom step's downsample and upsample textures
   * through BloomDebug.fx, in the view the debug mode selects, into a new texture the size of the scene. A step that
   * was not made sets an empty texture.
   *
   * @adapted the renderer is passed in for the blitter, as in Execute.
   * @param {Array<GpuResourceHandle|null>} downsample Each step's downsample texture.
   * @param {Array<GpuResourceHandle|null>} upsample Each step's upsample texture.
   * @param {GpuResourceHandle} blitCurrent The scene colour.
   * @param {Tr2GpuResourcePool} gpuResourcePool The frame's pool.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {Tr2Renderer} renderer The renderer owning the blitter.
   * @returns {GpuResourceHandle} The debug view, owned by the caller.
   * @carbon
   */
  RenderBloomDebug(downsample, upsample, blitCurrent, gpuResourcePool, renderContext, renderer)
  {
    if (this.bloomDebugShader === null)
    {
      this.bloomDebugShader = effectAt(PostProcessEffectPaths.BloomDebug, {});
    }
    GPU_REGION(renderContext, "Bloom Debug");

    const shader = this.bloomDebugShader;
    const blit = blitCurrent.Get();
    shader.SetOption("BLOOM_DEBUG_MODE", Tr2PostProcessRenderer.getBloomDebugShaderOptionValue(this.bloomDebugMode));
    shader.SetParameter__TextureAL("BlitCurrent", blit);
    for (let i = 0; i < Tr2PPBloomEffect.MAX_BLOOM_STEPS; ++i)
    {
      shader.SetParameter__TextureAL(`Downsample${i + 1}`, Tr2PostProcessRenderer._textureOf(downsample[i]));
      shader.SetParameter__TextureAL(`Upsample${i + 1}`, Tr2PostProcessRenderer._textureOf(upsample[i]));
    }

    const debugView = gpuResourcePool.GetTempTexture__WidthHeight("Bloom Debug", blit.GetWidth(), blit.GetHeight(), blit.GetFormat(), RENDER_TARGET);

    Tr2PostProcessRenderer.drawInto(debugView.Get(), Tr2LoadAction.DONT_CARE, shader, renderContext, renderer);

    GPU_REGION_END(renderContext);
    return debugView;
  }

  /**
   * God rays (cpp:1146-1171): half-resolution depth, the rays drawn into a
   * cleared half-resolution target, then added onto `dest`.
   *
   * @adapted the renderer is passed in for the blitter, as in Execute.
   * @param {object} dest The colour texture the rays are added to.
   * @param {object} depth The scene depth.
   * @param {Tr2GpuResourcePool} gpuResourcePool The frame's pool.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {Tr2PPGodRaysEffect} godrays The post process's god-ray settings.
   * @param {Tr2Renderer} renderer The renderer owning the blitter.
   * @returns {void}
   * @carbon
   */
  RenderGodRays(dest, depth, gpuResourcePool, renderContext, godrays, renderer)
  {
    GPU_REGION(renderContext, "Godrays");
    const esm = renderContext.GetEffectStateManager();
    const effect = this.godrayEffect;

    esm.ApplyStandardStates(RenderingMode.RM_FULLSCREEN);

    const rt1 = this.DownSampleDepth(depth, gpuResourcePool, renderContext, renderer);
    const rt2 = gpuResourcePool.GetTempTexture__Size("God rays", Tr2PostProcessRenderer.scaledSize(dest, 0.5), dest.GetFormat(), RENDER_TARGET);

    try
    {
      esm.PushRenderTarget__TextureAL(rt2.Get());
      // The clear is needed because the god-ray vertex shader can opt out of rendering (cpp:1157).
      renderContext.Clear({ clearColor: true, color: 0 });

      const color = godrays.godRayColor;
      effect.SetParameter__Vector4("Color", [ color[0], color[1], color[2], color[3] ]);
      effect.SetParameter__Vector4("Intensity", [ godrays.intensity, 0, 1, 1 ]);
      effect.SetParameter__Vector4("grFactors", godrays.grFactors);
      effect.SetResourceTexture2D("NoiseTexMap", godrays.noiseTexturePath);
      effect.SetParameter__TextureAL("DepthMap", rt1.Get());
      try
      {
        Tr2Renderer.drawScreenQuad(renderContext, effect);
      }
      finally
      {
        effect.SetParameter__TextureAL("DepthMap", null);
        esm.PopRenderTarget();
      }

      esm.ApplyStandardStates(RenderingMode.RM_ALPHA_ADDITIVE);
      Tr2PostProcessRenderer.drawTextureInto(dest, Tr2LoadAction.LOAD, rt2.Get(), renderContext, renderer);
    }
    finally
    {
      Tr2PostProcessRenderer._release(gpuResourcePool, rt1);
      Tr2PostProcessRenderer._release(gpuResourcePool, rt2);
    }
    GPU_REGION_END(renderContext);
  }

  /**
   * Half-resolution R32_FLOAT depth (cpp:948-954).
   *
   * @adapted no scope guards: finally clears the TEMP_PARAM Carbon's destructor restores; the renderer whose blitter
   *   draws is a parameter where Carbon's Tr2Renderer is static.
   * @param {object} depth The scene depth.
   * @param {Tr2GpuResourcePool} gpuResourcePool The frame's pool.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {Tr2Renderer} renderer The renderer owning the blitter.
   * @returns {GpuResourceHandle} The down-sampled depth; the caller frees it.
   * @carbon
   */
  DownSampleDepth(depth, gpuResourcePool, renderContext, renderer)
  {
    const effect = this._downsampleDepthEffect;
    const destination = gpuResourcePool.GetTempTexture__Size("Down-sampled Depth",
      Tr2PostProcessRenderer.scaledSize(depth, 0.5),
      PixelFormat.PIXEL_FORMAT_R32_FLOAT,
      Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE
    );

    effect.SetParameter__TextureAL("DepthMap", depth);
    try
    {
      Tr2PostProcessRenderer.drawInto(destination.Get(), Tr2LoadAction.DONT_CARE, effect, renderContext, renderer);
    }
    finally
    {
      effect.SetParameter__TextureAL("DepthMap", null);
    }

    return destination;
  }

  /**
   * Carbon RenderDynamicExposure (cpp:1182-1241): three compute passes. Each
   * 16 x 16 tile builds a local luminance histogram, the tiles merge into one
   * 65-bin histogram, and one thread measures it and moves the persistent
   * exposure buffer towards the target at the increase/decrease speeds.
   * Tonemapping (and exposure-dependent bloom) read that buffer.
   *
   * @adapted no scope guards: finally clears each TEMP_PARAM and releases the pool buffers.
   * @param {object} source The scene colour texture.
   * @param {Tr2GpuResourcePool} gpuResourcePool The frame's pool.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {Tr2PPDynamicExposureEffect} dynamicExposure The exposure settings.
   * @returns {GpuResourceHandle} The merged histogram, owned by the caller.
   * @carbon
   */
  RenderDynamicExposure(source, gpuResourcePool, renderContext, dynamicExposure)
  {
    GPU_REGION(renderContext, "Exposure");

    const tilesX = Math.floor(source.GetWidth() / HISTOGRAM_TILE_SIZE_X) + 1;
    const tilesY = Math.floor(source.GetHeight() / HISTOGRAM_TILE_SIZE_Y) + 1;
    const localHistogramCount = tilesX * tilesY * 16;
    const uav = Tr2GpuUsage.SHADER_RESOURCE | Tr2GpuUsage.UNORDERED_ACCESS;

    const localHistograms = gpuResourcePool.GetTempBuffer(
      "LocalHistograms",
      Tr2BufferDescriptionAL.create__Format(PixelFormat.PIXEL_FORMAT_R32G32B32A32_UINT, localHistogramCount, uav, Tr2CpuUsage.NONE)
    );
    const histogram = gpuResourcePool.GetTempBuffer(
      "Histogram",
      Tr2BufferDescriptionAL.create__Format(PixelFormat.PIXEL_FORMAT_R32_UINT, 65, uav, Tr2CpuUsage.NONE)
    );
    const exposure = this.GetExposureBuffer(gpuResourcePool);

    const create = this.dynamicExposureCreateHistogramShader;
    const merge = this.dynamicExposureMergeHistogramShader;
    const measure = this.dynamicExposureMeasureExposureShader;

    create.SetParameter("ScreenTilesX", tilesX);
    create.SetParameter__TextureAL("BlitOriginal", source);
    create.SetParameter__BufferAL("LocalHistograms", localHistograms.Get());
    merge.SetParameter("ScreenTilesX", tilesX);
    merge.SetParameter("ScreenTilesY", tilesY);
    merge.SetParameter__BufferAL("LocalHistograms", localHistograms.Get());
    merge.SetParameter__BufferAL("Histogram", histogram.Get());

    try
    {
      const zero = new Uint32Array(4);
      renderContext.ClearUav(localHistograms.Get(), zero);
      renderContext.ClearUav(histogram.Get(), zero);

      // Create histograms.
      create.SetParameter("MinLuminance", Math.log(dynamicExposure.minLuminance));
      create.SetParameter("MaxLuminance", Math.log(dynamicExposure.maxLuminance));
      create.SetParameter("MinBrightness", dynamicExposure.minBrightness);
      create.SetParameter("MaxBrightness", dynamicExposure.maxBrightness);
      Tr2Renderer.runComputeShader(create, tilesX, tilesY, 1, renderContext);

      // Merge histogram.
      const mergeHistogramXDim = Math.floor((tilesX * tilesY) / NUM_TILES_PER_THREAD_GROUP) + 1;
      Tr2Renderer.runComputeShader(merge, mergeHistogramXDim, 1, 1, renderContext);

      // Measure histogram.
      measure.SetParameter("MinLuminance", Math.log(dynamicExposure.minLuminance));
      measure.SetParameter("MaxLuminance", Math.log(dynamicExposure.maxLuminance));
      measure.SetParameter("MinBrightness", dynamicExposure.minBrightness);
      measure.SetParameter("MaxBrightness", dynamicExposure.maxBrightness);
      measure.SetParameter("IncreaseSpeed", dynamicExposure.increaseSpeed);
      measure.SetParameter("DecreaseSpeed", dynamicExposure.decreaseSpeed);
      measure.SetParameter("MinExposure", dynamicExposure.minExposure);
      measure.SetParameter("MaxExposure", dynamicExposure.maxExposure);
      measure.SetParameter__BufferAL("Histogram", histogram.Get());
      measure.SetParameter__BufferAL("Exposure", exposure.Get());
      Tr2Renderer.runComputeShader(measure, 1, 1, 1, renderContext);
    }
    finally
    {
      create.SetParameter__TextureAL("BlitOriginal", null);
      create.SetParameter__BufferAL("LocalHistograms", null);
      merge.SetParameter__BufferAL("LocalHistograms", null);
      merge.SetParameter__BufferAL("Histogram", null);
      measure.SetParameter__BufferAL("Histogram", null);
      measure.SetParameter__BufferAL("Exposure", null);
      Tr2PostProcessRenderer._release(gpuResourcePool, localHistograms);
      Tr2PostProcessRenderer._release(gpuResourcePool, exposure);
    }

    GPU_REGION_END(renderContext);
    return histogram;
  }

  /**
   * Carbon RenderUpscaling (cpp:1333-1430): a display-size output in a UAV-compatible format, the exposure, reactive and
   * transparency inputs the context's dispatch requirements ask for, the camera and reprojection parameters, then the
   * context's dispatch. A result that is not OK and differs from the last one is logged.
   * Carbon declaration: Tr2PostProcessRenderer::RenderUpscaling (trinity/trinity/PostProcess/Tr2PostProcessRenderer.h:213).
   *
   * @adapted the renderer is taken, for the mask draws (drawInto); Carbon reaches its own. The dispatch parameters are a
   *   record; Carbon's camera vectors and matrices are copied in as arrays.
   * @param {object} source The render-size image, a `Tr2TextureAL`.
   * @param {object|null} depth The depth map.
   * @param {object|null} velocity The velocity map.
   * @param {object|null} opaqueColor The opaque colour.
   * @param {mat4} reprojection The scene's reprojection matrix.
   * @param {Tr2GpuResourcePool} gpuResourcePool The frame's pool.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {object} upscalingContext The upscaling context.
   * @param {object|null} dynamicExposure The dynamic exposure effect, or null.
   * @param {object} renderer The renderer the mask draws go through.
   * @returns {GpuResourceHandle} The display-size output.
   * @carbon
   */
  RenderUpscaling(source, depth, velocity, opaqueColor, reprojection, gpuResourcePool, renderContext, upscalingContext, dynamicExposure, renderer)
  {
    GPU_REGION(renderContext, "Upscaling");

    renderContext.GetEffectStateManager().ApplyStandardStates(RenderingMode.RM_FULLSCREEN);
    const { width, height } = upscalingContext.GetDisplayDimensions();

    const dispatchRequirements = upscalingContext.GetDispatchRequirements();
    const dest = gpuResourcePool.GetTempTexture__WidthHeight("Upscaled Output", width, height, Tr2PostProcessRenderer.getUavCompatibleFormat(source.GetFormat()), RENDER_TARGET | Tr2GpuUsage.UNORDERED_ACCESS);
    const dispatchParameters = { input: null, opaqueOnly: null, output: dest.Get(), depth: null, velocity: null, exposure: null, reactive: null, transparency: null };

    const wantsExposure = (dispatchRequirements & DispatchRequirements.OPTIONAL_EXPOSURE) !== 0;
    const canHaveExposure = dynamicExposure !== null;
    this.SetupExposureConversion(wantsExposure && canHaveExposure, canHaveExposure ? dynamicExposure.middleValue : 0);

    let exposureTexture = null;
    if (wantsExposure && canHaveExposure)
    {
      GPU_REGION(renderContext, "ExposureToTexture");
      this.dynamicExposureToTextureShader.SetParameter__BufferAL("ExposureBuffer", this.GetExposureBuffer(gpuResourcePool).Get());
      exposureTexture = gpuResourcePool.GetTempTexture__WidthHeight("Exposure", 1, 1, PixelFormat.PIXEL_FORMAT_R32_FLOAT, Tr2GpuUsage.SHADER_RESOURCE | Tr2GpuUsage.UNORDERED_ACCESS);
      this.dynamicExposureToTextureShader.SetParameter__TextureAL("ExposureTexture", exposureTexture.Get());
      Tr2Renderer.runComputeShader(this.dynamicExposureToTextureShader, 1, 1, 1, renderContext);
      this.dynamicExposureToTextureShader.SetParameter__TextureAL("ExposureTexture", null);
      this.dynamicExposureToTextureShader.SetParameter__BufferAL("ExposureBuffer", null);
      dispatchParameters.exposure = exposureTexture.Get();
      GPU_REGION_END(renderContext);
    }

    let reactiveMask = null;
    if (dispatchRequirements & DispatchRequirements.REACTIVE)
    {
      GPU_REGION(renderContext, "ReactiveMask");
      reactiveMask = gpuResourcePool.GetTempTexture__WidthHeight("ReactiveMask", source.GetWidth(), source.GetHeight(), PixelFormat.PIXEL_FORMAT_R8_UNORM, RENDER_TARGET);
      this._reactiveMaskEffect.SetParameter__TextureAL("OpaqueOnly", opaqueColor);
      this._reactiveMaskEffect.SetParameter__TextureAL("OpaqueAndTransparency", source);
      Tr2PostProcessRenderer.drawInto(reactiveMask.Get(), Tr2LoadAction.DONT_CARE, this._reactiveMaskEffect, renderContext, renderer);
      this._reactiveMaskEffect.SetParameter__TextureAL("OpaqueOnly", null);
      this._reactiveMaskEffect.SetParameter__TextureAL("OpaqueAndTransparency", null);
      dispatchParameters.reactive = reactiveMask.Get();
      GPU_REGION_END(renderContext);
    }

    let transparencyMask = null;
    if (dispatchRequirements & DispatchRequirements.TRANSPARENCY)
    {
      GPU_REGION(renderContext, "Transparency");
      transparencyMask = gpuResourcePool.GetTempTexture__WidthHeight("TransparencyMask", source.GetWidth(), source.GetHeight(), PixelFormat.PIXEL_FORMAT_R8_UNORM, RENDER_TARGET);
      this._transparencyMaskEffect.SetParameter__TextureAL("OpaqueOnly", opaqueColor);
      this._transparencyMaskEffect.SetParameter__TextureAL("OpaqueAndTransparency", source);
      Tr2PostProcessRenderer.drawInto(transparencyMask.Get(), Tr2LoadAction.DONT_CARE, this._transparencyMaskEffect, renderContext, renderer);
      this._transparencyMaskEffect.SetParameter__TextureAL("OpaqueOnly", null);
      this._transparencyMaskEffect.SetParameter__TextureAL("OpaqueAndTransparency", null);
      dispatchParameters.transparency = transparencyMask.Get();
      GPU_REGION_END(renderContext);
    }

    const view = Tr2Renderer.GetViewTransform();
    const projection = Tr2Renderer.GetProjectionTransform();
    const viewPosition = Tr2Renderer.GetViewPosition();
    const frameTime = blue.os.GetCurrentFrameTime();

    dispatchParameters.aspectRatio = Tr2Renderer.GetAspectRatio();
    dispatchParameters.backClip = Tr2Renderer.GetBackClip();
    dispatchParameters.frontClip = Tr2Renderer.GetFrontClip();
    dispatchParameters.fieldOfView = Tr2Renderer.GetFieldOfView();
    dispatchParameters.frameTimeDelta = CcpTime.timeAsFloat(frameTime - this._lastFrameTime) * 1000;
    dispatchParameters.preExposure = 0.4;
    dispatchParameters.currentFrameIndex = Tr2Renderer.GetCurrentFrameCounter();
    dispatchParameters.reset = false;
    // Carbon's view.GetX/GetY/GetZ are the matrix's first three rows (gl indices 0-2, 4-6, 8-10).
    dispatchParameters.cameraPos = [ viewPosition[0], viewPosition[1], viewPosition[2] ];
    dispatchParameters.cameraRight = [ view[0], view[1], view[2] ];
    dispatchParameters.cameraUp = [ view[4], view[5], view[6] ];
    dispatchParameters.cameraForward = [ view[8], view[9], view[10] ];
    dispatchParameters.projection = Array.from(projection);
    dispatchParameters.invProjection = Array.from(mat4.invert(UPSCALING_INVERSE_PROJECTION, projection));
    dispatchParameters.clipToPrevClip = Array.from(reprojection);
    dispatchParameters.prevClipToClip = Array.from(mat4.invert(UPSCALING_INVERSE_REPROJECTION, reprojection));

    dispatchParameters.depth = depth;
    dispatchParameters.input = source;
    dispatchParameters.opaqueOnly = opaqueColor;
    dispatchParameters.velocity = velocity;

    dispatchParameters.upscalingDebugView = false;
    dispatchParameters.frameGenDebugView = false;

    this._lastFrameTime = frameTime;

    GPU_REGION(renderContext, "UpscalingTechnique");
    const result = upscalingContext.Dispatch(dispatchParameters);
    if (result !== UpscalingResult.OK && lastUpscalingResult !== result)
    {
      CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("trinity"), "Upscaling dispatch failed: %d", result);
    }
    lastUpscalingResult = result;
    GPU_REGION_END(renderContext);

    if (exposureTexture !== null) gpuResourcePool.Free(exposureTexture);
    if (reactiveMask !== null) gpuResourcePool.Free(reactiveMask);
    if (transparencyMask !== null) gpuResourcePool.Free(transparencyMask);

    GPU_REGION_END(renderContext);
    return dest;
  }

  /**
   * Environment fog (cpp:1406-1433): the fog colour at half resolution,
   * blurred, then composited over `dest` with the scene colour as the original.
   *
   * @adapted the renderer is passed in for the blitter, as in Execute.
   * @param {object} dest The colour texture fog is composited into.
   * @param {object} source The scene colour before post-processing.
   * @param {Tr2GpuResourcePool} gpuResourcePool The frame's pool.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {Tr2PPFogEffect} fog The post process's fog settings.
   * @param {Tr2Renderer} renderer The renderer owning the blitter.
   * @returns {void}
   * @carbon
   */
  RenderFog(dest, source, gpuResourcePool, renderContext, fog, renderer)
  {
    GPU_REGION(renderContext, "Fog");
    renderContext.GetEffectStateManager().ApplyStandardStates(RenderingMode.RM_FULLSCREEN);

    // Fog colour.
    const colorEffect = this.fogColorEffect;
    const rt1 = gpuResourcePool.GetTempTexture__Size("Fog Color", Tr2PostProcessRenderer.scaledSize(dest, 0.5), dest.GetFormat(), RENDER_TARGET);
    const color = fog.color;

    colorEffect.SetParameter__TextureAL("BlitCurrent", dest);
    colorEffect.SetParameter__Vector4("Params", [ fog.nebulaInfluence, fog.nebulaBlur, fog.originalBrightenOnly, fog.colorInfluence ]);
    colorEffect.SetParameter__Vector4("Color", [ color[0], color[1], color[2], color[3] ]);
    try
    {
      Tr2PostProcessRenderer.drawInto(rt1.Get(), Tr2LoadAction.DONT_CARE, colorEffect, renderContext, renderer);
    }
    finally
    {
      colorEffect.SetParameter__TextureAL("BlitCurrent", null);
    }

    // Blur; Blur takes rt1 over (cpp:1420 moves it).
    const blurred = this.Blur(rt1, gpuResourcePool, renderContext, new BlurContext(), renderer);

    // Final composite.
    const composite = this.fogCompositeEffect;
    const { areaSize, areaScale, areaCenter } = fog;

    composite.SetParameter__Vector4("FogParameters", [ fog.totalAmount, fog.totalPower, fog.backgroundOcclusion, fog.intensity ]);
    composite.SetParameter__Vector4("BrightnessAdjustment", [ fog.brightnessThreshold0, fog.brightnessThreshold1, fog.brightnessAdjustmentAmount, 0 ]);
    composite.SetParameter__Vector4("BlendFunction0", [ fog.blendDistance0, fog.blendBias0, fog.blendAmount0, fog.blendPower0 ]);
    composite.SetParameter__Vector4("BlendFunction1", [ fog.blendDistance1, fog.blendBias1, fog.blendAmount1, fog.blendPower1 ]);
    composite.SetParameter__Vector4("BlendFunction2", [ fog.blendDistance2, fog.blendBias2, fog.blendAmount2, fog.blendPower2 ]);
    composite.SetParameter__Vector4("AreaSize", [ areaSize[0], areaSize[1], areaSize[2], areaScale[0] ]);
    composite.SetParameter__Vector4("AreaCenter", [ areaCenter[0], areaCenter[1], areaCenter[2], areaScale[1] ]);
    composite.SetParameter__TextureAL("BlitCurrent", blurred.Get());
    composite.SetParameter__TextureAL("BlitOriginal", source);
    try
    {
      Tr2PostProcessRenderer.drawInto(dest, Tr2LoadAction.DONT_CARE, composite, renderContext, renderer);
    }
    finally
    {
      composite.SetParameter__TextureAL("BlitCurrent", null);
      composite.SetParameter__TextureAL("BlitOriginal", null);
      Tr2PostProcessRenderer._release(gpuResourcePool, blurred);
    }
    GPU_REGION_END(renderContext);
  }

  /**
   * Temporal anti-aliasing (cpp:1435-1529): the current frame blended into a
   * ping-ponged persistent accumulator, then copied back into `dest`.
   *
   * Adapted: without dynamic exposure Carbon binds `Tr2BufferAL{}` to
   * "Exposure" (cpp:1516, 1526), and C++ picks the BUFFER overload from that
   * type, so the slot it makes is a buffer slot. A JS null carries no type, and
   * with no slot yet `Tr2Effect.SetParameter` makes a TEXTURE slot, which then
   * shadows the buffer slot dynamic exposure adds later: TAA read exposure 0
   * and drew black. So "Exposure" is sent a null only once a slot exists. The
   * permutation that runs without dynamic exposure does not read the slot, so
   * its absence draws what Carbon's empty buffer does. THIS IS A STOPGAP: the
   * cause is spelling Carbon's typed empty buffer as an untyped null, which can
   * misroute any buffer slot first set empty. The faithful fix is an uncreated
   * AL buffer that `IsBufferAL` routes by its type, and neither backend exposes
   * one neutrally yet.
   *
   * @adapted the renderer is passed in for the blitter, as in Execute. The
   *   cooldown map's initial ClearUav of a texture is refused by the WebGPU AL,
   *   which does not change the result: WebGPU creates textures zeroed, the
   *   value Carbon clears to.
   * @param {object} dest The scene colour, blended and written back.
   * @param {object|null} velocity The velocity map.
   * @param {object|null} opaqueColor The opaque colour copy; null at TAA low.
   * @param {Tr2GpuResourcePool} gpuResourcePool The frame's pool.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {Tr2PPTaaEffect} taa The post process's TAA settings.
   * @param {Tr2PPDynamicExposureEffect|null} dynamicExposure Dynamic exposure, if on.
   * @param {Tr2Renderer} renderer The renderer owning the blitter.
   * @returns {void}
   * @carbon
   */
  RenderTaa(dest, velocity, opaqueColor, gpuResourcePool, renderContext, taa, dynamicExposure, renderer)
  {
    GPU_REGION(renderContext, "TAA");
    renderContext.GetEffectStateManager().ApplyStandardStates(RenderingMode.RM_FULLSCREEN);

    const al = renderContext.GetRenderContextAL();
    const release = handle => Tr2PostProcessRenderer._release(gpuResourcePool, handle);
    const clear = texture =>
    {
      al.SetRenderTarget(0, texture);
      al.Clear({ clearColor: true, color: 0 });
    };
    const clearUav = texture => al.ClearUav(texture, new Uint32Array(4));
    const persistent = (name, format, gpuUsage, initialize) =>
      gpuResourcePool.GetPersistentTexture__WidthHeight(name, dest.GetWidth(), dest.GetHeight(), format, gpuUsage, initialize);

    const accumulationBuffer0 = persistent("TAA Accumulation 0", PixelFormat.PIXEL_FORMAT_R16G16B16A16_UNORM, RENDER_TARGET, clear);
    const accumulationBuffer1 = persistent("TAA Accumulation 1", PixelFormat.PIXEL_FORMAT_R16G16B16A16_UNORM, RENDER_TARGET, clear);
    const cooldownBuffer = persistent("TAA Cooldown", PixelFormat.PIXEL_FORMAT_R32_UINT, Tr2GpuUsage.UNORDERED_ACCESS | Tr2GpuUsage.SHADER_RESOURCE, clearUav);
    const exposure = dynamicExposure ? this.GetExposureBuffer(gpuResourcePool) : null;

    const frameCount = this._taaFrameCounter++;
    const [ input, output ] = (frameCount & 1) === 0
      ? [ accumulationBuffer0, accumulationBuffer1 ]
      : [ accumulationBuffer1, accumulationBuffer0 ];

    const effect = this.taaEffect;
    const copy = this._taaCopyEffect;

    Tr2PostProcessRenderer._SetTaaExposure(effect, dynamicExposure);
    Tr2PostProcessRenderer._SetTaaExposure(copy, dynamicExposure);

    // frame_count is a uint32_t, and that overload stores its bits (Tr2Effect.cpp:2103-2120).
    effect.SetParameter__UInt32("FrameIndex", frameCount);
    effect.SetParameter("EarlyOutThreshold", taa.earlyOutThreshold);
    effect.SetOption("QUALITY", Tr2PostProcessRenderer.getTaaQualityShaderOptionValue(taa.quality));
    effect.SetOption("DEBUG", Tr2PostProcessRenderer.getTaaDebugShaderOptionValue(taa.debug));

    const MAX_WEIGHT = Math.fround(0.96);
    effect.SetParameter("BlendWeight", Math.min(Math.fround(frameCount / (frameCount + 1)), MAX_WEIGHT));

    // The buffer overload's Tr2BufferAL{} as JS can say it; see the note above.
    const setExposure = (target, buffer) =>
    {
      if (buffer || target.GetResourceByName("Exposure")) target.SetParameter__BufferAL("Exposure", buffer);
    };

    try
    {
      effect.SetParameter__TextureAL("CurrentFrame", dest);
      effect.SetParameter__TextureAL("CurrentFrameOpaque", opaqueColor);
      effect.SetParameter__TextureAL("AccumulationBuffer", input.Get());
      effect.SetParameter__TextureAL("CooldownMap", cooldownBuffer.Get());
      effect.SetParameter__TextureAL("VelocityMap", velocity);
      setExposure(effect, Tr2PostProcessRenderer._textureOf(exposure));
      Tr2PostProcessRenderer.drawInto(output.Get(), Tr2LoadAction.DONT_CARE, effect, renderContext, renderer);

      copy.SetParameter__TextureAL("AccumulationBuffer", output.Get());
      setExposure(copy, Tr2PostProcessRenderer._textureOf(exposure));
      Tr2PostProcessRenderer.drawInto(dest, Tr2LoadAction.DONT_CARE, copy, renderContext, renderer);
    }
    finally
    {
      for (let i = 0; i < TAA_TEXTURE_NAMES.length; i++)
      {
        effect.SetParameter__TextureAL(TAA_TEXTURE_NAMES[i], null);
      }
      setExposure(effect, null);
      copy.SetParameter__TextureAL("AccumulationBuffer", null);
      setExposure(copy, null);

      release(accumulationBuffer0);
      release(accumulationBuffer1);
      release(cooldownBuffer);
      release(exposure);
    }
    GPU_REGION_END(renderContext);
  }

  /**
   * Depth of field (cpp:1598-1698): the circle of confusion, blurred to its
   * maximum when the foreground blurs too, then either the TAA-friendly bokeh
   * and a copy back, or the bokeh blend and fill.
   *
   * @adapted the renderer is passed in for the blitter, as in Execute.
   * @param {object} dest The colour texture to blur.
   * @param {Tr2GpuResourcePool} gpuResourcePool The frame's pool.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {Tr2PPDepthOfFieldEffect} depthOfField The post process's DoF settings.
   * @param {boolean} temporal Whether TAA or a temporal upscaler follows.
   * @param {number} upscalingAmount The upscaler's ratio, 1 without one.
   * @param {Tr2Renderer} renderer The renderer owning the blitter.
   * @returns {void}
   * @carbon
   */
  /**
   * Fix (shipped Bokeh.fx and BokehTAA.fx sampler state; Carbon known defect CE-503): both bokeh effects read
   * BlitCurrent at its own resolution through a static sampler declared linear minification, point magnification,
   * linear mip, so each of the bokeh's sub-texel taps snaps to a whole texel and fine detail streaks inside the blur,
   * with stepped bokeh edges. We make that sampler magnify linearly, once per effect description, before the
   * description's first draw seeds its static bindings (Tr2Material._SeedStaticBindings).
   * @param {Tr2Effect} effect A bokeh effect about to draw.
   * @returns {void}
   */
  _FixBokehColourSampler(effect)
  {
    if (effect.shader === null) return;

    const description = effect.shader.GetEffect();
    if (this._bokehSamplerFixed.has(description)) return;

    const techniques = description.techniques;
    for (let t = 0; t < techniques.length; t++)
    {
      const passes = techniques[t].passes;
      for (let p = 0; p < passes.length; p++)
      {
        const stages = passes[p].stageInputs;
        for (let s = 0; s < stages.length; s++)
        {
          for (const setup of stages[s].samplers.values())
          {
            const sampler = setup.sampler;
            if (sampler.minFilter === 2 && sampler.magFilter === 1) sampler.magFilter = 2;
          }
        }
      }
    }
    this._bokehSamplerFixed.add(description);
  }

  RenderDepthOfField(dest, gpuResourcePool, renderContext, depthOfField, temporal, upscalingAmount, renderer)
  {
    GPU_REGION(renderContext, "DepthOfField");
    renderContext.GetEffectStateManager().ApplyStandardStates(RenderingMode.RM_FULLSCREEN);

    const release = handle => Tr2PostProcessRenderer._release(gpuResourcePool, handle);
    const shape = depthOfField.GetBokehShapeString();
    const cocShader = this.depthOfFieldCoCShader;
    const cocSize = Tr2PostProcessRenderer.scaledSize(dest, depthOfField.cocScale);
    let coc = null;
    let blur = null;

    cocShader.SetParameter__Vector4("FocalInfo", [ depthOfField.focalDistance, depthOfField.focalLength, depthOfField.scale, 0 ]);
    cocShader.SetOption("COC_OUTPUT_CHANNEL_COUNT", depthOfField.foregroundBlurNeeded ? "COC_OUTPUT_CHANNEL_COUNT_2" : "COC_OUTPUT_CHANNEL_COUNT_1");

    try
    {
      if (!depthOfField.foregroundBlurNeeded)
      {
        GPU_REGION(renderContext, "CoC");

        coc = gpuResourcePool.GetTempTexture__Size("CoC", cocSize, PixelFormat.PIXEL_FORMAT_R8_UNORM, RENDER_TARGET);
        Tr2PostProcessRenderer.drawInto(coc.Get(), Tr2LoadAction.DONT_CARE, cocShader, renderContext, renderer);
        GPU_REGION_END(renderContext);
      }
      else
      {
        GPU_REGION(renderContext, "CoC");
        const coc2 = gpuResourcePool.GetTempTexture__Size("CoC", cocSize, PixelFormat.PIXEL_FORMAT_R8G8_UNORM, RENDER_TARGET);
        const { BlurType, BlurChannel, BlurProcess, BlurFinalize } = BlurContext;

        Tr2PostProcessRenderer.drawInto(coc2.Get(), Tr2LoadAction.DONT_CARE, cocShader, renderContext, renderer);
        GPU_REGION(renderContext, "CoC Blur");
        coc = this.Blur(
          coc2,
          gpuResourcePool,
          renderContext,
          BlurContext.createBlurContext(BlurType.BT_Big, BlurChannel.BC_r, BlurProcess.BP_Maximum, BlurFinalize.BF_MaxOfAllChannels),
          renderer
        );
        GPU_REGION_END(renderContext);
        GPU_REGION_END(renderContext);
      }

      const adjustedScale = Math.fround(depthOfField.scale / upscalingAmount);

      blur = gpuResourcePool.GetTempTexture__WidthHeight("Bokeh Blend", dest.GetWidth(), dest.GetHeight(), dest.GetFormat(), RENDER_TARGET);

      if (depthOfField.useTAAFriendlyBokeh)
      {
        const GOLDEN_ANGLE = Math.fround(Math.PI * (3 - Math.sqrt(5)));
        let angle = 0;
        let samplesPerPixel = 2 / 5;

        if (temporal)
        {
          // Four rotations, the same period as the TAA jitter, so TAA can
          // detect and remove some flickering (cpp:1650-1651).
          if ((this._bokehFrameCounter & 1) !== 0) angle += Math.PI;
          if ((this._bokehFrameCounter & 2) !== 0) angle += 0.5 * GOLDEN_ANGLE;
          this._bokehFrameCounter++;

          // Fewer samples per frame; the rotations accumulate four times as many (cpp:1658-1659).
          samplesPerPixel = 1 / 5;
        }

        GPU_REGION(renderContext, "Bokeh");
        const bokeh = this._depthOfFieldBokehTAAShader;

        bokeh.SetOption("BOKEH_SHAPE", shape);
        bokeh.SetParameter__TextureAL("BlitCurrent", dest);
        bokeh.SetParameter__TextureAL("CoCMap", coc.Get());
        bokeh.SetParameter__Vector4("BokehInfo", [ adjustedScale, angle, samplesPerPixel, 0 ]);
        this._FixBokehColourSampler(bokeh);
        try
        {
          Tr2PostProcessRenderer.drawInto(blur.Get(), Tr2LoadAction.DONT_CARE, bokeh, renderContext, renderer);
        }
        finally
        {
          bokeh.SetParameter__TextureAL("BlitCurrent", null);
          bokeh.SetParameter__TextureAL("CoCMap", null);
        }
        GPU_REGION_END(renderContext);

        // Copy back.
        GPU_REGION(renderContext, "Copy back");
        Tr2PostProcessRenderer.drawTextureInto(dest, Tr2LoadAction.DONT_CARE, blur.Get(), renderContext, renderer);
        GPU_REGION_END(renderContext);
      }
      else
      {
        GPU_REGION(renderContext, "Bokeh Blend");
        const blend = this.depthOfFieldBokehBlurShader;

        blend.SetParameter__TextureAL("BlitCurrent", dest);
        blend.SetParameter__TextureAL("CoCMap", coc.Get());
        blend.SetParameter__Vector4("BokehInfo", [ adjustedScale, 0, 0, 0 ]);
        blend.SetOption("BOKEH_SHAPE", shape);
        this._FixBokehColourSampler(blend);
        try
        {
          Tr2PostProcessRenderer.drawInto(blur.Get(), Tr2LoadAction.DONT_CARE, blend, renderContext, renderer);
        }
        finally
        {
          blend.SetParameter__TextureAL("BlitCurrent", null);
          blend.SetParameter__TextureAL("CoCMap", null);
        }
        GPU_REGION_END(renderContext);

        GPU_REGION(renderContext, "Bokeh Fill");
        const fill = this.depthOfFieldBokehFillShader;

        fill.SetParameter__TextureAL("BlitCurrent", blur.Get());
        fill.SetParameter__TextureAL("CoCMap", coc.Get());
        fill.SetParameter__Vector4("BokehInfo", [ adjustedScale, 0, 0, 0 ]);
        fill.SetOption("BOKEH_SHAPE", shape);
        this._FixBokehColourSampler(fill);
        try
        {
          Tr2PostProcessRenderer.drawInto(dest, Tr2LoadAction.DONT_CARE, fill, renderContext, renderer);
        }
        finally
        {
          fill.SetParameter__TextureAL("BlitCurrent", null);
          fill.SetParameter__TextureAL("CoCMap", null);
        }
        GPU_REGION_END(renderContext);
      }
    }
    finally
    {
      release(coc);
      release(blur);
    }
    GPU_REGION_END(renderContext);
  }

  /**
   * The temporal anti-aliasing sample for a frame, as a clip-space translation: four samples in turn, each scaled to
   * the render size.
   *
   * Carbon: Tr2PostProcessRenderer::GetJitter (PostProcess/Tr2PostProcessRenderer.cpp:646-657)
   *
   * @adapted the matrix is written into `out`, so a frame allocates none
   * @param {mat4} out Receives the translation.
   * @param {number} frameIndex The frame number.
   * @param {number} renderWidth Render width in pixels.
   * @param {number} renderHeight Render height in pixels.
   * @returns {mat4} `out`.
   * @carbon
   */
  static getJitter(out, frameIndex, renderWidth, renderHeight)
  {
    const sample = JITTER_SAMPLING_PATTERNS[frameIndex % JITTER_SAMPLING_PATTERNS.length];
    mat4.identity(out);
    out[12] = 2 * sample[0] / renderWidth;
    out[13] = 2 * sample[1] / renderHeight;
    return out;
  }

  /**
   * g_newBloom (cpp:23-24): the bloom a new renderer starts with.
   *
   * @adapted Carbon's is the setting "newBloom", default true; ours is fixed false and not a setting, because EVE's
   *   shaders support only the old bloom (the setting is removed).
   */
  static newBloom = false;

  // CARBON'S ANONYMOUS-NAMESPACE HELPERS (cpp:31-150, 301-509).

  /**
   * DrawInto for an effect (cpp:56-62): hint the load action, push the target,
   * draw a screen quad, pop.
   *
   * @param {object} dest The texture to render into.
   * @param {number} loadAction The colour attachment's load action (Tr2LoadAction).
   * @param {Tr2Effect} effect The effect the screen quad draws with.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {Tr2Renderer} renderer The renderer; the body does not read it.
   * @returns {void}
   */
  static drawInto(dest, loadAction, effect, renderContext, renderer)
  {
    const esm = renderContext.GetEffectStateManager();

    renderContext.RenderPassHint(new Tr2ColorAttachment(loadAction, Tr2StoreAction.STORE), null);
    esm.PushRenderTarget__TextureAL(dest);
    try
    {
      Tr2Renderer.drawScreenQuad(renderContext, effect);
    }
    finally
    {
      esm.PopRenderTarget();
    }
  }

  /**
   * DrawInto for a texture (cpp:38-44): hint the load action, push the target,
   * blit the texture, pop. Carbon overloads DrawInto; the texture form is
   * named here.
   *
   * @param {object} dest The texture to render into.
   * @param {number} loadAction The colour attachment's load action (Tr2LoadAction).
   * @param {object} src The texture to blit.
   * @param {Tr2RenderContext} renderContext The context to render with.
   * @param {Tr2Renderer} renderer The renderer; the body does not read it.
   * @returns {void}
   */
  static drawTextureInto(dest, loadAction, src, renderContext, renderer)
  {
    const esm = renderContext.GetEffectStateManager();

    renderContext.RenderPassHint(new Tr2ColorAttachment(loadAction, Tr2StoreAction.STORE), null);
    esm.PushRenderTarget__TextureAL(dest);
    try
    {
      Tr2Renderer.drawTexture(renderContext, src);
    }
    finally
    {
      esm.PopRenderTarget();
    }
  }

  /**
   * `TextureSize2D( texture.GetDesc() ) * scale` (Tr2GpuResourcePool.h:34-37):
   * each side scaled in float, truncated, and at least one.
   *
   * @param {object} texture A texture answering GetWidth and GetHeight.
   * @param {number} scale The scale.
   * @returns {{width: number, height: number}} The size.
   */
  static scaledSize(texture, scale)
  {
    const side = value => Math.max(1, Math.trunc(Math.fround(Math.fround(value) * Math.fround(scale))));

    return { width: side(texture.GetWidth()), height: side(texture.GetHeight()) };
  }

  /**
   * GetBloomDebugShaderOptionValue (cpp:73-94).
   *
   * @param {number} mode The bloom debug mode (BloomDebugMode).
   * @returns {string} The shader option value: BLOOM_DEBUG_MODE_ALL, BLOOM_DEBUG_MODE_1 to _6, or else BLOOM_DEBUG_OFF.
   */
  static getBloomDebugShaderOptionValue(mode)
  {
    switch (mode)
    {
      case BloomDebugMode.BLOOM_DEBUG_ALL: return "BLOOM_DEBUG_MODE_ALL";
      case BloomDebugMode.BLOOM_DEBUG_STEP1: return "BLOOM_DEBUG_MODE_1";
      case BloomDebugMode.BLOOM_DEBUG_STEP2: return "BLOOM_DEBUG_MODE_2";
      case BloomDebugMode.BLOOM_DEBUG_STEP3: return "BLOOM_DEBUG_MODE_3";
      case BloomDebugMode.BLOOM_DEBUG_STEP4: return "BLOOM_DEBUG_MODE_4";
      case BloomDebugMode.BLOOM_DEBUG_STEP5: return "BLOOM_DEBUG_MODE_5";
      case BloomDebugMode.BLOOM_DEBUG_STEP6: return "BLOOM_DEBUG_MODE_6";
      default: return "BLOOM_DEBUG_OFF";
    }
  }

  /**
   * GetTaaQualityShaderOptionValue (cpp:97-110).
   *
   * @param {number} quality The TAA quality: Tr2PPTaaEffect.TAA_LOW, TAA_MEDIUM or TAA_HIGH.
   * @returns {string} The shader option value: QUALITY_MEDIUM, QUALITY_HIGH, or else QUALITY_LOW.
   */
  static getTaaQualityShaderOptionValue(quality)
  {
    if (quality === Tr2PPTaaEffect.TAA_MEDIUM) return "QUALITY_MEDIUM";
    if (quality === Tr2PPTaaEffect.TAA_HIGH) return "QUALITY_HIGH";
    return "QUALITY_LOW";
  }

  /**
   * GetTaaDebugShaderOptionValue (cpp:112-123).
   *
   * @param {number} debug The TAA debug mode (Tr2PPTaaEffect.Debug).
   * @returns {string} The shader option value: DEBUG_SHOW_MOTION_VECTORS, DEBUG_SHOW_EARLY_OUT_MASK, or else
   *   DEBUG_NONE.
   */
  static getTaaDebugShaderOptionValue(debug)
  {
    if (debug === Tr2PPTaaEffect.Debug.TAA_DEBUG_MOTION_VECTORS) return "DEBUG_SHOW_MOTION_VECTORS";
    if (debug === Tr2PPTaaEffect.Debug.TAA_DEBUG_EARLY_OUT_MASK) return "DEBUG_SHOW_EARLY_OUT_MASK";
    return "DEBUG_NONE";
  }

  /**
   * GetUavCompatibleFormat (cpp:64-72): BGRA formats cannot be UAVs, so they
   * become RGBA.
   *
   * @param {number} format A `PixelFormat`.
   * @returns {number} A UAV-compatible `PixelFormat`.
   */
  static getUavCompatibleFormat(format)
  {
    if (format === PixelFormat.PIXEL_FORMAT_B8G8R8X8_UNORM || format === PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM)
    {
      return PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM;
    }
    return format;
  }

  /**
   * The destination's `PixelFormat`. Carbon's destination is always a
   * Tr2TextureAL. Our back buffer is the canvas render target, which answers
   * GetWidth and GetHeight as a texture does, but reports its format as the
   * canvas's GPU format; the AL's Carbon `GetBackBufferFormat` gives the
   * `PixelFormat` for it.
   *
   * @param {object} destination The target.
   * @param {object} al The render context AL.
   * @returns {number} A `PixelFormat`.
   */
  static destinationFormatOf(destination, al)
  {
    return destination === al.GetDefaultBackBuffer() ? al.GetBackBufferFormat() : destination.GetFormat();
  }

  /**
   * AMD FidelityFX CAS `CasSetup` (ffx_cas.h, CAS 1.0, MIT). The header is a
   * third-party dependency of Carbon, not in the checkout; this is its public
   * definition. `sharpness` 0 gives -1/8.
   *
   * @param {number} sharpness 0 to 1.
   * @param {number} inputWidth Input width in pixels.
   * @param {number} inputHeight Input height in pixels.
   * @param {number} outputWidth Output width in pixels.
   * @param {number} outputHeight Output height in pixels.
   * @returns {{const0: Float32Array, const1: Float32Array}} The two constant
   *   vectors, as floats over their packed uint bits (AMDSharpening::AsVector).
   */
  static casSetup(sharpness, inputWidth, inputHeight, outputWidth, outputHeight)
  {
    const const0 = new Float32Array(4);
    const const1 = new Float32Array(4);
    const bits1 = new Uint32Array(const1.buffer);

    // Scaling terms.
    const0[0] = inputWidth * (1 / outputWidth);
    const0[1] = inputHeight * (1 / outputHeight);
    const0[2] = 0.5 * inputWidth * (1 / outputWidth) - 0.5;
    const0[3] = 0.5 * inputHeight * (1 / outputHeight) - 0.5;

    // Sharpness value: -1 / lerp(8, 5, saturate(sharpness)).
    const saturated = Math.min(1, Math.max(0, sharpness));
    const sharp = -(1 / (8 + (5 - 8) * saturated));

    const1[0] = sharp;
    // AU1_AH2_AF2(sharp, 0): two halves packed low-first into one uint.
    bits1[1] = (num.toHalfFloat(sharp) & 0xffff) | ((num.toHalfFloat(0) & 0xffff) << 16);
    const1[2] = 8 * inputWidth * (1 / outputWidth);
    bits1[3] = 0;

    return { const0, const1 };
  }

  /**
   * Tonemapping::ApplyColorCorrection (cpp:304-321).
   *
   * @param {Tr2PPColorCorrectionEffect|null} colorCorrection The colour correction settings; null disables the
   *   option.
   * @param {Tr2Effect} effect The tonemapping effect to set.
   */
  static applyColorCorrection(colorCorrection, effect)
  {
    if (!colorCorrection)
    {
      effect.SetOption("COLOR_CORRECTION_TOGGLE", "COLOR_CORRECTION_DISABLED");
      return;
    }
    effect.SetOption("COLOR_CORRECTION_TOGGLE", "COLOR_CORRECTION_ENABLED");
    effect.SetParameter("WhiteTemperature", colorCorrection.whiteTemperature);
    effect.SetParameter("WhiteTint", colorCorrection.whiteTint);
    effect.SetParameter("ColorSaturation", colorCorrection.colorSaturation);
    effect.SetParameter("ColorContrast", colorCorrection.colorContrast);
    effect.SetParameter("ColorGamma", colorCorrection.colorGamma);
    effect.SetParameter__Vector3("ColorGain", colorCorrection.colorGain);
    effect.SetParameter__Vector3("ColorOffset", colorCorrection.colorOffset);
  }

  /**
   * Tonemapping::ApplyBloom (cpp:323-348).
   *
   * @param {Tr2PPBloomEffect|null} bloom The bloom settings; null sets a black grime texture only.
   * @param {Tr2Effect} effect The tonemapping effect to set.
   * @param {boolean} newBloom When true the bloom brightness is 1, else the bloom's brightness.
   * @param {number} debugMode The bloom debug mode (BloomDebugMode); any mode but none sets `BlitOriginal` to its own
   *   texture provider, so tonemapping is not applied on top of the debug view (cpp:330-341).
   */
  static applyBloom(bloom, effect, newBloom, debugMode)
  {
    if (!bloom)
    {
      effect.SetResourceTexture2D("Grime", "res:/texture/global/black.dds");
      return;
    }
    effect.SetParameter("GrimeWeight", bloom.grimeWeight);
    effect.SetParameter("BloomBrightness", newBloom ? 1 : bloom.brightness);
    effect.SetResourceTexture2D("Grime", bloom.grimePath);

    if (debugMode !== BloomDebugMode.BLOOM_DEBUG_NONE)
    {
      const blitCurrent = effect.GetResourceByName("BlitOriginal");
      if (blitCurrent)
      {
        const resource = BeClasses.DynamicCast(blitCurrent, TriTextureParameter);
        if (resource) effect.SetParameter__TextureProvider("BlitOriginal", resource.GetResource());
      }
    }
  }

  /**
   * Tonemapping::ApplyDynamicExposure (cpp:350-366).
   *
   * @param {Tr2PPDynamicExposureEffect|null} dynamicExposure The exposure settings; null disables the option.
   * @param {Tr2Effect} effect The tonemapping effect to set.
   * @param {number} postprocessExposureAmount The exposure in stops; ExposureAdjust is 2 to its power, plus the
   *   effect's adjustment when there is one.
   */
  static applyDynamicExposure(dynamicExposure, effect, postprocessExposureAmount)
  {
    if (!dynamicExposure)
    {
      effect.SetOption("DYNAMIC_EXPOSURE_TOGGLE", "DYNAMIC_EXPOSURE_DISABLED");
      effect.SetParameter("ExposureAdjust", Math.pow(2, postprocessExposureAmount));
      return;
    }
    effect.SetParameter("ExposureMiddleValue", dynamicExposure.middleValue);
    effect.SetParameter("ExposureInfluence", dynamicExposure.influence);
    effect.SetParameter("MinExposure", dynamicExposure.minExposure);
    effect.SetParameter("MaxExposure", dynamicExposure.maxExposure);
    effect.SetOption("DYNAMIC_EXPOSURE_TOGGLE", "DYNAMIC_EXPOSURE_ENABLED");
    effect.SetParameter("ExposureAdjust", Math.pow(2, postprocessExposureAmount + dynamicExposure.adjustment));
  }

  /**
   * Tonemapping::ApplyVignette (cpp:368-387).
   *
   * @param {Tr2PPVignetteEffect|null} vignette The vignette settings; null disables the option.
   * @param {Tr2Effect} effect The tonemapping effect to set.
   */
  static applyVignette(vignette, effect)
  {
    if (!vignette)
    {
      effect.SetOption("VIGNETTE_TOGGLE", "VIGNETTE_DISABLED");
      return;
    }
    effect.SetResourceTexture2D("VignetteShape", vignette.shapePath);
    effect.SetResourceTexture2D("VignetteDetail", vignette.detailPath);
    effect.SetParameter__Vector4("VignetteDetailSize", [ vignette.detail1Size[0], vignette.detail1Size[1], vignette.detail2Size[0], vignette.detail2Size[1] ]);
    effect.SetParameter__Vector4("VignetteDetailScroll", [ vignette.detail1Scroll[0], vignette.detail1Scroll[1], vignette.detail2Scroll[0], vignette.detail2Scroll[1] ]);
    effect.SetParameter__Vector4("VignetteColor", [ vignette.color[0], vignette.color[1], vignette.color[2], vignette.color[3] ]);
    effect.SetParameter__Vector2("VignetteIntensity", [ vignette.intensity, vignette.opacity ]);
    effect.SetParameter("VignetteSineFrequency", vignette.sineFrequency);
    effect.SetParameter__Vector2("VignetteSineRange", [ vignette.sineMinimum, vignette.sineMaximum ]);
    effect.SetOption("VIGNETTE_TOGGLE", "VIGNETTE_ENABLED");
  }

  /**
   * Tonemapping::ApplyDesatureate (cpp:389-400); Carbon's spelling is its own.
   *
   * @param {Tr2PPDesaturateEffect|null} desaturate The desaturate settings; null disables the option.
   * @param {Tr2Effect} effect The tonemapping effect to set.
   */
  static applyDesaturate(desaturate, effect)
  {
    if (!desaturate)
    {
      effect.SetOption("DESATURATE_TOGGLE", "DESATURATE_DISABLED");
      return;
    }
    effect.SetParameter("SaturationFactor", desaturate.intensity);
    effect.SetOption("DESATURATE_TOGGLE", "DESATURATE_ENABLED");
  }

  /**
   * Tonemapping::ApplyFade (cpp:402-413).
   *
   * @param {Tr2PPFadeEffect|null} fade The fade settings; null sets the fade amount to 0.
   * @param {Tr2Effect} effect The tonemapping effect to set.
   */
  static applyFade(fade, effect)
  {
    if (!fade)
    {
      effect.SetParameter("FadeAmount", 0);
      return;
    }
    effect.SetParameter__Vector4("FadeColor", [ fade.color[0], fade.color[1], fade.color[2], fade.color[3] ]);
    effect.SetParameter("FadeAmount", fade.intensity);
  }

  /**
   * Tonemapping::ApplyLuts (cpp:415-431).
   *
   * @param {Tr2PPLutEffect[]} luts The LUT effects, up to MAX_LUTS used; an empty list disables the option.
   * @param {Tr2Effect} effect The tonemapping effect to set.
   */
  static applyLuts(luts, effect)
  {
    if (!luts.length)
    {
      effect.SetOption("LUT_TOGGLE", "LUT_DISABLED");
      return;
    }
    effect.SetOption("LUT_TOGGLE", "LUT_ENABLED");
    for (let i = 0; i < MAX_LUTS; i++)
    {
      effect.SetParameter(`LUTInfluence_${i}`, i < luts.length ? luts[i].influence : 0);
      effect.SetResourceTexture2D(`TexLUT_${i}`, i < luts.length ? luts[i].path : "");
    }
  }

  /**
   * Tonemapping::ApplyAcesTonemappingMethod (cpp:433-485). The matrices are
   * built in Carbon's row-major memory with an explicit row-by-column product,
   * which is what Carbon's `Matrix * Matrix` computes, so no operand order is
   * translated.
   *
   * @param {Tr2PPTonemappingEffect} tonemapping The tonemapping settings.
   * @param {Tr2Effect} effect The tonemapping effect to set.
   */
  static applyAcesTonemappingMethod(tonemapping, effect)
  {
    effect.SetOption("TONE_MAPPING_METHOD", "TONE_MAPPING_ACES");
    effect.SetOption("SWEETENER_TOGGLE", tonemapping.useSweeteners ? "SWEETENER_ENABLED" : "SWEETENER_DISABLED");
    effect.SetParameter("AcesSlope", tonemapping.slope);
    effect.SetParameter("AcesToe", tonemapping.toe);
    effect.SetParameter("AcesShoulder", tonemapping.shoulder);
    effect.SetParameter("AcesBlackClip", tonemapping.blackClip);
    effect.SetParameter("AcesWhiteClip", tonemapping.whiteClip);

    const acesInputMat = transposeRowMajor([
      0.59719, 0.35458, 0.04823, 0, 0.07600, 0.90834, 0.01566, 0, 0.02840, 0.13383, 0.83777, 0, 0, 0, 0, 1
    ]);
    const acesOutputMat = transposeRowMajor([
      1.60475, -0.53108, -0.07367, 0, -0.10208, 1.10813, -0.00605, 0, -0.00327, -0.07276, 1.07602, 0, 0, 0, 0, 1
    ]);
    const blueCorrect = [
      0.9404372683, -0.0183068787, 0.0778696104, 0, 0.0083786969, 0.8286599939, 0.1629613092, 0, 0.0005471261, -0.0008833746, 1.0003362486, 0, 0, 0, 0, 1
    ];
    const blueCorrectInv = [
      1.06318, 0.0233956, -0.0865726, 0, -0.0106337, 1.20632, -0.19569, 0, -0.000590887, 0.00105248, 0.999538, 0, 0, 0, 0, 1
    ];
    const blueCorrection = transposeRowMajor(lerpRowsToIdentity(blueCorrect, tonemapping.blueCorrection));
    const blueCorrectionInv = transposeRowMajor(lerpRowsToIdentity(blueCorrectInv, tonemapping.blueCorrection));
    const s = tonemapping.scale;
    const scale = [ s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1 ];

    const input = transposeRowMajor(multiplyRowMajor(multiplyRowMajor(acesInputMat, blueCorrection), scale));
    const output = transposeRowMajor(multiplyRowMajor(blueCorrectionInv, acesOutputMat));

    effect.SetParameter__Matrix("AcesInputMat", Float32Array.from(input));
    effect.SetParameter__Matrix("AcesOutputMat", Float32Array.from(output));
  }

  /**
   * Tonemapping::ApplyAgxTonemappingMethod (cpp:487-490).
   *
   * @param {Tr2Effect} effect The tonemapping effect to set.
   */
  static applyAgxTonemappingMethod(effect)
  {
    effect.SetOption("TONE_MAPPING_METHOD", "TONE_MAPPING_AGX");
  }

  /**
   * Tonemapping::ApplyUncharted2TonemappingMethod (cpp:492-503).
   *
   * @param {Tr2PPTonemappingEffect} tonemapping The tonemapping settings.
   * @param {Tr2Effect} effect The tonemapping effect to set.
   */
  static applyUncharted2TonemappingMethod(tonemapping, effect)
  {
    effect.SetOption("TONE_MAPPING_METHOD", "TONE_MAPPING_UNCHARTED2");
    effect.SetParameter("ShoulderStrength", tonemapping.shoulderStrength);
    effect.SetParameter("LinearStrength", tonemapping.linearStrength);
    effect.SetParameter("LinearAngle", tonemapping.linearAngle);
    effect.SetParameter("ToeStrength", tonemapping.toeStrength);
    effect.SetParameter("ToeNumerator", tonemapping.toeNumerator);
    effect.SetParameter("ToeDenominator", tonemapping.toeDenominator);
    effect.SetParameter("WhiteScale", tonemapping.whiteScale);
  }

  /**
   * Tonemapping::ApplyNoTonemappingMethod (cpp:505-508).
   *
   * @param {Tr2Effect} effect The tonemapping effect to set.
   */
  static applyNoTonemappingMethod(effect)
  {
    effect.SetOption("TONE_MAPPING_METHOD", "TONE_MAPPING_DISABLED");
  }

  /**
   * Frees a handle that still holds a resource, and answers null for reassignment.
   *
   * @param {Tr2GpuResourcePool} gpuResourcePool The pool the handle came from.
   * @param {GpuResourceHandle|null} handle The handle, or null.
   * @returns {null} Always null.
   */
  static _release(gpuResourcePool, handle)
  {
    if (handle && handle.IsValid()) gpuResourcePool.Free(handle);
    return null;
  }

  /**
   * Sets the TAA effect's exposure parameters and option from the dynamic exposure, or turns the option off.
   *
   * @param {Tr2Effect} effect The TAA or TAA copy effect.
   * @param {object|null} dynamicExposure The dynamic exposure settings, or null.
   */
  static _SetTaaExposure(effect, dynamicExposure)
  {
    if (dynamicExposure)
    {
      effect.SetParameter("ExposureAdjust", Math.pow(2, dynamicExposure.adjustment));
      effect.SetParameter("ExposureMiddleValue", dynamicExposure.middleValue);
      effect.SetParameter("ExposureInfluence", dynamicExposure.influence);
      effect.SetOption("DYNAMIC_EXPOSURE_TOGGLE", "DYNAMIC_EXPOSURE_ENABLED");
    }
    else
    {
      effect.SetOption("DYNAMIC_EXPOSURE_TOGGLE", "DYNAMIC_EXPOSURE_DISABLED");
    }
  }

  /**
   * The texture or buffer a pooled handle holds.
   *
   * @param {object|null} handle The handle, or null when there is none.
   * @returns {object|null} What it holds, or null.
   */
  static _textureOf(handle)
  {
    return handle ? handle.Get() : null;
  }

  /**
   * The film grain shader, with its noise texture (cpp:620-624).
   *
   * @returns {Tr2Effect} A new effect.
   */
  static _createGrainShader()
  {
    const effect = new Tr2Effect();

    effect.StartUpdate();
    effect.SetEffectPathName(PostProcessEffectPaths.FilmGrain);
    effect.AddResourceTexture2D("NoiseTexture", "res:/texture/global/film_grain_noise.png");
    effect.EndUpdate();
    return effect;
  }

  /** @carbon */
  static BloomDebugMode = BloomDebugMode;

  static Quality = Quality;

  /** Bloom's Gaussian output, reused by every pass (Carbon returns it by value on the stack). */
  static _gaussianScratch = new GaussianData();

  /** The horizontal pass's white weight. */
  static _gaussianWhite = vec3.fromValues(1, 1, 1);

  /** The vertical pass's tint, as the Vector3 CalculateGaussianPassParameters takes. */
  static _gaussianTint3 = vec3.create();

  /** The vertical pass's scaled step tint. */
  static _gaussianTint4 = vec4.create();

  /** The horizontal pass direction. */
  static _gaussianHorizontal = vec2.fromValues(1, 0);

  /** The vertical pass direction. */
  static _gaussianVertical = vec2.fromValues(0, 1);

}

/** Carbon's `Transpose( Matrix )` on row-major memory. */
function transposeRowMajor(m)
{
  const out = new Array(16);
  for (let row = 0; row < 4; row++)
  {
    for (let column = 0; column < 4; column++) out[column * 4 + row] = m[row * 4 + column];
  }
  return out;
}

/** Carbon's `Matrix * Matrix` on row-major memory: out[r][c] = sum a[r][k] * b[k][c]. */
function multiplyRowMajor(a, b)
{
  const out = new Array(16).fill(0);
  for (let row = 0; row < 4; row++)
  {
    for (let column = 0; column < 4; column++)
    {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[row * 4 + k] * b[k * 4 + column];
      out[row * 4 + column] = sum;
    }
  }
  return out;
}

/**
 * The blue-correction rows lerped from identity by `amount`, as a row-major
 * matrix with identity fourth row and column (cpp:462-478).
 */
function lerpRowsToIdentity(m, amount)
{
  const out = [ 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1 ];
  for (let row = 0; row < 3; row++)
  {
    for (let column = 0; column < 3; column++)
    {
      const identity = row === column ? 1 : 0;
      out[row * 4 + column] = identity + (m[row * 4 + column] - identity) * amount;
    }
  }
  return out;
}

// Carbon gives this a chooser (Tr2PostProcessRenderer_Blue.cpp:9) but never
// registers it, so it takes no exposure metadata.
