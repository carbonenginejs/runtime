import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Tr2SSAO.h
// Source: trinity/trinity/Tr2SSAO.cpp
// Source: trinity/trinity/Tr2SSAO_Blue.cpp
import { meta, type } from "#schema";
import { mat4 } from "#math/mat4";
import { PixelFormat, ShaderType, TextureType, Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { Failed, Tr2BitmapDimensions, Tr2BufferDescriptionAL, Tr2ConstantBufferAL } from "#trinityal";
import { SSAOQuality } from "../generated/trinityCore/enums.js";
import { Tr2Effect } from "../shader/Tr2Effect.js";
import { PER_FRAME_PS, PER_OBJECT_VS, Tr2Renderer } from "../core/Tr2Renderer.js";
import { GPU_REGION, GPU_REGION_END } from "../core/Tr2GpuProfilerZone.js";
import { GpuResourceHandle } from "../core/Tr2GpuResourcePool/GpuResourceHandle.js";
import { blue } from "#blue";
import { FfxCacao } from "./FfxCacao.js";
import { FFX_CACAO_BufferSizeInfo } from "./FFX_CACAO_BufferSizeInfo.js";
import { FFX_CACAO_Constants } from "./FFX_CACAO_Constants.js";
import { FFX_CACAO_Settings } from "./FFX_CACAO_Settings.js";

/** CORTAO's effects and lookup table (`Tr2SSAO.cpp:99, 102, 108`). */
const CORTAO_EFFECT_PATH = "res:/Graphics/Effect/Managed/Space/System/CORTAO/CORTAO.fx";
const CORTAO_BLUR_EFFECT_PATH = "res:/Graphics/Effect/Managed/Space/System/CORTAO/Blur.fx";
const CORTAO_LOOKUP_TABLE_PATH = "res:/texture/ssao/24x24x16x16.dds";

/** The SAMPLE_COUNT option per `SSAOQuality`, highest first (`Tr2SSAO.cpp:647-653`). */
const SAMPLE_COUNTS = Object.freeze([
  "SAMPLE_COUNT_16",
  "SAMPLE_COUNT_12",
  "SAMPLE_COUNT_8",
  "SAMPLE_COUNT_6",
  "SAMPLE_COUNT_4"
]);

/** sizeof( CortaoPerObjectData ) (`Tr2SSAO.h:59-86`). */
const CORTAO_PER_OBJECT_DATA_SIZE = 176;

/** The kernels' thread-group edges (`Tr2SSAO.cpp:675, 680, 689`). */
const PACK_WORK_GROUP_SIZE = 8;
const MAIN_PASS_WORK_GROUP_SIZE = 16;
const BLUR_WORK_GROUP_SIZE = 8;

/** Carbon's float literal for 2π (`Tr2SSAO.cpp:617`). */
const TWO_PI = 6.283185307179586476925286766559;

/** Every CORTAO target is computed into and then sampled. */
const CORTAO_USAGE = Tr2GpuUsage.UNORDERED_ACCESS | Tr2GpuUsage.SHADER_RESOURCE;

/** Carbon's file-local DispatchSize (`Tr2SSAO.cpp:42-45`): groups covering a size. */
function DispatchSize(tileSize, totalSize)
{
  return Math.floor((totalSize + tileSize - 1) / tileSize);
}

/** CACAO's effect (`Tr2SSAO.cpp:39`). */
const SSAO_EFFECT_PATH = "res:/graphics/effect/managed/space/System/SSAO/SSAO.fx";

/** SSAO_PASS_COUNT (`Tr2SSAO.h:36`): CACAO's four deinterleaved passes. */
const SSAO_PASS_COUNT = 4;

/** The handle of a resource not borrowed: Get answers null, and it is never freed. */
const EMPTY_HANDLE = new GpuResourceHandle();

/** Every CACAO target and its load counter are written by one kernel and read by another. */
const CACAO_USAGE = Tr2GpuUsage.UNORDERED_ACCESS | Tr2GpuUsage.SHADER_RESOURCE;

/** `"GenerateQ" + std::to_string( quality )` (`Tr2SSAO.cpp:416`), made once. */
const GENERATE_SHADERS = [ "GenerateQ0", "GenerateQ1", "GenerateQ2", "GenerateQ3" ];

/** `"EdgeSensitiveBlur" + std::to_string( blurPassCount )` (`Tr2SSAO.cpp:442`), made once; blurPassCount 0 runs none. */
const EDGE_SENSITIVE_BLUR_SHADERS = [
  "",
  "EdgeSensitiveBlur1",
  "EdgeSensitiveBlur2",
  "EdgeSensitiveBlur3",
  "EdgeSensitiveBlur4",
  "EdgeSensitiveBlur5",
  "EdgeSensitiveBlur6",
  "EdgeSensitiveBlur7",
  "EdgeSensitiveBlur8"
];

/** XMMATRIX( 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1 ) (`Tr2SSAO.cpp:167`). */
const FLIP_Z = mat4.fromValues(
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, -1, 0,
  0, 0, 0, 1);

/** Carbon's constructor gives the detail layer its effect on SSAO.fx (`Tr2SSAO.cpp:38-39`). */
function createDetailEffect()
{
  const effect = new Tr2Effect();
  effect.SetEffectPathName(SSAO_EFFECT_PATH);
  return effect;
}

/**
 * Carbon's file-local GetSettings (`Tr2SSAO.cpp:47-65`): the CACAO preset for
 * a quality and resolution, with EVE's overrides.
 *
 * @adapted writes into out where Carbon returns the settings by value, so a frame allocates nothing.
 * @param {boolean} useDownsampledSSAO Whether CACAO downsamples.
 * @param {boolean} generateNormals Whether CACAO reconstructs normals from depth.
 * @param {number} quality An `SSAOQuality` value.
 * @param {FFX_CACAO_Settings} out Receives the settings.
 * @returns {FFX_CACAO_Settings} out
 */
function GetSettings(useDownsampledSSAO, generateNormals, quality, out)
{
  const settingsIndex = quality + (useDownsampledSSAO ? 1 : 0) * (SSAOQuality.LOWEST + 1);
  out.Copy(FfxCacao.FFX_CACAO_PRESETS[settingsIndex].settings);

  out.generateNormals = generateNormals;

  // Set fade out to something large to disable it
  out.fadeOutFrom = 10;
  out.fadeOutTo = 1;

  // Set to maximum to compensate for our large scene sizes
  out.radius = 5;
  out.sharpness = 0.5;
  out.detailShadowStrength = 5;
  out.shadowPower = 2;

  return out;
}

/**
 * Carbon's SSAO: its authored settings and quality controls, and the two
 * filters that turn the depth and normal maps into the SSAOMap.
 *
 * CORTAO runs by default (`m_cortaoEnabled` is set in the constructor,
 * `Tr2SSAO.cpp:20`); with it off, CACAO runs (`PerformPass`, AMD's
 * FidelityFX CACAO, its host code in `FfxCacao.js` and the three AMD structs
 * beside it).
 */
@be.define({
  name: "Tr2SSAO",
  // Tr2SSAO.h:21-22: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "enabled", be.READWRITE ],
    [ be.ATTR_CHOOSER, "quality", be.READWRITE | be.NOTIFY | be.ENUM, "trinity.SSAOQuality" ],
    [ be.ATTR, "downsampled", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "zoomLevel", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "radius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shadowMultiplier", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shadowPower", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "shadowClamp", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sharpness", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "cortaoEnabled", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "cortaoBentNormal", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "cortaoRadius", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "cortaoStrength", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "cortaoMaxBlockerSearchRadius", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "cortaoMipBias", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "cortaoBlur", be.READWRITE | be.NOTIFY ]
  ]
})
export class Tr2SSAO extends IRoot
{
  /**
   * Releases the native by-value constant-buffer member.
   * Carbon: ~Tr2SSAO, implicit: m_constBuffers (trinity/trinity/Tr2SSAO.h:54) and m_cortaoConstantBuffer (:103).
   * @adapted Explicit Destroy replaces implicit shared_ptr member release; referenced effects and textures retain their existing lifetime policy.
   * @returns {void}
   */
  _Destructor()
  {
    for (let i = 0; i <= SSAO_PASS_COUNT; i++) this._constBuffers[i].Destroy();
    this._cortaoConstantBuffer.Destroy();
  }


  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Tr2SSAO_Blue.cpp:26); chooser SSAOQualityChooser (trinity/trinity/Tr2SSAO_Blue.cpp:8); m_detail.quality, initialized HIGHEST (Tr2SSAO.h:52). */
  @type.int32
  @type.enum("trinity.SSAOQuality")
  @meta.ui({
    group: "Settings"
  })
  quality = SSAOQuality.HIGHEST;



  /** m_cortaoBentNormal (bool) [READWRITE, NOTIFY, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "CORTAO"
  })
  cortaoBentNormal = true;


  /** m_detail.zoomLevel (float) [READWRITE, PERSIST], initialized 5 (Tr2SSAO.h:52). */
  @type.float32
  @meta.ui({
    group: "Settings"
  })
  zoomLevel = 5;


  /** m_detail.settings.shadowClamp (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Settings"
  })
  shadowClamp = 0.98;


  /** m_detail.settings.shadowPower (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Settings"
  })
  shadowPower = 2.6;


  /** m_detail.settings.shadowMultiplier (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Settings"
  })
  shadowMultiplier = 1;


  /** m_cortaoBlur (bool) [READWRITE, NOTIFY] */
  @type.boolean
  @meta.ui({
    group: "CORTAO"
  })
  cortaoBlur = true;



  /** m_cortaoEnabled (bool) [READWRITE, NOTIFY, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "CORTAO"
  })
  cortaoEnabled = true;


  /** m_detail.settings.sharpness (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Settings"
  })
  sharpness = 0.5;

  /** m_detail.enabled (bool) [READWRITE], initialized true (Tr2SSAO.h:52). */
  @type.boolean
  @meta.ui({
    group: "Settings"
  })
  enabled = true;


  /** m_cortaoMipBias (float) [READWRITE, NOTIFY] */
  @type.float32
  @meta.ui({
    group: "CORTAO"
  })
  cortaoMipBias = -4;


  /** m_cortaoMaxBlockerSearchRadius (float) [READWRITE, NOTIFY] */
  @type.float32
  @meta.ui({
    group: "CORTAO"
  })
  cortaoMaxBlockerSearchRadius = 0.25;


  /** m_cortaoRadius (float) [READWRITE, NOTIFY] */
  @type.float32
  @meta.ui({
    group: "CORTAO"
  })
  cortaoRadius = 1e10;


  /** m_cortaoStrength (float) [READWRITE, NOTIFY] */
  @type.float32
  @meta.ui({
    group: "CORTAO"
  })
  cortaoStrength = 1;


  /** m_detail.downsampled (bool) [READWRITE, NOTIFY], initialized false (Tr2SSAO.h:52). */
  @type.boolean
  @meta.ui({
    group: "Settings"
  })
  downsampled = false;


  /** m_detail.settings.radius (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Settings"
  })
  radius = 6;

  /**
   * Enables or disables Carbon's detail SSAO layer.
   *
   * @implemented
   * @param {boolean} enable True to enable the layer.
   * @carbon
   */
  Enable(enable)
  {
    this.enabled = Boolean(enable);
  }

  /**
   * Selects the detail-layer quality and resolution policy.
   *
   * @implemented
   * @param {number} quality An `SSAOQuality` value.
   * @param {boolean} downsampled True to render the layer at reduced resolution.
   * @carbon
   */
  SetQuality(quality, downsampled)
  {
    this.quality = quality;
    this.downsampled = Boolean(downsampled);
  }

  /**
   * m_detail.effect: CACAO's kernels, made with the object (`Tr2SSAO.cpp:38-39`).
   *
   * @carbon
   */
  _detailEffect = createDetailEffect();

  /**
   * m_detail.settings.detailShadowStrength (`Tr2SSAO.cpp:37`): the one detail
   * setting PerformPass reads that Blue does not expose.
   *
   * @carbon
   */
  _detailShadowStrength = 5;

  /**
   * m_constBuffers (`Tr2SSAO.h:54`): FFX_CACAO_Constants for each pass, and
   * past the last the constants of the steps that are not per pass.
   *
   * @carbon
   */
  _constBuffers = [
    new Tr2ConstantBufferAL(),
    new Tr2ConstantBufferAL(),
    new Tr2ConstantBufferAL(),
    new Tr2ConstantBufferAL(),
    new Tr2ConstantBufferAL()
  ];

  /** PerformPass's settings, made once (`Tr2SSAO.cpp:192`). */
  _cacaoSettings = new FFX_CACAO_Settings();

  /** PerformPass's buffer sizes, made once (`Tr2SSAO.cpp:129`). */
  _cacaoSize = new FFX_CACAO_BufferSizeInfo();

  /** PerformPass's shared constants, made once (`Tr2SSAO.cpp:290`). */
  _cacaoConsts = new FFX_CACAO_Constants();

  /** PerformPass's per-pass constants, made once (`Tr2SSAO.cpp:292`). */
  _cacaoConstsPP = [
    new FFX_CACAO_Constants(),
    new FFX_CACAO_Constants(),
    new FFX_CACAO_Constants(),
    new FFX_CACAO_Constants(),
    new FFX_CACAO_Constants()
  ];

  /** PerformPass's projection, made once (`Tr2SSAO.cpp:146`). */
  _cacaoProj = mat4.create();

  /** PerformPass's world-to-view matrix for normals, made once (`Tr2SSAO.cpp:146`). */
  _cacaoNormalsWorldToView = mat4.create();

  /**
   * m_cortaoInitialized: CORTAO's effects and table are made on first use.
   *
   * @carbon
   */
  _cortaoInitialized = false;

  /**
   * m_cortaoEffect: the Pack and MainPass kernels.
   *
   * @carbon
   */
  _cortaoEffect = null;

  /**
   * m_cortaoBlurEffect: the two-pass (or temporal) blur.
   *
   * @carbon
   */
  _cortaoBlurEffect = null;

  /**
   * m_cortaoLookupTable: the occlusion lookup, a 3D R16_UNORM texture.
   *
   * @carbon
   */
  _cortaoLookupTable = null;

  /**
   * m_cortaoConstantBuffer: CortaoPerObjectData.
   *
   * @carbon
   */
  _cortaoConstantBuffer = new Tr2ConstantBufferAL();

  /**
   * m_cortaoRandSeeds. Carbon never initialises them (`Tr2SSAO.h:113`), so
   * a non-temporal frame reads whatever the allocation held; zero here.
   *
   * @carbon
   */
  _cortaoRandSeeds = new Uint32Array(4);

  /**
   * Filters the depth and normal maps into the SSAO texture, or answers an
   * empty handle when the detail layer is disabled (`Tr2SSAO.cpp:84-123`).
   *
   * CORTAO's effects and lookup table are made on the first CORTAO call, as
   * Carbon's are; with CORTAO off, CACAO runs.
   *
   * @implemented
   * @param {object} depthBuffer The scene depth, a `Tr2TextureAL`.
   * @param {object|null} normalBuffer The depth pass's normal map, a `Tr2TextureAL`, or null.
   * @param {object} gpuResourcePool The driver's `Tr2GpuResourcePool`.
   * @param {object} renderContext The render context.
   * @param {boolean} temporal Whether a temporal pass (TAA or a temporal
   *   upscaler) follows, which reseeds the sampling every frame.
   * @returns {GpuResourceHandle} The SSAO texture, or an empty handle.
   * @carbon
   */
  Filter(depthBuffer, normalBuffer, gpuResourcePool, renderContext, temporal)
  {
    if (!this.enabled) return new GpuResourceHandle();

    GPU_REGION(renderContext, "SSAO");
    try
    {
      if (this.cortaoEnabled)
      {
        if (!this._cortaoInitialized)
        {
          this._cortaoEffect = new Tr2Effect();
          this._cortaoEffect.SetEffectPathName(CORTAO_EFFECT_PATH);

          this._cortaoBlurEffect = new Tr2Effect();
          this._cortaoBlurEffect.SetEffectPathName(CORTAO_BLUR_EFFECT_PATH);

          this._cortaoLookupTable = blue.resMan.GetResource(CORTAO_LOOKUP_TABLE_PATH);

          this._cortaoInitialized = true;
        }

        GPU_REGION(renderContext, "CORTAO");
        try
        {
          return this.ComputeCORTAO(depthBuffer, normalBuffer, gpuResourcePool, renderContext, temporal);
        }
        finally
        {
          GPU_REGION_END(renderContext);
        }
      }

      GPU_REGION(renderContext, "CACAO");
      try
      {
        return this.PerformPass(depthBuffer, normalBuffer, false, gpuResourcePool, renderContext);
      }
      finally
      {
        GPU_REGION_END(renderContext);
      }
    }
    finally
    {
      GPU_REGION_END(renderContext);
    }
  }

  /**
   * Binds pass `pass`'s CACAO constants, or past the last pass those of the
   * steps that are not per pass (`Tr2SSAO.cpp:79-82`).
   *
   * @adapted binds at the PER_FRAME_PS constant where Carbon calls Tr2Renderer::GetPerFramePSStartRegister, an instance method here.
   * @param {number} pass The pass, 0 to SSAO_PASS_COUNT.
   * @param {object} renderContext The render context.
   * @returns {number} An `ALResult` value.
   * @carbon
   */
  ApplyConstBuffer(pass, renderContext)
  {
    return renderContext.SetConstants(this._constBuffers[Math.min(pass, SSAO_PASS_COUNT)], ShaderType.COMPUTE_SHADER, PER_FRAME_PS);
  }

  /**
   * Carbon's private PerformPass (`Tr2SSAO.cpp:125-533`): CACAO. It
   * deinterleaves depth and normals into four quarter-offset passes, generates
   * SSAO per pass at the quality's kernel (adaptive quality first builds an
   * importance map from a base pass), blurs it edge-sensitively, and applies
   * or upscales it into the full-resolution output.
   *
   * The settings come from the quality's preset (`GetSettings`) with the
   * detail layer's radius, shadow multiplier, power, clamp, sharpness and
   * detail strength. The pool textures and the load counter Carbon holds as
   * locals are freed before returning; the output is the caller's.
   *
   * @adapted Carbon's Layer argument is this object, whose fields are m_detail's. The settings, sizes, constants and
   *   matrices are scratch made once. No scope guards: finally frees the pool resources Carbon's handles free. The
   *   constant buffers are created on the render context passed in where Carbon uses its primary render context.
   *   Carbon's Apple branch borrows persistent textures; this takes its other branch, temp textures.
   * @param {object} depthBuffer The scene depth, a `Tr2TextureAL`.
   * @param {object|null} normalBuffer The depth pass's normal map, or null.
   * @param {boolean} reuseNormals Whether the deinterleaved normals of an earlier pass are kept.
   * @param {object} gpuResourcePool The driver's `Tr2GpuResourcePool`.
   * @param {object} renderContext The render context.
   * @returns {GpuResourceHandle} The SSAO texture, or an empty handle.
   * @carbon
   */
  PerformPass(depthBuffer, normalBuffer, reuseNormals, gpuResourcePool, renderContext)
  {
    const effect = this._detailEffect;
    effect.SetOption("SSAO_INPUT_2D_TEXTURE_TYPE", depthBuffer.GetMsaaDesc().samples > 1 ? "TEXTURE_2DMS" : "TEXTURE_2D");

    const size = this._cacaoSize;
    FfxCacao.FFX_CACAO_UpdateBufferSizeInfo(depthBuffer.GetWidth(), depthBuffer.GetHeight(), this.downsampled, size);
    if (!size.importanceMapWidth || !size.importanceMapHeight)
    {
      return new GpuResourceHandle();
    }

    for (let i = 0; i <= SSAO_PASS_COUNT; i++)
    {
      if (!this._constBuffers[i].IsValid())
      {
        if (Failed(this._constBuffers[i].Create__Size(FFX_CACAO_Constants.SIZE, renderContext))) return new GpuResourceHandle();
      }
    }

    // From CACAO sample project
    const proj = Tr2Renderer.GetReversedDepthProjectionTransform(this._cacaoProj);
    // should be transpose(inverse(view)), but XMM is row-major and HLSL is column-major
    const normalsWorldToView = mat4.multiply(this._cacaoNormalsWorldToView, Tr2Renderer.GetInverseViewTransform(), FLIP_Z);

    proj[14] /= this.zoomLevel;

    const hasNormals = normalBuffer !== null && normalBuffer.IsValid();

    const settings = GetSettings(this.downsampled, !hasNormals, this.quality, this._cacaoSettings);

    settings.radius = this.radius;
    settings.shadowMultiplier = this.shadowMultiplier;
    settings.shadowPower = this.shadowPower;
    settings.shadowClamp = this.shadowClamp;
    settings.sharpness = this.sharpness;
    settings.detailShadowStrength = this._detailShadowStrength;

    const highest = settings.qualityLevel === FfxCacao.FFX_CACAO_Quality.FFX_CACAO_QUALITY_HIGHEST;
    const deinterleavedDepthTarget = gpuResourcePool.GetTempTexture("ssao_deinterleaved_depth",
      Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_2D, PixelFormat.PIXEL_FORMAT_R32_FLOAT,
        size.deinterleavedDepthBufferWidth, size.deinterleavedDepthBufferHeight, 1,
        settings.qualityLevel >= FfxCacao.FFX_CACAO_Quality.FFX_CACAO_QUALITY_MEDIUM ? 4 : 1, SSAO_PASS_COUNT),
      CACAO_USAGE);
    const deinterleavedNormalTarget = gpuResourcePool.GetTempTexture("ssao_deinterleaved_normal",
      Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_2D, PixelFormat.PIXEL_FORMAT_R8G8B8A8_SNORM,
        size.deinterleavedDepthBufferWidth, size.deinterleavedDepthBufferHeight, 1, 1, SSAO_PASS_COUNT),
      CACAO_USAGE);
    const ssaoWorkerTargetA = gpuResourcePool.GetTempTexture("ssao_worker_a",
      Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_2D, PixelFormat.PIXEL_FORMAT_R8G8_UNORM,
        size.ssaoBufferWidth, size.ssaoBufferHeight, 1, 1, SSAO_PASS_COUNT),
      CACAO_USAGE);
    const ssaoWorkerTargetB = gpuResourcePool.GetTempTexture("ssao_worker_b",
      Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_2D, PixelFormat.PIXEL_FORMAT_R8G8_UNORM,
        size.ssaoBufferWidth, size.ssaoBufferHeight, 1, 1, SSAO_PASS_COUNT),
      CACAO_USAGE);
    const importanceTargetA = highest
      ? gpuResourcePool.GetTempTexture("ssao_importance_a",
        Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_2D, PixelFormat.PIXEL_FORMAT_R8_UNORM,
          size.importanceMapWidth, size.importanceMapHeight, 1, 1, 1),
        CACAO_USAGE)
      : EMPTY_HANDLE;
    const importanceTargetB = highest
      ? gpuResourcePool.GetTempTexture("ssao_importance_b",
        Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_2D, PixelFormat.PIXEL_FORMAT_R8_UNORM,
          size.importanceMapWidth, size.importanceMapHeight, 1, 1, 1),
        CACAO_USAGE)
      : EMPTY_HANDLE;
    const outputTarget = gpuResourcePool.GetTempTexture("ssao_output",
      Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_2D, PixelFormat.PIXEL_FORMAT_R8_UNORM,
        depthBuffer.GetWidth(), depthBuffer.GetHeight(), 1, 1, 1),
      CACAO_USAGE);

    // Carbon keys the load counter on the layer's quality, not the settings'.
    const loadCounterBuffer = this.quality === SSAOQuality.HIGHEST
      ? gpuResourcePool.GetTempBuffer("ssao_load_counter",
        Tr2BufferDescriptionAL.create__Format(PixelFormat.PIXEL_FORMAT_R32_UINT, 1, CACAO_USAGE, Tr2CpuUsage.NONE))
      : EMPTY_HANDLE;

    let filtered = false;
    try
    {
      const deinterleavedDepth = deinterleavedDepthTarget.Get();
      const deinterleavedNormal = deinterleavedNormalTarget.Get();
      const ssaoWorkerA = ssaoWorkerTargetA.Get();
      const ssaoWorkerB = ssaoWorkerTargetB.Get();
      const importanceA = importanceTargetA.Get();
      const importanceB = importanceTargetB.Get();
      const output = outputTarget.Get();

      effect.SetParameter__TextureAL("g_DepthIn", depthBuffer);
      effect.SetParameter__TextureAL("g_PrepareNormalsFromNormalsInput", normalBuffer);
      effect.SetParameter__TextureAL("g_PrepareDepthsOut", deinterleavedDepth);
      effect.SetParameter__TextureAL("g_PrepareNormals_NormalOut", deinterleavedNormal);

      // SSAO pass
      effect.SetParameter__TextureAL("g_ViewspaceDepthSource", deinterleavedDepth);
      effect.SetParameter__TextureAL("g_DeinterleavedNormals", deinterleavedNormal);
      effect.SetParameter__BufferAL("g_LoadCounter", loadCounterBuffer.Get());
      effect.SetParameter__TextureAL("g_ImportanceMap", importanceA);
      effect.SetParameter__TextureAL("g_FinalSSAO", ssaoWorkerA);

      // Importance pass
      effect.SetParameter__TextureAL("g_ImportanceFinalSSAO", ssaoWorkerA);
      effect.SetParameter__TextureAL("g_ImportanceOut", importanceA);
      effect.SetParameter__TextureAL("g_ImportanceAIn", importanceA);
      effect.SetParameter__TextureAL("g_ImportanceAOut", importanceB);
      effect.SetParameter__TextureAL("g_ImportanceBIn", importanceB);
      effect.SetParameter__TextureAL("g_ImportanceBOut", importanceA);
      effect.SetParameter__BufferAL("g_ImportanceBLoadCounter", loadCounterBuffer.Get());

      // Edge sensitive blur pass
      effect.SetParameter__TextureAL("g_EdgeSensitiveBlur_Input", ssaoWorkerB);
      effect.SetParameter__TextureAL("g_EdgeSensitiveBlur_Output", ssaoWorkerA);

      // Bilateral upsample pass
      effect.SetParameter__TextureAL("g_BilateralUpscaleInput", settings.blurPassCount ? ssaoWorkerA : ssaoWorkerB);
      effect.SetParameter__TextureAL("g_BilateralUpscaleDepth", depthBuffer);
      effect.SetParameter__TextureAL("g_BilateralUpscaleDownscaledDepth", deinterleavedDepth);
      effect.SetParameter__TextureAL("g_BilateralUpscaleOutput", output);

      // Apply pass
      effect.SetParameter__TextureAL("g_ApplyFinalSSAO", settings.blurPassCount ? ssaoWorkerA : ssaoWorkerB);
      effect.SetParameter__TextureAL("g_ApplyOutput", output);

      GPU_REGION(renderContext, "Upload const buffers");
      const consts = this._cacaoConsts;
      FfxCacao.FFX_CACAO_UpdateConstants(consts, settings, size, proj, normalsWorldToView);

      for (let i = 0; i <= SSAO_PASS_COUNT; i++)
      {
        const constsPP = this._cacaoConstsPP[i].Copy(consts);

        if (i < SSAO_PASS_COUNT)
        {
          FfxCacao.FFX_CACAO_UpdatePerPassConstants(constsPP, settings, size, i);
        }

        const lock = this._constBuffers[i].Lock(renderContext);
        if (Failed(lock.result))
        {
          GPU_REGION_END(renderContext);
          return new GpuResourceHandle();
        }

        lock.data.set(constsPP.bytes);
        if (Failed(this._constBuffers[i].Unlock(renderContext)))
        {
          GPU_REGION_END(renderContext);
          return new GpuResourceHandle();
        }
      }
      GPU_REGION_END(renderContext);

      if (highest)
      {
        GPU_REGION(renderContext, "Clear load counter");
        effect.SetParameter__BufferAL("g_ClearLoadCounter_LoadCounter", loadCounterBuffer.Get());
        Tr2Renderer.runComputeShader(effect, "ClearLoadCounter", 1, 1, 1, renderContext);
        effect.SetParameter__BufferAL("g_ClearLoadCounter_LoadCounter", null);
        GPU_REGION_END(renderContext);
      }

      GPU_REGION(renderContext, "Prepare");
      if (Failed(this.ApplyConstBuffer(SSAO_PASS_COUNT, renderContext)))
      {
        GPU_REGION_END(renderContext);
        return new GpuResourceHandle();
      }

      if (settings.qualityLevel === FfxCacao.FFX_CACAO_Quality.FFX_CACAO_QUALITY_LOWEST)
      {
        const shader = this.downsampled ? "PrepareDownsampledDepthsHalf" : "PrepareNativeDepthsHalf";

        const dimX = DispatchSize(FfxCacao.FFX_CACAO_PREPARE_DEPTHS_HALF_WIDTH, size.deinterleavedDepthBufferWidth);
        const dimY = DispatchSize(FfxCacao.FFX_CACAO_PREPARE_DEPTHS_HALF_HEIGHT, size.deinterleavedDepthBufferHeight);
        Tr2Renderer.runComputeShader(effect, shader, dimX, dimY, 1, renderContext);
      }
      else
      {
        const shader = this.downsampled ? "PrepareDownsampledDepths" : "PrepareNativeDepths";

        const dimX = DispatchSize(FfxCacao.FFX_CACAO_PREPARE_DEPTHS_WIDTH, size.deinterleavedDepthBufferWidth);
        const dimY = DispatchSize(FfxCacao.FFX_CACAO_PREPARE_DEPTHS_HEIGHT, size.deinterleavedDepthBufferHeight);
        Tr2Renderer.runComputeShader(effect, shader, dimX, dimY, 1, renderContext);
      }

      if (!reuseNormals)
      {
        if (settings.generateNormals)
        {
          const shader = this.downsampled ? "PrepareDownsampledNormals" : "PrepareNativeNormals";

          const dimX = DispatchSize(FfxCacao.FFX_CACAO_PREPARE_NORMALS_WIDTH, size.deinterleavedDepthBufferWidth);
          const dimY = DispatchSize(FfxCacao.FFX_CACAO_PREPARE_NORMALS_HEIGHT, size.deinterleavedDepthBufferHeight);
          Tr2Renderer.runComputeShader(effect, shader, dimX, dimY, 1, renderContext);
        }
        else
        {
          const shader = this.downsampled ? "PrepareDownsampledNormalsFromInputNormals" : "PrepareNativeNormalsFromInputNormals";

          const dimX = DispatchSize(FfxCacao.PREPARE_NORMALS_FROM_INPUT_NORMALS_WIDTH, size.deinterleavedDepthBufferWidth);
          const dimY = DispatchSize(FfxCacao.PREPARE_NORMALS_FROM_INPUT_NORMALS_HEIGHT, size.deinterleavedDepthBufferHeight);
          Tr2Renderer.runComputeShader(effect, shader, dimX, dimY, 1, renderContext);
        }
      }
      GPU_REGION_END(renderContext);

      // Carbon known defect CE-487: DX11 and Metal refuse this unordered-access target and its mips are never made;
      // the WebGPU AL makes them on DX12's compute path (CjsWebgpuTextureAL.GenerateMipMaps).
      if (deinterleavedDepth.GetMipCount() > 1)
      {
        GPU_REGION(renderContext, "Prepare mips");
        deinterleavedDepth.GenerateMipMaps(renderContext);
        GPU_REGION_END(renderContext);
      }

      if (highest)
      {
        GPU_REGION(renderContext, "Interactive base pass");
        effect.SetParameter__TextureAL("g_SSAOOutput", ssaoWorkerA);

        const baseX = DispatchSize(FfxCacao.FFX_CACAO_GENERATE_WIDTH, size.ssaoBufferWidth);
        const baseY = DispatchSize(FfxCacao.FFX_CACAO_GENERATE_HEIGHT, size.ssaoBufferHeight);

        for (let i = 0; i < SSAO_PASS_COUNT; i++)
        {
          if (Failed(this.ApplyConstBuffer(i, renderContext)))
          {
            GPU_REGION_END(renderContext);
            return new GpuResourceHandle();
          }
          Tr2Renderer.runComputeShader(effect, "GenerateQ3Base", baseX, baseY, 1, renderContext);
        }
        GPU_REGION_END(renderContext);

        GPU_REGION(renderContext, "Importance map");
        if (Failed(this.ApplyConstBuffer(SSAO_PASS_COUNT, renderContext)))
        {
          GPU_REGION_END(renderContext);
          return new GpuResourceHandle();
        }

        const importanceX = DispatchSize(FfxCacao.IMPORTANCE_MAP_WIDTH, size.importanceMapWidth);
        const importanceY = DispatchSize(FfxCacao.IMPORTANCE_MAP_HEIGHT, size.importanceMapHeight);
        Tr2Renderer.runComputeShader(effect, "PostprocessImportanceMap", importanceX, importanceY, 1, renderContext);
        GPU_REGION_END(renderContext);
      }

      GPU_REGION(renderContext, "Main pass");
      effect.SetParameter__TextureAL("g_SSAOOutput", ssaoWorkerB);

      let dimX;
      let dimY;
      let dimZ;
      if (settings.qualityLevel <= FfxCacao.FFX_CACAO_Quality.FFX_CACAO_QUALITY_MEDIUM)
      {
        dimX = DispatchSize(FfxCacao.FFX_CACAO_GENERATE_SPARSE_WIDTH, size.ssaoBufferWidth);
        dimX = Math.floor((dimX + 4) / 5);
        dimY = DispatchSize(FfxCacao.FFX_CACAO_GENERATE_SPARSE_HEIGHT, size.ssaoBufferHeight);
        dimZ = 5;
      }
      else
      {
        dimX = DispatchSize(FfxCacao.FFX_CACAO_GENERATE_WIDTH, size.ssaoBufferWidth);
        dimY = DispatchSize(FfxCacao.FFX_CACAO_GENERATE_HEIGHT, size.ssaoBufferHeight);
        dimZ = 1;
      }

      const generateShader = GENERATE_SHADERS[Math.max(0, settings.qualityLevel - 1)];

      for (let i = 0; i < SSAO_PASS_COUNT; i++)
      {
        if (Failed(this.ApplyConstBuffer(i, renderContext)))
        {
          GPU_REGION_END(renderContext);
          return new GpuResourceHandle();
        }
        Tr2Renderer.runComputeShader(effect, generateShader, dimX, dimY, dimZ, renderContext);
      }
      GPU_REGION_END(renderContext);
      // Carbon's `loadCounterBuffer = {}` (cpp:424): the counter goes back before the blur.
      if (loadCounterBuffer.IsValid()) gpuResourcePool.Free(loadCounterBuffer);

      if (settings.blurPassCount)
      {
        GPU_REGION(renderContext, "Edge sensitive blur");

        const blurX = DispatchSize(4 * FfxCacao.FFX_CACAO_BLUR_WIDTH - 2 * settings.blurPassCount, size.ssaoBufferWidth);
        const blurY = DispatchSize(3 * FfxCacao.FFX_CACAO_BLUR_HEIGHT - 2 * settings.blurPassCount, size.ssaoBufferHeight);

        for (let i = 0; i < SSAO_PASS_COUNT; i++)
        {
          if (settings.qualityLevel === FfxCacao.FFX_CACAO_Quality.FFX_CACAO_QUALITY_LOWEST && (i === 1 || i === 2))
          {
            continue;
          }

          if (Failed(this.ApplyConstBuffer(i, renderContext)))
          {
            GPU_REGION_END(renderContext);
            return new GpuResourceHandle();
          }

          Tr2Renderer.runComputeShader(effect, EDGE_SENSITIVE_BLUR_SHADERS[settings.blurPassCount], blurX, blurY, 1, renderContext);
        }
        GPU_REGION_END(renderContext);
      }

      if (this.downsampled)
      {
        GPU_REGION(renderContext, "Bilateral upsample");
        if (Failed(this.ApplyConstBuffer(SSAO_PASS_COUNT, renderContext)))
        {
          GPU_REGION_END(renderContext);
          return new GpuResourceHandle();
        }

        const upscaleX = DispatchSize(2 * FfxCacao.FFX_CACAO_BILATERAL_UPSCALE_WIDTH, size.inputOutputBufferWidth);
        const upscaleY = DispatchSize(2 * FfxCacao.FFX_CACAO_BILATERAL_UPSCALE_HEIGHT, size.inputOutputBufferHeight);

        let shader;
        switch (settings.qualityLevel)
        {
          case FfxCacao.FFX_CACAO_Quality.FFX_CACAO_QUALITY_LOWEST:
            shader = "UpscaleBilateral5x5Half";
            break;
          case FfxCacao.FFX_CACAO_Quality.FFX_CACAO_QUALITY_LOW:
          case FfxCacao.FFX_CACAO_Quality.FFX_CACAO_QUALITY_MEDIUM:
            shader = "UpscaleBilateral5x5NonSmart";
            break;
          default:
            shader = "UpscaleBilateral5x5Smart";
        }

        Tr2Renderer.runComputeShader(effect, shader, upscaleX, upscaleY, 1, renderContext);
        GPU_REGION_END(renderContext);
      }
      else
      {
        GPU_REGION(renderContext, "Apply");
        if (Failed(this.ApplyConstBuffer(SSAO_PASS_COUNT, renderContext)))
        {
          GPU_REGION_END(renderContext);
          return new GpuResourceHandle();
        }

        const applyX = DispatchSize(FfxCacao.FFX_CACAO_APPLY_WIDTH, size.inputOutputBufferWidth);
        const applyY = DispatchSize(FfxCacao.FFX_CACAO_APPLY_HEIGHT, size.inputOutputBufferHeight);

        let shader;
        switch (settings.qualityLevel)
        {
          case FfxCacao.FFX_CACAO_Quality.FFX_CACAO_QUALITY_LOWEST:
            shader = "NonSmartHalfApply";
            break;
          case FfxCacao.FFX_CACAO_Quality.FFX_CACAO_QUALITY_LOW:
            shader = "NonSmartApply";
            break;
          default:
            shader = "Apply";
        }

        Tr2Renderer.runComputeShader(effect, shader, applyX, applyY, 1, renderContext);
        GPU_REGION_END(renderContext);
      }

      effect.SetParameter__TextureAL("g_DepthIn", null);
      effect.SetParameter__TextureAL("g_PrepareNormalsFromNormalsInput", null);
      effect.SetParameter__TextureAL("g_PrepareDepthsOut", null);
      effect.SetParameter__TextureAL("g_PrepareNormals_NormalOut", null);

      // SSAO pass
      effect.SetParameter__TextureAL("g_ViewspaceDepthSource", null);
      effect.SetParameter__TextureAL("g_DeinterleavedNormals", null);
      effect.SetParameter__BufferAL("g_LoadCounter", loadCounterBuffer.Get());
      effect.SetParameter__TextureAL("g_ImportanceMap", null);
      effect.SetParameter__TextureAL("g_FinalSSAO", null);

      // Importance pass
      effect.SetParameter__TextureAL("g_ImportanceFinalSSAO", null);
      effect.SetParameter__TextureAL("g_ImportanceOut", null);
      effect.SetParameter__TextureAL("g_ImportanceAIn", null);
      effect.SetParameter__TextureAL("g_ImportanceAOut", null);
      effect.SetParameter__TextureAL("g_ImportanceBIn", null);
      effect.SetParameter__TextureAL("g_ImportanceBOut", null);
      effect.SetParameter__BufferAL("g_ImportanceBLoadCounter", loadCounterBuffer.Get());

      // Edge sensitive blur pass
      effect.SetParameter__TextureAL("g_EdgeSensitiveBlur_Input", null);
      effect.SetParameter__TextureAL("g_EdgeSensitiveBlur_Output", null);

      // Bilateral upsample pass
      effect.SetParameter__TextureAL("g_BilateralUpscaleInput", null);
      effect.SetParameter__TextureAL("g_BilateralUpscaleDepth", null);
      effect.SetParameter__TextureAL("g_BilateralUpscaleDownscaledDepth", null);
      effect.SetParameter__TextureAL("g_BilateralUpscaleOutput", null);

      // Apply pass
      effect.SetParameter__TextureAL("g_ApplyFinalSSAO", null);
      effect.SetParameter__TextureAL("g_ApplyOutput", null);

      filtered = true;
      return outputTarget;
    }
    finally
    {
      gpuResourcePool.Free(deinterleavedDepthTarget);
      gpuResourcePool.Free(deinterleavedNormalTarget);
      gpuResourcePool.Free(ssaoWorkerTargetA);
      gpuResourcePool.Free(ssaoWorkerTargetB);

      // A handle that holds nothing, unborrowed or already given back, has nothing to free.
      if (importanceTargetA.IsValid()) gpuResourcePool.Free(importanceTargetA);
      if (importanceTargetB.IsValid()) gpuResourcePool.Free(importanceTargetB);
      if (loadCounterBuffer.IsValid()) gpuResourcePool.Free(loadCounterBuffer);
      if (!filtered) gpuResourcePool.Free(outputTarget);
    }
  }

  /**
   * Carbon's private ComputeCORTAO (`Tr2SSAO.cpp:540-714`): packs depth and
   * normals into a mipped R32_FLOAT texture, runs the main pass into the
   * output, and blurs it twice through a second target.
   *
   * The pool textures Carbon holds as locals (the packed buffer, the blur
   * buffer) are freed before returning; the output is the caller's.
   *
   * Adapted in two places. The constants bind at `PER_OBJECT_VS`, the value
   * of Carbon's static `Tr2Renderer::GetPerObjectVSStartRegister()`, which is
   * an instance method here. The view, projection and clip planes come from
   * the render context, which holds Tr2Renderer's camera state in this
   * runtime.
   *
   * @adapted no scope guards: finally frees the pool textures Carbon's handles free. The
   *   constant buffer is created on the render context passed in where Carbon uses its primary render context, and
   *   binds at the PER_OBJECT_VS constant where Carbon calls Tr2Renderer::GetPerObjectVSStartRegister. Carbon's lock
   *   block is the method _FillCortaoPerObjectData.
   * @param {object} depthBuffer The scene depth.
   * @param {object} normalBuffer The normal map.
   * @param {object} gpuResourcePool The driver's pool.
   * @param {object} renderContext The render context.
   * @param {boolean} temporal Whether to reseed and blur temporally.
   * @returns {GpuResourceHandle} The SSAO texture, or an empty handle.
   * @carbon
   */
  ComputeCORTAO(depthBuffer, normalBuffer, gpuResourcePool, renderContext, temporal)
  {
    const width = depthBuffer.GetWidth();
    const height = depthBuffer.GetHeight();

    // One mip per halving while the larger side stays at least 32, up to 8.
    let mipLevels = 1;
    let res = Math.max(width, height);

    for (; mipLevels < 8; mipLevels++)
    {
      res = Math.floor(res / 2);
      if (res < 32) break;
    }

    const packedBuffer = gpuResourcePool.GetTempTexture("cortao_packed",
      Tr2BitmapDimensions.create__WidthHeightMipCountFormat(width, height, mipLevels, PixelFormat.PIXEL_FORMAT_R32_FLOAT), CORTAO_USAGE);
    const packed = packedBuffer.Get();

    try
    {
      if (!this._cortaoConstantBuffer.IsValid())
      {
        if (Failed(this._cortaoConstantBuffer.Create__Size(CORTAO_PER_OBJECT_DATA_SIZE, renderContext)))
        {
          return new GpuResourceHandle();
        }
      }

      const { result, data } = this._cortaoConstantBuffer.Lock(renderContext);

      if (Failed(result)) return new GpuResourceHandle();

      this._FillCortaoPerObjectData(new DataView(data.buffer, data.byteOffset, CORTAO_PER_OBJECT_DATA_SIZE), width, height, packed.GetMipCount(), temporal, renderContext);

      if (Failed(this._cortaoConstantBuffer.Unlock(renderContext))) return new GpuResourceHandle();
      if (Failed(renderContext.SetConstants(this._cortaoConstantBuffer, ShaderType.COMPUTE_SHADER, PER_OBJECT_VS))) return new GpuResourceHandle();

      const outputFormat = this.cortaoBentNormal ? PixelFormat.PIXEL_FORMAT_R8G8B8A8_SNORM : PixelFormat.PIXEL_FORMAT_R8_UNORM;
      const outputTarget = gpuResourcePool.GetTempTexture__WidthHeight("cortao_output", width, height, outputFormat, CORTAO_USAGE);
      const output = outputTarget.Get();
      const bentNormal = this.cortaoBentNormal ? "BENT_NORMAL_ENABLED" : "BENT_NORMAL_DISABLED";
      const cortao = this._cortaoEffect;

      cortao.SetOption("SAMPLE_COUNT", SAMPLE_COUNTS[this.quality]);
      cortao.SetOption("BENT_NORMAL", bentNormal);

      cortao.SetParameter__TextureAL("NormalBuffer", normalBuffer);
      cortao.SetParameter__TextureAL("DepthBuffer", depthBuffer);

      // Every mip slot is set, "to ensure no warnings produced by unset
      // resources" (Tr2SSAO.cpp:659-665); past the last mip they repeat it.
      for (let i = 0; i < 8; i++)
      {
        cortao.SetParameter__TextureAL(`PackedOutputBuffer${i}`, packed, Math.min(i, packed.GetMipCount() - 1));
      }

      cortao.SetParameter__TextureAL("PackedBuffer", packed);
      cortao.SetParameter__TextureProvider("LookupTable", this._cortaoLookupTable);
      cortao.SetParameter__TextureAL("OutputBuffer", output);

      GPU_REGION(renderContext, "Pack");
      Tr2Renderer.runComputeShader(cortao, "Pack", DispatchSize(PACK_WORK_GROUP_SIZE, width), DispatchSize(PACK_WORK_GROUP_SIZE, height), 1, renderContext);
      GPU_REGION_END(renderContext);
      GPU_REGION(renderContext, "Main pass");
      Tr2Renderer.runComputeShader(cortao, "MainPass", DispatchSize(MAIN_PASS_WORK_GROUP_SIZE, width), DispatchSize(MAIN_PASS_WORK_GROUP_SIZE, height), 1, renderContext);
      GPU_REGION_END(renderContext);

      if (this.cortaoBlur)
      {
        const blurBuffer = gpuResourcePool.GetTempTexture("cortao_blur",
          Tr2BitmapDimensions.create__WidthHeightMipCountFormat(width, height, 1, outputFormat), CORTAO_USAGE);
        const blur = this._cortaoBlurEffect;
        const groupsX = DispatchSize(BLUR_WORK_GROUP_SIZE, width);
        const groupsY = DispatchSize(BLUR_WORK_GROUP_SIZE, height);

        try
        {
          GPU_REGION(renderContext, "Blur");
          blur.SetParameter__TextureAL("PackedDataBuffer", packed);
          blur.SetOption("BENT_NORMAL", bentNormal);

          GPU_REGION(renderContext, "Pass 1");
          blur.SetOption("MODE", temporal ? "MODE_TEMPORAL" : "MODE_PASS1");
          blur.SetParameter__TextureAL("SSAOInputBuffer", output);
          blur.SetParameter__TextureAL("SSAOOutputBuffer", blurBuffer.Get());
          Tr2Renderer.runComputeShader(blur, "Blur", groupsX, groupsY, 1, renderContext);
          GPU_REGION_END(renderContext);

          GPU_REGION(renderContext, "Pass 2");
          blur.SetOption("MODE", temporal ? "MODE_TEMPORAL" : "MODE_PASS2");
          blur.SetParameter__TextureAL("SSAOInputBuffer", blurBuffer.Get());
          blur.SetParameter__TextureAL("SSAOOutputBuffer", output);
          Tr2Renderer.runComputeShader(blur, "Blur", groupsX, groupsY, 1, renderContext);
          GPU_REGION_END(renderContext);
          GPU_REGION_END(renderContext);
        }
        finally
        {
          gpuResourcePool.Free(blurBuffer);
        }
      }

      return outputTarget;
    }
    finally
    {
      gpuResourcePool.Free(packedBuffer);
    }
  }

  /**
   * Fills CortaoPerObjectData (`Tr2SSAO.h:59-86`) as Carbon's lock block does
   * (`Tr2SSAO.cpp:569-636`).
   *
   * Carbon's `_rc` is element `(r - 1) * 4 + (c - 1)` here: the row-major and
   * column-major byte layouts coincide. Near and far are read from the back
   * and front clip, as Carbon reads them (`Tr2SSAO.cpp:575-576`); with
   * Tr2Renderer's clip derivation (`Tr2Renderer.cpp:81-82`) that hands the
   * shader far as "near" and near as "far", which is what linearises a
   * reversed depth buffer.
   *
   * @param {DataView} view The locked buffer.
   * @param {number} width Render width.
   * @param {number} height Render height.
   * @param {number} mipCount The packed buffer's mip count.
   * @param {boolean} temporal Whether to reseed.
   * @param {object} renderContext The context holding the view and projection.
   */
  _FillCortaoPerObjectData(view, width, height, mipCount, temporal, renderContext)
  {
    const viewMatrix = Tr2Renderer.GetViewTransform();
    const projection = Tr2Renderer.GetProjectionTransform();
    const inverseProjection = mat4.inverseCarbon(mat4.create(), projection);

    const nearPlane = Math.fround(Tr2Renderer.GetBackClip());
    const farPlane = Math.fround(Tr2Renderer.GetFrontClip());

    const floats = (offset, ...values) => values.forEach((value, index) => view.setFloat32(offset + index * 4, value, true));
    const uints = (offset, ...values) => values.forEach((value, index) => view.setUint32(offset + index * 4, value >>> 0, true));

    // resolution
    floats(0, width, height, 1 / width, 1 / height);

    // projectionParams
    floats(16,
      0.5 * projection[0],
      -0.5 * projection[5],
      -0.5 + projection[8] * 0.5,
      -0.5 + projection[9] * -0.5);

    // unprojectParams
    floats(32,
      2 * inverseProjection[0],
      -2 * inverseProjection[5],
      -inverseProjection[0] + inverseProjection[12],
      inverseProjection[5] - inverseProjection[13]);

    // depthParams, radius, normalBias
    floats(48,
      (nearPlane - farPlane) / (nearPlane * farPlane),
      1 / nearPlane,
      this.cortaoRadius,
      inverseProjection[0] * Math.SQRT2 / width);

    const maxApparentCircleRadius = this.cortaoMaxBlockerSearchRadius * 2 * Math.min(inverseProjection[0], inverseProjection[5]);
    const circleBias = Math.log2(projection[0] * width * 0.5);

    // maxApparentCircleRadiusCoefficient, mipBias, radiusMultiplier, lookupOccluderRadiusScale
    floats(64,
      maxApparentCircleRadius / Math.sqrt(maxApparentCircleRadius * maxApparentCircleRadius + 1),
      this.cortaoMipBias + circleBias,
      this.cortaoStrength,
      1);

    // Carbon adds the C runtime's rand(), 0..RAND_MAX (32767 on MSVC).
    if (temporal)
    {
      for (let i = 0; i < 4; i++)
      {
        this._cortaoRandSeeds[i] = this._Hash(this._cortaoRandSeeds[i] + carbonRandom.crtRand());
      }
    }

    // randomVectorSeedX, randomVectorSeedY, randomAngleOffset, inverseMaxSlopeWeight
    uints(80, this._cortaoRandSeeds[0], this._cortaoRandSeeds[1]);
    floats(88,
      Math.fround(TWO_PI / Math.fround(0xFFFFFFFF)) * Math.fround(this._cortaoRandSeeds[2]),
      1 / 5);

    // The view without its translation, after a bias taking [0, 1] to
    // [-1, +1]. Carbon's row-vector `biasMatrix * normalMatrix`, with
    // biasMatrix = ScalingMatrix( 2 ) * TranslationMatrix( -1 ), is gl-matrix's
    // `normalMatrix * biasMatrix`; the same bytes, then transposed.
    const normalMatrix = mat4.copy(mat4.create(), viewMatrix);

    normalMatrix[12] = 0;
    normalMatrix[13] = 0;
    normalMatrix[14] = 0;

    const biasMatrix = mat4.fromValues(
      2, 0, 0, 0,
      0, 2, 0, 0,
      0, 0, 2, 0,
      -1, -1, -1, 1);
    const biased = mat4.multiply(mat4.create(), normalMatrix, biasMatrix);

    floats(96, ...mat4.transpose(biased, biased));

    // mipCount and the three padding words
    uints(160, mipCount, 0, 0, 0);
  }

  /**
   * Carbon: Hash (trinity/trinity/Tr2SSAO.h:115).
   * Carbon: Hash (trinity/trinity/Tr2SSAO.cpp:535-538).
   * Private instance bit-mix for per-frame/per-pixel sampling, preserving
   * uint32 multiplication wrap with imul.
   *
   * @implemented
   * @param {number} n The value to mix, taken as uint32.
   * @returns {number} n * (n ^ (n >> 15)), wrapped to uint32.
   * @carbon
   */
  _Hash(n)
  {
    const value = n >>> 0;
    return Math.imul(value, value ^ (value >>> 15)) >>> 0;
  }

  static SSAOQuality = SSAOQuality;

}

// Carbon's chooser lists the qualities lowest first.
