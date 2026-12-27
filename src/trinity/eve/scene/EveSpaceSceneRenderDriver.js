import { TriDevice } from "../../core/device/TriDevice.js";
// Source: trinity/trinity/Eve/EveSpaceSceneRenderDriver.{h,cpp}
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
//
// THE FRAME DRIVER. Carbon's EveSpaceScene::Render is an empty function body
// (EveSpaceScene.cpp:2947-2949) and TriStepRenderScene calls it anyway, so a
// scene draws nothing through that path in Carbon either. The real driver is
// this class, an ITr2RenderNode reached through Tr2StepExecuteRenderNode from a
// render job (EveSpaceSceneRenderDriver.cpp:404).
//
// DELIBERATELY PARTIAL. Carbon's Execute is a forty-step frame: background,
// reflection, depth prepass, shadows, SSAO, light lists, distortion, the main
// colour pass, overlays, lensflare occlusion, post-process and 3D UI. This
// implements the frame sequence through post-processing and 3D UI.
// Upscaling is ported against the AL's upscaling surface, which creates no
// context yet; named outputs remain an explicit limitation.
//
// It does not own the passes Carbon's scene owns. CarbonEngineJS splits
// Carbon's BeginRender/GatherBatches into scene-owned CPU methods that a driver
// calls in order; that contract is written on EveSpaceScene itself, and this is
// the driver it describes.
import { type } from "#schema";
import { ITr2RenderNode } from "../../renderJob/node/ITr2RenderNode.js";
import { TriStepRenderFps } from "../../renderJob/step/TriStepRenderFps.js";
import { ITr2Updateable } from "../../core/ITr2Updateable.js";
import { BeClasses } from "#exposure/registry";
import { vec4 } from "#math/vec4";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { CjsDofLayerPass, DepthStencilFormat, INVALID_UPSCALING_CONTEXT_ID, PixelFormat, TextureType, Tr2GpuUsage, Tr2LoadAction, Tr2StoreAction, UpscalingSetting, UpscalingTechnique } from "#consts/render-context";
import { TriStorageFlags } from "#consts/graphics";
import { Tr2ColorAttachment, Tr2DepthAttachment, Tr2SubresourceData, Tr2TextureSubresource, Tr2TextureAL } from "#trinityal";
import { Tr2Effect } from "../../shader/Tr2Effect.js";
import { AmbientOcclusionQuality, AntiAliasingQuality, EveVisualizeMethod } from "../../generated/eve/enums.js";
import { ShadowQuality, SSAOQuality, Tr2VolumerticQuality } from "../../generated/trinityCore/enums.js";
import { TR2SHADERMODEL } from "#consts/graphics";
import { Quality } from "../../generated/postProcess/enums.js";
import { RenderingMode, TriBatchType } from "#consts/graphics";
import { TriRenderBatchAccumulator } from "../../core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { Tr2RenderContextBase } from "../../core/context/Tr2RenderContextBase.js";
import { Tr2QuadRenderer } from "../../core/Tr2QuadRenderer/index.js";
import { CjsBatchManager } from "../../core/batch/CjsBatchManager.js";
import { GpuResourceHandle } from "../../core/Tr2GpuResourcePool/GpuResourceHandle.js";
import { Tr2GpuResourcePool } from "../../core/Tr2GpuResourcePool/Tr2GpuResourcePool.js";
import { TextureSize2D } from "../../core/Tr2GpuResourcePool/TextureSize2D.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { CjsSkinScatter } from "../../core/CjsSkinScatter.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../core/context/Tr2RenderContext.js";
// Tr2DeviceResource imports TriDevice, so TriDevice must never import this
// file; it reaches scene classes by registered name for that reason.
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../core/device/deviceResourceState.js";
import { Tr2ShadowMap } from "../../core/Tr2ShadowMap.js";
import { Tr2LightManager } from "../../core/lighting/Tr2LightManager.js";
import { ReflectionQuality } from "../../core/lighting/enums.js";
import { ReflectionSetting } from "../EntityComponents.js";
import { COMPUTE_LIGHT_LISTS_EFFECT_PATH } from "#consts/effectPaths";
import { Tr2TextureReference } from "../../core/Tr2TextureReference.js";
import { Tr2VariableStore } from "../../core/variable/Tr2VariableStore.js";
import { Tr2PostProcessRenderer } from "../../postProcess/Tr2PostProcessRenderer.js";
import { Tr2PPTaaEffect } from "../../postProcess/effect/Tr2PPTaaEffect.js";
import { Tr2PPDepthOfFieldEffect } from "../../postProcess/effect/Tr2PPDepthOfFieldEffect.js";
import "../../core/volumetrics/Tr2VolumetricsRenderer.js";
// A cycle with EveSpaceScene.js; each side reads the other only inside methods.
import { EveSpaceScene } from "./EveSpaceScene.js";
import { EveSpaceSceneRenderDriverSettings } from "./EveSpaceSceneRenderDriverSettings.js";
import { EveSceneViewCamera } from "./EveSceneViewCamera.js";
import { EveSpaceSceneRenderDriverTimers } from "./EveSpaceSceneRenderDriverTimers.js";
import { blue, BlueList } from "#blue";
import { TriVariableContentType } from "../../generated/trinityCore/enums.js";
import "../../postProcess/effect/Tr2PPEffect.js";
import "#consts/renderContext/formats";
import { trinity } from "../../CjsTrinity.js";
import { CcpStaticStatisticsEntry } from "../../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsStopwatch } from "../../../global/statistics/CcpStatisticsStopwatch.js";
import { CcpStatisticsType_t } from "../../../global/consts/ccpStatistics.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";
import { GPU_REGION, GPU_REGION_END } from "../../core/Tr2GpuProfilerZone.js";

// EveSpaceSceneRenderDriver.cpp:19.
const updateDynamicLightLists = new CcpStaticStatisticsEntry("Trinity/EveSpaceScene/updateDynamicLights", true, CcpStatisticsType_t.CST_TIME, "Time took to gather dynamic lights for EveSpaceScene");
import { ITr2Scene } from "../../core/ITr2Scene.js";

/** @typedef {import("../../core/Tr2ProfileTimer.js").Tr2ProfileTimer} Tr2ProfileTimer */
/** @typedef {import("../../core/view/TriFrustum.js").TriFrustum} TriFrustum */

/** The disabled path's jitter, Carbon's IdentityMatrix() (cpp:506). */
const IDENTITY_MATRIX = mat4.create();

/** GetMainCamera's view and projection transforms, which the camera copies. */
const CAMERA_VIEW_SCRATCH = mat4.create();
const CAMERA_PROJECTION_SCRATCH = mat4.create();

/** GetJitterMatrix's `Vector3( jitterX, jitterY, 0 )` (cpp:635). */
const JITTER_TRANSLATION_SCRATCH = vec3.create();

/**
 * Carbon's default m_settings (EveSpaceSceneRenderDriver.h:46-65): the flat
 * Settings attributes below take their defaults from it, so the record and the
 * driver share one source.
 */
const CARBON_DEFAULT_SETTINGS = new EveSpaceSceneRenderDriverSettings();

/**
 * Carbon's default Tr2UpscalingAL::UpscalingInfo() (trinityal src/upscaling/Tr2UpscalingAL.cpp:72-87): no upscaling.
 *
 * @returns {object} A new info record with Carbon's defaults.
 */
function CreateUpscalingInfo()
{
  return {
    displayWidth: 0,
    displayHeight: 0,
    renderWidth: 0,
    renderHeight: 0,
    technique: UpscalingTechnique.NONE,
    setting: UpscalingSetting.NATIVE,
    frameGeneration: false,
    temporal: false,
    hasSharpening: false,
    upscalingAmount: 1,
    jitterX: 0,
    jitterY: 0,
    mipLevelBias: 0
  };
}

/** The reflection correction lookup the constructor loads (EveSpaceSceneRenderDriver.cpp:159-161). */
const REFLECTION_CORRECTION_MAP_PATH = "res:/texture/reflectioncorrection/128x128.dds";

/** The black texture registered in the lookup's place while reflection correction is off (cpp:163). */
const BLACK_REFLECTION_CORRECTION_MAP_PATH = "res:/texture/global/black.dds";

/**
 * Ours: the skin scattering a driver draws (`subSurfaceScatteringMode`): none, where the skin's specular is
 * recombined without a blur; Carbon's, the scene's Tr2SSSSS; or our skin scatter filter (CjsSkinScatter).
 */
const SubSurfaceScatteringMode = { NONE: 0, TR2SSSSS: 1, SKIN_SCATTER: 2 };

/** The batch types subsurface scattering gathers, in order. */
const SUBSURFACE_BATCH_TYPES = [ TriBatchType.TRIBATCHTYPE_OPAQUE, TriBatchType.TRIBATCHTYPE_DECAL ];

// Ours, with no Carbon exposure: registered under its own name so a setting can name it (meta.setting `enum`).
blue.enums.Create("SubSurfaceScatteringMode", SubSurfaceScatteringMode, {
  members: [
    { name: "NONE", value: SubSurfaceScatteringMode.NONE, description: "None: the skin's specular is recombined without a blur." },
    { name: "TR2SSSSS", value: SubSurfaceScatteringMode.TR2SSSSS, description: "Carbon's Tr2SSSSS, the scene's." },
    { name: "SKIN_SCATTER", value: SubSurfaceScatteringMode.SKIN_SCATTER, description: "Our skin scatter filter (CjsSkinScatter)." }
  ]
});

/** GetEmptySSAO's white RGBA8 texel (EveSpaceSceneRenderDriver.cpp:46-47); the pool reads it only when it creates the texture. */
const WHITE_RGBA8 = [ new Tr2SubresourceData(new Uint8Array([ 255, 255, 255, 255 ]), 4, 4) ]; // alloc: made once for the module

// RenderPassHint's attachments (Tr2RenderPassAL.h), made once: nothing changes an attachment after it is made.
const COLOR_DONT_CARE_STORE = new Tr2ColorAttachment(Tr2LoadAction.DONT_CARE, Tr2StoreAction.STORE);
const COLOR_LOAD_STORE = new Tr2ColorAttachment(Tr2LoadAction.LOAD, Tr2StoreAction.STORE);
const COLOR_CLEAR_STORE = new Tr2ColorAttachment(Tr2LoadAction.CLEAR, Tr2StoreAction.STORE);
const DEPTH_LOAD_STORE = new Tr2DepthAttachment(Tr2LoadAction.LOAD, Tr2StoreAction.STORE);

/** Collects camera, quality, pass-toggle, overlay, background, and post-process state for driving an EVE space-scene frame. */
@be.define({
  notOwned: [
    "projection"
  ],
  name: "EveSpaceSceneRenderDriver",
  // EveSpaceSceneRenderDriver.h:27-29: the C++ base list, in Carbon's order.
  inherit: [ ITr2RenderNode, Tr2DeviceResource ],
  // EveSpaceSceneRenderDriver_Blue.cpp:62-269, in Carbon's order.
  interfaces: [ ITr2RenderNode ],
  members: [
    [ be.ATTR, "name", be.READWRITE ],
    [ be.ATTR, "enableRendering", be.READWRITE ],
    [ be.PROP, "scene" ],
    [ be.ATTR, "scene", be.PERSISTONLY, "_scene" ],
    [ be.ATTR, "SSAO", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "projection", be.READWRITE ],
    [ be.ATTR, "view", be.READWRITE ],
    [ be.ATTR, "camera", be.READWRITE ],
    [ be.ATTR, "distortionEffect", be.READ ],
    [ be.ATTR, "toolsScenes", be.READ ],
    [ be.ATTR, "postProcess", be.READ ],
    [ be.ATTR, "mainPassRenderingEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fpsRenderer", be.READ ],
    [ be.ATTR_CHOOSER, "internalPixelFormat", be.READWRITE | be.ENUM, "trinity.ImageIO.PixelFormat" ],
    [ be.ATTR_CHOOSER, "shadowQuality", be.READWRITE | be.ENUM, "trinity.ShadowQuality" ],
    [ be.ATTR_CHOOSER, "lightingQuality", be.READWRITE | be.ENUM, "trinity.LightingQuality" ],
    [ be.ATTR_CHOOSER, "antiAliasingQuality", be.READWRITE | be.ENUM, "trinity.EveSpaceSceneRenderDriver.AntiAliasingQuality" ],
    [ be.ATTR_CHOOSER, "aoQuality", be.READWRITE | be.ENUM, "trinity.EveSpaceSceneRenderDriver.AmbientOcclusionQuality" ],
    [ be.ATTR, "clearColor", be.READWRITE ],
    [ be.ATTR, "forceOpaqueBuffer", be.READWRITE ],
    [ be.ATTR, "forceNormalMap", be.READWRITE ],
    [ be.ATTR, "forceVelocityMap", be.READWRITE ],
    [ be.ATTR, "enableUpscaling", be.READWRITE ],
    [ be.ATTR, "enableDistortion", be.READWRITE ],
    [ be.ATTR, "showFPS", be.READWRITE ],
    [ be.ATTR_CHOOSER, "visualizeMethod", be.READWRITE | be.ENUM, "trinity.EveSpaceScene.EveVisualizeMethod" ],
    [ be.ATTR_CHOOSER, "volumetricQuality", be.READWRITE | be.ENUM, "trinity.Tr2VolumerticQuality" ],
    [ be.ATTR_CHOOSER, "postProcessingQuality", be.READWRITE | be.ENUM, "trinity.PostProcess.Quality" ],
    [ be.ATTR, "background", be.READWRITE ],
    [ be.ATTR, "sceneOverlay", be.READWRITE ],
    [ be.ATTR_CHOOSER, "customStencilFormat", be.READWRITE | be.ENUM, "trinity.ImageIO.PixelFormat" ],
    [ be.ATTR, "depthPassTechnique", be.READWRITE ],
    [ be.METHOD, "GetAllTempTextures", be.WRAP ],
    [ be.PROP, "debugMode" ],
    [ be.ATTR, "reflectionCorrectionEnabled", be.READWRITE ]
  ]
})
export class EveSpaceSceneRenderDriver extends ITr2RenderNode
{
  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveSpaceSceneRenderDriver.h:27-29).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Infrastructure lives until explicit teardown, never idle purge. */
  _neverPurge = true;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: the whole second of Blue frame time of the last use; an integer, so reads never box. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;

  /**
   * Carbon's constructor (EveSpaceSceneRenderDriver.cpp:143-160) takes
   * Tr2DeviceResource as its second C++ base (h:27-29), whose constructor
   * registers with the device (Tr2DeviceResource.cpp:10-13). The bag's
   * `inherit` runs no base constructor, so the registration is made here; Destruct
   * unregisters, where Carbon's base destructor would.
   */
  constructor()
  {
    super();
    TriDevice.RegisterResource(this);

    // cpp:159-163: the highest-quality lookup table of the ones Carbon offers, and black for when it is off.
    this._reflectionCorrectionMap = blue.resMan.GetResource(REFLECTION_CORRECTION_MAP_PATH);
    this._blackReflectionCorrectionMap = blue.resMan.GetResource(BLACK_REFLECTION_CORRECTION_MAP_PATH);
  }

  /**
   * m_settings.aoQuality (AmbientOcclusionQuality - enum AmbientOcclusionQuality) [READWRITE, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/EveSpaceSceneRenderDriver_Blue.cpp:162); chooser AmbientOcclusionQualityChooser (trinity/trinity/Eve/EveSpaceSceneRenderDriver_Blue.cpp:18).
   */
  @type.int32
  @type.enum("trinity.EveSpaceSceneRenderDriver.AmbientOcclusionQuality")
  aoQuality = CARBON_DEFAULT_SETTINGS.aoQuality;

  /**
   * m_settings.antiAliasingQuality (AntiAliasingQuality - enum AntiAliasingQuality) [READWRITE, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/EveSpaceSceneRenderDriver_Blue.cpp:155); chooser AntiAliasingQualityChooser (trinity/trinity/Eve/EveSpaceSceneRenderDriver_Blue.cpp:11).
   */
  @type.int32
  @type.enum("trinity.EveSpaceSceneRenderDriver.AntiAliasingQuality")
  antiAliasingQuality = CARBON_DEFAULT_SETTINGS.antiAliasingQuality;

  /**
   * m_settings.visualizeMethod (EveSpaceScene::EveVisualizeMethod - enum EveVisualizeMethod) [READWRITE, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/EveSpaceSceneRenderDriver_Blue.cpp:211); chooser EveVisualizerChooser (trinity/trinity/Eve/EveSpaceScene_Blue.cpp:20).
   */
  @type.int32
  @type.enum("trinity.EveSpaceScene.EveVisualizeMethod")
  visualizeMethod = 0;

  /**
   * m_settings.postProcessingQuality (PostProcess::Quality - enum Quality) [READWRITE, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/EveSpaceSceneRenderDriver_Blue.cpp:226); chooser PostProcessQualityChooser (trinity/trinity/PostProcess/Effects/Tr2PPEffect_Blue.cpp:7).
   */
  @type.int32
  @type.enum("trinity.PostProcess.Quality")
  postProcessingQuality = CARBON_DEFAULT_SETTINGS.postProcessingQuality;

  /**
   * m_settings.shadowQuality (ShadowQuality - enum ShadowQuality) [READWRITE, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/EveSpaceSceneRenderDriver_Blue.cpp:148); chooser ShadowQualityChooser (trinity/trinity/Eve/EveSpaceSceneRenderDriver_Blue.cpp:25).
   */
  @type.int32
  @type.enum("trinity.ShadowQuality")
  shadowQuality = CARBON_DEFAULT_SETTINGS.shadowQuality;

  /**
   * m_settings.lightingQuality (LightingQuality - enum LightingQuality) [READWRITE, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/EveSpaceSceneRenderDriver_Blue.cpp:162); chooser LightingQualityChooser (trinity/trinity/Eve/EveSpaceSceneRenderDriver_Blue.cpp:32).
   */
  @type.int32
  @type.enum("trinity.LightingQuality")
  lightingQuality = CARBON_DEFAULT_SETTINGS.lightingQuality;

  /**
   * m_customStencilFormat (ImageIO::PixelFormat - enum PixelFormat) [READWRITE, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/EveSpaceSceneRenderDriver_Blue.cpp:245); chooser Tr2RenderContextEnum_PixelFormat_Chooser (trinity/trinity/Tr2RenderContext_Blue.cpp:141).
   */
  @type.int32
  @type.enum("trinity.ImageIO.PixelFormat")
  customStencilFormat = 0;

  /**
   * m_internalPixelFormat (ImageIO::PixelFormat - enum PixelFormat) [READWRITE, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/EveSpaceSceneRenderDriver_Blue.cpp:140); chooser Tr2RenderContextEnum_PixelFormat_Chooser (trinity/trinity/Tr2RenderContext_Blue.cpp:141).
   */
  @type.int32
  @type.enum("trinity.ImageIO.PixelFormat")
  internalPixelFormat = 10;

  /**
   * m_settings.volumetricQuality (Tr2VolumerticQuality - enum Tr2VolumerticQuality) [READWRITE, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/EveSpaceSceneRenderDriver_Blue.cpp:219); chooser Tr2VolumetricQuality_Chooser (trinity/trinity/Tr2VolumetricsRenderer_Blue.cpp:8).
   */
  @type.int32
  @type.enum("trinity.Tr2VolumerticQuality")
  volumetricQuality = CARBON_DEFAULT_SETTINGS.volumetricQuality;

  /**
   * m_settings.reflectionQuality (ReflectionQuality), not exposed to Blue: set from eveReflectionSetting by
   * PropagateSettings (cpp:303-325), handed to the light manager (cpp:926) and read for lens flares in reflections
   * (cpp:846).
   *
   * @carbon
   */
  @type.int32
  @type.enum("trinity.ReflectionQuality")
  reflectionQuality = CARBON_DEFAULT_SETTINGS.reflectionQuality;

  /**
   * m_scene (EveSpaceScenePtr): the persisted backing member,
   * MAP_ATTRIBUTE( "scene", m_scene, "", Be::PERSISTONLY )
   * (EveSpaceSceneRenderDriver_Blue.cpp:84), which Carbon maps "purely for
   * blue.Find methods to work". Script reads and writes go through the
   * same-name property below.
   * Carbon: EveSpaceSceneRenderDriver::m_scene (trinity/trinity/Eve/EveSpaceSceneRenderDriver.h:115); MAP_ATTRIBUTE (trinity/trinity/Eve/EveSpaceSceneRenderDriver_Blue.cpp:84).
   */

  /** Carbon: m_scene (trinity/trinity/Eve/EveSpaceSceneRenderDriver.h:115).
   */
  @type.object.ref("EveSpaceScene")
  _scene = null;

  /**
   * Carbon MAP_PROPERTY "scene" over GetScene/SetScene
   * (EveSpaceSceneRenderDriver_Blue.cpp:78-82): the scene to render.
   *
   * @implemented
   * @returns {EveSpaceScene|null} The scene to render.
   */
  @type.rootRef("EveSpaceScene")
  get scene()
  {
    return this.GetScene();
  }

  /**
   * Assigns the scene through Carbon's SetScene.
   *
   * @implemented
   * @param {EveSpaceScene|null} value The scene to render.
   */
  set scene(value)
  {
    this.SetScene(value);
  }

  /**
   * Carbon MAP_PROPERTY "debugMode" over GetDebugMode/SetDebugMode
   * (EveSpaceSceneRenderDriver_Blue.cpp:263-267): in debug mode the pool
   * stops sharing temporary GPU resources.
   *
   * @implemented
   * @returns {boolean} True when the pool is in debug mode.
   */
  @type.boolean
  get debugMode()
  {
    return this.GetDebugMode();
  }

  /**
   * Toggles the pool's debug mode through Carbon's SetDebugMode.
   *
   * @implemented
   * @param {boolean} value True to put the pool in debug mode.
   */
  set debugMode(value)
  {
    this.SetDebugMode(value);
  }

  /** m_name (std::string) [READWRITE] */
  @type.string
  name = "";

  /** m_settings.enableUpscaling (bool) [READWRITE] */
  @type.boolean
  enableUpscaling = CARBON_DEFAULT_SETTINGS.enableUpscaling;

  /** m_projection (TriProjectionPtr) [READWRITE] */
  @type.object.ref("TriProjection")
  projection = null;

  /** m_camera (EveCameraPtr) [READWRITE] */
  @type.object.ref("EveCamera")
  camera = null;

  /** m_view (TriViewPtr) [READWRITE] */
  @type.object.ref("TriView")
  view = null;

  /** m_settings.clearColor (Color) [READWRITE]; Carbon's default is opaque black (EveSpaceSceneRenderDriver.h:59). */
  @type.color
  clearColor = vec4.fromValues(0, 0, 0, 1);

  /**
   * m_distortionEffect (Tr2EffectPtr) [READ]: the full-screen pass that warps the scene colour by the distortion map,
   * created and pointed at its path in the constructor (cpp:152-153).
   */
  @type.object.ref("Tr2Effect")
  distortionEffect = EveSpaceSceneRenderDriver._CreateDistortionEffect();

  /** m_settings.enableDistortion (bool) [READWRITE] */
  @type.boolean
  enableDistortion = CARBON_DEFAULT_SETTINGS.enableDistortion;

  /** m_reflectionCorrectionEnabled (bool) [READWRITE] */
  @type.boolean
  reflectionCorrectionEnabled = true;

  /**
   * m_reflectionCorrectionMap (TriTextureResPtr, EveSpaceSceneRenderDriver.h:222): the reflection correction lookup,
   * loaded in the constructor (cpp:159-161).
   *
   * @carbon
   */
  _reflectionCorrectionMap = null;

  /**
   * m_blackReflectionCorrectionMap (TriTextureResPtr, h:223): the black texture registered in the lookup's place
   * while reflectionCorrectionEnabled is off (cpp:163, :518).
   *
   * @carbon
   */
  _blackReflectionCorrectionMap = null;

  /** m_settings.forceOpaqueBuffer (bool) [READWRITE] */
  @type.boolean
  forceOpaqueBuffer = false;

  /** m_settings.forceNormalMap (bool) [READWRITE] */
  @type.boolean
  forceNormalMap = false;

  /** m_settings.forceVelocityMap (bool) [READWRITE] */
  @type.boolean
  forceVelocityMap = false;

  /** m_fpsRenderer (TriStepRenderFpsPtr) [READ], created in the constructor (cpp:156). */
  @type.object.ref("TriStepRenderFps")
  fpsRenderer = new TriStepRenderFps();

  /** m_mainPassRenderingEnabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  mainPassRenderingEnabled = true;

  /** m_toolsScenes (PITr2SceneVector) [READ] */
  @type.list("ITr2Scene")
  toolsScenes = new BlueList();

  /** m_depthPassTechnique (unknown) [READWRITE] */
  @type.sharedString
  depthPassTechnique = "Depth";

  /** m_postProcess (Tr2PostProcessRendererPtr) [READ], created in the constructor (cpp:151). */
  @type.object.ref("Tr2PostProcessRenderer")
  postProcess = new Tr2PostProcessRenderer();

  /**
   * Ours: the skin scattering this driver draws (`SubSurfaceScatteringMode`), Carbon's scene Tr2SSSSS by default.
   * Carbon has one, the scene's; the main view's graphics setting picks this.
   */
  @type.int32
  subSurfaceScatteringMode = SubSurfaceScatteringMode.TR2SSSSS;

  /** Ours: the pass for the other two skin scattering options, our skin scatter filter and none. */
  @type.object.ref("CjsSkinScatter")
  skinScatter = new CjsSkinScatter();

  /** m_settings.showFPS (bool) [READWRITE] */
  @type.boolean
  showFPS = false;

  /** m_sceneOverlay (ITr2RenderNodePtr) [READWRITE] */
  @type.object.ref("ITr2RenderNode")
  sceneOverlay = null;

  /** m_background (ITr2RenderNodePtr) [READWRITE] */
  @type.object.ref("ITr2RenderNode")
  background = null;

  /** m_ssao (Tr2SSAOPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2SSAO")
  SSAO = null;

  /** m_enableRendering (bool) [READWRITE] */
  @type.boolean
  enableRendering = true;

  /**
   * The frustums SetLightViews hands the light manager, the main view's first (cpp:869-874); made once and refilled
   * each frame.
   */
  _lightFrustums = [ null ];

  /** The main view's lights this frame (mainView.scene.lightView, cpp:879), or null without a light manager. */
  _mainLightView = null;

  /**
   * Carbon GetAllTempTextures (EveSpaceSceneRenderDriver.cpp:725-740, mapped
   * MAP_METHOD_AND_WRAP at _Blue.cpp:258-261): every temp texture the pool
   * holds, each wrapped in a new Tr2TextureReference. For debugging.
   *
   * @adapted Carbon copy-assigns the AL value through the reference
   *   GetTexture returns (`*texRef->GetTexture() = tex`). JavaScript cannot
   *   assign through a returned reference, so the reference's by-value
   *   `texture` member is replaced with a copy of the pool's value, which is
   *   what the assignment leaves behind. The pool's out-vector is its return
   *   value.
   * @returns {Tr2TextureReference[]} One reference per pooled temp texture.
   */
  GetAllTempTextures()
  {
    const textures = this._gpuResourcePool.DebugGetAllTempTextures();

    const result = [];
    for (const tex of textures)
    {
      const texRef = new Tr2TextureReference();
      texRef.texture = new Tr2TextureAL({ copy: tex });
      result.push(texRef);
    }
    return result;
  }

  /**
   * Carbon SetSettings (EveSpaceSceneRenderDriver.h:75-78): replaces
   * m_settings whole.
   *
   * @adapted this driver keeps m_settings' members flat on itself, as the
   *   driver attributes Carbon's Blue map makes of them
   *   (EveSpaceSceneRenderDriver_Blue.cpp:148-231), so the record is copied
   *   member by member in Carbon's declaration order (h:48-64). The colour is
   *   copied by value, as Carbon's struct assignment does.
   * @param {EveSpaceSceneRenderDriverSettings} settings The settings to render with.
   * @returns {void}
   * @carbon
   */
  SetSettings(settings)
  {
    this.shadowQuality = settings.shadowQuality;
    this.antiAliasingQuality = settings.antiAliasingQuality;
    this.aoQuality = settings.aoQuality;
    this.postProcessingQuality = settings.postProcessingQuality;
    this.volumetricQuality = settings.volumetricQuality;
    this.lightingQuality = settings.lightingQuality;
    this.reflectionQuality = settings.reflectionQuality;

    vec4.copy(this.clearColor, settings.clearColor);

    this.forceOpaqueBuffer = settings.forceOpaqueBuffer;
    this.forceNormalMap = settings.forceNormalMap;
    this.forceVelocityMap = settings.forceVelocityMap;
    this.enableUpscaling = settings.enableUpscaling;
    this.enableDistortion = settings.enableDistortion;
    this.showFPS = settings.showFPS;
    this.visualizeMethod = settings.visualizeMethod;
  }

  /**
   * Carbon SetDebugMode (EveSpaceSceneRenderDriver.cpp:742-748): forwards to
   * the pool only when the mode changes.
   *
   * @implemented
   * @param {boolean} enable Whether temporary GPU resources stop being shared.
   * @returns {void}
   * @carbon
   */
  SetDebugMode(enable)
  {
    if (enable !== this.GetDebugMode())
    {
      this._gpuResourcePool.SetDebugMode(enable);
    }
  }

  /**
   * Carbon GetDebugMode (EveSpaceSceneRenderDriver.cpp:750-753).
   *
   * @implemented
   * @returns {boolean} The pool's debug mode.
   * @carbon
   */
  GetDebugMode()
  {
    return this._gpuResourcePool.GetDebugMode();
  }

  /**
   * Carbon GetScene (EveSpaceSceneRenderDriver.cpp:755-758).
   *
   * @implemented
   * @returns {EveSpaceScene|null} The scene this driver renders.
   * @carbon
   */
  GetScene()
  {
    return this._scene;
  }

  /**
   * Carbon SetScene (EveSpaceSceneRenderDriver.cpp:760-767): assigns the
   * scene unless it is already the one held.
   *
   * @implemented
   * @param {EveSpaceScene|null} scene The scene to render.
   * @returns {void}
   * @carbon
   */
  SetScene(scene)
  {
    if (this._scene === scene)
    {
      return;
    }
    this._scene = scene;
  }

  /**
   * Carbon ReleaseResources (EveSpaceSceneRenderDriver.cpp:167-174), the
   * Tr2DeviceResource override: a full release deletes the upscaling
   * context.
   *
   * Carbon quirk (CE-184), reproduced: the storage is compared for equality with
   * TRISTORAGE_ALL (cpp:169) rather than tested as a mask, as
   * EveSpaceScene's ReleaseResources tests it, so a TRISTORAGE_VIDEOMEMORY
   * release before a device reset keeps the upscaling context.
   *
   * @implemented
   * @param {number} s TriStorageFlags.
   * @returns {void}
   * @carbon
   */
  ReleaseResources(s)
  {
    if (s === TriStorageFlags.TRISTORAGE_ALL)
    {
      EveSpaceSceneRenderDriver.deleteUpscalingContext(this._upscalingContext);
      this._upscalingContext = null;
      this._upscalingInfo = CreateUpscalingInfo();
    }
  }

  /**
   * Carbon OnPrepareResources (EveSpaceSceneRenderDriver.cpp:176-179): the
   * driver creates nothing eagerly.
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  _OnPrepareResources()
  {
    return true;
  }

  /**
   * Carbon's anonymous-namespace DeleteUpscalingContext
   * (EveSpaceSceneRenderDriver.cpp:48-56): detaches the HUD-less texture and
   * deletes the context through the main-thread render context.
   *
   * Waiting: Tr2UpscalingContextAL (Tr2UpscalingAL.h:166-190) is not in the
   * AL, and every backend's CreateUpscalingContext returns null, so no
   * context reaches this today; the body is Carbon's for when one does.
   *
   * @implemented
   * @param {object|null} context A Tr2UpscalingContextAL, or null.
   * @returns {void}
   */
  static deleteUpscalingContext(context)
  {
    if (context)
    {
      const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
      context.SetHudLessTexture(null);
      renderContext.GetRenderContextAL().DeleteUpscalingContext(context.GetID());
    }
  }

  /**
   * Carbon's private SetupUpscaling (EveSpaceSceneRenderDriver.cpp:181-210):
   * with upscaling enabled, (re)creates the context whenever the display
   * size differs from the context's; with it disabled, deletes any context.
   *
   * Waiting: Tr2UpscalingAL::UpscalingContextParams (Tr2UpscalingAL.h:110-121,
   * constructor Tr2UpscalingAL.cpp:89-97) and Tr2UpscalingContextAL
   * (Tr2UpscalingAL.h:166-190) are not in the AL. The params are written as
   * a record of Carbon's members, and the AL's CreateUpscalingContext returns
   * null on every backend, so `_upscalingContext` stays null.
   *
   * @adapted Carbon's Tr2RenderContext is its AL context, so the AL calls go
   *   through GetRenderContextAL(). Tr2UpscalingContextAL's out-parameter
   *   GetDisplayDimensions becomes a returned { width, height }.
   * @param {TextureSize2D} displaySize The destination size.
   * @returns {void}
   * @carbon
   */
  _SetupUpscaling(displaySize)
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();

    if (this.enableUpscaling)
    {
      let width = 0;
      let height = 0;
      if (this._upscalingContext)
      {
        ({ width, height } = this._upscalingContext.GetDisplayDimensions());
      }
      if (width !== displaySize.width || height !== displaySize.height)
      {
        const al = renderContext.GetRenderContextAL();
        const params = {
          displayWidth: displaySize.width,
          displayHeight: displaySize.height,
          sourceFormat: this.internalPixelFormat,
          depthFormat: DepthStencilFormat.DSFMT_D32F,
          allowFramegen: true,
          renderContext: al
        };

        this._upscalingContext = al.CreateUpscalingContext(params, this._upscalingContext ? this._upscalingContext.GetID() : INVALID_UPSCALING_CONTEXT_ID);
        // The context may not have been created, so its ID is checked before the info is asked for (cpp:208-209).
        this._upscalingInfo = al.GetUpscalingInfo(this._upscalingContext ? this._upscalingContext.GetID() : INVALID_UPSCALING_CONTEXT_ID);
      }
    }
    else if (this._upscalingContext)
    {
      EveSpaceSceneRenderDriver.deleteUpscalingContext(this._upscalingContext);
      this._upscalingContext = null;
      this._upscalingInfo = CreateUpscalingInfo();
    }
  }

  /**
   * Carbon's private GetRenderSize (EveSpaceSceneRenderDriver.cpp:393-402):
   * the upscaling context's render size, or the display size without one.
   *
   * @adapted Tr2UpscalingContextAL's out-parameter GetRenderDimensions
   *   becomes a returned { width, height }. Waiting: that class is not in the
   *   AL (Tr2UpscalingAL.h:174), so today this is always the display size.
   * @param {TextureSize2D} displaySize The destination size.
   * @returns {TextureSize2D} The size the scene renders at.
   * @carbon
   */
  _GetRenderSize(displaySize)
  {
    if (this._upscalingContext)
    {
      const { width, height } = this._upscalingContext.GetRenderDimensions();
      return new TextureSize2D(width, height);
    }
    return displaySize;
  }

  /**
   * GetMainCamera's camera, made once and rewritten each frame (Carbon returns a new one, cpp:485-492).
   *
   * @type {EveSceneViewCamera}
   */
  _mainCamera = new EveSceneViewCamera();

  /** GetJitterMatrix's matrix, made once and rewritten each frame (Carbon returns it by value, cpp:623-648). */
  _jitterMatrix = mat4.create();

  /** Collects renderables into batches; composed, so the caller owns its producers. */
  _batchManager = null;

  /**
   * m_gpuResourcePool (EveSpaceSceneRenderDriver.h:188), held by value: the scene's colour and depth, and every
   * post-process target.
   *
   * @carbon
   */
  @type.object.embed("Tr2GpuResourcePool")
  _gpuResourcePool = new Tr2GpuResourcePool();

  /**
   * m_upscalingContext (Tr2UpscalingContextAL*, h:127), nullptr in Carbon.
   * SetupUpscaling creates it; ReleaseResources and Destruct delete it.
   *
   * @carbon
   */
  _upscalingContext = null;

  /**
   * m_upscalingInfo (Tr2UpscalingAL::UpscalingInfo, h:197): the upscaling context's info, cached by SetupUpscaling and
   * reset by ReleaseResources (cpp:177, 208-216).
   *
   * @carbon
   */
  _upscalingInfo = CreateUpscalingInfo();

  /**
   * m_timers (h:156-169 at trinity 2387352d): one profile timer per frame section, embedded by value.
   *
   * @carbon
   */
  @type.object.embed("EveSpaceSceneRenderDriverTimers")
  _timers = new EveSpaceSceneRenderDriverTimers();

  /** Carbon's Tr2Renderer is static; ours is an instance, prepared per context. */
  _renderer = new Tr2Renderer();

  /**
   * Creates the scene distortion effect and assigns its authored postprocess
   * effect path.
   *
   * @returns {Tr2Effect} The new distortion effect.
   */
  static _CreateDistortionEffect()
  {
    const effect = new Tr2Effect();
    effect.SetEffectPathName("res:/graphics/effect/managed/space/postprocess/distortion.fx");
    return effect;
  }

  /** Ours: the render context `_PrepareContext` last bound the pool and renderer to; the same one returns early. */
  _preparedContext = null;

  /** Explicit final retirement; Execute cannot restart an owner after teardown. */
  _destroyed = false;

  /**
   * Releases this driver's values after its render job has stopped. Carbon's
   * destructor deletes the upscaling context (cpp:162-165), and its
   * Tr2DeviceResource base unregisters from the device
   * (Tr2DeviceResource.cpp:15-18).
   *
   * Carbon: ~EveSpaceSceneRenderDriver (trinity/trinity/Eve/EveSpaceSceneRenderDriver.cpp:166-169).
   * @adapted Retains existing JS teardown; the graph dispatches each base hook.
   * @returns {void}
   */
  _Destructor()
  {
    if (this._destroyed) return;
    this._destroyed = true;
    this.enableRendering = false;
    this._depthMapReference.SetTexture(null);
    this._ssaoMapReference.SetTexture(null);
    this._normalMapReference.SetTexture(null);
    this._customStencilReference.SetTexture(null);
    this._opaqueMapReference.SetTexture(null);
    this.distortionEffect.Destruct();
    this.postProcess.Destruct();
    this._preparedContext = null;
    EveSpaceSceneRenderDriver.deleteUpscalingContext(this._upscalingContext);
    this._upscalingContext = null;
  }

  /** The provider "DepthMap" is registered with; it holds this frame's scene depth. */
  _depthMapReference = new Tr2TextureReference();

  /** The provider "SSAOMap" is registered with: the SSAO, the empty SSAO, or nothing. */
  _ssaoMapReference = new Tr2TextureReference();

  /** The provider "SpaceSceneNormalMap" is registered with: the depth pass's normals. */
  _normalMapReference = new Tr2TextureReference();

  /** The provider "SpaceSceneCustomStencil" is registered with: the depth pass's custom stencil. */
  _customStencilReference = new Tr2TextureReference();

  /** The provider "EveSpaceSceneOpaqueMap" is registered with: the opaque colour copy. */
  _opaqueMapReference = new Tr2TextureReference();

  /** Scratch: the opaque and decal lists' batches the screen-space subsurface scattering takes (`_GetSubsurfaceBatches`). */
  _subsurfaceBatches = new TriRenderBatchAccumulator();

  /**
   * m_viewLast / m_projectionLast (EveSpaceSceneRenderDriver.h:147-149): the
   * previous frame's camera. The driver owns them, not the scene, because
   * several drivers can render one scene; they are handed in at the start of
   * Execute and back out after the main pass (cpp:431-432, 597-598).
   *
   * @carbon
   */
  _viewLast = mat4.create();

  /** @carbon */
  _projectionLast = mat4.create();

  /** The primary batch types GatherBatches pairs with the instanced mesh manager (EveSpaceScene.cpp:1527), in Carbon's order. */
  static _instancedBatchTypes = [
    TriBatchType.TRIBATCHTYPE_OPAQUE,
    TriBatchType.TRIBATCHTYPE_DECAL,
    TriBatchType.TRIBATCHTYPE_ADDITIVE,
    TriBatchType.TRIBATCHTYPE_DEPTH,
    TriBatchType.TRIBATCHTYPE_DISTORTION
  ];

  /** Each instanced batch type paired with its accumulator for the frame, one pair per type, made once. */
  _instancedBatchPairs = EveSpaceSceneRenderDriver._instancedBatchTypes.map(batchType => [ batchType, null ]);

  /** The pairs the instanced mesh manager is handed this frame: the types the map collects. */
  _instancedBatches = [];

  /** The scene's renderables GetRenderables fills for the frame's collection, emptied first. */
  _renderables = [];

  /**
   * Supplies the batch manager this driver collects through.
   *
   * Composed rather than constructed, because which producers and collectors are
   * registered is the caller's: Carbon's equivalent is the scene's component
   * registry (EveSpaceScene.cpp:1509-1520). The quad renderer's and the
   * instanced meshes' batches are this driver's own gather steps.
   *
   * @param {CjsBatchManager} batchManager Initialized batch manager.
   * @returns {EveSpaceSceneRenderDriver} This driver.
   */
  SetBatchManager(batchManager)
  {
    this._batchManager = batchManager ?? null;
    return this;
  }

  /**
   * Returns the batch manager this driver was composed with.
   *
   * @returns {CjsBatchManager|null} The composed batch manager.
   */
  GetBatchManager()
  {
    return this._batchManager;
  }

  /**
   * Carbon SetLightViews (EveSpaceSceneRenderDriver.cpp:861-884): sets the light manager's views for the frame, the main
   * view first, and keeps the main view's lights. Nothing is set without a light manager.
   *
   * @adapted the main view, whose frustum is the scene's update frustum, is the only view until the driver renders the
   *   main view and the reflection faces through views of its own (RenderInfo, ReflectionFaces)
   * @param {Tr2RenderContext} renderContext The context new views' buffers are made on.
   * @returns {void}
   * @carbon
   */
  SetLightViews(renderContext)
  {
    const lightManager = Tr2LightManager.getInstance();
    if (!lightManager)
    {
      return;
    }

    this._lightFrustums[0] = this.scene.updateContext.GetFrustum();
    const lightViews = lightManager.SetViews(this._lightFrustums, renderContext);
    this._mainLightView = lightViews[0];
  }

  /**
   * Returns the main camera's frustum from the last frame; hosts cull and pick against it.
   *
   * @returns {TriFrustum} The frustum of the main camera the last Execute built.
   */
  GetFrustum()
  {
    return this._mainCamera.frustum;
  }

  /**
   * Validates the frame and its child nodes before the render job executes it
   * (EveSpaceSceneRenderDriver.cpp:299-345). The upscaler is set up against
   * the display size first, and the children validate at the render size it
   * gives (cpp:321-324).
   *
   * @adapted destination spans contain JS dimension records. Named outputs
   *   are not ported, so Carbon's output-name check (cpp:346-356) is absent.
   * @param {Array<object>} destinationDimensions Destination descriptions.
   * @param {Array<string>} _outputs Named outputs, not yet supported.
   * @param {number} realTime Real time in Blue ticks.
   * @param {number} simTime Simulation time in Blue ticks.
   * @returns {boolean} Whether the render-job step may execute this frame.
   * @carbon
   */
  Validate(destinationDimensions = [], _outputs = [], realTime = 0, simTime = 0)
  {
    if (!destinationDimensions.length) return false;
    if (!this.enableRendering) return true;
    if (!this.scene || !(this.camera || (this.view && this.projection))) return false;

    const displaySize = new TextureSize2D(destinationDimensions[0].width, destinationDimensions[0].height);

    this._SetupUpscaling(displaySize);
    const { width, height } = this._GetRenderSize(displaySize);

    // EveSpaceSceneRenderDriver.cpp:326-333: background validates first.
    if (this.background && !this.background.Validate([
      { width, height, depth: 1, mipCount: 1, arraySize: 1, type: TextureType.TEX_TYPE_2D, format: this.internalPixelFormat }
    ], [], realTime, simTime)) return false;

    // EveSpaceSceneRenderDriver.cpp:334-345: slot 1 describes velocity even
    // when this frame will not allocate a velocity texture.
    if (this.sceneOverlay && !this.sceneOverlay.Validate([
      { width, height, depth: 1, mipCount: 1, arraySize: 1, type: TextureType.TEX_TYPE_2D, format: this.internalPixelFormat },
      { width, height, depth: 1, mipCount: 1, arraySize: 1, type: TextureType.TEX_TYPE_2D, format: PixelFormat.PIXEL_FORMAT_R16G16_FLOAT }
    ], [], realTime, simTime)) return false;

    return true;
  }

  /**
   * Starts timing a section of the frame under the root timer: while the root captures CPU or GPU time, the
   * section's timer is named `<root stat name>/<name>`, captures what the root captures, and begins; otherwise it
   * captures nothing. Carbon's TimeSection constructor (EveSpaceSceneRenderDriver.cpp:76-92 at trinity 2387352d);
   * the struct is local to that file, so it is two statics here, with `_TimeSectionStop` for its Stop and
   * destructor.
   *
   * @adapted the section's timer is renewed before it begins: our device resources register on use, where
   *   Carbon's register when made (Tr2DeviceResource.cpp:10-13).
   * @param {Tr2ProfileTimer} timer The section's timer.
   * @param {string} name The section's name.
   * @param {Tr2ProfileTimer} rootTimer The root timer.
   * @param {object} renderContext The render context.
   * @returns {boolean} Whether the section began, for `_TimeSectionStop`.
   */
  static _TimeSection(timer, name, rootTimer, renderContext)
  {
    if (rootTimer.GetCaptureCpuTime() || rootTimer.GetCaptureGpuTime())
    {
      timer.SetStatName(rootTimer.GetStatName() + "/" + name);
      timer.SetCaptureCpuTime(rootTimer.GetCaptureCpuTime());
      timer.SetCaptureGpuTime(rootTimer.GetCaptureGpuTime());
      timer.KeepAlive();
      timer.Begin(renderContext);
      return true;
    }

    timer.SetCaptureCpuTime(false);
    timer.SetCaptureGpuTime(false);
    return false;
  }

  /**
   * Ends a section `_TimeSection` began: TimeSection's Stop and destructor (EveSpaceSceneRenderDriver.cpp:97-112 at
   * trinity 2387352d).
   *
   * @param {Tr2ProfileTimer} timer The section's timer.
   * @param {boolean} began What `_TimeSection` returned.
   * @param {object} renderContext The render context.
   * @returns {void}
   */
  static _TimeSectionStop(timer, began, renderContext)
  {
    if (began) timer.End(renderContext);
  }

  /**
   * The texture an offscreen map holds this frame.
   *
   * @param {object|null} handle The pooled map, or null when the frame has none.
   * @returns {object|null} Its texture, or null.
   */
  static _textureOf(handle)
  {
    return handle ? handle.Get() : null;
  }

  /**
   * Drives one frame of a space scene into its destination.
   *
   * Run through a TriRenderJob containing Tr2StepExecuteRenderNode, which
   * validates the driver and its children before executing. Direct execution
   * is not a supported application entry point. The scene renders into
   * its own colour and depth, plus the depth pass's normal map when ambient
   * occlusion is on and TAA's velocity map and opaque copy when
   * anti-aliasing is on, and the post process draws it into the destination.
   *
   * Rendering-disabled is not a no-op in Carbon either: the scene still
   * updates, so simulation keeps running while nothing is drawn (cpp:498-510).
   *
   * Each section of the frame is timed under the root timer, as Carbon's
   * TimeSections over m_timers (cpp:480-628 at trinity 2387352d). The scene's
   * 3D UI draws after the post process (cpp:599-603).
   *
   * @adapted the scene's CPU gather is split across driver and scene methods;
   *   named outputs remain unported. A rendered frame needs a destination, as Carbon's (cpp:528); the
   *   disabled path takes none. The
   *   reflection correction lookup is renewed (KeepAlive) where it is published.
   * @param {Array<Tr2TextureAL>|Tr2TextureAL|null} [destinations=null] The destination texture, or a list whose first entry is used.
   * @param {Array|null} [_outputs=null] The named outputs; unused.
   * @param {number} [realTime=0] The real time handed to the scene update and the background node.
   * @param {number} [simTime=0] The simulation time handed to the scene update and the background node.
   * @param {Tr2ProfileTimer} rootTimer The timer the frame's sections are timed under.
   * @param {Tr2RenderContext|null} [renderContext=null] The render context; nothing runs without one.
   * @returns {void}
   * @carbon
   */
  Execute(destinations = null, _outputs = null, realTime = 0, simTime = 0, rootTimer, renderContext = null)
  {
    if (this._destroyed || !renderContext || !this.scene || !(this.camera || (this.view && this.projection))) return;

    const target = Array.isArray(destinations) ? destinations[0] ?? null : destinations;

    // RENDERING DISABLED (cpp:498-510): camera onto the renderer and the scene
    // update, so simulation keeps running - and nothing else. No target borrow,
    // no clear, no camera update.
    if (!this.enableRendering)
    {
      const displaySize = target ? new TextureSize2D(target.GetWidth(), target.GetHeight()) : new TextureSize2D(); // alloc: Carbon's TextureSize2D local (cpp:505)
      this.ApplyCamera(this.GetMainCamera(this._GetRenderSize(displaySize), IDENTITY_MATRIX, 0));
      this.scene.Update(realTime, simTime);
      this.UpdateGpuParticleSystem(renderContext);
      return;
    }

    // cpp:518: the reflection correction lookup, or black while it is off, as a global for the ships' shaders.
    // Nothing that draws holds it, so the driver that publishes it renews it, as EveSpaceScene.UpdateVariableStore
    // renews the environment maps it publishes.
    const reflectionCorrectionMap = this.reflectionCorrectionEnabled ? this._reflectionCorrectionMap : this._blackReflectionCorrectionMap;
    reflectionCorrectionMap.KeepAlive();
    Tr2VariableStore.globalStore().RegisterVariableInternal("EveSpaceSceneReflectionCorrectionLookupTable", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, reflectionCorrectionMap);

    // The previous frame's camera, for motion vectors (cpp:520-521).
    mat4.copy(this.scene.viewLast, this._viewLast);
    mat4.copy(this.scene.projectionLast, this._projectionLast);

    // Carbon's camera reads gTriDev->AspectRatio() (EveCamera.cpp:507); the
    // destination's is the equivalent here.
    if (this.camera) this.camera.Update(simTime, target ? target.GetWidth() / target.GetHeight() : 1, realTime);

    this._PropagateSettings();

    this._PrepareContext(renderContext);

    // cpp:533 - the white "EmptySSAO" until the SSAO pass replaces it; the main
    // pass samples it when SSAO is off (RenderSSAO, cpp:445-463).
    this._RegisterSSAOMap(EveSpaceSceneRenderDriver.getEmptySSAO(this._gpuResourcePool));

    // THE SCENE RENDERS INTO ITS OWN COLOUR AND DEPTH (cpp:554, RenderView cpp:704), and the
    // post process draws the result into the destination (cpp:595-598).
    // Carbon always has a destination; a null one - which tests use - keeps
    // drawing into whatever is bound, with no post process.
    const offscreen = target ? this._BeginOffscreen(target, renderContext) : null;

    // The main view's camera, built after PropagateSettings, at the size the scene renders at (cpp:549-553).
    const renderSize = offscreen.size;
    const mainCamera = this.GetMainCamera(renderSize, this.GetJitterMatrix(renderSize.width, renderSize.height, renderContext), this.GetMipLodBias());

    // Carbon's pool handles are RAII locals (cpp:554, 704) and release on any
    // exit; the post process owns them once it is called (cpp:597).
    let handedOff = false;

    // The caller's targets are saved for the frame and restored on every exit
    // (cpp:538-545): colour slots 0 and 1, and the depth stencil.
    const esm = renderContext.GetEffectStateManager();

    // REVERSE-Z FOR THE WHOLE FRAME (cpp:535-536): the depth test is inverted
    // and depth clears to 0, and the scene hands shaders the reversed-depth
    // projection. Carbon's post passes (fog, depth of field, god rays) read
    // the depth buffer under that convention.
    esm.SetInvertedDepthTest(true);
    esm.PushRenderTarget__Current(0);
    esm.PushRenderTarget__Current(1);
    esm.PushDepthStencilBuffer__Current();

    // Carbon's driver sets this before rendering (EveSpaceSceneRenderDriver.cpp:547 at trinity 0800cb619, which
    // restores the call the EveSceneView split dropped). Carbon's Tr2Renderer::SetUpscalingContextID static lives on
    // the render context here.
    renderContext.SetUpscalingContextID(this._upscalingContext ? this._upscalingContext.GetID() : INVALID_UPSCALING_CONTEXT_ID);

    // The scene draws its views with this driver's visualize method, and has its own back before the post process
    // (cpp:558-560).
    const prevVisualizeMethod = this.scene.visualizeMethod;
    this.scene.visualizeMethod = this.visualizeMethod;

    try
    {
      // RenderView (cpp:691-698): background has no depth and
      // starts with a target-only clear before executing into scene colour.
      if (offscreen && this.background)
      {
        this._BeginRenderPass(esm, [ offscreen.color.Get() ], null);
        renderContext.Clear({ clearColor: true, color: this.clearColor, depth: 0 });
        this.background.Execute([ offscreen.color.Get() ], [], realTime, simTime, rootTimer, renderContext);
      }

      if (offscreen)
      {
        offscreen.depth = this._TempTexture("depthBuffer", offscreen.size, PixelFormat.PIXEL_FORMAT_D32_FLOAT,
          Tr2GpuUsage.DEPTH_STENCIL | Tr2GpuUsage.SHADER_RESOURCE);
        this._BeginRenderPass(esm, [ offscreen.color.Get() ], offscreen.depth.Get());
      }

      // RenderView (cpp:708): preserve the authored background.
      renderContext.Clear({ clearColor: !this.background, clearDepth: true, color: this.clearColor, depth: 0 });

      // The camera goes to the scene before its update, so the update and LOD follow the main view (cpp:563).
      this.UpdateSceneFrame(mainCamera, realTime, simTime, rootTimer, renderContext);

      // THE SCENE DEPTH IS A GLOBAL, "DepthMap" (RenderView, cpp:715): TAA, the circle of
      // confusion and the fog composite sample it by name. A texture variable
      // holds a provider, not a bare AL texture, so the depth goes in through
      // this driver's reference, as the blitter publishes BlitSource.
      if (offscreen)
      {
        this._depthMapReference.SetTexture(offscreen.depth.Get());
        Tr2VariableStore.globalStore().RegisterVariableInternal("DepthMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._depthMapReference);
      }

      // The shadow globals start empty, with the white fallbacks, as Carbon's default ShadowResources
      // (RenderView, cpp:746); the shadow pass fills them for the main pass only (cpp:771, 778).
      EveSpaceScene.registerWithVariableStore(EveSpaceSceneRenderDriver._noShadowResources, this._gpuResourcePool);

      // THE DISTORTION MAP (RenderView, cpp:773, 780-785): borrowed before the main pass, which
      // draws the DISTORTION batches into it, then applied to the scene colour
      // when the setting is on and anything was drawn.
      if (offscreen) offscreen.distortion = this._GetDistortionMapIfNeeded(offscreen.size);

      this._RenderMainPass(renderContext, offscreen, rootTimer);

      if (offscreen && offscreen.distortion && this.enableDistortion && offscreen.hasDistortion)
      {
        this._ApplyDistortion(offscreen.color.Get(), offscreen.distortion.Get(), renderContext);
      }

      // cpp:786 - SSAOMap is emptied after the main pass.
      this._RegisterSSAOMap(null);

      // RenderView (cpp:800-804): outside the main-pass gate,
      // after its opaque copy and distortion, before normal-map retirement.
      if (offscreen && this.sceneOverlay)
      {
        this.sceneOverlay.Execute([ offscreen.color.Get(), EveSpaceSceneRenderDriver._textureOf(offscreen.velocity) ],
          [], realTime, simTime, rootTimer, renderContext);
      }

      // RenderView (cpp:805-806): the overlay is the last reader.
      this._normalMapReference.SetTexture(null);
      if (offscreen && offscreen.normal)
      {
        this._gpuResourcePool.Free(offscreen.normal);
        offscreen.normal = null;
      }

      // LENS-FLARE OCCLUSION (RenderView, cpp:808-815), after the main pass on the scene
      // target with read-only depth: each lensflare's queries, then the
      // occlusion buffer's Clear/CopyCounters compute - which the god rays
      // read through FlareOcclusionBuffer.
      if (offscreen)
      {
        this._BeginRenderPass(esm, [ offscreen.color.Get() ], offscreen.depth.Get());
        renderContext.SetReadOnlyDepth(true);
        this.scene.RunLensflareOcclusionQueries(offscreen.depth.Get(), renderContext);
        renderContext.SetReadOnlyDepth(false);
      }

      // EndRender's last-frame store, handed back out to this driver (cpp:587-588).
      const endRenderSection = EveSpaceSceneRenderDriver._TimeSection(this._timers.endRender, "EndRender", rootTimer, renderContext);
      this.scene.EndRender(renderContext);
      EveSpaceSceneRenderDriver._TimeSectionStop(this._timers.endRender, endRenderSection, renderContext);
      this.scene.visualizeMethod = prevVisualizeMethod;
      mat4.copy(this._viewLast, this.scene.viewLast);
      mat4.copy(this._projectionLast, this.scene.projectionLast);

      if (offscreen)
      {
        handedOff = true;
        const postProcessSection = EveSpaceSceneRenderDriver._TimeSection(this._timers.postProcess, "PostProcess", rootTimer, renderContext);
        this._PostProcess(target, offscreen, renderContext);
        EveSpaceSceneRenderDriver._TimeSectionStop(this._timers.postProcess, postProcessSection, renderContext);

        // Carbon runs these unconditionally (cpp:599-612); without a destination there is nothing to draw into.
        this._SetCameraToRenderer(renderContext);
        const ui3dSection = EveSpaceSceneRenderDriver._TimeSection(this._timers.ui3d, "Render3dUI", rootTimer, renderContext);
        this.scene.Render3DUI(renderContext);
        EveSpaceSceneRenderDriver._TimeSectionStop(this._timers.ui3d, ui3dSection, renderContext);

        // cpp:605-612: each tools scene updates when it is updateable, then renders.
        for (let i = 0; i < this.toolsScenes.length; i++)
        {
          const toolScene = this.toolsScenes[i];
          const updateable = BeClasses.DynamicCast(toolScene, ITr2Updateable);
          if (updateable !== null) updateable.Update(realTime, simTime);
          toolScene.Render(renderContext);
        }

        // cpp:618-621: the frame statistics, last. Carbon runs them after the frame end's SSAOMap and DepthMap
        // resets, which they do not read.
        if (this.showFPS)
        {
          this.fpsRenderer.Execute(realTime, simTime, renderContext);
        }
      }
    }
    finally
    {
      esm.PopDepthStencilBuffer();
      esm.PopRenderTarget(1);
      esm.PopRenderTarget(0);
      esm.SetInvertedDepthTest(false);

      // Carbon restores the empty SSAO and empties DepthMap at the frame's end
      // (cpp:615-616); the pool reclaims the depth texture after this.
      this._RegisterSSAOMap(EveSpaceSceneRenderDriver.getEmptySSAO(this._gpuResourcePool));
      this._depthMapReference.SetTexture(null);

      // Ours: depth-of-field layers the post process did not consume.
      this.postProcess.ReleaseDepthOfFieldLayers(this._gpuResourcePool);

      // An interrupted scene pass must also drop the opaque-map share.
      if (this._opaqueMapReference.GetTexture()) this._opaqueMapReference.SetTexture(null);

      this._normalMapReference.SetTexture(null);

      // The normal map is a RenderView local in Carbon (cpp:736), never handed
      // to the post process.
      if (offscreen && offscreen.normal)
      {
        this._gpuResourcePool.Free(offscreen.normal);
        offscreen.normal = null;
      }

      // So was the custom stencil before the EveSceneView split (cpp:516, 523 at trinity 2387352d); current
      // Carbon keeps it in the view's targets and publishes it again for the post process (cpp:737, 744, 592-593).
      this._customStencilReference.SetTexture(null);
      if (offscreen && offscreen.customStencil)
      {
        this._gpuResourcePool.Free(offscreen.customStencil);
        offscreen.customStencil = null;
      }

      // So is the distortion map (RenderView, cpp:719, 773).
      if (offscreen && offscreen.distortion)
      {
        this._gpuResourcePool.Free(offscreen.distortion);
        offscreen.distortion = null;
      }

      // So are the shadow resources (RenderView, cpp:746).
      for (const handle of Object.values(offscreen && offscreen.shadows ? offscreen.shadows : {}))
      {
        if (handle.IsValid()) this._gpuResourcePool.Free(handle);
      }

      if (offscreen && !handedOff) this._EndOffscreen(offscreen);
    }
  }

  /**
   * GlobalStore().RegisterVariable( "SSAOMap", texture ): the texture goes in
   * through this driver's reference, and a null is Carbon's typed-null
   * Tr2TextureAL{}. A pool handle is released once its texture is taken, as
   * Carbon's temporary does at the end of the statement.
   *
   * @param {GpuResourceHandle|null} handle The pool handle of the SSAO texture, or null to register an empty texture.
   */
  _RegisterSSAOMap(handle)
  {
    try
    {
      this._ssaoMapReference.SetTexture(handle ? handle.Get() : null);
    }
    finally
    {
      if (handle) this._gpuResourcePool.Free(handle);
    }
    Tr2VariableStore.globalStore().RegisterVariableInternal("SSAOMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._ssaoMapReference);
  }

  /**
   * Carbon's anonymous-namespace GetEmptySSAO (cpp:44-50): a persistent white
   * 1x1 RGBA8, "no occlusion", for frames without an SSAO pass.
   *
   * @implemented
   * @param {Tr2GpuResourcePool} gpuResourcePool The driver's pool.
   * @returns {GpuResourceHandle} The texture.
   */
  static getEmptySSAO(gpuResourcePool)
  {
    return gpuResourcePool.GetPersistentTexture__WidthHeight("EmptySSAO", 1, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM,
      Tr2GpuUsage.SHADER_RESOURCE, WHITE_RGBA8);
  }

  /** EveSpaceScene::ShadowResources with every texture empty (RenderView, cpp:746): the shadow globals outside the main pass (cpp:778). */
  static _noShadowResources = {
    shadowMap: new GpuResourceHandle(),
    cascadedShadowDepth: new GpuResourceHandle(),
    pointLightShadowMap: new GpuResourceHandle(),
    pointLightShadowDepth: new GpuResourceHandle()
  };

  /**
   * Carbon's anonymous-namespace BeginRenderPass: binds the colour
   * attachments through the effect state manager, unbinds the slots after
   * them, binds the depth, and sets the full-screen viewport - which the
   * projection and frustum then read.
   *
   * Carbon: trinity/Eve/EveSpaceSceneRenderDriver.cpp:27-42 (1bcd480b).
   * @adapted Carbon's free helper is a driver method taking the effect state manager directly.
   *
   * @param {Tr2EffectStateManager} esm The context's effect state manager.
   * @param {object[]} colorAttachments Colour targets for slots 0..n-1.
   * @param {object|null} depthAttachment The depth stencil.
   * @returns {void}
   */
  _BeginRenderPass(esm, colorAttachments, depthAttachment)
  {
    let index = 0;
    for (let i = 0; i < colorAttachments.length; i++)
    {
      const colorAttachment = colorAttachments[i];
      esm.SetRenderTarget(index++, colorAttachment);
    }

    // Generously assuming max 4 render targets, as Carbon's comment says.
    const maxRenderTargets = 4;
    for (; index < maxRenderTargets; ++index) esm.SetRenderTarget(index, null);

    esm.SetDepthStencilBuffer(depthAttachment);
    esm.SetFullScreenViewport();
  }

  /**
   * The gather and main pass of one frame: BeginRender's CPU half, the
   * per-frame blocks, and the opaque family's submission.
   *
   * With an off-screen target it also borrows the TAA maps, as Carbon's
   * RenderView does around BeginView and RenderMainPass (cpp:720, 769): the
   * velocity map after BeginRender, the opaque colour copy only when the main
   * pass runs. They land on `offscreen` so the post process receives them and
   * an early exit frees them.
   *
   * @adapted BeginRender's CPU gather is split with the scene, and the
   *   batches drawn here come from the JS batch manager.
   * @param {object} renderContext Recording render context.
   * @param {object|null} offscreen The scene's borrowed targets, if any.
   * @param {Tr2ProfileTimer} rootTimer The root timer its sections are timed under.
   * @returns {void}
   */
  _RenderMainPass(renderContext, offscreen, rootTimer)
  {
    // BeginRender's section (cpp:489-506 at trinity 2387352d): the light manager and the scene's BeginRender.
    const beginRenderSection = EveSpaceSceneRenderDriver._TimeSection(this._timers.beginRender, "BeginRender", rootTimer, renderContext);

    // BeginRender's CPU half, in the order EveSpaceScene's own contract gives.
    // Carbon's BeginFrame and BeginView return for an undisplayed scene
    // (EveSpaceScene.cpp:1349-1352, 1398-1401); the scene-side tail checks it again.
    let map = null;
    let lightManager = null;
    this._mainLightView = null;
    if (this.scene.display)
    {
      // Carbon refreshes directional and source SH data before publishing textures
      // (EveSpaceScene.cpp:1365-1373). This is the CPU sun direction, not the
      // oppositely signed GPU Sun.DirWorld; Carbon supplies unit white here.
      if (this.scene.shLightingManager)
      {
        this.scene.shLightingManager.UpdateWithDirectionalLight(this.scene.sunDirection, [1, 1, 1]);
      }
      // The impact data texture follows the SH refresh.
      if (this.scene.dataTextureMgr) this.scene.dataTextureMgr.SetVariables();


      this.scene.BlendLightingOverrides();
      // Carbon's volumetrics block (BeginFrame, EveSpaceScene.cpp:1380-1385): the fog settings, the scene's variable store, then
      // the fog's Mie environment map.
      this.scene.UpdateFogSettings();
      this.scene.UpdateVariableStore();
      this.scene.volumetricsRenderer.UpdateFogEnvironmentMap(renderContext);

      // The light manager exists only while dynamic lighting is on.
      if (EveSpaceScene.eveSpaceSceneDynamicLighting)
      {
        const instance = Tr2LightManager.getOrCreateInstance(COMPUTE_LIGHT_LISTS_EFFECT_PATH);
        // Carbon PrepareLightManager (EveSpaceSceneRenderDriver.cpp:919-933).
        instance.SetLightingQuality(this.lightingQuality);
        instance.SetReflectionQuality(this.reflectionQuality);
      }
      else
      {
        Tr2LightManager.deleteInstance();
      }
      this.scene.UpdateVisibility(Tr2Renderer.GetInverseViewTransform());

      const renderables = this._renderables;
      renderables.length = 0;
      this.scene.GetRenderables(renderables, renderContext);
      // Carbon GatherBatches (EveSpaceScene.cpp:1563-1575): after gathering the renderables and before their batches,
      // the scene's objects add their sprite and spotlight quads; then the quad renderer's batches join the opaque and
      // additive lists.
      // Adapted: the batches join after the renderables', as CjsBatchManager.Collect clears the lists and gathers the
      // renderables in one call; the opaque and additive lists sort by effect, as Carbon's do (cpp:224-229), and are
      // finalized again below, so the order is the one Carbon's gather gives.
      this.scene.UpdateQuadRenderer(this.scene.updateContext.GetFrustum(), this.scene.objects, renderContext);
      map = this._Collect(renderables, renderContext);
      const quads = Tr2QuadRenderer.Instance();
      quads.GetBatches(TriBatchType.TRIBATCHTYPE_OPAQUE, map.GetAccumulator(TriBatchType.TRIBATCHTYPE_OPAQUE));
      quads.GetBatches(TriBatchType.TRIBATCHTYPE_ADDITIVE, map.GetAccumulator(TriBatchType.TRIBATCHTYPE_ADDITIVE));
      // Carbon GatherBatches (EveSpaceScene.cpp:1569-1575 at trinity 2387352d; current Carbon collects the
      // providers in BeginFrame, cpp:1375, and commits them in GatherBatches, cpp:1578-1586): after the
      // renderables' batches, the instanced mesh manager collects its
      // providers, commits its batches into the primary accumulators and
      // reports its screen sizes; then the batches are finalized.
      // Adapted: CjsBatchManager.Collect already finalized the renderables'
      // batches, so the map is finalized again once the manager has
      // committed (a re-sort, which partitions the same way). Carbon pairs
      // every one of the five types with an accumulator; a type this map
      // does not collect is left out of the pairs, which the manager treats
      // as not asked for.
      this.scene.instancedMeshManager.CollectMeshes(this.scene.componentRegistry);
      const instancedBatches = this._instancedBatches;
      instancedBatches.length = 0;
      for (let i = 0; i < EveSpaceSceneRenderDriver._instancedBatchTypes.length; i++)
      {
        const accumulator = map ? map.GetAccumulator(EveSpaceSceneRenderDriver._instancedBatchTypes[i]) : null;
        if (!accumulator) continue;
        const pair = this._instancedBatchPairs[i];
        pair[1] = accumulator;
        instancedBatches.push(pair);
      }
      this.scene.instancedMeshManager.GetBatches(this.scene.updateContext.GetFrustum(), this.scene.updateContext.GetInvLodFactor(), instancedBatches);
      this.scene.instancedMeshManager.ReportUsedScreenSizes();
      if (map) map.Finalize();
      // Carbon's allObjects is the scene list plus camera parent, not flattened
      // renderables or planets. Dispatch after FinalizeBatches (cpp:1586-1588).
      if (this.scene.shLightingManager)
      {
        this.scene.UpdateShLighting([...this.scene.objects, this.scene.cameraAttachmentParent]);
      }

      // After the gather, the scene's global textures - the nebula and the
      // reflection - go through the variable store (UpdateVariableStore,
      // BeginView, EveSpaceScene.cpp:1426).
      this.scene.UpdateVariableStore();

      // The lights are gathered once, for all views, after the views are set (cpp:571-573).
      this.SetLightViews(renderContext);
      this.scene.GatherDynamicLights(renderContext);

      // Every view with lights binds its own light buffers (RenderView, cpp:682-689).
      lightManager = Tr2LightManager.getInstance();
      if (lightManager) lightManager.BindViewBuffers(this._mainLightView);
    }

    if (offscreen) offscreen.velocity = this._GetVelocityMapIfNeeded(offscreen.size);

    // BeginRender's tail, which lives on the scene (BeginView, EveSpaceScene.cpp:1428-1432):
    // the lensflare pre-render update, then the per-frame fills and their apply,
    // after the gather and lights and BEFORE the batches are drawn. RenderBatches
    // draws immediately - Carbon's shape - so the blocks must be bound here.
    this.scene.BeginRender(this.enableDistortion, renderContext);
    EveSpaceSceneRenderDriver._TimeSectionStop(this._timers.beginRender, beginRenderSection, renderContext);

    // The reflection probe's cube faces, right after BeginRender (cpp:575-579). Lens flares go into them at ULTRA
    // quality (cpp:846).
    const lensflares = EveSpaceScene.lensflaresInReflections && this.reflectionQuality === ReflectionQuality.ULTRA;
    const reflectionsSection = EveSpaceSceneRenderDriver._TimeSection(this._timers.reflections, "RenderReflections", rootTimer, renderContext);
    this.scene.RenderReflectionPass(this._gpuResourcePool, renderContext, this._renderer, lensflares, this._mainLightView);
    EveSpaceSceneRenderDriver._TimeSectionStop(this._timers.reflections, reflectionsSection, renderContext);

    // THE BACKGROUND PASS (RenderView, cpp:723-733): the nebula and the rest of the
    // background, into the scene colour before the depth pass, with the
    // velocity map in slot 1 when there is one. Background distortion is
    // applied at once, and the depth buffer rebound.
    if (offscreen)
    {
      const backgroundSection = EveSpaceSceneRenderDriver._TimeSection(this._timers.background, "BackgroundPass", rootTimer, renderContext);
      const hasBackgroundDistortionBatches = this.scene.RenderBackgroundPass(offscreen.depth.Get(), EveSpaceSceneRenderDriver._textureOf(offscreen.distortion), EveSpaceSceneRenderDriver._textureOf(offscreen.velocity), renderContext);
      EveSpaceSceneRenderDriver._TimeSectionStop(this._timers.background, backgroundSection, renderContext);
      if (this.enableDistortion && hasBackgroundDistortionBatches && offscreen.distortion)
      {
        this._ApplyDistortion(offscreen.color.Get(), offscreen.distortion.Get(), renderContext);
        renderContext.GetEffectStateManager().SetDepthStencilBuffer(offscreen.depth.Get());
      }
    }

    // THE DEPTH PASS (RenderView, cpp:736-741): depth and, when AO or a forced map wants
    // it, the normal map, plus the custom stencil when its format is set,
    // before shadows and SSAO read them. The depth buffer stays bound; the
    // scene colour is back in slot 0 afterwards.
    if (offscreen && map)
    {
      offscreen.normal = this._GetNormalMapIfNeeded(offscreen.size);
      offscreen.customStencil = this._GetCustomStencilMapIfNeeded(offscreen.size);
      const depthPassSection = EveSpaceSceneRenderDriver._TimeSection(this._timers.depthPass, "DepthPass", rootTimer, renderContext);
      this.scene.RenderDepthPass(offscreen.depth.Get(), EveSpaceSceneRenderDriver._textureOf(offscreen.normal), EveSpaceSceneRenderDriver._textureOf(offscreen.customStencil), renderContext, this.depthPassTechnique, map);
      EveSpaceSceneRenderDriver._TimeSectionStop(this._timers.depthPass, depthPassSection, renderContext);
    }

    this._normalMapReference.SetTexture(offscreen ? EveSpaceSceneRenderDriver._textureOf(offscreen.normal) : null);
    Tr2VariableStore.globalStore().RegisterVariableInternal("SpaceSceneNormalMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._normalMapReference);

    // cpp:538-539 at trinity 2387352d: the custom stencil is a global until Execute returns, when
    // Carbon's ON_BLOCK_EXIT empties it (Execute's finally, here).
    this._customStencilReference.SetTexture(offscreen ? EveSpaceSceneRenderDriver._textureOf(offscreen.customStencil) : null);
    Tr2VariableStore.globalStore().RegisterVariableInternal("SpaceSceneCustomStencil", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._customStencilReference);

    // Carbon gates the main pass on the scene's display flag AND this switch
    // (RenderView, cpp:747).
    if (!this.mainPassRenderingEnabled || this.scene.display === false)
    {
      // RenderView (cpp:788-799): TAA may still need a colour
      // copy when the main pass is skipped. It precedes the scene overlay.
      if (offscreen)
      {
        offscreen.opaque = this._GetOpaqueColorMapIfNeeded(offscreen.size, map ? map.GetAccumulator(TriBatchType.TRIBATCHTYPE_OPAQUE) : null);
        if (offscreen.opaque)
        {
          renderContext.RenderPassHint(COLOR_DONT_CARE_STORE, null);
          const esm = renderContext.GetEffectStateManager();
          this._BeginRenderPass(esm, [ offscreen.opaque.Get() ], null);
          esm.ApplyStandardStates(RenderingMode.RM_FULLSCREEN);
          Tr2Renderer.drawTexture(renderContext, offscreen.color.Get());
        }
      }
      return false;
    }

    // SHADOWS (RenderView, cpp:748-752), after the depth pass: the cascaded shadow map and
    // its screen-space factor, held until the frame ends.
    if (offscreen)
    {
      const shadowsSection = EveSpaceSceneRenderDriver._TimeSection(this._timers.shadows, "Shadows", rootTimer, renderContext);
      offscreen.shadows = this.scene.RenderShadows(offscreen.depth.Get(), EveSpaceSceneRenderDriver._textureOf(offscreen.normal), this._gpuResourcePool, this._mainLightView, renderContext, this._renderer);
      EveSpaceSceneRenderDriver._TimeSectionStop(this._timers.shadows, shadowsSection, renderContext);
    }

    // SSAO (RenderView, cpp:753-757), after the shadows and before the main pass samples
    // SSAOMap.
    if (offscreen)
    {
      const ssaoSection = EveSpaceSceneRenderDriver._TimeSection(this._timers.ssao, "SSAO", rootTimer, renderContext);
      const ssao = this._RenderSSAO(offscreen.depth.Get(), EveSpaceSceneRenderDriver._textureOf(offscreen.normal), renderContext);
      EveSpaceSceneRenderDriver._TimeSectionStop(this._timers.ssao, ssaoSection, renderContext);
      this._RegisterSSAOMap(ssao);
    }

    // The light lists, against this frame's depth read-only (RenderView, cpp:759-767).
    if (offscreen && lightManager)
    {
      GPU_REGION(renderContext, "Lighting");
      // TRINITY_STATS_SCOPED_TIME (cpp:763).
      const zone = TelemetryZone.begin(TrinityTelemetryCategory(), updateDynamicLightLists.GetName());
      const stopwatchStart = CcpStatisticsStopwatch.begin();
      renderContext.SetReadOnlyDepth(true);
      lightManager.UpdateLists(this._mainLightView, offscreen.depth.Get(), renderContext);
      renderContext.SetReadOnlyDepth(false);
      CcpStatisticsStopwatch.end(updateDynamicLightLists, stopwatchStart);
      TelemetryZone.end(zone);
      GPU_REGION_END(renderContext);
    }

    const subsurfaceBatches = this._GetSubsurfaceBatches(map);
    if (offscreen) offscreen.opaque = this._GetOpaqueColorMapIfNeeded(offscreen.size, subsurfaceBatches);

    // cpp:771 - the shadow pass's textures as globals, for the main pass.
    if (offscreen && offscreen.shadows) EveSpaceScene.registerWithVariableStore(offscreen.shadows, this._gpuResourcePool);

    const velocity = offscreen ? EveSpaceSceneRenderDriver._textureOf(offscreen.velocity) : null;
    const opaque = offscreen ? EveSpaceSceneRenderDriver._textureOf(offscreen.opaque) : null;
    const esm = renderContext.GetEffectStateManager();

    // The main pass's section (cpp:569-572 at trinity 2387352d), around EveSpaceScene::RenderMainPass.
    const mainPassSection = EveSpaceSceneRenderDriver._TimeSection(this._timers.mainPass, "MainPass", rootTimer, renderContext);

    // EveSpaceScene::RenderMainPass's managed-rendering span (cpp:2649, :2739),
    // around the whole main pass as Carbon's is.
    const renderMainPassZone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::RenderMainPass");
    esm.BeginManagedRendering();
    try
    {
      // The colour pass holds the depth read-only throughout (cpp:2658, :2737): the depth pass wrote it.
      renderContext.SetReadOnlyDepth(true);

      GPU_REGION(renderContext, "Color Pass");

      // THE VELOCITY SCOPE (EveSpaceScene.cpp:2666-2682): the velocity map is
      // colour slot 1 for the opaque family, cleared by the pass hint to (0, 0)
      // unless the background pass already wrote it this frame
      // (m_velocityMapDirty), in which case it loads; slot 0 and depth load and
      // store. Carbon's extra ClearRenderTargetIfNoBatches (cpp:2668-2671) is
      // for platforms that drop the hint's clear when nothing is drawn; ours
      // always honours the hint, so it is not ported. Shaders that do not write
      // SV_Target1 leave it alone (the AL masks the target off).
      //
      // Without velocity Carbon hints the colour LOAD/STORE and the depth
      // LOAD/DONT_CARE (cpp:2680); that hint is not ported, because this frame's
      // post process still reads the depth the pass would discard.
      GPU_REGION(renderContext, "Opaque");
      if (velocity)
      {
        esm.PushRenderTarget__TextureAL(velocity, 1);
        try
        {
          renderContext.RenderPassHint(COLOR_LOAD_STORE, this.scene._velocityMapDirty ? COLOR_LOAD_STORE : COLOR_CLEAR_STORE, DEPTH_LOAD_STORE);
          this.scene.RenderOpaqueBatches(map.accumulators, renderContext);
          this.scene._velocityMapDirty = true;
        }
        finally
        {
          esm.PopRenderTarget(1);
        }
      }
      else
      {
        this.scene.RenderOpaqueBatches(map.accumulators, renderContext);
      }
      GPU_REGION_END(renderContext);

      // THE OPAQUE COLOUR COPY (EveSpaceScene.cpp:2686-2697): the scene colour
      // after the opaque family, which TAA reads as CurrentFrameOpaque and
      // transparent shaders read as the global EveSpaceSceneOpaqueMap.
      if (opaque)
      {
        renderContext.RenderPassHint(COLOR_DONT_CARE_STORE, null);
        esm.PushDepthStencilBuffer__TextureAL(null);
        esm.PushRenderTarget__TextureAL(opaque);
        try
        {
          esm.ApplyStandardStates(RenderingMode.RM_FULLSCREEN);
          Tr2Renderer.drawTexture(renderContext, offscreen.color.Get());
        }
        finally
        {
          esm.PopRenderTarget();
          esm.PopDepthStencilBuffer();
        }

        this._opaqueMapReference.SetTexture(opaque);
        Tr2VariableStore.globalStore().RegisterVariableInternal("EveSpaceSceneOpaqueMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._opaqueMapReference);
      }

      // EveSpaceScene.cpp:2699-2702: the screen-space subsurface scattering. This is the normal view, whose
      // subsurfaceScattering is on (EveSceneView.cpp:36); the reflection pass, whose view turns it off (:55), does not
      // come here. Without gathered batches Carbon's primary batches are empty and the pass returns at once.
      if (offscreen && subsurfaceBatches)
      {
        const scattering = this.scene.subSurfaceScattering;
        if (this.subSurfaceScatteringMode === SubSurfaceScatteringMode.TR2SSSSS)
        {
          scattering.SetupScreenSpaceSubSurfaceScattering(renderContext, subsurfaceBatches, offscreen.color.Get(), opaque, offscreen.depth.Get(), this._gpuResourcePool);
        }
        else
        {
          // Ours: the other two options, our skin scatter filter or none, at the scene Tr2SSSSS's strength.
          this.skinScatter.filter = this.subSurfaceScatteringMode === SubSurfaceScatteringMode.SKIN_SCATTER;
          vec4.copy(this.skinScatter.subSurfaceFrontScatterColor, scattering.subSurfaceFrontScatterColor);
          this.skinScatter.SetupScreenSpaceSubSurfaceScattering(renderContext, subsurfaceBatches, offscreen.color.Get(), opaque, offscreen.depth.Get(), this._gpuResourcePool);
        }
        subsurfaceBatches.Clear();
      }

      // EveSpaceScene.cpp:2704-2735: cloud composition precedes transparency;
      // both sampled volumes stay alive through distortion and GPU particles.
      Tr2Renderer.SetProjectionTransform(this.scene.jitteredProjection);
      this.scene.PopulateAndApplyPerFrameData(renderContext);
      const volumes = offscreen ? this.scene.RenderVolumetrics(offscreen.depth.Get(), this._mainLightView, this._gpuResourcePool, renderContext) : null;
      const store = Tr2VariableStore.globalStore();
      if (volumes)
      {
        store.RegisterVariable__TextureAL("EveSceneFroxelFogMap", volumes[0].Get());
        store.RegisterVariable__TextureAL("EveSceneFogVolumeMap", volumes[1].Get());
      }
      try
      {
        // EveSpaceScene.cpp:2722: the transparent then the additive batches. Ours: with depth of field running
        // and the postprocessDofTransparentDepth setting on, they draw as separate depth-of-field layers instead.
        if (this._DepthOfFieldLayersWanted(offscreen)) this._RenderDepthOfFieldLayers(map, offscreen, renderContext);
        else this.scene.RenderTransparentBatches(map.accumulators, renderContext);

        // THE DISTORTION BATCHES (EveSpaceScene.cpp:2723-2726), into the distortion map.
        if (offscreen && offscreen.distortion && map)
        {
          offscreen.hasDistortion = this.scene.RenderDistortionBatches(map.accumulators, offscreen.distortion.Get(), offscreen.depth.Get(), renderContext);
        }

        // THE GPU PARTICLES (EveSpaceScene.cpp:2728-2732), after the transparent
        // and distortion batches.
        const gpuParticleSystem = this.scene.GetGpuParticleSystem();
        if (gpuParticleSystem) gpuParticleSystem.Render(renderContext);
      }
      finally
      {
        if (volumes)
        {
          store.RegisterVariable__TextureAL("EveSceneFroxelFogMap", new Tr2TextureAL());
          store.RegisterVariable__TextureAL("EveSceneFogVolumeMap", new Tr2TextureAL());
          // Native handle destruction ignores an empty return (Tr2GpuResourcePool.h:180-187).
          for (let i = 0; i < volumes.length; i++)
          {
            const volume = volumes[i];
            if (volume.IsValid()) this._gpuResourcePool.Free(volume);
          }
        }
      }

    }
    finally
    {
      renderContext.SetReadOnlyDepth(false);
      esm.EndManagedRendering();
      GPU_REGION_END(renderContext);
      TelemetryZone.end(renderMainPassZone);
    }
    EveSpaceSceneRenderDriver._TimeSectionStop(this._timers.mainPass, mainPassSection, renderContext);

    // cpp:778 - the shadow globals are emptied after the main pass.
    if (offscreen && offscreen.shadows) EveSpaceScene.registerWithVariableStore(EveSpaceSceneRenderDriver._noShadowResources, this._gpuResourcePool);
  }

  /**
   * Carbon: EveSpaceSceneRenderDriver::PropagateSettings (trinity/trinity/Eve/EveSpaceSceneRenderDriver.cpp:220-327)
   * Applies anti-aliasing, shadow, ambient occlusion, post and volumetric quality, and sets the reflection quality
   * from eveReflectionSetting.
   * Debug visualizations force LOW post quality; normal rendering uses the setting.
   *
   * @adapted Ray-traced shadow propagation remains unavailable; raster shadows
   *   and post quality follow Carbon's settings.
   *
   * @returns {void}
   * @carbon
   */
  _PropagateSettings()
  {
    const postprocess = this.scene.postprocess;

    if (postprocess)
    {
      if (this.antiAliasingQuality === AntiAliasingQuality.Disabled)
      {
        postprocess.SetTaa(null);
      }
      else
      {
        if (!postprocess.GetTaaIfAvailable()) postprocess.SetTaa(new Tr2PPTaaEffect());

        postprocess.GetTaaIfAvailable().quality = this.antiAliasingQuality;
      }
    }

    // Shadow quality (cpp:233-255): the cascaded shadow map exists at LOW and
    // HIGH. Carbon's raytracing manager is not ported, so RAYTRACED has none.
    if (this.shadowQuality === ShadowQuality.SHADOW_DISABLED || this.shadowQuality === ShadowQuality.SHADOW_RAYTRACED)
    {
      this.scene.cascadedShadowMap = null;
    }
    else if (!this.scene.cascadedShadowMap)
    {
      this.scene.cascadedShadowMap = new Tr2ShadowMap();
    }

    this.scene.shadowQualitySetting = this.shadowQuality;

    if (this.SSAO)
    {
      if (this.aoQuality === AmbientOcclusionQuality.Disabled)
      {
        this.SSAO.Enable(false);
      }
      else
      {
        this.SSAO.Enable(true);

        switch (this.aoQuality)
        {
          case AmbientOcclusionQuality.Low:
            this.SSAO.SetQuality(SSAOQuality.LOW, true);
            break;
          case AmbientOcclusionQuality.Medium:
            this.SSAO.SetQuality(SSAOQuality.MEDIUM, false);
            break;
          default:
            this.SSAO.SetQuality(SSAOQuality.HIGHEST, false);
            break;
        }
      }
    }

    this.postProcess.SetPostProcessingQuality(this.visualizeMethod !== EveVisualizeMethod.VM_NONE
      ? Quality.LOW : this.postProcessingQuality);

    if (this.scene.volumetricsRenderer) this.scene.volumetricsRenderer.SetQuality(this.volumetricQuality);

    // The reflection quality is set from g_eveReflectionMode, the eveReflectionSetting setting (cpp:303-325); a value
    // outside the switch leaves it as it was.
    switch (blue.settings.eveReflectionSetting)
    {
      case ReflectionSetting.REFLECTION_SETTING_OFF:
        this.reflectionQuality = ReflectionQuality.OFF;
        break;
      case ReflectionSetting.REFLECTION_SETTING_LOW:
        this.reflectionQuality = ReflectionQuality.LOW;
        break;
      case ReflectionSetting.REFLECTION_SETTING_MEDIUM:
        this.reflectionQuality = ReflectionQuality.MEDIUM;
        break;
      case ReflectionSetting.REFLECTION_SETTING_HIGH:
        this.reflectionQuality = ReflectionQuality.HIGH;
        break;
      case ReflectionSetting.REFLECTION_SETTING_ULTRA:
        this.reflectionQuality = ReflectionQuality.ULTRA;
        break;
      default:
        break;
    }
  }

  /**
   * Carbon's private RenderSSAO (cpp:360-382): the SSAO filtered from the
   * depth and normal maps with depth bound read-only, or the empty SSAO when
   * there is none.
   *
   * Adapted: Carbon asks the primary render context for the upscaling info
   * (cpp:367); this runtime has one context per frame, so its AL answers.
   *
   * @param {object} depthMap The scene depth.
   * @param {object|null} normalMap The depth pass's normal map.
   * @param {object} renderContext The frame's context.
   * @returns {GpuResourceHandle} The SSAO texture.
   * @carbon
   */
  _RenderSSAO(depthMap, normalMap, renderContext)
  {
    let ssao = new GpuResourceHandle();

    if (this.scene.display && this.SSAO)
    {
      renderContext.SetReadOnlyDepth(true);

      const scenePostProcess = this.scene.postprocess;
      const temporal = this._upscalingInfo.temporal || (scenePostProcess !== null && scenePostProcess.GetTaaIfAvailable() !== null);

      ssao = this.SSAO.Filter(depthMap, normalMap, this._gpuResourcePool, renderContext, temporal);
      renderContext.SetReadOnlyDepth(false);
    }

    return ssao.IsValid() ? ssao : EveSpaceSceneRenderDriver.getEmptySSAO(this._gpuResourcePool);
  }

  /**
   * Carbon's GetNormalMapIfNeeded (cpp:672-685): an R10G10B10A2_UNORM map
   * when ambient occlusion or ray-traced shadows want normals, on any shader
   * model but the lowest, or when forced.
   *
   * Adapted: Carbon also allocates it for a named render-job output; none
   * exists here.
   *
   * @param {{width: number, height: number}} size The render size.
   * @returns {GpuResourceHandle|null} The map, or null.
   * @carbon
   */
  _GetNormalMapIfNeeded(size)
  {
    const wanted = (this.aoQuality !== AmbientOcclusionQuality.Disabled || this.shadowQuality === ShadowQuality.SHADOW_RAYTRACED)
      && Tr2Renderer.GetShaderModel() !== TR2SHADERMODEL.TR2SM_3_0_LO;

    if (!wanted && !this.forceNormalMap) return null;

    return this._TempTexture("normalMap", size, PixelFormat.PIXEL_FORMAT_R10G10B10A2_UNORM);
  }

  /**
   * Carbon's GetVelocityMapIfNeeded (cpp:653-670): an R16G16_FLOAT map while
   * anti-aliasing is on, under a temporal upscaler, or when forced.
   *
   * @adapted Carbon reads the upscaling info from the main-thread render
   *   context's AL, as here; it also allocates the map for a named render-job
   *   output, which does not exist here.
   * @param {{width: number, height: number}} size The render size.
   * @returns {GpuResourceHandle|null} The map, or null.
   * @carbon
   */
  _GetVelocityMapIfNeeded(size)
  {
    const upscalingInfo = this._upscalingInfo;
    const needsVelocityMap = this.antiAliasingQuality !== AntiAliasingQuality.Disabled || (upscalingInfo.technique !== UpscalingTechnique.NONE && upscalingInfo.temporal);

    if (!needsVelocityMap && !this.forceVelocityMap) return null;

    return this._TempTexture("velocityMap", size, PixelFormat.PIXEL_FORMAT_R16G16_FLOAT);
  }

  /**
   * Carbon's GetCustomStencilMapIfNeeded (cpp:687-700): a target in
   * customStencilFormat whenever that format is not PIXEL_FORMAT_UNKNOWN.
   *
   * @adapted Carbon also allocates it for a named "CustomStencilMap"
   *   render-job output; none exists here. That Carbon branch requests the
   *   target even when customStencilFormat is PIXEL_FORMAT_UNKNOWN
   *   (cpp:690-692, CE-186).
   * @param {{width: number, height: number}} size The render size.
   * @returns {GpuResourceHandle|null} The map, or null.
   * @carbon
   */
  _GetCustomStencilMapIfNeeded(size)
  {
    if (this.customStencilFormat === PixelFormat.PIXEL_FORMAT_UNKNOWN) return null;

    return this._TempTexture("customStencil", size, this.customStencilFormat);
  }

  /**
   * The batches the screen-space subsurface scattering takes: the opaque list's, then the decal list's, in a scratch
   * accumulator holding those same batches, or null with no batch map.
   *
   * @adapted Carbon's scene hands Tr2SSSSS its opaque list alone (EveSpaceScene.cpp:2701), and its driver asks only
   *   that list whether SSSSS needs the opaque copy (EveSpaceSceneRenderDriver.cpp:1021-1024). The decal list joins
   *   them, so skin authored in the decal list, a character's head, scatters and takes its specular back, as every
   *   list's skin lights itself under the shipped single-pass skin effects in the interior. Only the skin effects have
   *   an SSSSS technique, so nothing else draws in the pass.
   * @param {TriRenderBatchMap|null} map The frame's batch map.
   * @returns {TriRenderBatchAccumulator|null} The scratch accumulator, or null.
   */
  _GetSubsurfaceBatches(map)
  {
    if (!map) return null;

    const subsurface = this._subsurfaceBatches;
    subsurface.Clear();
    const batches = subsurface.GetBatches(), gdprBatches = subsurface.GetGdprBatches();
    for (let i = 0; i < SUBSURFACE_BATCH_TYPES.length; i++)
    {
      const accumulator = map.GetAccumulator(SUBSURFACE_BATCH_TYPES[i]);
      if (accumulator === null) continue;
      const sourceBatches = accumulator.GetBatches(), sourceGdprBatches = accumulator.GetGdprBatches();
      for (let j = 0; j < sourceBatches.length; j++) batches.push(sourceBatches[j]);
      for (let j = 0; j < sourceGdprBatches.length; j++) gdprBatches.push(sourceGdprBatches[j]);
    }
    return subsurface;
  }

  /**
   * Carbon's GetOpaqueColorMapIfNeeded (cpp:702-723): a copy of the scene
   * colour under an upscaling context, at anti-aliasing Medium and above,
   * when forced, or when the opaque batches hold an SSSSS technique.
   *
   * @adapted v7.0.1's shape (cpp:702-723), as the rest of this driver: HEAD (a0d47196, cpp:1009-1035) has the same branches behind the scene-view split's feature-set gate, which is unported.
   *   Carbon also allocates it for a named output, which does not exist
   *   here. Carbon's named-output branch looks up "OpaqueColorMap" (cpp:704), a
   *   name Validate never accepts (cpp:346-355), so it cannot fire (CE-185).
   * @param {{width: number, height: number}} size The render size.
   * @param {object|null} opaqueBatches The batches SSSSS takes (`_GetSubsurfaceBatches`), or the opaque accumulator
   *   when the main pass is skipped; null when nothing was gathered.
   * @returns {GpuResourceHandle|null} The copy, or null.
   * @carbon
   */
  _GetOpaqueColorMapIfNeeded(size, opaqueBatches)
  {
    let needsOpaqueBackBuffer = this._upscalingContext !== null || this.antiAliasingQuality >= AntiAliasingQuality.Medium || this.forceOpaqueBuffer;
    if (!needsOpaqueBackBuffer && opaqueBatches)
    {
      // If there are SSSSS batches, we need an opaque back buffer
      needsOpaqueBackBuffer = Tr2RenderContextBase.TechniqueInBatch(opaqueBatches.GetGdprBatches(), "SSSSS") || Tr2RenderContextBase.TechniqueInBatch(opaqueBatches.GetBatches(), "SSSSS");
    }

    if (!needsOpaqueBackBuffer) return null;

    return this._TempTexture("opaqueBackBuffer", size, this.internalPixelFormat);
  }

  /**
   * Carbon's GetDistortionMapIfNeeded (cpp:644-651): a B8G8R8A8_UNORM target
   * while distortion is enabled.
   *
   * @param {{width: number, height: number}} size The render size.
   * @returns {GpuResourceHandle|null} The map, or null.
   * @carbon
   */
  _GetDistortionMapIfNeeded(size)
  {
    if (!this.enableDistortion) return null;

    return this._TempTexture("distortionMap", size, PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM);
  }

  /**
   * Carbon's ApplyDistortion (cpp:58-70): copies the destination, then draws
   * Distortion.fx over it full screen, reading the copy as BlitCurrent at the
   * offsets the distortion map holds (TexDistortion).
   *
   * @param {object} destination The scene colour.
   * @param {object} distortion The distortion map.
   * @param {object} renderContext The frame's context.
   * @returns {void}
   */
  _ApplyDistortion(destination, distortion, renderContext)
  {
    const effect = this.distortionEffect;
    const backBufferCopy = this._gpuResourcePool.GetTempTexture__WidthHeight("backBufferCopy", destination.GetWidth(),
      destination.GetHeight(), this.internalPixelFormat, Tr2GpuUsage.COPY_DESTINATION | Tr2GpuUsage.SHADER_RESOURCE);

    try
    {
      backBufferCopy.Get().CopySubresourceRegion(new Tr2TextureSubresource(), destination, new Tr2TextureSubresource(), renderContext);

      const esm = renderContext.GetEffectStateManager();
      this._BeginRenderPass(esm, [ destination ], null);
      esm.ApplyStandardStates(RenderingMode.RM_FULLSCREEN);
      effect.SetParameter__TextureAL("BlitCurrent", backBufferCopy.Get());
      effect.SetParameter__TextureAL("TexDistortion", distortion);
      Tr2Renderer.drawFullScreenWithShader(renderContext, effect);
      effect.SetParameter__TextureAL("BlitCurrent", null);
      effect.SetParameter__TextureAL("TexDistortion", null);
    }
    finally
    {
      this._gpuResourcePool.Free(backBufferCopy);
    }
  }

  /**
   * A render-target pool texture of the scene's size.
   *
   * @param {string} name The pool name of the texture.
   * @param {TextureSize2D} size The texture size.
   * @param {number} format The pixel format.
   * @param {number} [gpuUsage=RENDER_TARGET|SHADER_RESOURCE] The Tr2GpuUsage bits.
   * @returns {GpuResourceHandle} The pool handle of the texture.
   */
  _TempTexture(name, size, format, gpuUsage = Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE)
  {
    return this._gpuResourcePool.GetTempTexture__Size(name, size, format, gpuUsage);
  }

  /**
   * Binds the pool and prepares the renderer against the frame's context, once
   * per context. Carbon's pool and renderer are device resources, ready before
   * any frame; ours are handed the context here instead.
   *
   * @param {Tr2RenderContext} renderContext The frame's render context.
   */
  _PrepareContext(renderContext)
  {
    if (this._preparedContext === renderContext) return;

    this._gpuResourcePool.SetRenderContext(renderContext);
    Tr2Renderer.prepareDeviceResources();
    this._preparedContext = renderContext;
  }

  /**
   * Borrows scene colour (cpp:461) at the render size (cpp:439-440); Execute
   * borrows depth after the background node (cpp:471). Adapted: JS groups
   * the native local pool handles in one frame record for explicit cleanup
   * instead of C++ RAII.
   *
   * @param {Tr2TextureAL} target The destination, whose size sets the render size.
   * @param {Tr2RenderContext} renderContext The frame's render context.
   * @returns {object} The frame record holding the size, the colour handle and empty slots for the other targets.
   */
  _BeginOffscreen(target, renderContext)
  {
    const pool = this._gpuResourcePool;

    this._PrepareContext(renderContext);

    const size = this._GetRenderSize(new TextureSize2D(target.GetWidth(), target.GetHeight()));
    const texture = (name, format, gpuUsage) => pool.GetTempTexture__Size(name, size, format, gpuUsage);

    return {
      size,
      color: texture("customBackBuffer", this.internalPixelFormat, Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE),
      depth: null,
      // Borrowed by the main pass when TAA needs them (_RenderMainPass).
      velocity: null,
      opaque: null,
      // Borrowed for the depth pass when AO needs it; the driver's to free.
      normal: null,
      // Borrowed for the depth pass when customStencilFormat is set; the driver's to free.
      customStencil: null,
      // The shadow pass's ShadowResources; the driver's to free.
      shadows: null,
      // The distortion map and whether the main pass drew into it.
      distortion: null,
      hasDistortion: false
    };
  }

  /**
   * Returns the scene's targets when the frame ends without a post process.
   *
   * @param {object} offscreen The frame record from _BeginOffscreen; its colour, depth, velocity and opaque handles are freed.
   */
  _EndOffscreen(offscreen)
  {
    for (const handle of [ offscreen.color, offscreen.depth, offscreen.velocity, offscreen.opaque ])
    {
      if (handle) this._gpuResourcePool.Free(handle);
    }
  }

  /**
   * Binds the destination and runs the post process into it (cpp:602-609).
   * Execute owns and frees both handles, as Carbon moves them into it.
   *
   * @param {Tr2TextureAL} target The destination.
   * @param {object} offscreen The frame record whose colour, depth, velocity and opaque targets feed the post process.
   * @param {Tr2RenderContext} renderContext The frame's render context.
   */
  _PostProcess(target, offscreen, renderContext)
  {
    const esm = renderContext.GetEffectStateManager();

    esm.SetRenderTarget(0, target);
    esm.SetDepthStencilBuffer(null);

    // Carbon clears this global before post-processing (cpp:604). Leaving
    // the provider populated retains the opaque copy after AA is disabled.
    this._opaqueMapReference.SetTexture(null);
    Tr2VariableStore.globalStore().RegisterVariableInternal("EveSpaceSceneOpaqueMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._opaqueMapReference);

    this.postProcess.Execute(target, offscreen.color, offscreen.depth, offscreen.velocity, offscreen.opaque, this.scene, this._upscalingContext, this._gpuResourcePool, renderContext, this._renderer);
  }

  /**
   * Collects one frame's batches.
   *
   * @param {Array<object>} renderables Pre-culled renderables.
   * @param {object} renderContext Recording render context.
   * @returns {object} The batch map.
   */
  _Collect(renderables, renderContext)
  {
    this._batchManager.Collect(renderables, undefined, renderContext);

    return this._batchManager.GetBatchMap();
  }

  /**
   * Each depth-of-field layer, in drawing order: its batch type, standard
   * mode, coverage-discard mode, and whether it needs a transmittance mask.
   * The transparent layer's authored SRCALPHA / INVSRCALPHA onto transparent
   * black is premultiplied colour, and its mask carries the coverage the
   * bokeh would lose; the additive layer is its own coverage (ccpwgl
   * 89973207, Tw2DofLayerRenderer.RenderLayers).
   */
  static _depthOfFieldLayers = Object.freeze([
    [ TriBatchType.TRIBATCHTYPE_TRANSPARENT, RenderingMode.RM_ALPHA, 1, true ],
    [ TriBatchType.TRIBATCHTYPE_ADDITIVE, RenderingMode.RM_ALPHA_ADDITIVE, 2, false ]
  ]);

  /**
   * Whether this frame draws the transparent family as depth-of-field layers:
   * an off-screen target, and a depth of field the post process will run
   * (its merged effect available at the renderer's quality), with the
   * `postprocessDofTransparentDepth` setting on.
   *
   * The gate leaves transparent and additive batches in the ordinary scene pass
   * when separate coverage depth is disabled.
   *
   * @param {object|null} offscreen The frame's off-screen targets.
   * @returns {boolean} Whether to draw layers.
   */
  _DepthOfFieldLayersWanted(offscreen)
  {
    if (!offscreen) return false;
    const postProcess = this.scene.GetPostProcess();
    const depthOfField = postProcess ? postProcess.GetDepthOfFieldIfAvailable(this.postProcess.GetPostProcessingQuality()) : null;
    return depthOfField !== null && Tr2PPDepthOfFieldEffect.postprocessDofTransparentDepth;
  }

  /**
   * Draws the transparent and additive accumulators as depth-of-field layers
   * instead of into the scene colour, and hands them to the post process.
   * Each layer is a colour target cleared to transparent black over a copy of
   * the opaque depth: the batches draw their colour with the depth read-only,
   * then again depth-only through the coverage discard, so the layer's depth
   * is its nearest visible surface (ccpwgl 89973207, Tw2DofLayerRenderer and
   * Tw2DofDepthRenderer.DrawBatch).
   *
   * The separate depth lets defocus use the visible layer surface instead of the opaque background.
   *
   * @param {object|null} map The batch map `_Collect` produced.
   * @param {object} offscreen The frame's off-screen targets.
   * @param {object} renderContext Recording render context.
   * @returns {void}
   */
  _RenderDepthOfFieldLayers(map, offscreen, renderContext)
  {
    const esm = renderContext.GetEffectStateManager();
    const layers = [];

    for (const [ batchType, renderingMode, discard, masked ] of EveSpaceSceneRenderDriver._depthOfFieldLayers)
    {
      const accumulator = map.GetAccumulator(batchType);
      if (!accumulator || accumulator.GetBatchCount() === 0) continue;

      const colour = this._TempTexture("DoF layer colour", offscreen.size, offscreen.color.Get().GetFormat());
      const depth = this._TempTexture("DoF layer depth", offscreen.size, PixelFormat.PIXEL_FORMAT_D32_FLOAT,
        Tr2GpuUsage.DEPTH_STENCIL | Tr2GpuUsage.SHADER_RESOURCE);
      const mask = masked ? this._TempTexture("DoF layer mask", offscreen.size, offscreen.color.Get().GetFormat()) : null;
      layers.push({ colour, depth, mask });
      depth.Get().CopySubresourceRegion(Tr2TextureSubresource.create__MipLevel(0), offscreen.depth.Get(), Tr2TextureSubresource.create__MipLevel(0), renderContext);

      esm.PushRenderTarget__TextureAL(colour.Get());
      esm.PushDepthStencilBuffer__TextureAL(depth.Get());
      try
      {
        renderContext.Clear({ clearColor: true, color: [ 0, 0, 0, 0 ] });

        // Colour, testing the opaque depth without writing it, as the colour pass holds it.
        esm.ApplyStandardStates(renderingMode);
        renderContext.RenderBatches(accumulator);

        // The transmittance mask: white times one minus each alpha.
        if (mask)
        {
          esm.SetRenderTarget(0, mask.Get());
          renderContext.Clear({ clearColor: true, color: [ 1, 1, 1, 1 ] });
          renderContext.SetDepthOfFieldLayerPass(CjsDofLayerPass.LAYER_MASK);
          esm.ApplyStandardStates(renderingMode);
          renderContext.RenderBatches(accumulator);
          renderContext.SetDepthOfFieldLayerPass(CjsDofLayerPass.NONE);
        }

        // The coverage depth: the same batches, depth only, where visible, writing the layer's own depth copy. The
        // read-only state is put back as found, as Carbon's RenderPlanets does (EveSpaceScene.cpp:3895-3900).
        const oldReadOnlyDepth = renderContext.GetRenderContextAL().GetReadOnlyDepth();
        renderContext.SetReadOnlyDepth(false);
        renderContext.SetDepthOfFieldLayerPass(CjsDofLayerPass.COVERAGE_DEPTH);
        renderContext.SetCoverageDiscard(discard);
        esm.ApplyStandardStates(renderingMode);
        renderContext.RenderBatches(accumulator);
        renderContext.SetReadOnlyDepth(oldReadOnlyDepth);
      }
      finally
      {
        renderContext.SetCoverageDiscard(0);
        renderContext.SetDepthOfFieldLayerPass(CjsDofLayerPass.NONE);
        esm.PopDepthStencilBuffer();
        esm.PopRenderTarget();
      }
    }

    this.postProcess.SetDepthOfFieldLayers(layers, this._gpuResourcePool);
  }

  /**
   * Carbon UpdateGpuParticleSystem (EveSpaceSceneRenderDriver.cpp:934-942):
   * after the scene update, the per-frame data the particle kernels read, then
   * the particle system's update at the scene's tick time (cpp:941).
   *
   * @implemented
   * @param {object} renderContext The Tr2RenderContext.
   * @returns {void}
   * @carbon
   */
  UpdateGpuParticleSystem(renderContext)
  {
    const ps = this.scene.GetGpuParticleSystem();

    if (!ps) return;

    GPU_REGION(renderContext, "Particles");
    this.scene.PopulateAndApplyPerFrameData(renderContext);
    ps.Update(this.scene.updateTime, this.scene.updateContext.GetOriginShift(), renderContext);
    GPU_REGION_END(renderContext);
  }

  /**
   * Puts this frame's projection and view onto the render context.
   *
   * Carbon's SetCameraToRenderer (cpp:465-471) sets the projection then the view
   * transform.
   *
   * @param {object} renderContext Recording render context.
   * @returns {void}
   * @carbon
   */
  _SetCameraToRenderer(renderContext)
  {
    // Carbon (cpp:465-471): the camera's TriProjection and TriView when there
    // is a camera, else this driver's own pair - Validate guarantees one.
    const projection = this.camera ? this.camera.GetProjection() : this.projection;
    const view = (this.camera ? this.camera.GetViewMatrix() : this.view).GetTransform(mat4.create());

    projection.SetProjection__RenderContext(renderContext);
    Tr2Renderer.SetViewTransform(view);
  }

  /**
   * Sets the camera's view transform to the renderer and the camera to the scene, which also applies its projection to
   * the renderer (EveSpaceSceneRenderDriver.cpp:363-367).
   *
   * @param {EveSceneViewCamera} camera The view's camera.
   * @returns {void}
   * @carbon
   */
  ApplyCamera(camera)
  {
    Tr2Renderer.SetViewTransform(camera.view);
    this.scene.SetCamera(camera);
  }

  /**
   * The scene's per-frame update, done once and from the main camera before any view is rendered, so the frame's
   * object updates and LOD follow the main view (cpp:374-382).
   *
   * @param {EveSceneViewCamera} mainCamera The main view's camera.
   * @param {number} realTime The real time handed to the scene update.
   * @param {number} simTime The simulation time handed to the scene update.
   * @param {Tr2ProfileTimer} rootTimer The timer the update is timed under.
   * @param {Tr2RenderContext} renderContext The render context.
   * @returns {void}
   * @carbon
   */
  UpdateSceneFrame(mainCamera, realTime, simTime, rootTimer, renderContext)
  {
    this.ApplyCamera(mainCamera);

    const updateSection = EveSpaceSceneRenderDriver._TimeSection(this._timers.update, "Update", rootTimer, renderContext);
    this.scene.Update(realTime, simTime);
    EveSpaceSceneRenderDriver._TimeSectionStop(this._timers.update, updateSection, renderContext);

    this.UpdateGpuParticleSystem(renderContext);
  }

  /**
   * The main view's camera: the camera's view and projection, or this driver's own pair, at the render size, with the
   * upscaling context's amount (cpp:485-492).
   *
   * @adapted rewrites one camera made once, where Carbon returns a new one: per-frame paths allocate nothing
   * @param {TextureSize2D} renderSize The size the main view renders at.
   * @param {mat4} jitterMatrix The frame's sub-pixel offset.
   * @param {number} mipLodBias The texture mip bias.
   * @returns {EveSceneViewCamera} The driver's main camera.
   * @carbon
   */
  GetMainCamera(renderSize, jitterMatrix, mipLodBias)
  {
    const projection = this.camera ? this.camera.GetProjection() : this.projection;
    const view = this.camera ? this.camera.GetViewMatrix() : this.view;
    const upscalingAmount = this._upscalingContext ? this._upscalingContext.GetUpscalingAmount() : 1;

    return this._mainCamera.Derive(view.GetTransform(CAMERA_VIEW_SCRATCH), projection.GetTransform(CAMERA_PROJECTION_SCRATCH),
      renderSize, jitterMatrix, mipLodBias, upscalingAmount);
  }

  /**
   * The frame's sub-pixel offset: a temporal upscaler's jitter, else the post-process renderer's pattern while the
   * scene's default post process has TAA, else identity (cpp:623-648).
   *
   * @adapted writes one matrix made once, where Carbon returns one by value: per-frame paths allocate nothing.
   *   Tr2UpscalingContextAL's out-parameter GetJitter becomes a returned { jitterX, jitterY }.
   * @param {number} renderWidth The render width, in pixels.
   * @param {number} renderHeight The render height, in pixels.
   * @param {Tr2RenderContext} renderContext The render context.
   * @returns {mat4} The driver's jitter matrix.
   * @carbon
   */
  GetJitterMatrix(renderWidth, renderHeight, renderContext)
  {
    const jitterMatrix = this._jitterMatrix;

    if (this._upscalingInfo.temporal)
    {
      const jitter = this._upscalingContext.GetJitter();
      JITTER_TRANSLATION_SCRATCH[0] = jitter.jitterX;
      JITTER_TRANSLATION_SCRATCH[1] = jitter.jitterY;
      mat4.fromTranslation(jitterMatrix, JITTER_TRANSLATION_SCRATCH);
    }
    else if (this.scene.postprocess && this.scene.postprocess.GetTaaIfAvailable() !== null)
    {
      Tr2PostProcessRenderer.getJitter(jitterMatrix, renderContext.GetRecordingFrameNumber(), renderWidth, renderHeight);
    }
    else
    {
      mat4.identity(jitterMatrix);
    }

    return jitterMatrix;
  }

  /**
   * The frame's texture mip bias: the upscaler's, plus the default post process's while it has TAA and no temporal
   * upscaler replaces it (cpp:650-667).
   *
   * @returns {number} The mip bias.
   * @carbon
   */
  GetMipLodBias()
  {
    // 0 if no upscaling is enabled
    let mipLodBias = this._upscalingInfo.mipLevelBias;

    // The post process bias belongs to its TAA. A temporal upscaler replaces the TAA and its bias already accounts for
    // it.
    if (!this._upscalingInfo.temporal)
    {
      const postprocess = this.scene.postprocess;
      if (postprocess && postprocess.GetTaaIfAvailable() !== null)
      {
        mipLodBias += postprocess.GetMipLodBias();
      }
    }
    return mipLodBias;
  }

  /**
   * Carbon's nested EveSpaceSceneRenderDriver::Settings (h:54-71).
   *
   * @carbon
   */
  static Settings = EveSpaceSceneRenderDriverSettings;

  /** @carbon */
  static AmbientOcclusionQuality = AmbientOcclusionQuality;

  /** @carbon */
  static AntiAliasingQuality = AntiAliasingQuality;

  /** Carbon's `EveVisualizeMethod` (EveSpaceScene.h:180). */
  static EveVisualizeMethod = EveVisualizeMethod;

  /** Carbon's post-process `Quality` (PostProcess/Effects/Tr2PPEffect.h:9). */
  static Quality = Quality;

  /** Carbon's `ShadowQuality` (Tr2LightManager.h:26). */
  static ShadowQuality = ShadowQuality;

  /** Carbon's `Tr2VolumerticQuality` (ITr2VolumetricRenderable.h:11). */
  static Tr2VolumerticQuality = Tr2VolumerticQuality;

  /** Ours: the skin scattering `subSurfaceScatteringMode` picks. */
  static SubSurfaceScatteringMode = SubSurfaceScatteringMode;

  static PixelFormat = PixelFormat;


  /**
   * Carbon GetDescription (Tr2DeviceResource.h:33-38, TRINITYDEV): the resource's description
   * for device diagnostics.
   *
   * @adapted returned rather than written to an output string, as the other
   *   resource descriptions are (TriDebugResourceHelper.GetDescription).
   * @returns {string} "<Unknown>" unless a resource says otherwise.
   * @delegates Tr2DeviceResource#GetDescription
   */
  GetDescription()
  {
    return Tr2DeviceResource.prototype.GetDescription.call(this);
  }

  /**
   * Carbon PrepareResources (Tr2DeviceResource.cpp:21-33): creates the resource's device
   * objects through OnPrepareResources, but only while resource creation is
   * allowed - nothing is created in the middle of an attempted reset, and
   * that counts as success.
   *
   * @implemented
   * @returns {boolean} False when OnPrepareResources fails.
   * @delegates Tr2DeviceResource#PrepareResources
   */
  PrepareResources()
  {
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  }

  /**
   * Renews use and answers readiness, without preparing device objects.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {boolean} Whether device resources are prepared.
   * @delegates Tr2DeviceResource#IsGood
   */
  IsGood()
  {
    return Tr2DeviceResource.prototype.IsGood.call(this);
  }

  /**
   * Stamps use and registers for device-tick preparation; destroyed resources stay dead.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {void}
   * @delegates Tr2DeviceResource#KeepAlive
   */
  KeepAlive()
  {
    return Tr2DeviceResource.prototype.KeepAlive.call(this);
  }
}
