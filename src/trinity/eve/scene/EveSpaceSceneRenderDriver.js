import { getRegisteredConstructor } from "../../../global/blueexposure/registry.js";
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
// implements the frame sequence through scene overlays and post-processing.
// Upscaling is ported against the AL's upscaling surface, which creates no
// context yet; named outputs, profiling sections and 3D UI remain explicit
// limitations.
//
// It does not own the passes Carbon's scene owns. CarbonEngineJS splits
// Carbon's BeginRender/GatherBatches into scene-owned CPU methods that a driver
// calls in order; that contract is written on EveSpaceScene itself, and this is
// the driver it describes.
import { type } from "#schema";
import { ITr2RenderNode } from "#interfaces/ITr2RenderNode";
import { vec4 } from "#math/vec4";
import { mat4 } from "#math/mat4";
import { CjsDofLayerPass, DepthStencilFormat, INVALID_UPSCALING_CONTEXT_ID, PixelFormat, TextureType, Tr2GpuUsage, Tr2LoadAction, Tr2StoreAction, UpscalingTechnique } from "#consts/render-context";
import { TriStorageFlags } from "#consts/graphics";
import { Tr2ColorAttachment, Tr2DepthAttachment, Tr2SubresourceData, Tr2TextureSubresource, Tr2TextureAL } from "#trinityal";
import { Tr2Effect } from "../../shader/Tr2Effect.js";
import { AmbientOcclusionQuality, AntiAliasingQuality, EveVisualizeMethod } from "../../generated/eve/enums.js";
import { ShadowQuality, SSAOQuality, Tr2VolumerticQuality } from "../../generated/trinityCore/enums.js";
import { TR2SHADERMODEL } from "#consts/graphics";
import { Quality } from "../../generated/postProcess/enums.js";
import { RenderingMode, TriBatchType } from "#consts/graphics";
import { CjsBatchManager } from "../../core/batch/CjsBatchManager.js";
import { TriFrustum } from "../../core/view/TriFrustum.js";
import { GpuResourceHandle } from "../../core/Tr2GpuResourcePool/GpuResourceHandle.js";
import { Tr2GpuResourcePool } from "../../core/Tr2GpuResourcePool/Tr2GpuResourcePool.js";
import { TextureSize2D } from "../../core/Tr2GpuResourcePool/TextureSize2D.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../core/context/Tr2RenderContext.js";
// Tr2DeviceResource imports TriDevice, so TriDevice must never import this
// file; it reaches scene classes by registered name for that reason.
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../core/device/deviceResourceState.js";
import { Tr2ShadowMap } from "../../core/Tr2ShadowMap.js";
import { Tr2LightManager } from "../../core/lighting/Tr2LightManager.js";
import { COMPUTE_LIGHT_LISTS_EFFECT_PATH } from "#consts/effectPaths";
import { Tr2TextureReference } from "../../core/Tr2TextureReference.js";
import { Tr2VariableStore } from "../../core/variable/Tr2VariableStore.js";
import { Tr2PostProcessRenderer } from "../../postProcess/Tr2PostProcessRenderer.js";
import { Tr2PPTaaEffect } from "../../postProcess/effect/Tr2PPTaaEffect.js";
import "../../core/volumetrics/Tr2VolumetricsRenderer.js";
// A cycle with EveSpaceScene.js; each side reads the other only inside methods.
import { EveSpaceScene } from "./EveSpaceScene.js";
import { EveSpaceSceneRenderDriverSettings } from "./EveSpaceSceneRenderDriverSettings.js";
import { EveSpaceSceneRenderDriverTimers } from "./EveSpaceSceneRenderDriverTimers.js";
import { blue, BlueList } from "#blue";
import { TriVariableContentType } from "../../generated/trinityCore/enums.js";
import "../../postProcess/effect/Tr2PPEffect.js";
import "#consts/renderContext/formats";
import { trinity } from "../../CjsTrinity.js";
import { ITr2Scene } from "../../core/ITr2Scene.js";

/**
 * Carbon's default m_settings (EveSpaceSceneRenderDriver.h:54-71): the flat
 * Settings attributes below take their defaults from it, so the record and the
 * driver share one source.
 */
const CARBON_DEFAULT_SETTINGS = new EveSpaceSceneRenderDriverSettings();

/** Collects camera, quality, pass-toggle, overlay, background, and post-process state for driving an EVE space-scene frame. */
@be.define({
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
export class EveSpaceSceneRenderDriver
{
  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveSpaceSceneRenderDriver.h:27-29).
  // The bag's inherit copies its methods, not its fields. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Infrastructure lives until explicit teardown, never idle purge. */
  _neverPurge = true;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) of the last use. */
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
    getRegisteredConstructor("TriDevice").RegisterResource(this);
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
  @type.object.ref.weak("TriProjection")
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

  /** m_distortionEffect (Tr2EffectPtr) [READ] */
  @type.object.ref("Tr2Effect")
  distortionEffect = null;

  /** m_settings.enableDistortion (bool) [READWRITE] */
  @type.boolean
  enableDistortion = CARBON_DEFAULT_SETTINGS.enableDistortion;

  /** m_reflectionCorrectionEnabled (bool) [READWRITE] */
  @type.boolean
  reflectionCorrectionEnabled = true;

  /** m_settings.forceOpaqueBuffer (bool) [READWRITE] */
  @type.boolean
  forceOpaqueBuffer = false;

  /** m_settings.forceNormalMap (bool) [READWRITE] */
  @type.boolean
  forceNormalMap = false;

  /** m_settings.forceVelocityMap (bool) [READWRITE] */
  @type.boolean
  forceVelocityMap = false;

  /** m_fpsRenderer (TriStepRenderFpsPtr) [READ] */
  @type.object.ref("TriStepRenderFps")
  fpsRenderer = null;

  /** m_mainPassRenderingEnabled (bool) [READWRITE, PERSIST] */

  @type.boolean
  mainPassRenderingEnabled = true;

  /** m_toolsScenes (PITr2SceneVector) [READ] */
  @type.list("ITr2Scene")
  toolsScenes = new BlueList(ITr2Scene);

  /** m_depthPassTechnique (unknown) [READWRITE] */
  @type.string
  depthPassTechnique = "Depth";

  /** m_postProcess (Tr2PostProcessRendererPtr) [READ], created in the constructor (cpp:151). */
  @type.object.ref("Tr2PostProcessRenderer")
  postProcess = new Tr2PostProcessRenderer();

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
   * Carbon SetSettings (EveSpaceSceneRenderDriver.h:81-84): replaces
   * m_settings whole.
   *
   * @adapted this driver keeps m_settings' members flat on itself, as the
   *   driver attributes Carbon's Blue map makes of them
   *   (EveSpaceSceneRenderDriver_Blue.cpp:148-231), so the record is copied
   *   member by member in Carbon's declaration order (h:56-70). The colour is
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
      }
    }
    else if (this._upscalingContext)
    {
      EveSpaceSceneRenderDriver.deleteUpscalingContext(this._upscalingContext);
      this._upscalingContext = null;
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

  /** The frustum this driver derives each frame; Carbon keeps one per driver. */
  _frustum = new TriFrustum();

  /** Collects renderables into batches; composed, so the caller owns its producers. */
  _batchManager = null;

  /**
   * m_gpuResourcePool: the scene's colour and depth, and every post-process target.
   *
   * @carbon
   */
  _gpuResourcePool = new Tr2GpuResourcePool();

  /**
   * m_upscalingContext (Tr2UpscalingContextAL*, h:127), nullptr in Carbon.
   * SetupUpscaling creates it; ReleaseResources and Destruct delete it.
   *
   * @carbon
   */
  _upscalingContext = null;

  /**
   * m_timers (h:155-168): one profile timer per frame section, embedded by value.
   *
   * @carbon
   */
  _timers = new EveSpaceSceneRenderDriverTimers();

  /** Carbon's Tr2Renderer is static; ours is an instance, prepared per context. */
  _renderer = new Tr2Renderer();

  /**
   * m_distortionEffect: the full-screen pass that warps the scene colour by the
   * distortion map, pointed at its path in the constructor (cpp:148-149).
   *
   * @carbon
   */
  _distortionEffect = EveSpaceSceneRenderDriver._CreateDistortionEffect();

  /**
   * Creates the scene distortion effect and assigns its authored postprocess
   * effect path.
   */
  static _CreateDistortionEffect()
  {
    const effect = new Tr2Effect();
    effect.SetEffectPathName("res:/graphics/effect/managed/space/postprocess/distortion.fx");
    return effect;
  }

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
    this._distortionEffect.Destruct();
    this.postProcess.Destruct();
    this._gpuResourcePool.Destruct();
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

  /**
   * The opaque family, in submission order: Carbon's RenderOpaqueBatches
   * draws OPAQUE then DECAL (EveSpaceScene.cpp:1124-1150). The transparent
   * family follows after the opaque copy; see _SubmitTransparent.
   */
  static SubmittedBatchTypes = Object.freeze([
    TriBatchType.TRIBATCHTYPE_OPAQUE,
    TriBatchType.TRIBATCHTYPE_DECAL
  ]);

  /** The primary batch types GatherBatches pairs with the instanced mesh manager (EveSpaceScene.cpp:1527), in Carbon's order. */
  static _instancedBatchTypes = [
    TriBatchType.TRIBATCHTYPE_OPAQUE,
    TriBatchType.TRIBATCHTYPE_DECAL,
    TriBatchType.TRIBATCHTYPE_ADDITIVE,
    TriBatchType.TRIBATCHTYPE_DEPTH,
    TriBatchType.TRIBATCHTYPE_DISTORTION
  ];

  /** The standard states Carbon applies before each accumulator (EveSpaceScene.cpp:1139-1142). */
  static _standardStatesFor = Object.freeze({
    [TriBatchType.TRIBATCHTYPE_OPAQUE]: RenderingMode.RM_OPAQUE,
    [TriBatchType.TRIBATCHTYPE_DECAL]: RenderingMode.RM_DECAL
  });

  /**
   * Supplies the batch manager this driver collects through.
   *
   * Composed rather than constructed, because which producers and collectors are
   * registered is the caller's: Carbon's equivalent is the scene's component
   * registry plus the quad and instanced-mesh collectors it gathers from
   * (EveSpaceScene.cpp:1509-1520).
   *
   * @param {CjsBatchManager} batchManager Initialized batch manager.
   * @returns {EveSpaceSceneRenderDriver} This driver.
   */
  SetBatchManager(batchManager)
  {
    this._batchManager = batchManager ?? null;
    return this;
  }

  /** @returns {CjsBatchManager|null} The composed batch manager. */
  GetBatchManager()
  {
    return this._batchManager;
  }

  /** @returns {TriFrustum} The frustum derived by the last Execute. */
  GetFrustum()
  {
    return this._frustum;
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
   * updates, so simulation keeps running while nothing is drawn (cpp:408-419).
   *
   * Waiting: Carbon brackets eleven sections with TimeSection over m_timers
   * (cpp:72-114, 478-612). Tr2ProfileTimer (Tr2ProfileTimer.h:7-41) is not
   * ported, and the render-job step hands this driver no root timer, so the
   * sections are not timed; see EveSpaceSceneRenderDriverTimers.
   *
   * @adapted the scene's CPU gather is split across driver and scene methods;
   *   named outputs and 3D UI remain unported. A null destination is retained
   *   only for isolated legacy tests. JS returns a submission boolean.
   * @returns {boolean} Whether anything was submitted.
   * @carbon
   */

  Execute(destinations = null, _outputs = null, realTime = 0, simTime = 0, rootTimer = null, renderContext = null)
  {
    if (this._destroyed || !renderContext || !this.scene || !(this.camera || (this.view && this.projection))) return false;

    const target = Array.isArray(destinations) ? destinations[0] ?? null : destinations;

    // RENDERING DISABLED (cpp:408-419): camera onto the renderer and the scene
    // update, so simulation keeps running - and nothing else. No target borrow,
    // no clear, no camera update.
    if (!this.enableRendering)
    {
      this._SetCameraToRenderer(renderContext);
      this.scene.Update(realTime, simTime);
      this.UpdateGpuParticleSystem(renderContext);
      return false;
    }

    // The previous frame's camera, for motion vectors (cpp:431-432).
    mat4.copy(this.scene.viewLast, this._viewLast);
    mat4.copy(this.scene.projectionLast, this._projectionLast);

    // Carbon's camera reads gTriDev->AspectRatio() (EveCamera.cpp:507); the
    // destination's is the equivalent here.
    this.camera?.Update(simTime, target ? target.GetWidth() / target.GetHeight() : 1, realTime);

    this._PropagateSettings();

    this._PrepareContext(renderContext);

    // cpp:444 - the white "EmptySSAO" until an SSAO pass replaces it. None is
    // ported, so it is what the main pass samples, as when Carbon's SSAO is
    // off (RenderSSAO, cpp:360-381).
    this._RegisterSSAOMap(EveSpaceSceneRenderDriver.getEmptySSAO(this._gpuResourcePool));

    // THE SCENE RENDERS INTO ITS OWN COLOUR AND DEPTH (cpp:461, 471), and the
    // post process draws the result into the destination (cpp:602-609).
    // Carbon always has a destination; a null one - which tests use - keeps
    // drawing into whatever is bound, with no post process.
    const offscreen = target ? this._BeginOffscreen(target, renderContext) : null;

    // Carbon's pool handles are RAII locals (cpp:461, 471) and release on any
    // exit; the post process owns them once it is called (cpp:608).
    let handedOff = false;

    // The caller's targets are saved for the frame and restored on every exit
    // (cpp:450-457): colour slots 0 and 1, and the depth stencil.
    const esm = renderContext.GetEffectStateManager();

    // REVERSE-Z FOR THE WHOLE FRAME (cpp:446-447): the depth test is inverted
    // and depth clears to 0, and the scene hands shaders the reversed-depth
    // projection. Carbon's post passes (fog, depth of field, god rays) read
    // the depth buffer under that convention.
    esm.SetInvertedDepthTest(true);
    esm.PushRenderTarget__Current(0);
    esm.PushRenderTarget__Current(1);
    esm.PushDepthStencilBuffer__Current();

    // cpp:459. Carbon's Tr2Renderer::SetUpscalingContextID static lives on
    // the render context here, as TriStepSetUpscalingContextID calls it.
    renderContext.SetUpscalingContextID(this._upscalingContext ? this._upscalingContext.GetID() : INVALID_UPSCALING_CONTEXT_ID);

    try
    {
      // EveSpaceSceneRenderDriver.cpp:463-468: background has no depth and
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

      // EveSpaceSceneRenderDriver.cpp:474: preserve the authored background.
      renderContext.Clear({ clearColor: !this.background, clearDepth: true, color: this.clearColor, depth: 0 });

      // AFTER the scene target is bound (cpp:473-476), because the projection
      // and frustum read the bound viewport; BEFORE the update, so the scene's
      // own update reads this frame's view (cpp:476 -> 479).
      this._SetCameraToRenderer(renderContext);

      this.scene.Update(realTime, simTime);
      this.UpdateGpuParticleSystem(renderContext);

      // THE SCENE DEPTH IS A GLOBAL, "DepthMap" (cpp:494): TAA, the circle of
      // confusion and the fog composite sample it by name. A texture variable
      // holds a provider, not a bare AL texture, so the depth goes in through
      // this driver's reference, as the blitter publishes BlitSource.
      if (offscreen)
      {
        this._depthMapReference.SetTexture(offscreen.depth.Get());
        Tr2VariableStore.globalStore().RegisterVariableInternal("DepthMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._depthMapReference);
      }

      // The shadow globals start empty, with the white fallbacks: the shadow
      // pass fills them for the main pass only (cpp:550, 557).
      EveSpaceScene.registerWithVariableStore(EveSpaceSceneRenderDriver._noShadowResources, this._gpuResourcePool);

      // THE DISTORTION MAP (cpp:551-562): borrowed before the main pass, which
      // draws the DISTORTION batches into it, then applied to the scene colour
      // when the setting is on and anything was drawn.
      if (offscreen) offscreen.distortion = this._GetDistortionMapIfNeeded(offscreen.size);

      const submitted = this._RenderMainPass(renderContext, offscreen);

      if (offscreen?.distortion && this.enableDistortion && offscreen.hasDistortion)
      {
        this._ApplyDistortion(offscreen.color.Get(), offscreen.distortion.Get(), renderContext);
      }

      // cpp:565 - SSAOMap is emptied after the main pass.
      this._RegisterSSAOMap(null);

      // EveSpaceSceneRenderDriver.cpp:579-583: outside the main-pass gate,
      // after its opaque copy and distortion, before normal-map retirement.
      if (offscreen && this.sceneOverlay)
      {
        this.sceneOverlay.Execute([ offscreen.color.Get(), offscreen.velocity?.Get() ?? null ],
          [], realTime, simTime, rootTimer, renderContext);
      }

      // EveSpaceSceneRenderDriver.cpp:584-585: the overlay is the last reader.
      this._normalMapReference.SetTexture(null);
      if (offscreen?.normal)
      {
        this._gpuResourcePool.Free(offscreen.normal);
        offscreen.normal = null;
      }

      // LENS-FLARE OCCLUSION (cpp:587-592), after the main pass on the scene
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

      // EndRender's last-frame store, handed back out to this driver (cpp:597-598).
      this.scene.EndRender(renderContext);
      mat4.copy(this._viewLast, this.scene.viewLast);
      mat4.copy(this._projectionLast, this.scene.projectionLast);

      if (offscreen)
      {
        handedOff = true;
        this._PostProcess(target, offscreen, renderContext);
      }

      return submitted;
    }
    finally
    {
      esm.PopDepthStencilBuffer();
      esm.PopRenderTarget(1);
      esm.PopRenderTarget(0);
      esm.SetInvertedDepthTest(false);

      // Carbon restores the empty SSAO and empties DepthMap at the frame's end
      // (cpp:625-626); the pool reclaims the depth texture after this.
      this._RegisterSSAOMap(EveSpaceSceneRenderDriver.getEmptySSAO(this._gpuResourcePool));
      this._depthMapReference.SetTexture(null);

      // Ours: depth-of-field layers the post process did not consume.
      this.postProcess.ReleaseDepthOfFieldLayers(this._gpuResourcePool);

      // An interrupted scene pass must also drop the opaque-map share.
      if (this._opaqueMapReference.GetTexture()) this._opaqueMapReference.SetTexture(null);

      this._normalMapReference.SetTexture(null);

      // The normal map is an Execute local in Carbon (cpp:514), never handed
      // to the post process.
      if (offscreen?.normal)
      {
        this._gpuResourcePool.Free(offscreen.normal);
        offscreen.normal = null;
      }

      // So is the custom stencil (cpp:516), emptied as a global first (cpp:523).
      this._customStencilReference.SetTexture(null);
      if (offscreen?.customStencil)
      {
        this._gpuResourcePool.Free(offscreen.customStencil);
        offscreen.customStencil = null;
      }

      // So is the distortion map (cpp:499, 552).
      if (offscreen?.distortion)
      {
        this._gpuResourcePool.Free(offscreen.distortion);
        offscreen.distortion = null;
      }

      // So are the shadow resources (cpp:526).
      for (const handle of Object.values(offscreen?.shadows ?? {}))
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
   * Carbon's anonymous-namespace GetEmptySSAO (cpp:40-46): a persistent white
   * 1x1 RGBA8, "no occlusion", for frames without an SSAO pass.
   *
   * @implemented
   * @param {Tr2GpuResourcePool} gpuResourcePool The driver's pool.
   * @returns {GpuResourceHandle} The texture.
   */
  static getEmptySSAO(gpuResourcePool)
  {
    return gpuResourcePool.GetPersistentTexture__WidthHeight("EmptySSAO", 1, 1, PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM,
      Tr2GpuUsage.SHADER_RESOURCE, [ new Tr2SubresourceData(new Uint8Array([ 255, 255, 255, 255 ]), 4, 4) ]);
  }

  /** EveSpaceScene::ShadowResources with every texture empty: no shadow pass is ported. */
  static _noShadowResources = {
    shadowMap: new GpuResourceHandle(),
    cascadedShadowDepth: new GpuResourceHandle(),
    pointLightShadowMap: new GpuResourceHandle(),
    pointLightShadowDepth: new GpuResourceHandle()
  };

  /**
   * Carbon's anonymous-namespace BeginRenderPass (cpp:23-38): binds the colour
   * attachments through the effect state manager, unbinds the slots after
   * them, binds the depth, and sets the full-screen viewport - which the
   * projection and frustum then read.
   *
   * QUIRK, reproduced: Carbon's clearing loop increments `index` twice per
   * iteration (`SetRenderTarget( index++, ... )` inside `for( ; ...; ++index )`),
   * so after one attachment it unbinds slots 1 and 3 and leaves slot 2 bound.
   *
   * @param {Tr2EffectStateManager} esm The context's effect state manager.
   * @param {object[]} colorAttachments Colour targets for slots 0..n-1.
   * @param {object|null} depthAttachment The depth stencil.
   * @returns {void}
   */
  _BeginRenderPass(esm, colorAttachments, depthAttachment)
  {
    let index = 0;
    for (const colorAttachment of colorAttachments) esm.SetRenderTarget(index++, colorAttachment);

    // Generously assuming max 4 render targets, as Carbon's comment says.
    const maxRenderTargets = 4;
    for (; index < maxRenderTargets; ++index) esm.SetRenderTarget(index++, null);

    esm.SetDepthStencilBuffer(depthAttachment);
    esm.SetFullScreenViewport();
  }

  /**
   * The gather and main pass of one frame: BeginRender's CPU half, the
   * per-frame blocks, and the opaque family's submission.
   *
   * With an off-screen target it also borrows the TAA maps, as Carbon's
   * Execute does around BeginRender and RenderMainPass (cpp:501, 549): the
   * velocity map after BeginRender, the opaque colour copy only when the main
   * pass runs. They land on `offscreen` so the post process receives them and
   * an early exit frees them.
   *
   * @adapted BeginRender's CPU gather is split with the scene and native
   *   RenderMainPass batches are submitted here through the JS batch manager.
   * @param {object} renderContext Recording render context.
   * @param {object|null} offscreen The scene's borrowed targets, if any.
   * @returns {boolean} Whether anything was submitted.
   */
  _RenderMainPass(renderContext, offscreen)
  {
    // BeginRender's CPU half, in the order EveSpaceScene's own contract gives.
    // Carbon returns from the whole of BeginRender for an undisplayed scene
    // (EveSpaceScene.cpp:1306-1310); the scene-side tail checks it again.
    let map = null;
    let lightManager = null;
    if (this.scene.display)
    {
      // Carbon refreshes directional and source SH data before publishing textures
      // (EveSpaceScene.cpp:1319-1327). This is the CPU sun direction, not the
      // oppositely signed GPU Sun.DirWorld; Carbon supplies unit white here.
      if (this.scene.shLightingManager)
      {
        this.scene.shLightingManager.UpdateWithDirectionalLight(this.scene.sunDirection, [1, 1, 1]);
      }
      // The impact data texture follows the SH refresh.
      if (this.scene.dataTextureMgr) this.scene.dataTextureMgr.SetVariables();


      // BeginRender jitters the camera's projection and draws with the result
      // (EveSpaceScene.cpp:1329-1331).
      this.scene.Jitter(renderContext);
      Tr2Renderer.SetProjectionTransform(this.scene.jitteredProjection);
      this.scene.BlendLightingOverrides();
      // Carbon's volumetrics block (EveSpaceScene.cpp:1374-1379): the fog settings, the scene's variable store, then
      // the fog's Mie environment map.
      this.scene.UpdateFogSettings();
      this.scene.UpdateVariableStore();
      this.scene.volumetricsRenderer.UpdateFogEnvironmentMap(renderContext);

      // The light manager exists only while dynamic lighting is on
      // (EveSpaceScene.cpp:1378-1388), and publishes its buffers before the gather.
      if (EveSpaceScene.eveSpaceSceneDynamicLighting)
      {
        Tr2LightManager.getOrCreateInstance(COMPUTE_LIGHT_LISTS_EFFECT_PATH).SetVariableStore();
      }
      else
      {
        Tr2LightManager.deleteInstance();
      }
      this.scene.UpdateVisibility(Tr2Renderer.GetInverseViewTransform());

      map = this._Collect(this.scene.GetRenderables([], renderContext), renderContext);
      // Carbon GatherBatches (EveSpaceScene.cpp:1525-1531): after the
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
      const instancedBatches = [];
      for (const batchType of EveSpaceSceneRenderDriver._instancedBatchTypes)
      {
        const accumulator = map ? map.GetAccumulator(batchType) : null;
        if (accumulator) instancedBatches.push([ batchType, accumulator ]);
      }
      this.scene.instancedMeshManager.GetBatches(this.scene.updateContext.GetFrustum(), this.scene.updateContext.GetInvLodFactor(), instancedBatches);
      this.scene.instancedMeshManager.ReportUsedScreenSizes();
      if (map) map.Finalize();
      // Carbon's allObjects is the scene list plus camera parent, not flattened
      // renderables or planets. Dispatch after FinalizeBatches (cpp:1470-1527).
      if (this.scene.shLightingManager)
      {
        this.scene.UpdateShLighting([...this.scene.objects, this.scene.cameraAttachmentParent]);
      }

      // After the gather, the scene's global textures - the nebula and the
      // reflection - go through the variable store (UpdateVariableStore,
      // EveSpaceScene.cpp:1390-1397).
      this.scene.UpdateVariableStore();

      // The dynamic lights, after the gather (EveSpaceScene.cpp:1398-1416).
      lightManager = Tr2LightManager.getInstance();

      if (lightManager) this.scene.GatherLights(lightManager, renderContext);
    }

    if (offscreen) offscreen.velocity = this._GetVelocityMapIfNeeded(offscreen.size);

    // BeginRender's tail, which lives on the scene (EveSpaceScene.cpp:1427-1436):
    // the lensflare pre-render update, then the per-frame fills and their apply,
    // after the gather and lights and BEFORE the batches are drawn. RenderBatches
    // draws immediately - Carbon's shape - so the blocks must be bound here.
    this.scene.BeginRender(this.enableDistortion, renderContext);

    // The reflection probe's cube faces, right after BeginRender (cpp:491-494).
    this.scene.RenderReflectionPass(this._gpuResourcePool, renderContext, this._renderer);

    // THE BACKGROUND PASS (cpp:502-511): the nebula and the rest of the
    // background, into the scene colour before the depth pass, with the
    // velocity map in slot 1 when there is one. Background distortion is
    // applied at once, and the depth buffer rebound.
    if (offscreen)
    {
      const hasBackgroundDistortionBatches = this.scene.RenderBackgroundPass(offscreen.depth.Get(), offscreen.distortion?.Get() ?? null, offscreen.velocity?.Get() ?? null, renderContext, this._renderer);
      if (this.enableDistortion && hasBackgroundDistortionBatches && offscreen.distortion)
      {
        this._ApplyDistortion(offscreen.color.Get(), offscreen.distortion.Get(), renderContext);
        renderContext.GetEffectStateManager().SetDepthStencilBuffer(offscreen.depth.Get());
      }
    }

    // THE DEPTH PASS (cpp:514-521): depth and, when AO or a forced map wants
    // it, the normal map, plus the custom stencil when its format is set,
    // before shadows and SSAO read them. The depth buffer stays bound; the
    // scene colour is back in slot 0 afterwards.
    if (offscreen && map)
    {
      offscreen.normal = this._GetNormalMapIfNeeded(offscreen.size);
      offscreen.customStencil = this._GetCustomStencilMapIfNeeded(offscreen.size);
      this.scene.RenderDepthPass(offscreen.depth.Get(), offscreen.normal?.Get() ?? null, offscreen.customStencil?.Get() ?? null, renderContext, this.depthPassTechnique, map);
    }

    this._normalMapReference.SetTexture(offscreen?.normal?.Get() ?? null);
    Tr2VariableStore.globalStore().RegisterVariableInternal("SpaceSceneNormalMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._normalMapReference);

    // cpp:522-523: the custom stencil is a global until Execute returns, when
    // Carbon's ON_BLOCK_EXIT empties it (Execute's finally, here).
    this._customStencilReference.SetTexture(offscreen?.customStencil?.Get() ?? null);
    Tr2VariableStore.globalStore().RegisterVariableInternal("SpaceSceneCustomStencil", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._customStencilReference);

    // Carbon gates the main pass on the scene's display flag AND this switch
    // (cpp:527).
    if (!this.mainPassRenderingEnabled || this.scene.display === false)
    {
      // EveSpaceSceneRenderDriver.cpp:567-578: TAA may still need a colour
      // copy when the main pass is skipped. It precedes the scene overlay.
      if (offscreen)
      {
        offscreen.opaque = this._GetOpaqueColorMapIfNeeded(offscreen.size);
        if (offscreen.opaque)
        {
          renderContext.RenderPassHint(new Tr2ColorAttachment(Tr2LoadAction.DONT_CARE, Tr2StoreAction.STORE), null);
          const esm = renderContext.GetEffectStateManager();
          this._BeginRenderPass(esm, [ offscreen.opaque.Get() ], null);
          esm.ApplyStandardStates(RenderingMode.RM_FULLSCREEN);
          Tr2Renderer.drawTexture(renderContext, offscreen.color.Get());
        }
      }
      return false;
    }

    // SHADOWS (cpp:529-532), after the depth pass: the cascaded shadow map and
    // its screen-space factor, held until the frame ends.
    if (offscreen) offscreen.shadows = this.scene.RenderShadows(offscreen.depth.Get(), offscreen.normal?.Get() ?? null, this._gpuResourcePool, renderContext, this._renderer);

    // SSAO (cpp:534-537), after the shadows and before the main pass samples
    // SSAOMap.
    if (offscreen) this._RegisterSSAOMap(this._RenderSSAO(offscreen.depth.Get(), offscreen.normal?.Get() ?? null, renderContext));

    // The light lists, against this frame's depth read-only (cpp:539-546).
    if (offscreen && lightManager)
    {
      renderContext.SetReadOnlyDepth(true);
      lightManager.UpdateLists(offscreen.depth.Get(), renderContext);
      renderContext.SetReadOnlyDepth(false);
    }

    if (offscreen) offscreen.opaque = this._GetOpaqueColorMapIfNeeded(offscreen.size);

    // cpp:550 - the shadow pass's textures as globals, for the main pass.
    if (offscreen?.shadows) EveSpaceScene.registerWithVariableStore(offscreen.shadows, this._gpuResourcePool);

    const velocity = offscreen?.velocity?.Get() ?? null;
    const opaque = offscreen?.opaque?.Get() ?? null;
    const esm = renderContext.GetEffectStateManager();
    let submitted;

    // EveSpaceScene::RenderMainPass's managed-rendering span (cpp:2713, :2789),
    // around the whole main pass as Carbon's is.
    esm.BeginManagedRendering();
    try
    {

      // THE VELOCITY SCOPE (EveSpaceScene.cpp:2715-2735): the velocity map is
      // colour slot 1 for the opaque family, cleared by the pass hint to (0, 0)
      // unless the background pass already wrote it this frame
      // (m_velocityMapDirty), in which case it loads; slot 0 and depth load and
      // store. Carbon's extra ClearRenderTargetIfNoBatches (cpp:2721-2724) is
      // for platforms that drop the hint's clear when nothing is drawn; ours
      // always honours the hint, so it is not ported. Shaders that do not write
      // SV_Target1 leave it alone (the AL masks the target off).
      //
      // Without velocity Carbon hints the colour LOAD/STORE and the depth
      // LOAD/DONT_CARE (cpp:2733); that hint is not ported, because this frame's
      // post process still reads the depth the pass would discard.
      if (velocity)
      {
        esm.PushRenderTarget__TextureAL(velocity, 1);
        try
        {
          renderContext.RenderPassHint(
            new Tr2ColorAttachment(Tr2LoadAction.LOAD, Tr2StoreAction.STORE),
            new Tr2ColorAttachment(this.scene._velocityMapDirty ? Tr2LoadAction.LOAD : Tr2LoadAction.CLEAR, Tr2StoreAction.STORE, 0),
            new Tr2DepthAttachment(Tr2LoadAction.LOAD, Tr2StoreAction.STORE)
          );
          submitted = this._Submit(map, renderContext);
          this.scene._velocityMapDirty = true;
        }
        finally
        {
          esm.PopRenderTarget(1);
        }
      }
      else
      {
        submitted = this._Submit(map, renderContext);
      }

      // THE OPAQUE COLOUR COPY (EveSpaceScene.cpp:2738-2750): the scene colour
      // after the opaque family, which TAA reads as CurrentFrameOpaque and
      // transparent shaders read as the global EveSpaceSceneOpaqueMap.
      if (opaque)
      {
        renderContext.RenderPassHint(new Tr2ColorAttachment(Tr2LoadAction.DONT_CARE, Tr2StoreAction.STORE), null);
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

      // EveSpaceScene.cpp:2754-2774: cloud composition precedes transparency;
      // both sampled volumes stay alive through distortion and GPU particles.
      Tr2Renderer.SetProjectionTransform(this.scene.jitteredProjection);
      this.scene.PopulateAndApplyPerFrameData(renderContext);
      const volumes = offscreen ? this.scene.RenderVolumetrics(offscreen.depth.Get(), this._gpuResourcePool, renderContext) : null;
      const store = Tr2VariableStore.globalStore();
      if (volumes)
      {
        store.RegisterVariable__TextureAL("EveSceneFroxelFogMap", volumes[0].Get());
        store.RegisterVariable__TextureAL("EveSceneFogVolumeMap", volumes[1].Get());
      }
      try
      {
        // Ours: with depth of field's transparentDepth on, the transparent
        // family draws as separate depth-of-field layers instead.
        submitted = (this._DepthOfFieldLayersWanted(offscreen)
          ? this._RenderDepthOfFieldLayers(map, offscreen, renderContext)
          : this._SubmitTransparent(map, renderContext)) || submitted;

        // THE DISTORTION BATCHES (EveSpaceScene.cpp:2759-2765), into the distortion
        // map with the depth read-only, as Carbon's whole colour pass holds it.
        if (offscreen?.distortion && map)
        {
          renderContext.SetReadOnlyDepth(true);
          try
          {
            offscreen.hasDistortion = this.scene.RenderDistortionBatches(map, offscreen.distortion.Get(), offscreen.depth.Get(), renderContext);
          }
          finally
          {
            renderContext.SetReadOnlyDepth(false);
          }
        }

        // THE GPU PARTICLES (EveSpaceScene.cpp:2766-2771), after the transparent
        // and distortion batches.
        this.scene.GetGpuParticleSystem()?.Render(renderContext);
      }
      finally
      {
        if (volumes)
        {
          store.RegisterVariable__TextureAL("EveSceneFroxelFogMap", new Tr2TextureAL());
          store.RegisterVariable__TextureAL("EveSceneFogVolumeMap", new Tr2TextureAL());
          // Native handle destruction ignores an empty return (Tr2GpuResourcePool.h:180-187).
          for (const volume of volumes) if (volume.IsValid()) this._gpuResourcePool.Free(volume);
        }
      }

    }
    finally
    {
      esm.EndManagedRendering();
    }

    // cpp:557 - the shadow globals are emptied after the main pass.
    if (offscreen?.shadows) EveSpaceScene.registerWithVariableStore(EveSpaceSceneRenderDriver._noShadowResources, this._gpuResourcePool);

    return submitted;
  }

  /**
   * Carbon: EveSpaceSceneRenderDriver::PropagateSettings (trinity/trinity/Eve/EveSpaceSceneRenderDriver.cpp:212-296)
   * Applies anti-aliasing, shadow, ambient-occlusion, post and volumetric quality.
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

      const upscalingInfo = renderContext.GetRenderContextAL().GetUpscalingInfo(this._upscalingContext ? this._upscalingContext.GetID() : INVALID_UPSCALING_CONTEXT_ID);
      const scenePostProcess = this.scene.postprocess;
      const temporal = upscalingInfo.temporal || (scenePostProcess !== null && scenePostProcess.GetTaaIfAvailable() !== null);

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
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    const upscalingInfo = renderContext.GetRenderContextAL().GetUpscalingInfo(this._upscalingContext ? this._upscalingContext.GetID() : INVALID_UPSCALING_CONTEXT_ID);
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
   * Carbon's GetOpaqueColorMapIfNeeded (cpp:702-723): a copy of the scene
   * colour under an upscaling context, at anti-aliasing Medium and above, or
   * when forced.
   *
   * @adapted Carbon also allocates it for a named output and a frame with
   *   SSSSS opaque batches; neither exists here. Carbon's named-output branch
   *   looks up "OpaqueColorMap" (cpp:704), a name Validate never accepts
   *   (cpp:346-355), so it cannot fire (CE-185).
   * @param {{width: number, height: number}} size The render size.
   * @returns {GpuResourceHandle|null} The copy, or null.
   * @carbon
   */

  _GetOpaqueColorMapIfNeeded(size)
  {
    const needsOpaqueBackBuffer = this._upscalingContext !== null || this.antiAliasingQuality >= AntiAliasingQuality.Medium || this.forceOpaqueBuffer;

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
    const effect = this._distortionEffect;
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

  /** A render-target pool texture of the scene's size. */
  _TempTexture(name, size, format, gpuUsage = Tr2GpuUsage.RENDER_TARGET | Tr2GpuUsage.SHADER_RESOURCE)
  {
    return this._gpuResourcePool.GetTempTexture__Size(name, size, format, gpuUsage);
  }

  /**
   * Binds the pool and prepares the renderer against the frame's context, once
   * per context. Carbon's pool and renderer are device resources, ready before
   * any frame; ours are handed the context here instead.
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

  /** Returns the scene's targets when the frame ends without a post process. */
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
   * @returns {object|null} The batch map, or null without a manager.
   */
  _Collect(renderables, renderContext)
  {
    if (!this._batchManager) return null;

    this._batchManager.Collect(renderables, undefined, renderContext);

    return this._batchManager.GetBatchMap();
  }

  /**
   * Submits one frame's collected batches.
   *
   * @param {object|null} map The batch map `_Collect` produced.
   * @param {object} renderContext Recording render context.
   * @returns {boolean} Whether anything was submitted.
   */
  _Submit(map, renderContext)
  {
    if (!map) return false;

    let submitted = false;

    for (const batchType of EveSpaceSceneRenderDriver.SubmittedBatchTypes)
    {
      const accumulator = map.GetAccumulator(batchType);

      // An empty accumulator is submitted anyway. Carbon does not test one, and
      // a pass that draws nothing is still a pass; skipping it here would move a
      // frame-planning decision into the driver.
      if (!accumulator) continue;

      // Carbon applies the accumulator's standard states first
      // (EveSpaceScene.cpp:1139-1142): a batch whose own mode is RM_ANY would
      // otherwise inherit whatever was last applied - after one frame, the
      // post process's RM_FULLSCREEN.
      renderContext.GetEffectStateManager().ApplyStandardStates(EveSpaceSceneRenderDriver._standardStatesFor[batchType]);
      submitted = renderContext.RenderBatches(accumulator) || submitted;
    }

    return submitted;
  }

  /**
   * Carbon's RenderTransparentBatches (EveSpaceScene.cpp:1156-1178): the
   * transparent accumulator under RM_ALPHA, then the additive one under
   * RM_ALPHA_ADDITIVE. Transparent batches were sorted back to front at
   * collection. Carbon's whole colour pass runs with read-only depth
   * (cpp:2710, 2771); ours makes the transparent family read-only, so these
   * test against the scene depth without writing it.
   *
   * Distortion (cpp:2759-2762) follows, in _RenderMainPass.
   *
   * @param {object|null} map The batch map `_Collect` produced.
   * @param {object} renderContext Recording render context.
   * @returns {boolean} Whether anything was submitted.
   */
  _SubmitTransparent(map, renderContext)
  {
    if (!map) return false;

    const esm = renderContext.GetEffectStateManager();
    let submitted = false;

    renderContext.SetReadOnlyDepth(true);
    try
    {
      for (const [ batchType, renderingMode ] of EveSpaceSceneRenderDriver._transparentFamily)
      {
        const accumulator = map.GetAccumulator(batchType);
        if (!accumulator) continue;

        esm.ApplyStandardStates(renderingMode);
        submitted = renderContext.RenderBatches(accumulator) || submitted;
      }
    }
    finally
    {
      renderContext.SetReadOnlyDepth(false);
    }

    return submitted;
  }

  /** The transparent family and the standard states each is drawn under (cpp:1170-1173). */
  static _transparentFamily = Object.freeze([
    [ TriBatchType.TRIBATCHTYPE_TRANSPARENT, RenderingMode.RM_ALPHA ],
    [ TriBatchType.TRIBATCHTYPE_ADDITIVE, RenderingMode.RM_ALPHA_ADDITIVE ]
  ]);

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
   * (its merged effect available at the renderer's quality) with
   * `transparentDepth` on.
   *
   * The separated depth-of-field layers (non-carbon-extensions.md).
   *
   * @param {object|null} offscreen The frame's off-screen targets.
   * @returns {boolean} Whether to draw layers.
   */
  _DepthOfFieldLayersWanted(offscreen)
  {
    if (!offscreen) return false;
    const postProcess = this.scene.GetPostProcess();
    const depthOfField = postProcess ? postProcess.GetDepthOfFieldIfAvailable(this.postProcess.GetPostProcessingQuality()) : null;
    return depthOfField !== null && depthOfField.transparentDepth === true;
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
   * The separated depth-of-field layers (non-carbon-extensions.md).
   *
   * @param {object|null} map The batch map `_Collect` produced.
   * @param {object} offscreen The frame's off-screen targets.
   * @param {object} renderContext Recording render context.
   * @returns {boolean} Whether anything was submitted.
   */
  _RenderDepthOfFieldLayers(map, offscreen, renderContext)
  {
    if (!map) return false;

    const esm = renderContext.GetEffectStateManager();
    const layers = [];
    let submitted = false;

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

        // Colour, testing the opaque depth without writing it.
        renderContext.SetReadOnlyDepth(true);
        try
        {
          esm.ApplyStandardStates(renderingMode);
          submitted = renderContext.RenderBatches(accumulator) || submitted;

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
        }
        finally
        {
          renderContext.SetReadOnlyDepth(false);
        }

        // The coverage depth: the same batches, depth only, where visible.
        renderContext.SetDepthOfFieldLayerPass(CjsDofLayerPass.COVERAGE_DEPTH);
        renderContext.SetCoverageDiscard(discard);
        esm.ApplyStandardStates(renderingMode);
        renderContext.RenderBatches(accumulator);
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
    return submitted;
  }

  /**
   * Carbon UpdateGpuParticleSystem (EveSpaceSceneRenderDriver.cpp:634-642):
   * after the scene update, the per-frame data the particle kernels read, then
   * the particle system's update at the scene's tick time (cpp:640).
   *
   * @adapted Carbon's GPU region is not ported.
   * @param {object} renderContext The Tr2RenderContext.
   * @returns {void}
   * @carbon
   */

  UpdateGpuParticleSystem(renderContext)
  {
    const ps = this.scene.GetGpuParticleSystem();

    if (!ps) return;

    this.scene.PopulateAndApplyPerFrameData(renderContext);
    ps.Update(this.scene.updateTime, this.scene.updateContext.GetOriginShift(), renderContext);
  }

  /**
   * Puts this frame's projection and view onto the render context, and derives
   * the frustum the scene culls against.
   *
   * Carbon's SetCameraToRenderer (cpp:384-391) sets the projection then the view
   * transform. The frustum derivation is the driver step our own scene contract
   * names, because Carbon derives it inside BeginRender.
   *
   * @param {object} renderContext Recording render context.
   * @returns {void}
   * @carbon
   */

  _SetCameraToRenderer(renderContext)
  {
    // Carbon (cpp:384-391): the camera's TriProjection and TriView when there
    // is a camera, else this driver's own pair - Validate guarantees one.
    const projection = this.camera ? this.camera.GetProjection() : this.projection;
    const view = (this.camera ? this.camera.GetViewMatrix() : this.view).GetTransform(mat4.create());

    projection.SetProjection__RenderContext(renderContext);
    Tr2Renderer.SetViewTransform(view);

    // Against the viewport the scene target just bound (the camera is set
    // after BeginOffscreen, as Carbon's is after BeginRenderPass).
    // Carbon always has a device viewport; ours is null until something binds
    // a target, as on the disabled path or a frame with no destination.
    const viewport = renderContext.GetViewport();

    if (viewport) this._frustum.DeriveFrustum(Tr2Renderer.GetViewTransform(), Tr2Renderer.GetViewPosition(), Tr2Renderer.GetProjectionTransform(), viewport);

    this.scene.StampFrameContext({ frustum: this._frustum });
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

  static EveVisualizeMethod = EveVisualizeMethod;

  static Quality = Quality;

  static ShadowQuality = ShadowQuality;

  static Tr2VolumerticQuality = Tr2VolumerticQuality;

  static PixelFormat = PixelFormat;

}
