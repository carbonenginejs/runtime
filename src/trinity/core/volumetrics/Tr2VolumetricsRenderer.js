import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Tr2VolumetricsRenderer.h
// Source: trinity/trinity/Tr2VolumetricsRenderer.cpp
// Source: trinity/trinity/Tr2VolumetricsRenderer_Blue.cpp
import { meta, type } from "#schema";
import { mat4 } from "#math/mat4";
import { vec2 } from "#math/vec2";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { Tr2VolumerticQuality } from "../../generated/trinityCore/enums.js";
import { Tr2TextureReference } from "../Tr2TextureReference.js";
import { PriorityBlend } from "../PriorityBlend.js";
import { Tr2VariableStore } from "../variable/Tr2VariableStore.js";
import { Tr2Effect } from "../../shader/Tr2Effect.js";
import { Tr2VolumetricsRendererFogViewDependentResources } from "./Tr2VolumetricsRendererFogViewDependentResources.js";
import { PER_OBJECT_VS, Tr2Renderer } from "../Tr2Renderer.js";
import { TriRenderBatchAccumulator } from "../batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { EveComponentType } from "../../eve/EntityComponents.js";
import { Tr2LightManager } from "../lighting/Tr2LightManager.js";
import { CjsTr2VolumetricsRendererLayout } from "../rawData/layouts/CjsTr2VolumetricsRendererLayout.js";
import { PixelFormat, ShaderType, TextureType, Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { Failed, Tr2ConstantBufferAL } from "#trinityal";
import { RawData } from "../rawData/RawData.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { BitmapDimensions as Tr2BitmapDimensions } from "#imageio";
import { RenderingMode } from "#consts/graphics";
import { Tr2TextureAL } from "../../../trinityal/Tr2TextureAL/Tr2TextureAL.js";
import { Tr2SubresourceData } from "../../../trinityal/Tr2HalHelperStructures/Tr2SubresourceData.js";
import { ShadowQuality, TriVariableContentType } from "../../generated/trinityCore/enums.js";
import { Tr2GpuProfiler } from "../Tr2GpuProfiler.js";
import { GPU_REGION, GPU_REGION_END } from "../Tr2GpuProfilerZone.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";


const FROXEL_FOG_COMPONENT = "FroxelFogSettings";
const FOG_COLOR_SCRATCH = vec3.create();
const EMPTY_VOLUME_TEXEL = Uint8Array.of(0, 0, 0, 0);

/** ScalingMatrix( 0.5, -0.5, 1 ) * TranslationMatrix( 0.5, 0.5, 0 ): clip space to shadow-map UV, y flipped (cpp:1004). */
const SHADOW_CLIP_TO_UV = mat4.fromValues(0.5, 0, 0, 0, 0, -0.5, 0, 0, 0, 0, 1, 0, 0.5, 0.5, 0, 1);

/** The fog's DynamicLights staging: PerLightData copied as bytes, then written as uint32 lanes, so bit fields survive. */
const { PER_LIGHT_DATA_LANES, MAX_FOG_DYNAMIC_LIGHTS } = CjsTr2VolumetricsRendererLayout;
const FOG_LIGHTS = new Float32Array(MAX_FOG_DYNAMIC_LIGHTS * PER_LIGHT_DATA_LANES); // alloc: module staging for DynamicLights
const FOG_LIGHT_BITS = new Uint32Array(FOG_LIGHTS.buffer); // alloc: uint32 view of the same staging bytes




/**
 * Renders cloud slices and shadows, blends scene fog settings, keeps the fog's Mie environment map, and renders the
 * froxel fog through Carbon's private RenderFog worker (_RenderFog_Resources): calculate, temporally filter and
 * raymarch the froxels, then apply them over the scene with one alpha-blended screen quad. EveSpaceScene's
 * RenderVolumetrics calls RenderFog for the view the render driver draws.
 *
 * The froxel passes are Carbon's shipped compute effects on every backend, and the froxel volume is RGBA16F, because
 * those shaders keep the accumulated density in its alpha (see _RenderFog_Resources). WebGPU translates them to WGSL.
 * The reflection set's in-place raymarch (INPUT_SOURCE_OUTPUT_TEXTURE) reads back its own storage texture, which
 * needs texture-formats-tier2; without it that permutation is not selected and reflections take Carbon's empty fog
 * texture (RenderFogIntoReflectionMap).
 * WebGL2 has no compute, so its render context runs each dispatch as fragment draws into the volume's layers.
 * The froxel constants follow the shipped shaders too: two matrices lead Carbon's FogPerObjectData
 * (CjsTr2VolumetricsRendererLayout), and the second carries the inverse projection (_UpdatePerObjectData).
 */
@be.define({
  name: "Tr2VolumetricsRenderer",
  // Tr2VolumetricsRenderer.h:62-63: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2VolumetricsRenderer_Blue.cpp:28-170, in Carbon's order.
  members: [
    [ be.ATTR_CHOOSER, "quality", be.READWRITE | be.ENUM, "trinity.Tr2VolumerticQuality" ],
    [ be.ATTR, "scaleFactor", be.READWRITE ],
    [ be.ATTR, "blur", be.READWRITE ],
    [ be.ATTR, "castShadows", be.READWRITE ],
    [ be.ATTR, "receiveShadows", be.READWRITE ],
    [ be.ATTR, "thickness", be.READ ],
    [ be.ATTR, "lightDirectionality", be.READ ],
    [ be.ATTR, "environmentIntensity", be.READ ],
    [ be.ATTR, "environmentDirectionality", be.READ ],
    [ be.ATTR, "fogColor", be.READ ],
    [ be.ATTR, "backgroundVisibility", be.READ ],
    [ be.ATTR, "godRayNoiseIntensity", be.READ ],
    [ be.ATTR, "godRayNoiseFrequency", be.READ ],
    [ be.ATTR, "godRayNoiseAnimationSpeed", be.READ ],
    [ be.ATTR, "fogNoiseIntensity", be.READ ],
    [ be.ATTR, "fogNoiseFrequency", be.READ ],
    [ be.ATTR, "fogNoiseMovementSpeed", be.READ ],
    [ be.ATTR, "reflectionIntensity", be.READ ],
    [ be.ATTR, "logBlending", be.READWRITE ],
    [ be.ATTR, "logBlendingSmoothness", be.READWRITE ],
    [ be.ATTR, "gameBackClip", be.READWRITE ],
    [ be.ATTR, "mieEnvironmentMap", be.READ ]
  ]
})
export class Tr2VolumetricsRenderer extends IRoot
{
  /**
   * Releases the native by-value constant-buffer member.
   * Carbon: ~Tr2VolumetricsRenderer, implicit: m_fogConstantBuffer (trinity/trinity/Tr2VolumetricsRenderer.h:308).
   * @adapted Explicit Destroy replaces implicit shared_ptr member release; referenced effects and textures retain their existing lifetime policy.
   * @adapted Native batch accumulator and shadow constant buffer (Tr2VolumetricsRenderer.h:310-312) are not acquired by this JS class.
   * @returns {void}
   */
  _Destructor()
  {
    this._fogConstantBuffer.Destroy();
  }


  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Tr2VolumetricsRenderer_Blue.cpp:29); chooser Tr2VolumetricQuality_Chooser (trinity/trinity/Tr2VolumetricsRenderer_Blue.cpp:8). */
  @type.int32
  @type.enum("trinity.Tr2VolumerticQuality")
  @meta.ui({
    group: "Clouds"
  })
  quality = Tr2VolumerticQuality.High;

  /** m_mieEnvironmentMap (Tr2TextureReferencePtr) [READ] */
  @type.object.ref("Tr2TextureReference")
  mieEnvironmentMap = new Tr2TextureReference();

  /** m_blur (bool) [READWRITE] */
  @type.boolean
  @meta.ui({
    group: "Clouds"
  })
  blur = true;

  /** m_logBlending (bool) [READWRITE] */
  @type.boolean
  @meta.ui({
    group: "Froxel Fog"
  })
  logBlending = true;

  /** m_gameBackClip (float) [READWRITE] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  gameBackClip = 1e6;

  /** m_froxelFogSettings.backgroundVisibility.value [READ] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  backgroundVisibility = 0;

  /** m_froxelFogSettings.thickness.value [READ] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  thickness = 0;

  /** m_froxelFogSettings.environmentDirectionality.value [READ] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  environmentDirectionality = 0;

  /** m_froxelFogSettings.lightDirectionality.value [READ] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  lightDirectionality = 0;

  /** m_froxelFogSettings.godRayNoiseAnimationSpeed.value [READ] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  godRayNoiseAnimationSpeed = 0;

  /** m_froxelFogSettings.fogNoiseMovementSpeed.value [READ] */
  @type.vec3
  @meta.ui({
    group: "Froxel Fog"
  })
  fogNoiseMovementSpeed = vec3.create();

  /** m_froxelFogSettings.fogColor.value [READ] */
  @type.color
  @meta.ui({
    group: "Froxel Fog"
  })
  fogColor = vec4.create();

  /** m_froxelFogSettings.godRayNoiseFrequency.value [READ] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  godRayNoiseFrequency = 0;

  /** m_froxelFogSettings.fogNoiseFrequency.value [READ] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  fogNoiseFrequency = 0;

  /** m_froxelFogSettings.godRayNoiseIntensity.value [READ] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  godRayNoiseIntensity = 0;

  /** m_froxelFogSettings.fogNoiseIntensity.value [READ] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  fogNoiseIntensity = 0;

  /** m_logBlendingSmoothness (double) [READWRITE] */
  @type.float64
  @meta.ui({
    group: "Froxel Fog"
  })
  logBlendingSmoothness = 4;

  /** m_froxelFogSettings.environmentIntensity.value [READ] */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  environmentIntensity = 0;

  /** The blended reflection intensity (m_froxelFogSettings.reflectionIntensity, Blue read-only). */
  @type.float32
  @meta.ui({
    group: "Froxel Fog"
  })
  reflectionIntensity = 1;

  /** m_castShadows (bool) [READWRITE] */
  @type.boolean
  @meta.ui({
    group: "Clouds"
  })
  castShadows = false;

  /** m_receiveShadows (bool) [READWRITE] */
  @type.boolean
  @meta.ui({
    group: "Clouds"
  })
  receiveShadows = false;

  /** m_scaleFactor (float) [READWRITE] */
  @type.float32
  @meta.ui({
    group: "Clouds"
  })
  scaleFactor = 0.7;

  /** @carbon */
  @type.float64
  _godRayNoiseAnimation = 0;

  /** @carbon */
  @type.float64Array
  _fogNoiseMovement = new Float64Array(3); // alloc: Carbon Vector3d; no double-precision math type

  /** @carbon */
  @type.vec4.array(2)
  _planets = [ vec4.fromValues(0, 0, 0, -1), vec4.fromValues(0, 0, 0, -1) ];

  /** @carbon */
  @type.float32
  _sunAngle = 0;

  /**
   * m_fogResources / m_fogReflectionResources (cpp:51-52): the scene view's froxels filter temporally.
   *
   * @carbon
   */
  _fogResources = new Tr2VolumetricsRendererFogViewDependentResources(true);
  /** @carbon */
  _fogReflectionResources = new Tr2VolumetricsRendererFogViewDependentResources(false);

  /** m_froxel3DNoise (cpp:80-98): 64³ signed random noise, created in the constructor. */
  /** Carbon: m_froxel3DNoise (trinity/trinity/Tr2VolumetricsRenderer.h:213).
   *
   * @carbon
   */
  @type.object.ref("Tr2TextureReference")
  _froxel3DNoise = new Tr2TextureReference();

  /**
   * m_godRayNoiseMatrix (cpp:100-102): a double-precision matrix kept aligned with the sun.
   *
   * @carbon
   */
  @type.float64Array
  _godRayNoiseMatrix = new Float64Array([ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ]); // alloc: Carbon double[16]; no double-precision math type

  /** m_updateMieEnvironmentMap and the environment map's update state (cpp:104-122). */
  /** Carbon: m_updateMieEnvironmentMap (trinity/trinity/Tr2VolumetricsRenderer.h:224).
   *
   * @carbon
   */
  @type.object.ref("Tr2Effect")
  _updateMieEnvironmentMap = new Tr2Effect();
  /** @carbon */
  @type.vec2
  _environmentJitter = vec2.create();
  /** @carbon */
  @type.float32
  _environmentRandom = 0;
  /** @carbon */
  @type.float32
  _previousEnvironmentG = 0;
  /** @carbon */
  @type.float32
  _environmentBlendCounter = 0;

  /**
   * m_isReflectionProbe (h:112-115): scales the fog by reflectionIntensity while a probe renders.
   *
   * @carbon
   */
  @type.boolean
  _isReflectionProbe = false;

  /**
   * m_fogConstantBuffer (h:303), by value, created on first use (cpp:661-663); and the record its bytes are filled from.
   *
   * @carbon
   */
  _fogConstantBuffer = new Tr2ConstantBufferAL();
  /** The FogPerObjectData record _fogConstantBuffer's bytes are filled from. */
  _fogPerObjectData = RawData.create("FogPerObjectData");

  /**
   * Native cloud pass effects (cpp:51-66).
   *
   * @carbon
   */
  @type.object.ref("Tr2Effect")
  volumeBlit = new Tr2Effect();
  /** @carbon */
  @type.object.ref("Tr2Effect")
  downsampleDepth = new Tr2Effect();
  /** @carbon */
  @type.object.ref("Tr2Effect")
  hBlur = new Tr2Effect();
  /** @carbon */
  @type.object.ref("Tr2Effect")
  vBlur = new Tr2Effect();
  /**
   * Native unsorted cloud accumulator.
   *
   * @carbon
   */
  batches = new TriRenderBatchAccumulator();
  /**
   * Last dimensions requested, for the native empty-scene cache keepalive.
   *
   * @carbon
   */
  @type.uint32
  lastRequestedWidth = 0;
  /** @carbon */
  @type.uint32
  lastRequestedHeight = 0;

  /**
   * Reserves the fog and volume texture globals, sets the cloud and fog effect paths, and creates the 64³ froxel
   * noise texture on the main-thread render context (cpp:47-123).
   *
   * Noise uses the shared TriRandInt(-127, +128) implementation (TriMath.cpp:998-1004).
   */
  constructor()
  {
    super();
    const store = Tr2VariableStore.globalStore();
    store.RegisterVariable__TextureAL("EveSceneFogVolumeMap", new Tr2TextureAL());
    store.RegisterVariable__TextureAL("VolumetricDepthMap", new Tr2TextureAL());
    store.RegisterVariableInternal("EveSceneMieEnvironmentMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this.mieEnvironmentMap);
    store.RegisterVariable__TextureAL("EveSceneFroxelFogMap", new Tr2TextureAL());
    const path = "res:/Graphics/Effect/Managed/Space/SpecialFX/Volumetric/";
    this.volumeBlit.SetEffectPathName(path + "VolumeBlit.fx");
    this.downsampleDepth.SetEffectPathName(path + "DownsampleDepth.fx");
    this.hBlur.SetOption("SOURCE_TYPE", "SOURCE_TYPE_ARRAY");
    this.hBlur.SetEffectPathName(path + "BlurVolumetric.fx");
    this.vBlur.SetOption("SOURCE_TYPE", "SOURCE_TYPE_TEXTURE");
    this.vBlur.SetEffectPathName(path + "BlurVolumetric.fx");

    this._CreateFroxel3DNoise();

    this._updateMieEnvironmentMap.SetEffectPathName("res:/Graphics/Effect/Managed/Space/SpecialFX/Volumetric/Fog/UpdateMieEnvironmentMap.fx");
  }

  /**
   * Creates the 64³ froxel noise texture on the main-thread render context (cpp:80-98).
   *
   * Fix (Tr2VolumetricsRenderer.cpp:80-98, :391; Carbon known defect CE-491): Carbon creates it once, in its
   * constructor, as a plain texture rather than a device resource, so a device change destroys it
   * (DestroyDeviceResources) and nothing makes it again. The constructor and `UpdateFogSettings` share this, the
   * latter when the texture is not valid.
   *
   * @returns {void}
   */
  _CreateFroxel3DNoise()
  {
    const noiseResolution = 64;
    const noiseData = new Int8Array(noiseResolution * noiseResolution * noiseResolution); // alloc: noise upload, made again only after a device change
    for (let index = 0; index < noiseData.length; index++) noiseData[index] = carbonRandom.triRandIntRange(-127, 128);
    this._froxel3DNoise.GetTexture().Create__GpuUsageCpuUsageInitialData(Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_3D, PixelFormat.PIXEL_FORMAT_R8_SNORM, noiseResolution, noiseResolution, noiseResolution, 1, 1), Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.NONE,
    [ new Tr2SubresourceData(new Uint8Array(noiseData.buffer), noiseResolution, noiseResolution * noiseResolution) ], // alloc: byte view of the noise upload
    Tr2RenderContext_GetMainThreadRenderContext());
  }

  /**
   * Updates all fog attributes from the scene's nominal component registry.
   *
   * Calls `GetFroxelFogSettings` directly on every registered component (the
   * registry validated each as an `ITr2FroxelFogSettings` when it was added),
   * sorts the records by descending priority and blends each attribute through
   * `PriorityBlend.accumulate`. With `logBlending`, thickness is blended in
   * log space and converted back (cpp:341-395).
   *
   * @adapted each attribute is selected by an accessor function where Carbon's
   *   FROXEL_ACCUMULATE macro passes a member pointer.
   * @param {object} registry The scene's component registry.
   * @param {EveUpdateContext} updateContext The frame's update context; its delta time is read.
   * @carbon
   */
  UpdateFogSettings(registry, updateContext)
  {
    const settings = Array.from(registry.GetComponents(FROXEL_FOG_COMPONENT), component =>
      component.GetFroxelFogSettings());

    const smoothness = this.logBlendingSmoothness;
    for (let i = 0; i < settings.length; i++)
    {
      const value = settings[i];
      value.logThickness.value = Math.log1p(Number(value.thickness.value) * smoothness);
      value.logThickness.enabled = value.thickness.enabled;
    }
    settings.sort((a, b) => b.priority - a.priority);

    this.thickness = PriorityBlend.accumulate(settings, value => value.thickness);
    this.lightDirectionality = PriorityBlend.accumulate(settings, value => value.lightDirectionality);
    this.environmentIntensity = PriorityBlend.accumulate(settings, value => value.environmentIntensity);
    this.environmentDirectionality = PriorityBlend.accumulate(settings, value => value.environmentDirectionality);
    PriorityBlend.accumulate(settings, value => value.fogColor, this.fogColor);
    this.backgroundVisibility = PriorityBlend.accumulate(settings, value => value.backgroundVisibility);
    this.godRayNoiseIntensity = PriorityBlend.accumulate(settings, value => value.godRayNoiseIntensity);
    this.godRayNoiseFrequency = PriorityBlend.accumulate(settings, value => value.godRayNoiseFrequency);
    this.godRayNoiseAnimationSpeed = PriorityBlend.accumulate(settings, value => value.godRayNoiseAnimationSpeed);
    this.fogNoiseIntensity = PriorityBlend.accumulate(settings, value => value.fogNoiseIntensity);
    this.fogNoiseFrequency = PriorityBlend.accumulate(settings, value => value.fogNoiseFrequency);
    PriorityBlend.accumulate(settings, value => value.fogNoiseMovementSpeed, this.fogNoiseMovementSpeed);
    this.reflectionIntensity = PriorityBlend.accumulate(settings, value => value.reflectionIntensity);

    if (this.logBlending)
    {
      const logThickness = PriorityBlend.accumulate(settings, value => value.logThickness);
      this.thickness = Math.expm1(logThickness) / smoothness;
    }

    // Fix (Tr2VolumetricsRenderer.cpp:80-98, :391; Carbon known defect CE-491): Carbon divides by the noise texture's
    // depth, which is 0 once a device change has destroyed the texture; ours makes it again first.
    if (!this._froxel3DNoise.GetTexture().IsValid()) this._CreateFroxel3DNoise();
    const delta = updateContext.GetDeltaT();
    this._godRayNoiseAnimation += this.godRayNoiseAnimationSpeed * (delta / this._froxel3DNoise.GetDepth());
    this._godRayNoiseAnimation -= Math.floor(this._godRayNoiseAnimation);
    for (let lane = 0; lane < 3; lane++)
    {
      this._fogNoiseMovement[lane] += this.fogNoiseMovementSpeed[lane] * delta;
    }
  }

  /**
   * Reports whether the blended fog thickness is strictly positive.
   *
   * @returns {boolean} True when the thickness is above 0.
   * @implemented
   * @carbon
   */
  HasFog()
  {
    return this.thickness > 0;
  }

  /**
   * Writes the FroxelPerFrameData fields (cpp:1044-1069). A reflection probe's fog is scaled by the blended
   * reflectionIntensity, clamped to 0..1; every other view's by 1.
   *
   * @adapted Carbon fills an inline constant struct; this writes the same fields through the per-frame RawData layout.
   * @param {RawData} out The per-frame record.
   * @returns {RawData} out
   * @carbon
   */
  PopulatePerFrameData(out)
  {
    FOG_COLOR_SCRATCH[0] = this.fogColor[0];
    FOG_COLOR_SCRATCH[1] = this.fogColor[1];
    FOG_COLOR_SCRATCH[2] = this.fogColor[2];
    out.Set("FroxelFogColor", FOG_COLOR_SCRATCH);
    out.Set("FroxelBackgroundVisibility", Math.min(Math.max(this.backgroundVisibility, 0), 1));
    out.Set("FroxelBaseDensity", this.thickness / this.gameBackClip);
    out.Set("FroxelMaxDistance", this.gameBackClip);
    out.Set("FroxelMaxDistanceVisibility", Math.exp(-this.thickness));
    out.Set("FroxelEnvironmentIntensity", this.environmentIntensity);
    out.Set("FroxelEnvironmentG", -Math.min(Math.max(this.environmentDirectionality, 0.001), 0.999));
    out.Set("FroxelFogMultiplier", this._isReflectionProbe ? Math.min(Math.max(this.reflectionIntensity, 0), 1) : 1);
    out.SetIndex("FroxelPlanets", 0, this._planets[0]);
    out.SetIndex("FroxelPlanets", 1, this._planets[1]);
    return out;
  }

  /**
   * Marks whether the fog is being rendered for a reflection probe (h:112-115); PopulatePerFrameData then scales it
   * by the blended reflectionIntensity.
   *
   * @implemented
   * @param {boolean} isReflectionProbe Whether a reflection probe is rendering.
   * @carbon
   */
  SetIsReflectionProbe(isReflectionProbe)
  {
    this._isReflectionProbe = isReflectionProbe;
  }

  /**
   * Applies Carbon's four quality presets.
   *
   * @param {number} quality The `Tr2VolumerticQuality` preset.
   * @implemented
   * @carbon
   */
  SetQuality(quality)
  {
    this.quality = quality;
    switch (quality)
    {
      case Tr2VolumerticQuality.Ultra:
        this.scaleFactor = 1;
        this.castShadows = true;
        this.receiveShadows = true;
        break;
      case Tr2VolumerticQuality.High:
        this.scaleFactor = Math.fround(0.7);
        this.castShadows = true;
        this.receiveShadows = false;
        break;
      case Tr2VolumerticQuality.Medium:
        this.scaleFactor = Math.fround(0.5);
        this.castShadows = false;
        this.receiveShadows = false;
        break;
      default:
        this.scaleFactor = Math.fround(0.3);
        this.castShadows = false;
        this.receiveShadows = false;
        break;
    }
  }

  /**
   * Copies the two planet spheres used by the fog shader (cpp:1099-1106).
   *
   * @adapted Carbon asserts a two-sphere span and copies it whole; this throws a RangeError for any other count and
   *   copies the two vec4 records.
   * @param {Array<vec4>} planets Exactly two spheres, each centre and radius.
   * @throws {RangeError} When there are not exactly two spheres.
   * @carbon
   */
  SetPlanets(planets)
  {
    if (!planets || planets.length !== 2)
    {
      throw new RangeError("Tr2VolumetricsRenderer.SetPlanets requires exactly two spheres.");
    }
    vec4.copy(this._planets[0], planets[0]);
    vec4.copy(this._planets[1], planets[1]);
  }

  /**
   * Stores the sun angle consumed by later fog constant production.
   *
   * @param {number} angle The sun angle.
   * @implemented
   * @carbon
   */
  SetSunAngle(angle)
  {
    this._sunAngle = angle;
  }

  /**
   * Carbon Tr2VolumetricsRenderer.cpp:152-340: update one cloud lightmap, render
   * four depth slices, optionally blur and composite over the saved target.
   *
   * @adapted pool descriptions combine the native overload arguments, and
   *   explicit Free calls replace scope-bound pool handles. JS shader failures
   *   throw, so finally also restores native target stacks and borrowed bindings.
   *   Carbon declaration: Tr2VolumetricsRenderer::RenderVolumetrics (trinity/trinity/Tr2VolumetricsRenderer.h:68).
   * @param {object} registry The scene's component registry; its volumetric renderables are drawn.
   * @param {TriFrustum} frustum The view frustum the renderables sort and batch against.
   * @param {Tr2TextureAL} sceneDepth The scene depth; its size sets the slices' size.
   * @param {Tr2TextureAL} froxelFog The froxel fog texture, published as `EveSceneFroxelFogMap`.
   * @param {vec3} sunDirection The sun direction.
   * @param {Array<number>} depthSlices The four slice depths.
   * @param {boolean} raytracingEnabled Whether shadows are raytraced.
   * @param {Tr2GpuResourcePool} gpuResourcePool The pool the slice and blur targets come from.
   * @param {object} renderContext The context to draw through.
   * @returns {GpuResourceHandle} The volume slices, or the empty volumetric texture with no renderables.
   * @carbon
   */
  RenderVolumetrics(registry, frustum, sceneDepth, froxelFog, sunDirection,
    depthSlices, raytracingEnabled, gpuResourcePool, renderContext)
  {
    const originalWidth = sceneDepth.GetWidth(), originalHeight = sceneDepth.GetHeight();
    // Carbon multiplies in float (Tr2VolumetricsRenderer.cpp:168-169): 80 * 0.7f is 56, not 55.99.
    const width = Math.min(originalWidth, Math.max(1, Math.floor(Math.fround(originalWidth * this.scaleFactor))));
    const height = Math.min(originalHeight, Math.max(1, Math.floor(Math.fround(originalHeight * this.scaleFactor))));
    const slices = 4;
    const description = Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_2D,
      PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT, width, height, 1, 1, slices);
    const slicesUsage = Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE;
    const componentType = EveComponentType.VolumetricRenderable;
    const count = registry.ComponentCount(componentType);
    if (count === 0)
    {
      if (width === this.lastRequestedWidth && height === this.lastRequestedHeight)
        gpuResourcePool.Free(gpuResourcePool.GetTempTexture("VolumetricSlices", description, slicesUsage));
      return Tr2VolumetricsRenderer.getEmptyVolumetricTexture(gpuResourcePool);
    }
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2VolumetricsRenderer::RenderVolumetrics");
    GPU_REGION(renderContext, "Volumetrics");
    const store = Tr2VariableStore.globalStore();
    store.RegisterVariable__TextureAL("EveSceneFroxelFogMap", froxelFog);
    const sceneInformation = { quality: this.quality, depthSlices, targetWidth: width,
      targetHeight: height, sunDirection, receiveShadows: this.receiveShadows,
      castShadows: this.castShadows, raytracedShadows: raytracingEnabled };
    const esm = renderContext.GetEffectStateManager();
    const batches = this.batches;
    batches.SetTriPoolAllocator(renderContext.GetTriPoolAllocator());
    let volumetricDepth = null, blurScratch = null, volumeSlices = null;
    let pushedTargets = 0, pushedDepth = false, returned = false;
    try
    {
      registry.ProcessComponents(componentType, cloud => cloud.SetSceneInformation(sceneInformation));
      GPU_REGION(renderContext, "Lightmaps");
      registry.ProcessComponentsUntil(componentType, cloud => cloud.UpdateVolumetricLightmap(renderContext));
      GPU_REGION_END(renderContext);
      volumeSlices =gpuResourcePool.GetTempTexture("VolumetricSlices", description, slicesUsage);
      this.lastRequestedWidth = width;
      this.lastRequestedHeight = height;
      for (let slot = 0; slot < 4; slot++)
      {
        esm.PushRenderTarget__Current(slot);
        pushedTargets++;
      }
      esm.PushDepthStencilBuffer__TextureAL(null);
      pushedDepth = true;
      if (originalWidth === width && originalHeight === height)
        this.volumeBlit.SetOption("CLOUD_UPSAMPLING", "CLOUD_UPSAMPLING_NONE");
      else
      {
        volumetricDepth = gpuResourcePool.GetTempTexture__WidthHeight("VolumetricDepth", width, height,
          PixelFormat.PIXEL_FORMAT_R32_FLOAT, Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE);
        this.volumeBlit.SetOption("CLOUD_UPSAMPLING", "CLOUD_UPSAMPLING_BILINEAR");
        esm.SetRenderTarget(0, volumetricDepth.Get());
        esm.SetRenderTarget(1, null);
        this.downsampleDepth.SetParameter__Vector4("DepthSizes", [width, height, originalWidth, originalHeight]);
        this.downsampleDepth.SetParameter__TextureAL("DepthMap", sceneDepth);
        Tr2GpuProfiler.GetProfiler().Begin(this.downsampleDepth, "Pass #1", renderContext);
        Tr2Renderer.drawScreenQuad(renderContext, this.downsampleDepth);
        Tr2GpuProfiler.GetProfiler().End(renderContext);
        this.downsampleDepth.SetParameter__TextureAL("DepthMap", null);
      }
      store.RegisterVariable__TextureAL("VolumetricDepthMap", volumetricDepth && volumetricDepth.IsValid() ? volumetricDepth.Get() : sceneDepth);
      for (let slot = 0; slot < 4; slot++) esm.SetRenderTarget(slot, volumeSlices.Get(), true, slot);
      for (let slot = 0; slot < 4; slot++) renderContext.Clear({ clearColor: true, clearDepth: false, color: 0, slot });
      const renderables = [];
      registry.ProcessComponents(componentType, cloud => renderables.push([cloud, cloud.GetSortValue__Frustum(frustum)]));
      renderables.sort((left, right) => right[1] - left[1]);
      for (const [cloud] of renderables) cloud.GetVolumetricBatches(frustum, batches);
      if (batches.GetBatchCount())
      {
        batches.Finalize();
        esm.ApplyStandardStates(RenderingMode.RM_ALPHA);
        renderContext.RenderBatches(batches);
        batches.Clear();
      }
      if (this.blur)
      {
        blurScratch = gpuResourcePool.GetTempTexture__WidthHeight("VolumetricBlurScratch", width, height,
          PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT, Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE);
        esm.ApplyStandardStates(RenderingMode.RM_FULLSCREEN);
        esm.SetRenderTarget(0, blurScratch.Get());
        for (let slot = 1; slot < 4; slot++) esm.SetRenderTarget(slot, null);
        this.hBlur.SetParameter__TextureAL("EveSceneFogVolumeMap", volumeSlices.Get());
        this.hBlur.SetParameter__Vector4("DepthSizes", [width, height, 1 / width, 0]);
        Tr2GpuProfiler.GetProfiler().Begin(this.hBlur, "Pass #1", renderContext);
        Tr2Renderer.drawScreenQuad(renderContext, this.hBlur);
        Tr2GpuProfiler.GetProfiler().End(renderContext);
        this.hBlur.SetParameter__TextureAL("EveSceneFogVolumeMap", null);
        esm.SetRenderTarget(0, volumeSlices.Get(), true, 3);
        this.vBlur.SetParameter__Vector4("DepthSizes", [width, height, 0, 1 / height]);
        this.vBlur.SetParameter__TextureAL("SourceMap", blurScratch.Get());
        Tr2GpuProfiler.GetProfiler().Begin(this.vBlur, "Pass #1", renderContext);
        Tr2Renderer.drawScreenQuad(renderContext, this.vBlur);
        Tr2GpuProfiler.GetProfiler().End(renderContext);
        this.vBlur.SetParameter__TextureAL("SourceMap", null);
        gpuResourcePool.Free(blurScratch);
        blurScratch = null;
      }
      while (pushedTargets) esm.PopRenderTarget(--pushedTargets);
      esm.ApplyStandardStates(RenderingMode.RM_ALPHA);
      Tr2GpuProfiler.GetProfiler().Begin(this.volumeBlit, "Pass #1", renderContext);
      this.volumeBlit.SetParameter__Vector4("DepthSizes", [width, height, originalWidth, originalHeight]);
      this.volumeBlit.SetParameter__TextureAL("EveSceneFogVolumeMap", volumeSlices.Get());
      Tr2Renderer.drawScreenQuad(renderContext, this.volumeBlit);
      this.volumeBlit.SetParameter__TextureAL("EveSceneFogVolumeMap", null);
      Tr2GpuProfiler.GetProfiler().End(renderContext);
      esm.PopDepthStencilBuffer();
      pushedDepth = false;
      returned = true;
      return volumeSlices;
    }
    finally
    {
      // JS shader failures throw; restore the native stacks and explicit handle
      // ownership before propagating them to the caller.
      while (pushedTargets) esm.PopRenderTarget(--pushedTargets);
      if (pushedDepth) esm.PopDepthStencilBuffer();
      batches.Clear();
      this.downsampleDepth.SetParameter__TextureAL("DepthMap", new Tr2TextureAL());
      this.hBlur.SetParameter__TextureAL("EveSceneFogVolumeMap", new Tr2TextureAL());
      this.vBlur.SetParameter__TextureAL("SourceMap", new Tr2TextureAL());
      this.volumeBlit.SetParameter__TextureAL("EveSceneFogVolumeMap", new Tr2TextureAL());
      store.RegisterVariable__TextureAL("VolumetricDepthMap", new Tr2TextureAL());
      if (!returned && volumeSlices) gpuResourcePool.Free(volumeSlices);
      if (volumetricDepth) gpuResourcePool.Free(volumetricDepth);
      if (blurScratch) gpuResourcePool.Free(blurScratch);
      store.RegisterVariable__TextureAL("EveSceneFroxelFogMap", new Tr2TextureAL());
      GPU_REGION_END(renderContext);
      TelemetryZone.end(zone);
    }
  }

  /**
   * Native four transparent slices (cpp:125-150); options combine the pool overloads.
   *
   * @param {Tr2GpuResourcePool} gpuResourcePool The pool the persistent texture comes from.
   * @returns {GpuResourceHandle} The four-slice transparent texture.
   * @implemented
   * @carbon
   */


  static getEmptyVolumetricTexture(gpuResourcePool)
  {
    const initialData = Array.from({ length: 4 }, () => new Tr2SubresourceData(EMPTY_VOLUME_TEXEL, 4, 4));
    return gpuResourcePool.GetPersistentTexture("EmptyEmptyVolumetricSlices",
      Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_2D, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM, 1, 1, 1, 1, 4),
      Tr2GpuUsage.SHADER_RESOURCE, initialData);
  }

  /**
   * Renders the scene view's froxel fog into a 3D froxel texture and composites it over the current target, returning
   * the froxels; with the fog off it returns the empty fog texture (cpp:491-514). The scene view's resources filter
   * temporally.
   *
   * @implemented
   * @param {object} renderContext The context to draw through.
   * @param {Tr2GpuResourcePool} gpuResourcePool The pool the froxel volumes come from.
   * @param {number} width The view width in pixels.
   * @param {number} height The view height in pixels.
   * @param {Tr2ShadowMap|null} cascadedShadowMap The scene's cascades, or null.
   * @param {*} raytracingGeometry The raytracing geometry, or null.
   * @param {number} shadowQuality The scene's `ShadowQuality`.
   * @param {vec3} sunDirection The sun direction.
   * @param {vec4} sunColor The sun colour.
   * @param {Float64Array} origin The world origin, a double-precision vector.
   * @param {Float64Array} originShift The origin's movement since last frame, a double-precision vector.
   * @param {mat4} view This frame's view transform.
   * @param {mat4} projection This frame's projection.
   * @param {mat4} viewLast Last frame's view transform.
   * @param {mat4} projectionLast Last frame's projection.
   * @param {Tr2LightManagerView|null} lightView The view's lights the fog is lit by, or null for none.
   * @returns {object} The froxel texture, or the empty fog texture.
   * @carbon
   */
  RenderFog(renderContext, gpuResourcePool, width, height, cascadedShadowMap, raytracingGeometry, shadowQuality,
    sunDirection, sunColor, origin, originShift, view, projection, viewLast, projectionLast, lightView)
  {
    const fog = this._RenderFog_Resources(this._fogResources, renderContext, gpuResourcePool, width, height,
      cascadedShadowMap, raytracingGeometry, shadowQuality, sunDirection, sunColor, origin, originShift, view, projection,
      viewLast, projectionLast, lightView);
    if (!fog) return Tr2VolumetricsRenderer.getEmptyFogTexture(gpuResourcePool);
    return fog;
  }

  /**
   * Renders the fog into a reflection map (cpp:516-533): the same froxel passes with the reflection resources, which
   * do not filter temporally, no shadows, no origin shift, and this frame's view and projection standing in for last
   * frame's. With the fog off it returns the empty fog texture.
   *
   * @implemented
   * @param {object} renderContext The context to draw through.
   * @param {Tr2GpuResourcePool} gpuResourcePool The pool the froxel volumes come from.
   * @param {number} width The reflection map width in pixels.
   * @param {number} height The reflection map height in pixels.
   * @param {vec3} sunDirection The sun direction.
   * @param {vec4} sunColor The sun colour.
   * @param {Float64Array} origin The world origin, a double-precision vector.
   * @param {mat4} view The view transform.
   * @param {mat4} projection The projection.
   * @param {Tr2LightManagerView|null} lightView The view's lights the fog is lit by, or null for none.
   * @returns {object} The froxel texture, or the empty fog texture.
   * Carbon declaration: Tr2VolumetricsRenderer::RenderFogIntoReflectionMap (trinity/trinity/Tr2VolumetricsRenderer.h:100-110).
   *
   * @adapted a WebGPU device without texture-formats-tier2 has no raymarch shader for this set, whose froxels would
   *   be returned unmarched, so reflections take the empty fog texture instead.
   * @carbon
   */
  RenderFogIntoReflectionMap(renderContext, gpuResourcePool, width, height, sunDirection, sunColor, origin, view, projection, lightView)
  {
    const raymarch = this._fogReflectionResources.raymarchFroxels;
    if (!raymarch.IsGood() || !raymarch.GetShaderStateInterface()) return Tr2VolumetricsRenderer.getEmptyFogTexture(gpuResourcePool);

    const fog = this._RenderFog_Resources(this._fogReflectionResources, renderContext, gpuResourcePool, width, height,
      null, null, ShadowQuality.SHADOW_DISABLED, sunDirection, sunColor, origin, Tr2VolumetricsRenderer._zeroOrigin, view,
      projection, view, projection, lightView);
    if (!fog) return Tr2VolumetricsRenderer.getEmptyFogTexture(gpuResourcePool);
    return fog;
  }

  /**
   * Native transparent 3D fog texel (cpp:536-553).
   *
   * @param {Tr2GpuResourcePool} gpuResourcePool The pool the persistent texture comes from.
   * @returns {GpuResourceHandle} The one-texel transparent 3D texture.
   * @implemented
   * @carbon
   */


  static getEmptyFogTexture(gpuResourcePool)
  {
    const dimensions = Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_3D, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM, 1, 1, 1, 1, 1);
    return gpuResourcePool.GetPersistentTexture("EmptyFroxelFog", dimensions, Tr2GpuUsage.SHADER_RESOURCE,
      [new Tr2SubresourceData(EMPTY_VOLUME_TEXEL, 4, 4)]);
  }

  /**
   * Carbon's private RenderFog worker (h:171-187, cpp:552-806), named by the view resources it takes first.
   *
   * Sizes the froxel volume from the quality preset: a sixth to a sixteenth of the view, at 64 to 128 depth layers.
   * With the fog off it returns nothing, Carbon's empty texture, and its callers substitute the empty fog texture.
   * Otherwise it:
   * - picks the shadow source: raytraced, the cascades, or none;
   * - advances a temporal view's golden-ratio jitter;
   * - uploads the fog constants (_UpdatePerObjectData) to the compute stage's per-object register (PER_OBJECT_VS, the
   *   value of Carbon's static GetPerObjectVSStartRegister);
   * - calculates the froxels into an RGBA16F 3D volume;
   * - for a temporal view, filters them against last frame's, ping-ponging two persistent volumes cleared to
   *   (0, 0, 0, 1);
   * - raymarches them front to back;
   * - applies them over the scene with one alpha-blended screen quad.
   *
   * @adapted - **Raytraced shadows.** The raytraced-shadow branch needs DispatchRays, which no JavaScript backend provides;
   *   no scene passes raytracing geometry to it, and choosing that branch throws.
   *   - **Constants.** They are filled into a FogPerObjectData record and copied into the locked buffer as bytes, so
   *   the bit-field light words arrive intact.
   *   - **Pool handles.** They are released explicitly; the froxel handle is returned to the caller, who releases it.
   * @adapted RGBA16F froxels where cpp:680 makes R11G11B10: the shipped .sm_depth Raymarch and Apply store and read w.
   *   RaymarchFroxels stores the accumulated density in the froxel's alpha and ApplyFroxels takes its transmittance
   *   from it; the checkout's R11G11B10, and its float3 RaymarchFroxels.fx and Volumetrics.fxh, drop it.
   * @renamed RenderFog
   * @param {Tr2VolumetricsRendererFogViewDependentResources} resources The view's froxel effects and temporal state.
   * @param {object} renderContext The context to draw through.
   * @param {Tr2GpuResourcePool} gpuResourcePool The pool the froxel volumes come from.
   * @param {number} originalWidth The view width in pixels.
   * @param {number} originalHeight The view height in pixels.
   * @param {Tr2ShadowMap|null} cascadedShadowMap The scene's cascades, or null.
   * @param {*} raytracingGeometry The raytracing geometry, or null.
   * @param {number} shadowQuality The scene's `ShadowQuality`.
   * @param {vec3} sunDirection The sun direction.
   * @param {vec4} sunColor The sun colour.
   * @param {Float64Array} origin The world origin, a double-precision vector.
   * @param {Float64Array} originShift The origin's movement since last frame, a double-precision vector.
   * @param {mat4} view This frame's view transform.
   * @param {mat4} projection This frame's projection.
   * @param {mat4} viewLast Last frame's view transform.
   * @param {mat4} projectionLast Last frame's projection.
   * @param {Tr2LightManagerView|null} lightView The view's lights the fog is lit by, or null for none.
   * @returns {GpuResourceHandle|null} The froxel texture; null where Carbon returns an empty texture.
   * @carbon
   */
  _RenderFog_Resources(resources, renderContext, gpuResourcePool, originalWidth, originalHeight, cascadedShadowMap,
    raytracingGeometry, shadowQuality, sunDirection, sunColor, origin, originShift, view, projection, viewLast,
    projectionLast, lightView)
  {
    let width = 1;
    let height = 1;
    let depth = 1;

    const froxelsEnabled = this.thickness > 0;
    if (froxelsEnabled)
    {
      let scale;
      let numLayers;
      switch (this.quality)
      {
        case Tr2VolumerticQuality.Ultra:
          scale = 1 / 6;
          numLayers = 128;
          break;
        case Tr2VolumerticQuality.High:
          scale = 1 / 8;
          numLayers = 128;
          break;
        case Tr2VolumerticQuality.Medium:
          scale = 1 / 12;
          numLayers = 96;
          break;
        case Tr2VolumerticQuality.Low:
        default:
          scale = 1 / 16;
          numLayers = 64;
          break;
      }
      width = Math.max(4, Math.floor(originalWidth * Math.fround(scale)));
      height = Math.max(4, Math.floor(originalHeight * Math.fround(scale)));
      depth = Math.max(1, numLayers);
    }

    const temporalFog = resources.useTemporalFroxels;

    if (!froxelsEnabled) return null;

    GPU_REGION(renderContext, "Froxel Fog");
    try
    {
      let shadowType;
      if (raytracingGeometry !== null && raytracingGeometry.HasGeometry() && shadowQuality === ShadowQuality.SHADOW_RAYTRACED
        && resources.rtCalculateFroxels && resources.rtCalculateFroxels.GetShaderStateInterface())
      {
        shadowType = Tr2VolumetricsRenderer._shadowType.SHADOWS_RAYTRACED;
      }
      else if (cascadedShadowMap !== null && (shadowQuality === ShadowQuality.SHADOW_LOW || shadowQuality === ShadowQuality.SHADOW_HIGH))
      {
        shadowType = Tr2VolumetricsRenderer._shadowType.SHADOWS_CASCADED;
      }
      else
      {
        shadowType = Tr2VolumetricsRenderer._shadowType.SHADOWS_DISABLED;
      }

      if (temporalFog)
      {
        // The per-frame jitter offset.
        const g = 1.61803398874989484820;
        const g2 = 1.32471795724474602596;
        const jitter = resources.froxelJitter;
        jitter[0] += 1 / (g2 * g2);
        jitter[1] += 1 / g2;
        jitter[2] += 1 / g;
        jitter[0] -= Math.floor(jitter[0]);
        jitter[1] -= Math.floor(jitter[1]);
        jitter[2] -= Math.floor(jitter[2]);
      }

      if (!this._fogConstantBuffer.IsValid())
      {
        if (Failed(this._fogConstantBuffer.Create__Size(this._fogPerObjectData.GetData().byteLength, renderContext))) return null;
      }

      const data = this._fogPerObjectData;
      this._UpdatePerObjectData(data, view, projection, viewLast, projectionLast, origin, originShift, sunDirection, sunColor,
        width, height, depth, resources.froxelJitter,
        shadowType === Tr2VolumetricsRenderer._shadowType.SHADOWS_CASCADED ? cascadedShadowMap : null, lightView);
      const locked = this._fogConstantBuffer.Lock(renderContext);
      if (Failed(locked.result) || !locked.data) return null;
      const bytes = data.GetData();
      locked.data.set(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)); // alloc: byte view of the record for the upload
      if (Failed(this._fogConstantBuffer.Unlock(renderContext))) return null;
      if (Failed(renderContext.SetConstants(this._fogConstantBuffer, ShaderType.COMPUTE_SHADER, PER_OBJECT_VS))) return null;

      // Carbon creates R11G11B10 (cpp:680); the shipped shaders need the alpha: see the @adapted line above.
      const dimensions = Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_3D, PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT,
        width, height, depth, 1, 1);
      const froxelUsage = Tr2GpuUsage.UNORDERED_ACCESS | Tr2GpuUsage.SHADER_RESOURCE;
      const fogFroxels = gpuResourcePool.GetTempTexture("FogFroxels", dimensions, froxelUsage);

      const workgroupSize = 4;
      const wgX = Math.floor((width + workgroupSize - 1) / workgroupSize);
      const wgY = Math.floor((height + workgroupSize - 1) / workgroupSize);
      const wgZ = Math.floor((depth + workgroupSize - 1) / workgroupSize);

      let temporalFroxels0 = null;
      let temporalFroxels1 = null;
      try
      {
        GPU_REGION(renderContext, "Calculate froxels");
        try
        {
          if (shadowType === Tr2VolumetricsRenderer._shadowType.SHADOWS_RAYTRACED)
          {
            throw new Error("Tr2VolumetricsRenderer.RenderFog: raytraced froxel shadows need DispatchRays, which no JavaScript backend provides.");
          }
          else
          {
            // Otherwise, just a plain compute shader.
            const calculateFroxels = resources.calculateFroxels;
            calculateFroxels.SetOption("SHADOWS", shadowType === Tr2VolumetricsRenderer._shadowType.SHADOWS_CASCADED ? "SHADOWS_ENABLED" : "SHADOWS_DISABLED");
            calculateFroxels.SetOption("GOD_RAY_NOISE", this.godRayNoiseIntensity > 0 ? "GOD_RAY_NOISE_ENABLED" : "GOD_RAY_NOISE_DISABLED");
            calculateFroxels.SetOption("FOG_NOISE", this.fogNoiseIntensity > 0 ? "FOG_NOISE_ENABLED" : "FOG_NOISE_DISABLED");
            calculateFroxels.SetParameter__TextureProvider("Noise3DTexture", this._froxel3DNoise);
            calculateFroxels.SetParameter__TextureAL("RtFroxelOutputTexture", fogFroxels.Get());
            Tr2Renderer.runComputeShader(calculateFroxels, wgX, wgY, wgZ, renderContext);
          }
        }
        finally
        {
          GPU_REGION_END(renderContext);
        }

        if (temporalFog)
        {
          GPU_REGION(renderContext, "Temporal filter");

          const clear = texture => { renderContext.ClearUav(texture, Tr2VolumetricsRenderer._temporalClearValue, true); };
          temporalFroxels0 = gpuResourcePool.GetPersistentTexture("TemporalFroxelFog0", dimensions, froxelUsage, clear);
          temporalFroxels1 = gpuResourcePool.GetPersistentTexture("TemporalFroxelFog1", dimensions, froxelUsage, clear);

          const temporalInput = resources.currentTemporalFroxels ? temporalFroxels0 : temporalFroxels1;
          const temporalOutput = resources.currentTemporalFroxels ? temporalFroxels1 : temporalFroxels0;
          resources.currentTemporalFroxels = !resources.currentTemporalFroxels;

          resources.filterFroxels.SetParameter__TextureAL("InputTexture", fogFroxels.Get());
          resources.filterFroxels.SetParameter__TextureAL("PreviousTexture", temporalInput.Get());
          resources.filterFroxels.SetParameter__TextureAL("OutputTexture", temporalOutput.Get());
          Tr2Renderer.runComputeShader(resources.filterFroxels, wgX, wgY, wgZ, renderContext);

          resources.raymarchFroxels.SetParameter__TextureAL("InputTexture", temporalOutput.Get());
          GPU_REGION_END(renderContext);
        }

        GPU_REGION(renderContext, "Raymarch");
        resources.raymarchFroxels.SetParameter__TextureAL("OutputTexture", fogFroxels.Get());
        // An 8x4 workgroup is faster here.
        Tr2Renderer.runComputeShader(resources.raymarchFroxels, Math.floor((width + 7) / 8), Math.floor((height + 3) / 4), 1, renderContext);
        GPU_REGION_END(renderContext);

        GPU_REGION(renderContext, "Apply to scene");
        renderContext.GetEffectStateManager().ApplyStandardStates(RenderingMode.RM_ALPHA);
        resources.applyFroxels.SetOption("ENVIRONMENT_LIGHTING", this.environmentIntensity > 0 ? "ENVIRONMENT_LIGHTING_ENABLED" : "ENVIRONMENT_LIGHTING_DISABLED");
        resources.applyFroxels.SetParameter__TextureAL("EveSceneFroxelFogMap", fogFroxels.Get());
        Tr2Renderer.drawScreenQuad(renderContext, resources.applyFroxels);
        resources.applyFroxels.SetParameter__TextureAL("EveSceneFroxelFogMap", new Tr2TextureAL());
        GPU_REGION_END(renderContext);
      }
      catch (error)
      {
        gpuResourcePool.Free(fogFroxels);
        throw error;
      }
      finally
      {
        if (temporalFroxels0) gpuResourcePool.Free(temporalFroxels0);
        if (temporalFroxels1) gpuResourcePool.Free(temporalFroxels1);
      }
      return fogFroxels;
    }
    finally
    {
      GPU_REGION_END(renderContext);
    }
  }

  /**
   * Rebuilds the Mie environment map the froxel fog lights itself with (cpp:403-489). With environment lighting on
   * (fog on and environmentIntensity above 0) the map is a 128² RGBA32F cube, which one compute dispatch of
   * UpdateMieEnvironmentMap blends towards the environment each frame, with golden-ratio jitter and a blend weight
   * that settles as the directionality holds steady. Otherwise it is a black 1² cube. A size change recreates the map
   * and restarts the blend.
   *
   * @implemented
   * @param {object} renderContext The frame's Tr2RenderContext.
   * @carbon
   */
  UpdateFogEnvironmentMap(renderContext)
  {
    const froxelsEnabled = this.thickness > 0;
    const environmentLightingEnabled = froxelsEnabled && this.environmentIntensity > 0;
    const environmentMapResolution = environmentLightingEnabled ? 128 : 1;

    const mieEnvironmentMap = this.mieEnvironmentMap.GetTexture();
    if (!mieEnvironmentMap.IsValid() || this.mieEnvironmentMap.GetWidth() !== environmentMapResolution)
    {
      const mainThreadRenderContext = Tr2RenderContext_GetMainThreadRenderContext();
      // Restart the blend from zero the next time environment lighting is enabled.
      this._environmentBlendCounter = 0;
      if (environmentLightingEnabled)
      {
        // Full 32-bit precision: the map is blended into with a low weight.
        mieEnvironmentMap.Create__GpuUsage(Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_CUBE, PixelFormat.PIXEL_FORMAT_R32G32B32A32_FLOAT, environmentMapResolution, environmentMapResolution, 1, 1, 6), Tr2GpuUsage.UNORDERED_ACCESS | Tr2GpuUsage.SHADER_RESOURCE, mainThreadRenderContext);
      }
      else
      {
        const initialData = Array.from({ length: 6 }, () => new Tr2SubresourceData(EMPTY_VOLUME_TEXEL, 4, 4));
        mieEnvironmentMap.Create__GpuUsageInitialData(Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_CUBE, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM, 1, 1, 1, 1, 6), Tr2GpuUsage.UNORDERED_ACCESS | Tr2GpuUsage.SHADER_RESOURCE, initialData, mainThreadRenderContext);
      }
      if (!mieEnvironmentMap.IsValid())
      {
        console.error(`Tr2VolumetricsRenderer failed to create environment cubemap with size ${environmentMapResolution}x`);
        return;
      }
      this.mieEnvironmentMap.OnTextureChange().Broadcast();
    }

    if (environmentLightingEnabled)
    {
      GPU_REGION(renderContext, "Update Fog Environment Map");

      const g = 1.61803398874989484820;
      const g2 = 1.32471795724474602596;

      const jitter = this._environmentJitter;
      jitter[0] += 1 / (g2 * g2);
      jitter[1] += 1 / g2;
      jitter[0] -= Math.floor(jitter[0]);
      jitter[1] -= Math.floor(jitter[1]);

      this._environmentRandom += g;
      this._environmentRandom -= Math.floor(this._environmentRandom);

      const environmentG = -Math.min(Math.max(this.environmentDirectionality, 0.001), 0.999);

      this._environmentBlendCounter++;
      const delta = Math.abs(this._previousEnvironmentG - environmentG);
      this._environmentBlendCounter = Math.min(this._environmentBlendCounter, 1 / delta);
      const blendWeight = Math.max(1 / this._environmentBlendCounter, 0.005);
      this._previousEnvironmentG = environmentG;

      const effect = this._updateMieEnvironmentMap;
      effect.SetParameter__UInt32("Resolution", environmentMapResolution);
      effect.SetParameter__Vector2("Jitter", jitter);
      effect.SetParameter("EnvironmentG", environmentG);
      effect.SetParameter("BlendWeight", blendWeight);
      effect.SetParameter("Random", this._environmentRandom);
      effect.SetParameter__TextureProvider("PrecomputedMieEnvironmentMap", this.mieEnvironmentMap);
      Tr2Renderer.runComputeShader(effect, environmentMapResolution / 8, environmentMapResolution / 8, 6, renderContext);
      GPU_REGION_END(renderContext);
    }
  }

  /**
   * Fills the froxel fog's compute constants (cpp:808-1043): the froxel resolution and jitter; the fog's density,
   * colour and scattering directionality; the 3D fog noise's frequency and its origin offset; and the god-ray noise.
   *
   * The god-ray noise is a 2D texture laid along the sun, through a double-precision matrix kept in step with the
   * sun's direction. When the sun has turned by more than 0.001 radians, the matrix takes the smallest rotation that
   * realigns it, then shifts so the camera's position in noise space does not jump. The uploaded matrix is relative to
   * the origin, its translation wrapped by the noise period to keep float precision.
   *
   * Then the camera: the inverse view, unprojection and previous-projection parameters, and the reprojection from
   * this frame's view space into last frame's across the origin shift. Then the sun, the planets, the cascaded
   * shadow matrices composed into the 8x2 shadow atlas when a cascaded shadow map is given, and up to 16 volumetric
   * dynamic lights from the light manager.
   *
   * Carbon (row-vector) compositions are written in gl-matrix order: `A * B` becomes `multiply(out, B, A)`, and
   * Matrix4dMultiply( r, m0, m1 ) is m0 * m1 (TriMath.cpp:825-835). Matrices are logical; the record transposes them.
   * The cascade matrices are kept logical by Tr2ShadowMap, where Carbon stores them transposed and transposes back.
   *
   * @adapted Carbon's GetLightData( index ) returns one light's PerLightData; this copies the light's 12 words from
   *   the light view's packed buffer, whose index is the record index.
   * @adapted The shipped CalculateFroxels.sm_depth reads its ray through an inverse projection at vec4 4-7, which
   *   FroxelFog.fxh:19 lacks; this writes it there (see CjsTr2VolumetricsRendererLayout).
   * @param {RawData} data The FogPerObjectData record.
   * @param {mat4} view This frame's view transform.
   * @param {mat4} projection This frame's projection.
   * @param {mat4} viewLast Last frame's view transform.
   * @param {mat4} projectionLast Last frame's projection.
   * @param {Float64Array} origin The world origin, a double-precision vector.
   * @param {Float64Array} originShift The origin's movement since last frame, a double-precision vector.
   * @param {vec3} sunDirection The sun direction.
   * @param {vec4} sunColor The sun colour.
   * @param {number} width The froxel volume width.
   * @param {number} height The froxel volume height.
   * @param {number} depth The froxel volume depth in layers.
   * @param {vec3} jitter The froxel jitter offset.
   * @param {Tr2ShadowMap|null} cascadedShadowMap The scene's cascades, or null for no shadows.
   * @param {Tr2LightManagerView|null} lightView The view's lights, or null for no dynamic lights (cpp:1029-1049).
   * Carbon declaration: Tr2VolumetricsRenderer::UpdatePerObjectData (trinity/trinity/Tr2VolumetricsRenderer.h:290-306).
   * @carbon
   */
  _UpdatePerObjectData(data, view, projection, viewLast, projectionLast, origin, originShift, sunDirection, sunColor,
    width, height, depth, jitter, cascadedShadowMap, lightView)
  {
    const { vec3_0, vec4_0, vec4_1, mat4_0, mat4_1, mat4_2, mat4_3, mat4d_0, mat4d_1, mat4d_2, mat4d_3, vec4d_0, vec4d_1 } =
      Tr2VolumetricsRenderer.scratch;

    const maxDistance = this.gameBackClip;
    const maxDistanceVisibility = Math.exp(-this.thickness);
    const baseDensity = this.thickness / maxDistance;
    const environmentIntensity = this.environmentIntensity;
    const fogColor = this.fogColor;

    // G is negative when light scatters onwards in the direction it was going. Exactly 0 and 1 break the shader's
    // maths, so the exposed positive value is clamped to a slightly smaller range, then negated.
    const lightG = -Math.min(Math.max(this.lightDirectionality, 0.001), 0.999);

    const inverseView = mat4.invert(mat4_0, view);
    const inverseProjection = mat4.invert(mat4_1, projection);

    data.Set("ResolutionX", width);
    data.Set("ResolutionY", height);
    data.Set("ResolutionZ", depth);

    data.Set("Jitter", jitter);
    data.Set("Far", maxDistance);

    data.Set("Scattering", vec3.set(vec3_0, fogColor[0], fogColor[1], fogColor[2]));
    data.Set("BaseDensity", baseDensity);

    data.Set("MaxDistanceVisibility", maxDistanceVisibility);
    data.Set("LightG", lightG);
    data.Set("EnvironmentIntensity", environmentIntensity);

    {
      const exactFrequency = Math.pow(2, -this.fogNoiseFrequency);
      const baseFrequency = Math.pow(2, Math.floor(-this.fogNoiseFrequency));
      const nextFrequency = baseFrequency * 2;

      let offsetX = origin[0] * baseFrequency;
      let offsetY = origin[1] * baseFrequency;
      let offsetZ = origin[2] * baseFrequency;
      offsetX -= Math.floor(offsetX);
      offsetY -= Math.floor(offsetY);
      offsetZ -= Math.floor(offsetZ);

      data.Set("FogNoiseOffset", vec3.set(vec3_0, offsetX, offsetY, offsetZ));
      data.Set("FogNoiseFrequency", baseFrequency);
      data.Set("FogNoiseLerp", (exactFrequency - baseFrequency) / (nextFrequency - baseFrequency));
      data.Set("FogNoiseIntensity", this.fogNoiseIntensity);
    }

    {
      const godRayNoiseMatrix = this._godRayNoiseMatrix;
      const noiseDirection = vec3.normalize(vec3_0, vec3.set(vec3_0, godRayNoiseMatrix[2], godRayNoiseMatrix[6], godRayNoiseMatrix[10]));
      // Clamped: rounding can take the dot product outside acos's domain.
      const angle = Math.acos(Math.min(Math.max(vec3.dot(sunDirection, noiseDirection), -1), 1));
      if (angle > 0.001)
      {
        const axis = vec3.normalize(vec3_0, vec3.cross(vec3_0, sunDirection, noiseDirection));
        const rotationMatrix = Tr2VolumetricsRenderer._RotationMatrix(mat4d_0, axis, angle);
        // Carbon Matrix4dMultiply( newMatrix, rotationMatrix, m_godRayNoiseMatrix ): the rotation first.
        const newMatrix = mat4.multiply(mat4d_1, godRayNoiseMatrix, rotationMatrix);

        // Where the camera was in noise space, and where it is now; the difference cancels the rotation's motion.
        vec4.set(vec4d_0, origin[0] + inverseView[12], origin[1] + inverseView[13], origin[2] + inverseView[14], 1);
        const previousNoiseCoords = vec4.transformMat4(vec4d_1, vec4d_0, godRayNoiseMatrix);
        const noiseCoords = vec4.transformMat4(vec4d_0, vec4d_0, newMatrix);
        newMatrix[12] += previousNoiseCoords[0] - noiseCoords[0];
        newMatrix[13] += previousNoiseCoords[1] - noiseCoords[1];
        newMatrix[14] += previousNoiseCoords[2] - noiseCoords[2];

        mat4.copy(godRayNoiseMatrix, newMatrix);
      }

      // The shader works relative to the origin, so the origin goes into the noise matrix's translation.
      const originTranslation = mat4.identity(mat4d_2);
      originTranslation[12] = origin[0];
      originTranslation[13] = origin[1];
      originTranslation[14] = origin[2];
      // Carbon Matrix4dMultiply( relativeNoiseMatrix, originTranslation, m_godRayNoiseMatrix ).
      const relativeNoiseMatrix = mat4.multiply(mat4d_3, godRayNoiseMatrix, originTranslation);

      // Wrap the translation by the noise period, so the float matrix keeps its precision.
      const baseFrequency = Math.pow(2, Math.floor(-this.godRayNoiseFrequency));
      const previousFrequency = baseFrequency * 2;
      relativeNoiseMatrix[12] %= 1 / baseFrequency;
      relativeNoiseMatrix[13] %= 1 / baseFrequency;
      relativeNoiseMatrix[14] %= 1 / baseFrequency;

      data.SetAndTranspose("GodRayNoiseMatrix", relativeNoiseMatrix);

      data.Set("GodRayNoiseFrequency", baseFrequency);
      data.Set("GodRayNoiseLerp", (Math.pow(2, -this.godRayNoiseFrequency) - baseFrequency) / (previousFrequency - baseFrequency));
      data.Set("GodRayNoiseIntensity", this.godRayNoiseIntensity);
      data.Set("GodRayNoiseAnimation", this._godRayNoiseAnimation);
    }

    data.SetAndTranspose("InverseViewMatrix", inverseView);
    // The shipped CalculateFroxels' own unprojection: it takes the ray from (clip.xy, 1, 1) through this matrix.
    data.SetAndTranspose("InverseProjectionMatrix", inverseProjection);

    {
      // Flipped Y. No w divide: it cancels when x and y are divided by -z.
      const topLeft = vec4.transformMat4(vec4_0, vec4.set(vec4_0, -1, +1, 0, 1), inverseProjection);
      const botRight = vec4.transformMat4(vec4_1, vec4.set(vec4_1, +1, -1, 0, 1), inverseProjection);

      // Both share a depth, so either z serves.
      const invZ = 1 / -topLeft[2];

      const addX = topLeft[0] * invZ;
      const addY = topLeft[1] * invZ;
      const mulX = botRight[0] * invZ - addX;
      const mulY = botRight[1] * invZ - addY;

      data.Set("UnprojectParams", vec4.set(vec4_0, mulX, mulY, addX, addY));
    }

    {
      // Flipped Y; view-space z of -1 makes w 1, so no w divide.
      const offset = vec4.transformMat4(vec4_0, vec4.set(vec4_0, +1, -1, -1, 1), projectionLast);
      data.Set("PreviousProjectParams", vec4.set(vec4_0, offset[0] * 0.5, offset[1] * 0.5, 0.5, 0.5));
    }

    // Carbon inverseView * originShiftMatrix * viewLast.
    const originShiftMatrix = mat4.fromTranslation(mat4_3, vec3.set(vec3_0, -originShift[0], -originShift[1], -originShift[2]));
    const reprojectionMatrix = mat4.multiply(mat4_2, originShiftMatrix, inverseView);
    mat4.multiply(reprojectionMatrix, viewLast, reprojectionMatrix);
    data.SetAndTranspose("ReprojectionMatrix", reprojectionMatrix);

    // Carbon Vector4( -sunDirection, 0 ) * view.
    const tempSunDir = vec4.transformMat4(vec4_0, vec4.set(vec4_0, -sunDirection[0], -sunDirection[1], -sunDirection[2], 0), view);
    data.Set("SunViewDirection", vec3.set(vec3_0, tempSunDir[0], tempSunDir[1], tempSunDir[2]));
    data.Set("SunAngle", this._sunAngle);
    data.Set("SunWorldDirection", vec3.set(vec3_0, -sunDirection[0], -sunDirection[1], -sunDirection[2]));

    data.Set("SunColor", vec3.set(vec3_0, sunColor[0], sunColor[1], sunColor[2]));

    data.SetIndex("planets", 0, this._planets[0]);
    data.SetIndex("planets", 1, this._planets[1]);

    if (cascadedShadowMap !== null)
    {
      const split = cascadedShadowMap.perSplitData;
      for (let index = 0; index < 4; index++) data.SetIndex("ShadowMapValues", index, split.ShadowMapValues[index]);

      const cellsX = 8;
      const cellsY = 2;
      for (let index = 0; index < CjsTr2VolumetricsRendererLayout.SHADOW_FRUSTUM_COUNT; index++)
      {
        // Carbon inverseView * Transpose( ShadowMatrixVal ); ours is already logical.
        const matrix = mat4.multiply(mat4_2, split.ShadowMatrixVal[index], inverseView);

        // Flip y and change the range from (-1, +1) to (0, 1).
        mat4.multiply(matrix, SHADOW_CLIP_TO_UV, matrix);

        // Carbon ScalingMatrix( 1 / cells_x, 1 / cells_y, 1 ) * TranslationMatrix( x / cells_x, y / cells_y, 0 ).
        const x = index % cellsX;
        const y = Math.floor(index / cellsX);
        const cell = mat4.fromTranslation(mat4_3, vec3.set(vec3_0, x / cellsX, y / cellsY, 0));
        mat4.scale(cell, cell, vec3.set(vec3_0, 1 / cellsX, 1 / cellsY, 1));
        mat4.multiply(matrix, cell, matrix);

        data.SetAndTransposeIndex("ShadowMatrix", index, matrix);
      }
      data.Set("SplitInfo", split.SplitInfo);
    }

    const lightManager = Tr2LightManager.getInstance();
    if (lightManager && lightView !== null)
    {
      const volumetricLights = lightView.GetVolumetricLights();
      if (volumetricLights.length > MAX_FOG_DYNAMIC_LIGHTS)
      {
        throw new RangeError("LightManager does not meet expectation of VolumetricsRenderer!");
      }

      const atlasSettings = lightManager.GetShadowMapAtlasSettings();
      data.Set("NumDynamicLights", volumetricLights.length);
      data.Set("InverseShadowMapAtlasSize", atlasSettings.actualTextureSize > 0 ? 1 / atlasSettings.actualTextureSize : 0);
      data.Set("ShadowMapAtlasEntryMinSizeLog2", atlasSettings.entryMinSizeLog2);

      // Same-type set copies bytes, so the packed bit fields arrive intact.
      const packed = lightView.GetLightBufferData();
      for (let index = 0; index < volumetricLights.length; index++)
      {
        const lightIndex = volumetricLights[index];
        FOG_LIGHTS.set(packed.subarray(lightIndex * PER_LIGHT_DATA_LANES, (lightIndex + 1) * PER_LIGHT_DATA_LANES), index * PER_LIGHT_DATA_LANES);
      }
      data.Set("DynamicLights", FOG_LIGHT_BITS);

      data.Set("LightProfileTextureWidth", Tr2LightManager.getLightProfileArray().GetWidth());
    }
    else
    {
      data.Set("NumDynamicLights", 0);
      data.Set("InverseShadowMapAtlasSize", 0);
      data.Set("ShadowMapAtlasEntryMinSizeLog2", 0);
    }
  }

  /**
   * Publishes the Mie environment map under the name effects sample it by.
   *
   * Carbon takes no arguments here and registers on the global store
   * (`Tr2VolumetricsRenderer.cpp`, one line). The port had grown a
   * `renderContext` parameter that existed only to reach an executor.
   *
   * @implemented
   * @carbon
   */
  UpdateVariableStore()
  {
    Tr2VariableStore.globalStore().RegisterVariableInternal("EveSceneMieEnvironmentMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this.mieEnvironmentMap);
  }

  /**
   * Carbon shadow batches and target stack (Tr2VolumetricsRenderer.cpp:1115-1145).
   *
   * @adapted finally restores native stacks when a JavaScript shader draw throws.
   *   Carbon declaration: Tr2VolumetricsRenderer::RenderShadows (trinity/trinity/Tr2VolumetricsRenderer.h:120).
   * @param {object} registry The scene's component registry; its volumetric renderables give the shadow batches.
   * @param {Tr2TextureAL} shadowMap The shadow map rendered into.
   * @param {object} renderContext The context to draw through.
   * @carbon
   */
  RenderShadows(registry, shadowMap, renderContext)
  {
    if (!shadowMap.IsValid() || !this.castShadows) return;
    const batches = this.batches;
    batches.SetTriPoolAllocator(renderContext.GetTriPoolAllocator());
    registry.ProcessComponents(EveComponentType.VolumetricRenderable,
      cloud => cloud.GetVolumetricShadowBatches(batches));
    if (!batches.GetBatchCount()) return;
    GPU_REGION(renderContext, "Volumetric Shadows");
    batches.Finalize();
    const esm = renderContext.GetEffectStateManager();
    esm.PushRenderTarget__TextureAL(shadowMap);
    esm.PushDepthStencilBuffer__TextureAL(null);
    esm.ApplyStandardStates(RenderingMode.RM_ALPHA);
    try { renderContext.RenderBatches(batches, "Shadow"); }
    finally
    {
      batches.Clear();
      esm.PopRenderTarget();
      esm.PopDepthStencilBuffer();
      GPU_REGION_END(renderContext);
    }
  }

  static Tr2VolumerticQuality = Tr2VolumerticQuality;

  static scratch = {
    vec3_0: vec3.create(),
    vec4_0: vec4.create(),
    vec4_1: vec4.create(),
    mat4_0: mat4.create(),
    mat4_1: mat4.create(),
    mat4_2: mat4.create(),
    mat4_3: mat4.create(),
    mat4d_0: new Float64Array(16),
    mat4d_1: new Float64Array(16),
    mat4d_2: new Float64Array(16),
    mat4d_3: new Float64Array(16),
    vec4d_0: new Float64Array(4),
    vec4d_1: new Float64Array(4)
  };
  /** @carbon */
  static FogViewDependentResources = Tr2VolumetricsRendererFogViewDependentResources;
  /**
   * Carbon's RotationMatrix( axis, angle ) (math/include/Matrix_inline.h:388-413), whose bytes match gl-matrix's
   * fromRotation for a usable axis. Unlike fromRotation, which returns null for a zero axis, Carbon normalizes it to
   * zero and still builds a matrix: diag( cos( angle ) ). The god-ray realignment reaches that case when the sun turns
   * exactly opposite the noise direction (angle pi), and the resulting point reflection maps the noise onto the sun.
   * @param {Float64Array} out The matrix to write.
   * @param {vec3} axis The rotation axis.
   * @param {number} angle The angle in radians.
   * @returns {Float64Array} out
   */
  static _RotationMatrix(out, axis, angle)
  {
    const length = Math.sqrt(axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2]);
    const x = length > 0 ? axis[0] / length : 0;
    const y = length > 0 ? axis[1] / length : 0;
    const z = length > 0 ? axis[2] / length : 0;
    const sinAngle = Math.sin(angle), cosAngle = Math.cos(angle), t = 1 - cosAngle;
    out[0] = t * x * x + cosAngle;
    out[1] = t * y * x + sinAngle * z;
    out[2] = t * z * x - sinAngle * y;
    out[3] = 0;
    out[4] = t * x * y - sinAngle * z;
    out[5] = t * y * y + cosAngle;
    out[6] = t * z * y + sinAngle * x;
    out[7] = 0;
    out[8] = t * x * z + sinAngle * y;
    out[9] = t * y * z - sinAngle * x;
    out[10] = t * z * z + cosAngle;
    out[11] = 0;
    out[12] = 0;
    out[13] = 0;
    out[14] = 0;
    out[15] = 1;
    return out;
  }

  /** The worker's shadow source (cpp:618-623). */
  static _shadowType = Object.freeze({ SHADOWS_DISABLED: 0, SHADOWS_CASCADED: 1, SHADOWS_RAYTRACED: 2 });

  /** The temporal volumes' initial value (cpp:692, 701). */
  static _temporalClearValue = Object.freeze([ 0, 0, 0, 1 ]);

  /** Vector3d( 0, 0, 0 ): the reflection map's origin shift (cpp:527). */
  static _zeroOrigin = new Float64Array(3); // alloc: Carbon Vector3d; no double-precision math type
}
