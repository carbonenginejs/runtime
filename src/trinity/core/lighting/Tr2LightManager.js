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
// static below rather than a constant). With it false, ResolveView returns
// after the volumetric pass (cpp:676-680) and AddLight always strips
// FLAG_CASTS_SHADOWS (cpp:451-458). The caster/atlas CPU half IS ported
// (settings derivation, guillotine packer, five-pass fit, packed 10-bit
// offsets) and sits behind the same setting; only its GPU realization (the
// pooled D32 atlas texture, cpp:804-807) stays the abstraction layer's.
//
// The lights are gathered once a frame for every view (Tr2LightManagerView:
// the main view, then any reflection probe faces), each with its own
// records, packed bytes and GPU buffers. The file-static singleton is
// getOrCreateInstance; a manager can still be constructed directly for
// CPU-only use and tests.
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
import { Tr2LightManagerView, LIGHT_BUFFER_SIZE, FLOATS_PER_LIGHT } from "./Tr2LightManagerView.js";
import * as CcpLog from "#logging";
import { EnumFilter } from "../EnumFilter.js";

/** Carbon: lightsGathered (trinity/trinity/Tr2LightManager.cpp:24). */
const lightsGathered = new CcpStaticStatisticsEntry("Trinity/Tr2LightManager/lightsGathered", true, CcpStatisticsType_t.CST_COUNTER_LOW, "How many lights were pushed to GPU");

// Tr2LightManager.cpp:30-48 - copied verbatim; the buffer sizes are the ABI
// the AL uploads against.
const INDEX_BUFFER_SIZE = 8 * 1024 * 1024;
const INDEX_BUFFER_SIZE_IN_REFLECTIONS = 1024 * 1024;
const CUTOFF_PIXEL_SIZE = 7;
const FADE_SIZE = 5;
const MAX_NUM_VOLUMETRIC_LIGHTS = 16;
const MAX_NUM_SHADOWCASTING_LIGHTS = 16;
const MAX_NUM_VOLUMETRIC_LIGHTS_IN_REFLECTIONS = 16;
const HIGH_QUALITY_ATLAS_SIZE_LOG2 = 14;
const HIGH_QUALITY_ATLAS_ENTRY_MAX_SIZE = 1 << 13;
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
  /**
   * m_views (std::vector<View>) (h:256): the views the lights are gathered for, the main view first (MAIN_VIEW), made
   * with the main view's limits by the constructor (cpp:164-165).
   *
   * @carbon
   */
  @type.object.embed.array("Tr2LightManager::View")
  _views = [ Tr2LightManagerView.create__Limits(MAX_NUM_VOLUMETRIC_LIGHTS, MAX_NUM_SHADOWCASTING_LIGHTS, INDEX_BUFFER_SIZE, false) ];

  /** The views SetViews returns, in the order of its frustums; one array, refilled each call. */
  _viewList = [];

  /** The light screen-size tuples a view's resolve sorts (LightScreenSizeTuple, h:241), reused. */
  _lightTuples = [];

  /** The tuples _lightTuples takes from, reused frame to frame. */
  _tuplePool = [];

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
    atlasNodes: [ { children: [ -1, -1 ], lightIndex: -1, x: 0, y: 0, width: 0, height: 0 } ],
    qualityUsedByAtlas: ShadowQuality.SHADOW_DISABLED
  };

  /** @adapted Temporary non-compute list producer; see _UpdateCpuLightLists. */
  _cpuLightLists = false;

  /** Scratch for the CPU lists, shared by the views: tile side planes, tile and run bitsets, run maps and node chains. */
  _cpuListScratch = {
    columnPlanes: new Float64Array(0), rowPlanes: new Float64Array(0), // alloc: empty until the first build
    columnBits: new Uint32Array(0), rowBits: new Uint32Array(0), particleBits: new Uint32Array(0), setBits: new Uint32Array(0), // alloc: empty until the first build
    columnRun: new Int32Array(0), rowRun: new Int32Array(0), runHeads: new Uint32Array(0), // alloc: empty until the first build
    nodes: new Uint32Array(0), chainBits: new Uint32Array(0), chainHead: new Uint32Array(0), chainNext: new Int32Array(0), // alloc: empty until the first build
    chains: new Map()
  };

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

  /** Carbon `MAIN_VIEW` (Tr2LightManager.h:255): the main view's index in the views; the reflection probe faces follow it. */
  static MAIN_VIEW = 0;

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
   * Carbon GetUnpackedShadowMapData (cpp:911-916): the packed 10-bit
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
    out.shadowMapScale = record.shadowMapScale << shift;
    out.shadowMapOffsetX = record.shadowMapOffsetX << shift;
    out.shadowMapOffsetY = record.shadowMapOffsetY << shift;
    return out;
  }

  /**
   * Carbon Clear (cpp:280-303): for each view, clears its light indices and drops its records and selections; then
   * resets the atlas, which only the main view has, to one empty root node.
   *
   * Without a render context (a CPU-only caller) the index clear is skipped; there is no buffer to clear then.
   *
   * @param {object|null} [renderContext=null] The context the light indices are cleared on, or null.
   * @implemented
   */
  Clear(renderContext = null)
  {
    for (let i = 0; i < this._views.length; i++)
    {
      const view = this._views[i];
      if (renderContext) this.ClearLightIndices(view, renderContext);
      view._ClearRecords();
    }

    const nodes = this._shadowMap.atlasNodes;
    nodes.length = 1;
    const root = nodes[0];
    root.x = 0;
    root.y = 0;
    root.width = this._shadowMap.atlasSettings.size;
    root.height = this._shadowMap.atlasSettings.size;
    root.children[0] = -1;
    root.children[1] = -1;
    root.lightIndex = -1;
  }

  /**
   * Carbon SetViews (cpp:242-272): the views the lights are gathered for this frame, set before the gather. The first
   * frustum is the main view's, the others are reflection probe faces; a face view keeps 16 volumetric lights, no
   * shadow-casting ones and a 1M-entry index buffer. Views are made when the list grows, their buffers too when
   * resource creation is allowed (a device reset makes them later, in _OnPrepareResources), and ended when it shrinks,
   * as Carbon's erase destroys each dropped view and its buffer pointers (cpp:250-253).
   *
   * @adapted each view holds its frustum by reference where Carbon copies it: a frame's frustums do not change while
   *   its lights are gathered and resolved, and a view no SetViews has reached holds none, so a gather before it throws
   * @param {TriFrustum[]} frustums The frustums, the main view's first.
   * @param {object} renderContext The context new views' buffers are made on.
   * @returns {Tr2LightManagerView[]} The views in the order of the frustums, valid until the next SetViews.
   * @carbon
   */
  SetViews(frustums, renderContext)
  {
    if (frustums.length === 0)
    {
      CcpLog.CCP_LOGERR("Tr2LightManager: SetViews needs at least the main view");
      this._viewList.length = 0;
      return this._viewList;
    }

    if (this._views.length > frustums.length)
    {
      for (let i = frustums.length; i < this._views.length; i++)
      {
        blue.desMan.FinalDelete(this._views[i]);
      }
      this._views.length = frustums.length;
    }
    while (this._views.length < frustums.length)
    {
      const view = Tr2LightManagerView.create__Limits(MAX_NUM_VOLUMETRIC_LIGHTS_IN_REFLECTIONS, 0, INDEX_BUFFER_SIZE_IN_REFLECTIONS, true);
      this._views.push(view);
      if (Tr2Renderer.IsResourceCreationAllowed()) this.CreateViewBuffers(view, renderContext);
    }

    this._viewList.length = this._views.length;
    for (let i = 0; i < this._views.length; i++)
    {
      this._views[i]._frustum = frustums[i];
      this._viewList[i] = this._views[i];
    }
    return this._viewList;
  }

  /**
   * Carbon BindViewBuffers (cpp:274-278): points the LightBuffer and LightIndexBuffer variables at the view's buffers.
   *
   * @param {Tr2LightManagerView} view The view whose lights the next draws read.
   * @returns {void}
   * @carbon
   */
  BindViewBuffers(view)
  {
    this._lightBufferVariable.SetValue(view._lightBuffer);
    this._indexBufferVariable.SetValue(view._indexBuffer);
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
   * Carbon AddPointLight (cpp:368-410): authors a record from scratch for the main view only, in Carbon's exact order -
   * flags gate, brightness gate, frustum cull, pixel cutoff, premultiply+fade, defaults for everything a caller cannot
   * supply. The direction default is (1,0,0), never zero - a zero direction is a legal bit pattern the shader normalises
   * into NaN. The fade scales by the radius only when scaleBrightness is set (Tr2LightManager.cpp:396-399).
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
    if (brightness <= 0) return;

    const mainView = this._views[Tr2LightManager.MAIN_VIEW];
    const dimming = this._CullAndDim(mainView, position, radius);
    if (dimming <= 0) return;

    const scale = scaleBrightness ? radius * dimming : dimming;
    const record = mainView._TakeRecord();
    record.owner = null;
    record.lightData = null;
    record.lightProfile = null;
    record.lightType = 0;
    vec3.copy(record.position, position);
    vec3.set(record.direction, 1, 0, 0);
    vec3.set(record.color, color[0] * scale, color[1] * scale, color[2] * scale);
    record.radius = radius;
    record.innerRadius = innerRadius;
    record.flags = flags;
    record.outerAngle = 0;
    record.innerAngle = 0;
    record.projectionPlaneDistance = 0;
    record.shadowMapScale = 0;
    record.shadowMapOffsetX = 0;
    record.shadowMapOffsetY = 0;
    record.raytracingShadowMask = 0;
  }

  /**
   * Carbon AddLight (cpp:412-462): takes a caller-built record, applies the flag and brightness gates once, then for
   * each view: a face view takes only a light tagged for the current reflection quality (cpp:427-431); the light must
   * be in the view's frustum and above the pixel cutoff; the view stores its own premultiplied copy, the fade scaling by
   * the radius only when scaleBrightness is set (cpp:443-446); and the shadow flag is stripped from that copy on a face
   * view, or unless the setting is on and the scene quality has an atlas sized for it (cpp:451-458). Every producer
   * reuses a static scratch record, so the copy is by value, as Carbon's push is.
   *
   * @adapted Carbon's Tr2LightTags {reflects} (Tr2LightManager.h:51-54) arrives as its one member, the reflects filter
   *   (LightData.reflectionMode)
   * @param {object} record The caller-built light record; it is copied, not kept.
   * @param {boolean} [scaleBrightness=true] Whether the fade also scales by the radius.
   * @param {number} [tags=0] The reflection qualities whose face views take the light; Carbon's default is no bit.
   */
  AddLight(record, scaleBrightness = true, tags = 0)
  {
    if (!Tr2LightManager.areLightFlagsValid(record.flags)) return;

    const brightness = Math.max(record.color[0], record.color[1], record.color[2]);
    if (brightness <= 0 || record.radius <= 0) return;

    const usingShadowMap = this._currentSpaceSceneShadowQuality === ShadowQuality.SHADOW_LOW
      || this._currentSpaceSceneShadowQuality === ShadowQuality.SHADOW_HIGH;

    for (let i = 0; i < this._views.length; i++)
    {
      const view = this._views[i];
      if (view._reflection && !EnumFilter.hasBit(tags, this._reflectionQuality)) continue;

      const dimming = this._CullAndDim(view, record.position, record.radius);
      if (dimming <= 0) continue;

      let flags = record.flags;
      if (view._reflection
        || this._currentSpaceSceneShadowQuality === ShadowQuality.SHADOW_DISABLED
        || (usingShadowMap && this._shadowMap.qualityUsedByAtlas === ShadowQuality.SHADOW_DISABLED)
        || !Tr2LightManager.useDynamicLightsShadows)
      {
        flags &= ~Tr2LightManager.FLAG_CASTS_SHADOWS;
      }

      const scale = scaleBrightness ? record.radius * dimming : dimming;
      const copy = view._TakeRecord();
      copy.owner = record.owner;
      copy.lightData = record.lightData;
      copy.lightProfile = record.lightProfile;
      copy.lightType = record.lightType;
      vec3.copy(copy.position, record.position);
      vec3.copy(copy.direction, record.direction);
      vec3.set(copy.color, record.color[0] * scale, record.color[1] * scale, record.color[2] * scale);
      copy.radius = record.radius;
      copy.innerRadius = record.innerRadius;
      copy.flags = flags;
      copy.outerAngle = record.outerAngle;
      copy.innerAngle = record.innerAngle;
      copy.projectionPlaneDistance = record.projectionPlaneDistance;
      copy.shadowMapScale = 0;
      copy.shadowMapOffsetX = 0;
      copy.shadowMapOffsetY = 0;
      copy.raytracingShadowMask = 0;
    }
  }

  /**
   * Carbon ResolveLightData (cpp:619-625): resolves each view.
   *
   * @implemented
   */
  ResolveLightData()
  {
    for (let i = 0; i < this._views.length; i++)
    {
      this.ResolveView(this._views[i]);
    }
  }

  /**
   * Carbon ResolveView (cpp:627-729): the volumetric selection runs exactly as Carbon's - estimate each volumetric
   * light's screen size (the FLT_MAX inside-the-sphere sentinel clamps to the high-quality atlas size), sort descending,
   * keep the view's largest, and clear IS_VOLUMETRIC on the rest so shader and CPU agree - then, on the main view only,
   * the shadow-caster half (cpp:676-728) behind the useDynamicLightsShadows setting Carbon ships false; then the packed
   * buffer: byte layout per the contract, profile slots biased by one into flag bits 4-15, the shadow union in word 11.
   *
   * @adapted the thread-local gather vectors (cpp:629-638) are already the view's records, as the gather is sequential;
   *   the records are packed here, where Carbon's are already the packed form
   * @param {Tr2LightManagerView} view The view to resolve.
   * @carbon
   */
  ResolveView(view)
  {
    const lightData = view._lightData;
    view._shadowCastingLights.length = 0;
    view._volumetricLights.length = 0;

    const lightTuples = this._lightTuples;
    lightTuples.length = 0;
    for (let i = 0; i < lightData.length; i++)
    {
      if ((lightData[i].flags & Tr2LightManager.FLAG_IS_VOLUMETRIC) !== 0)
      {
        this._PushLightTuple(view, i);
      }
    }
    lightTuples.sort(Tr2LightManager._BySizeAcrossDescending);

    const numVolumetricLights = Math.min(view._maxVolumetricLights, lightTuples.length);
    let i = 0;
    for (; i < numVolumetricLights; i++)
    {
      view._volumetricLights.push(lightTuples[i].lightIndex);
    }
    for (; i < lightTuples.length; i++)
    {
      lightData[lightTuples[i].lightIndex].flags &= ~Tr2LightManager.FLAG_IS_VOLUMETRIC;
    }

    if (!view._reflection) this._ResolveShadowCasters(view);

    this._Pack(view);
    view._revision += 1;
  }

  /**
   * Carbon's shadow-caster half of ResolveView (cpp:676-728): the useDynamicLightsShadows/DISABLED early-out (Carbon
   * ships with the setting FALSE - it is a TRI_REGISTER_SETTING, hence a mutable static here rather than a constant),
   * then filter casters by flag, estimate screen size, sort descending, keep the view's largest, strip
   * FLAG_CASTS_SHADOWS from the rest, assign raytracing masks by rank under SHADOW_RAYTRACED, and pack the atlas for
   * LOW/HIGH.
   *
   * @param {Tr2LightManagerView} view The main view.
   */
  _ResolveShadowCasters(view)
  {
    if (!Tr2LightManager.useDynamicLightsShadows
      || this._currentSpaceSceneShadowQuality === ShadowQuality.SHADOW_DISABLED)
    {
      return;
    }

    const lightData = view._lightData;
    const lightTuples = this._lightTuples;
    lightTuples.length = 0;
    for (let i = 0; i < lightData.length; i++)
    {
      if ((lightData[i].flags & Tr2LightManager.FLAG_CASTS_SHADOWS) !== 0)
      {
        this._PushLightTuple(view, i);
      }
    }
    lightTuples.sort(Tr2LightManager._BySizeAcrossDescending);

    const raytraced = this._currentSpaceSceneShadowQuality === ShadowQuality.SHADOW_RAYTRACED;
    const numShadowCastingLights = Math.min(view._maxShadowCastingLights, lightTuples.length);
    let i = 0;
    for (; i < numShadowCastingLights; i++)
    {
      view._shadowCastingLights.push(lightTuples[i].lightIndex);
      if (raytraced)
      {
        lightData[lightTuples[i].lightIndex].raytracingShadowMask = 1 << i;
      }
    }
    for (; i < lightTuples.length; i++)
    {
      const record = lightData[lightTuples[i].lightIndex];
      record.flags &= ~Tr2LightManager.FLAG_CASTS_SHADOWS;
      if (raytraced)
      {
        record.raytracingShadowMask = 0;
      }
    }

    if (this._currentSpaceSceneShadowQuality === ShadowQuality.SHADOW_LOW
      || this._currentSpaceSceneShadowQuality === ShadowQuality.SHADOW_HIGH)
    {
      this._CreateShadowMapAtlas(view, numShadowCastingLights, lightTuples);
    }
  }

  /**
   * Appends a light screen-size tuple for one of the view's records, taken from the pool: its estimated size across
   * the view's frustum, the FLT_MAX inside-the-sphere sentinel clamped to the high-quality atlas size (cpp:650-651).
   *
   * @param {Tr2LightManagerView} view The view.
   * @param {number} lightIndex The record's index in the view.
   */
  _PushLightTuple(view, lightIndex)
  {
    const index = this._lightTuples.length;
    if (index === this._tuplePool.length) this._tuplePool.push({ lightIndex: 0, sizeAcross: 0 });
    const tuple = this._tuplePool[index];
    const record = view._lightData[lightIndex];
    const sizeAcross = view._frustum.GetPixelSizeAccrossEst__CenterRadius(record.position, record.radius);
    tuple.lightIndex = lightIndex;
    tuple.sizeAcross = sizeAcross === FLOAT_MAX ? 1 << HIGH_QUALITY_ATLAS_SIZE_LOG2 : sizeAcross;
    this._lightTuples.push(tuple);
  }

  /**
   * The order ResolveView sorts the tuples in: largest on screen first (cpp:657-659).
   *
   * @param {{sizeAcross: number}} a A tuple.
   * @param {{sizeAcross: number}} b A tuple.
   * @returns {number} Negative when `a` is larger.
   */
  static _BySizeAcrossDescending(a, b)
  {
    return b.sizeAcross - a.sizeAcross;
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
   * @param {Tr2LightManagerView} view The main view, whose records receive the entries (Carbon's lightDataList).
   * @param {number} numShadowCastingLights How many entries of `lightTuples` to place.
   * @param {Array<{lightIndex: number, sizeAcross: number}>} lightTuples The shadow-casting lights and their sizes.
   * @adapted
   */
  _CreateShadowMapAtlas(view, numShadowCastingLights, lightTuples)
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
        const record = view._lightData[lightIndex];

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
   * The main view's resolved records, borrowed. Carbon's manager-level GetLightData moved onto its views in trinity
   * 8122108a (View::GetLightData, cpp:799-802).
   *
   * @adapted hosts read the main view's lights; Carbon removed these in 8122108a and exposes no view
   * @returns {Array<object>} The main view's light records.
   */
  GetLightData()
  {
    return this._views[Tr2LightManager.MAIN_VIEW]._lightData;
  }

  /**
   * The main view's volumetric light indices, borrowed. Carbon's manager-level GetVolumetricLights moved onto its views
   * in trinity 8122108a (View::GetVolumetricLights, cpp:794-797).
   *
   * @adapted hosts read the main view's lights; Carbon removed these in 8122108a and exposes no view
   * @returns {Array<number>} The main view's volumetric light indices.
   */
  GetVolumetricLights()
  {
    return this._views[Tr2LightManager.MAIN_VIEW].GetVolumetricLights();
  }

  /**
   * The main view's shadow-casting light indices, borrowed; empty under the shipping pin. Carbon's manager-level
   * GetShadowCastingLights moved onto its views in trinity 8122108a (View::GetShadowCastingLights, cpp:789-792).
   *
   * @adapted hosts read the main view's lights; Carbon removed these in 8122108a and exposes no view
   * @returns {Array<number>} The main view's shadow-casting light indices.
   */
  GetShadowCastingLights()
  {
    return this._views[Tr2LightManager.MAIN_VIEW].GetShadowCastingLights();
  }

  /**
   * The number of lights the main view packed. Ours, read by hosts' light counts.
   *
   * @adapted hosts read the main view's lights; Carbon removed these in 8122108a and exposes no view
   * @returns {number} The main view's packed light count.
   */
  GetLightCount()
  {
    return this._views[Tr2LightManager.MAIN_VIEW].GetLightCount();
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
   * the main view's buffers (cpp:169-170), LightProfileArray names the shared
   * profile array (cpp:171, the ITr2TextureProvider overload,
   * Tr2VariableStore.cpp:209-212), and the buffers are made when a device
   * allows it.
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
    const mainView = this._views[Tr2LightManager.MAIN_VIEW];
    this._lightBufferVariable = store.RegisterVariableInternal(Tr2LightManager.LIGHT_BUFFER_NAME, TriVariableContentType.TRIVARIABLE_GPUBUFFER, mainView._lightBuffer);
    this._indexBufferVariable = store.RegisterVariableInternal(Tr2LightManager.LIGHT_INDEX_BUFFER_NAME, TriVariableContentType.TRIVARIABLE_GPUBUFFER, mainView._indexBuffer);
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
   * Carbon CreateViewBuffers (cpp:232-240): the view's light buffer, its GPU-writable index buffer of the view's size,
   * the R32_SINT node counter, and the cleared indices.
   *
   * @adapted Backends without compute use the explicitly selected CPU light-list path: a one-entry CPU-writable index
   *   buffer the CPU producer grows, and no node counter
   * @param {Tr2LightManagerView} view The view.
   * @param {object} renderContext The context the buffers are made on.
   * @carbon
   */
  CreateViewBuffers(view, renderContext)
  {
    const structured = Tr2GpuStructuredBuffer.CreationFlag;
    view._lightBuffer.Create(LIGHT_BUFFER_SIZE, BYTES_PER_LIGHT, structured.CPU_WRITABLE, renderContext);
    view._lightBuffer.SetName("Light buffer");
    view._indexBuffer.Create(this._cpuLightLists ? 1 : view._indexBufferSize, 4,
      this._cpuLightLists ? structured.CPU_WRITABLE : structured.GPU_WRITABLE, renderContext);
    view._indexBuffer.SetName("Light indices");
    if (!this._cpuLightLists)
      view._indexBufferCounter.Create(1, PixelFormat.PIXEL_FORMAT_R32_SINT, Tr2GpuBuffer.CreationFlags.GPU_WRITABLE, renderContext);
    view._cpuListDirty = true;
    this.ClearLightIndices(view, renderContext);
  }

  /**
   * Carbon OnPrepareResources (cpp:763-776): each view's buffers, the per-frame constants, and the effect's depth map
   * left empty until a dispatch sets it. DoUpdateLists points the effect at a view's buffers.
   *
   * @adapted Backends without compute use the explicitly selected CPU light-list path.
   * @returns {boolean} True.
   */
  _OnPrepareResources()
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    this._cpuLightLists = renderContext.GetCaps().SUPPORTS_COMPUTE === false;
    for (let i = 0; i < this._views.length; i++)
    {
      this.CreateViewBuffers(this._views[i], renderContext);
    }
    this._perFrameData.Create(this._perFrameRecord.byteLength, Tr2ConstantUsageAL.ONE_SHOT, null, renderContext);

    this._effect.SetParameter__TextureAL("DepthMap", null);
    return true;
  }

  /**
   * Carbon ReleaseResources (cpp:747-761): only the per-frame constants are
   * released, when their memory class is; the buffers and the effect stay.
   *
   * @implemented
   * @param {number} storage The TriStorage classes being released.
   */
  ReleaseResources(storage)
  {
    // m_perFrameData = Tr2ConstantBufferAL() (cpp:749-752).
    if (storage & this._perFrameData.GetMemoryClass()) this._perFrameData.Destroy();
  }

  /**
   * Carbon ClearLightIndices (cpp:464-472): the view's index buffer cleared to zero as a UAV, so every tile head reads
   * "no lights".
   *
   * @adapted Backends without compute use the explicitly selected CPU light-list path.
   * @param {Tr2LightManagerView} view The view.
   * @param {Tr2RenderContext} renderContext The context to clear through.
   * @returns {boolean} Whether the clear succeeded, or there was no buffer.
   */
  ClearLightIndices(view, renderContext)
  {
    const buffer = view._indexBuffer.GetGpuBuffer(0);
    if (!buffer) return true;
    if (this._cpuLightLists)
    {
      view._cpuListDirty = true;
      return Tr2LightManager._WriteMapped(buffer, null, renderContext);
    }
    const words4_0 = Tr2LightManager.scratch.words4_0;
    words4_0.fill(0);
    return Succeeded(renderContext.ClearUav(buffer, words4_0));
  }

  /**
   * Carbon UpdateLightBuffer (cpp:474-493): grows the view's light buffer to its light count, then uploads the packed
   * records and counts them.
   *
   * @implemented
   * @param {Tr2LightManagerView} view The view.
   * @param {Tr2RenderContext} renderContext The context to write through.
   * @returns {boolean} Whether the upload succeeded.
   */
  UpdateLightBuffer(view, renderContext)
  {
    const count = view._packedCount;
    if (view._lightBuffer.GetCount() < count)
    {
      const grown = Math.max(view._lightBuffer.GetCount() + 1024, count);
      view._lightBuffer.Create(grown, BYTES_PER_LIGHT, Tr2GpuStructuredBuffer.CreationFlag.CPU_WRITABLE, renderContext);
      view._lightBuffer.SetName("Light buffer");
    }
    const buffer = view._lightBuffer.GetGpuBuffer(0);
    if (!buffer) return false;
    // cpp:487-491: a WRITE_OFTEN buffer is written through a map.
    if (!Tr2LightManager._WriteMapped(buffer, view.GetLightBufferData(), renderContext)) return false;
    lightsGathered.Add(count);
    return true;
  }

  /**
   * Carbon UpdateLists (cpp:731-745): the view's lists are built, or cleared when it has no lights or the build fails.
   *
   * @implemented
   * @param {Tr2LightManagerView} view The view.
   * @param {object} depthMap The scene depth, the render target's size.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {boolean} Whether the lists were built.
   */
  UpdateLists(view, depthMap, renderContext)
  {
    if (view._packedCount === 0)
    {
      this.ClearLightIndices(view, renderContext);
      return true;
    }
    const built = this.DoUpdateLists(view, depthMap, renderContext);
    if (!built) this.ClearLightIndices(view, renderContext);
    return built;
  }

  /**
   * Carbon DoUpdateLists (cpp:495-539): uploads the view's light buffer, points the shared effect at the view's buffers,
   * fills PerFrameData, binds it at the per-frame pixel register for the compute stage, and runs computelightlists -
   * Clear (1x1x1) zeroes the node counter, then Main runs one 16x16 group per tile over the depth map, linking each
   * tile's lights into the view's index buffer.
   *
   * The tile count follows the render target's size, as Carbon's does. The depth map is bound for the dispatch only.
   *
   * @adapted Backends without compute use the explicitly selected CPU light-list path.
   * @param {Tr2LightManagerView} view The view.
   * @param {Tr2TextureAL} depthMap The scene depth.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {boolean} Whether both dispatches ran.
   */
  DoUpdateLists(view, depthMap, renderContext)
  {
    if (this._cpuLightLists)
      return view._lightBuffer.IsValid() && view._indexBuffer.IsValid()
        && this.UpdateLightBuffer(view, renderContext) && this._UpdateCpuLightLists(view, renderContext);
    if (!view._lightBuffer.IsValid() || !view._indexBuffer.IsValid() || !view._indexBufferCounter.IsValid()) return false;

    if (!this.UpdateLightBuffer(view, renderContext)) return false;

    // The effect is shared by all the views (cpp:504-507).
    this._effect.SetParameter__GpuBuffer("LightBuffer", view._lightBuffer);
    this._effect.SetParameter__GpuBuffer("LightIndices", view._indexBuffer);
    this._effect.SetParameter__GpuBuffer("LightIndexCount", view._indexBufferCounter);

    const floats = this._perFrameFloats;
    const words = this._perFrameWords;
    const esm = renderContext.GetEffectStateManager();

    // Tr2LightManager.cpp:509-518.
    mat4.transpose(this._perFrameProjInverse, Tr2Renderer.GetInverseProjectionTransform());
    mat4.transpose(this._perFrameViewInverse, Tr2Renderer.GetInverseViewTransform());
    floats.set(Tr2Renderer.GetViewPosition(), PER_FRAME_CAMERA_POS);
    words[PER_FRAME_WIDTH] = esm.renderTargetWidth >>> 0;
    words[PER_FRAME_HEIGHT] = esm.renderTargetHeight >>> 0;
    words[PER_FRAME_TILES_X] = Math.floor((words[PER_FRAME_WIDTH] + (TILE_WIDTH - 1)) / TILE_WIDTH);
    words[PER_FRAME_TILES_Y] = Math.floor((words[PER_FRAME_HEIGHT] + (TILE_HEIGHT - 1)) / TILE_HEIGHT);
    words[PER_FRAME_LIGHT_COUNT] = Math.min(view._lightBuffer.GetCount(), view._packedCount);
    words[PER_FRAME_INDEX_BUFFER_SIZE] = view._indexBufferSize;

    this._effect.SetParameter__TextureAL("DepthMap", depthMap);
    try
    {
      // The per-frame constants are released with their memory class
      // (ReleaseResources); the fill recreates them (cpp:524).
      if (!Tr2RenderUtils.fillAndSetConstants(this._perFrameData, words, this._perFrameRecord.byteLength, 1 << ShaderType.COMPUTE_SHADER, PER_FRAME_PS, renderContext))
      {
        return false;
      }
      if (!Tr2Renderer.runComputeShader(this._effect, "Clear", 1, 1, 1, renderContext)) return false;
      return Tr2Renderer.runComputeShader(this._effect, words[PER_FRAME_TILES_X], words[PER_FRAME_TILES_Y], 1, renderContext);
    }
    finally
    {
      // ON_BLOCK_EXIT (cpp:522): the depth map is unbound however the dispatch ends.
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
   * @param {Tr2LightManagerView} lightView The view whose lists are built.
   * @param {Tr2RenderContext} renderContext Destination buffer's context.
   * @returns {boolean} Whether a complete, bounded list is available.
   */
  _UpdateCpuLightLists(lightView, renderContext)
  {
    const esm = renderContext.GetEffectStateManager();
    const width = esm.renderTargetWidth, height = esm.renderTargetHeight;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) return false;
    const tilesX = Math.ceil(width / TILE_WIDTH), tilesY = Math.ceil(height / TILE_HEIGHT), tiles = tilesX * tilesY;
    if (tiles * 3 > INDEX_BUFFER_SIZE || tilesX > 0xFFFF || tilesY > 0xFFFF) return false;
    const count = lightView._packedCount;
    const view = Tr2Renderer.GetViewTransform(), projection = Tr2Renderer.GetProjectionTransform();
    if (!this._CpuLightListInputsChanged(lightView, width, height, count, view, projection)) return true;

    const scratch = this._CpuLightListScratch(tilesX, tilesY, count);
    const lightWords = (count + 31) >>> 5;
    Tr2LightManager._TileSidePlanes(scratch.columnPlanes, tilesX, width, TILE_WIDTH, true);
    Tr2LightManager._TileSidePlanes(scratch.rowPlanes, tilesY, height, TILE_HEIGHT, false);
    this._MarkLightTiles(lightView, scratch, tilesX, tilesY, count, lightWords, view, projection);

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
    if (lightView._indexBuffer.GetCount() < required)
    {
      if (!Succeeded(lightView._indexBuffer.Create(required, 4, Tr2GpuStructuredBuffer.CreationFlag.CPU_WRITABLE, renderContext))) return false;
      lightView._indexBuffer.SetName("Light indices");
    }
    const buffer = lightView._indexBuffer.GetGpuBuffer(0);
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
    lightView._cpuListDirty = false;
    return true;
  }

  /**
   * Whether the CPU light lists must be rebuilt, recording the inputs they are
   * about to be built with.
   *
   * @param {Tr2LightManagerView} lightView The view whose lists these are.
   * @param {number} width Target width.
   * @param {number} height Target height.
   * @param {number} count Packed light count.
   * @param {mat4} view This frame's view transform.
   * @param {mat4} projection This frame's projection transform.
   * @returns {boolean} Whether anything the lists depend on changed.
   */
  _CpuLightListInputsChanged(lightView, width, height, count, view, projection)
  {
    let changed = lightView._cpuListDirty || width !== lightView._cpuListWidth || height !== lightView._cpuListHeight
      || lightView._cpuListFlags.length !== count;
    for (let i = 0; i < 16; i++)
    {
      if (lightView._cpuListView[i] !== Math.fround(view[i]) || lightView._cpuListProjection[i] !== Math.fround(projection[i])) changed = true;
    }
    if (lightView._cpuListSpheres.length !== count * 4)
    {
      lightView._cpuListSpheres = new Float32Array(count * 4); // alloc: one sphere per light, replaced only when the count changes.
      lightView._cpuListFlags = new Uint16Array(count); // alloc: one flag word per light, replaced only when the count changes.
      changed = true;
    }
    for (let i = 0; i < count; i++)
    {
      const f = i * FLOATS_PER_LIGHT;
      for (let k = 0; k < 4; k++)
      {
        if (lightView._cpuListSpheres[i * 4 + k] !== lightView._packed[f + k]) { lightView._cpuListSpheres[i * 4 + k] = lightView._packed[f + k]; changed = true; }
      }
      const flags = this._LightFlags(lightView, i);
      if (lightView._cpuListFlags[i] !== flags) { lightView._cpuListFlags[i] = flags; changed = true; }
    }
    lightView._cpuListView.set(view);
    lightView._cpuListProjection.set(projection);
    lightView._cpuListWidth = width;
    lightView._cpuListHeight = height;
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
   * @param {Tr2LightManagerView} lightView The view whose lights are marked.
   * @param {object} scratch The CPU lists' scratch.
   * @param {number} tilesX Tile columns.
   * @param {number} tilesY Tile rows.
   * @param {number} count Packed light count.
   * @param {number} lightWords Words per light bitset.
   * @param {mat4} view This frame's view transform.
   * @param {mat4} projection This frame's projection transform.
   */
  _MarkLightTiles(lightView, scratch, tilesX, tilesY, count, lightWords, view, projection)
  {
    // The clip w gradient, in view space: a sphere whose largest w is not positive is behind the camera.
    const wx = projection[3], wy = projection[7], wz = projection[11], ww = projection[15];
    const wGradient = Math.sqrt(wx * wx + wy * wy + wz * wz);
    for (let i = 0; i < count; i++)
    {
      const f = i * FLOATS_PER_LIGHT, px = lightView._packed[f], py = lightView._packed[f + 1], pz = lightView._packed[f + 2], radius = lightView._packed[f + 3];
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
      if (this._LightFlags(lightView, i) & Tr2LightManager.FLAG_AFFECTS_PARTICLES) scratch.particleBits[word] |= bit;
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
   * @param {Tr2LightManagerView} lightView The view the light is packed in.
   * @param {number} index The packed light index.
   * @returns {number} The light's 16-bit flags word.
   */
  _LightFlags(lightView, index)
  {
    return lightView._packedBits[index * FLOATS_PER_LIGHT + 7] >>> 16;
  }

  /**
   * Carbon AddLight's and AddPointLight's per-view test (cpp:433-442, 385-394): the light must be in the view's frustum
   * and above the pixel-size cutoff; it fades in over FADE_SIZE pixels above the cutoff.
   *
   * @param {Tr2LightManagerView} view The view.
   * @param {vec3} position The light's world position.
   * @param {number} radius The light's radius.
   * @returns {number} The dimming factor from 0 to 1, where 0 rejects the light.
   */
  _CullAndDim(view, position, radius)
  {
    if (!view._frustum.IsSphereVisible__CenterRadius(position, radius)) return 0;
    const size = view._frustum.GetPixelSizeAccross__CenterRadius(position, radius);
    if (!(size > this._adjustedCutoff)) return 0;
    return Math.min((size - this._adjustedCutoff) / FADE_SIZE, 1);
  }

  /**
   * The slice a profile occupies, +1 biased so 0 means "no profile"
   * (Tr2Light.cpp:145: `m_lightProfile ? GetTextureIndex() + 1 : 0`).
   *
   * The index comes from the RESOURCE (`GetTextureIndex`, the texture-array
   * slice - stable, shared across managers, reused after release), never
   * from an invented per-manager counter: Carbon assigns slices through the
   * process-wide light profile array (cpp:682-686), and a manager-local
   * numbering diverges from what the shader samples the moment two managers
   * or a released slot exist. The resource takes its slice when it is prepared
   * (Tr2LightProfileRes.cpp:95-99). The profile is Carbon's m_lightProfile, a
   * Tr2LightProfileRes.
   *
   * Fix (Tr2Light.cpp:145; Carbon known defect CE-408): Carbon packs `GetTextureIndex() + 1` with no readiness test,
   * and a profile whose element is not yet taken, or was refused, reports index 0, so it packs 1 and samples slice 0,
   * another profile's, until it has its own; in the port a profile with no valid element answers index -1
   * (Tr2LightProfileRes.GetTextureIndex), which packs 0 (no profile).
   *
   * @adapted Ours: the manager packs the slot from the record's profile (Tr2Light.cpp:145 packs it into the record),
   *   and asks the profile IsGood there, which renews it.
   * @param {Tr2LightProfileRes|null} profile Resource bound to this light.
   * @returns {number} Packed profile slot, or zero while unavailable.
   */
  _ProfileSlot(profile)
  {
    if (!profile) return 0;
    // Asked where it is used, once per packed light per frame: renews the profile (resource lifecycle).
    profile.IsGood();
    return profile.GetTextureIndex() + 1;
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
   * Packs the view's records into its 48-byte-per-light buffer per the contract layout.
   *
   * Writes at most `LIGHT_BUFFER_SIZE` records, three texels each: position and radius; colour, inner radius and flags; direction, angles and the shadow word. Sets the packed count.
   *
   * @param {Tr2LightManagerView} view The view.
   */
  _Pack(view)
  {
    const count = Math.min(view._lightData.length, LIGHT_BUFFER_SIZE);
    for (let i = 0; i < count; i++)
    {
      const record = view._lightData[i];
      const f = i * FLOATS_PER_LIGHT;

      // Texel 0: position + radius, four f32.
      view._packed[f] = record.position[0];
      view._packed[f + 1] = record.position[1];
      view._packed[f + 2] = record.position[2];
      view._packed[f + 3] = record.radius;

      // Texel 1: colour (premultiplied at Add time) + the packed word -
      // innerRadius f16 low, flags u16 high with the biased profile slot in
      // bits 4-15.
      view._packed[f + 4] = record.color[0];
      view._packed[f + 5] = record.color[1];
      view._packed[f + 6] = record.color[2];
      const flagsWord = Tr2LightManager.packFlags(record.flags, this._ProfileSlot(record.lightProfile));
      view._packedBits[f + 7] = toHalf(record.innerRadius) | ((flagsWord & 0xFFFF) << 16);

      // Texel 2: direction as three f16, projectionPlaneDistance, the two
      // angles, then the shadow union (h:70-84, MSVC low-bit-first layout:
      // bits 0-1 padding, 2-11 scale, 12-21 offsetX, 22-31 offsetY; the
      // raytraced mask shares the word - the paths are exclusive by
      // quality). All zeros under the shipping pin, exactly as before.
      view._packedBits[f + 8] = toHalf(record.direction[0]) | (toHalf(record.direction[1]) << 16);
      view._packedBits[f + 9] = toHalf(record.direction[2]) | (toHalf(record.projectionPlaneDistance) << 16);
      view._packedBits[f + 10] = toHalf(record.outerAngle) | (toHalf(record.innerAngle) << 16);
      view._packedBits[f + 11] = this._currentSpaceSceneShadowQuality === ShadowQuality.SHADOW_RAYTRACED
        ? record.raytracingShadowMask & 0xFFFF
        : ((record.shadowMapScale & 0x3FF) << 2)
          | ((record.shadowMapOffsetX & 0x3FF) << 12)
          | ((record.shadowMapOffsetY & 0x3FF) << 22);
    }
    view._packedCount = count;
  }
}

// States: _InsertAtlasNode is Tr2LightManager.cpp:820-889 branch for branch and getLightProfileArray is cpp:783-787. _CreateShadowMapAtlas (cpp:541-607) and
// _GetShadowMapAtlasEntry (cpp:891-909) are adapted: the position comes back through an out object, the records are the main view's, and the
// "everything fit" assert is dropped.
