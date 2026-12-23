// Source: trinity/trinity/Tr2LightManager.h + Tr2LightManager.cpp
//
// The local-light manager: collects per-light records from every
// ITr2LightOwner during the scene gather, culls and premultiplies them,
// selects the volumetric set, packs the light buffer, and uploads it. The
// per-tile light lists are built on the GPU by computelightlists
// (DoUpdateLists); LightBuffer and LightIndexBuffer are the globals the
// shaders read. The shadow atlas texture and the raytraced path are not made.
//
// SHIPPING BEHAVIOUR PIN: Carbon ships with g_useDynamicLightsShadows =
// false (cpp:21-22, a TRI_REGISTER_SETTING - runtime-mutable, hence the
// static below rather than a constant). With it false, ResolveLightData
// returns after the volumetric pass (cpp:568-571) and AddLight always
// strips FLAG_CASTS_SHADOWS (cpp:451-458). The caster/atlas CPU half IS
// ported (settings derivation, guillotine packer, five-pass fit, packed
// 10-bit offsets) and sits behind the same setting; only its GPU
// realization (the pooled D32 atlas texture, cpp:703-706) stays the
// abstraction layer's.
//
// Carbon's thread-local gather vectors (safe under Tr2ParallelFor,
// EveSpaceScene.cpp:1410) collapse to one array: the JS gather is
// sequential. The file-static singleton is getOrCreateInstance; a manager
// can still be constructed directly for CPU-only use and tests.
//
// The packing below follows Carbon's PerLightData layout, packed flag word,
// premultiply and fade band.

import { exposure as be } from "#be";
import { meta, type, SettingCategory } from "#schema";
import { TriDevice } from "../device/TriDevice.js";
import { blue } from "#blue";
import { num } from "#math/num";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { PixelFormat, ShaderType, Tr2GpuUsage } from "#consts/render-context";
import { Tr2LightFlags } from "#consts/graphics";
import { ShadowQuality } from "../../generated/trinityCore/enums.js";
import { LightingQuality, ReflectionQuality } from "./enums.js";
import { Tr2TextureArray } from "../Tr2TextureArray/index.js";
import { Tr2GpuBuffer } from "../device/Tr2GpuBuffer.js";
import { Tr2GpuStructuredBuffer } from "../device/Tr2GpuStructuredBuffer.js";
import { Tr2Renderer, PER_FRAME_PS } from "../Tr2Renderer.js";
import { Tr2RenderUtils } from "../Tr2RenderUtils.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { Tr2VariableStore } from "../variable/Tr2VariableStore.js";
import { Tr2Effect } from "../../shader/Tr2Effect.js";
import { Succeeded, Tr2ConstantBufferAL, Tr2ConstantUsageAL } from "#trinityal";
import { TriVariableContentType } from "../../generated/trinityCore/enums.js";
import { trinity } from "../../CjsTrinity.js";
import { Tr2DeviceResource } from "../device/Tr2DeviceResource.js";
import { FLOAT_MAX } from "../view/TriFrustum.js";
import { CcpStaticStatisticsEntry } from "../../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsType_t } from "../../../global/consts/ccpStatistics.js";

/** Carbon: lightsGathered (trinity/trinity/Tr2LightManager.cpp:24). */
const lightsGathered = new CcpStaticStatisticsEntry("Trinity/Tr2LightManager/lightsGathered", true, CcpStatisticsType_t.CST_COUNTER_LOW, "How many lights were pushed to GPU");

// Tr2LightManager.cpp:30-48 - copied verbatim; the buffer sizes are the ABI
// the AL uploads against.
const LIGHT_BUFFER_SIZE = 1024;
const INDEX_BUFFER_SIZE = 8 * 1024 * 1024;
const CUTOFF_PIXEL_SIZE = 7;
const FADE_SIZE = 5;
const MAX_NUM_VOLUMETRIC_LIGHTS = 16;
const MAX_NUM_SHADOWCASTING_LIGHTS = 16;
const HIGH_QUALITY_ATLAS_SIZE_LOG2 = 14;
const HIGH_QUALITY_ATLAS_ENTRY_MAX_SIZE = 1 << 13;
const FLOATS_PER_LIGHT = 12; // 48 bytes / 3 RGBA32 texels
const BYTES_PER_LIGHT = FLOATS_PER_LIGHT * 4;
// Tr2LightManager.cpp:39-40 - the light-list tiles, 16x16 pixels.
const TILE_WIDTH = 16;
const TILE_HEIGHT = 16;

// PerFrameData (Tr2LightManager.cpp:50-64), in 32-bit words: viewInverse and
// projInverse (transposed), cameraPos and a pad, then width, height, tilesX,
// tilesY, lightCount, indexBufferSize and two pads. 176 bytes.
const PER_FRAME_VIEW_INVERSE = 0;
const PER_FRAME_PROJ_INVERSE = 16;
const PER_FRAME_CAMERA_POS = 32;
const PER_FRAME_WIDTH = 36;
const PER_FRAME_HEIGHT = 37;
const PER_FRAME_TILES_X = 38;
const PER_FRAME_TILES_Y = 39;
const PER_FRAME_LIGHT_COUNT = 40;
const PER_FRAME_INDEX_BUFFER_SIZE = 41;
const PER_FRAME_WORDS = 44;

/** CCP_ALIGN: round up to a power-of-two alignment. */
function align(value, alignment)
{
  return (value + alignment - 1) & ~(alignment - 1);
}

/**
 * Carbon's anonymous-namespace CalculateShadowMapAtlasSettings (cpp:92-122).
 *
 * Ported branch for branch, including the SHADOW_RAYTRACED quirk: it zeroes
 * with SHADOW_DISABLED but then re-enters the != DISABLED block, so
 * `entryMinSizeLog2 = 0 - 10` wraps unsigned (4294967286) and
 * `1 << entryMinSizeLog2` shifts by that count. MSVC x86 masks the shift
 * count by 31 and SO DOES JavaScript's << - writing the arithmetic plainly
 * reproduces Carbon's shipping behaviour exactly (entryMinSize 1<<22,
 * entryMaxSize 8192 >> 14 = 0).
 *
 * @param {number} shadowQuality ShadowQuality ordinal.
 * @returns {object} ShadowMapAtlasSettings (actualTextureSize starts 0).
 */
function calculateShadowMapAtlasSettings(shadowQuality)
{
  const settings = {
    actualTextureSize: 0,
    sizeLog2: 0,
    size: 0,
    entryMinSizeLog2: 0,
    entryMinSize: 0,
    entryInverseScaleFactorLog2: 0,
    entryMaxSize: 0
  };
  switch (shadowQuality)
  {
    case ShadowQuality.SHADOW_DISABLED:
    case ShadowQuality.SHADOW_RAYTRACED:
      break;
    case ShadowQuality.SHADOW_LOW:
      settings.sizeLog2 = HIGH_QUALITY_ATLAS_SIZE_LOG2 - 2;
      break;
    case ShadowQuality.SHADOW_HIGH:
      settings.sizeLog2 = HIGH_QUALITY_ATLAS_SIZE_LOG2;
      break;
  }
  if (shadowQuality !== ShadowQuality.SHADOW_DISABLED)
  {
    settings.size = 1 << settings.sizeLog2;
    settings.entryMinSizeLog2 = (settings.sizeLog2 - 10) >>> 0;
    settings.entryMinSize = 1 << settings.entryMinSizeLog2;
    settings.entryInverseScaleFactorLog2 = HIGH_QUALITY_ATLAS_SIZE_LOG2 - settings.sizeLog2;
    settings.entryMaxSize = HIGH_QUALITY_ATLAS_ENTRY_MAX_SIZE >> settings.entryInverseScaleFactorLog2;
  }
  return settings;
}

// Carbon packs these halves through Float_16(...) (Tr2LightManager.cpp:297, :328-329), which num.toHalfFloat ports.
const toHalf = num.toHalfFloat;

/**
 * Owns the frame's local-light records, their selection, and the packed light-buffer bytes the abstraction layer uploads.
 *
 * @carbon
 */
@meta.define({
  name: "Tr2LightManager",
  carbon: "Tr2LightManager",
  inherit: [ Tr2DeviceResource ]
})
export class Tr2LightManager extends Tr2DeviceResource
{
  /** m_lightData after the TLS flatten: the frame's accepted records, copied by value as std::vector::push_back does. @carbon */
  @type.array({ kind: "rawStruct", className: "Tr2LightManager::PerLightData" })
  _records = [];

  /** m_volumetricLights: indices into _records. @carbon */
  @type.uint32.array()
  _volumetricLights = [];

  /** m_shadowCastingLights: indices into _records. @carbon */
  @type.uint32.array()
  _shadowCastingLights = [];

  /** m_frustum, held by reference where SetFrustum copies; the frame frustum does not change during the gather. @carbon */
  _frustum = null;

  /** m_adjustedCutoff (float) @carbon */
  @type.float32
  _adjustedCutoff = CUTOFF_PIXEL_SIZE;

  /** m_currentSpaceSceneShadowQuality (ShadowQuality) @carbon */
  @type.int32
  _currentSpaceSceneShadowQuality = ShadowQuality.SHADOW_DISABLED;

  /** nextFrameShadowQuality (h:196): a bitmask of every scene's requested quality this frame. @carbon */
  @type.uint32
  _nextFrameShadowQuality = 0;

  /** m_currentFrameCounter (uint64_t) @carbon */
  _currentFrameCounter = -1;

  /** Carbon m_lightingQuality (Tr2LightManager.h:266): the lighting quality the lights filter on, HIGH by default. */
  @type.int32
  @type.enum("trinity.LightingQuality")
  _lightingQuality = LightingQuality.HIGH;

  /**
   * Carbon m_reflectionQuality (Tr2LightManager.h:267): the reflection quality a reflection view's lights filter on,
   * OFF by default.
   */
  @type.int32
  @type.enum("trinity.ReflectionQuality")
  _reflectionQuality = ReflectionQuality.OFF;

  /** m_ShadowMap (h:200-205): the atlas settings, the guillotine node tree, and the quality the atlas was last sized for. @carbon */
  _shadowMap = {
    atlasSettings: calculateShadowMapAtlasSettings(ShadowQuality.SHADOW_DISABLED),
    atlasNodes: [],
    qualityUsedByAtlas: ShadowQuality.SHADOW_DISABLED
  };

  /** The packed PerLightData buffer, 48 bytes (3 RGBA32 texels) a light, built by ResolveLightData and uploaded by the AL. */
  @type.float32Array
  _packed = new Float32Array(LIGHT_BUFFER_SIZE * FLOATS_PER_LIGHT);

  /** A Uint32Array view over _packed. */
  @type.uint32Array
  _packedBits = new Uint32Array(this._packed.buffer);

  /** The number of lights packed into _packed. */
  _packedCount = 0;

  /** @adapted Temporary non-compute list producer; see _UpdateCpuLightLists. */
  _cpuLightLists = false;

  /** The flags the CPU lists were built with, one per light. */
  _cpuListFlags = new Uint16Array(0); // alloc: empty until the first build
  /** The CPU light-list grid width, in tiles. */
  _cpuListWidth = 0;
  /** The CPU light-list grid height, in tiles. */
  _cpuListHeight = 0;
  /** Whether the CPU lists must be rebuilt. */
  _cpuListDirty = true;

  /** The view and projection the CPU lists were built with; a change rebuilds them. */
  _cpuListView = new Float32Array(16); // alloc: the manager's own state
  /** See _cpuListView. */
  _cpuListProjection = new Float32Array(16); // alloc: the manager's own state

  /** Each light's position and radius the CPU lists were built with, four floats a light. */
  _cpuListSpheres = new Float32Array(0); // alloc: empty until the first build

  /** Scratch for the CPU lists: tile side planes, tile and run bitsets, run maps and node chains. */
  _cpuListScratch = {
    columnPlanes: new Float64Array(0), rowPlanes: new Float64Array(0), // alloc: empty until the first build
    columnBits: new Uint32Array(0), rowBits: new Uint32Array(0), particleBits: new Uint32Array(0), setBits: new Uint32Array(0), // alloc: empty until the first build
    columnRun: new Int32Array(0), rowRun: new Int32Array(0), runHeads: new Uint32Array(0), // alloc: empty until the first build
    nodes: new Uint32Array(0), chainBits: new Uint32Array(0), chainHead: new Uint32Array(0), chainNext: new Int32Array(0), // alloc: empty until the first build
    chains: new Map()
  };

  /** Ours: bumped by ResolveLightData and read through GetDataRevision. */
  _revision = 0;

  /** Infrastructure lives until explicit teardown, never idle purge. */
  _neverPurge = true;

  // The light flag bits: Carbon's `static const uint16_t` members
  // (Tr2LightManager.h:158-165), and the one JS home of these values. A light's
  // `flags` member reports the AFFECTS_* pair through the Blue chooser
  // `trinity.Tr2LightFlags` (Tr2Light.js, Tr2Light_Blue.cpp:34-39).

  /** Carbon `FLAG_AFFECTS_SURFACES` (Tr2LightManager.h:158). */
  static FLAG_AFFECTS_SURFACES = Tr2LightFlags.AFFECTS_SURFACES;

  /** Carbon `FLAG_AFFECTS_PARTICLES` (Tr2LightManager.h:159). */
  static FLAG_AFFECTS_PARTICLES = Tr2LightFlags.AFFECTS_PARTICLES;

  /** Carbon `FLAG_CASTS_SHADOWS` (Tr2LightManager.h:160). */
  static FLAG_CASTS_SHADOWS = 1 << 2;

  /** Carbon `FLAG_IS_VOLUMETRIC` (Tr2LightManager.h:161). */
  static FLAG_IS_VOLUMETRIC = 1 << 3;

  /** Carbon `FLAG_BITS` (Tr2LightManager.h:163): the flag bits below the profile index in a packed flag word. */
  static FLAG_BITS = 4;

  /** Carbon `FLAG_DEFAULT = FLAG_AFFECTS_SURFACES` (Tr2LightManager.h:165). */
  static FLAG_DEFAULT = Tr2LightManager.FLAG_AFFECTS_SURFACES;

  /** Carbon `ANY_LIGHT_QUALITY` (Tr2LightManager.h:190): a lighting-quality filter with every bit set. */
  static ANY_LIGHT_QUALITY = 0xff;

  /**
   * Carbon Tr2LightManager::PackFlags (Tr2LightManager.cpp:227-230): the low
   * FLAG_BITS of `flags`, with the profile index above them, as a uint16_t.
   *
   * @implemented
   * @param {number} flags The light's flags.
   * @param {number} profileIndex The light-profile index.
   * @returns {number} The packed flag word.
   * @carbon
   */
  static packFlags(flags, profileIndex)
  {
    return ((flags & ((1 << Tr2LightManager.FLAG_BITS) - 1)) | (profileIndex << Tr2LightManager.FLAG_BITS)) & 0xffff;
  }

  /** The variable-store names the AL binds the packed buffers under
   * (Tr2LightManager.h:46-47; both isAutoregister). The NAMES are Trinity's
   * contract; the variables are the AL's to create. */
  static LIGHT_BUFFER_NAME = "LightBuffer";

  static LIGHT_INDEX_BUFFER_NAME = "LightIndexBuffer";

  /**
   * Carbon g_useDynamicLightsShadows (cpp:21-22) - a TRI_REGISTER_SETTING,
   * i.e. a runtime-mutable setting rather than a compile constant, shipped
   * FALSE. The whole shadow-caster/atlas half sits behind it; flipping it
   * exercises the ported path (the tests do), and shipping behaviour is
   * unchanged while it stays false.
   */
  @be.setting({
    name: "useDynamicLightsShadows",
    category: SettingCategory.LIGHTING
  })
  static useDynamicLightsShadows = false;

  /** The atlas-settings derivation, exposed for tests (Carbon cpp:92-122). */
  static calculateShadowMapAtlasSettings = calculateShadowMapAtlasSettings;

  /**
   * Carbon Tr2LightManager::AreLightFlagsValid (cpp:677-680): a light must
   * affect surfaces or particles to exist at all.
   *
   * @param {number} flags The light flags.
   * @returns {boolean} True when the flags include affects-surfaces or affects-particles.
   * @implemented
   */
  static areLightFlagsValid(flags)
  {
    return (flags & (Tr2LightManager.FLAG_AFFECTS_SURFACES | Tr2LightManager.FLAG_AFFECTS_PARTICLES)) !== 0;
  }

  /**
   * Carbon SetShadowQuality (cpp:262-295), the full body: record the
   * scene's quality, collapse the previous frame's quality bitmask into
   * qualityUsedByAtlas on a frame change (HIGH beats LOW beats DISABLED),
   * and recompute the atlas settings for min(requested, atlas quality)
   * with actualTextureSize taken from the atlas quality - multiple scenes
   * may request different qualities in one frame and the texture must fit
   * the largest.
   *
   * @param {number} quality The scene's `ShadowQuality`.
   * @param {number} [frameCounter=0] The current frame number; a change collapses the previous frame's qualities.
   * @implemented
   */
  SetShadowQuality(quality, frameCounter = 0)
  {
    const shadowQuality = Number(quality) || 0;
    this._currentSpaceSceneShadowQuality = shadowQuality;

    if (this._currentFrameCounter !== frameCounter)
    {
      if (!Tr2LightManager.useDynamicLightsShadows)
      {
        this._nextFrameShadowQuality = 0;
      }

      if (this._nextFrameShadowQuality & (1 << ShadowQuality.SHADOW_HIGH))
      {
        this._shadowMap.qualityUsedByAtlas = ShadowQuality.SHADOW_HIGH;
      }
      else if (this._nextFrameShadowQuality & (1 << ShadowQuality.SHADOW_LOW))
      {
        this._shadowMap.qualityUsedByAtlas = ShadowQuality.SHADOW_LOW;
      }
      else
      {
        this._shadowMap.qualityUsedByAtlas = ShadowQuality.SHADOW_DISABLED;
      }
      this._nextFrameShadowQuality = 1 << shadowQuality;
      this._currentFrameCounter = frameCounter;
    }

    this._nextFrameShadowQuality |= 1 << shadowQuality;

    const clamped = Math.min(shadowQuality, this._shadowMap.qualityUsedByAtlas);
    this._shadowMap.atlasSettings = calculateShadowMapAtlasSettings(clamped);
    this._shadowMap.atlasSettings.actualTextureSize =
      calculateShadowMapAtlasSettings(this._shadowMap.qualityUsedByAtlas).size;
  }

  /**
   * Carbon SetReflectionQuality (Tr2LightManager.cpp:310-313).
   *
   * @implemented
   * @param {number} reflectionQuality A ReflectionQuality value.
   * @returns {void}
   * @carbon
   */
  SetReflectionQuality(reflectionQuality)
  {
    this._reflectionQuality = reflectionQuality;
  }

  /**
   * Carbon SetLightingQuality (Tr2LightManager.cpp:358-361).
   *
   * @implemented
   * @param {number} lightingQuality A LightingQuality value.
   * @returns {void}
   * @carbon
   */
  SetLightingQuality(lightingQuality)
  {
    this._lightingQuality = lightingQuality;
  }

  /**
   * Carbon GetLightingQuality (Tr2LightManager.cpp:363-366).
   *
   * @implemented
   * @returns {number} The LightingQuality the lights filter on.
   * @carbon
   */
  GetLightingQuality()
  {
    return this._lightingQuality;
  }

  /**
   * Carbon GetShadowMapAtlas (cpp:804-807): the point and spot light shadow atlas, a temp depth texture of the pool,
   * square at the atlas settings' actualTextureSize.
   *
   * @implemented
   * @param {import("../Tr2GpuResourcePool/Tr2GpuResourcePool.js").Tr2GpuResourcePool} gpuResourcePool The driver's pool.
   * @returns {import("../Tr2GpuResourcePool/GpuResourceHandle.js").GpuResourceHandle} The borrowed atlas.
   * @carbon
   */
  GetShadowMapAtlas(gpuResourcePool)
  {
    const size = this._shadowMap.atlasSettings.actualTextureSize;
    return gpuResourcePool.GetTempTexture__WidthHeight("EveSpaceSceneDynamicShadowMap", size, size, PixelFormat.PIXEL_FORMAT_D32_FLOAT,
      Tr2GpuUsage.DEPTH_STENCIL | Tr2GpuUsage.SHADER_RESOURCE);
  }

  /**
   * Carbon GetShadowMapAtlasSettings (cpp:708-711).
   *
   * @returns {object} The current atlas settings.
   * @implemented
   */
  GetShadowMapAtlasSettings()
  {
    return this._shadowMap.atlasSettings;
  }

  /**
   * Carbon GetUnpackedShadowMapData (cpp:810-815): the packed 10-bit
   * offsets/scale back into texels via the entry-min-size shift.
   *
   * @implemented
   * @param {object} record A light record carrying the packed fields.
   * @param {object} out Receives scale/offsetX/offsetY.
   * @returns {object} out
   */
  GetUnpackedShadowMapData(record, out)
  {
    const shift = this._shadowMap.atlasSettings.entryMinSizeLog2;
    out.shadowMapScale = (record.shadowMapScale ?? 0) << shift;
    out.shadowMapOffsetX = (record.shadowMapOffsetX ?? 0) << shift;
    out.shadowMapOffsetY = (record.shadowMapOffsetY ?? 0) << shift;
    return out;
  }

  /**
   * Carbon Clear (cpp:220-242): re-points the light-buffer globals, clears
   * the light indices, drops the frame's records and selections, and resets
   * the atlas to one empty root node.
   *
   * Without a render context (a CPU-only caller) the index clear is skipped;
   * there is no buffer to clear then.
   *
   * @param {object|null} [renderContext=null] The context the light indices are cleared on, or null.
   * @implemented
   */
  Clear(renderContext = null)
  {
    this.SetVariableStore();
    if (renderContext) this.ClearLightIndices(renderContext);

    this._records.length = 0;
    this._volumetricLights.length = 0;
    this._shadowCastingLights.length = 0;

    const size = this._shadowMap.atlasSettings.size;
    this._shadowMap.atlasNodes.length = 0;
    this._shadowMap.atlasNodes.push({ children: [ -1, -1 ], lightIndex: -1, x: 0, y: 0, width: size, height: size });
  }

  /**
   * Carbon SetFrustum (cpp:244-247).
   *
   * @param {TriFrustum|null} frustum The frustum lights are culled against, or null for no culling.
   * @implemented
   */
  SetFrustum(frustum)
  {
    this._frustum = frustum ?? null;
  }

  /**
   * Carbon AdjustLightCutoff (cpp:249-252): the cull threshold is 7px * lodFactor.
   *
   * @param {number} lodFactor The LOD factor the pixel cutoff is scaled by.
   * @implemented
   */
  AdjustLightCutoff(lodFactor)
  {
    this._adjustedCutoff = CUTOFF_PIXEL_SIZE * (Number(lodFactor) || 0);
  }

  /**
   * Carbon AddPointLight (cpp:368-410): authors a record from scratch, in
   * Carbon's exact order - flags gate, brightness gate, frustum cull, pixel
   * cutoff, premultiply+fade, defaults for everything a caller cannot
   * supply. The direction default is (1,0,0), never zero - a zero direction
   * is a legal bit pattern the shader normalises into NaN. The fade scales by the radius only when scaleBrightness is set
   * (Tr2LightManager.cpp:396-399).
   *
   * @param {vec3} position The light's world position.
   * @param {number} radius The light's radius.
   * @param {vec3} color The light's colour; its brightest channel must be above 0.
   * @param {number} [innerRadius=0] The inner radius.
   * @param {number} [flags] The light flags; `FLAG_DEFAULT` by default.
   * @param {boolean} [scaleBrightness=true] Whether the fade also scales by the radius.
   * @implemented
   */
  AddPointLight(position, radius, color, innerRadius = 0, flags = Tr2LightManager.FLAG_DEFAULT, scaleBrightness = true)
  {
    if (!Tr2LightManager.areLightFlagsValid(flags)) return;

    const brightness = Math.max(color[0], color[1], color[2]);
    if (!(brightness > 0)) return;

    const dimming = this._CullAndDim(position, radius);
    if (dimming <= 0) return;

    const scale = scaleBrightness ? radius * dimming : dimming;
    this._records.push({
      owner: null,
      lightData: null,
      lightProfile: null,
      lightType: 0,
      position: vec3.fromValues(position[0], position[1], position[2]),
      direction: vec3.fromValues(1, 0, 0),
      color: vec3.fromValues(color[0] * scale, color[1] * scale, color[2] * scale),
      radius,
      innerRadius,
      flags,
      outerAngle: 0,
      innerAngle: 0,
      projectionPlaneDistance: 0
    });
  }

  /**
   * Carbon AddLight (cpp:412-462): takes a caller-built record, applies the
   * same gates, premultiplies, and strips the shadow flag from the stored copy
   * (cpp:451-458). The stored record is a by-value
   * copy: every producer reuses a static scratch record, exactly as Carbon's
   * std::vector push copies. The fade scales by the radius only when
   * scaleBrightness is set (cpp:443-446).
   *
   * @notImplemented The tags argument (Tr2LightManager.h:180) and its reflection-view filter (cpp:427-431) are not ported.
   * @param {object} record The caller-built light record; it is copied, not kept.
   * @param {boolean} [scaleBrightness=true] Whether the fade also scales by the radius.
   */
  AddLight(record, scaleBrightness = true)
  {
    if (!Tr2LightManager.areLightFlagsValid(record.flags)) return;

    const brightness = Math.max(record.color[0], record.color[1], record.color[2]);
    if (!(brightness > 0) || !(record.radius > 0)) return;

    const dimming = this._CullAndDim(record.position, record.radius);
    if (dimming <= 0) return;

    let flags = record.flags;

    // Carbon's conditional strip (cpp:451-458): shadows survive only when
    // the setting is on, the scene quality is not DISABLED, and a shadow-map
    // quality has an atlas actually sized for it (qualityUsedByAtlas lags a
    // frame behind). Carbon's g_useDynamicLightsShadows is false (cpp:21), so
    // the strip always runs. Like Carbon's per-view copy, it leaves the
    // caller's record alone.
    const usingShadowMap = this._currentSpaceSceneShadowQuality === ShadowQuality.SHADOW_LOW
      || this._currentSpaceSceneShadowQuality === ShadowQuality.SHADOW_HIGH;
    if (this._currentSpaceSceneShadowQuality === ShadowQuality.SHADOW_DISABLED
      || (usingShadowMap && this._shadowMap.qualityUsedByAtlas === ShadowQuality.SHADOW_DISABLED)
      || !Tr2LightManager.useDynamicLightsShadows)
    {
      flags &= ~Tr2LightManager.FLAG_CASTS_SHADOWS;
    }

    const scale = scaleBrightness ? record.radius * dimming : dimming;
    this._records.push({
      owner: record.owner ?? null,
      lightData: record.lightData ?? null,
      lightProfile: record.lightProfile ?? null,
      lightType: record.lightType ?? 0,
      position: vec3.fromValues(record.position[0], record.position[1], record.position[2]),
      direction: vec3.fromValues(record.direction[0], record.direction[1], record.direction[2]),
      color: vec3.fromValues(record.color[0] * scale, record.color[1] * scale, record.color[2] * scale),
      radius: record.radius,
      innerRadius: record.innerRadius ?? 0,
      flags,
      outerAngle: record.outerAngle ?? 0,
      innerAngle: record.innerAngle ?? 0,
      projectionPlaneDistance: record.projectionPlaneDistance ?? 0
    });
  }

  /**
   * Carbon ResolveLightData and ResolveView (cpp:619-729): the TLS flatten is a no-op here
   * (one array), the volumetric top-16 selection runs exactly as Carbon's -
   * including clearing IS_VOLUMETRIC on the losers so shader and CPU agree -
   * then the shadow-caster half (ported in full, gated by the same
   * useDynamicLightsShadows setting Carbon ships false), then the packed
   * buffer: byte layout per the contract, profile slots biased by one into
   * flag bits 4-15, the shadow union in word 11.
   *
   * @implemented
   */
  ResolveLightData()
  {
    const volumetric = [];
    for (let i = 0; i < this._records.length; i++)
    {
      if (this._records[i].flags & Tr2LightManager.FLAG_IS_VOLUMETRIC)
      {
        let sizeAcross = this._frustum.GetPixelSizeAccrossEst__CenterRadius(this._records[i].position, this._records[i].radius);
        sizeAcross = sizeAcross === FLOAT_MAX ? 1 << HIGH_QUALITY_ATLAS_SIZE_LOG2 : sizeAcross;
        volumetric.push([ i, sizeAcross ]);
      }
    }
    volumetric.sort((a, b) => b[1] - a[1]);

    this._volumetricLights.length = 0;
    for (let i = 0; i < volumetric.length; i++)
    {
      if (i < MAX_NUM_VOLUMETRIC_LIGHTS) this._volumetricLights.push(volumetric[i][0]);
      else this._records[volumetric[i][0]].flags &= ~Tr2LightManager.FLAG_IS_VOLUMETRIC;
    }

    this._ResolveShadowCasters();

    this._Pack();
    this._revision += 1;
  }

  /**
   * Carbon's shadow-caster half of ResolveView (cpp:676-728): the
   * useDynamicLightsShadows/DISABLED early-out (Carbon ships with the
   * setting FALSE - it is a TRI_REGISTER_SETTING, hence a mutable static
   * here rather than a constant), then filter casters by flag, estimate
   * screen size (Carbon's FLT_MAX inside-the-sphere sentinel clamps to the
   * high-quality atlas size), sort descending, keep the largest sixteen,
   * strip FLAG_CASTS_SHADOWS from the losers, assign raytracing masks by
   * rank under SHADOW_RAYTRACED, and pack the atlas for LOW/HIGH.
   */
  _ResolveShadowCasters()
  {
    this._shadowCastingLights.length = 0;
    if (!Tr2LightManager.useDynamicLightsShadows
      || this._currentSpaceSceneShadowQuality === ShadowQuality.SHADOW_DISABLED)
    {
      return;
    }

    const lightTuples = [];
    for (let i = 0; i < this._records.length; i++)
    {
      if ((this._records[i].flags & Tr2LightManager.FLAG_CASTS_SHADOWS) !== 0)
      {
        let sizeAcross = this._frustum.GetPixelSizeAccrossEst__CenterRadius(this._records[i].position, this._records[i].radius);
        sizeAcross = sizeAcross === FLOAT_MAX ? 1 << HIGH_QUALITY_ATLAS_SIZE_LOG2 : sizeAcross;
        lightTuples.push({ lightIndex: i, sizeAcross });
      }
    }

    lightTuples.sort((a, b) => b.sizeAcross - a.sizeAcross);

    const raytraced = this._currentSpaceSceneShadowQuality === ShadowQuality.SHADOW_RAYTRACED;
    const numShadowCastingLights = Math.min(MAX_NUM_SHADOWCASTING_LIGHTS, lightTuples.length);
    let i = 0;
    for (; i < numShadowCastingLights; i++)
    {
      this._shadowCastingLights.push(lightTuples[i].lightIndex);
      if (raytraced)
      {
        this._records[lightTuples[i].lightIndex].raytracingShadowMask = 1 << i;
      }
    }
    for (; i < lightTuples.length; i++)
    {
      const record = this._records[lightTuples[i].lightIndex];
      record.flags &= ~Tr2LightManager.FLAG_CASTS_SHADOWS;
      if (raytraced)
      {
        record.raytracingShadowMask = 0;
      }
    }

    if (this._currentSpaceSceneShadowQuality === ShadowQuality.SHADOW_LOW
      || this._currentSpaceSceneShadowQuality === ShadowQuality.SHADOW_HIGH)
    {
      this._CreateShadowMapAtlas(numShadowCastingLights, lightTuples);
    }
  }

  /**
   * Carbon CreateShadowMapAtlas (cpp:541-607): five fitting passes, each
   * halving entryMaxSize and incrementing the inverse-scale shift; entry
   * MIN size never scales. A failing pass still inserts every remaining
   * light before retrying. Point lights (innerAngle <= 0) take a 3x2
   * cube-cross, spots a square. Successful entries pack their offsets and
   * scale in entry-min-size units into the record's 10-bit fields; failures
   * zero them.
   *
   * @param {number} numShadowCastingLights How many entries of `lightTuples` to place.
   * @param {Array<{lightIndex: number, sizeAcross: number}>} lightTuples The shadow-casting lights and their sizes.
   * @adapted
   */
  _CreateShadowMapAtlas(numShadowCastingLights, lightTuples)
  {
    const settings = this._shadowMap.atlasSettings;
    const entry = { x: 0, y: 0 };
    let everythingFit = false;
    for (let j = 0; j < 5 && !everythingFit; j++)
    {
      everythingFit = true;
      const entryInverseScaleFactorLog2 = settings.entryInverseScaleFactorLog2 + j;
      const entryMaxSize = settings.entryMaxSize >> j;

      this._shadowMap.atlasNodes.length = 0;
      this._shadowMap.atlasNodes.push({
        children: [ -1, -1 ],
        lightIndex: -1,
        x: 0,
        y: 0,
        width: settings.size,
        height: settings.size
      });

      for (let i = 0; i < numShadowCastingLights; i++)
      {
        const lightIndex = lightTuples[i].lightIndex;
        const record = this._records[lightIndex];

        let size = (lightTuples[i].sizeAcross >>> 0) >>> entryInverseScaleFactorLog2;
        size = Math.min(Math.max(size, settings.entryMinSize), entryMaxSize);
        size = align(size, settings.entryMinSize);

        let width, height;
        if (record.innerAngle <= 0)
        {
          // pointlight: a 3x2 cube-face cross
          width = 3 * size;
          height = 2 * size;
        }
        else
        {
          // spotlight
          width = size;
          height = size;
        }

        if (this._GetShadowMapAtlasEntry(lightIndex, width, height, entry))
        {
          record.shadowMapOffsetX = entry.x >>> settings.entryMinSizeLog2;
          record.shadowMapOffsetY = entry.y >>> settings.entryMinSizeLog2;
          record.shadowMapScale = size >>> settings.entryMinSizeLog2;
        }
        else
        {
          record.shadowMapOffsetX = 0;
          record.shadowMapOffsetY = 0;
          record.shadowMapScale = 0;
          everythingFit = false;
        }
      }
    }
  }

  /**
   * Carbon GetShadowMapAtlasEntry (cpp:790-808): align the request to the
   * entry min size, insert from the root, and report position ONLY on
   * success - the out object is untouched on failure, exactly as Carbon
   * leaves its out-references.
   *
   * @param {number} lightIndex The light that claims the entry.
   * @param {number} width The requested width in pixels, aligned up to the entry min size.
   * @param {number} height The requested height in pixels, aligned up to the entry min size.
   * @param {{x: number, y: number}} out Receives the entry's position on success.
   * @returns {boolean} Whether an entry was found.
   * @adapted JavaScript has no reference parameters: the position is written to an out object
   */
  _GetShadowMapAtlasEntry(lightIndex, width, height, out)
  {
    const settings = this._shadowMap.atlasSettings;
    width = align(width, settings.entryMinSize);
    height = align(height, settings.entryMinSize);

    const nodeId = this._InsertAtlasNode(this._shadowMap.atlasNodes, 0, lightIndex, width, height);
    if (nodeId !== -1)
    {
      out.x = this._shadowMap.atlasNodes[nodeId].x;
      out.y = this._shadowMap.atlasNodes[nodeId].y;
    }
    return nodeId !== -1;
  }

  /**
   * Carbon InsertAtlasNode (cpp:718-788) - the blackpawn.com guillotine
   * packer, ported branch for branch: descend into split nodes (first
   * child, then second), reject occupied or too-small leaves, claim exact
   * fits, otherwise split along the larger remainder axis and recurse into
   * the first child.
   *
   * @param {Array<object>} atlasNodes The atlas node list; split nodes are appended to it.
   * @param {number} nodeId The node to insert into.
   * @param {number} lightIndex The light that claims the node.
   * @param {number} width The requested width in pixels.
   * @param {number} height The requested height in pixels.
   * @returns {number} The claimed node's index, or -1 when nothing fits.
   * @implemented
   */
  _InsertAtlasNode(atlasNodes, nodeId, lightIndex, width, height)
  {
    const node = atlasNodes[nodeId];
    if (node.children[0] !== -1 || node.children[1] !== -1)
    {
      const newNode = this._InsertAtlasNode(atlasNodes, node.children[0], lightIndex, width, height);
      if (newNode !== -1)
      {
        return newNode;
      }
      return this._InsertAtlasNode(atlasNodes, node.children[1], lightIndex, width, height);
    }

    if (node.lightIndex !== -1)
    {
      return -1;
    }
    if (node.width < width || node.height < height)
    {
      return -1;
    }
    if (node.width === width && node.height === height)
    {
      node.lightIndex = lightIndex;
      return nodeId;
    }

    const child0 = { children: [ -1, -1 ], lightIndex: -1, x: 0, y: 0, width: 0, height: 0 };
    const child1 = { children: [ -1, -1 ], lightIndex: -1, x: 0, y: 0, width: 0, height: 0 };
    atlasNodes.push(child0, child1);
    node.children[0] = atlasNodes.length - 2;
    node.children[1] = atlasNodes.length - 1;

    const deltaWidth = node.width - width;
    const deltaHeight = node.height - height;

    if (deltaWidth > deltaHeight)
    {
      child0.x = node.x;
      child0.y = node.y;
      child0.width = width;
      child0.height = node.height;
      child1.x = node.x + width;
      child1.y = node.y;
      child1.width = node.width - width;
      child1.height = node.height;
    }
    else
    {
      child0.x = node.x;
      child0.y = node.y;
      child0.width = node.width;
      child0.height = height;
      child1.x = node.x;
      child1.y = node.y + height;
      child1.width = node.width;
      child1.height = node.height - height;
    }

    return this._InsertAtlasNode(atlasNodes, node.children[0], lightIndex, width, height);
  }

  /**
   * Carbon GetCurrentSpaceSceneShadowQuality (cpp:713-716): a bare field read; every record producer asks it before building.
   *
   * @returns {number} The scene's `ShadowQuality`.
   * @implemented
   */
  GetCurrentSpaceSceneShadowQuality()
  {
    return this._currentSpaceSceneShadowQuality;
  }

  /**
   * Carbon GetLightData (cpp:695-698): the frame's resolved records, borrowed.
   *
   * @returns {Array<object>} The light records.
   * @implemented
   */
  GetLightData()
  {
    return this._records;
  }

  /**
   * Carbon GetVolumetricLights (cpp:707-710): indices into GetLightData, borrowed.
   *
   * @returns {Array<number>} The volumetric light indices.
   * @implemented
   */
  GetVolumetricLights()
  {
    return this._volumetricLights;
  }

  /**
   * Carbon GetShadowCastingLights (cpp:688-691): empty under the shipping pin, kept for signature parity.
   *
   * @returns {Array} The shadow-casting lights.
   * @implemented
   */
  GetShadowCastingLights()
  {
    return this._shadowCastingLights;
  }

  // The frame clock used to be threaded through here, as a non-Carbon seam:
  // the packed sets needed it for curve sampling and the manager was the one
  // object every GetLights implementation already received. Carbon's sets read
  // the renderer's clock, which is `gTriDev->GetAnimationTime()`, and they do
  // that here now. Nothing in src ever called the setter, so the five readers
  // had been sampling a constant zero.

  /** m_effect (Tr2EffectPtr): computelightlists (EveSpaceScene.cpp:1380), Clear then Main. */
  /** Carbon: m_effect (trinity/trinity/Tr2LightManager.h:189).
   */
  @type.object.ref("Tr2Effect")
  _effect = new Tr2Effect();

  /** m_lightBuffer (Tr2GpuStructuredBufferPtr): one PerLightData per light. */
  /** Carbon: m_lightBuffer (trinity/trinity/Tr2LightManager.h:184).
   */
  @type.object.ref("Tr2GpuStructuredBuffer")
  _lightBuffer = new Tr2GpuStructuredBuffer();

  /** m_indexBuffer (Tr2GpuStructuredBufferPtr): tile headers, then list nodes. */
  /** Carbon: m_indexBuffer (trinity/trinity/Tr2LightManager.h:185).
   */
  @type.object.ref("Tr2GpuStructuredBuffer")
  _indexBuffer = new Tr2GpuStructuredBuffer();

  /** m_indexBufferCounter (Tr2GpuBufferPtr): LightIndexCount, the kernel's node allocator. */
  /** Carbon: m_indexBufferCounter (trinity/trinity/Tr2LightManager.h:187).
   */
  @type.object.ref("Tr2GpuBuffer")
  _indexBufferCounter = new Tr2GpuBuffer();

  /** m_perFrameData (Tr2ConstantBufferAL, Tr2LightManager.h:188): PerFrameData for the dispatch, by value. */
  _perFrameData = new Tr2ConstantBufferAL();

  /** The PerFrameData record filled each dispatch, and its float and uint views. */
  _perFrameRecord = new ArrayBuffer(PER_FRAME_WORDS * 4);

  /** A Float32Array view over _perFrameRecord. */
  @type.float32Array
  _perFrameFloats = new Float32Array(this._perFrameRecord);

  /** A Uint32Array view over _perFrameRecord. */
  @type.uint32Array
  _perFrameWords = new Uint32Array(this._perFrameRecord);

  /** The inverse view matrix inside _perFrameFloats. */
  @type.mat4
  _perFrameViewInverse = this._perFrameFloats.subarray(PER_FRAME_VIEW_INVERSE, PER_FRAME_VIEW_INVERSE + 16);

  /** The inverse projection matrix inside _perFrameFloats. */
  @type.mat4
  _perFrameProjInverse = this._perFrameFloats.subarray(PER_FRAME_PROJ_INVERSE, PER_FRAME_PROJ_INVERSE + 16);

  /** m_lightBufferVariable / m_indexBufferVariable (TriVariableHandle). */
  _lightBufferVariable = null;

  /** m_indexBufferVariable (Tr2Variable) @carbon */
  _indexBufferVariable = null;

  /**
   * Carbon's constructor half that makes this a device resource and
   * publishes the globals (cpp:161-185): the effect takes the light-list
   * path, LightBuffer and LightIndexBuffer are registered once and pointed at
   * the buffers, LightProfileArray names the shared profile array (cpp:171,
   * the ITr2TextureProvider overload, Tr2VariableStore.cpp:209-212), and the
   * buffers are made when a device allows it.
   *
   * @adapted Skips the compute effect on a backend without compute; the EveSpaceSceneDynamicShadowMap registration (cpp:179) and the raytracing effect (cpp:181-182) are not made here.
   * @param {string} effectPath The light-list compute effect.
   * @returns {Tr2LightManager} This manager.
   */
  _InitializeDevice(effectPath)
  {
    // Do not load an unusable compute effect on the explicitly non-compute backend.
    if (Tr2RenderContext_GetMainThreadRenderContext().GetCaps().SUPPORTS_COMPUTE !== false)
      this._effect.SetEffectPathName(effectPath);
    const store = Tr2VariableStore.globalStore();
    this._lightBufferVariable = store.RegisterVariableInternal(Tr2LightManager.LIGHT_BUFFER_NAME, TriVariableContentType.TRIVARIABLE_GPUBUFFER, this._lightBuffer);
    this._indexBufferVariable = store.RegisterVariableInternal(Tr2LightManager.LIGHT_INDEX_BUFFER_NAME, TriVariableContentType.TRIVARIABLE_GPUBUFFER, this._indexBuffer);
    store.RegisterVariableInternal("LightProfileArray", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, Tr2LightManager.getLightProfileArray());
    TriDevice.RegisterResource(this);
    this.PrepareResources();
    return this;
  }

  /**
   * Carbon GetOrCreateInstance (cpp:192-200): the process-wide manager.
   *
   * @param {string} effectPath The light-list compute effect, used when the manager is created.
   * @returns {Tr2LightManager} The manager.
   * @implemented
   */
  static getOrCreateInstance(effectPath)
  {
    Tr2LightManager._instance ??= new Tr2LightManager()._InitializeDevice(effectPath);
    return Tr2LightManager._instance;
  }

  /**
   * Carbon GetInstance (cpp:202-205): the manager, or null when none exists.
   *
   * @returns {Tr2LightManager|null} The manager, or null.
   * @implemented
   */
  static getInstance()
  {
    return Tr2LightManager._instance;
  }

  /**
   * Carbon DeleteInstance (trinity/trinity/Tr2LightManager.cpp:207-212).
   * @adapted The manager is a device resource that is not a graph root, so Carbon's delete is the desMan's
   *   FinalDelete: its destructor, then the Tr2DeviceResource level's, which unregisters and releases it.
   * @returns {void}
   */
  static deleteInstance()
  {
    const instance = Tr2LightManager._instance;
    if (!instance) return;
    Tr2LightManager._instance = null;
    blue.desMan.FinalDelete(instance);
  }

  /**
   * Carbon: ~Tr2LightManager (trinity/trinity/Tr2LightManager.cpp:187-190).
   * @adapted Explicit Destroy releases the by-value constant-buffer share (Tr2LightManager.h:258; trinityal/include/Tr2ConstantBufferAL.h:52); reference members retain their existing lifetime policy.
   * @adapted Native raytracing value resources have no working JS members to release.
   * @returns {void}
   */
  _Destructor()
  {
    Tr2LightManager.ResetVariableStore();
    this._perFrameData.Destroy();
  }

  /**
   * Carbon ResetVariableStore (trinity/trinity/Tr2LightManager.cpp:192-204): the buffers become an empty one, and
   * LightProfileArray names the same live profile array again (cpp:199), which outlives every manager.
   * @adapted ShadowMapAtlas publication is absent in JS, so its re-registration as an empty depth stencil (cpp:201-202) is omitted.
   * @returns {void}
   */
  static ResetVariableStore()
  {
    const store = Tr2VariableStore.globalStore();
    const empty = new Tr2GpuStructuredBuffer();
    store.RegisterVariableInternal(Tr2LightManager.LIGHT_BUFFER_NAME, TriVariableContentType.TRIVARIABLE_GPUBUFFER, empty);
    store.RegisterVariableInternal(Tr2LightManager.LIGHT_INDEX_BUFFER_NAME, TriVariableContentType.TRIVARIABLE_GPUBUFFER, empty);
    store.RegisterVariableInternal("LightProfileArray", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, Tr2LightManager.getLightProfileArray());
  }

  static _instance = null;

  static scratch = { words4_0: new Uint32Array(4), vec4_0: vec4.create(), vec4_1: vec4.create(), vec4_2: vec4.create(), vec4_3: vec4.create() };

  /**
   * Carbon SetVariableStore (cpp:214-218): the globals name this manager's buffers.
   *
   * @implemented
   */
  SetVariableStore()
  {
    if (this._lightBufferVariable) this._lightBufferVariable.SetValue(this._lightBuffer);
    if (this._indexBufferVariable) this._indexBufferVariable.SetValue(this._indexBuffer);
  }

  /**
   * Carbon OnPrepareResources (cpp:657-675): the light buffer, the 8M-entry
   * GPU-writable index buffer, the R32_SINT node counter, and the per-frame
   * constants; the effect is pointed at all three buffers, its depth map
   * left empty until a dispatch sets it.
   *
   * @adapted Backends without compute use the explicitly selected CPU light-list path.
   * @returns {boolean} True.
   */
  _OnPrepareResources()
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    this._cpuLightLists = renderContext.GetCaps().SUPPORTS_COMPUTE === false;
    this._cpuListDirty = true;
    const structured = Tr2GpuStructuredBuffer.CreationFlag;
    this._lightBuffer.Create(LIGHT_BUFFER_SIZE, BYTES_PER_LIGHT, structured.CPU_WRITABLE, renderContext);
    this._lightBuffer.SetName("Light buffer");
    // Not Carbon: the CPU producer grows to headers + shared chains, rather than mapping 32 MiB per frame.
    this._indexBuffer.Create(this._cpuLightLists ? 1 : INDEX_BUFFER_SIZE, 4,
      this._cpuLightLists ? structured.CPU_WRITABLE : structured.GPU_WRITABLE, renderContext);
    this._indexBuffer.SetName("Light indices");
    if (!this._cpuLightLists)
      this._indexBufferCounter.Create(1, PixelFormat.PIXEL_FORMAT_R32_SINT, Tr2GpuBuffer.CreationFlags.GPU_WRITABLE, renderContext);
    this.ClearLightIndices(renderContext);
    this._perFrameData.Create(this._perFrameRecord.byteLength, Tr2ConstantUsageAL.ONE_SHOT, null, renderContext);

    this._effect.SetParameter__GpuBuffer("LightBuffer", this._lightBuffer);
    this._effect.SetParameter__GpuBuffer("LightIndices", this._indexBuffer);
    this._effect.SetParameter__GpuBuffer("LightIndexCount", this._indexBufferCounter);
    this._effect.SetParameter__TextureAL("DepthMap", null);
    return true;
  }

  /**
   * Carbon ReleaseResources (cpp:641-655): only the per-frame constants are
   * released, when their memory class is; the buffers and the effect stay.
   *
   * @implemented
   * @param {number} storage The TriStorage classes being released.
   */
  ReleaseResources(storage)
  {
    // m_perFrameData = Tr2ConstantBufferAL() (cpp:645).
    if (storage & this._perFrameData.GetMemoryClass()) this._perFrameData.Destroy();
  }

  /**
   * Carbon ClearLightIndices (cpp:370-378): the index buffer cleared to zero
   * as a UAV, so every tile head reads "no lights".
   *
   * @adapted Backends without compute use the explicitly selected CPU light-list path.
   * @param {Tr2RenderContext} renderContext The context to clear through.
   * @returns {boolean} Whether the clear succeeded, or there was no buffer.
   */
  ClearLightIndices(renderContext)
  {
    const buffer = this._indexBuffer.GetGpuBuffer(0);
    if (!buffer) return true;
    if (this._cpuLightLists)
    {
      this._cpuListDirty = true;
      return Tr2LightManager._WriteMapped(buffer, null, renderContext);
    }
    const { words4_0 } = Tr2LightManager.scratch;
    words4_0.fill(0);
    return Succeeded(renderContext.ClearUav(buffer, words4_0));
  }

  /**
   * Carbon UpdateLightBuffer (cpp:380-399): grows the light buffer to the
   * frame's light count, then uploads the packed records and counts them (cpp:490).
   *
   * @implemented
   * @param {Tr2RenderContext} renderContext The context to write through.
   * @returns {boolean} Whether the upload succeeded.
   */
  UpdateLightBuffer(renderContext)
  {
    const count = this._packedCount;
    if (this._lightBuffer.GetCount() < count)
    {
      const grown = Math.max(this._lightBuffer.GetCount() + 1024, count);
      this._lightBuffer.Create(grown, BYTES_PER_LIGHT, Tr2GpuStructuredBuffer.CreationFlag.CPU_WRITABLE, renderContext);
      this._lightBuffer.SetName("Light buffer");
    }
    const buffer = this._lightBuffer.GetGpuBuffer(0);
    if (!buffer) return false;
    // cpp:393-396: a WRITE_OFTEN buffer is written through a map.
    if (!Tr2LightManager._WriteMapped(buffer, this.GetLightBufferData(), renderContext)) return false;
    lightsGathered.Add(count);
    return true;
  }

  /**
   * Carbon UpdateLists (cpp:622-639): the globals name the buffers, then the
   * lists are built - or cleared when there are no lights or the build fails.
   *
   * @implemented
   * @param {object} depthMap The scene depth, the render target's size.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {boolean} Whether the lists were built.
   */
  UpdateLists(depthMap, renderContext)
  {
    this.SetVariableStore();
    if (this._packedCount === 0)
    {
      this.ClearLightIndices(renderContext);
      return true;
    }
    const built = this.DoUpdateLists(depthMap, renderContext);
    if (!built) this.ClearLightIndices(renderContext);
    return built;
  }

  /**
   * Carbon DoUpdateLists (cpp:401-440): uploads the light buffer, fills
   * PerFrameData, binds it at the per-frame pixel register for the compute
   * stage, and runs computelightlists - Clear (1x1x1) zeroes the node
   * counter, then Main runs one 16x16 group per tile over the depth map,
   * linking each tile's lights into the index buffer.
   *
   * The tile count follows the render target's size, as Carbon's does. The
   * depth map is bound for the dispatch only.
   *
   * @adapted Backends without compute use the explicitly selected CPU light-list path.
   * @param {Tr2TextureAL} depthMap The scene depth.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {boolean} Whether both dispatches ran.
   */
  DoUpdateLists(depthMap, renderContext)
  {
    if (this._cpuLightLists)
      return this._lightBuffer.IsValid() && this._indexBuffer.IsValid()
        && this.UpdateLightBuffer(renderContext) && this._UpdateCpuLightLists(renderContext);
    if (!this._lightBuffer.IsValid() || !this._indexBuffer.IsValid() || !this._indexBufferCounter.IsValid()) return false;

    if (!this.UpdateLightBuffer(renderContext)) return false;

    const floats = this._perFrameFloats;
    const words = this._perFrameWords;
    const esm = renderContext.GetEffectStateManager();

    // Tr2LightManager.cpp:410-412.
    mat4.transpose(this._perFrameProjInverse, Tr2Renderer.GetInverseProjectionTransform());
    mat4.transpose(this._perFrameViewInverse, Tr2Renderer.GetInverseViewTransform());
    floats.set(Tr2Renderer.GetViewPosition(), PER_FRAME_CAMERA_POS);
    words[PER_FRAME_WIDTH] = esm.renderTargetWidth >>> 0;
    words[PER_FRAME_HEIGHT] = esm.renderTargetHeight >>> 0;
    words[PER_FRAME_TILES_X] = Math.floor((words[PER_FRAME_WIDTH] + (TILE_WIDTH - 1)) / TILE_WIDTH);
    words[PER_FRAME_TILES_Y] = Math.floor((words[PER_FRAME_HEIGHT] + (TILE_HEIGHT - 1)) / TILE_HEIGHT);
    words[PER_FRAME_LIGHT_COUNT] = Math.min(this._lightBuffer.GetCount(), this._packedCount);
    words[PER_FRAME_INDEX_BUFFER_SIZE] = INDEX_BUFFER_SIZE;

    this._effect.SetParameter__TextureAL("DepthMap", depthMap);
    try
    {
      // The per-frame constants are released with their memory class
      // (ReleaseResources); the fill recreates them (cpp:425).
      if (!Tr2RenderUtils.fillAndSetConstants(this._perFrameData, words, this._perFrameRecord.byteLength, 1 << ShaderType.COMPUTE_SHADER, PER_FRAME_PS, renderContext))
      {
        return false;
      }
      if (!Tr2Renderer.runComputeShader(this._effect, "Clear", 1, 1, 1, renderContext)) return false;
      return Tr2Renderer.runComputeShader(this._effect, words[PER_FRAME_TILES_X], words[PER_FRAME_TILES_Y], 1, renderContext);
    }
    finally
    {
      // ON_BLOCK_EXIT (cpp:422): the depth map is unbound however the dispatch ends.
      this._effect.SetParameter__TextureAL("DepthMap", null);
    }
  }

  /**
   * The job of Carbon's DoUpdateLists (Tr2LightManager.cpp:401-435) on the CPU,
   * for backends without compute. computelightlists runs one group per 16x16
   * tile and links into the tile's heads the lights whose sphere meets the
   * tile's frustum; this does the same against each tile's four side planes,
   * built from the inverse projection as PerFrameData passes it (cpp:410-411).
   * The index buffer keeps the shipped head/node layout the pixel shaders walk:
   * three heads per tile (opaque, depth-expanded, particles), then nodes of
   * (light index, next node), where a zero next ends the list.
   *
   * HOW IT STAYS CHEAP: a tile's side planes are its column's two planes and
   * its row's two planes, so each light passes a contiguous range of columns and
   * of rows. A tile's set is its column set AND its row set, held as bitsets;
   * runs of equal columns and rows are paired once, and tiles with the same set
   * share one node chain. The lists are rebuilt only when the view, the
   * projection, the target size, or a light's sphere or flags change.
   *
   * @adapted WebGL2 has no compute, so the tiles are culled on the CPU WITHOUT
   *   computelightlists' per-tile depth range from DepthMap (cpp:422): the
   *   opaque and depth-expanded heads are the same conservative list. The pixel
   *   shaders still make their own light volume and flag tests.
   * @param {Tr2RenderContext} renderContext Destination buffer's context.
   * @returns {boolean} Whether a complete, bounded list is available.
   */
  _UpdateCpuLightLists(renderContext)
  {
    const esm = renderContext.GetEffectStateManager();
    const width = esm.renderTargetWidth, height = esm.renderTargetHeight;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) return false;
    const tilesX = Math.ceil(width / TILE_WIDTH), tilesY = Math.ceil(height / TILE_HEIGHT), tiles = tilesX * tilesY;
    if (tiles * 3 > INDEX_BUFFER_SIZE || tilesX > 0xFFFF || tilesY > 0xFFFF) return false;
    const count = this._packedCount;
    const view = Tr2Renderer.GetViewTransform(), projection = Tr2Renderer.GetProjectionTransform();
    if (!this._CpuLightListInputsChanged(width, height, count, view, projection)) return true;

    const scratch = this._CpuLightListScratch(tilesX, tilesY, count);
    const lightWords = (count + 31) >>> 5;
    Tr2LightManager._TileSidePlanes(scratch.columnPlanes, tilesX, width, TILE_WIDTH, true);
    Tr2LightManager._TileSidePlanes(scratch.rowPlanes, tilesY, height, TILE_HEIGHT, false);
    this._MarkLightTiles(scratch, tilesX, tilesY, count, lightWords, view, projection);

    // Runs of columns (and rows) with the same light set.
    const columnRuns = Tr2LightManager._BitsetRuns(scratch.columnBits, scratch.columnRun, tilesX, lightWords);
    const rowRuns = Tr2LightManager._BitsetRuns(scratch.rowBits, scratch.rowRun, tilesY, lightWords);
    scratch.runHeads = Tr2LightManager._Grow(scratch.runHeads, columnRuns * rowRuns * 2);

    // Each (row run, column run) pair's set, and the chain it shares with every
    // equal set: sets are found by a hash of their words, checked word by word.
    const chains = scratch.chains;
    chains.clear();
    let nodeWords = 0, chainCount = 0;
    const set = scratch.setBits, headerWords = tiles * 3;
    const addChain = () =>
    {
      let hash = 0, empty = true;
      for (let w = 0; w < lightWords; w++)
      {
        if (set[w]) empty = false;
        hash = Math.imul(hash ^ set[w], 0x01000193) >>> 0;
      }
      if (empty) return 0;
      for (let chain = chains.get(hash) ?? -1; chain >= 0; chain = scratch.chainNext[chain])
      {
        let same = true;
        for (let w = 0; same && w < lightWords; w++) same = scratch.chainBits[chain * lightWords + w] === set[w];
        if (same) return scratch.chainHead[chain];
      }
      let bits = 0;
      for (let w = 0; w < lightWords; w++) bits += Tr2LightManager._PopCount(set[w]);
      if (headerWords + nodeWords + bits * 2 > INDEX_BUFFER_SIZE) return -1;
      scratch.nodes = Tr2LightManager._Grow(scratch.nodes, nodeWords + bits * 2);
      scratch.chainBits = Tr2LightManager._Grow(scratch.chainBits, (chainCount + 1) * lightWords);
      scratch.chainHead = Tr2LightManager._Grow(scratch.chainHead, chainCount + 1);
      scratch.chainNext = Tr2LightManager._Grow(scratch.chainNext, chainCount + 1);
      scratch.chainBits.set(set.subarray(0, lightWords), chainCount * lightWords);
      scratch.chainNext[chainCount] = chains.get(hash) ?? -1;
      chains.set(hash, chainCount);
      const head = headerWords + nodeWords;
      scratch.chainHead[chainCount++] = head;
      for (let w = 0; w < lightWords; w++)
      {
        for (let word = set[w]; word; word &= word - 1)
        {
          const light = (w << 5) + (31 - Math.clz32(word & -word));
          scratch.nodes[nodeWords] = light;
          scratch.nodes[nodeWords + 1] = --bits ? headerWords + nodeWords + 2 : 0;
          nodeWords += 2;
        }
      }
      return head;
    };
    for (let row = 0; row < rowRuns; row++)
    {
      for (let column = 0; column < columnRuns; column++)
      {
        const pair = (row * columnRuns + column) * 2;
        for (let w = 0; w < lightWords; w++) set[w] = scratch.columnBits[scratch.columnRun[tilesX + column] * lightWords + w] & scratch.rowBits[scratch.rowRun[tilesY + row] * lightWords + w];
        const opaque = addChain();
        for (let w = 0; w < lightWords; w++) set[w] &= scratch.particleBits[w];
        const particle = addChain();
        if (opaque < 0 || particle < 0) return false;
        scratch.runHeads[pair] = opaque;
        scratch.runHeads[pair + 1] = particle;
      }
    }

    const required = Math.max(1, headerWords + nodeWords);
    if (this._indexBuffer.GetCount() < required)
    {
      if (!Succeeded(this._indexBuffer.Create(required, 4, Tr2GpuStructuredBuffer.CreationFlag.CPU_WRITABLE, renderContext))) return false;
      this._indexBuffer.SetName("Light indices");
    }
    const buffer = this._indexBuffer.GetGpuBuffer(0);
    const { result, data } = buffer.MapForWriting(renderContext);
    if (!Succeeded(result)) return false;
    const words = new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4); // alloc: word view of the mapping.
    for (let y = 0; y < tilesY; y++)
    {
      const rowRun = scratch.rowRun[y];
      for (let x = 0; x < tilesX; x++)
      {
        const tile = (y * tilesX + x) * 3, pair = (rowRun * columnRuns + scratch.columnRun[x]) * 2;
        words[tile] = words[tile + 1] = scratch.runHeads[pair];
        words[tile + 2] = scratch.runHeads[pair + 1];
      }
    }
    words.set(scratch.nodes.subarray(0, nodeWords), headerWords);
    words.fill(0, headerWords + nodeWords);
    buffer.UnmapForWriting(renderContext);
    this._cpuListDirty = false;
    return true;
  }

  /**
   * Whether the CPU light lists must be rebuilt, recording the inputs they are
   * about to be built with.
   *
   * @param {number} width Target width.
   * @param {number} height Target height.
   * @param {number} count Packed light count.
   * @param {mat4} view This frame's view transform.
   * @param {mat4} projection This frame's projection transform.
   * @returns {boolean} Whether anything the lists depend on changed.
   */
  _CpuLightListInputsChanged(width, height, count, view, projection)
  {
    let changed = this._cpuListDirty || width !== this._cpuListWidth || height !== this._cpuListHeight
      || this._cpuListFlags.length !== count;
    for (let i = 0; i < 16; i++)
    {
      if (this._cpuListView[i] !== Math.fround(view[i]) || this._cpuListProjection[i] !== Math.fround(projection[i])) changed = true;
    }
    if (this._cpuListSpheres.length !== count * 4)
    {
      this._cpuListSpheres = new Float32Array(count * 4); // alloc: one sphere per light, replaced only when the count changes.
      this._cpuListFlags = new Uint16Array(count); // alloc: one flag word per light, replaced only when the count changes.
      changed = true;
    }
    for (let i = 0; i < count; i++)
    {
      const f = i * FLOATS_PER_LIGHT;
      for (let k = 0; k < 4; k++)
      {
        if (this._cpuListSpheres[i * 4 + k] !== this._packed[f + k]) { this._cpuListSpheres[i * 4 + k] = this._packed[f + k]; changed = true; }
      }
      const flags = this._LightFlags(i);
      if (this._cpuListFlags[i] !== flags) { this._cpuListFlags[i] = flags; changed = true; }
    }
    this._cpuListView.set(view);
    this._cpuListProjection.set(projection);
    this._cpuListWidth = width;
    this._cpuListHeight = height;
    return changed;
  }

  /**
   * The CPU lists' scratch, grown to this frame's tile and light counts.
   *
   * @param {number} tilesX Tile columns.
   * @param {number} tilesY Tile rows.
   * @param {number} count Packed light count.
   * @returns {object} The scratch, cleared where it accumulates.
   */
  _CpuLightListScratch(tilesX, tilesY, count)
  {
    const scratch = this._cpuListScratch, grow = Tr2LightManager._Grow, lightWords = (count + 31) >>> 5;
    scratch.columnPlanes = grow(scratch.columnPlanes, (tilesX + 1) * 4);
    scratch.rowPlanes = grow(scratch.rowPlanes, (tilesY + 1) * 4);
    scratch.columnBits = grow(scratch.columnBits, tilesX * lightWords);
    scratch.rowBits = grow(scratch.rowBits, tilesY * lightWords);
    scratch.particleBits = grow(scratch.particleBits, lightWords);
    scratch.setBits = grow(scratch.setBits, lightWords);
    scratch.columnRun = grow(scratch.columnRun, tilesX * 2);
    scratch.rowRun = grow(scratch.rowRun, tilesY * 2);
    scratch.columnBits.fill(0, 0, tilesX * lightWords);
    scratch.rowBits.fill(0, 0, tilesY * lightWords);
    scratch.particleBits.fill(0, 0, lightWords);
    return scratch;
  }

  /**
   * Sets each light's bit in the columns and rows its sphere meets, and in
   * the particle mask. A sphere wholly behind the camera meets no tile.
   *
   * @param {object} scratch The CPU lists' scratch.
   * @param {number} tilesX Tile columns.
   * @param {number} tilesY Tile rows.
   * @param {number} count Packed light count.
   * @param {number} lightWords Words per light bitset.
   * @param {mat4} view This frame's view transform.
   * @param {mat4} projection This frame's projection transform.
   */
  _MarkLightTiles(scratch, tilesX, tilesY, count, lightWords, view, projection)
  {
    // The clip w gradient, in view space: a sphere whose largest w is not positive is behind the camera.
    const wx = projection[3], wy = projection[7], wz = projection[11], ww = projection[15];
    const wGradient = Math.sqrt(wx * wx + wy * wy + wz * wz);
    for (let i = 0; i < count; i++)
    {
      const f = i * FLOATS_PER_LIGHT, px = this._packed[f], py = this._packed[f + 1], pz = this._packed[f + 2], radius = this._packed[f + 3];
      const x = view[0] * px + view[4] * py + view[8] * pz + view[12];
      const y = view[1] * px + view[5] * py + view[9] * pz + view[13];
      const z = view[2] * px + view[6] * py + view[10] * pz + view[14];
      if (wx * x + wy * y + wz * z + ww + radius * wGradient <= 0) continue;
      const bit = 1 << (i & 31), word = i >>> 5;
      const columns = Tr2LightManager._SphereTileRange(scratch.columnPlanes, tilesX, x, y, z, radius);
      if (columns < 0) continue;
      const rows = Tr2LightManager._SphereTileRange(scratch.rowPlanes, tilesY, x, y, z, radius);
      if (rows < 0) continue;
      for (let c = columns >>> 16; c <= (columns & 0xFFFF); c++) scratch.columnBits[c * lightWords + word] |= bit;
      for (let r = rows >>> 16; r <= (rows & 0xFFFF); r++) scratch.rowBits[r * lightWords + word] |= bit;
      if (this._LightFlags(i) & Tr2LightManager.FLAG_AFFECTS_PARTICLES) scratch.particleBits[word] |= bit;
    }
  }

  /**
   * The tile side planes along one axis, in view space: plane `b` lies on
   * tile boundary `b` as (unit normal, offset), the normal facing the next
   * tile. Three points on each boundary, at two depths, come from the inverse
   * projection, as computelightlists builds its tile frusta from
   * PerFrameData.projInverse; so a perspective plane passes through the eye and
   * an orthographic one does not.
   *
   * @param {Float64Array} planes Receives (tiles + 1) planes, four values each.
   * @param {number} tileCount Tiles along the axis.
   * @param {number} size Pixels along the axis.
   * @param {number} tileSize Pixels per tile.
   * @param {boolean} columns True for columns (x), false for rows (y, top down).
   */
  static _TileSidePlanes(planes, tileCount, size, tileSize, columns)
  {
    const inverse = Tr2Renderer.GetInverseProjectionTransform();
    const { vec4_0, vec4_1, vec4_2, vec4_3 } = Tr2LightManager.scratch;
    // Two depths inside both clip conventions' NDC range ([0, 1] and [-1, 1]). vec4_0, vec4_1 and vec4_2 are three
    // points on a tile side plane; vec4_3 is a point inside the tile, which orients the plane.
    const unproject = (out, ndcX, ndcY, ndcZ = 0.25) =>
    {
      vec4.set(out, ndcX, ndcY, ndcZ, 1);
      vec4.transformMat4(out, out, inverse);
      return vec4.scale(out, out, 1 / out[3]);
    };
    for (let boundary = 0; boundary <= tileCount; boundary++)
    {
      const ndc = Math.min(boundary * tileSize, size) / size * 2 - 1;
      // Rows count down the screen, so increasing row is decreasing NDC y.
      const step = 1e-3;
      if (columns) { unproject(vec4_0, ndc, -1); unproject(vec4_1, ndc, 1); unproject(vec4_2, ndc, -1, 0.75); unproject(vec4_3, ndc + step, 0); }
      else { unproject(vec4_0, -1, -ndc); unproject(vec4_1, 1, -ndc); unproject(vec4_2, -1, -ndc, 0.75); unproject(vec4_3, 0, -ndc - step); }
      const ux = vec4_1[0] - vec4_0[0], uy = vec4_1[1] - vec4_0[1], uz = vec4_1[2] - vec4_0[2], vx = vec4_2[0] - vec4_0[0], vy = vec4_2[1] - vec4_0[1], vz = vec4_2[2] - vec4_0[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const length = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= length; ny /= length; nz /= length;
      let d = -(nx * vec4_0[0] + ny * vec4_0[1] + nz * vec4_0[2]);
      if (nx * vec4_3[0] + ny * vec4_3[1] + nz * vec4_3[2] + d < 0) { nx = -nx; ny = -ny; nz = -nz; d = -d; }
      planes[boundary * 4] = nx; planes[boundary * 4 + 1] = ny; planes[boundary * 4 + 2] = nz; planes[boundary * 4 + 3] = d;
    }
  }

  /**
   * The first and last tile along one axis whose two side planes a sphere
   * meets, packed as `first << 16 | last`, or -1 for none.
   *
   * @param {Float64Array} planes The axis' side planes.
   * @param {number} tileCount Tiles along the axis.
   * @param {number} x View-space centre x.
   * @param {number} y View-space centre y.
   * @param {number} z View-space centre z.
   * @param {number} radius Sphere radius.
   * @returns {number} The packed range, or -1.
   */
  static _SphereTileRange(planes, tileCount, x, y, z, radius)
  {
    let first = -1, last = -1;
    let before = planes[0] * x + planes[1] * y + planes[2] * z + planes[3];
    for (let tile = 0; tile < tileCount; tile++)
    {
      const p = (tile + 1) * 4, after = planes[p] * x + planes[p + 1] * y + planes[p + 2] * z + planes[p + 3];
      if (before >= -radius && after <= radius)
      {
        if (first < 0) first = tile;
        last = tile;
      }
      before = after;
    }
    return first < 0 ? -1 : (first << 16) | last;
  }

  /**
   * Maps each column (or row) to a run of equal light sets, and writes each
   * run's first column after the map, at `runOf[count + run]`.
   *
   * @param {Uint32Array} bits Per-column bitsets.
   * @param {Int32Array} runOf Receives the run per column, then each run's column.
   * @param {number} count Columns or rows.
   * @param {number} lightWords Words per bitset.
   * @returns {number} The number of runs.
   */
  static _BitsetRuns(bits, runOf, count, lightWords)
  {
    let runs = 0;
    for (let i = 0; i < count; i++)
    {
      let same = i > 0;
      for (let w = 0; same && w < lightWords; w++) same = bits[i * lightWords + w] === bits[(i - 1) * lightWords + w];
      if (!same) runOf[count + runs++] = i;
      runOf[i] = runs - 1;
    }
    return runs;
  }

  /**
   * The number of set bits in a 32-bit word.
   *
   * @param {number} word The word to count.
   * @returns {number} The number of set bits.
   */
  static _PopCount(word)
  {
    word -= (word >>> 1) & 0x55555555;
    word = (word & 0x33333333) + ((word >>> 2) & 0x33333333);
    return (((word + (word >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24;
  }

  /**
   * A typed array of at least `length` elements: `array` itself when it is
   * long enough, else a larger one of its type holding `array`'s contents.
   *
   * @param {ArrayBufferView} array The typed array.
   * @param {number} length The minimum length.
   * @returns {ArrayBufferView} `array`, or a new array of its type at least twice as long.
   */
  static _Grow(array, length)
  {
    if (array.length >= length) return array;
    const grown = new array.constructor(Math.max(length, array.length * 2)); // alloc: scratch grows to the largest frame seen, then is reused.
    grown.set(array);
    return grown;
  }

  /**
   * MapForWriting, copy, UnmapForWriting - Carbon's upload for a
   * CPU_WRITABLE (WRITE_OFTEN) buffer, which UpdateBuffer refuses. A null
   * source zeroes the mapping.
   *
   * @param {*} buffer The AL buffer to map.
   * @param {ArrayBufferView|null} source The bytes to copy, or null to zero the mapping.
   * @param {object} renderContext The context the buffer is mapped on.
   * @returns {boolean} False when the buffer could not be mapped.
   */
  static _WriteMapped(buffer, source, renderContext)
  {
    const { result, data } = buffer.MapForWriting(renderContext);
    if (!Succeeded(result)) return false;
    if (source) data.set(new Uint8Array(source.buffer, source.byteOffset, source.byteLength)); // alloc: byte view of the source
    else data.fill(0);
    buffer.UnmapForWriting(renderContext);
    return true;
  }

  /**
   * The packed flags of light `index`: the high 16 bits of row 1's w (contract).
   *
   * @param {number} index The packed light index.
   * @returns {number} The light's 16-bit flags word.
   */
  _LightFlags(index)
  {
    return this._packedBits[index * FLOATS_PER_LIGHT + 7] >>> 16;
  }

  /**
   * The packed PerLightData bytes for the AL to upload, borrowed (contract layout, 3 RGBA32 texels per light).
   *
   * Adapted: AL seam: Trinity owns the packed description bytes; the AL realizes LightBuffer
   * from this view. Carbon has no such seam; Tr2DataTextureManager now writes its own
   * texture, so this has no precedent.
   *
   * @returns {Float32Array} A view of the packed floats for the packed lights.
   */
  GetLightBufferData()
  {
    return this._packed.subarray(0, this._packedCount * FLOATS_PER_LIGHT);
  }

  /**
   * The number of packed lights in GetLightBufferData.
   *
   * Adapted: AL seam companion to GetLightBufferData.
   *
   * @returns {number} The packed light count.
   */
  GetLightCount()
  {
    return this._packedCount;
  }

  /**
   * Monotonic revision of the packed data, bumped by ResolveLightData, so the AL can skip unchanged re-uploads.
   *
   * Adapted: Non-Carbon extension: cheaper than the AL diffing a typed array; Carbon
   * re-uploads unconditionally.
   *
   * @returns {number} The revision counter.
   */
  GetDataRevision()
  {
    return this._revision;
  }

  /**
   * Frustum cull + pixel-size cutoff, returning the fade-band dimming factor (0 = rejected). Cull applies only when a frustum was set.
   *
   * @param {vec3} position The light's world position.
   * @param {number} radius The light's radius.
   * @returns {number} The dimming factor from 0 to 1; 1 without a frustum.
   */
  _CullAndDim(position, radius)
  {
    if (!this._frustum) return 1;
    if (!this._frustum.IsSphereVisible__CenterRadius(position, radius)) return 0;
    const size = this._frustum.GetPixelSizeAccross__CenterRadius(position, radius);
    if (!(size > this._adjustedCutoff)) return 0;
    // The fade band sits ABOVE the
    // cutoff - absent at the cutoff, full brightness FADE_SIZE above it.
    return Math.min((size - this._adjustedCutoff) / FADE_SIZE, 1);
  }

  /**
   * The slice a profile occupies, +1 biased so 0 means "no profile"
   * (Tr2Light.cpp:137: `m_lightProfile ? GetTextureIndex() + 1 : 0`).
   *
   * The index comes from the RESOURCE (`GetTextureIndex`, the texture-array
   * slice - stable, shared across managers, reused after release), never
   * from an invented per-manager counter: Carbon assigns slices through the
   * process-wide light profile array (cpp:682-686), and a manager-local
   * numbering diverges from what the shader samples the moment two managers
   * or a released slot exist. A profile carrying a baked payload but no
   * slice yet is registered here - Carbon does this in the resource's
   * DoPrepare (Tr2LightProfileRes.cpp:95-99), which the layering forbids
   * (resource cannot import trinity), so the manager performs it at the
   * first pack instead; same array, same first-fit slot, one seam later.
   * The profile is Carbon's m_lightProfile, a Tr2LightProfileRes.
   *
   * @adapted Ours: the manager registers a profile's bitmap in the profile array, as the resource layer cannot import trinity
   * @param {Tr2LightProfileRes|null} profile Resource bound to this light.
   * @returns {number} Packed profile slot, or zero while unavailable.
   */
  _ProfileSlot(profile)
  {
    if (!profile) return 0;
    // Asked where it is used, once per packed light per frame: renews the
    // profile and packs "no profile" while it is not good, which is what a
    // loading profile without a bitmap already packed (BlueAsyncRes.IsGood).
    if (!profile.IsGood()) return 0;
    let index = profile.GetTextureIndex();
    if (index < 0)
    {
      // Carbon hands the profile's m_bitmap to the array (Tr2LightProfileRes.cpp:95-99).
      const bitmap = profile.GetBitmap();
      if (bitmap.IsValid())
      {
        const element = Tr2LightManager.getLightProfileArray().AddElement(bitmap);
        if (element.IsValid())
        {
          profile.RegisterProfileElement(element);
          index = element.GetElementIndex();
        }
      }
    }
    return index >= 0 ? index + 1 : 0;
  }

  /**
   * The process-wide light profile array (Tr2LightManager.cpp:783-787).
   *
   * Carbon's is a function-local static that deliberately survives manager
   * destruction (ResetVariableStore re-registers the SAME live array,
   * cpp:199) - so under instance-per-scene managers this stays a class
   * static: two scenes share slices, and a profile's texture index means
   * the same thing everywhere. The manager publishes it as the
   * LightProfileArray global (cpp:171, 199), and effects bind its texture
   * through that variable.
   *
   * @implemented
   * @returns {Tr2TextureArray} The shared profile array.
   */
  static getLightProfileArray()
  {
    if (!Tr2LightManager._lightProfileArray)
    {
      Tr2LightManager._lightProfileArray = new Tr2TextureArray();
    }
    return Tr2LightManager._lightProfileArray;
  }

  static _lightProfileArray = null;

  /**
   * Packs _records into the 48-byte-per-light buffer per the contract layout.
   *
   * Writes at most `LIGHT_BUFFER_SIZE` records, three texels each: position and radius; colour, inner radius and flags; direction, angles and the shadow word. Sets the packed count.
   */
  _Pack()
  {
    const count = Math.min(this._records.length, LIGHT_BUFFER_SIZE);
    for (let i = 0; i < count; i++)
    {
      const record = this._records[i];
      const f = i * FLOATS_PER_LIGHT;

      // Texel 0: position + radius, four f32.
      this._packed[f] = record.position[0];
      this._packed[f + 1] = record.position[1];
      this._packed[f + 2] = record.position[2];
      this._packed[f + 3] = record.radius;

      // Texel 1: colour (premultiplied at Add time) + the packed word -
      // innerRadius f16 low, flags u16 high with the biased profile slot in
      // bits 4-15.
      this._packed[f + 4] = record.color[0];
      this._packed[f + 5] = record.color[1];
      this._packed[f + 6] = record.color[2];
      const flagsWord = Tr2LightManager.packFlags(record.flags, this._ProfileSlot(record.lightProfile));
      this._packedBits[f + 7] = toHalf(record.innerRadius) | ((flagsWord & 0xFFFF) << 16);

      // Texel 2: direction as three f16, projectionPlaneDistance, the two
      // angles, then the shadow union (h:70-84, MSVC low-bit-first layout:
      // bits 0-1 padding, 2-11 scale, 12-21 offsetX, 22-31 offsetY; the
      // raytraced mask shares the word - the paths are exclusive by
      // quality). All zeros under the shipping pin, exactly as before.
      this._packedBits[f + 8] = toHalf(record.direction[0]) | (toHalf(record.direction[1]) << 16);
      this._packedBits[f + 9] = toHalf(record.direction[2]) | (toHalf(record.projectionPlaneDistance) << 16);
      this._packedBits[f + 10] = toHalf(record.outerAngle) | (toHalf(record.innerAngle) << 16);
      this._packedBits[f + 11] = this._currentSpaceSceneShadowQuality === ShadowQuality.SHADOW_RAYTRACED
        ? (record.raytracingShadowMask ?? 0) & 0xFFFF
        : (((record.shadowMapScale ?? 0) & 0x3FF) << 2)
          | (((record.shadowMapOffsetX ?? 0) & 0x3FF) << 12)
          | (((record.shadowMapOffsetY ?? 0) & 0x3FF) << 22);
    }
    this._packedCount = count;
  }
}

// States: _InsertAtlasNode is Tr2LightManager.cpp:719-788 branch for branch and getLightProfileArray is cpp:682-686. _CreateShadowMapAtlas (cpp:442-504) and
// _GetShadowMapAtlasEntry (cpp:790-808) are adapted: the position comes back through an out object, the records are the flat _records, and the
// "everything fit" assert is dropped.
