import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { IBlueAsyncResNotifyTarget } from "../../../blue/interfaces/IBlueAsyncResNotifyTarget.js";
import { ITr2VisualizationModeRenderer } from "../../../trinity/core/ITr2VisualizationModeRenderer.js";
import { ITr2Updateable } from "../../../trinity/core/ITr2Updateable.js";
import { ITr2MultiPassScene } from "../../../trinity/core/ITr2MultiPassScene.js";
import { ITr2Scene } from "../../../trinity/core/ITr2Scene.js";
import { BlueList, BlueClasses, IListNotify } from "#blue";
import { BLUELISTEVENT } from "#consts/blue";
import { ITr2InteriorDynamic } from "./ITr2InteriorDynamic.js";
import { ITr2InteriorLight } from "./ITr2InteriorLight.js";
import { VisualizeMethod, VisibilityQueryType, Tr2InteriorBatchGroup } from "../../generated/interior/enums.js";
// Source: trinity/trinity/Interior/Tr2InteriorScene.h
// Source: trinity/trinity/Interior/Tr2InteriorScene.cpp
// Source: trinity/trinity/Interior/Tr2InteriorScene_Blue.cpp
import { meta, type } from "#schema";
import { blue, IInitialize, INotify, IsMatch } from "#blue";
import { PixelFormat, DepthStencilFormat } from "#consts/render-context";
import { Tr2RenderTarget } from "../../../trinity/core/device/Tr2RenderTarget.js";
import { Tr2DepthStencil } from "../../../trinity/core/device/Tr2DepthStencil.js";
import { Tr2DeviceResource } from "../../../trinity/core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../../trinity/core/device/deviceResourceState.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../../trinity/core/context/Tr2RenderContext.js";
import { Tr2DebugRenderer } from "../../../trinity/core/line/Tr2DebugRenderer.js";
import { Tr2RenderContext } from "../../../trinity/core/context/Tr2RenderContext.js";
import { ITr2DebugRenderer2 } from "../../../blue/interfaces/ITr2DebugRenderer2.js";
import { color } from "#math/color";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { mat4 } from "#math/mat4";
import { ShaderType } from "#consts/render-context";
import { RenderingMode, TriBatchType, TriStorageFlags } from "#consts/graphics";
import { Tr2ConstantBufferAL } from "#trinityal";
import { PER_FRAME_VS, PER_FRAME_PS, Tr2Renderer } from "../../../trinity/core/Tr2Renderer.js";
import { Tr2RenderUtils } from "../../../trinity/core/Tr2RenderUtils.js";
import { RawData } from "../../../trinity/core/rawData/RawData.js";
import * as CcpLog from "#logging";
import { TriFrustum } from "../../../trinity/core/view/TriFrustum.js";
import { TriViewport } from "../../../trinity/core/view/TriViewport.js";
import { Tr2VisibilityEvent, Tr2VisibilityResults } from "../../../trinity/core/context/Tr2VisibilityResults/index.js";
import { TriRenderBatchAccumulator } from "../../../trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { ITr2Renderable } from "../../../trinity/core/ITr2Renderable.js";
import { ITr2Interior } from "./ITr2Interior.js";
import { Tr2InteriorLightSet } from "./Tr2InteriorLightSet.js";
import { Tr2IntKeyGenerator } from "./Tr2IntKeyGenerator.js";
import { Tr2ConstantBufferFormats } from "../../../trinity/core/rawData/Tr2ConstantBufferFormats.js";
import { Tr2VariableStore } from "../../../trinity/core/variable/Tr2VariableStore.js";
import { TriVariableContentType } from "../../../trinity/generated/trinityCore/enums.js";
import { ITr2PickableScene } from "../../../trinity/core/scene/ITr2PickableScene.js";
import { Tr2PickBuffer } from "../../../trinity/core/scene/Tr2PickBuffer.js";
import { PROJECTION_TYPE } from "../../../trinity/generated/shader/enums.js";
import { TriView } from "../../../trinity/core/view/TriView.js";
import { TriProjection } from "../../../trinity/core/view/TriProjection.js";
import { Tr2InteriorLightSource } from "./Tr2InteriorLightSource.js";
import { Tr2SkinnedObject } from "../trinityCore/Tr2SkinnedObject.js";
import { TriCurveSet } from "../../../trinity/curves/TriCurveSet.js";
import { CjsSpaceInteriorCell } from "../../space/CjsSpaceInteriorCell.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";

/** RenderShadows' light up vector (cpp:769). */
const Z_UP = vec3.fromValues(0, 0, 1);

/** Carbon's uvAdjust (cpp:802-803): [-1, 1] clip to [0, 1] texture space, y flipped. */
const UV_ADJUST = mat4.fromValues(0.5, 0, 0, 0, 0, -0.5, 0, 0, 0, 0, 1, 0, 0.5, 0.5, 0, 1);

/**
 * Interior-scene state record for authored dynamics, lights, environment, fog,
 * sun, shadows, and diagnostics. Member notifications acquire the cubemap
 * through the installed resource manager and rebuild shadow-target wrappers
 * through the supplied or installed Trinity context. Forward rendering draws the
 * spotlight shadow maps first (RenderShadows) while renderShadows is set. PickObject,
 * PickObjectUV, Pick, PickObjectAndArea and PickPointAndObject pick through
 * ITr2PickableScene; physics-scene creation remains unported.
 *
 * Ours: the background cube map is published under the store names `backgroundCubemapVariableNames` lists as well
 * as Carbon's `EnvMap1`, one map under several names as `EveSpaceScene::UpdateVariableStore` publishes its
 * `m_envMap1` as both `EnvMap1` and `ReflectionMap` (Eve/EveSpaceScene.cpp:2960-2964); the scene holds the map with
 * a resMan owner link, so its C++ bases end with `IBlueAsyncResNotifyTarget`, which Carbon's scene lacks (its
 * `RebuildCachedData`, `ReleaseCachedData` and `RemoveCachedData` are ours too).
 * Carbon: Tr2InteriorScene (trinity/trinity/Interior/Tr2InteriorScene.h:45-53)
 */
@be.define({
  name: "Tr2InteriorScene",
  // Tr2InteriorScene.h:45-53: the C++ base list, in Carbon's order; IBlueAsyncResNotifyTarget after it is ours (the cube map's link).
  inherit: [ IInitialize, INotify, IListNotify, ITr2Scene, ITr2MultiPassScene, ITr2PickableScene, Tr2DeviceResource, ITr2VisualizationModeRenderer, ITr2DebugRenderable, IBlueAsyncResNotifyTarget ],
  interfaces: [ ITr2Scene, ITr2MultiPassScene, IInitialize, INotify, ITr2Updateable ],
  members: [
    [ be.ATTR, "lights", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "dynamics", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "sunDiffuseColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sunSpecularColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sunDirection", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "ambientColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "curveSets", be.READ | be.PERSIST ],
    [ be.ATTR, "lightRenderTargets", be.READ ],
    [ be.ATTR, "backgroundEffect", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "backgroundCubemapPath", be.READWRITE | be.PERSIST | be.NOTIFY, "blue.TriTextureChooser" ],
    [ be.ATTR, "backgroundCubemapRes", be.READ ],
    [ be.ATTR_CHOOSER, "visualizeMethod", be.READWRITE | be.ENUM | be.NOTIFY, "trinity.Tr2InteriorVisualizerMethod" ],
    [ be.ATTR, "fogColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxFogAmount", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "minFogDistance", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "maxFogDistance", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "Pick" ],
    [ be.METHOD, "PickObjectAndArea" ],
    [ be.METHOD, "PickPointAndObject" ],
    [ be.METHOD, "PickObject", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "PickObjectUV", be.WRAP ],
    [ be.METHOD, "RebuildSceneData", be.WRAP ],
    [ be.METHOD, "AddLightSource", be.WRAP ],
    [ be.METHOD, "RemoveLightSource", be.WRAP ],
    [ be.METHOD, "AddDynamic", be.WRAP ],
    [ be.METHOD, "RemoveDynamic", be.WRAP ],
    [ be.METHOD, "UpdateScene", be.WRAP ],
    [ be.METHOD, "SetupShadowMaps", be.WRAP ],
    [ be.ATTR, "debugRenderer", be.READWRITE ],
    [ be.ATTR, "clothScene", be.READWRITE ],
    [ be.ATTR, "visibilityResults", be.READ ],
    [ be.ATTR, "shadowCount", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "shadowSize", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "optimizeShadows", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "renderShadows", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "debugRenderShadowMaps", be.READWRITE | be.NOTIFY ],
    // Incarna, trinity 24d033fa~1: Interior/Tr2InteriorScene_Blue.cpp:410.
    [ be.ATTR, "cells", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ meta.ATTR, "backgroundCubemapVariableNames", meta.READWRITE | meta.NOTIFY ]
  ]
})
export class Tr2InteriorScene extends IInitialize
{
  /**
   * Carbon: Tr2InteriorScene::ReleaseResources (trinity/trinity/Interior/Tr2InteriorScene.cpp:283-290).
   * @adapted Explicitly destroys the old AL values before resetting Carbon's two by-value buffers.
   * @param {number} storage Native storage mask; both classes are required.
   * @carbon
   */
  ReleaseResources(storage)
  {
    if ((storage & TriStorageFlags.TRISTORAGE_ALL) === TriStorageFlags.TRISTORAGE_ALL)
    {
      this._perFramePSBuffer.Destroy();
      this._perFrameVSBuffer.Destroy();
      this._perFramePSBuffer = new Tr2ConstantBufferAL();
      this._perFrameVSBuffer = new Tr2ConstantBufferAL();
    }
  }

  /**
   * Carbon: Tr2InteriorScene::OnPrepareResources (trinity/trinity/Interior/Tr2InteriorScene.cpp:292-295).
   * @implemented
   * @returns {boolean} True; picking and forward rendering fill the buffers on use.
   * @carbon
   */
  _OnPrepareResources()
  {
    return true;
  }
  /**
   * m_apexScene (Tr2ApexScenePtr) [READWRITE], exposed as `apexScene` until APEX was removed: the scene's cloth
   * simulation, which each dynamic is handed as it enters and at each update (_Blue.cpp:545-552 at trinity
   * dbc510a98~1). Current Carbon keeps the member and never fills it (Tr2InteriorScene.h:211), so it is null unless a
   * host sets one.
   *
   * @adapted typed as any object, as there is no cloth scene class in runtime
   */
  @type.object.ref("IRoot")
  clothScene = null;

  // Carbon m_dynamicsPendingLoad retains dynamics awaiting AddToScene success.
  /** @carbon */
  _dynamicsPendingLoad = [];

  /**
   * Carbon m_lastUpdateTime (h:271): the simulation time Update last ran at; another call at that time is ignored.
   *
   * @carbon
   */
  _lastUpdateTime = 0;

  /**
   * Native forward-pass accumulator; its allocator is bound to the active context.
   *
   * @carbon
   */
  _primaryRenderBatches = new TriRenderBatchAccumulator(Tr2IntKeyGenerator);

  /**
   * Native m_opaquePickingBatches (h:162, cpp:156): the picking pass's opaque batches.
   *
   * @carbon
   */
  _opaquePickingBatches = new TriRenderBatchAccumulator(Tr2IntKeyGenerator);

  /**
   * Native m_pickingBatches (h:163, cpp:157): the picking pass's picking-area batches.
   *
   * @carbon
   */
  _pickingBatches = new TriRenderBatchAccumulator(Tr2IntKeyGenerator);

  /**
   * Native m_pickBuffer (h:270, cpp:126): a one-pixel float target, cleared to zero (cpp:161). Held by value.
   *
   * @carbon
   */
  @type.object.embed("Tr2PickBuffer")
  _pickBuffer = new Tr2PickBuffer(PixelFormat.PIXEL_FORMAT_R32G32B32A32_FLOAT, 1);

  /** @carbon */
  _activeLightSet = new Tr2InteriorLightSet();
  /** @carbon */
  _visibilityQueryType = VisibilityQueryType.PRIMARY_QUERY;
  /** @carbon */
  _visibleObjects = [];
  /** @carbon */
  _renderBackgroundCubeMap = true;
  /** @carbon */
  _perFrameVSData = RawData.create("Tr2PerFrameVSData");
  /** @carbon */
  _perFramePSData = RawData.create("Tr2PerFramePSData");
  /** @carbon */
  _perFramePSBuffer = new Tr2ConstantBufferAL();

  /**
   * Native m_whiteTexture (h:282), retained by the scene and shadow variables.
   *
   * @carbon
   */
  _whiteTexture = null;

  /**
   * Native m_noiseTexture (cpp:179-180), registered as NoiseMap by RenderShadows.
   *
   * @carbon
   */
  _noiseTexture = null;

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2InteriorScene.h:45-53).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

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
   * Carbon Tr2InteriorScene.cpp:225-281 updates lights and dynamic membership.
   *
   * @adapted array identity search replaces FindKey; JS has no QI reference unlock.
   * @param {number} event The list event flags (`BLUELISTEVENT`).
   * @param {number} [_key=0] The changed index; unused.
   * @param {number} [_key2=0] The second index of a swap or move; unused.
   * @param {object|null} [value=null] The item inserted or removed.
   * @param {BlueList|null} [list=null] The list that changed: `lights`, `cells` or `dynamics`.
   * @returns {void}
   * @carbon
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = null)
  {
    if (list === this.lights) this._shadowMapsDirty = true;
    // Incarna's scene dirtied every light and dynamic when its cells changed, so each re-tested its cell
    // membership (Interior/Tr2InteriorScene.cpp:270-283 at trinity 24d033fa~1). That membership is not
    // ported, so a cell change has nothing to dirty.
    else if (list === this.cells) return;
    else if (list === this.dynamics && !(event & BLUELISTEVENT.BELIST_LOADING) && value)
    {
      const dynamic = BeClasses.DynamicCast(value, ITr2InteriorDynamic);
      if (!dynamic) return;
      const masked = event & BLUELISTEVENT.BELIST_EVENTMASK;
      // Bug (Tr2InteriorScene.cpp:232-256, :433-448; Carbon known defect CE-338): only a removal leaves the scene; a
      // cleared list never does, and Update goes on re-adding the dynamics still pending.
      if (masked === BLUELISTEVENT.BELIST_REMOVED)
      {
        dynamic.RemoveFromScene();
        const index = this._dynamicsPendingLoad.indexOf(dynamic);
        if (index !== -1) this._dynamicsPendingLoad.splice(index, 1);
      }
      else if (masked === BLUELISTEVENT.BELIST_INSERTED && !dynamic.AddToScene(this.clothScene) && !this._dynamicsPendingLoad.includes(dynamic))
      {
        this._dynamicsPendingLoad.push(dynamic);
      }
    }
  }

  /**
   * Installs native list observers and forward-render variable registrations
   * (cpp:133-172). JS states each variable's native type explicitly.
   * Physics, picking preparation and noise acquisition remain open. The native
   * white shadow texture is acquired during Initialize after host registration.
   * @adapted Adds itself to Blue's scene list, which Carbon lacks: its reference count keeps a scene's content alive.
   */
  constructor()
  {
    super();
    blue.scenes.Add(this);
    // Carbon also prepares the pick buffer here (cpp:160); ours prepares when a pick runs (ITr2PickableScene.PickObject).
    this._pickBuffer.SetClearColor(0);
    this.dynamics.SetNotify(this);
    this.lights.SetNotify(this);
    this.cells.SetNotify(this);

    const store = Tr2VariableStore.globalStore();
    const { vec3_0, vec4_0 } = Tr2InteriorScene.scratch;
    vec3.normalize(vec3_0, this.sunDirection);
    vec3.negate(vec3_0, vec3_0);
    this._sunDirectionVar = store.RegisterVariableInternal("Sun.DirWorld", TriVariableContentType.TRIVARIABLE_FLOAT3, vec3_0);
    this._sunDiffuseColorVar = store.RegisterVariableInternal("Sun.WodDiffuseColor", TriVariableContentType.TRIVARIABLE_COLOR, this.sunDiffuseColor);
    this._sunSpecularColorVar = store.RegisterVariableInternal("Sun.SpecularColor", TriVariableContentType.TRIVARIABLE_COLOR, this.sunSpecularColor);
    this._ambientColorVar = store.RegisterVariableInternal("Scene.AmbientColor", TriVariableContentType.TRIVARIABLE_COLOR, this.ambientColor);
    vec3.zero(vec3_0);
    this._cameraPosVar = store.RegisterVariableInternal("Camera.eyePosWorld", TriVariableContentType.TRIVARIABLE_FLOAT3, vec3_0);
    vec4.zero(vec4_0);
    store.RegisterVariableInternal("PickingComponents", TriVariableContentType.TRIVARIABLE_FLOAT4, vec4_0);
    this._backgroundCubeMapVar = store.RegisterVariableInternal("EnvMap1", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this.backgroundCubemapRes);
    for (const name of ["LightPrePassMap", "LightAccumulationMap", "LightPrePassDepthMap"])
      store.RegisterVariableInternal(name, TriVariableContentType.TRIVARIABLE_TEXTURE_RES, null);
    this._shadowMapVars = [ "SpotlightShadow0", "SpotlightShadow1", "SpotlightShadow2", "SpotlightShadow3" ]
      .map(name => store.RegisterVariableInternal(name, TriVariableContentType.TRIVARIABLE_TEXTURE_RES, null));
  }

  /**
   * Leaves Blue's scene list, which Carbon lacks.
   * @param {object} [options] What Destruct was given.
   */
  OnDestruct(options)
  {
    blue.scenes.Remove(this);
  }


  /**
   * m_backgroundCubeMapPath (std::string) [READWRITE, PERSIST, NOTIFY]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Interior/Tr2InteriorScene_Blue.cpp:347); chooser TriTextureChooser (trinity/trinity/TriConstants.cpp:79).
   */
  @type.path("TriTextureRes")
  backgroundCubemapPath = "";

  /**
   * m_visualizeMethod (VisualizeMethod - enum VisualizeMethod) [READWRITE, ENUM, NOTIFY]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Interior/Tr2InteriorScene_Blue.cpp:350); chooser VisualizerChooser (trinity/trinity/Interior/Tr2InteriorScene_Blue.cpp:15).
   */
  @type.int32
  @type.enum("trinity.Tr2InteriorVisualizerMethod")
  visualizeMethod = 0;

  /** m_curveSets (PTriCurveSetVector) [READ, PERSIST] */
  @type.list("TriCurveSet")
  curveSets = new BlueList();

  /** m_renderShadows (bool) [READWRITE, NOTIFY] */
  @type.boolean
  renderShadows = true;

  /** m_debugRenderShadowMaps (bool) [READWRITE, NOTIFY] */
  @type.boolean
  debugRenderShadowMaps = false;

  /** m_shadowCount (int) [READWRITE, NOTIFY] */
  @type.int32
  shadowCount = 4;

  /** m_minFogDistance (float) [READWRITE, PERSIST] */
  @type.float32
  minFogDistance = 0;

  /** m_maxFogDistance (float) [READWRITE, PERSIST] */
  @type.float32
  maxFogDistance = 1000;

  /** m_fogColor (Color) [READWRITE, PERSIST] */
  @type.color
  fogColor = vec4.fromValues(1, 1, 1, 1);

  /** m_dynamics (PITr2InteriorDynamicVector) [READ, PERSIST, NOTIFY] */


  @type.list("ITr2InteriorDynamic")
  dynamics = new BlueList();

  /**
   * m_cells (PTr2InteriorCellVector) [READWRITE, PERSIST, NOTIFY]: "List of all
   * cells in the scene". Each Tr2InteriorCell holds the statics of one room;
   * the scene draws them through their cells.
   *
   * Incarna: retired from current Carbon. Donor: Interior/Tr2InteriorScene_Blue.cpp:410
   * at trinity 24d033fa~1, removed in 24d033fa with Tr2InteriorCell. The list is typed
   * by the space interior's cell, the registered cell class, as Tr2InteriorCell (ours
   * under character/incarna) is not exported; a space cell has none of
   * Tr2InteriorCell's methods, so nothing appends one here.
   */
  @type.list("CjsSpaceInteriorCell")
  cells = new BlueList();

  /** m_lights (PITr2InteriorLightVector) [READ, PERSIST, NOTIFY] */


  @type.list("ITr2InteriorLight")
  lights = new BlueList();

  /** m_maxFogAmount (float) [READWRITE, PERSIST] */
  @type.float32
  maxFogAmount = 0;

  /** m_debugRenderer (Tr2DebugRendererPtr) [READWRITE] */
  @type.object.ref("Tr2DebugRenderer")
  debugRenderer = null;

  /** m_visibilityResults (Tr2VisibilityResultsPtr) [READ] */
  @type.object.ref("Tr2VisibilityResults")
  visibilityResults = null;

  /** m_ambientColor (Color) [READWRITE, PERSIST] */
  @type.color
  ambientColor = vec4.create();

  /** m_optimizeShadows (bool) [READWRITE, NOTIFY] */
  @type.boolean
  optimizeShadows = true;

  /** m_shadowSize (int) [READWRITE, NOTIFY] */
  @type.int32
  shadowSize = 1024;

  /** m_lightRenderTargets (PTr2RenderTargetVector) [READ] */
  @type.list("Tr2RenderTarget")
  lightRenderTargets = new BlueList();

  /** m_sunDiffuseColor (Color) [READWRITE, PERSIST] */
  @type.color
  sunDiffuseColor = color.createLinear();

  /** m_sunDirection (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  sunDirection = vec3.fromValues(0, 0, 1);

  /** m_sunSpecularColor (Color) [READWRITE, PERSIST] */
  @type.color
  sunSpecularColor = vec4.fromValues(0.8, 0.8, 0.8, 1);

  /** m_backgroundCubeMapRes (TriTextureResPtr) [READ] */
  @type.object.ref("TriTextureRes")
  backgroundCubemapRes = null;

  /**
   * The variable-store names the background cube map is published under besides `EnvMap1`, which Carbon publishes
   * (cpp:146); a name listed here that Carbon publishes too shares its variable. Set by the host from data (the
   * avatar catalogue's stage reflection names); Carbon's interior scene has none.
   * @type {string[]}
   */
  @type.string.array()
  backgroundCubemapVariableNames = [];

  /**
   * The texture variables `backgroundCubemapVariableNames` names, registered in the global store
   * (`_RegisterBackgroundCubeMapVariables`), as Carbon keeps one `Tr2Variable` per published name.
   * @type {TriVariable[]}
   */
  _backgroundCubeMapVars = [];

  /**
   * Carbon `m_sunDirectionVar` (h:173), the `Tr2Variable` over `Sun.DirWorld` the constructor registers; each
   * `Tr2Variable` member is held as its `TriVariable`.
   * @type {TriVariable|null}
   */
  _sunDirectionVar = null;

  /** Carbon `m_sunDiffuseColorVar` (h:174), over `Sun.WodDiffuseColor`. @type {TriVariable|null} */
  _sunDiffuseColorVar = null;

  /** Carbon `m_sunSpecularColorVar` (h:175), over `Sun.SpecularColor`. @type {TriVariable|null} */
  _sunSpecularColorVar = null;

  /** Carbon `m_ambientColorVar` (h:178), over `Scene.AmbientColor`. @type {TriVariable|null} */
  _ambientColorVar = null;

  /** Carbon `m_cameraPosVar` (h:180), over `Camera.eyePosWorld`. @type {TriVariable|null} */
  _cameraPosVar = null;

  /** Carbon `m_backgroundCubeMapVar` (h:205), over `EnvMap1`. @type {TriVariable|null} */
  _backgroundCubeMapVar = null;

  /** Carbon `m_shadowMap0Var` to `m_shadowMap3Var` (h:290-293), over `SpotlightShadow0` to `3`, by index. @type {TriVariable[]} */
  _shadowMapVars = [];

  /** m_backgroundEffect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  backgroundEffect = null;

  /**
   * The object under a screen pixel, or null. Carbon PickObjectOnly
   * (Tr2InteriorScene.h:244-251), exposed as "PickObject"
   * (Tr2InteriorScene_Blue.cpp:413, MAP_METHOD_AND_WRAP_OPTIONAL_ARGS): a
   * PICK_OBJECT pick through ITr2PickableScene::PickObject.
   *
   * @adapted awaited, because the browser reads the pick buffer back
   *   asynchronously (ITr2PickableScene.PickObject).
   * @adapted the JS name is the exposed one, so ITr2PickableScene's own PickObject is called through its prototype.
   * @renamed PickObjectOnly
   * @param {number} x Pixel column in the viewport.
   * @param {number} y Pixel row in the viewport.
   * @param {TriProjection} projection The camera projection.
   * @param {TriView} view The camera view.
   * @param {TriViewport} viewport The viewport the pixel is in.
   * @param {number} [_pickTypes=0] Carbon's optional Tr2PickTypes, unused by the donor.
   * @returns {Promise<object|null>} The picked object, or null.
   */
  async PickObject(x, y, projection, view, viewport, _pickTypes = 0)
  {
    const results = { components: ITr2PickableScene.PickComponent.PICK_OBJECT, object: null };
    await ITr2PickableScene.prototype.PickObject.call(this, Tr2RenderContext_GetMainThreadRenderContext(), x, y, projection, view, viewport, results);
    return results.object;
  }

  /**
   * Carbon AddDynamic (h:113, cpp:995-1015): add a unique dynamic and retain
   * unavailable members in the pending-load list. The Blue list observer also
   * calls AddToScene, as native OnListModified does; do not suppress that call.
   *
   * @adapted validate the JS interface argument before the native typed call.
   * @param {ITr2InteriorDynamic|null} dynamic Dynamic object to attach.
   * @returns {void}
   */
  AddDynamic(dynamic)
  {
    if (!dynamic)
    {
      CcpLog.CCP_LOGERR("Attempt to add NULL dynamic to interior scene!");
      return;
    }
    if (typeof dynamic !== "object" || blue.classes.QueryThisInterface(dynamic, ITr2InteriorDynamic, dynamic.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) === null)
      throw new TypeError("Tr2InteriorScene.AddDynamic requires ITr2InteriorDynamic.");

    if (this.dynamics.FindKey(dynamic) === -1)
    {
      if (!dynamic.AddToScene(this.clothScene) && !this._dynamicsPendingLoad.includes(dynamic))
        this._dynamicsPendingLoad.push(dynamic);

      this.dynamics.Insert(-1, dynamic);
    }
  }

  /**
   * Carbon AddLightSource (h:109, cpp:937-954): retain one light identity and
   * mark the shadow maps dirty even when it was already present (cpp:953). Blue-list
   * insertion also marks them through the native observer (cpp:227-230).
   *
   * @adapted validates the JS argument against Blue-list interface admission before side effects.
   * @param {ITr2InteriorLight|null} lightSource Light to attach.
   * @returns {void}
   */
  AddLightSource(lightSource)
  {
    if (!lightSource)
    {
      CcpLog.CCP_LOGERR("Attempt to add NULL light source to interior scene!");
      return;
    }
    if (typeof lightSource !== "object" || blue.classes.QueryThisInterface(lightSource, ITr2InteriorLight, lightSource.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) === null)
      throw new TypeError("Tr2InteriorScene.AddLightSource requires ITr2InteriorLight.");
    if (this.lights.FindKey(lightSource) === -1) this.lights.Insert(-1, lightSource);
    this._shadowMapsDirty = true;
  }

  /**
   * Carbon Pick (PyPick, Tr2InteriorScene_Blue.cpp:119-212, MAP_METHOD :362): a pick of the requested
   * components through ITr2PickableScene::PickObject, answered as a component -> value map with an entry
   * for each component the pick produced. PICK_OBJECT maps to the object or null; PICK_AREA to
   * [meshID, areaID] from the packed area (low eight bits the area from 1, rebased to 0 as an unsigned value,
   * :179-188); PICK_POSITION
   * to the world point; PICK_UV to the texture coordinate.
   *
   * @adapted awaited, as `PickObject` is, and a Map in place of the Python dict.
   * @param {number} x Pixel column in the viewport.
   * @param {number} y Pixel row in the viewport.
   * @param {TriProjection} projection The camera projection.
   * @param {TriView} view The camera view.
   * @param {TriViewport} viewport The viewport the pixel is in.
   * @param {number} components The requested ITr2PickableScene.PickComponent bits.
   * @returns {Promise<Map<number, *>>} The picked components.
   */
  async Pick(x, y, projection, view, viewport, components)
  {
    const { PICK_OBJECT, PICK_AREA, PICK_POSITION, PICK_UV } = ITr2PickableScene.PickComponent;
    const results = { components, object: null, area: 0, position: null, uv: [ 0, 0 ] };
    await ITr2PickableScene.prototype.PickObject.call(this, Tr2RenderContext_GetMainThreadRenderContext(), x, y, projection, view, viewport, results);
    const out = new Map();
    if (results.components & PICK_OBJECT) out.set(PICK_OBJECT, results.object ?? null);
    if (results.components & PICK_AREA)
    {
      const areaID = results.area & 0xff;
      // Quirk (Tr2InteriorScene_Blue.cpp:179-188; Carbon known defect CE-413): the area is rebased from 1 in unsigned
      // int arithmetic, so area 0, which a miss leaves (:156), answers 0xffffffff.
      out.set(PICK_AREA, [ (results.area - areaID) >>> 8, (areaID - 1) >>> 0 ]);
    }
    if (results.components & PICK_POSITION) out.set(PICK_POSITION, results.position);
    if (results.components & PICK_UV) out.set(PICK_UV, results.uv);
    return out;
  }

  /**
   * Carbon PickObjectAndArea (PyPickObjectAndArea, Tr2InteriorScene_Blue.cpp:214-272, MAP_METHOD :377): a
   * PICK_OBJECT | PICK_AREA pick through ITr2PickableScene::PickObject. A hit answers the object with its mesh index
   * (the packed area's high bits) and area index (the low eight bits, counted from 1, rebased to 0 as an unsigned
   * value); a miss answers null.
   *
   * @adapted awaited, because the browser reads the pick buffer back asynchronously (ITr2PickableScene.PickObject).
   * @param {number} x Pixel column in the viewport.
   * @param {number} y Pixel row in the viewport.
   * @param {TriProjection} projection The camera projection.
   * @param {TriView} view The camera view.
   * @param {TriViewport} viewport The viewport the pixel is in.
   * @returns {Promise<Array|null>} `[object, [meshID, areaID]]`, or null when nothing pickable was hit.
   */
  async PickObjectAndArea(x, y, projection, view, viewport)
  {
    const { PICK_OBJECT, PICK_AREA } = ITr2PickableScene.PickComponent;
    const results = { components: PICK_OBJECT | PICK_AREA, object: null, area: 0 };
    await ITr2PickableScene.prototype.PickObject.call(this, Tr2RenderContext_GetMainThreadRenderContext(), x, y, projection, view, viewport, results);
    if (!results.object) return null;

    const areaID = results.area & 0xff;
    const meshID = (results.area - areaID) >>> 8;
    // Quirk (Tr2InteriorScene_Blue.cpp:258-263; Carbon known defect CE-413): the area is rebased from 1 in unsigned
    // int arithmetic, so an object hit with area 0 answers 0xffffffff.
    return [ results.object, [ meshID, (areaID - 1) >>> 0 ] ];
  }

  /**
   * Carbon PickPointAndObject (PyInteriorPickPointAndObject, Tr2InteriorScene_Blue.cpp:274-323, MAP_METHOD :394): a
   * PICK_OBJECT | PICK_POSITION pick through ITr2PickableScene::PickObject. A hit answers the object and the world
   * point; a miss answers null.
   *
   * @adapted awaited, because the browser reads the pick buffer back asynchronously (ITr2PickableScene.PickObject).
   * @param {number} x Pixel column in the viewport.
   * @param {number} y Pixel row in the viewport.
   * @param {TriProjection} projection The camera projection.
   * @param {TriView} view The camera view.
   * @param {TriViewport} viewport The viewport the pixel is in.
   * @returns {Promise<Array|null>} `[object, position]`, or null when nothing pickable was hit.
   */
  async PickPointAndObject(x, y, projection, view, viewport)
  {
    const { PICK_OBJECT, PICK_POSITION } = ITr2PickableScene.PickComponent;
    const results = { components: PICK_OBJECT | PICK_POSITION, object: null, position: null };
    await ITr2PickableScene.prototype.PickObject.call(this, Tr2RenderContext_GetMainThreadRenderContext(), x, y, projection, view, viewport, results);
    if (!results.object) return null;

    return [ results.object, results.position ];
  }

  /**
   * The texture coordinate under a screen pixel. Carbon PickObjectUV
   * (Tr2InteriorScene.h:253-260; Tr2InteriorScene_Blue.cpp:425-426): a PICK_UV
   * pick through ITr2PickableScene::PickObject.
   *
   * @adapted awaited, as `PickObject` is.
   * @param {number} x Pixel column in the viewport.
   * @param {number} y Pixel row in the viewport.
   * @param {TriProjection} projection The camera projection.
   * @param {TriView} view The camera view.
   * @param {TriViewport} viewport The viewport the pixel is in.
   * @returns {Promise<number[]>} The UV, [0, 0] when nothing was hit (Carbon's default Vector2).
   */
  async PickObjectUV(x, y, projection, view, viewport)
  {
    const results = { components: ITr2PickableScene.PickComponent.PICK_UV, object: null, uv: [ 0, 0 ] };
    await ITr2PickableScene.prototype.PickObject.call(this, Tr2RenderContext_GetMainThreadRenderContext(), x, y, projection, view, viewport, results);
    return results.uv;
  }

  /**
   * Carbon SetupTransformsForPicking (h:216, cpp:1196-1227): the camera's view
   * and projection, then the projection narrowed to the picked pixel - for an
   * orthographic camera a one-pixel off-centre box, otherwise scaled so the
   * viewport covers one pixel and translated to centre on the pick ray.
   *
   * @implemented
   * @param {number} fx Pick position in projection space, x.
   * @param {number} fy Pick position in projection space, y.
   * @param {TriProjection} projection The camera projection.
   * @param {TriView} view The camera view.
   * @param {TriViewport} viewport The viewport picked in.
   * @returns {void}
   * @carbon
   */
  SetupTransformsForPicking(fx, fy, projection, view, viewport)
  {
    Tr2Renderer.SetViewTransform(view.GetTransform(Tr2InteriorScene.pickingScratch.transform));
    projection.SetProjection();
    if (Tr2Renderer.GetCurrentProjectionType() === PROJECTION_TYPE.PT_ORTHOGONAL)
    {
      fx *= Tr2Renderer.GetOrthoWidth() / 2;
      fy *= Tr2Renderer.GetOrthoHeight() / 2;
      const metersPerPixel = (Tr2Renderer.GetOrthoWidth() / viewport.width) / 2;
      Tr2Renderer.SetOrthoProjection__LeftRightBottomTop(fx - metersPerPixel, fx + metersPerPixel,
        fy - metersPerPixel, fy + metersPerPixel, Tr2Renderer.GetFrontClip(), Tr2Renderer.GetBackClip());
    }
    else
    {
      const scaling = [ viewport.width, viewport.height ];
      Tr2Renderer.AdjustProjection(scaling, [ -fx * scaling[0], -fy * scaling[1] ]);
    }
  }

  /**
   * Carbon GetPickingObjectsToRender(dirWorld) (h:217, cpp:1229-1238): the
   * objects a picking visibility query finds, at the current field of view
   * and aspect.
   *
   * @adapted every pick runs the query. Carbon returns a non-empty list from
   *   an earlier query as it is (cpp:1231-1237; the list is cleared only by the
   *   fov overload, cpp:1257), so every pick after the first reuses the first
   *   pick's candidates, culled to that pick's view: an object added later, or
   *   outside the first pick's view, is never a candidate, and a removed one
   *   stays in the list. Carbon defect CE-227; fixed here, for character swaps and a moving camera.
   * @param {vec3} dirWorld The pick ray's world direction.
   * @param {Tr2RenderContext} [_context] The base class's context argument, unused here.
   * @returns {object[]} The renderables to pick among.
   * @carbon
   */
  GetPickingObjectsToRender(dirWorld, _context)
  {
    return this.GetPickingObjectsToRender__FovAspect(dirWorld, Tr2Renderer.GetFieldOfView(), Tr2Renderer.GetAspectRatio());
  }

  /**
   * Carbon GetPickingObjectsToRender(dirWorld, fov, aspect) (h:218,
   * cpp:1240-1262): a PICKING_QUERY visibility resolve from the eye, looking
   * down the pick ray, collecting the visible renderables.
   *
   * Carbon builds the view with XMMatrixLookAtLH(eye, eye - dirWorld, +Y),
   * which mat4.lookAtD3D reproduces element for element, and the projection
   * with PerspectiveFovMatrix (mat4.perspectiveFovCarbon). Its TriFrustum
   * fields are set and only its near and far clip are read (cpp:1243-1247, 1254), so none is built here.
   *
   * @implemented
   * @param {vec3} dirWorld The pick ray's world direction.
   * @param {number} fov Vertical field of view, radians.
   * @param {number} aspect Width over height.
   * @returns {object[]} The renderables to pick among.
   * @carbon
   */
  GetPickingObjectsToRender__FovAspect(dirWorld, fov, aspect)
  {
    const { view, projection, focus, up } = Tr2InteriorScene.pickingScratch;
    const eye = Tr2Renderer.GetViewPosition();
    vec3.subtract(focus, eye, dirWorld);
    vec3.set(up, 0, 1, 0);
    mat4.lookAtD3D(view, eye, focus, up);
    mat4.perspectiveFovCarbon(projection, fov, aspect, Tr2Renderer.GetFrontClip(), Tr2Renderer.GetBackClip());
    this._visibleObjects.length = 0;
    this._visibilityQueryType = VisibilityQueryType.PICKING_QUERY;
    this._ResolveVisibility(view, projection, false);
    return this._visibleObjects;
  }

  /**
   * Carbon SetPerFrameDataForPicking (h:220, cpp:1264-1274): populates and
   * binds the per-frame pixel and vertex shader data for the picking pass.
   *
   * @adapted Picking renews JS device residency instead of native constructor registration.
   * @param {Tr2RenderContext} renderContext The context the pick renders on.
   * @returns {void}
   * @carbon
   */
  SetPerFrameDataForPicking(renderContext)
  {
    this.KeepAlive();
    this._PopulatePerFramePSData(this._perFramePSData, renderContext);
    this._PopulatePerFrameVSData(this._perFrameVSData);
    const vs = this._perFrameVSData.GetData(), ps = this._perFramePSData.GetData();
    Tr2RenderUtils.fillAndSetConstants(this._perFrameVSBuffer, vs, vs.byteLength, 1 << ShaderType.VERTEX_SHADER, PER_FRAME_VS, renderContext);
    Tr2RenderUtils.fillAndSetConstants(this._perFramePSBuffer, ps, ps.byteLength, 1 << ShaderType.PIXEL_SHADER, PER_FRAME_PS, renderContext);
  }

  /**
   * Carbon GetOpaquePickingBatchAccumulator (h:222, cpp:1342-1345).
   *
   * @implemented
   * @returns {TriRenderBatchAccumulator} The scene's opaque picking batches.
   * @carbon
   */
  GetOpaquePickingBatchAccumulator()
  {
    return this._opaquePickingBatches;
  }

  /**
   * Carbon GetPickingBatchAccumulator (h:223, cpp:1347-1350).
   *
   * @implemented
   * @returns {TriRenderBatchAccumulator} The scene's picking-area batches.
   * @carbon
   */
  GetPickingBatchAccumulator()
  {
    return this._pickingBatches;
  }

  /**
   * Carbon RenderPickingAreasForComponents (h:225-228): picking areas always draw.
   *
   * @implemented
   * @param {number} _pass The pass's PickComponent bits.
   * @returns {boolean} Always true.
   * @carbon
   */
  RenderPickingAreasForComponents(_pass)
  {
    return true;
  }

  /**
   * Carbon GetPickBuffer (h:229-232).
   *
   * @implemented
   * @returns {Tr2PickBuffer} The scene's one-pixel float pick target.
   * @carbon
   */
  GetPickBuffer()
  {
    return this._pickBuffer;
  }

  /**
   * Carbon GetRequiredPasses (h:233, cpp:1366-1378): object, area, position
   * and UV together take two passes (UV second); anything else takes one.
   *
   * @adapted returns the passes' PickComponent masks, where Carbon writes them
   *   to an output array and returns the count (as Tr2PrimitiveScene's port does).
   * @param {number} requestedComponents The requested PickComponent bits.
   * @returns {number[]} The PickComponent bits each pass renders.
   * @carbon
   */
  GetRequiredPasses(requestedComponents)
  {
    const { PICK_OBJECT, PICK_AREA, PICK_POSITION, PICK_UV } = ITr2PickableScene.PickComponent;
    const all = PICK_OBJECT | PICK_AREA | PICK_POSITION | PICK_UV;
    if ((requestedComponents & all) === all) return [ PICK_OBJECT | PICK_AREA | PICK_POSITION, PICK_UV ];
    return [ requestedComponents ];
  }

  /**
   * Carbon DecodeBufferPixel (h:234, cpp:1381-1414): the object id is blue
   * plus a half, minus one; a UV pass reads u from red and v from alpha, with
   * depth (when position was asked for too) or the area id in green; otherwise
   * green is the area id and red the depth.
   *
   * @adapted reads the four little-endian floats from the mapped bytes, where
   *   Carbon casts the pixel pointer.
   * @param {Uint8Array} data The pixel's 16 bytes: blue, green, red, alpha floats.
   * @param {number} pass The pass's PickComponent bits.
   * @param {object} results Receives objectId, areaId, depth and uv.
   * @returns {void}
   * @carbon
   */
  DecodeBufferPixel(data, pass, results)
  {
    const { PICK_POSITION, PICK_UV } = ITr2PickableScene.PickComponent;
    const pixel = new DataView(data.buffer, data.byteOffset, 16);
    const b = pixel.getFloat32(0, true), g = pixel.getFloat32(4, true);
    const r = pixel.getFloat32(8, true), a = pixel.getFloat32(12, true);
    // (unsigned short)( b + 0.5f ), then decremented as an unsigned short.
    results.objectId = ((Math.trunc(b + 0.5) & 0xffff) - 1) & 0xffff;
    if (pass & PICK_UV)
    {
      results.uv = [ r, a ];
      if (pass & PICK_POSITION) results.depth = g;
      else results.areaId = Math.trunc(g + 0.5) & 0xffff;
    }
    else
    {
      results.areaId = Math.trunc(g + 0.5) & 0xffff;
      results.depth = r;
    }
  }

  /**
   * Carbon RebuildSceneData (h:106, cpp:1427-1445): rebuild dynamic membership
   * and its unique pending-load set without replacing the authored list.
   *
   * @implemented
   * @returns {void}
   */
  RebuildSceneData()
  {
    // Incarna's scene rebuilt its cells first (Interior/Tr2InteriorScene.cpp:2339-2346 at trinity 24d033fa~1).
    for (const cell of this.cells) cell.RebuildInternalData();
    this._dynamicsPendingLoad.length = 0;
    for (const dynamic of this.dynamics)
    {
      dynamic.RemoveFromScene();
      for (const cell of this.cells) cell.RemoveDynamic(dynamic);
      if (!dynamic.AddToScene(this.clothScene) && !this._dynamicsPendingLoad.includes(dynamic))
        this._dynamicsPendingLoad.push(dynamic);
    }
  }

  /**
   * Carbon RemoveDynamic (h:115, cpp:1026-1046): remove scene membership and
   * pending load. Blue-list removal also delivers the native observer callback.
   *
   * @implemented
   * @param {ITr2InteriorDynamic|null} dynamic Dynamic object to remove.
   * @returns {void}
   */
  RemoveDynamic(dynamic)
  {
    const index = this.dynamics.FindKey(dynamic);
    if (index === -1)
    {
      CcpLog.CCP_LOG("Tr2InteriorScene::RemoveDynamic() - interiorDynamic not found in the scene!");
      return;
    }

    // Bug (Tr2InteriorScene.cpp:1026-1046, :232-256; Carbon known defect CE-338): the list removal below calls
    // RemoveFromScene again.
    dynamic.RemoveFromScene();
    // Incarna's scene also took it out of every cell (Interior/Tr2InteriorScene.cpp:1311-1315 at trinity 24d033fa~1).
    for (const cell of this.cells) cell.RemoveDynamic(dynamic);
    this.dynamics.Remove(index);

    const pending = this._dynamicsPendingLoad.indexOf(dynamic);
    if (pending !== -1) this._dynamicsPendingLoad.splice(pending, 1);
  }

  /**
   * Carbon RemoveLightSource (h:111, cpp:964-984): remove a present light and
   * mark the shadow maps dirty (cpp:983), as the Blue-list observer also does (cpp:227-230).
   *
   * @implemented
   * @param {ITr2InteriorLight|null} lightSource Light to detach.
   * @returns {void}
   */
  RemoveLightSource(lightSource)
  {
    if (!lightSource)
    {
      CcpLog.CCP_LOGERR("Attempt to remove a NULL light source from interior scene!");
      return;
    }
    const index = this.lights.FindKey(lightSource);
    if (index === -1)
    {
      CcpLog.CCP_LOGERR("Tr2InteriorScenel::RemoveLightSource() - interiorLightSource not found in the scene!");
      return;
    }
    // Incarna's scene also took it out of every cell (Interior/Tr2InteriorScene.cpp:1248-1252 at trinity 24d033fa~1).
    for (const cell of this.cells) cell.RemoveLight(lightSource);
    this.lights.Remove(index);
    this._shadowMapsDirty = true;
  }

  /**
   * Carbon Update (h:75, cpp:401-482): once per simulation time, publishes this scene's own sun direction (negated,
   * normalized), sun diffuse and specular colours, ambient colour and the camera position into the shared variables
   * its shaders read (Sun.DirWorld, Sun.WodDiffuseColor, Sun.SpecularColor, Scene.AmbientColor, Camera.eyePosWorld),
   * so each scene renders with its own values; then updates its curve sets and its cells' bounding boxes, retries
   * dynamics still waiting to join the scene, updates its cells, runs every dynamic's PrePhysicsUpdate and then
   * PostPhysicsUpdate (cpp:453-473), each given the cloth scene, and updates its lights; then runs the cloth scene's
   * PostUpdate, as at trinity dbc510a98~1 (Interior/Tr2InteriorScene.cpp:395-398), which also made a cloth scene first
   * when it had none (:301-305).
   *
   * @adapted keeps Incarna's cell steps (Interior/Tr2InteriorScene.cpp:357-400 at trinity 24d033fa~1); Carbon has no cells.
   * @param {number} realTime Real time in Blue ticks.
   * @param {number} simTime Simulation time in Blue ticks.
   * @returns {void}
   * @carbon
   */
  Update(realTime, simTime)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2InteriorScene::Update");
    try
    {
      if (simTime === this._lastUpdateTime) return;

      this._lastUpdateTime = simTime;

      const vec3_0 = Tr2InteriorScene.scratch.vec3_0;
      vec3.normalize(vec3_0, this.sunDirection);
      vec3.negate(vec3_0, vec3_0);
      this._sunDirectionVar.SetValue(vec3_0);
      this._sunDiffuseColorVar.SetValue(this.sunDiffuseColor);
      this._sunSpecularColorVar.SetValue(this.sunSpecularColor);
      this._ambientColorVar.SetValue(this.ambientColor);
      this._cameraPosVar.SetValue(Tr2Renderer.GetViewPosition());

      const curvesZone = TelemetryZone.begin(TrinityTelemetryCategory(), "UpdateCurves");
      for (let i = 0; i < this.curveSets.length; i++) this.curveSets[i].Update__RealTimeSimTime(realTime, simTime);
      TelemetryZone.end(curvesZone);

      // Incarna's scene updated its cells' boxes here, "so lights and dynamics can add on the first Update call"
      // (Interior/Tr2InteriorScene.cpp:357-364 at trinity 24d033fa~1).
      for (const cell of this.cells) cell.UpdateBoundingBox();

      const pendingLoadsZone = TelemetryZone.begin(TrinityTelemetryCategory(), "PendingLoads");
      const added = [];
      for (let i = 0; i < this._dynamicsPendingLoad.length; i++)
      {
        if (this._dynamicsPendingLoad[i].AddToScene(this.clothScene)) added.push(this._dynamicsPendingLoad[i]);
      }
      for (let i = 0; i < added.length; i++)
      {
        const index = this._dynamicsPendingLoad.indexOf(added[i]);
        if (index !== -1) this._dynamicsPendingLoad.splice(index, 1);
      }
      TelemetryZone.end(pendingLoadsZone);

      // Incarna's cells then updated their statics and republished their maps, before the dynamics' pre- and post-physics
      // (cpp:393-427 at trinity 24d033fa~1).
      // Its UpdateLights, UpdateDynamics and UpdateCells, which tested lights and dynamics against cells, are not ported.
      for (const cell of this.cells) cell.Update(simTime);

      // Carbon (cpp:453-473): every dynamic's pre-physics update, then every post-physics update, once per scene update;
      // Carbon moved them here from the cells so a skinned object crossing a portal ticks once.
      const prePhysicsZone = TelemetryZone.begin(TrinityTelemetryCategory(), "PrePhysicsUpdate");
      for (let i = 0; i < this.dynamics.length; i++) this.dynamics[i].PrePhysicsUpdate(simTime);
      TelemetryZone.end(prePhysicsZone);
      const postPhysicsZone = TelemetryZone.begin(TrinityTelemetryCategory(), "PostPhysicsUpdate");
      for (let i = 0; i < this.dynamics.length; i++) this.dynamics[i].PostPhysicsUpdate(simTime, this.clothScene);
      TelemetryZone.end(postPhysicsZone);

      const lightsZone = TelemetryZone.begin(TrinityTelemetryCategory(), "Update");
      for (let i = 0; i < this.lights.length; i++) this.lights[i].Update(simTime);
      TelemetryZone.end(lightsZone);

      // Interior/Tr2InteriorScene.cpp:395-398 at trinity dbc510a98~1: a cloth scene steps after the dynamics.
      if (this.clothScene !== null) this.clothScene.PostUpdate(simTime);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * The script `UpdateScene`: Carbon maps it to the glue UpdateSceneFromScript (Tr2InteriorScene_Blue.cpp:461-465;
   * h:116, cpp:1447-1450), whose body runs Update with one time for both clocks.
   *
   * @implemented
   * @param {number} time The current time in Blue ticks.
   * @returns {void}
   */
  UpdateScene(time)
  {
    this.Update(time, time);
  }

  /**
   * Native depth-stencil owner, replaced whenever shadow targets are rebuilt.
   *
   * @carbon
   */
  _lightDepthStencil = null;

  /**
   * m_shadowMapsDirty (Tr2InteriorScene.h:158), true from construction (cpp:140). Set by a shadowSize or shadowCount
   * change (cpp:216-219), a lights list change (cpp:227-230), AddLightSource (cpp:953) and RemoveLightSource
   * (cpp:983); cleared by SetupShadowMaps (cpp:658), which RenderShadows calls while it is set (cpp:716-719).
   *
   * @carbon
   */
  _shadowMapsDirty = true;

  /**
   * m_perFrameVSBuffer (Tr2InteriorScene.h:304).
   * Carbon replaces it in ReleaseResources(TRISTORAGE_ALL), cpp:283-290.
   *
   * @carbon
   */
  _perFrameVSBuffer = new Tr2ConstantBufferAL();

  /**
   * Carbon Render (h:76, cpp:484-496): forward, debug, then clear active lights. The cloth scene's PreRender runs first,
   * as at trinity dbc510a98~1, where Render ran the visibility query, then PreRender, then the forward render
   * (Interior/Tr2InteriorScene.cpp:413-422); current Carbon runs the query inside the forward render.
   *
   * @implemented
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {void}
   * @carbon
   */
  Render(renderContext)
  {
    if (this.clothScene !== null) this.clothScene.PreRender(this._lastUpdateTime);
    this._RenderFullForward(renderContext);
    this.RenderDebugInfo__RenderContext(renderContext);
    this._activeLightSet.Clear();
  }

  /**
   * Carbon RenderPass (h:81, cpp:909-921) only renders the main pass.
   *
   * @implemented
   * @param {number} pass The pass to render (`ITr2MultiPassScene.PassType`); only `RP_MAIN_RENDER` draws.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {number} `ITr2MultiPassScene.RenderPassResult.PASS_RESULT_OK`, for every pass.
   * @carbon
   */
  RenderPass(pass, renderContext)
  {
    if (pass === ITr2MultiPassScene.PassType.RP_MAIN_RENDER) this.Render(renderContext);
    return ITr2MultiPassScene.RenderPassResult.PASS_RESULT_OK;
  }

  /**
   * Carbon SetRenderBackgroundCubeMap (h:104, cpp:924-927).
   *
   * @implemented
   * @param {boolean} renderBackgroundCubeMap Whether the forward pass draws the background effect.
   * @returns {void}
   * @carbon
   */
  SetRenderBackgroundCubeMap(renderBackgroundCubeMap)
  {
    this._renderBackgroundCubeMap = renderBackgroundCubeMap;
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): SetVisibilityResults (Interior/Tr2InteriorScene.cpp:571-574).
   * Current Carbon dropped it; nothing calls this setter now. Does not run or clear a query.
   * @implemented
   * @param {Tr2VisibilityResults|null} visibilityResults The result set to retain.
   * @returns {void}
   * @carbon
   */
  SetVisibilityResults(visibilityResults)
  {
    this.visibilityResults = visibilityResults;
  }

  /**
   * Carbon VisibilityQuery (h:83, cpp:507-553): choose LOD before culling.
   *
   * @implemented
   * @param {Tr2VisibilityResults|null} results The result set the query fills and the scene keeps; null logs an
   *   error and runs no query.
   * @param {Tr2RenderContext} renderContext The frame's context, whose viewport the LOD frustum uses.
   * @returns {void}
   * @carbon
   */
  VisibilityQuery(results, renderContext)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2InteriorScene::VisibilityQuery");
    try
    {
      if (!results)
      {
        CcpLog.CCP_LOGERR("Attempt to issue a visibility query on an interior scene with a NULL result set!");
        return;
      }
      this.visibilityResults = results;
      results.Clear();

      const { frustum_0 } = Tr2InteriorScene.scratch;
      frustum_0.DeriveFrustum(Tr2Renderer.GetViewTransform(), Tr2Renderer.GetViewPosition(), Tr2Renderer.GetProjectionTransform(), renderContext.GetEffectStateManager().GetViewport());
      const dynamics = this.dynamics, size = dynamics.length;
      for (let i = 0; i < dynamics.length; i++)
      {
        const dynamic = dynamics[i];
        if (size !== this.dynamics.length) CcpLog.CCP_LOGERR("VisibilityQuery-m_dynamics changed size while we iterated over it! (before setlod)");
        if (!dynamic) CcpLog.CCP_LOGERR("VisibilityQuery-null pointer in m_dynamics");
        dynamic.SetLOD(frustum_0);
        if (size !== this.dynamics.length) CcpLog.CCP_LOGERR("VisibilityQuery-m_dynamics changed size while we iterated over it! (after setlod)");
      }
      this._visibilityQueryType = VisibilityQueryType.PRIMARY_QUERY;
      this._ResolveVisibility(Tr2Renderer.GetViewTransform(), Tr2Renderer.GetProjectionTransform(), true);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon ResolveVisibility (h:144, cpp:555-581); maxDepth is unused natively.
   *
   * @implemented
   * @param {mat4} view The view transform.
   * @param {mat4} projection The projection transform.
   * @param {number|boolean} _maxDepth Unused.
   * @returns {void}
   * @carbon
   */
  _ResolveVisibility(view, projection, _maxDepth)
  {
    const { frustum_1, viewport_0, mat4_0, mat4_1, vec3_0 } = Tr2InteriorScene.scratch;
    mat4.invert(mat4_0, view);
    vec3.set(vec3_0, mat4_0[12], mat4_0[13], mat4_0[14]);
    frustum_1.DeriveFrustum(view, vec3_0, projection, viewport_0);
    this._OnQueryBegin();
    // Incarna's scene tested every cell's statics first (Interior/Tr2InteriorScene.cpp:582-596 at trinity 24d033fa~1).
    for (const cell of this.cells)
      for (const interiorStatic of cell.statics)
        if (interiorStatic.IsInFrustum(frustum_1, mat4_1)) this._OnInstanceVisible(interiorStatic, mat4_1);
    // Indexed: a for...of over a BlueList allocates an iterator.
    const dynamics = this.dynamics, lights = this.lights;
    for (let i = 0; i < dynamics.length; i++)
      if (dynamics[i].IsInFrustum(frustum_1, mat4_1)) this._OnInstanceVisible(dynamics[i], mat4_1);
    for (let i = 0; i < lights.length; i++)
      if (lights[i].IsInFrustum(frustum_1, mat4_1)) this._OnInstanceVisible(lights[i], mat4_1);
  }

  /**
   * Carbon OnQueryBegin (h:128, cpp:1054-1063).
   *
   * @implemented
   * @carbon
   */
  _OnQueryBegin()
  {
    // Carbon's event is a default-constructed value the results copy (cpp:1056-1062): one scratch event, reset.
    const event = Tr2InteriorScene.scratch.event_0.Assign(Tr2VisibilityEvent.DEFAULT);
    event.eventType = Tr2VisibilityEvent.EventType.QUERY_BEGIN;
    if (this._visibilityQueryType === VisibilityQueryType.PRIMARY_QUERY)
      this.visibilityResults.AddVisibilityEvent(event);
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): OnQueryEnd (Interior/Tr2InteriorScene.cpp:1388-1397).
   * Current Carbon dropped it; nothing calls this hook now. Existing query and gather paths are unchanged.
   * @implemented
   * @protected
   * @returns {void}
   * @carbon
   */
  _OnQueryEnd()
  {
    const event = Tr2InteriorScene.scratch.event_0.Assign(Tr2VisibilityEvent.DEFAULT);
    event.eventType = Tr2VisibilityEvent.EventType.QUERY_END;
    if (this._visibilityQueryType === VisibilityQueryType.PRIMARY_QUERY)
      this.visibilityResults.AddVisibilityEvent(event);
  }

  /**
   * Carbon (Incarna, trinity 24d033fa~1): LogNextVisibilityQuery (Interior/Tr2InteriorScene.h:285).
   * Current Carbon dropped it; nothing calls this declaration now.
   * @notImplemented The Incarna donor declares this method but supplies no implementation.
   * @private
   * @returns {void}
   * @throws {Error} Until a donor implementation is identified.
   * @carbon
   */
  _LogNextVisibilityQuery()
  {
    throw new Error("Tr2InteriorScene.LogNextVisibilityQuery is not implemented: the Incarna donor has no body.");
  }

  /**
   * Carbon OnInstanceVisible (h:129, cpp:1065-1084), copying the native matrix value.
   *
   * @implemented
   * @param {ITr2InteriorCullable} cullable The visible object.
   * @param {mat4} objectToWorld Its object-to-world matrix, copied into the event.
   * @returns {void}
   * @carbon
   */
  _OnInstanceVisible(cullable, objectToWorld)
  {
    const event = Tr2InteriorScene.scratch.event_0.Assign(Tr2VisibilityEvent.DEFAULT);
    event.eventType = Tr2VisibilityEvent.EventType.INSTANCE_VISIBLE;
    event.userData = cullable;
    mat4.copy(event.objectToWorldMatrix, objectToWorld);
    if (this._visibilityQueryType === VisibilityQueryType.PRIMARY_QUERY)
      this.visibilityResults.AddVisibilityEvent(event);
    else if (this._visibilityQueryType === VisibilityQueryType.PICKING_QUERY)
    {
      const renderable = BeClasses.DynamicCast(cullable, ITr2Renderable);
      if (renderable) this._visibleObjects.push(renderable);
    }
  }

  /**
   * Carbon DoQueryBegin (h:135, cpp:1099-1111) includes every scene light.
   *
   * @implemented
   * @param {Tr2VisibilityEvent} _event The query-begin event; unused.
   * @returns {void}
   * @carbon
   */
  _DoQueryBegin(_event)
  {
    this._activeLightSet.Clear();
    const { vec3_1 } = Tr2InteriorScene.scratch;
    vec3.zero(vec3_1);
    const lights = this.lights;
    for (let i = 0; i < lights.length; i++) this._activeLightSet.AddLight(lights[i], vec3_1);
  }

  /**
   * Carbon DoInstanceVisible (h:137, cpp:1124-1156): opaque, decal, then blend.
   *
   * @adapted each batch group's key is made once (`batchKeys`), as `_ConstructKey` allocates a BigInt where Carbon's int64 is free
   * @param {Tr2VisibilityEvent} event The instance-visible event: the object and its object-to-world matrix.
   * @returns {void}
   * @carbon
   */
  _DoInstanceVisible(event)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "DoInstanceVisible");
    try
    {
      const interior = BeClasses.DynamicCast(event.userData, ITr2Interior);
      const renderable = BeClasses.DynamicCast(event.userData, ITr2Renderable);
      if (!interior || !renderable) return;
      const batches = this._primaryRenderBatches;
      const data = interior.GetPerObjectDataWithPerInstanceLighting(batches, this._activeLightSet, event.objectToWorldMatrix);
      if (!batches) return;

      batches.SetRenderingMode(RenderingMode.RM_OPAQUE);
      batches.SetUserData(Tr2InteriorScene.batchKeys.opaque);
      renderable.GetBatches(batches, TriBatchType.TRIBATCHTYPE_OPAQUE, data);
      batches.SetRenderingMode(RenderingMode.RM_DECAL);
      batches.SetUserData(Tr2InteriorScene.batchKeys.decal);
      renderable.GetBatches(batches, TriBatchType.TRIBATCHTYPE_DECAL, data);
      batches.SetRenderingMode(RenderingMode.RM_ALPHA);
      batches.SetUserData(Tr2InteriorScene.batchKeys.blend);
      renderable.GetBatches(batches, TriBatchType.TRIBATCHTYPE_TRANSPARENT, data);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon GatherFullForwardBatches (h:140, cpp:1168-1193).
   *
   * @implemented
   * @param {Tr2VisibilityResults|null} results The visibility results whose events are gathered; null gathers
   *   nothing.
   * @returns {void}
   * @carbon
   */
  _GatherFullForwardBatches(results)
  {
    if (!results) return;
    const events = results.GetEvents(), count = results.GetNumVisibilityEvents();
    for (let i = 0; i < count; i++)
    {
      const event = events[i];
      if (event.eventType === Tr2VisibilityEvent.EventType.QUERY_BEGIN) this._DoQueryBegin(event);
      else if (event.eventType === Tr2VisibilityEvent.EventType.INSTANCE_VISIBLE) this._DoInstanceVisible(event);
    }
  }

  /**
   * Carbon ConstructKey (h:241, cpp:1276-1283); BigInt retains all 64 bits.
   *
   * @adapted a JavaScript number keeps 53 integer bits, so the int64 key is a BigInt wrapped to 64 signed bits.
   * @param {number} objectGroup The object group, in bits 48 and up.
   * @param {number} batchGroup The `Tr2InteriorBatchGroup`, from bit 32.
   * @returns {bigint} The 64-bit signed sort key.
   * @carbon
   */
  _ConstructKey(objectGroup, batchGroup)
  {
    return BigInt.asIntN(64, (BigInt(objectGroup >>> 0) << 48n) | (BigInt(batchGroup) << 32n));
  }

  /**
   * Carbon PopulatePerFrameVSData (h:245, cpp:1285-1295).
   *
   * @adapted reads the sun direction through the scene's member, the variable Carbon's function-static handle finds once (cpp:64-74), which a reset global store would leave stale
   * @param {RawData} data The per-frame vertex data (`Tr2PerFrameVSData`): the frame's transforms and the sun
   *   direction.
   * @returns {void}
   * @carbon
   */
  _PopulatePerFrameVSData(data)
  {
    Tr2ConstantBufferFormats.tr2PopulatePerFrameVSDataTransformations(data);
    this._sunDirectionVar.GetValue(data.Get("sunDirWorld"));
  }

  /**
   * Carbon PopulatePerFramePSData (h:244, cpp:1297-1340).
   *
   * @adapted gl-matrix reverses composition; the ESM exposes target dimensions
   *   as fields. Viewport arithmetic rounds at native float operation boundaries.
   *   The sun and ambient values are read through the scene's members, the variables Carbon's function-static handles
   *   find once (cpp:64-111), which a reset global store would leave stale.
   * @param {RawData} data The per-frame pixel data (`Tr2PerFramePSData`), zeroed and then filled.
   * @param {Tr2RenderContext} renderContext The frame's context, whose viewport and target size are read.
   * @returns {void}
   * @carbon
   */
  _PopulatePerFramePSData(data, renderContext)
  {
    const { mat4_0 } = Tr2InteriorScene.scratch;
    data.Zero();
    mat4.multiply(mat4_0, Tr2Renderer.GetProjectionTransform(), Tr2Renderer.GetViewTransform());
    data.SetAndTranspose("ViewProjectionMat", mat4_0);
    data.SetWithoutTransposing("ViewInverseTransposeMat", Tr2Renderer.GetInverseViewTransform());
    mat4.invert(mat4_0, mat4_0);
    data.SetAndTranspose("ViewProjInverse", mat4_0);

    const esm = renderContext.GetEffectStateManager();
    const viewport = esm.GetViewport();
    const width = Math.fround(esm.renderTargetWidth), height = Math.fround(esm.renderTargetHeight);
    const viewPort = data.Get("viewPort");
    viewPort[0] = Math.fround(viewport.width) / width;
    viewPort[1] = Math.fround(viewport.height) / height;
    viewPort[2] = Math.fround(Math.fround(viewport.x) / width) + Math.fround(0.5 / width);
    viewPort[3] = Math.fround(Math.fround(viewport.y) / height) + Math.fround(0.5 / height);

    this._sunDiffuseColorVar.GetValue(data.Get("sunDiffuseColor"));
    this._sunSpecularColorVar.GetValue(data.Get("sunSpecularColor"));
    this._ambientColorVar.GetValue(data.Get("sceneAmbientColor"));
    this._sunDirectionVar.GetValue(data.Get("sunDirWorld"));
    data.Set("cullDirection", 1);
    data.Set("shScale", 0);
    data.Set("shadowCount", this.shadowCount);
    data.Set("invShadowSize", 1 / Math.fround(this.shadowSize));
    data.Set("sceneFogColor", this.fogColor);
    data.Set("maxFogAmount", this.maxFogAmount);
    data.Set("maxFogDistance", this.maxFogDistance);
    data.Set("minFogDistance", this.minFogDistance);
  }

  /**
   * Carbon RenderFullForward (h:146, cpp:583-654).
   *
   * @adapted Rendering renews JS device residency; the allocator belongs to the active JS context, so bind it here.
   *   Profiling markers are omitted. Carbon's variable-store line
   *   (cpp:599) is `_UpdateVariableStore`, which also publishes our names and renews the cube's owner link.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {void}
   * @carbon
   */
  _RenderFullForward(renderContext)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2InteriorScene::RenderFullForward");
    this.KeepAlive();
    if (!this.visibilityResults) this.visibilityResults = new Tr2VisibilityResults();
    this._primaryRenderBatches.SetTriPoolAllocator(renderContext.GetTriPoolAllocator());
    // Update variable store (cpp:598-599).
    this._UpdateVariableStore();
    this._RenderShadows(renderContext);
    this.VisibilityQuery(this.visibilityResults, renderContext);
    this._GatherFullForwardBatches(this.visibilityResults);

    // Native legacy ordering reverses each consecutive equal-depth run before sorting.
    // Fix (Tr2InteriorScene.cpp:609-632; Carbon known defect CE-501): kept as Carbon has it; against the client's
    // arbitrary mesh order it drew lashes and brows over hair and glasses on some characters, so the avatar
    // puts its hair and accessories meshes first (CjsAvatarDataBuildStep.meshesFirst).
    const batches = this._primaryRenderBatches.GetBatches();
    for (let start = 0; start < batches.length;)
    {
      if (batches[start].renderingMode !== RenderingMode.RM_ALPHA) { start++; continue; }
      let end = start + 1;
      while (end < batches.length && batches[start].depth === batches[end].depth) end++;
      for (let left = start, right = end - 1; left < right; left++, right--)
      {
        const batch = batches[left]; batches[left] = batches[right]; batches[right] = batch;
      }
      start = end;
    }

    this._PopulatePerFramePSData(this._perFramePSData, renderContext);
    this._PopulatePerFrameVSData(this._perFrameVSData);
    const vs = this._perFrameVSData.GetData(), ps = this._perFramePSData.GetData();
    Tr2RenderUtils.fillAndSetConstants(this._perFrameVSBuffer, vs, vs.byteLength, 1 << ShaderType.VERTEX_SHADER, PER_FRAME_VS, renderContext);
    Tr2RenderUtils.fillAndSetConstants(this._perFramePSBuffer, ps, ps.byteLength, 1 << ShaderType.PIXEL_SHADER, PER_FRAME_PS, renderContext);
    // Renew the effect owner before reading its shader; an expired resource slot must be reacquired.
    if (this._renderBackgroundCubeMap && this.backgroundEffect && this.backgroundEffect.IsGood())
      Tr2Renderer.drawCameraSpaceScreenQuad(renderContext, this.backgroundEffect.GetShaderStateInterface(), this.backgroundEffect);
    this._RenderGeometry(null, renderContext);
    this._primaryRenderBatches.Clear();
    TelemetryZone.end(zone);
  }

  /**
   * Carbon RenderShadows (h:148, cpp:707-833): one perspective shadow map per
   * spotlight among the first `shadowCount` lights, each drawn with every
   * batch's "Shadow" technique from the light, then bound to
   * SpotlightShadow{i}; the light keeps its view-projection for the avatar
   * shaders (Tr2InteriorLightSet copies it into spotLights[i]).
   *
   * @adapted Carbon's interior targets clear to depth 1 and test forward; the
   *   state manager's inverted depth test is turned off for the pass and
   *   restored after. The per-frame VS matrices come from the renderer's
   *   transforms, which hold the light's here, so Carbon's explicit
   *   ViewMat/ProjectionMat/ViewProjectionMat assignments (cpp:797-800) are the
   *   values _PopulatePerFrameVSData already writes.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @carbon
   */
  _RenderShadows(renderContext)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2InteriorScene::RenderShadows");
    try
    {
      if (!this.renderShadows) return;
      if (this._shadowMapsDirty || !this._lightDepthStencil) this.SetupShadowMaps(renderContext);

      const store = Tr2VariableStore.globalStore();
      if (this._noiseTexture) store.RegisterVariableInternal("NoiseMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._noiseTexture);

      const esm = renderContext.GetEffectStateManager();
      const { projection, view, viewProjection, position, target } = Tr2InteriorScene.shadowScratch;
      const lightView = new TriView();
      const lightProjection = new TriProjection();

      // The camera's frustum, for fitting each shadow map to the character.
      const cameraFrustum = new TriFrustum();
      cameraFrustum.DeriveFrustum(Tr2Renderer.GetViewTransform(), Tr2Renderer.GetViewPosition(), Tr2Renderer.GetProjectionTransform(), esm.GetViewport());

      for (let i = 0; i < 4; i++) this._shadowMapVars[i].SetValue(this._whiteTexture);

      Tr2Renderer.PushProjection();
      Tr2Renderer.PushViewTransform();
      esm.PushViewport();
      esm.PushRenderTarget();
      esm.PushDepthStencilBuffer(null);
      const inverted = esm.IsDepthTestInverted();
      esm.SetInvertedDepthTest(false);
      try
      {
        for (let i = 0; i < this.lights.length && i < this.shadowCount; i++)
        {
          // The render target might not be created yet (cpp:754-758).
          if (i >= this.lightRenderTargets.length) return;
          const light = BeClasses.DynamicCast(this.lights[i], Tr2InteriorLightSource);
          if (!light || light.coneAlphaOuter >= 90) continue;

          const fov = light.coneAlphaOuter * Math.PI / 90;
          lightProjection.PerspectiveFov(fov, 1, 0.1, light.radius);
          vec3.copy(position, light.position);
          vec3.add(target, light.position, light.coneDirection);
          lightView.SetLookAtPosition(position, target, Z_UP);

          if (this.optimizeShadows) this._MaximizeShadowMapUsage(lightProjection, lightView, cameraFrustum);

          // Reading the surfaces renews them. One the idle sweep freed has no surface until the device tick prepares
          // it; this light's shadow map is not drawn this frame, and binding nothing must not draw elsewhere.
          const renderTarget = this.lightRenderTargets[i];
          const surface = renderTarget.GetRenderTarget();
          const depth = this._lightDepthStencil.GetDepthStencil();
          if (!surface || !depth) continue;

          esm.SetRenderTarget(0, surface);
          esm.SetDepthStencilBuffer(depth);
          renderContext.Clear({ clearColor: true, clearDepth: true, color: 0xffffffff, depth: 1 });

          lightProjection.GetTransform(projection);
          lightView.GetTransform(view);
          Tr2Renderer.SetProjectionTransform(projection);
          Tr2Renderer.SetViewTransform(view);

          this.VisibilityQuery(this.visibilityResults, renderContext);
          this._GatherFullForwardBatches(this.visibilityResults);

          this._PopulatePerFramePSData(this._perFramePSData, renderContext);
          this._PopulatePerFrameVSData(this._perFrameVSData);
          this._perFramePSData.Set("radius", light.radius);

          // Carbon (row-vector): VP = view * projection, then VP * uvAdjust maps
          // [-1, 1] to [0, 1]; gl-matrix reverses both products. The shaders
          // read it transposed (cpp:799-806).
          mat4.multiply(viewProjection, projection, view);
          mat4.multiply(viewProjection, UV_ADJUST, viewProjection);
          mat4.transpose(light.viewProjection, viewProjection);

          const vs = this._perFrameVSData.GetData(), ps = this._perFramePSData.GetData();
          Tr2RenderUtils.fillAndSetConstants(this._perFrameVSBuffer, vs, vs.byteLength, 1 << ShaderType.VERTEX_SHADER, PER_FRAME_VS, renderContext);
          Tr2RenderUtils.fillAndSetConstants(this._perFramePSBuffer, ps, ps.byteLength, 1 << ShaderType.PIXEL_SHADER, PER_FRAME_PS, renderContext);

          this._primaryRenderBatches.Finalize();
          esm.ApplyStandardStates(RenderingMode.RM_OPAQUE);
          renderContext.RenderBatches(this._primaryRenderBatches, "Shadow");

          this._shadowMapVars[i].SetValue(renderTarget);
          this._primaryRenderBatches.Clear();
        }
      }
      finally
      {
        esm.SetInvertedDepthTest(inverted);
        esm.PopDepthStencilBuffer();
        esm.PopRenderTarget();
        esm.PopViewport();
        Tr2Renderer.PopViewTransform();
        Tr2Renderer.PopProjection();
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon MaximizeShadowMapUsage (h:150, cpp:297-394): with exactly one
   * character in the scene, narrows the light's projection to the screen-space
   * box of the character's clipped bounds, so the shadow map covers only it.
   *
   * @implemented
   * @param {TriProjection} projection The light's projection, narrowed in place.
   * @param {TriView} view The light's view.
   * @param {TriFrustum} frustum The camera frustum the bounds are clipped to.
   * @carbon
   */
  _MaximizeShadowMapUsage(projection, view, frustum)
  {
    let character = null;
    const dynamics = this.dynamics;
    for (let i = 0; i < dynamics.length; i++)
    {
      const found = BeClasses.DynamicCast(dynamics[i], Tr2SkinnedObject);
      if (!found) continue;
      if (character) return;
      character = found;
    }
    if (!character) return;

    const obb = character.GetClippedWorldBoundingObb(character.GetSkinningTransform(), frustum);
    if (!obb) return;

    const { fitProjection, fitView, fitViewProjection, fit: fitScratch, point, clip } = Tr2InteriorScene.shadowScratch;
    projection.GetTransform(fitProjection);
    view.GetTransform(fitView);
    // Carbon VP = view * projection (row-vector); gl-matrix reverses it.
    const viewProjection = mat4.multiply(fitViewProjection, fitProjection, fitView);
    let minX = 1, minY = 1, maxX = -1, maxY = -1;
    const x = obb.x, y = obb.y, z = obb.z, sizes = obb.sizes;
    for (let i = 0; i < 8; i++)
    {
      // Carbon's GetPoint (cpp:322-341): the centre moved along each axis by plus or minus its half size.
      vec4.set(point, obb.center[0], obb.center[1], obb.center[2], 1);
      let scale = (i & 1) !== 0 ? sizes[0] : -sizes[0];
      point[0] += scale * x[0]; point[1] += scale * x[1]; point[2] += scale * x[2];
      scale = (i & 2) !== 0 ? sizes[1] : -sizes[1];
      point[0] += scale * y[0]; point[1] += scale * y[1]; point[2] += scale * y[2];
      scale = (i & 4) !== 0 ? sizes[2] : -sizes[2];
      point[0] += scale * z[0]; point[1] += scale * z[1]; point[2] += scale * z[2];
      vec4.transformMat4(clip, point, viewProjection);
      if (clip[3] < 0.0001) continue;
      minX = Math.min(minX, clip[0] / clip[3]);
      minY = Math.min(minY, clip[1] / clip[3]);
      maxX = Math.max(maxX, clip[0] / clip[3]);
      maxY = Math.max(maxY, clip[1] / clip[3]);
    }
    minX = Math.max(-1, Math.min(1, minX)); maxX = Math.max(-1, Math.min(1, maxX));
    minY = Math.max(-1, Math.min(1, minY)); maxY = Math.max(-1, Math.min(1, maxY));
    if (minX >= maxX || minY >= maxY) return;

    const scaleX = 2 / (maxX - minX), scaleY = 2 / (maxY - minY);
    const biasX = (minX + maxX) / (minX - maxX), biasY = (minY + maxY) / (minY - maxY);
    // Carbon custom = projection * fit (row-vector); gl-matrix reverses it.
    const fit = mat4.set(fitScratch, scaleX, 0, 0, 0, 0, scaleY, 0, 0, 0, 0, 1, 0, biasX, biasY, 0, 1);
    projection.CustomProjection(mat4.multiply(fit, fit, fitProjection));
  }

  /**
   * Carbon RenderGeometry (h:222, cpp:835-853) submits through the normal context.
   *
   * @implemented
   * @param {Tr2Material|null} overrideEffect The material every batch draws with in place of its own; null for
   *   none.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {void}
   * @carbon
   */
  _RenderGeometry(overrideEffect, renderContext)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2InteriorScene::RenderGeometry");
    const esm = renderContext.GetEffectStateManager();
    esm.BeginManagedRendering();
    this._primaryRenderBatches.Finalize();
    esm.ApplyStandardStates(RenderingMode.RM_OPAQUE);
    renderContext.RenderBatchesWithOverride(this._primaryRenderBatches, overrideEffect);
    esm.ApplyStandardStates(RenderingMode.RM_ALPHA);
    esm.EndManagedRendering();
    TelemetryZone.end(zone);
  }

  /**
   * Acquires the background and native unshadowed spotlight texture, without
   * allocating shadow targets (cpp:182-186, 203-207), and registers the variables
   * of our `backgroundCubemapVariableNames`, holding the map, as the constructor
   * registers `EnvMap1` (cpp:146). The four variables retain the normal loading handle.
   *
   * @adapted constructor acquisition moves here so browser hosts can install their resource handlers before any request; the names a load sets fire no OnModified, so they are registered here, where a loaded scene first holds them.
   * @returns {boolean} Whether initialization was accepted.
   * @carbon
   */
  Initialize()
  {
    this.SetBackgroundCubemapResPath();
    this._RegisterBackgroundCubeMapVariables();
    this._whiteTexture = blue.resMan.GetResource("res:/texture/global/white.dds");
    this._noiseTexture = blue.resMan.GetResource("res:/texture/global/noise.png");
    for (let i = 0; i < 4; i++) this._shadowMapVars[i].SetValue(this._whiteTexture);
    return true;
  }

  /**
   * Carbon OnModified (cpp:209-222): reloads the background cube map for its path, and marks the shadow maps dirty
   * for a shadowSize or shadowCount change (cpp:216-219), so a size and count changed together rebuild once, at the
   * next shadow pass (RenderShadows, cpp:716-719).
   *
   * @adapted also registers the variables of our `backgroundCubemapVariableNames` when they change.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @param {string} name The modified member, by exposed name.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(name)
  {
    if (IsMatch(name, "backgroundCubemapPath")) this.SetBackgroundCubemapResPath();
    if (IsMatch(name, "backgroundCubemapVariableNames")) this._RegisterBackgroundCubeMapVariables();
    // Incarna's scene passed the visualize method to its cells (Interior/Tr2InteriorScene.cpp:244-250 at trinity 24d033fa~1).
    if (IsMatch(name, "visualizeMethod")) for (const cell of this.cells) cell.SetVisualizeMethod(this.visualizeMethod);
    if (IsMatch(name, "shadowSize") || IsMatch(name, "shadowCount")) this._shadowMapsDirty = true;
    return true;
  }

  /**
   * Acquires a shared texture through the installed or supplied resource host (cpp:1416-1424).
   * An empty native path clears the pointer; JS omits that request because its
   * resource manager rejects empty paths. The background effect is unchanged.
   *
   * @adapted the scene lets go of the old map and holds the new one through an owner link on the resMan it loads
   *   from, in place of Carbon's `Unlock` and smart pointer, and clears the variables publishing the old map until the
   *   next frame publishes the new one (`_UpdateVariableStore`).
   * @param {BlueResMan} [resMan=blue.resMan] The resource manager the map loads from.
   * @returns {void}
   * @carbon
   */
  SetBackgroundCubemapResPath(resMan = blue.resMan)
  {
    if (this.backgroundCubemapRes !== null) this.RemoveCachedData(this.backgroundCubemapRes);
    if (this.backgroundCubemapPath)
    {
      this.backgroundCubemapRes = resMan.GetResource(this.backgroundCubemapPath);
      if (this.backgroundCubemapRes !== null) this.backgroundCubemapRes.AddNotifyTarget(this);
    }
  }

  /**
   * Publishes the background cube map in the global store: Carbon's `m_backgroundCubeMapVar = m_backgroundCubeMapRes`
   * (cpp:599) under `EnvMap1`, and the same map under each of our `backgroundCubemapVariableNames`. Renews the map's
   * owner link, or requests the map again from its path when resMan expired the link (`RemoveCachedData`).
   *
   * The map published is chosen here, once, for every name: the background cube map. A reflection probe's cube
   * (Carbon's `Tr2ReflectionProbe`, as `EveSpaceScene::Initialize` takes `m_reflectionProbe->GetReflection()`,
   * Eve/EveSpaceScene.cpp:3181-3191) would be chosen in its place here.
   *
   * Ours: Carbon writes the one line inline; the further names are ours.
   * @returns {void}
   */
  _UpdateVariableStore()
  {
    if (this.backgroundCubemapRes === null && this.backgroundCubemapPath) this.SetBackgroundCubemapResPath();
    if (this.backgroundCubemapRes !== null) this.backgroundCubemapRes.IsGood(this);

    const cube = this.backgroundCubemapRes, variables = this._backgroundCubeMapVars;
    this._backgroundCubeMapVar.SetValue(cube);
    for (let i = 0; i < variables.length; i++) variables[i].SetValue(cube);
  }

  /**
   * Clears every variable publishing the background cube map, `EnvMap1` and our names, keeping their texture type,
   * as `EveSpaceScene::ClearVariableStore` clears its `EnvMap1` and `ReflectionMap` (Eve/EveSpaceScene.cpp:2984-2991).
   *
   * Ours: Carbon's interior scene never clears `EnvMap1`; here the store would otherwise keep the map after the scene
   * lets go of it.
   * @returns {void}
   */
  _ClearVariableStore()
  {
    this._backgroundCubeMapVar.Clear();
    for (const variable of this._backgroundCubeMapVars) variable.Clear();
  }

  /**
   * Registers a texture variable in the global store for each of `backgroundCubemapVariableNames`, holding the
   * background cube map, as the constructor registers `EnvMap1` (cpp:146); a name no longer listed is cleared first.
   *
   * Ours: Carbon's interior scene publishes `EnvMap1` only.
   * @returns {void}
   * @throws {Error} For a listed name the global store already holds as another type.
   */
  _RegisterBackgroundCubeMapVariables()
  {
    for (const variable of this._backgroundCubeMapVars) variable.Clear();
    const store = Tr2VariableStore.globalStore();
    this._backgroundCubeMapVars = this.backgroundCubemapVariableNames.map(name =>
    {
      const variable = store.RegisterVariableInternal(name, TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this.backgroundCubemapRes);
      if (variable === null) throw new Error("Tr2InteriorScene: the global store holds " + name + " as another type than a texture");
      return variable;
    });
  }

  /**
   * resMan's callback when the background cube map has loaded: nothing is derived from it.
   *
   * Ours: Carbon's interior scene holds its cube map without a notify target.
   * @param {TriTextureRes} _resource The resource.
   * @returns {void}
   */
  RebuildCachedData(_resource)
  {
  }

  /**
   * resMan's callback before the background cube map reloads or after it fails: nothing is derived from it.
   *
   * Ours: Carbon's interior scene holds its cube map without a notify target.
   * @param {TriTextureRes} _resource The resource.
   * @returns {void}
   */
  ReleaseCachedData(_resource)
  {
  }

  /**
   * Lets go of the background cube map: clears the variables publishing it and the slot, keeping the path, so the next
   * frame requests it again (`_UpdateVariableStore`), and removes the owner link.
   *
   * Carbon never expires a resource, so it has no such callback. resMan calls this when the link expires; a path
   * change and the destructor call it too.
   * @param {TriTextureRes} resource The resource.
   * @returns {void}
   */
  RemoveCachedData(resource)
  {
    this.ReleaseCachedData(resource);
    if (this.backgroundCubemapRes === resource)
    {
      this._ClearVariableStore();
      this.backgroundCubemapRes = null;
    }
    resource.RemoveNotifyTarget(this);
  }

  /**
   * Lets every shadow map go, where Carbon clears the list that is their last holder (cpp:686, 691).
   * @returns {void}
   */
  _EndLightRenderTargets()
  {
    for (const target of this.lightRenderTargets) target.Destroy();
    this.lightRenderTargets.DestructAllItems();
  }

  /**
   * Carbon SetupShadowMaps (h:150, cpp:656-701): clears m_shadowMapsDirty (cpp:658), sizes the maps from
   * `shadowSize`, at least 1 (cpp:660), for the first `shadowCount` lights (cpp:661-669). The D32 depth surface is
   * kept unless it is invalid or another width, else created, even with no lights (cpp:671-679). The R32_FLOAT
   * targets are all let go when the first is invalid or another width (cpp:681-688), then trimmed and topped up to
   * the count (cpp:689-700). RenderShadows rebinds SpotlightShadow0-3 every pass (cpp:746-750, 821-828).
   * Carbon ignores Create results here; failed wrappers remain visibly invalid until the next rebuild lets them go.
   *
   * Carbon quirk, reproduced (CE-244): the trim loop calls `Remove( -1 )` (cpp:691), which on a BlueList clears the whole
   * list (blueexposure/include/BlueListUtil.h:621-641), so a lower count lets every target go and the top-up loop
   * creates the count afresh. Only a higher count keeps the existing targets.
   *
   * @adapted explicitly destroys each wrapper it lets go of, where Carbon drops the BluePtr; realizes through `renderContext`.
   * @param {Tr2RenderContext} [renderContext] The context that realizes the wrappers.
   * @returns {void}
   */
  SetupShadowMaps(renderContext = Tr2RenderContext_GetMainThreadRenderContext())
  {
    this._shadowMapsDirty = false;

    const size = this.shadowSize > 0 ? this.shadowSize : 1;
    let count = this.lights.length;
    if (count > this.shadowCount) count = this.shadowCount;
    if (count < 0) count = 0;

    const depth = this._lightDepthStencil;
    if (depth && (!depth.IsValid() || depth.GetWidth() !== size))
    {
      depth.Destroy();
      this._lightDepthStencil = null;
    }
    if (!this._lightDepthStencil)
    {
      this._lightDepthStencil = new Tr2DepthStencil();
      this._lightDepthStencil.Create(size, size, DepthStencilFormat.DSFMT_D32, 0, 0, 0, renderContext);
    }

    const targets = this.lightRenderTargets;
    if (targets.length !== 0)
    {
      const first = targets[0];
      if (!first || !first.IsValid() || first.GetWidth() !== size) this._EndLightRenderTargets();
    }
    if (targets.length > count) this._EndLightRenderTargets();
    while (targets.length < count)
    {
      const target = new Tr2RenderTarget();
      target.SetName("ShadowMap");
      target.Create(size, size, 1, PixelFormat.PIXEL_FORMAT_R32_FLOAT, 1, 0, 0, undefined, renderContext);
      targets.Append(target);
    }
  }

  /**
   * Carbon's ITr2Scene `RenderDebugInfo( Tr2RenderContext& renderContext )`
   * (Tr2InteriorScene.cpp:855-907): the scene's debug pass. Without a debug
   * renderer it creates one only when shadow maps are to be shown, and
   * otherwise does nothing (cpp:857-869). Past the early out it uploads the
   * debug per-frame block - the transposed view-projection and the untransposed
   * inverse view, which the shader reads column-major (cpp:872-880) - then,
   * with the projection re-set from its own transform and restored afterwards
   * (cpp:883-886, ON_BLOCK_EXIT becomes finally), lets every debug-renderable
   * light and dynamic draw, draws the scene's own debug info under full-screen
   * states, and ends with the debug renderer's EndRender and
   * Tr2Renderer.RenderDebugInfo (cpp:888-906).
   *
   * Carbon's row-vector `view * projection` is gl-matrix's
   * `multiply(projection, view)`.
   *
   * @implemented
   * @param {Tr2RenderContext} renderContext
   * @carbon
   */
  RenderDebugInfo__RenderContext(renderContext)
  {
    if (!this.debugRenderer)
    {
      if (this.debugRenderShadowMaps)
      {
        // Need to create a debug renderer
        this.debugRenderer = new Tr2DebugRenderer();
      }
      else
      {
        return;
      }
    }

    // Display the debug meshes for the lights
    const debugPerFrameData = RawData.create("Tr2PerFrameVSDataDebug");
    const { mat4_0, mat4_2 } = Tr2InteriorScene.scratch;
    mat4.multiply(mat4_0, Tr2Renderer.GetProjectionTransform(), Tr2Renderer.GetViewTransform());
    debugPerFrameData.SetAndTranspose("ViewProjectionMat", mat4_0);

    // attention: need the transposed, but shader also needs column_major, so it is transpose(transpose(m)) == m
    debugPerFrameData.SetWithoutTransposing("ViewInverseTransposeMat", Tr2Renderer.GetInverseViewTransform());

    const bytes = debugPerFrameData.GetData();
    Tr2RenderUtils.fillAndSetConstants(this._perFrameVSBuffer, bytes, bytes.byteLength, 1 << ShaderType.VERTEX_SHADER, PER_FRAME_VS, renderContext);

    this.debugRenderer.BeginRender();
    mat4.copy(mat4_2, Tr2Renderer.GetProjectionRawTransform());

    Tr2Renderer.SetProjectionTransform(Tr2Renderer.GetProjectionTransform());
    try
    {
      for (const light of this.lights)
      {
        const renderable = BeClasses.DynamicCast(light, ITr2DebugRenderable);
        if (renderable)
        {
          renderable.RenderDebugInfo(this.debugRenderer);
        }
      }
      for (const dynamic of this.dynamics)
      {
        const renderable = BeClasses.DynamicCast(dynamic, ITr2DebugRenderable);
        if (renderable)
        {
          renderable.RenderDebugInfo(this.debugRenderer);
        }
      }
      renderContext.GetEffectStateManager().ApplyStandardStates(RenderingMode.RM_FULLSCREEN);
      this.RenderDebugInfo__Renderer(this.debugRenderer);

      this.debugRenderer.EndRender(renderContext);
      Tr2Renderer.RenderDebugInfo(renderContext);
    }
    finally
    {
      Tr2Renderer.SetProjectionTransform(mat4_2);
    }
  }

  /**
   * Carbon's two RenderDebugInfo overloads under the bare name: ITr2Scene's
   * `( Tr2RenderContext& )` (h:77) and ITr2DebugRenderable's
   * `( ITr2DebugRenderer2& )` (h:92). Routes by an exact cast of the
   * argument and throws when it is neither.
   *
   * @implemented
   * @param {Tr2RenderContext|ITr2DebugRenderer2} contextOrRenderer The frame's context or the debug renderer.
   * @returns {void}
   * @carbon
   */
  RenderDebugInfo(contextOrRenderer)
  {
    if (BeClasses.DynamicCast(contextOrRenderer, Tr2RenderContext))
    {
      return this.RenderDebugInfo__RenderContext(contextOrRenderer);
    }
    if (BeClasses.DynamicCast(contextOrRenderer, ITr2DebugRenderer2))
    {
      return this.RenderDebugInfo__Renderer(contextOrRenderer);
    }
    throw new TypeError("Tr2InteriorScene.RenderDebugInfo needs a Tr2RenderContext (RenderDebugInfo__RenderContext) or an ITr2DebugRenderer2 (RenderDebugInfo__Renderer).");
  }

  /**
   * Carbon GetDebugOptions (Tr2InteriorScene.cpp:1452-1455).
   *
   * @implemented
   * @param {Set<string>} options
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Shadow Maps");
  }

  /**
   * Carbon's ITr2DebugRenderable `RenderDebugInfo( ITr2DebugRenderer2& renderer )`
   * (Tr2InteriorScene.cpp:1457-1473): under "Shadow Maps" (or the scene's
   * own flag), each light render target drawn as a 200x200 tile down the
   * left edge, the viewport pushed around the tiles (cpp:1462-1471).
   * Carbon's DrawTexture( renderContext, texture ) with its default
   * coordinates and point filter is Tr2Renderer.drawTexture with no options.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */
  RenderDebugInfo__Renderer(renderer)
  {
    if (renderer.HasOption(this, "Shadow Maps") || this.debugRenderShadowMaps)
    {
      const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
      const esm = renderContext.GetEffectStateManager();
      esm.PushViewport();
      let i = 0;
      for (const target of this.lightRenderTargets)
      {
        esm.SetViewport({ width: 200, height: 200, x: 10, y: 10 + i * 210, minZ: 0.0, maxZ: 1.0 });
        const tex = target.GetTexture();
        Tr2Renderer.drawTexture(renderContext, tex);
        i++;
      }
      esm.PopViewport();
    }
  }

  /**
   * Releases owned shadow wrappers, batches and picking data, then detaches shadow variables.
   *
   * Carbon: ~Tr2InteriorScene (trinity/trinity/Interior/Tr2InteriorScene.cpp:189-201).
   * @adapted Preserves explicit shadow and picking ownership; graph dispatch runs the device-resource base afterward.
   * @adapted Explicitly detaches owned list observers, matching native BlueList member destruction (blueexposure/include/BlueListUtil.h:198-204), without clearing content.
   * @adapted Lets go of the background cube map (`RemoveCachedData`) and clears every variable publishing it, `EnvMap1`
   *   included, which Carbon's destructor leaves holding the map: the store would otherwise keep it.
   */
  _Destructor()
  {
    for (const target of this.lightRenderTargets) target.Destroy();
    if (this._lightDepthStencil) this._lightDepthStencil.Destroy();
    this._lightDepthStencil = null;
    if (this.backgroundCubemapRes !== null) this.RemoveCachedData(this.backgroundCubemapRes);
    this._ClearVariableStore();
    this._backgroundCubeMapVars = [];
    this._whiteTexture = null;
    this._noiseTexture = null;
    // Carbon's destructor (cpp:191-200).
    this._primaryRenderBatches.Clear();
    this._pickingBatches.Clear();
    this._opaquePickingBatches.Clear();
    this._pickBuffer.ReleaseResources();
    for (let index = 0; index < 4; index++) this._shadowMapVars[index].SetValue(null);
    this.dynamics.SetNotify(null);
    this.lights.SetNotify(null);
    this.cells.SetNotify(null);
  }

  /** Carbon's `VisualizeMethod` (Interior/Tr2InteriorVisualization.h:7), the values of `visualizeMethod`. */
  static VisualizeMethod = VisualizeMethod;

  /** RenderShadows' and MaximizeShadowMapUsage's matrices, apart from the shared scratch the passes they call use. */
  static shadowScratch = {
    projection: mat4.create(), view: mat4.create(), viewProjection: mat4.create(),
    fitProjection: mat4.create(), fitView: mat4.create(), fitViewProjection: mat4.create(), fit: mat4.create(),
    position: vec3.create(), target: vec3.create(), point: vec4.create(), clip: vec4.create()
  };

  /** The picking query's view and projection, apart from the shared scratch _ResolveVisibility writes. */
  static pickingScratch = { view: mat4.create(), projection: mat4.create(), focus: vec3.create(), up: vec3.create(), transform: mat4.create() };

  /** Scratch for the scene's other per-frame math: matrices, vectors, two frusta and a viewport. */
  static scratch = {
    mat4_0: mat4.create(), mat4_1: mat4.create(), mat4_2: mat4.create(),
    vec3_0: vec3.create(), vec3_1: vec3.create(), vec4_0: vec4.create(),
    frustum_0: new TriFrustum(), frustum_1: new TriFrustum(), viewport_0: new TriViewport(),
    event_0: new Tr2VisibilityEvent()
  };

  /** The sort key `_DoInstanceVisible` sets for each batch group, object group 0, made once by `_ConstructKey`. */
  static batchKeys = {
    opaque: Tr2InteriorScene.prototype._ConstructKey(0, Tr2InteriorBatchGroup.WODINTBATCHGROUP_OPAQUE),
    decal: Tr2InteriorScene.prototype._ConstructKey(0, Tr2InteriorBatchGroup.WODINTBATCHGROUP_DECAL),
    blend: Tr2InteriorScene.prototype._ConstructKey(0, Tr2InteriorBatchGroup.WODINTBATCHGROUP_BLEND)
  };


  /**
   * Native object indices remain local to this call's retained candidate list.
   *
   * @adapted Retains the picking base's local candidate indices and batch accumulators.
   * @carbon
   * @param {Array<ITr2Renderable>} objects Retained picking candidates.
   * @param {ITriRenderBatchAccumulator} opaque Opaque batch destination.
   * @param {ITriRenderBatchAccumulator|null} picking Optional picking batch destination.
   * @returns {void}
   * @delegates ITr2PickableScene#GetBatches
   */
  GetBatches(objects, opaque, picking)
  {
    return ITr2PickableScene.prototype.GetBatches.call(this, objects, opaque, picking);
  }

  /**
   * The native generic opaque/picking pass; primitives override its draw choice.
   *
   * @adapted Retains the picking base's object-ID rendering and target cleanup.
   * @carbon
   * @param {ITriRenderBatchAccumulator} opaque Opaque batches.
   * @param {ITriRenderBatchAccumulator|null} picking Optional picking batches.
   * @param {number} pass Requested picking component bits.
   * @param {Tr2RenderContext} context Rendering context.
   * @returns {boolean} Whether the picking target began rendering.
   * @delegates ITr2PickableScene#RenderPicking
   */
  RenderPicking(opaque, picking, pass, context)
  {
    return ITr2PickableScene.prototype.RenderPicking.call(this, opaque, picking, pass, context);
  }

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

  /**
   * Assigns the scene's visualization method.
   *
   * Carbon: Tr2InteriorScene::SetVisualizationMode (trinity/trinity/Interior/Tr2InteriorScene.cpp:396-399).
   *
   * @implemented
   * @param {number} visualizationMode VisualizeMethod identifier.
   * @returns {void}
   * @carbon
   */
  SetVisualizationMode(visualizationMode)
  {
    this.visualizeMethod = visualizationMode;
  }
}
