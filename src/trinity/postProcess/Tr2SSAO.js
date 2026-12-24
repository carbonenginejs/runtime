import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Tr2SSAO.h
// Source: trinity/trinity/Tr2SSAO.cpp
// Source: trinity/trinity/Tr2SSAO_Blue.cpp
import { type } from "#schema";
import { mat4 } from "#math/mat4";
import { PixelFormat, ShaderType, Tr2GpuUsage } from "#consts/render-context";
import { Failed, Tr2BitmapDimensions, Tr2ConstantBufferAL } from "#trinityal";
import { SSAOQuality } from "../generated/trinityCore/enums.js";
import { Tr2Effect } from "../shader/Tr2Effect.js";
import { PER_OBJECT_VS, Tr2Renderer } from "../core/Tr2Renderer.js";
import { GPU_REGION, GPU_REGION_END } from "../core/Tr2GpuProfilerZone.js";
import { GpuResourceHandle } from "../core/Tr2GpuResourcePool/GpuResourceHandle.js";
import { blue } from "#blue";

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

/**
 * Carbon's SSAO: its authored settings and quality controls, and the CORTAO
 * filter that turns the depth and normal maps into the SSAOMap.
 *
 * Carbon has two filters. CORTAO is the one it runs (`m_cortaoEnabled` is set
 * in the constructor, `Tr2SSAO.cpp:20`) and the one ported here; CACAO
 * (`PerformPass`, AMD's FidelityFX CACAO) is not, so content that turns
 * CORTAO off gets no ambient occlusion.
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
   * Carbon: ~Tr2SSAO, implicit: m_cortaoConstantBuffer (trinity/trinity/Tr2SSAO.h:103).
   * @adapted Explicit Destroy replaces implicit shared_ptr member release; referenced effects and textures retain their existing lifetime policy.
   * @returns {void}
   */
  _Destructor()
  {
    this._cortaoConstantBuffer.Destroy();
  }


  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Tr2SSAO_Blue.cpp:26); chooser SSAOQualityChooser (trinity/trinity/Tr2SSAO_Blue.cpp:8). */
  @type.int32
  @type.enum("trinity.SSAOQuality")
  quality = SSAOQuality.HIGHEST;



  /** m_cortaoBentNormal (bool) [READWRITE, NOTIFY, PERSIST] */
  @type.boolean
  cortaoBentNormal = true;


  /** m_detail.zoomLevel (float) [READWRITE, PERSIST] */
  @type.float32
  zoomLevel = 5;


  /** m_detail.settings.shadowClamp (float) [READWRITE, PERSIST] */
  @type.float32
  shadowClamp = 0.98;


  /** m_detail.settings.shadowPower (float) [READWRITE, PERSIST] */
  @type.float32
  shadowPower = 2.6;


  /** m_detail.settings.shadowMultiplier (float) [READWRITE, PERSIST] */
  @type.float32
  shadowMultiplier = 1;


  /** m_cortaoBlur (bool) [READWRITE, NOTIFY] */
  @type.boolean
  cortaoBlur = true;



  /** m_cortaoEnabled (bool) [READWRITE, NOTIFY, PERSIST] */
  @type.boolean
  cortaoEnabled = true;


  /** m_detail.settings.sharpness (float) [READWRITE, PERSIST] */
  @type.float32
  sharpness = 0.5;

  /** m_detail.enabled (bool) [READWRITE] */
  @type.boolean
  enabled = true;


  /** m_cortaoMipBias (float) [READWRITE, NOTIFY] */
  @type.float32
  cortaoMipBias = -4;


  /** m_cortaoMaxBlockerSearchRadius (float) [READWRITE, NOTIFY] */
  @type.float32
  cortaoMaxBlockerSearchRadius = 0.25;


  /** m_cortaoRadius (float) [READWRITE, NOTIFY] */
  @type.float32
  cortaoRadius = 1e10;


  /** m_cortaoStrength (float) [READWRITE, NOTIFY] */
  @type.float32
  cortaoStrength = 1;


  /** m_detail.downsampled (bool) [READWRITE, NOTIFY] */
  @type.boolean
  downsampled = false;


  /** m_detail.settings.radius (float) [READWRITE, PERSIST] */
  @type.float32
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
   * CORTAO's effects and lookup table are made on the first call, as Carbon's
   * are.
   *
   * @adapted the CACAO pass (PerformPass, cpp:125-533) is not ported; with CORTAO off this answers the disabled layer's empty handle.
   * @param {object} depthBuffer The scene depth, a `Tr2TextureAL`.
   * @param {object} normalBuffer The depth pass's normal map, a `Tr2TextureAL`.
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
      // CACAO (cpp:117-121) is not ported: no ambient occlusion, as with the layer disabled (cpp:87-90).
      if (!this.cortaoEnabled) return new GpuResourceHandle();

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
    finally
    {
      GPU_REGION_END(renderContext);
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
