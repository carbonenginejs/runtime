// Source: trinity/trinity/Eve/EveSpaceScene.h
// Source: trinity/trinity/Eve/EveSpaceScene.cpp
import { exposure as be } from "#be";
//
// Hand-maintained (promoted from src/trinity/generated/eve/scene; the generator skips it
// while this file exists). Fields mirror the generated schema shell; the
// additions are the per-frame update driver ported from Carbon
// EveSpaceScene::Update and the scene-owned EveUpdateContext member (Carbon
// m_updateContext - protected, so absent from the Blue schema scan).
import { meta, type, SettingCategory } from "#schema";
import { BeClasses } from "#exposure/registry";
import { TriDevice } from "../../core/device/TriDevice.js";
import { IsMatch, BlueList, IInitialize, INotify, IListNotify, IBlueResource, BlueClasses } from "#blue";
import { ITr2Scene } from "../../core/ITr2Scene.js";
import { ITr2Updateable } from "../../core/ITr2Updateable.js";
import { EvePlanet } from "../spaceObject/planet/EvePlanet.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { EveEntity } from "../EveEntity.js";
import { BLUELISTEVENT } from "#consts/blue";
import { EveComponentRegistry } from "./components/EveComponentRegistry.js";
import { EveInstancedMeshManager } from "../instancedMeshManager/EveInstancedMeshManager.js";
import { Tr2PostProcess2 } from "../../postProcess/Tr2PostProcess2.js";
import { Tr2PostProcessAttributes } from "../../postProcess/Tr2PostProcessAttributes.js";
import { Tr2ShaderBuffer } from "../../shader/Tr2ShaderBuffer.js";
import { Tr2DataTextureManager } from "../../shader/Tr2DataTextureManager.js";
import { EveComponentType } from "../EntityComponents.js";
import { EveUpdateContext } from "../EveUpdateContext.js";
import { EveEffectRoot2 } from "../spaceObject/EveEffectRoot2.js";
import { EveCamera } from "../camera/EveCamera.js";
import { CjsPerFrameLayouts } from "../../core/rawData/CjsPerFrameLayouts.js";
import { CullMode, PixelFormat, RenderState, ShaderType, Tr2GpuUsage, Tr2LoadAction, Tr2StoreAction } from "#consts/render-context";
import { Tr2ColorAttachment, Tr2ConstantBufferAL, Tr2DepthAttachment, Tr2SubresourceData } from "#trinityal";
import { RenderingMode, TriBatchType, TriStorageFlags } from "#consts/graphics";
import { Tr2DeviceResource } from "../../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../../core/device/deviceResourceState.js";
import { DefaultKeyGenerator, EffectKeyGenerator, TriRenderBatchAccumulator } from "../../core/batch/TriRenderBatch/index.js";
import { Tr2RenderUtils } from "../../core/Tr2RenderUtils.js";
import { PER_FRAME_PS, PER_FRAME_VS, Tr2Renderer } from "../../core/Tr2Renderer.js";
import { BackgroundRenderingReason } from "../../generated/eve/enums.js";
import { Tr2RenderContext, Tr2RenderContext_GetMainThreadRenderContext } from "../../core/context/Tr2RenderContext.js";
import { Tr2OcclusionBuffer } from "../effect/lensflare/Tr2OcclusionBuffer.js";
import { Tr2VariableStore } from "../../core/variable/Tr2VariableStore.js";
import { TriVariableContentType } from "../../generated/trinityCore/enums.js";
import { Tr2TextureReference } from "../../core/Tr2TextureReference.js";
import { Tr2RingBuffer } from "../../core/device/Tr2RingBuffer/Tr2RingBuffer.js";
import { RawData } from "../../core/rawData/RawData.js";
import { Tr2ShadowMap } from "../../core/Tr2ShadowMap.js";
import { Tr2SSSSS } from "../../core/Tr2SSSSS.js";
import { Tr2QuadRenderer } from "../../core/Tr2QuadRenderer/index.js";
import { IEveSpaceObject2 } from "../IEveSpaceObject2.js";
import { ITr2SecondaryLightSource } from "../../core/lighting/ITr2SecondaryLightSource.js";
import { ITr2ShLightingReceiver } from "../../core/lighting/ITr2ShLightingReceiver.js";
import { Tr2VolumetricsRenderer } from "../../core/volumetrics/Tr2VolumetricsRenderer.js";
import { convertProjectionCoordToWorldPickRay, screenToProjection } from "../../core/view/pickRay.js";
import { EveVisualizeMethod, VisualizerType } from "../../generated/eve/enums.js";
import { ShadowQuality, Tr2RenderReason } from "../../generated/trinityCore/enums.js";
import { TriFrustum } from "../../core/view/TriFrustum.js";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
import { TriShadowFrustum } from "./shadows/TriShadowFrustum.js";
import { TriShadowOrthoFrustum } from "./shadows/TriShadowOrthoFrustum.js";
import { Tr2LightManager } from "../../core/lighting/Tr2LightManager.js";
import { GpuResourceHandle } from "../../core/Tr2GpuResourcePool/GpuResourceHandle.js";
import { blue } from "#blue";
import { ExecuteMainThreadActions } from "../../core/continueOnMainThread.js";
import { ITr2Pickable } from "../../core/ITr2Pickable.js";
import { EvePickingContext, EvePendingPickingReadback } from "./picking/index.js";
import { Tr2TextureAL, Tr2BitmapDimensions, Tr2TextureSubresource, Failed, ALResult } from "#trinityal";
import { Tr2CpuUsage } from "#consts/render-context";
import { Tr2PickType, TR2_PICK_TYPE_DEFAULT } from "#consts/graphics/tr2PickType";
import "./EveSpaceSceneRenderDriver.js";
import { EveSpaceScenePerThreadAccumulator } from "./EveSpaceScenePerThreadAccumulator.js";
import { Tr2Effect } from "../../shader/Tr2Effect.js";
import { trinity } from "../../CjsTrinity.js";
import { CcpStaticStatisticsEntry } from "../../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsStopwatch } from "../../../global/statistics/CcpStatisticsStopwatch.js";
import { CcpStatisticsType_t } from "../../../global/consts/ccpStatistics.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";
import { GPU_REGION, GPU_REGION_END } from "../../core/Tr2GpuProfilerZone.js";

// EveSpaceScene.cpp:63-64.
const shLightingUpdateTime = new CcpStaticStatisticsEntry("Trinity/EveSpaceScene/shLightingUpdateTime", true, CcpStatisticsType_t.CST_TIME, "Time took to update SH lighting for EveSpaceScene");
const gatherDynamicLights = new CcpStaticStatisticsEntry("Trinity/EveSpaceScene/gatherDynamicLights", true, CcpStatisticsType_t.CST_TIME, "Time took to gather dynamic lights for EveSpaceScene");
import { EveDistanceField } from "../EveDistanceField.js";
import { EveLensflare } from "../effect/lensflare/EveLensflare.js";
import { EveSceneStaticParticles } from "../particles/static/EveSceneStaticParticles.js";
import { Tr2ExternalParameter } from "../../core/binding/Tr2ExternalParameter.js";
import { TriCurveSet } from "../../curves/TriCurveSet.js";


/** VISUALIZER_EFFECT_PATH (EveSpaceScene.cpp:125-133), indexed by EveVisualizeMethod. */
const VISUALIZER_EFFECT_PATH = [
  "",
  "res:/Graphics/Effect/Managed/Space/Visualizer/Texcoord0.fx",
  "res:/Graphics/Effect/Managed/Space/Visualizer/Texcoord1.fx",
  "res:/Graphics/Effect/Managed/Space/Visualizer/White.fx",
  "res:/Graphics/Effect/Managed/Space/Visualizer/Overdraw.fx",
  "res:/Graphics/Effect/Managed/Space/Visualizer/Wireframe.fx",
  "res:/Graphics/Effect/Managed/Space/Visualizer/LightCount.fx"
];


/** The overlay's full-viewport texture coordinates (cpp:2859). */
/** The batch types the depth pass draws, in order (EveSpaceScene.cpp RenderDepthPass). */
const DEPTH_PASS_BATCH_TYPES = [ TriBatchType.TRIBATCHTYPE_OPAQUE, TriBatchType.TRIBATCHTYPE_DECAL, TriBatchType.TRIBATCHTYPE_DEPTH ];

const OVERLAY_TL = [ 0, 0 ];
const OVERLAY_BR = [ 1, 1 ];

// Module scratch for the per-frame sun-direction read (assume-dirty).
const sunDirectionScratch = vec3.create();

// Module scratch for the per-frame constant fills. Two are needed because the
// composed result and one operand are live at the same time; neither survives
// the call that wrote it.
const perFrameMatrixScratch = mat4.create();
const perFrameLastProjectionScratch = mat4.create();

// Module scratch for matrices and colours each read once inside the call that fills them: the picking
// view, the reversed-depth projections handed to the fog and volumetrics passes and the per-frame fills
// (each copies or inverts it at once), a cascade's view-projection, and the lighting blend's baseline
// and result. One each, so no two calls share a matrix.
const pickViewScratch = mat4.create();
const reflectionFogProjectionScratch = mat4.create();
const volumetricsProjectionScratch = mat4.create();
const perFrameVSProjectionScratch = mat4.create();
const perFramePSProjectionScratch = mat4.create();
const cascadeViewProjScratch = mat4.create();
const baselineSunColorScratch = vec4.create();
const priorityBlendScratch = { sunColor: vec4.create(), sunIntensity: 0, backgroundIntensity: 0, reflectionIntensity: 0 };

// SetCamera's reprojection temporaries (EveSpaceScene.cpp:499).
const REPROJECTION_SCRATCH = mat4.create();
const REPROJECTION_VIEW_SCRATCH = mat4.create();

// Carbon's Vector2 / Vector3 / Vector4 temporaries in the per-frame fills, made once; each is consumed by the Set
// that receives it.
const PER_FRAME_VEC2 = [ 0, 0 ];
const PER_FRAME_VEC3 = [ 0, 0, 0 ];
const PER_FRAME_VEC4 = [ 0, 0, 0, 0 ];

/** The 1x1 pick buffer's resolution. */
const PICK_TARGET_RESOLUTION = Object.freeze([ 1, 1 ]);

/** Shadows are disabled by default (cpp:3095). */
const SHADOW_CAMERA_RANGE = Object.freeze([ 1, 0 ]);
const SHADOW_MAP_SETTINGS = Object.freeze([ 1, 1, 0, 0 ]);

const VS_FOG_FACTORS = RawData.FieldOffset("EveSpaceScenePerFrameVSData", "FogFactors");


// EveSpaceScene.cpp:3168-3171 - the four froxel-fog slice distances, constant
// every frame.
const VOLUMETRIC_SLICES = Object.freeze([1000, 10000, 100000, 1000000]);

// Flip y and change the range from (-1, +1) to (0, 1): Carbon's
// `ScalingMatrix(0.5, -0.5, 1) * TranslationMatrix(0.5, 0.5, 0)`
// (EveSpaceScene.cpp:3151), pre-built because it never changes.
const SHADOW_CLIP_TO_UV = mat4.fromValues(
  0.5, 0, 0, 0,
  0, -0.5, 0, 0,
  0, 0, 1, 0,
  0.5, 0.5, 0, 1
);

// The scene-root parent transform for the visibility pass (Carbon
// EveSpaceScene.cpp:1540 `const Matrix& identity = IdentityMatrix()`). Module
// const, NEVER mutated - objects in m_objects are scene roots.
const IDENTITY = mat4.create();

/** Carbon's TRI_2PI (TriMath.h:245), the float literal 6.283185307f. */
const TRI_2PI = Math.fround(6.283185307);

/** RenderShadowMapForLight's six cube-face directions (EveSpaceScene.cpp:2488-2490). Never mutated. */
const POINT_LIGHT_DIRECTIONS = [
  vec3.fromValues(1, 0, 0), vec3.fromValues(0, 1, 0), vec3.fromValues(0, 0, 1),
  vec3.fromValues(-1, 0, 0), vec3.fromValues(0, -1, 0), vec3.fromValues(0, 0, -1)
];

/** GetLightMatrices' two up vectors (EveSpaceScene.cpp:4154). Never mutated. */
const LIGHT_UP_Y = vec3.fromValues(0, 1, 0);
const LIGHT_UP_X = vec3.fromValues(1, 0, 0);

// GetLightMatrices' look-at target, live only inside the call.
const lightMatricesAtScratch = vec3.create();

/** RegisterWithVariableStore's white R8 texel (EveSpaceScene.cpp:4266-4267); the pool reads it only when it creates the texture. */
const WHITE_R8 = [ new Tr2SubresourceData(new Uint8Array([ 255 ]), 1, 1) ]; // alloc: made once for the module

// Module scratch for the cloud and light shadow passes. RenderShadowMapForLight's
// light camera stays live across its RenderShadowMapForSpotLight calls, so
// each pass has fields of its own.
const shadowPassScratch = {
  cloudProjection: mat4.create(),
  cloudInverseProjection: mat4.create(),
  cloudInvViewProj: mat4.create(),
  cloudViewProj: mat4.create(),
  spotMarginScale: vec3.create(),
  spotMarginMatrix: mat4.create(),
  spotViewProj: mat4.create(),
  lightProjection: mat4.create(),
  lightView: mat4.create(),
  lightUp: vec3.create(),
  lightAt: vec3.create(),
  lightMatrices: { projection: mat4.create(), view: mat4.create() },
  lightCell: { shadowMapScale: 0, shadowMapOffsetX: 0, shadowMapOffsetY: 0 }
};

/** GetAllBatchesFromRenderables's types, Carbon's s_allTypes (EveSpaceScene.cpp:1037-1043); distortion is last. */
const ALL_BATCH_TYPES = [
  TriBatchType.TRIBATCHTYPE_OPAQUE,
  TriBatchType.TRIBATCHTYPE_DECAL,
  TriBatchType.TRIBATCHTYPE_ADDITIVE,
  TriBatchType.TRIBATCHTYPE_DEPTH,
  TriBatchType.TRIBATCHTYPE_DISTORTION
];

/** GetTransparentBatchesFromRenderables's types, Carbon's s_allTypes (EveSpaceScene.cpp:1119-1122). */
const TRANSPARENT_BATCH_TYPES = [ TriBatchType.TRIBATCHTYPE_ADDITIVE, TriBatchType.TRIBATCHTYPE_DISTORTION ];

/** The empty texture the reflection pass registers as EveSceneFroxelFogMap, Carbon's Tr2TextureAL{} (cpp:2735). */
const EMPTY_TEXTURE = new Tr2TextureAL();

// RenderPassHint's attachments (Tr2RenderPassAL.h), made once: nothing changes an attachment after it is made.
const COLOR_DONT_CARE = new Tr2ColorAttachment();
const COLOR_LOAD_STORE = new Tr2ColorAttachment(Tr2LoadAction.LOAD, Tr2StoreAction.STORE);
const COLOR_CLEAR_STORE = new Tr2ColorAttachment(Tr2LoadAction.CLEAR, Tr2StoreAction.STORE);
const DEPTH_LOAD_STORE = new Tr2DepthAttachment(Tr2LoadAction.LOAD, Tr2StoreAction.STORE);
const DEPTH_CLEAR_STORE = new Tr2DepthAttachment(Tr2LoadAction.CLEAR, Tr2StoreAction.STORE, 0);

/** Carbon's default-constructed EveSpaceScene::ShadowResources: every texture empty. */
function EmptyShadowResources()
{
  return {
    shadowMap: new GpuResourceHandle(),
    cascadedShadowDepth: new GpuResourceHandle(),
    pointLightShadowMap: new GpuResourceHandle(),
    pointLightShadowDepth: new GpuResourceHandle()
  };
}

// ---------------------------------------------------------------------------
// DRIVER-ORDER CONTRACT (per frame) - the CPU visibility/gather drive.
// Carbon runs steps 5-12 inside EveSpaceScene::BeginRender/GatherBatches
// (EveSpaceScene.cpp:1357-1477/1483-1578 at trinity 2387352d); CarbonEngineJS splits them into
// scene-owned methods that an engine driver calls in this exact order:
//
//  1-3. The driver builds the view's EveSceneViewCamera, whose constructor derives the frustum from the render size
//     (EveSceneView.cpp:8-26), and applies it: `Tr2Renderer.SetViewTransform(camera.view)` then
//     `scene.SetCamera(camera)`, which sets the jittered projection, the frustum, thresholds and LOD
//     (EveSpaceSceneRenderDriver.cpp:363-367, EveSpaceScene.cpp:494-512).
//  4. `scene.Update(realTime, simTime)` - internally ends with
//     `UpdatePostProcessAttributes()` then the sun-direction read (Carbon
//     cpp:627 -> 632).
//  5. `scene.BlendLightingOverrides()` - BeginRender phase, before any gather
//     (Carbon cpp:1377, before GatherBatches cpp:1418).
//  6. `scene.UpdateFogSettings()` - portable Trinity state production over
//     "FroxelFogSettings" (cpp:1380-1385). An engine realizes the later render
//     intent; it does not own this blend/update method.
//  7. `scene.UpdateVisibility(Tr2Renderer.GetInverseViewTransform())` - the
//     cpp:1493-1520 at trinity 2387352d block.
//  8. `const renderables = scene.GetRenderables([])` - pre-culled
//     (cpp:1610-1656 minus impostors).
//  9. `scene.UpdateQuadRenderer(frustum, scene.objects, renderContext)`, then
//     `batchManager.Collect(renderables, reason, renderContext)`, then the quad
//     renderer's opaque and additive batches and the instanced mesh manager's
//     (cpp:1563-1586); `Finalize` = Carbon FinalizeBatches cpp:1586.
// 10. `driver.SetLightViews(renderContext)` then `scene.GatherDynamicLights(renderContext)` - AFTER step 9; Carbon
//     gathers once a frame for every view, after the views are set (EveSpaceSceneRenderDriver.cpp:571-573).
// 10b. `scene.UpdateShLighting(objects)` - the LAST thing Carbon's gather does
//     (cpp:1588), so every receiver's secondary-lighting coefficients are
//     current for the frame being submitted. Skipped entirely when the scene
//     carries no shLightingManager.
// 10c. `scene.PopulatePerFramePSData__ShadowMap(data, shadowMap, renderContext)` then
//     `scene.PopulatePerFrameVSData(data, renderContext)` - Carbon's order at
//     cpp:1430-1431, PS first. Runs after GatherDynamicLights
//     so the blended sun colour is current. The engine binds the two records at
//     Tr2Renderer::GetPerFrame{VS,PS}StartRegister; their layouts are published
//     on the `/perframe` subpath.
// 11. (scene) `for (const lf of scene.lensflares)
//     lf.PrepareRender(frustum)` in BeginRender (cpp:1521-1525).
// 12. (engine) reads registry collections directly: "ShadowCaster" (cascade
//     gate cpp:657-664, RT push cpp:1693-1702), "VolumetricRenderable",
//     "FroxelFogSettings", "MeshMorph" (engine may call
//     `scene.componentRegistry.Clear("MeshMorph")` after bake),
//     "ReflectionRenderable" (secondary gather cpp:1666-1673).
//
// Registration triggers: adding or removing through the notified list helpers
// (`objects.Append` / `objects.Remove`) raises
// OnListModified, which registers or unregisters that one object as Carbon's
// BlueList does. After a plain-array graph build or mutation, call
// `scene.ReregisterEntities()` - covers objects + backgroundObjects + planets
// (entity-guarded) + cameraAttachmentParent (cpp:4075-4100, matching what
// OnListModified registers incrementally, cpp:3412-3468). uiObjects are
// intentionally excluded everywhere (cpp:3439 gate) - Carbon never registers
// or culls them.
// ---------------------------------------------------------------------------

/** Owns and updates an Eve space scene's entities, component registry, lighting, fog, post-process state, culling, and per-frame shader data. */
@be.define({
  // sunBall: the ball belongs to the object it moves, which Carbon's counted m_sunBall shares (EveSpaceScene.h:521).
  notOwned: [
    "debugRenderer",
    "quadRenderer",
    "sunBall"
  ],
  name: "EveSpaceScene",
  // lensflares and planets: m_lensflares and m_planets (EveSpaceScene.h:417-422, EveSpaceScene_Blue.cpp:106-110,
  // :158-162), which nothing else holds; a lensflare's translationCurve and sunBall, balls outside, are notOwned.
  boundaries: [
    "objects",
    "lensflares",
    "planets"
  ],
  // EveSpaceScene.h:101-106: the C++ base list, in Carbon's order.
  inherit: [ ITr2Scene, IInitialize, INotify, Tr2DeviceResource, IListNotify ],
  interfaces: [ ITr2Scene, ITr2Updateable, IInitialize, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "update", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "backgroundEffect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "starfield", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "backgroundObjects", be.READ | be.PERSIST ],
    [ be.ATTR, "warpTunnel", be.READWRITE ],
    [ be.ATTR, "backgroundRenderingEnabled", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "planets", be.READ | be.PERSIST ],
    [ be.ATTR, "planetScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "planetCameraScale", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "distanceFields", be.READ ],
    [ be.ATTR, "objects", be.READ | be.PERSIST ],
    [ be.ATTR, "uiObjects", be.READ | be.PERSIST ],
    [ be.ATTR, "debugRenderer", be.READWRITE ],
    [ be.ATTR, "curveSets", be.READ | be.PERSIST ],
    [ be.ATTR, "lensflares", be.READ | be.PERSIST ],
    [ be.PROP_RO, "cameraAttachments" ],
    [ be.PROP, "shLightingManager" ],
    [ be.ATTR, "shLightingManager", be.PERSISTONLY, "_shLightingManager" ],
    [ be.ATTR, "envMapRotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "envMapResPath", be.READWRITE | be.PERSIST | be.NOTIFY, "blue.TriTextureChooser" ],
    [ be.ATTR_CHOOSER, "envMap1ResPath", be.READWRITE | be.PERSIST | be.NOTIFY, "blue.TriTextureChooser" ],
    [ be.ATTR_CHOOSER, "lowQualityNebulaResPath", be.READWRITE | be.PERSIST | be.NOTIFY, "blue.TriTextureChooser" ],
    [ be.ATTR_CHOOSER, "lowQualityNebulaMixResPath", be.READWRITE | be.PERSIST | be.NOTIFY, "blue.TriTextureChooser" ],
    [ be.ATTR, "envMap1", be.READ ],
    [ be.ATTR_CHOOSER, "envMap2ResPath", be.READWRITE | be.PERSIST | be.NOTIFY, "blue.TriTextureChooser" ],
    [ be.ATTR, "envMap2", be.READ ],
    [ be.ATTR_CHOOSER, "envMap3ResPath", be.READWRITE | be.PERSIST | be.NOTIFY, "blue.TriTextureChooser" ],
    [ be.ATTR, "envMap3", be.READ ],
    [ be.ATTR, "reflectionProbe", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "cascadedShadowMap", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "reflectionShadowMap", be.READ ],
    [ be.ATTR, "shadowQualitySetting", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "raytracingManager", be.READWRITE ],
    [ be.ATTR, "subSurfaceScattering", be.READ ],
    [ be.ATTR, "sunBall", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticParticles", be.READ ],
    [ be.ATTR, "dataTextureMgr", be.READ ],
    [ be.ATTR, "ballpark", be.READWRITE ],
    [ be.ATTR, "sunDiffuseColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sunDiffuseColorWithDynamicLights", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "useSunDiffuseColorWithDynamicLights", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sunDirection", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "ambientColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "nebulaIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "backgroundReflectionIntensity", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "defaultDiffuseRoughness", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fogColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fogStart", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fogEnd", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "fogMax", be.READWRITE | be.PERSIST ],
    [ be.ATTR_CHOOSER, "visualizeMethod", be.READWRITE | be.ENUM, "trinity.EveSpaceScene.EveVisualizeMethod" ],
    [ be.ATTR, "perFrameDebug", be.READWRITE ],
    [ be.METHOD, "PickObject", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "PickObjectAndAreaID", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "PickObjectAndExtraData", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "PickAsyncObject", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "PickAsyncObjectAndExtraData", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "UpdateScene", be.WRAP ],
    [ be.METHOD, "PickInfinity", be.WRAP ],
    [ be.ATTR, "updateTime", be.READ ],
    [ be.PROP_RO, "quadRenderer" ],
    [ be.PROP, "gpuParticleSystem" ],
    [ be.ATTR, "externalParameters", be.READ | be.PERSIST ],
    [ be.ATTR, "reflectionIntensity", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "reflectionBackLightingContrast", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "reflectionBackLightingColor", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "dynamicObjectReflectionEnabled", be.READWRITE ],
    [ be.ATTR, "impostorManager", be.READWRITE ],
    [ be.ATTR, "componentRegistry", be.READ ],
    [ be.ATTR, "postprocess", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "combinedPostProcessAttributes", be.READ ],
    [ be.METHOD, "GetPostProcessDebug", be.WRAP ],
    [ be.ATTR, "virtualCameraSystem", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "volumetricsRenderer", be.READ ],
    [ be.METHOD, "ReregisterEntities", be.WRAP ],
    [ be.PROP, "shadowsInReflections" ]
  ]
})
export class EveSpaceScene extends ITr2Scene
{
  /**
   * m_visualizeMethod (EveVisualizeMethod - enum EveVisualizeMethod) [READWRITE, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/EveSpaceScene_Blue.cpp:339); chooser EveVisualizerChooser (trinity/trinity/Eve/EveSpaceScene_Blue.cpp:20).
   */
  @type.int32
  @type.enum("trinity.EveSpaceScene.EveVisualizeMethod")
  visualizeMethod = 0;

  /**
   * m_visualizerEffects[VM_COUNT] (EveSpaceScene.h:582-600): one
   * { effect, type } record per EveVisualizeMethod. VisualizerEffect's
   * constructor sets PIXEL_SHADER_REPLACEMENT and no effect (h:591-594); the
   * scene's constructor makes LIGHT_COUNT an overlay (cpp:285), and each effect
   * is created the first time its method renders (cpp:1437-1442).
   *
   * @carbon
   */
  _visualizerEffects = Array.from({ length: EveVisualizeMethod.VM_COUNT }, () => ({
    effect: null,
    type: VisualizerType.PIXEL_SHADER_REPLACEMENT
  }));

  /**
   * m_envMap1ResPath (std::string) [READWRITE, PERSIST, NOTIFY]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/EveSpaceScene_Blue.cpp:194); chooser TriTextureChooser (trinity/trinity/TriConstants.cpp:79).
   */
  @type.path("TriTextureRes")
  @meta.ui({
    group: "Lighting"
  })
  envMap1ResPath = "";

  /**
   * m_envMap2ResPath (std::string) [READWRITE, PERSIST, NOTIFY]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/EveSpaceScene_Blue.cpp:221); chooser TriTextureChooser (trinity/trinity/TriConstants.cpp:79).
   */
  @type.path("TriTextureRes")
  @meta.ui({
    group: "Lighting"
  })
  envMap2ResPath = "";

  /**
   * m_envMap3ResPath (std::string) [READWRITE, PERSIST, NOTIFY]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/EveSpaceScene_Blue.cpp:234); chooser TriTextureChooser (trinity/trinity/TriConstants.cpp:79).
   */
  @type.path("TriTextureRes")
  @meta.ui({
    group: "Lighting"
  })
  envMap3ResPath = "";

  /**
   * m_lowQualityNebulaResPath (std::string) [READWRITE, PERSIST, NOTIFY]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/EveSpaceScene_Blue.cpp:201); chooser TriTextureChooser (trinity/trinity/TriConstants.cpp:79).
   */
  @type.path("TriTextureRes")
  @meta.ui({
    group: "Lighting"
  })
  lowQualityNebulaResPath = "";

  /**
   * m_lowQualityNebulaMixResPath (std::string) [READWRITE, PERSIST, NOTIFY]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/EveSpaceScene_Blue.cpp:208); chooser TriTextureChooser (trinity/trinity/TriConstants.cpp:79).
   */
  @type.path("TriTextureRes")
  @meta.ui({
    group: "Lighting"
  })
  lowQualityNebulaMixResPath = "";

  /**
   * m_envMapResPath (std::string) [READWRITE, PERSIST, NOTIFY]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/EveSpaceScene_Blue.cpp:187); chooser TriTextureChooser (trinity/trinity/TriConstants.cpp:79).
   */
  @type.path("TriTextureRes")
  @meta.ui({
    group: "Lighting"
  })
  envMapResPath = "";

  /** m_fogColor (Color) [READWRITE, PERSIST] */
  @type.color
  @meta.ui({
    group: "Fog",
    srgb: false
  })
  fogColor = vec4.fromValues(0.25, 0.25, 0.25, 1);

  /** m_sunData.DirWorld (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  @meta.ui({
    group: "Lighting"
  })
  sunDirection = vec3.fromValues(0, -1, 0);

  /** m_ambientColor (Color) [READWRITE, PERSIST] */
  @type.color
  @meta.ui({
    group: "Lighting"
  })
  ambientColor = vec4.fromValues(0.25, 0.25, 0.25, 1);

  /**
   * m_shLightingManager (Tr2ShLightingManagerPtr, h:648), persisted under its
   * exposed name by MAP_ATTRIBUTE "shLightingManager" PERSISTONLY
   * (EveSpaceScene_Blue.cpp:175-179). Readers write it directly, bypassing
   * the setter; Initialize replays it through SetShLightingManager
   * (cpp:3215-3220).
   * Carbon: EveSpaceScene::m_shLightingManager (trinity/trinity/Eve/EveSpaceScene.h:648); MAP_ATTRIBUTE (trinity/trinity/Eve/EveSpaceScene_Blue.cpp:175).
   */

  /** Carbon: m_shLightingManager (trinity/trinity/Eve/EveSpaceScene.h:648).
   */
  @type.object.ref("Tr2ShLightingManager")
  _shLightingManager = null;

  /**
   * Carbon MAP_PROPERTY "shLightingManager" over
   * GetShLightingManager/SetShLightingManager (EveSpaceScene_Blue.cpp:169-173):
   * the setter moves the planets' and objects' secondary light sources to the
   * new manager.
   *
   * @implemented
   * @returns {Tr2ShLightingManager|null} The SH lighting manager.
   */
  @type.rootRef("Tr2ShLightingManager")
  get shLightingManager()
  {
    return this.GetShLightingManager();
  }

  /**
   * Re-registers the scene's secondary light sources with the replacement manager.
   *
   * @implemented
   * @param {Tr2ShLightingManager|null} value The replacement manager.
   */
  set shLightingManager(value)
  {
    this.SetShLightingManager(value);
  }

  /** m_combinedPostProcessAttributes (Tr2PostProcessAttributesPtr) [READ] -
   * default-constructed like Carbon's ctor CreateInstance (cpp:299); refreshed
   * by UpdatePostProcessAttributes' re-export at MEDIUM_PRIORITY (cpp:411). */
  @type.object.ref("Tr2PostProcessAttributes")
  combinedPostProcessAttributes = new Tr2PostProcessAttributes();

  /** m_dataTextureMgr (Tr2DataTextureManagerPtr) [READ] */
  @type.object.ref("Tr2DataTextureManager")
  dataTextureMgr = new Tr2DataTextureManager();

  /** m_dynamicObjectReflectionEnabled (bool) [READWRITE] */
  @type.boolean
  @meta.ui({
    group: "Lighting"
  })
  dynamicObjectReflectionEnabled = true;

  /** m_componentRegistry (EveComponentRegistryPtr) [READ] */
  @type.object.ref("EveComponentRegistry")
  componentRegistry = new EveComponentRegistry();

  /** m_cameraAttachmentParent (EveEffectRoot2Ptr) - protected Carbon scene
   * entity, default-constructed like Carbon's ctor CreateInstance (cpp:289, no
   * further setup applied). Consumers still optional-chain - deserialization
   *
   * @carbon
   * may null it. */
  @type.object.ref("EveEffectRoot2")
  cameraAttachmentParent = new EveEffectRoot2();

  /**
   * Carbon MAP_PROPERTY_READONLY "cameraAttachments" over GetCameraAttachments
   * (EveSpaceScene_Blue.cpp:164-167): the effect children of the camera
   * attachment parent.
   *
   * @implemented
   * @returns {Array<EveSpaceObjectChild>} The camera attachment parent's effect children.
   */
  @type.list("EveSpaceObjectChild")
  get cameraAttachments()
  {
    return this._GetCameraAttachments();
  }

  /**
   * m_postProcessDebug (BluePy) - protected Carbon debug payload.
   *
   * @carbon
   */
  @type.rawStruct("BluePy")
  postProcessDebug = null;

  /** m_curveSets (PTriCurveSetVector) [READ, PERSIST] */
  @type.list("TriCurveSet")
  curveSets = new BlueList();

  /** m_defaultDiffuseRoughness (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Lighting"
  })
  defaultDiffuseRoughness = 1;

  /** m_fogStart (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Fog"
  })
  fogStart = 0;

  /** m_fogEnd (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Fog"
  })
  fogEnd = 0;

  /** m_reflectionIntensity (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  @meta.ui({
    group: "Lighting"
  })
  reflectionIntensity = 1;

  /** m_distanceFields (PEveDistanceFieldVector) [READ] */
  @type.list("EveDistanceField")
  distanceFields = new BlueList();

  /** m_backgroundEffect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  backgroundEffect = null;

  /** m_backgroundReflectionIntensity (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Lighting"
  })
  backgroundReflectionIntensity = 1;

  /** m_nebulaIntensity (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Lighting"
  })
  nebulaIntensity = 1;

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_backgroundRenderingEnabled (bool) [READWRITE, PERSIST] */
  @type.boolean
  backgroundRenderingEnabled = false;

  /** m_update (bool) [READWRITE, PERSIST] */
  @type.boolean
  update = true;

  /** m_impostorManager (Tr2ImpostorManagerPtr) [READWRITE] */
  @type.object.ref("Tr2ImpostorManager")
  impostorManager = null;

  /** m_lensflares (PEveLensflareVector) [READ, PERSIST] */
  @type.list("EveLensflare")
  lensflares = new BlueList();

  /** m_externalParameters (PTr2ExternalParameterVector) [READ, PERSIST] */
  @type.list("Tr2ExternalParameter")
  externalParameters = new BlueList();

  /** m_fogMax (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Fog"
  })
  fogMax = 0;

  /** m_staticParticles (PEveSceneStaticParticlesVector) [READ] */
  @type.list("EveSceneStaticParticles")
  staticParticles = new BlueList();

  /** m_debugRenderer (Tr2DebugRendererPtr) [READWRITE] */
  @type.object.ref("Tr2DebugRenderer")
  debugRenderer = null;

  /**
   * m_instancedMeshManager (std::unique_ptr<EveInstancedMeshManager>,
   * EveSpaceScene.h:729, public), created with the scene (cpp:301). Its
   * CollectMeshes runs in GatherBatches (cpp:1569 at trinity 2387352d); the JS gather is split
   * between this class and EveSpaceSceneRenderDriver, which calls it after
   * collecting the renderables' batches. Its draw side runs where Carbon's
   * does: GetBatches in GatherBatches, GetShadowBatches in the cascades and the
   * light atlas, GetPickingBatches in picking and ReportUsedScreenSizes in
   * EndView. GetPickedObject has no body in current Carbon (EveInstancedMeshManager.h:103).
   *
   * @carbon
   */
  @type.object.embed("EveInstancedMeshManager")
  instancedMeshManager = new EveInstancedMeshManager();

  /** m_objects (PIEveSpaceObject2Vector) [READ, PERSIST] */
  @type.list("IEveSpaceObject2")
  objects = new BlueList();

  /** m_uiObjects (PIEveSpaceObject2Vector) [READ, PERSIST] */
  @type.list("IEveSpaceObject2")
  uiObjects = new BlueList();

  /** m_backgroundObjects (PIEveSpaceObject2Vector) [READ, PERSIST] */
  @type.list("IEveSpaceObject2")
  backgroundObjects = new BlueList();

  /** m_planets (PEvePlanetVector) [READ, PERSIST] */
  @type.list("EvePlanet")
  planets = new BlueList();

  /** m_rtManager (Tr2RaytracingManagerPtr) [READWRITE] */
  @type.object.ref("Tr2RaytracingManager")
  raytracingManager = null;

  /** m_reflectionBackLightingColor (Color) [READWRITE, PERSIST, NOTIFY] */


  @type.color
  @meta.ui({
    group: "Lighting",
    widget: "color"
  })
  reflectionBackLightingColor = vec4.fromValues(2, 2, 2, 2);

  /** m_reflectionBackLightingContrast (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  @meta.ui({
    group: "Lighting"
  })
  reflectionBackLightingContrast = 8;

  /** m_reflectionProbe (Tr2ReflectionProbePtr) [READWRITE, NOTIFY] */
  @type.object.ref("Tr2ReflectionProbe")
  @meta.ui({
    group: "Lighting"
  })
  reflectionProbe = null;

  /** m_volumetricsRenderer (Tr2VolumetricsRendererPtr) [READ] */
  @type.object.ref("Tr2VolumetricsRenderer")
  volumetricsRenderer = new Tr2VolumetricsRenderer();

  /** m_starfield (EveStarfieldPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveStarfield")
  starfield = null;

  /** m_planetScale (float) [READWRITE, PERSIST] */
  @type.float32
  planetScale = EvePlanet.scale;

  /** m_planetCameraScale (float) [READWRITE, PERSIST] */
  @type.float32
  planetCameraScale = EvePlanet.scale;

  /** m_sssss (Tr2SSSSSPtr) [READ]: the screen-space subsurface scattering, made with the scene (cpp:292). */
  @type.object.ref("Tr2SSSSS")
  subSurfaceScattering = new Tr2SSSSS();

  /** m_shadowQuality (ShadowQuality - enum ShadowQuality) [READWRITE, NOTIFY] */
  @type.int32
  @type.enum("trinity.ShadowQuality")
  shadowQualitySetting = 3;

  /** m_sunColor (Color) [READWRITE, PERSIST] */
  @type.color
  @meta.ui({
    group: "Lighting"
  })
  sunDiffuseColor = vec4.fromValues(1, 1, 1, 1);

  /** m_sunColorWithDynamicLights (Color) [READWRITE, PERSIST] */
  @type.color
  @meta.ui({
    group: "Lighting"
  })
  sunDiffuseColorWithDynamicLights = vec4.fromValues(1, 1, 1, 1);

  /** m_envMapRotation (Quaternion) [READWRITE, PERSIST] */
  @type.quat
  @meta.ui({
    group: "Lighting"
  })
  envMapRotation = quat.create();

  /** m_ballpark (IEveBallparkPtr) [READWRITE] */
  @type.object.ref("IEveBallpark")
  ballpark = null;

  /**
   * Carbon: m_audioWorld (EveSpaceScene.h:527-528 at trinity 6c8e8f3bb): carbon-audio's AudWorld, null when
   * unavailable.
   *
   * @carbon
   */
  @type.object.ref("ITr2AudWorld")
  _audioWorld = null;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_sunBall (ITriVectorFunctionPtr) [READWRITE, PERSIST] */
  @type.object.ref("ITriVectorFunction")
  sunBall = null;

  /** m_sceneDefaultPostProcess (Tr2PostProcess2Ptr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2PostProcess2")
  postprocess = null;

  /** m_virtualCameraSystem (EveVirtualCameraSystemPtr) [READWRITE, PERSIST] */
  @type.object.ref("EveVirtualCameraSystem")
  virtualCameraSystem = null;

  /** m_warpTunnel (IEveSpaceObject2Ptr) [READWRITE] */
  @type.object.ref("IEveSpaceObject2")
  warpTunnel = null;

  /** m_perFrameDebug (float) [READWRITE] */
  @type.float32
  perFrameDebug = 0;

  /** m_cascadedShadowMap (Tr2ShadowMapPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2ShadowMap")
  cascadedShadowMap = null;

  /**
   * m_reflectionShadowMap (h:414) [READ]: reflections' own cascaded map, made by EnableShadowsInReflections; exposed
   * since trinity 25aac7a14 (EveSpaceScene_Blue.cpp:258-262 there) so its splits can be tuned.
   */
  @type.object.ref("Tr2ShadowMap")
  reflectionShadowMap = null;

  /**
   * Carbon MAP_PROPERTY "shadowsInReflections" over
   * IsShadowsInReflectionsEnabled/EnableShadowsInReflections
   * (EveSpaceScene_Blue.cpp:532-537): whether reflections own a cascaded
   * shadow map (used only while shadows are enabled).
   *
   * @implemented
   * @returns {boolean} True when reflections own a shadow map.
   */
  @type.boolean
  @meta.ui({
    group: "Shadows"
  })
  get shadowsInReflections()
  {
    return this.IsShadowsInReflectionsEnabled();
  }

  /**
   * Creates or drops the reflection shadow map.
   *
   * @implemented
   * @param {boolean} value True to create the reflection shadow map, false to drop it.
   */
  set shadowsInReflections(value)
  {
    this.EnableShadowsInReflections(value);
  }

  /**
   * Carbon MAP_PROPERTY_READONLY "quadRenderer" over GetQuadRenderer
   * (EveSpaceScene_Blue.cpp:448-451): the shared quad renderer that batches
   * space object attachments. notOwned: the scene uses the singleton and does not own it, and no walk enters
   * infrastructure, which manages itself.
   *
   * @implemented
   * @returns {Tr2QuadRenderer} The shared quad renderer.
   */
  @type.object.ref("Tr2QuadRenderer")
  get quadRenderer()
  {
    return this.GetQuadRenderer();
  }

  /** g_lensflaresInReflections (cpp:116-117): draw lens flares into ULTRA reflections. */
  @be.setting({
    name: "lensflaresInReflections",
    category: SettingCategory.LIGHTING
  })
  static lensflaresInReflections = true;

  /** RenderReflectionPass's per-face DepthMap provider and matrices. */
  _reflectionFaceDepth = new Tr2TextureReference();
  /** RenderReflectionPass's view for the face it draws. */
  _reflectionView = mat4.create();
  /** RenderReflectionPass's view for the planets on the face it draws. */
  _reflectionPlanetView = mat4.create();
  /** RenderReflectionPass's projection for the planets. */
  _reflectionPlanetProjection = mat4.create();
  /** RenderReflectionPass's projection for the face. */
  _reflectionProjection = mat4.create();
  /** RenderReflectionPass's jitter matrix for the face. */
  _reflectionJitter = mat4.create();
  /** RenderReflectionPass's copy of the main view's frustum, Carbon's local (cpp:1880 at trinity 2387352d). */
  _reflectionNormalFrustum = new TriFrustum();
  /** RenderReflectionPass's planet-scale frustum, Carbon's local (cpp:1897-1916 at trinity 2387352d), derived per face. */
  _reflectionPlanetFrustum = new TriFrustum();
  /** RenderReflectionPass's visible lens flare renderables, emptied for each face. */
  _reflectionLensflareRenderables = [];
  /** _RenderReflectionDynamicObjects's visible renderables, emptied at the start of each call. */
  _reflectionRenderables = [];
  /** _RenderReflectionDynamicObjects's transparent objects, emptied at the start of each call. */
  _reflectionTransparentObjects = [];

  /** m_updateTime (Be::Time) [READ] */
  @type.int64
  updateTime = 0;

  /** m_useSunColorWithDynamicLights (bool) [READWRITE, PERSIST] */
  @type.boolean
  @meta.ui({
    group: "Lighting"
  })
  useSunDiffuseColorWithDynamicLights = false;

  /** m_envMap1 (ITr2TextureProviderPtr) [READ] */
  @type.object.ref("ITr2TextureProvider")
  @meta.ui({
    group: "Lighting"
  })
  envMap1 = null;

  /** m_envMap2 (ITr2TextureProviderPtr) [READ] */
  @type.object.ref("ITr2TextureProvider")
  @meta.ui({
    group: "Lighting"
  })
  envMap2 = null;

  /** m_envMap3 (ITr2TextureProviderPtr) [READ] */
  @type.object.ref("ITr2TextureProvider")
  @meta.ui({
    group: "Lighting"
  })
  envMap3 = null;

  // Carbon m_updateContext (protected, absent from the Blue scan): the scene
  // owns ONE frame context, constructed once and re-stamped each Update. The
  // host/driver stamps .device per pass before calling Update; the camera is
  // the Tr2Renderer view statics, as in Carbon.
  /** @carbon */
  updateContext = new EveUpdateContext();

  /**
   * MAP_PROPERTY "gpuParticleSystem" (EveSpaceScene_Blue.cpp:453): the GPU
   * particle system, held by the update context, which hands it to emitters.
   *
   * @returns {Tr2GpuParticleSystem|null} The GPU particle system.
   */
  @type.rootRef("Tr2GpuParticleSystem")
  get gpuParticleSystem()
  {
    return this.GetGpuParticleSystem();
  }

  /**
   * MAP_PROPERTY "gpuParticleSystem"; see the getter.
   *
   * @param {Tr2GpuParticleSystem|null} ps The GPU particle system.
   */
  set gpuParticleSystem(ps)
  {
    this.SetGpuParticleSystem(ps);
  }

  /**
   * Carbon GetGpuParticleSystem (EveSpaceScene.h:533-536).
   *
   * @implemented
   * @returns {object|null} The Tr2GpuParticleSystem, or null.
   * @carbon
   */
  GetGpuParticleSystem()
  {
    return this.updateContext.GetGpuParticleSystem();
  }

  /**
   * Carbon SetGpuParticleSystem (EveSpaceScene.h:537-540).
   * Shared assignment never destroys the old system; JS callers explicitly Destruct
   * only when its final owner releases it, replacing Carbon shared-pointer destruction.
   *
   * @adapted
   * @param {object|null} ps The Tr2GpuParticleSystem, or null.
   * @carbon
   */
  SetGpuParticleSystem(ps)
  {
    this.updateContext.SetGpuParticleSystem(ps);
  }

  // Carbon m_sceneDefaultPostProcessAttributes (EveSpaceScene.h:665, ctor
  // CreateInstance cpp:298): the scene default's attribute snapshot, refreshed
  // by UpdatePostProcessAttributes each frame.
  /** @carbon */
  _sceneDefaultPostProcessAttributes = new Tr2PostProcessAttributes();

  // Carbon m_combinedPostProcess (EveSpaceScene.h:661): the merged output
  // post-process, lazily constructed on first combine (cpp:371-374).
  /** @carbon */
  _combinedPostProcess = null;

  // Carbon m_currentSunColor / m_currentNebulaIntensity /
  // m_currentReflectionIntensity (EveSpaceScene.h:500-501/675, protected):
  // outputs of the BeginRender lighting-override blend (cpp:1422-1424 at trinity 2387352d).
  /** @carbon */
  currentSunColor = vec4.fromValues(1, 1, 1, 1);

  /** @carbon */
  currentNebulaIntensity = 1;

  /** @carbon */
  currentReflectionIntensity = 1;

  // Carbon m_viewLast / m_projectionLast / m_jitterMatrix
  // (EveSpaceScene.h:305-306, protected): the previous frame's camera, which
  // the per-frame vertex block hands to the shader for motion vectors.
  /** @carbon */
  viewLast = mat4.create();

  /** m_projectionLast (Matrix): the previous frame's projection (h:305). @carbon */
  projectionLast = mat4.create();

  /** m_jitterMatrix (Matrix): the view's sub-pixel offset, written by SetCamera. @carbon */
  jitterMatrix = mat4.create();

  // SetCamera writes the camera's matrices each view, EndRender stores viewLast and projectionLast, and
  // EveSpaceSceneRenderDriver hands the last-frame pair in and out around them (EveSpaceSceneRenderDriver.cpp:520-521,
  // 587-588), so SetCamera's reprojection reads last frame's pair.

  /** m_projection (Matrix): the camera's unjittered projection, which EndRender stores as projectionLast. @carbon */
  projection = mat4.create();

  /** m_jitteredProjection (Matrix): `m_projection * m_jitterMatrix`, what the view draws with. @carbon */
  jitteredProjection = mat4.create();

  /**
   * m_reprojectionMatrix (Matrix) (EveSpaceScene.cpp:219): from this view's projection space to last frame's, written by
   * SetCamera.
   *
   * @carbon
   */
  reprojectionMatrix = mat4.create();

  /** m_upscalingAmount (float) (EveSpaceScene.h:650, 1 by default at cpp:220), written by SetCamera. @carbon */
  upscalingAmount = 1;

  /** m_mipLodBias (float) (cpp:221), the per-frame pixel block's SceneMipLodBias, written by SetCamera. @carbon */
  mipLodBias = 0;

  /**
   * Sets the view's camera: its matrices and rendering parameters, the jittered projection onto the renderer, and the
   * frustum and detail thresholds culling and LOD use (EveSpaceScene.cpp:494-512). Called for every view before the
   * frame's Update and before the view is rendered.
   *
   * @param {EveSceneViewCamera} camera The view's camera.
   * @returns {void}
   * @carbon
   */
  SetCamera(camera)
  {
    mat4.copy(this.projection, camera.projection);
    mat4.copy(this.jitterMatrix, camera.jitterMatrix);
    // Carbon (row-vector): m_projection * m_jitterMatrix, projection first, so gl-matrix swaps the operands.
    mat4.multiply(this.jitteredProjection, this.jitterMatrix, this.projection);
    // Carbon (row-vector): Inverse( m_projection ) * Inverse( camera.view ) * m_viewLast * m_projectionLast, applied
    // left to right, so gl-matrix composes right to left.
    mat4.invert(REPROJECTION_SCRATCH, this.projection);
    mat4.invert(REPROJECTION_VIEW_SCRATCH, camera.view);
    mat4.multiply(REPROJECTION_SCRATCH, REPROJECTION_VIEW_SCRATCH, REPROJECTION_SCRATCH);
    mat4.multiply(REPROJECTION_SCRATCH, this.viewLast, REPROJECTION_SCRATCH);
    mat4.multiply(this.reprojectionMatrix, this.projectionLast, REPROJECTION_SCRATCH);
    this.upscalingAmount = camera.upscalingAmount;
    this.mipLodBias = camera.mipLodBias;
    Tr2Renderer.SetProjectionTransform(this.jitteredProjection);

    const context = this.updateContext;
    context.SetFrustum(camera.frustum);
    context.SetHighDetailThreshold(EveSpaceScene.eveSpaceSceneHighDetailThreshold / camera.upscalingAmount);
    context.SetMediumDetailThreshold(EveSpaceScene.eveSpaceSceneMediumDetailThreshold / camera.upscalingAmount);
    context.SetLowDetailThreshold(EveSpaceScene.eveSpaceSceneLowDetailThreshold / camera.upscalingAmount);
    context.SetVisibilityThreshold(EveSpaceScene.eveSpaceSceneVisibilityThreshold / camera.upscalingAmount);
    context.SetLodFactor(EveSpaceScene.eveSpaceSceneLODFactor / camera.upscalingAmount);
    context.raytracingEnabled = this.shadowQualitySetting === ShadowQuality.SHADOW_RAYTRACED && this._enableShadows;
  }

  /**
   * The matrix from this view's projection space to last frame's (EveSpaceScene.cpp:4111-4114).
   *
   * @returns {mat4} The scene's reprojection matrix, by reference.
   * @carbon
   */
  GetReprojectionMatrix()
  {
    return this.reprojectionMatrix;
  }

  /**
   * Passes the update context's origin to the audio world when the scene has a ballpark, creating carbon-audio's
   * AudWorld on first use; without one it does nothing
   * (EveSpaceScene.cpp:513-532 at trinity 6c8e8f3bb).
   *
   * @adapted Carbon casts the ballpark to IEveReferencePoint and tests the cast; ballpark is an IEveBallpark, which
   *   derives from it, so the null test gives the same answer, as UpdateOrigin's does.
   * @carbon
   * @returns {void}
   */
  UpdateAudioWorld()
  {
    if (!this.ballpark)
    {
      return;
    }

    const origin = this.updateContext.GetOrigin();

    if (!this._audioWorld)
    {
      this._audioWorld = BeClasses.CreateInstanceFromName("AudWorld");
      if (!this._audioWorld)
      {
        return;
      }
    }

    this._audioWorld.SetSceneOrigin(origin[0], origin[1], origin[2]);
  }

  /**
   * The scene's update (EveSpaceScene.cpp:461-484): fences the ring buffers by the main-thread context's frames, then
   * runs UpdateFrame once a frame. A second call in the same frame only recombines the post-process attributes, which
   * another render driver may have changed.
   *
   * @param {number} realTime The real time.
   * @param {number} simTime The simulation time.
   * @returns {void}
   * @carbon
   */
  Update(realTime, simTime)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::Update");
    try
    {
      // Carbon cpp:466-470, first thing: fence the rings by the main-thread
      // context's frames, so uploads the GPU has finished with are reclaimed.
      const mainContext = Tr2RenderContext_GetMainThreadRenderContext();
      const frame = mainContext.GetRecordingFrameNumber();
      Tr2RingBuffer.setInstanceFrameNumbers(frame, mainContext.GetRenderedFrameNumber());

      if (frame === this._lastUpdateFrame)
      {
        // Carbon cpp:472-478: already updated this frame, but another render driver may have changed the post-process settings since.
        this.UpdatePostProcessAttributes();
        return;
      }
      this._lastUpdateFrame = frame;

      this.UpdateFrame(realTime, simTime);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Per-frame part of the update (EveSpaceScene.cpp:518 on): stamps the scene-owned frame context (time, origin,
   * data-texture manager), then drives every collection in Carbon's order - background objects, warp tunnel,
   * starfield, static particles, data textures, distance fields, lensflares, virtual camera system, curve sets, then
   * all space/UI objects synchronous first and asynchronous second (Carbon parallelizes the async pass on a task
   * group; JS runs it sequentially). Then combines the post-process attributes and finally reads the sun direction
   * from the sun ball. It uses the camera SetCamera set before it for LOD.
   *
   * @adapted sunBall is notOwned: a ball that ended with the object it moves reads as none (Carbon's keeps it)
   * @param {number} realTime The real time.
   * @param {number} simTime The simulation time.
   * @returns {void}
   * @carbon
   */
  UpdateFrame(realTime, simTime)
  {
    if (!this.update)
    {
      return;
    }

    const context = this.updateContext;
    context.SetTime(simTime);
    context.UpdateOrigin(this.ballpark);
    this.UpdateAudioWorld();
    context.SetDataTextureManager(this.dataTextureMgr);

    const updateBackgroundObjectsZone = TelemetryZone.begin(TrinityTelemetryCategory(), "UpdateBackgroundObjects");
    for (let i = 0; i < this.backgroundObjects.length; i++)
    {
      const object = this.backgroundObjects[i];
      object.UpdateSyncronous(context);
    }
    for (let i = 0; i < this.backgroundObjects.length; i++)
    {
      const object = this.backgroundObjects[i];
      object.UpdateAsyncronous(context);
    }
    TelemetryZone.end(updateBackgroundObjectsZone);

    if (this.warpTunnel)
    {
      this.warpTunnel.UpdateSyncronous(context);
      this.warpTunnel.UpdateAsyncronous(context);
    }

    this.UpdatePlanets(context);

    if (this.starfield) this.starfield.Update(simTime);

    for (let i = 0; i < this.staticParticles.length; i++)
    {
      const staticParticles = this.staticParticles[i];
      staticParticles.Update(context);
    }

    if (this.dataTextureMgr !== null) this.dataTextureMgr.Update(context);

    for (let i = 0; i < this.distanceFields.length; i++)
    {
      const distanceField = this.distanceFields[i];
      distanceField.Update(context);
    }

    for (let i = 0; i < this.lensflares.length; i++)
    {
      const lensflare = this.lensflares[i];
      lensflare.Update(realTime, simTime);
    }

    if (this.virtualCameraSystem !== null) this.virtualCameraSystem.Update(realTime);

    for (let i = 0; i < this.curveSets.length; i++)
    {
      const curveSet = this.curveSets[i];
      curveSet.Update__RealTimeSimTime(realTime, simTime);
    }

    const updateSyncronousZone = TelemetryZone.begin(TrinityTelemetryCategory(), "UpdateSyncronous");
    for (let i = 0; i < this.objects.length; i++)
    {
      const object = this.objects[i];
      object.UpdateSyncronous(context);
    }
    for (let i = 0; i < this.uiObjects.length; i++)
    {
      const object = this.uiObjects[i];
      object.UpdateSyncronous(context);
    }
    TelemetryZone.end(updateSyncronousZone);

    const updateAsyncronousZone = TelemetryZone.begin(TrinityTelemetryCategory(), "UpdateAsyncronous");
    for (let i = 0; i < this.objects.length; i++)
    {
      const object = this.objects[i];
      object.UpdateAsyncronous(context);
    }
    for (let i = 0; i < this.uiObjects.length; i++)
    {
      const object = this.uiObjects[i];
      object.UpdateAsyncronous(context);
    }
    TelemetryZone.end(updateAsyncronousZone);

    // Drain the actions the updates queued (EveSpaceScene.cpp:624), after the
    // async pass and before the post-process combine and the sun read.
    ExecuteMainThreadActions();

    // Combine the post-process attributes (Carbon cpp:627).
    this.UpdatePostProcessAttributes();

    // Sun direction from the sun ball: the normalized sun position, negated
    // (Carbon: m_sunData.DirWorld = -Normalize(sunDirection)).
    const sunBall = this.sunBall !== null && !this.sunBall.IsDestructed() ? this.sunBall : null;
    if (sunBall !== null)
    {
      sunBall.Update__Ticks(simTime, sunDirectionScratch);
      vec3.normalize(sunDirectionScratch, sunDirectionScratch);
      vec3.negate(this.sunDirection, sunDirectionScratch);
    }

    this.updateTime = simTime;
  }

  /**
   * Immediate pick, awaitable because WebGPU cannot block on readback.
   *
   * @adapted
   * @param {number} x The pick x coordinate, in pixels.
   * @param {number} y The pick y coordinate, in pixels.
   * @param {TriProjection} projection The projection to pick with.
   * @param {TriView} view The view to pick with.
   * @param {TriViewport} viewport The viewport the pixel is in.
   * @param {number} [pickTypes=TR2_PICK_TYPE_DEFAULT] The Tr2PickTypes bits that select what is picked.
   * @returns {Promise<*>} The picked object, or null.
   */
  async PickObject(x, y, projection, view, viewport, pickTypes = TR2_PICK_TYPE_DEFAULT)
  {
    const result = await this.PickObjectAndExtraData(x, y, projection, view, viewport, pickTypes);
    return result ? result[0] : null;
  }

  /**
   * Carbon method PickAsyncObject (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS).
   *
   * @implemented
   * @param {EvePickingContext} listener The context that owns the request; nothing is picked without one.
   * @param {number} x The pick x coordinate, in pixels.
   * @param {number} y The pick y coordinate, in pixels.
   * @param {TriProjection} projection The projection to pick with.
   * @param {TriView} view The view to pick with.
   * @param {TriViewport} viewport The viewport the pixel is in.
   * @param {number} [pickTypes=TR2_PICK_TYPE_DEFAULT] The Tr2PickTypes bits that select what is picked.
   * @returns {*} The latest completed pick's object, or null.
   */
  PickAsyncObject(listener, x, y, projection, view, viewport, pickTypes = TR2_PICK_TYPE_DEFAULT)
  {
    if (!listener) return null;
    return this.PerformPicking(listener, false, x, y, projection, view, viewport, pickTypes)[0];
  }

  /**
   * Carbon method PickObjectAndAreaID -> PyPickObjectAndAreaID (MAP_METHOD).
   *
   * @adapted
   * @param {number} x The pick x coordinate, in pixels.
   * @param {number} y The pick y coordinate, in pixels.
   * @param {TriProjection} projection The projection to pick with.
   * @param {TriView} view The view to pick with.
   * @param {TriViewport} viewport The viewport the pixel is in.
   * @param {number} [pickTypes=TR2_PICK_TYPE_DEFAULT] The Tr2PickTypes bits that select what is picked.
   * @returns {Promise<Array|null>} The picked object and area id, or null when nothing was hit.
   */
  async PickObjectAndAreaID(x, y, projection, view, viewport, pickTypes = TR2_PICK_TYPE_DEFAULT)
  {
    const result = await this.PickObjectAndExtraData(x, y, projection, view, viewport, pickTypes);
    return result ? result.slice(0, 2) : null;
  }

  /**
   * Owns a fresh listener, so an immediate call can never return an earlier hit.
   *
   * @adapted
   * @param {number} x The pick x coordinate, in pixels.
   * @param {number} y The pick y coordinate, in pixels.
   * @param {TriProjection} projection The projection to pick with.
   * @param {TriView} view The view to pick with.
   * @param {TriViewport} viewport The viewport the pixel is in.
   * @param {number} [pickTypes=TR2_PICK_TYPE_DEFAULT] The Tr2PickTypes bits that select what is picked.
   * @returns {Promise<Array|null>} The picked object, extra data 1 and extra data 2, or null when nothing was hit.
   */
  async PickObjectAndExtraData(x, y, projection, view, viewport, pickTypes = TR2_PICK_TYPE_DEFAULT)
  {
    const listener = new EvePickingContext();
    try
    {
      const result = await this.PerformPicking(listener, true, x, y, projection, view, viewport, pickTypes);
      return result[0] ? result : null;
    }
    finally
    {
      listener.Destruct();
    }
  }

  /**
   * Native polling: submit this pixel and return the latest completed result.
   *
   * @implemented
   * @param {EvePickingContext} listener The context that owns the request; nothing is picked without one.
   * @param {number} x The pick x coordinate, in pixels.
   * @param {number} y The pick y coordinate, in pixels.
   * @param {TriProjection} projection The projection to pick with.
   * @param {TriView} view The view to pick with.
   * @param {TriViewport} viewport The viewport the pixel is in.
   * @param {number} [pickTypes=TR2_PICK_TYPE_DEFAULT] The Tr2PickTypes bits that select what is picked.
   * @returns {Array|null} The latest completed pick's object, extra data 1 and extra data 2, or null when nothing was hit.
   */
  PickAsyncObjectAndExtraData(listener, x, y, projection, view, viewport, pickTypes = TR2_PICK_TYPE_DEFAULT)
  {
    if (!listener) return null;
    const result = this.PerformPicking(listener, false, x, y, projection, view, viewport, pickTypes);
    return result[0] ? result : null;
  }

  /** @carbon */
  _pickBuffer = new Tr2TextureAL();
  /** @carbon */
  _pickDepthBuffer = new Tr2TextureAL();
  /** @carbon */
  _pickingBatches = new TriRenderBatchAccumulator(DefaultKeyGenerator);

  /**
   * m_lastUpdateFrame (EveSpaceScene.h:716): the recording frame of the last Update.
   *
   * @carbon
   */
  _lastUpdateFrame = Infinity;

  /** Explicit native destruction cannot be followed by another picking submission. */
  _destroyed = false;

  /**
   * Replaces ~EveSpaceScene and destruction of its owned AL values
   * (EveSpaceScene.cpp:311-347, EveSpaceScene.h:546-549). JavaScript has no
   * deterministic destructor. Stop the scene's render job before calling.
   * The scene-created data texture manager is released with its owner; shared
   * scene objects/managers remain caller-owned. Readback snapshots are
   * owned by their picking contexts and remain usable after the scene retires.
   *
   * Carbon: ~EveSpaceScene (trinity/trinity/Eve/EveSpaceScene.cpp:311-327).
   * @adapted Retains existing JS teardown; the graph dispatches each base hook.
   * @adapted Native primary batches live in the caller-composed batch manager; this scene clears only its owned accumulators.
   * @adapted Native shared-index/baked-morph variable publications are absent; ClearVariableStore detaches the four maintained environment handles.
   * @adapted Explicitly detaches owned list observers, matching native BlueList member destruction (blueexposure/include/BlueListUtil.h:198-204), without clearing content.
   * @returns {void}
   */
  _Destructor()
  {
    if (this._destroyed) return;
    this._destroyed = true;
    this.ClearVariableStore();
    this.SetShLightingManager(null);
    this._pickingBatches.Clear();
    this.ClearBatches(this._secondaryBatches);
    for (const batches of this._shadowBatches) batches.Clear();
    this._pickBuffer.Destroy();
    this._pickDepthBuffer.Destroy();
    // m_xBuffer = Tr2ConstantBufferAL() (cpp:344-346).
    this._perFrameVSBuffer.Destroy();
    this._perFramePSBuffer.Destroy();
    this._shadowPerFrameVSBuffer.Destroy();
    this.dataTextureMgr.Release();
    this.ClearComponentRegistry();
    this.backgroundObjects.SetNotify(null);
    this.planets.SetNotify(null);
    this.objects.SetNotify(null);
    this.uiObjects.SetNotify(null);
  }

  /**
   * Carbon ReleaseResources (EveSpaceScene.cpp:329-348): clears both env-map
   * variables, and on a full release drops the per-frame constant buffers.
   *
   * @implemented
   * @param {number} s TriStorageFlags.
   * @carbon
   */
  ReleaseResources(s)
  {
    if (this._staticEnvMapHandle)
    {
      this._staticEnvMapHandle.Clear();
    }
    if (this._envMapHandle)
    {
      this._envMapHandle.Clear();
    }

    if ((s & TriStorageFlags.TRISTORAGE_ALL) === TriStorageFlags.TRISTORAGE_ALL)
    {
      // m_xBuffer = Tr2ConstantBufferAL().
      this._perFrameVSBuffer.Destroy();
      this._perFramePSBuffer.Destroy();
      this._shadowPerFrameVSBuffer.Destroy();
    }
  }

  /**
   * Carbon OnPrepareResources (EveSpaceScene.cpp:433-441): the 1x1 picking
   * target and its depth buffer.
   *
   * @implemented
   * @returns {boolean} False when either cannot be created.
   * @carbon
   */
  _OnPrepareResources()
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();

    if (Failed(this._pickBuffer.Create__GpuUsageCpuUsage(
      Tr2BitmapDimensions.create__WidthHeightMipCountFormat(1, 1, 1, PixelFormat.PIXEL_FORMAT_R32G32B32A32_UINT),
      Tr2GpuUsage.RENDER_TARGET, Tr2CpuUsage.READ_OFTEN, renderContext)))
    {
      return false;
    }
    if (Failed(this._pickDepthBuffer.Create__GpuUsage(
      Tr2BitmapDimensions.create__WidthHeightMipCountFormat(1, 1, 1, PixelFormat.PIXEL_FORMAT_D24_UNORM_S8_UINT),
      Tr2GpuUsage.DEPTH_STENCIL, renderContext)))
    {
      return false;
    }

    return true;
  }

  /**
   * Clears environment publications (EveSpaceScene.cpp:2992-3000). The native
   * shared-index and baked-morph handles are not owned by this scene port.
   *
   * @adapted
   * @carbon
   */
  ClearVariableStore()
  {
    this._envMap1Handle.Clear();
    this._envMap2Handle.Clear();
    this._reflectionMapHandle.Clear();
    this._reflectionMaskMapHandle.Clear();
  }

  /**
   * Carbon GetShLightingManager (EveSpaceScene.cpp:3331-3334).
   *
   * @implemented
   * @returns {import("../../core/lighting/Tr2ShLightingManager.js").Tr2ShLightingManager|null} The scene's SH lighting manager, or null.
   * @carbon
   */
  GetShLightingManager()
  {
    return this._shLightingManager;
  }

  /**
   * Carbon SetShLightingManager (EveSpaceScene.cpp:3336-3386): unregisters the
   * planets' and objects' secondary light sources from the old manager and
   * clears the objects' SH lighting, then registers them with the new one.
   *
   * Fix (EveSpaceScene.cpp:3336-3385, :3424-3431; Carbon known defect CE-334): an insert into any list the scene hears
   * registers its secondary light sources, but Carbon's swap moves only the planets and objects, so the background and
   * UI objects' light sources stay with the old manager; here they move too.
   *
   * @implemented
   * @param {import("../../core/lighting/Tr2ShLightingManager.js").Tr2ShLightingManager|null} manager The replacement manager, or null.
   * @returns {void}
   * @carbon
   */
  SetShLightingManager(manager)
  {
    if (this._shLightingManager === manager) return;
    if (this._shLightingManager)
    {
      for (const planet of this.planets)
      {
        const lightSource = BeClasses.DynamicCast(planet, ITr2SecondaryLightSource);
        if (lightSource !== null) lightSource.UnregisterSecondaryLightSource(this._shLightingManager);
      }
      for (const object of this.objects) this._LeaveShLighting(object);
      for (const list of [ this.backgroundObjects, this.uiObjects ])
      {
        for (const object of list)
        {
          const lightSource = BeClasses.DynamicCast(object, ITr2SecondaryLightSource);
          if (lightSource !== null) lightSource.UnregisterSecondaryLightSource(this._shLightingManager);
        }
      }
    }
    this._shLightingManager = manager;
    if (manager)
    {
      for (const planet of this.planets) this._JoinShLighting(planet);
      for (const object of this.objects) this._JoinShLighting(object);
      for (const list of [ this.backgroundObjects, this.uiObjects ])
      {
        for (const object of list) this._JoinShLighting(object);
      }
    }
  }

  /**
   * Registers an object as a secondary light with the SH lighting manager, if it is one (Carbon's BlueCastPtr loops,
   * EveSpaceScene::SetShLightingManager and OnListModified).
   *
   * @param {object} object The object.
   * @returns {void}
   */
  _JoinShLighting(object)
  {
    const lightSource = BeClasses.DynamicCast(object, ITr2SecondaryLightSource);
    if (lightSource) lightSource.RegisterSecondaryLightSource(this._shLightingManager);
  }

  /**
   * Takes an object out of the SH lighting manager, if it is a secondary light, and clears the lighting it received.
   *
   * @param {object} object The object.
   * @returns {void}
   */
  _LeaveShLighting(object)
  {
    const lightSource = BeClasses.DynamicCast(object, ITr2SecondaryLightSource);
    if (lightSource) lightSource.UnregisterSecondaryLightSource(this._shLightingManager);
    const receiver = BeClasses.DynamicCast(object, ITr2ShLightingReceiver);
    if (receiver) receiver.ClearShLighting();
  }

  /**
   * Our wrapper selecting one Carbon picking revision. Each request retains
   * its framework so changing the setting cannot reinterpret queued results.
   *
   * @carbon
   * @param {EvePickingContext} listener The context that owns the request and holds the latest result.
   * @param {boolean} immediate True to await this request's readback; false to return the latest completed result.
   * @param {number} x The pick x coordinate, in pixels.
   * @param {number} y The pick y coordinate, in pixels.
   * @param {TriProjection} projection The projection to pick with.
   * @param {TriView} view The view to pick with.
   * @param {TriViewport} viewport The viewport the pixel is in.
   * @param {number} [pickTypes=TR2_PICK_TYPE_DEFAULT] The Tr2PickTypes bits that select what is picked.
   * @param {Tr2RenderContext} [renderContext] The render context; the main-thread context by default.
   * @returns {Array|Promise<Array>} The object, extra data 1 and extra data 2; a promise of them when immediate.
   */
  PerformPicking(listener, immediate, x, y, projection, view, viewport, pickTypes = TR2_PICK_TYPE_DEFAULT,
    renderContext = Tr2RenderContext_GetMainThreadRenderContext())
  {
    switch (Tr2RenderContext.eveSpacePickingFramework)
    {
      case "objectId": return this.PerformPicking__ObjectId(listener, immediate, x, y, projection, view, viewport, pickTypes, renderContext);
      case "pointer": return this.PerformPicking__Pointer(listener, immediate, x, y, projection, view, viewport, pickTypes, renderContext);
      default: throw new TypeError("Unknown eveSpacePickingFramework; expected objectId or pointer.");
    }
  }

  /**
   * Pre-92483097 EveSpaceScene.cpp:3578-3771: retained collision-set indices,
   * request-owned BGRA8 main target and independent float debug target.
   * Browser readback readiness replaces native frame-number synchronization.
   * Instanced meshes are not picked in this framework: current Carbon picks
   * them only through the readback framework (EveInstancedMeshManager.h:100,
   * 279), and the pre-92483097 manager bodies are not ported. Nor is this framework's
   * debug Pick, which drew into the debug target (pre-92483097 Tr2DebugRenderer.cpp:747-770);
   * current Carbon's Pick runs in PerformPicking__Pointer.
   *
   * @adapted
   * @carbon
   * @param {EvePickingContext} listener The context that owns the request and holds the latest result.
   * @param {boolean} immediate True to await this request's readback; false to return the latest completed result.
   * @param {number} x The pick x coordinate, in pixels.
   * @param {number} y The pick y coordinate, in pixels.
   * @param {TriProjection} projection The projection to pick with.
   * @param {TriView} view The view to pick with.
   * @param {TriViewport} viewport The viewport the pixel is in.
   * @param {number} [pickTypes=TR2_PICK_TYPE_DEFAULT] The Tr2PickTypes bits that select what is picked.
   * @param {Tr2RenderContext} [renderContext] The render context; the main-thread context by default.
   * @returns {Array|Promise<Array>} The object, extra data 1 and extra data 2; a promise of them when immediate.
   */
  PerformPicking__ObjectId(listener, immediate, x, y, projection, view, viewport, pickTypes = TR2_PICK_TYPE_DEFAULT,
    renderContext = Tr2RenderContext_GetMainThreadRenderContext())
  {
    if (this._destroyed) throw new Error("Cannot pick a destroyed EveSpaceScene.");
    if (!renderContext.IsValid()) return immediate ? Promise.resolve([null, 0, 0]) : [null, 0, 0];
    const request = new EvePendingPickingReadback(x, y, "objectId");
    listener.readbacks.push(request);
    const esm = renderContext.GetEffectStateManager();
    const inverted = esm.IsDepthTestInverted(), managed = esm.IsManagedRendering();
    Tr2Renderer.PushProjection();
    Tr2Renderer.PushViewTransform();
    esm.PushViewport();
    try
    {
      const pixel = screenToProjection(x, y, viewport);
      this.SetupTransformsForPicking(pixel.x, pixel.y, projection, view, viewport, renderContext);
      const visible = this.GetPickingObjectsToRender(renderContext);
      for (const renderable of visible)
      {
        const pickable = BeClasses.DynamicCast(renderable, ITr2Pickable);
        if (pickable) request.collisionSet.push([pickable, renderable]);
      }
      const batches = this._pickingBatches;
      batches.SetTriPoolAllocator(renderContext.GetTriPoolAllocator());
      // Waiting: EvePendingPickingReadback. Pre-92483097 cpp:3621-3639 gathered
      // the instanced meshes here; current Carbon picks them only through the
      // readback framework (EveInstancedMeshManager.h:100, 279), so this
      // framework gathers none.
      if ((request.collisionSet.length || batches.GetBatchCount()) && !Failed(renderContext.BeginScene()))
      {
        try
        {
          esm.SetInvertedDepthTest(true);
          esm.BeginManagedRendering();
          const buffer = request.mainPickBuffer;
          buffer.PrepareResources();
          if (buffer.BeginRendering(0, renderContext))
          {
            try
            {
              for (let index = 0; index < request.collisionSet.length; index++)
              {
                const [pickable, renderable] = request.collisionSet[index];
                const data = renderable.GetPerObjectData(batches);
                if (data)
                {
                  data.SetUserData(index);
                }
                if (pickTypes !== Tr2PickType.PICK_TYPE_PICKING)
                  pickable.GetPickingBatches(batches, pickTypes & ~Tr2PickType.PICK_TYPE_PICKING, data);
                if (pickTypes & Tr2PickType.PICK_TYPE_PICKING)
                  pickable.GetPickingBatches(batches, Tr2PickType.PICK_TYPE_PICKING, data);
              }
              batches.Finalize();
              esm.ApplyStandardStates(RenderingMode.RM_PICKING);
              renderContext.RenderBatchesForPicking__ObjectId(batches, "Picking");
            }
            finally { buffer.EndRendering(renderContext); }
            batches.Clear();
            request.MapMain(immediate, renderContext);
          }
        }
        finally { renderContext.EndScene(); }
      }
    }
    catch (error)
    {
      listener.readbacks.splice(listener.readbacks.indexOf(request), 1);
      request.Destruct();
      throw error;
    }
    finally
    {
      this._pickingBatches.Clear();
      if (!managed) esm.EndManagedRendering();
      esm.SetInvertedDepthTest(inverted);
      esm.PopViewport();
      Tr2Renderer.PopViewTransform();
      Tr2Renderer.PopProjection();
    }
    return immediate ? this._AwaitPicking(listener, renderContext) : this._PollPicking(listener, renderContext);
  }

  /**
   * Carbon's file-static CreatePickingFrustum (EveSpaceScene.cpp:135-147): the
   * renderer's view and projection over a one-pixel viewport.
   *
   * @implemented
   * @returns {TriFrustum} The picking frustum.
   */
  CreatePickingFrustum()
  {
    const frustum = new TriFrustum();
    frustum.DeriveFrustum(Tr2Renderer.GetViewTransform(), Tr2Renderer.GetViewPosition(),
      Tr2Renderer.GetProjectionTransform(), { width: 1, height: 1 });
    return frustum;
  }

  /**
   * Carbon 92483097's regular-object GPU pass. Call between scene renders. Submission and
   * state restoration finish synchronously before any WebGPU readback is awaited.
   * Instanced meshes come from the manager's GetPickingBatches (cpp:3606-3624).
   * Skinned and interior picking remain separate ports.
   *
   * @adapted Carbon gathers the instanced batches before it checks the pick
   *   buffers; here they are gathered once the buffers exist, inside the block
   *   whose finally clears the picking accumulator, so a failed pick cannot
   *   leave them queued for the next one.
   * @carbon
   * @param {EvePickingContext} listener The context that owns the request and holds the latest result.
   * @param {boolean} immediate True to await this request's readback; false to return the latest completed result.
   * @param {number} x The pick x coordinate, in pixels.
   * @param {number} y The pick y coordinate, in pixels.
   * @param {TriProjection} projection The projection to pick with.
   * @param {TriView} view The view to pick with.
   * @param {TriViewport} viewport The viewport the pixel is in.
   * @param {number} [pickTypes=TR2_PICK_TYPE_DEFAULT] The Tr2PickTypes bits that select what is picked.
   * @param {Tr2RenderContext} [renderContext] The render context; the main-thread context by default.
   * @returns {Array|Promise<Array>} The object, extra data 1 and extra data 2; a promise of them when immediate.
   */
  PerformPicking__Pointer(listener, immediate, x, y, projection, view, viewport, pickTypes = TR2_PICK_TYPE_DEFAULT,
    renderContext = Tr2RenderContext_GetMainThreadRenderContext())
  {
    if (this._destroyed) throw new Error("Cannot pick a destroyed EveSpaceScene.");
    if (!renderContext.IsValid()) return immediate ? Promise.resolve([null, 0, 0]) : [null, 0, 0];
    const request = new EvePendingPickingReadback(x, y);
    listener.readbacks.push(request);
    const esm = renderContext.GetEffectStateManager();
    const inverted = esm.IsDepthTestInverted();
    const managed = esm.IsManagedRendering();
    Tr2Renderer.PushProjection();
    Tr2Renderer.PushViewTransform();
    esm.PushViewport();
    try
    {
      const pixel = screenToProjection(x, y, viewport);
      this.SetupTransformsForPicking(pixel.x, pixel.y, projection, view, viewport, renderContext);
      const visible = this.GetPickingObjectsToRender(renderContext);
      if (!this._pickBuffer.IsValid())
      {
        this._pickBuffer.Create__GpuUsageCpuUsage(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(1, 1, 1, PixelFormat.PIXEL_FORMAT_R32G32B32A32_UINT),
          Tr2GpuUsage.RENDER_TARGET, Tr2CpuUsage.READ_OFTEN, renderContext);
      }
      if (!this._pickDepthBuffer.IsValid())
      {
        this._pickDepthBuffer.Create__GpuUsage(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(1, 1, 1, PixelFormat.PIXEL_FORMAT_D24_UNORM_S8_UINT),
          Tr2GpuUsage.DEPTH_STENCIL, renderContext);
      }
      if (this._pickBuffer.IsValid() && this._pickDepthBuffer.IsValid() && !Failed(renderContext.BeginScene()))
      {
        try
        {
          esm.SetInvertedDepthTest(true);
          esm.BeginManagedRendering();
          esm.PushRenderTarget__TextureAL(this._pickBuffer);
          esm.PushDepthStencilBuffer__TextureAL(this._pickDepthBuffer);
          try
          {
            renderContext.Clear({ clearColor: true, clearDepth: true, color: [0, 0, 0, 0], depth: 0 });
            esm.SetFullScreenViewport();
            const batches = this._pickingBatches;
            batches.SetTriPoolAllocator(renderContext.GetTriPoolAllocator());
            // Carbon cpp:3606-3624: the shared instanced meshes' batches.
            {
              const instancedBatches = [];
              if ((pickTypes & Tr2PickType.PICK_TYPE_OPAQUE) !== 0)
              {
                instancedBatches.push([ TriBatchType.TRIBATCHTYPE_OPAQUE, batches ]);
              }
              if ((pickTypes & Tr2PickType.PICK_TYPE_TRANSPARENT) !== 0)
              {
                instancedBatches.push([ TriBatchType.TRIBATCHTYPE_TRANSPARENT, batches ]);
                instancedBatches.push([ TriBatchType.TRIBATCHTYPE_ADDITIVE, batches ]);
              }
              if (instancedBatches.length !== 0)
              {
                this.instancedMeshManager.GetPickingBatches(request, this.updateContext.GetFrustum(), this.CreatePickingFrustum(),
                  this.updateContext.GetInvLodFactor(), instancedBatches);
              }
            }
            for (const renderable of visible)
            {
              const pickable = BeClasses.DynamicCast(renderable, ITr2Pickable);
              if (!pickable) continue;
              const pointer = request.RetainObject(pickable);
              const data = renderable.GetPerObjectData(batches);
              if (data) data.SetPickingPointer(pointer);
              if (pickTypes !== Tr2PickType.PICK_TYPE_PICKING)
                pickable.GetPickingBatches(batches, pickTypes & ~Tr2PickType.PICK_TYPE_PICKING, data);
              if (pickTypes & Tr2PickType.PICK_TYPE_PICKING)
                pickable.GetPickingBatches(batches, Tr2PickType.PICK_TYPE_PICKING, data);
            }
            batches.Finalize();
            esm.ApplyStandardStates(RenderingMode.RM_PICKING);
            renderContext.RenderBatchesForPicking__Pointer(batches, "Picking");

            // The debug renderer's primitives pick into the same buffer over a cleared depth (cpp:3693-3699).
            renderContext.Clear({ clearDepth: true, color: 0, depth: 0 });
            if (this.debugRenderer) this.debugRenderer.Pick(request, renderContext);
          }
          finally
          {
            this._pickingBatches.Clear();
            esm.PopDepthStencilBuffer();
            esm.PopRenderTarget();
          }
        }
        finally
        {
          renderContext.EndScene();
        }
        request.readback = this._pickBuffer.CreateReadback(Tr2TextureSubresource.create__MipLevel(0), renderContext);
      }
    }
    catch (error)
    {
      listener.readbacks.splice(listener.readbacks.indexOf(request), 1);
      request.Destruct();
      throw error;
    }
    finally
    {
      if (!managed) esm.EndManagedRendering();
      esm.SetInvertedDepthTest(inverted);
      esm.PopViewport();
      Tr2Renderer.PopViewTransform();
      Tr2Renderer.PopProjection();
    }
    return immediate ? this._AwaitPicking(listener, renderContext) : this._PollPicking(listener, renderContext);
  }

  /**
   * Polls request-owned snapshots using their recorded framework, including mixed queues.
   *
   * @param {EvePickingContext} listener The context whose queued requests are polled.
   * @param {Tr2RenderContext} renderContext The render context the readbacks are mapped through.
   * @returns {Array} The listener's object, extra data 1 and extra data 2.
   */
  _PollPicking(listener, renderContext)
  {
    while (listener.readbacks.length)
    {
      const pending = listener.readbacks[0];
      if (pending.framework === "pointer" && !pending.readback.IsValid())
      {
        listener.readbacks.shift().Destruct();
        continue;
      }
      if (pending.readback.IsValid() && !pending.readback.IsReady(renderContext)) break;
      if (pending.debugReadback.IsValid() && !pending.debugReadback.IsReady(renderContext)) break;
      this._ConsumePicking(listener, pending, pending.readback.Map(renderContext), pending.debugReadback.Map(renderContext), false);
    }
    return [listener.GetObject(), listener.GetExtraData1(), listener.GetExtraData2()];
  }

  /**
   * Wait only on the listener's own snapshots; cancellation drops the result.
   *
   * @param {EvePickingContext} listener The context whose queued requests are awaited.
   * @param {Tr2RenderContext} renderContext The render context the readbacks are mapped through.
   * @returns {Promise<Array>} The listener's object, extra data 1 and extra data 2.
   */
  async _AwaitPicking(listener, renderContext)
  {
    while (listener.readbacks.length)
    {
      const pending = listener.readbacks[0];
      const mapping = await pending.readback.Map(renderContext);
      const debug = await pending.debugReadback.Map(renderContext);
      if (listener.readbacks[0] !== pending) continue;
      this._ConsumePicking(listener, pending, mapping, debug, true);
    }
    return [listener.GetObject(), listener.GetExtraData1(), listener.GetExtraData2()];
  }

  /**
   * Decodes before releasing the borrowed mapping and its retained objects.
   *
   * @param {EvePickingContext} listener The context that receives the decoded result.
   * @param {EvePendingPickingReadback} pending The request being consumed; it is removed and destructed.
   * @param {object} mapping The main readback mapping, with result and data.
   * @param {object} debug The debug readback mapping, with result and data.
   * @param {boolean} immediate True when the pick was awaited.
   */
  _ConsumePicking(listener, pending, mapping, debug, immediate)
  {
    const mainData = mapping.result === ALResult.S_OK ? mapping.data : null;
    const debugData = debug.result === ALResult.S_OK ? debug.data : null;
    const result = pending.framework === "objectId"
      // Waiting: EvePendingPickingReadback. Pre-92483097 cpp:3749-3754 decoded
      // an immediate instanced hit with the manager's GetPickedObject, which
      // current Carbon declares (EveInstancedMeshManager.h:103) without a body; no manager is passed.
      ? pending.DecodeResult__ObjectId(mainData, debugData, immediate, null)
      : mainData ? pending.DecodeResult(mainData) : [null, 0, 0];
    listener.UpdateResult(pending.pickedX, pending.pickedY, ...result);
    listener.readbacks.shift();
    pending.Destruct();
  }

  /**
   * Carbon SetupTransformsForPicking (EveSpaceScene.cpp:3780-3809): the view
   * and projection on the renderer, the projection scaled so one pixel covers
   * the viewport and centred on the pick point, then the pick's per-frame
   * records.
   *
   * @adapted
   * @carbon
   * @param {number} fx The pick x in projection space.
   * @param {number} fy The pick y in projection space.
   * @param {TriProjection} projection The projection set on the renderer.
   * @param {TriView} view The view whose transform is set on the renderer.
   * @param {TriViewport} viewport The viewport whose size scales the projection.
   * @param {Tr2RenderContext} renderContext The render context the per-frame records are filled and bound for.
   */
  SetupTransformsForPicking(fx, fy, projection, view, viewport, renderContext)
  {
    Tr2Renderer.SetViewTransform(view.GetTransform(pickViewScratch));
    projection.SetProjection();
    // Scale up the projection so we have 1 pixel rendered to the viewport,
    // translated to centre on the pick ray origin.
    const scaling = [ viewport.width, viewport.height ];
    const translation = [ -fx * scaling[0], -fy * scaling[1] ];
    Tr2Renderer.AdjustProjection(scaling, translation);

    // Carbon (cpp:3792-3808): fill LOCAL per-frame records for the pick
    // projection and bind them, leaving the scene's own records at their
    // frame values. The pick target is not pushed yet, so the target
    // resolution is forced to the 1x1 pick buffer's.
    const perFramePS = RawData.create("EveSpaceScenePerFramePSData");
    const perFrameVS = RawData.create("EveSpaceScenePerFrameVSData");
    this.PopulatePerFramePSData(perFramePS, renderContext);
    this.PopulatePerFrameVSData(perFrameVS, renderContext);
    perFrameVS.Set("TargetResolution", PICK_TARGET_RESOLUTION);
    this._FillAndSetPerFrameConstants(perFrameVS, perFramePS, renderContext);
  }

  /**
   * Native one-pixel frustum visibility gather, with the previous frustum restored.
   *
   * Fix (EveSpaceScene.cpp:3811-3834; Carbon known defect CE-379): Carbon restores only the frustum, so each object keeps
   * the pick's visibility answer until the next frame's cull, and an EveChildLineSet builds that frame's lines from it;
   * here each pickable object is culled again with the restored frustum.
   *
   * @adapted
   * @carbon
   * @param {Tr2RenderContext} renderContext The render context; unused by the gather.
   * @returns {Array} The renderables visible in the one-pixel frustum.
   */
  GetPickingObjectsToRender(renderContext)
  {
    const visible = [];
    // Carbon copies the frustum it restores (auto oldFrustum = m_updateContext.GetFrustum(), cpp:3815).
    const previous = new TriFrustum().Copy(this.updateContext.GetFrustum());
    const frustum = new TriFrustum();
    frustum.DeriveFrustum(Tr2Renderer.GetViewTransform(), Tr2Renderer.GetViewPosition(),
      Tr2Renderer.GetProjectionTransform(), { width: 1, height: 1 });
    this.updateContext.SetFrustum(frustum);
    try
    {
      for (const object of this.objects)
      {
        if (!object.IsPickable()) continue;
        object.UpdateVisibility(this.updateContext, IDENTITY);
        object.GetRenderables__Impostors(visible, null);
      }
    }
    finally
    {
      this.updateContext.SetFrustum(previous);
    }
    for (const object of this.objects)
    {
      if (object.IsPickable()) object.UpdateVisibility(this.updateContext, IDENTITY);
    }
    if (this.cameraAttachmentParent)
    {
      this.cameraAttachmentParent.UpdateVisibility(this.updateContext, IDENTITY);
      this.cameraAttachmentParent.GetRenderables__Impostors(visible, null);
    }
    return visible;
  }

  /**
   * Carbon EveSpaceScene::PickInfinity (cpp:4050-4061): the world-space
   * DIRECTION a screen pixel points along - the pick ray with nothing to hit,
   * which is what a click on empty space resolves to. Pure math, no readback.
   *
   * @implemented
   * @param {number} x - screen x, in pixels
   * @param {number} y - screen y, in pixels
   * @param {Float32Array} projection - the projection matrix
   * @param {Float32Array} view - the view matrix
   * @param {Object} [viewport] - { x, y, width, height }; the frame's render
   *   context supplies one when this is omitted
   * @param {Float32Array} out - caller-owned direction
   * @returns {Float32Array|null} the normalized world direction, or null when
   *   either matrix cannot be inverted
   */
  PickInfinity(x, y, projection, view, viewport = null, out)
  {
    // gTriDev->ScreenToProjection reads the device viewport (TriDevice.cpp:1132-1135).
    const resolved = viewport ?? trinity.device.viewport;
    const projected = screenToProjection(x, y, resolved);
    const ray = convertProjectionCoordToWorldPickRay(projected.x, projected.y, projection, view);

    return ray ? vec3.copy(out, ray.direction) : null;
  }

  /**
   * The per-frame CPU visibility pass, ported from the [VISIBILITY] block of
   * Carbon EveSpaceScene::GatherBatches (EveSpaceScene.cpp:1493-1520 at trinity 2387352d; the
   * enclosing display gate is BeginRender cpp:1361-1364 at trinity 2387352d). Carbon's
   * Tr2ParallelDo loops (objects cpp:1495-1500 at trinity 2387352d, staticParticles cpp:1507-1509 at trinity 2387352d,
   * planets cpp:1511-1513 at trinity 2387352d) run sequentially in the same order; the lensflare
   * loop is sequential in Carbon too (cpp:1515-1519 at trinity 2387352d). LOD stamping (lodLevel,
   * isVisible, pixel diameters) happens INSIDE each object's UpdateVisibility;
   * per-object display gates live there too - the scene does not pre-filter.
   * uiObjects are not visited here; Render3DUI runs their visibility after the post process. The camera parent's
   * SetTransform is pure decomposition (EveEffectRoot2.cpp:723-726 Decompose)
   * - no composition, so no row-vector operand swap here; this per-gather
   * Sync/Async pair is the camera parent's ONLY update, so its world transform
   * is the camera pose of the frame being gathered (cpp:1502-1505 at trinity 2387352d).
   * @param {Float32Array} inverseView - the inverse view matrix
   *   (Tr2Renderer.GetInverseViewTransform(), the static Carbon reads at
   *   cpp:1502 at trinity 2387352d)
   */
  UpdateVisibility(inverseView)
  {
    if (!this.display)
    {
      return;
    }

    for (let i = 0; i < this.objects.length; i++)
    {
      const object = this.objects[i];
      object.UpdateVisibility(this.updateContext, IDENTITY);
    }

    this.cameraAttachmentParent.SetTransform(inverseView);
    this.cameraAttachmentParent.UpdateSyncronous(this.updateContext);
    this.cameraAttachmentParent.UpdateAsyncronous(this.updateContext);
    this.cameraAttachmentParent.UpdateVisibility(this.updateContext, IDENTITY);

    for (let i = 0; i < this.staticParticles.length; i++)
    {
      const staticParticles = this.staticParticles[i];
      staticParticles.UpdateVisibility(this.updateContext);
    }

    for (let i = 0; i < this.planets.length; i++)
    {
      const planet = this.planets[i];
      planet.UpdateZOnlyVisibility(this.updateContext);
    }

    // Sequential in Carbon too: "until we have proper support for multiple
    // lensflares we just do it in a list" (cpp:1515-1519 at trinity 2387352d).
    for (let i = 0; i < this.lensflares.length; i++)
    {
      const lensflare = this.lensflares[i];
      lensflare.UpdateVisibility(this.updateContext);
    }
  }

  /** Gathers batchable renderables from the scene's objects for the batch
   * collection pass - the gather of Carbon
   * EveSpaceScene::GatherSceneObjectRenderables (EveSpaceScene.cpp:1596-1657),
   * which GatherBatches calls (cpp:1564): m_objects in list order, then
   * cameraAttachmentParent LAST (cpp:1610-1617), each handed the impostor
   * manager (cpp:1633-1637), then every registered "UnboundedRenderable"
   * component's renderables and quads (cpp:1639-1645), then the impostor
   * update (cpp:1647-1651) and the staticParticles leg (cpp:1653-1656; Carbon
   * signature `GetRenderables(frustum, renderables)`, EveSceneStaticParticles.h
   * - kept with the out-parameter last per convention). Objects self-filter on
   * the visibility flags stamped by UpdateVisibility, so the array handed to
   * CjsBatchManager.Collect is pre-culled and this aggregation stays GPU-free.
   * Gather order matters downstream: the opaque accumulator receives batches
   * in gather order before Finalize sorts.
   *
   * @param {Array} out Receives the renderables.
   * @param {Tr2RenderContext} [renderContext] The render context; the main-thread context by default.
   * @returns {Array} `out`.
   */
  GetRenderables(out, renderContext = Tr2RenderContext_GetMainThreadRenderContext())
  {
    if (!this.display)
    {
      return out;
    }

    // Carbon GatherSceneObjectRenderables (cpp:1619-1631): with an impostor manager, and the
    // reflection probe (if any) holding data, size the atlas items from the
    // low-detail threshold and collect impostors while gathering.
    let impostors = null;
    if (this.impostorManager && (!this.reflectionProbe || this.reflectionProbe.HasData()))
    {
      let size = 2;
      const threshold = Math.trunc(EveSpaceScene.eveSpaceSceneLowDetailThreshold) >>> 1;
      while (size * 2 < threshold) size *= 2;
      this.impostorManager.SetItemSize(size, size);
      this.impostorManager.BeginUpdate();
      impostors = this.impostorManager;
    }

    for (let i = 0; i < this.objects.length; i++)
    {
      const object = this.objects[i];
      object.GetRenderables__Impostors(out, this.impostorManager);
    }
    this.cameraAttachmentParent.GetRenderables__Impostors(out, this.impostorManager);

    // Carbon GatherSceneObjectRenderables (EveSpaceScene.cpp:1639-1645): collected here
    // rather than through their owners, so a culled or impostored owner doesn't hide them.
    const frustum = this.updateContext.GetFrustum();
    const quadRenderer = Tr2QuadRenderer.Instance();
    this.componentRegistry.ProcessComponents(EveComponentType.UnboundedRenderable, unbounded =>
    {
      unbounded.GetUnboundedRenderables(out);
      unbounded.AddUnboundedQuads(frustum, quadRenderer);
    });

    if (impostors)
    {
      impostors.EndUpdate();
      this.UpdateImpostors(renderContext);
    }

    for (let i = 0; i < this.staticParticles.length; i++)
    {
      const staticParticles = this.staticParticles[i];
      staticParticles.GetRenderables(this.updateContext.GetFrustum(), out);
    }
    return out;
  }

  /**
   * Refreshes the scene default's attribute snapshot, gathers every registered
   * PostProcessOwner's attributes, priority-blends them into the combined
   * post-process, copies the six engine effects through from the scene
   * default, and re-exports the result (Carbon
   * EveSpaceScene::UpdatePostProcessAttributes, EveSpaceScene.cpp:350-417).
   * Sort is descending by priority (cpp:377-382); Carbon's std::sort is
   * unstable while JS sort is stable - equal-priority ties keep registry
   * insertion order, which is blend-order-independent for every Sum-accumulated
   * attribute (the whole tie group is normalized together); only MaxWeight
   * ties at exactly equal weight (string paths / bools / DoF shape) could
   * differ from C++.
   *
   * @adapted the debug payload is a plain object, null while the
   *   enablePostProcessDebugging setting is off.
   * @carbon
   */
  UpdatePostProcessAttributes()
  {
    if (!this.display)
    {
      return;
    }

    // Scene default refreshed BEFORE the gather (cpp:358); FromPostProcess
    // handles a null postprocess (reset + return).
    this._sceneDefaultPostProcessAttributes.FromPostProcess(
      this.postprocess, Tr2PostProcessAttributes.SCENE_DEFAULT_PRIORITY, 1.0);

    const sources = [];
    const components = this.componentRegistry.GetComponents(EveComponentType.PostProcessOwner);
    for (let i = 0; i < components.length; i++)
    {
      const owner = components[i];
      // Carbon cpp:362-365 consumes each owner's required attributes directly.
      sources.push(owner.GetPostProcessAttributes());
    }

    // Scene default appended LAST (cpp:367).
    sources.push(this._sceneDefaultPostProcessAttributes);

    // The list is never empty (default always pushed) so Carbon's else-branch
    // (cpp:415) is unreachable; the guard is kept for shape fidelity.
    if (sources.length)
    {
      this._combinedPostProcess ??= new Tr2PostProcess2();
      // Carbon HEAD (2276880b, EveSpaceScene.cpp:373): the scene default's
      // sharpening strength, not blended.
      this._combinedPostProcess.sharpeningStrength = this.postprocess ? this.postprocess.sharpeningStrength : 0.5;

      sources.sort((a, b) => b.priority - a.priority);
      // Before the merge, whose generic-effect accumulation reads it (cpp:383).
      this._combinedPostProcess.SetGenericEffect(this.postprocess ? this.postprocess.GetGenericEffectIfAvailable() : null);

      if (EveSpaceScene.enablePostProcessDebugging)
      {
        const observer = Tr2PostProcessAttributes.CreateDebugObserver();
        Tr2PostProcessAttributes.MergeInto(this._combinedPostProcess, sources, observer);
        this.postProcessDebug = observer.GetDict();
      }
      else
      {
        Tr2PostProcessAttributes.MergeInto(this._combinedPostProcess, sources);
        this.postProcessDebug = null;
      }

      // Engine-effect copy-through from the scene default only - NOT blended
      // (cpp:395-410).
      if (this.postprocess)
      {
        this._combinedPostProcess.SetDynamicExposure(this.postprocess.GetDynamicExposureIfAvailable());
        this._combinedPostProcess.SetTaa(this.postprocess.GetTaaIfAvailable());
        this._combinedPostProcess.SetTonemapping(this.postprocess.GetTonemappingIfAvailable());
        this._combinedPostProcess.SetFog(this.postprocess.GetFogIfAvailable());
        this._combinedPostProcess.SetGodRays(this.postprocess.GetGodRaysIfAvailable());
      }
      else
      {
        this._combinedPostProcess.SetDynamicExposure(null);
        this._combinedPostProcess.SetTaa(null);
        this._combinedPostProcess.SetTonemapping(null);
        this._combinedPostProcess.SetFog(null);
        this._combinedPostProcess.SetGodRays(null);
      }

      // Re-export the combined result as an attributes object at
      // MEDIUM_PRIORITY - consumed by nested-scene composition (cpp:411).
      (this.combinedPostProcessAttributes ??= new Tr2PostProcessAttributes())
        .FromPostProcess(this._combinedPostProcess, Tr2PostProcessAttributes.MEDIUM_PRIORITY, 1.0);
    }
    else
    {
      this._combinedPostProcess = null;
    }
  }

  /**
   * Carbon method GetPostProcess (EveSpaceScene.cpp:424-431): the combined
   * post-process, or null while the scene is not displayed.
   *
   * @implemented
   * @carbon
   * @returns {*} The combined post-process, or null.
   */
  GetPostProcess()
  {
    if (!this.display)
    {
      return null;
    }
    return this._combinedPostProcess;
  }

  /**
   * Blends every registered EveLightingOverride against the scene baseline and
   * stamps currentSunColor / currentNebulaIntensity /
   * currentReflectionIntensity - the lighting-override block of Carbon
   * EveSpaceScene::BeginRender (EveSpaceScene.cpp:1450-1481). The baseline is
   * appended AFTER the sort at raw priority -1 - one below
   * SCENE_DEFAULT_PRIORITY=0, outside the legal enum range (Carbon casts -1,
   * cpp:1461) - so it always sits last. Scalar/color math only - no matrix
   * compositions, no row-vector swaps anywhere in this method. Same
   * stable-sort note as UpdatePostProcessAttributes - here fully benign, the
   * blend is symmetric within a tie group. The velocity map's dirty flag is
   * cleared first, as Carbon's BeginRender clears it just before (cpp:1405).
   */
  BlendLightingOverrides()
  {
    if (!this.display)
    {
      return;
    }
    this._velocityMapDirty = false;

    const overrides = [];
    for (const component of this.componentRegistry.GetComponents(EveComponentType.EveLightingOverride))
    {
      overrides.push(component.GetOverrides());
    }
    overrides.sort((a, b) => b.priority - a.priority);

    // Baseline (cpp:1460-1475): the scene's own sun/nebula/reflection state,
    // sun color normalized by its max channel (all four components scaled).
    const sunColorSource = this.useSunDiffuseColorWithDynamicLights && EveSpaceScene.eveSpaceSceneDynamicLighting
      ? this.sunDiffuseColorWithDynamicLights
      : this.sunDiffuseColor;
    const sunIntensity = Math.max(sunColorSource[0], sunColorSource[1], sunColorSource[2]);
    const baselineSunColor = vec4.zero(baselineSunColorScratch);
    if (sunIntensity !== 0)
    {
      vec4.scale(baselineSunColor, sunColorSource, 1 / sunIntensity);
    }
    else
    {
      vec4.copy(baselineSunColor, sunColorSource);
    }
    overrides.push({
      priority: -1,
      intensity: 1,
      value: {
        sunColor: baselineSunColor,
        sunIntensity,
        backgroundIntensity: this.nebulaIntensity,
        reflectionIntensity: this.reflectionIntensity
      }
    });

    const over = EveSpaceScene._SimplePriorityBlend(overrides);
    vec4.scale(this.currentSunColor, over.sunColor, over.sunIntensity);
    this.currentNebulaIntensity = over.backgroundIntensity;
    this.currentReflectionIntensity = over.reflectionIntensity;
  }

  /**
   * Runs Carbon's portable froxel-fog blend against the scene-owned registry
   * and update context. The frame driver calls this immediately after lighting
   * overrides and before visibility/gather.
   *
   * Adapted: Carbon performs this inside BeginRender; CarbonEngineJS exposes the scene-owned
   * CPU phase because the engine driver owns the surrounding frame order.
   */
  UpdateFogSettings()
  {
    this.volumetricsRenderer.UpdateFogSettings(this.componentRegistry, this.updateContext);
  }

  /**
   * Carbon GatherDynamicLights (EveSpaceScene.cpp:1483-1514): gathers the dynamic lights visible in each of the light
   * manager's views. The caller sets the views (SetViews) and calls it once a frame, after the main view's update and
   * before the first view is rendered. Nothing is gathered without a light manager or while the scene is hidden.
   *
   * @adapted the light owners are visited one after another, where Carbon runs them in parallel (cpp:1505-1511)
   * @param {Tr2RenderContext} renderContext Supplies the recording frame number and is passed to the manager's Clear.
   * @returns {void}
   * @carbon
   */
  GatherDynamicLights(renderContext)
  {
    const lightManager = Tr2LightManager.getInstance();
    if (!this.display || !lightManager)
    {
      return;
    }

    // TRINITY_STATS_SCOPED_TIME (cpp:1497).
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), gatherDynamicLights.GetName());
    const stopwatchStart = CcpStatisticsStopwatch.begin();

    lightManager.SetShadowQuality(this.shadowQualitySetting, renderContext.GetRecordingFrameNumber());
    lightManager.Clear(renderContext);
    lightManager.AdjustLightCutoff(this.updateContext.GetLodFactor());

    const lightOwners = this.componentRegistry.GetComponents(EveComponentType.LightOwner);
    for (let i = 0; i < lightOwners.length; i++)
    {
      lightOwners[i].GetLights(lightManager);
    }

    lightManager.ResolveLightData();

    CcpStatisticsStopwatch.end(gatherDynamicLights, stopwatchStart);
    TelemetryZone.end(zone);
  }

  /**
   * Carbon EveSpaceScene::UpdateShLighting (cpp:1840-1858): hands every
   * secondary-lighting receiver the scene's SH manager, so each one samples the
   * bounce light at its own position. A scene with no manager does nothing, as
   * Carbon does.
   *
   * Carbon runs this at the very END of the gather (cpp:1588, after
   * FinalizeBatches), and over a parallel range; the JS pass is sequential
   * because the receivers write only their own records and share no state.
   *
   * @adapted Carbon's Tr2ParallelFor becomes a sequential pass; the receivers touch only
   *   their own per-object records.
   * @param {Array} objects - scene objects and the camera attachment parent
   * @returns {number} how many receivers were updated
   * Carbon declaration: EveSpaceScene::UpdateShLighting (trinity/trinity/Eve/EveSpaceScene.h:623).
   * @carbon
   */
  UpdateShLighting(objects = [])
  {
    // TRINITY_STATS_SCOPED_TIME (cpp:1843), over the whole call, a scene without a manager included.
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), shLightingUpdateTime.GetName());
    const stopwatchStart = CcpStatisticsStopwatch.begin();
    try
    {
      if (!this._shLightingManager) return 0;

      let updated = 0;

      for (let i = 0; i < objects.length; i++)
      {
        const object = objects[i];
        const receiver = BeClasses.DynamicCast(object, ITr2ShLightingReceiver);
        if (!receiver)
        {
          continue;
        }
        receiver.UpdateShLighting(this._shLightingManager, this.updateContext);
        updated++;
      }

      return updated;
    }
    finally
    {
      CcpStatisticsStopwatch.end(shLightingUpdateTime, stopwatchStart);
      TelemetryZone.end(zone);
    }
  }

  /**
   * The scene's own per-frame vertex record (Carbon m_perFrameVS,
   * EveSpaceScene.h:309). Persistent, not arena-leased: it is rewritten each
   * frame and bound once.
   *
   * @carbon
   */
  _perFrameVS = RawData.create("EveSpaceScenePerFrameVSData");

  /**
   * Carbon m_perFramePS (EveSpaceScene.h:249).
   *
   * @carbon
   */
  _perFramePS = RawData.create("EveSpaceScenePerFramePSData");

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; EveSpaceScene.h:101-106).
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
   * The record PopulatePerFrameVSData fills.
   *
   * @returns {RawData} The per-frame vertex-shader record.
   */
  GetPerFrameVSData()
  {
    return this._perFrameVS;
  }

  /**
   * The record PopulatePerFramePSData fills.
   *
   * @returns {RawData} The per-frame pixel-shader record.
   */
  GetPerFramePSData()
  {
    return this._perFramePS;
  }

  /**
   * Carbon RunLensflareOcclusionQueries (cpp:2763-2770): every lensflare's
   * foreground occlusion queries, then the occlusion buffer's per-frame
   * compute - unconditionally, as Carbon runs it with no lensflares too.
   *
   * @implemented
   * @param {object} _depthMap The scene depth; unused by Carbon's body too.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {void}
   * @carbon
   */
  RunLensflareOcclusionQueries(_depthMap, renderContext)
  {
    for (let i = 0; i < this.lensflares.length; i++)
    {
      const lensflare = this.lensflares[i];
      lensflare.RunOcclusionQueries(renderContext, this.updateContext);
    }
    Tr2OcclusionBuffer.getInstance().ProcessBuffer(renderContext);
  }

  /**
   * Native scene Render entry point is intentionally empty (EveSpaceScene.cpp:2935).
   *
   * @implemented
   * @carbon
   * @param {Tr2RenderContext} _renderContext The render context; unused.
   */
  Render(_renderContext)
  {
  }

  /**
   * Draws the scene's debug information when it has a debug renderer: under the reversed-depth projection, every
   * debug-renderable object and the camera parent, the static particles, the distance fields and the virtual camera
   * system add to the debug renderer, which then draws; the renderer's queued debug text and lines follow. The
   * projection is restored after.
   *
   * @implemented
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {void}
   * Carbon: EveSpaceScene::RenderDebugInfo (trinity/trinity/Eve/EveSpaceScene.cpp:4007-4048).
   * @carbon
   */
  RenderDebugInfo(renderContext)
  {
    if (this.debugRenderer)
    {
      this.debugRenderer.BeginRender();
      const bkProjection = mat4.alloc();
      const reversed = mat4.alloc();
      mat4.copy(bkProjection, Tr2Renderer.GetProjectionRawTransform());
      try
      {
        Tr2Renderer.SetProjectionTransform(Tr2Renderer.GetReversedDepthProjectionTransform(reversed));

        for (const object of this.objects)
        {
          const renderable = BeClasses.DynamicCast(object, ITr2DebugRenderable);
          if (renderable !== null)
          {
            renderable.RenderDebugInfo(this.debugRenderer);
          }
        }

        const cameraParent = BeClasses.DynamicCast(this.cameraAttachmentParent, ITr2DebugRenderable);
        if (cameraParent !== null)
        {
          cameraParent.RenderDebugInfo(this.debugRenderer);
        }

        for (const staticParticles of this.staticParticles)
        {
          staticParticles.RenderDebugInfo(this.debugRenderer);
        }

        for (const distanceField of this.distanceFields)
        {
          distanceField.RenderDebugInfo(this.debugRenderer);
        }

        if (this.virtualCameraSystem)
        {
          this.virtualCameraSystem.RenderDebugInfo(this.debugRenderer);
        }

        this.debugRenderer.EndRender(renderContext);

        Tr2Renderer.RenderDebugInfo(renderContext);
      }
      finally
      {
        // ON_BLOCK_EXIT (cpp:4014).
        Tr2Renderer.SetProjectionTransform(bkProjection);
        mat4.unalloc(reversed);
        mat4.unalloc(bkProjection);
      }
    }
  }

  /**
   * Updates only the notified scene property (EveSpaceScene.cpp:3242-3329).
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string} property The changed member's name.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(property)
  {
    if (IsMatch(property, "reflectionProbe") || IsMatch(property, "envMapResPath"))
    {
      this._staticEnvMapTextureRes = null;
      // Carbon's GetResource answers nothing for an empty path (BlueResMan.cpp:171-174); ours throws.
      if (this._staticEnvMapHandle && this.envMapResPath)
        this._staticEnvMapTextureRes = blue.resMan.GetResource(this.envMapResPath);
      if (this.reflectionProbe && this.reflectionProbe.IsValid())
      {
        this._envMapTextureRes = this.reflectionProbe.GetReflection();
        this.reflectionProbe.SetBackLightColor(this.reflectionBackLightingColor);
        this.reflectionProbe.SetBackLightContrast(this.reflectionBackLightingContrast);
      }
      else if (this._envMapHandle) this._envMapTextureRes = this._staticEnvMapTextureRes;
    }
    for (const field of ["envMap1", "envMap2", "envMap3"])
    {
      if (!IsMatch(property, field + "ResPath")) continue;
      this[field] = null;
      if (this[field + "ResPath"])
        this[field] = blue.resMan.GetResource(this[field + "ResPath"]);
    }
    if ((IsMatch(property, "reflectionBackLightingColor") || IsMatch(property, "reflectionBackLightingContrast"))
      && this.reflectionProbe && this.reflectionProbe.IsValid())
    {
      if (IsMatch(property, "reflectionBackLightingColor")) this.reflectionProbe.SetBackLightColor(this.reflectionBackLightingColor);
      if (IsMatch(property, "reflectionBackLightingContrast")) this.reflectionProbe.SetBackLightContrast(this.reflectionBackLightingContrast);
    }
    if (IsMatch(property, "shadowQualitySetting") && this.cascadedShadowMap)
    {
      if (this.shadowQualitySetting === ShadowQuality.SHADOW_LOW) this.cascadedShadowMap.ShouldUseDenoiser(false);
      if (this.shadowQualitySetting === ShadowQuality.SHADOW_HIGH) this.cascadedShadowMap.ShouldUseDenoiser(true);
    }
    return true;
  }

  /**
   * Registers the bone and child booster rings before effect hydration (EveSpaceScene.cpp:257-258, 261-262),
   * and registers with the device as Carbon's Tr2DeviceResource base does
   * (Tr2DeviceResource.cpp:10-13); Destruct unregisters.
   * Prepares picking resources before first use (EveSpaceScene.cpp:303).
   * @adapted Registers the mixed-in Tr2DeviceResource base explicitly; JS has single inheritance.
   * @adapted Adds itself to Blue's scene list, which Carbon lacks: its reference count keeps a scene's content alive.
   */
  constructor()
  {
    super();
    TriDevice.RegisterResource(this);
    blue.scenes.Add(this);

    // cpp:285.
    this._visualizerEffects[EveVisualizeMethod.VW_LIGHT_COUNT].type = VisualizerType.FULL_SCREEN_QUAD_OVERLAY;

    // cpp:287: the light buffers start empty, so a scene drawn with no light manager reads no lights.
    Tr2LightManager.ResetVariableStore();

    for (const list of [this.backgroundObjects, this.planets, this.objects, this.uiObjects]) list.SetNotify(this);
    const bones = Tr2RingBuffer.GetInstance("Float4x3", 48, Tr2RenderContext_GetMainThreadRenderContext());
    bones.SetName("BoneTransformsBuffer");
    Tr2VariableStore.globalStore().RegisterVariableInternal("BoneTransforms", TriVariableContentType.TRIVARIABLE_GPUBUFFER, bones);
    const childBoosters = Tr2RingBuffer.GetInstance("Tr2ChildBoosterInstanceData", 64, Tr2RenderContext_GetMainThreadRenderContext());
    childBoosters.SetName("ChildBoosterSetInstanceBuffer");
    Tr2VariableStore.globalStore().RegisterVariableInternal("ChildBoosterSetInstances", TriVariableContentType.TRIVARIABLE_GPUBUFFER, childBoosters);

    this.PrepareResources();
  }

  /**
   * Leaves Blue's scene list, which Carbon lacks.
   * @param {object} [options] What Destruct was given.
   */
  OnDestruct(options)
  {
    blue.scenes.Remove(this);
  }

  // THE SCENE'S GLOBAL TEXTURES (EveSpaceScene.cpp:252-262). Carbon registers
  // each with a TYPED null - `(ITr2TextureProvider*)nullptr` - so the name is a
  // texture variable before anything fills it; a JS null has no type, so an
  // empty Tr2TextureReference stands for it (as the blitter's BlitSource).
  // Effects bind these by name when their materials map, so they exist from
  // construction.

  /**
   * m_envMapHandle: "EveSpaceSceneEnvMap", the reflection (probe or nebula).
   *
   * @carbon
   */
  _envMapHandle = Tr2VariableStore.globalStore().RegisterVariableInternal("EveSpaceSceneEnvMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, new Tr2TextureReference());

  /**
   * m_staticEnvMapHandle: "EveSpaceSceneStaticEnvMap", the nebula itself.
   *
   * @carbon
   */
  _staticEnvMapHandle = Tr2VariableStore.globalStore().RegisterVariableInternal("EveSpaceSceneStaticEnvMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, new Tr2TextureReference());

  /** "SSAOMap", registered empty (cpp:256); the driver fills it when SSAO runs. */
  _ssaoMapHandle = Tr2VariableStore.globalStore().RegisterVariableInternal("SSAOMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, new Tr2TextureReference());

  /** m_envMap1Var / m_envMap2Var: "EnvMap1" and "EnvMap2" (cpp:188-189). */
  _envMap1Handle = Tr2VariableStore.globalStore().RegisterVariableInternal("EnvMap1", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, new Tr2TextureReference());

  /** m_envMap2Var: `EnvMap2` (cpp:189). */
  _envMap2Handle = Tr2VariableStore.globalStore().RegisterVariableInternal("EnvMap2", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, new Tr2TextureReference());

  /** m_reflectionMapVar / m_reflectionMaskMapVar: the same two maps under "ReflectionMap" and "ReflectionMaskMap" (cpp:190-191). */
  _reflectionMapHandle = Tr2VariableStore.globalStore().RegisterVariableInternal("ReflectionMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, new Tr2TextureReference());

  /** m_reflectionMaskMapVar: `ReflectionMaskMap` (cpp:191). */
  _reflectionMaskMapHandle = Tr2VariableStore.globalStore().RegisterVariableInternal("ReflectionMaskMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, new Tr2TextureReference());

  /**
   * m_depthMapVar: "DepthMap", registered empty (cpp:192), so an effect that maps its passes before a view is drawn
   * finds the variable; the render driver publishes each view's depth into it (EveSpaceSceneRenderDriver.cpp:715).
   */
  _depthMapHandle = Tr2VariableStore.globalStore().RegisterVariableInternal("DepthMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, null);

  /** m_nebulaIntensityVar: the float "NebulaIntensity" (cpp:202), which the background effect reads. */
  _nebulaIntensityHandle = Tr2VariableStore.globalStore().RegisterVariableInternal("NebulaIntensity", TriVariableContentType.TRIVARIABLE_FLOAT, 1);

  /**
   * m_velocityMapDirty (EveSpaceScene.h:484): whether the background pass has
   * already drawn into the velocity map this frame, so the main pass loads it
   * instead of clearing it. Cleared per frame by BlendLightingOverrides
   * (Carbon's BeginRender, cpp:1405). The driver reads it, because our main
   * pass runs there.
   *
   * @carbon
   */
  _velocityMapDirty = false;


  /**
   * Renews a published environment provider when it is a cached resource; another provider holds nothing to renew.
   *
   * @param {*} provider The provider: a texture resource, another texture provider, or null.
   */
  static _KeepProviderAlive(provider)
  {
    const resource = BeClasses.DynamicCast(provider, IBlueResource);
    if (resource) resource.KeepAlive();
  }

  /**
   * Carbon's free function RegisterWithVariableStore (EveSpaceScene.cpp:4264-4277,
   * declared EveSpaceScene.h:750): publishes the shadow pass's four textures as
   * globals. Where a pass produced no screen-space shadow, a persistent white
   * 1x1 R8 "EmptyShadow" stands in, and a white R8_UINT "EmptyShadowUint" for
   * the point-light indices, so an unshadowed frame samples "fully lit"
   * rather than the backend's zero dummy. The two depth atlases go in as they
   * are, empty included. Each goes through the store's texture overload, which
   * creates the name's Tr2TextureReference once and keeps it
   * (Tr2VariableStore.cpp:219-237).
   *
   * @adapted the empty-shadow handle is freed once published, where Carbon's temporary handle releases itself.
   * @param {object} shadowResources Carbon's EveSpaceScene::ShadowResources:
   *   `shadowMap`, `cascadedShadowDepth`, `pointLightShadowMap` and
   *   `pointLightShadowDepth`, each a GpuResourceHandle, empty when absent.
   * @param {Tr2GpuResourcePool} gpuResourcePool The driver's pool.
   * @returns {void}
   */
  static registerWithVariableStore(shadowResources, gpuResourcePool)
  {
    const store = Tr2VariableStore.globalStore();

    if (shadowResources.shadowMap.IsValid()) store.RegisterVariable__TextureAL("EveSpaceSceneShadowMap", shadowResources.shadowMap.Get());
    else EveSpaceScene._registerEmptyShadow(store, gpuResourcePool, "EmptyShadow", PixelFormat.PIXEL_FORMAT_R8_UNORM, "EveSpaceSceneShadowMap");
    store.RegisterVariable__TextureAL("EveSpaceSceneCascadedShadowMap", shadowResources.cascadedShadowDepth.Get());
    if (shadowResources.pointLightShadowMap.IsValid()) store.RegisterVariable__TextureAL("EveSpaceSceneDynamicShadowMap", shadowResources.pointLightShadowMap.Get());
    else EveSpaceScene._registerEmptyShadow(store, gpuResourcePool, "EmptyShadowUint", PixelFormat.PIXEL_FORMAT_R8_UINT, "EveSpaceSceneDynamicShadowMap");
    store.RegisterVariable__TextureAL("ShadowMapAtlas", shadowResources.pointLightShadowDepth.Get());
  }

  /**
   * One white 1x1 stand-in of registerWithVariableStore (EveSpaceScene.cpp:4271, 4275): borrows the persistent
   * texture, publishes it, and frees the handle.
   *
   * @param {Tr2VariableStore} store The global store.
   * @param {Tr2GpuResourcePool} gpuResourcePool The driver's pool.
   * @param {string} name The persistent texture's name.
   * @param {number} format Its `PixelFormat`.
   * @param {string} publication The variable it is published as.
   * @returns {void}
   */
  static _registerEmptyShadow(store, gpuResourcePool, name, format, publication)
  {
    const handle = gpuResourcePool.GetPersistentTexture__WidthHeight(name, 1, 1, format, Tr2GpuUsage.SHADER_RESOURCE, WHITE_R8);
    try
    {
      store.RegisterVariable__TextureAL(publication, handle.Get());
    }
    finally
    {
      gpuResourcePool.Free(handle);
    }
  }

  /**
   * m_envMapTextureRes / m_staticEnvMapTextureRes, set by Initialize.
   *
   * @carbon
   */
  _envMapTextureRes = null;

  /** @carbon */
  _staticEnvMapTextureRes = null;

  /**
   * Loads the nebula/reflection and registers initial scene objects (cpp:3181-3237).
   *
   * @adapted BoneTransforms is already registered at construction, before any object effect can map it.
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    this._staticEnvMapTextureRes = this.envMapResPath
      ? blue.resMan.GetResource(this.envMapResPath)
      : null;

    if (this.reflectionProbe && this.reflectionProbe.IsValid())
    {
      this._envMapTextureRes = this.reflectionProbe.GetReflection();
      this.reflectionProbe.SetBackLightColor(this.reflectionBackLightingColor);
      this.reflectionProbe.SetBackLightContrast(this.reflectionBackLightingContrast);
    }
    else
    {
      this._envMapTextureRes = this._staticEnvMapTextureRes;
    }

    // cpp:3202-3213: the scene's extra environment maps.
    if (this.envMap1ResPath)
    {
      this.envMap1 = blue.resMan.GetResource(this.envMap1ResPath);
    }
    if (this.envMap2ResPath)
    {
      this.envMap2 = blue.resMan.GetResource(this.envMap2ResPath);
    }
    if (this.envMap3ResPath)
    {
      this.envMap3 = blue.resMan.GetResource(this.envMap3ResPath);
    }

    // cpp:3215-3220: a reader stored the persisted manager without its
    // setter, so it is cleared and set again to register the light sources.
    if (this._shLightingManager)
    {
      const manager = this._shLightingManager;
      this._shLightingManager = null;
      this.SetShLightingManager(manager);
    }

    // cpp:3222-3237: every object entity joins the scene's component registry
    // - its light owners, post-process owners, shadow casters - and so does
    // the camera attachment parent. Without it GatherLights finds no owners
    // and no attachment light reaches a shader. Each also registers its quad
    // effects (sprite and spotlight sets), and so do the UI objects. The
    // list-insert registration (OnListModified, cpp:3424-3447) has no array
    // event to hang on: objects pushed after Initialize join through
    // ReregisterEntities, which does both registrations.
    // Carbon's BlueCastPtr<EveEntity> (cpp:3224) is a silent QueryInterface
    // (BlueSmartPtr.h:247-301); the camera attachment parent registers
    // without a cast (cpp:3231).
    const quadRenderer = Tr2QuadRenderer.Instance();
    for (const object of this.objects)
    {
      const entity = BeClasses.QueryThisInterface(object, EveEntity, object.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
      if (entity) entity.Register(this.componentRegistry);
      object.RegisterWithQuadRenderer(quadRenderer);
    }
    this.cameraAttachmentParent.Register(this.componentRegistry);
    this.cameraAttachmentParent.RegisterWithQuadRenderer(quadRenderer);
    for (const object of this.uiObjects) object.RegisterWithQuadRenderer(quadRenderer);

    return true;
  }

  /**
   * Carbon UpdateVariableStore's environment-map half (cpp:2969-2978): the
   * nebula and the reflection go through the global store each frame.
   *
   * @adapted
   * @returns {void}
   * @carbon
   */
  UpdateVariableStore()
  {
    // Ours: every ship samples these through the global store, and nothing
    // else holding them renews them, so the scene that publishes them does,
    // once a frame (IBlueResource.KeepAlive). A provider that is not a cached
    // resource holds nothing to renew.
    EveSpaceScene._KeepProviderAlive(this.envMap1);
    EveSpaceScene._KeepProviderAlive(this.envMap2);
    EveSpaceScene._KeepProviderAlive(this.envMap3);
    EveSpaceScene._KeepProviderAlive(this._staticEnvMapTextureRes);
    EveSpaceScene._KeepProviderAlive(this._envMapTextureRes);
    this._envMap1Handle.SetValue(this.envMap1);
    this._envMap2Handle.SetValue(this.envMap2);
    this._reflectionMapHandle.SetValue(this.envMap1);
    this._reflectionMaskMapHandle.SetValue(this.envMap2);
    this._nebulaIntensityHandle.SetValue(this.currentNebulaIntensity);
    this._staticEnvMapHandle.SetValue(this._staticEnvMapTextureRes);
    this._envMapHandle.SetValue(this._envMapTextureRes);
  }

  /**
   * The engine state Carbon's per-frame fills read from Tr2Renderer statics
   * and the effect state manager (EveSpaceScene.cpp:3003-3174): render-target
   * size and device viewport (3030-3031, 3045), animation time (3051, 3103),
   * frame counter (3106), gamma (3084), the non-reversed projection and
   * aspect ratio for FovXY (3034-3035, 3091-3092), the scene post process's mip bias (3222-3225 at trinity 2387352d) and
   * the light manager's shadow atlas (3111-3122).
   *
   * The fills keep a `frame` argument whose fields OVERRIDE these, for
   * callers that drive a frame without a live device; with none passed, every
   * value is the engine's, as Carbon's is. Until 2026-09-26 the driver passed
   * nothing and every field fell to zero: Time and FrameIndex frozen,
   * GammaBrightness 0, FovXY and TargetResolution 0.
   *
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {object} The frame fields.
   */
  _EngineFrameState(renderContext)
  {
    const esm = renderContext.GetEffectStateManager();
    const projection = Tr2Renderer.GetProjectionTransform();
    // The light manager's atlas settings (PopulatePerFramePSData, cpp:3111-3117).
    const lightManager = Tr2LightManager.getInstance();
    const atlas = lightManager ? lightManager.GetShadowMapAtlasSettings() : null;

    return {
      renderTargetWidth: esm.renderTargetWidth,
      renderTargetHeight: esm.renderTargetHeight,
      deviceViewport: esm.GetDeviceViewport(),
      animationTime: Tr2Renderer.GetAnimationTime(),
      frameIndex: Number(Tr2Renderer.GetCurrentFrameCounter()) >>> 0,
      gammaBrightness: EveSpaceScene.eveSpaceSceneGammaBrightness,
      projectionTransform: projection,
      aspectRatio: Tr2Renderer.GetAspectRatio(),
      inverseShadowMapAtlasSize: atlas && atlas.actualTextureSize > 0 ? 1 / atlas.actualTextureSize : 0,
      shadowMapAtlasEntryMinSizeLog2: atlas ? atlas.entryMinSizeLog2 : 0
    };
  }

  /**
   * m_perFrameVSBuffer (EveSpaceScene.h:547), by value: invalid until FillAndSetConstants sizes it (cpp:867).
   *
   * @carbon
   */
  _perFrameVSBuffer = new Tr2ConstantBufferAL();

  /**
   * m_perFramePSBuffer (h:548), by value; filled at cpp:868.
   *
   * @carbon
   */
  _perFramePSBuffer = new Tr2ConstantBufferAL();


  /**
   * Carbon's EveSpaceScene::EndView (cpp:2776-2871), for the main view:
   * - the quad renderer's DoneRendering (cpp:2787), which fences the ring
   *   region this frame's quads were uploaded into;
   * - a managed-rendering span (cpp:2789-2790, :2843) around the per-frame
   *   data, filled and bound again (cpp:2792-2794), and the lens flares
   *   (cpp:2820-2841): each flare's renderables drawn additively into the
   *   scene target, with depth read-only, after the main pass - so after
   *   TAA's opaque copy, which excludes them as Carbon's does;
   * - the last-frame store (cpp:2849-2853): this frame's view, and its
   *   UNJITTERED projection, become next frame's viewLast and projectionLast,
   *   which the per-frame vertex block hands the velocity shaders;
   * - the environment variables cleared (cpp:2855), which the next frame and
   *   view write again;
   * - the visualizer's overlay (cpp:2857-2860) and the cascaded shadow map's
   *   split colouring (cpp:2862-2868), over the frame;
   * - the instanced mesh manager's ReportUsedScreenSizes (cpp:2870).
   *
   * @adapted Ours, until the view split: this is EndView for the main view only (EveSceneView.cpp:28-42), so its cull
   *   mode is CULLMODE_CW, BeginManagedRendering's default, and view.temporal and view.lensflares are on: the
   *   last-frame store and the lens flares always run. Carbon's secondary transparent and additive draw
   *   (cpp:2803-2818) draws an empty list, and its primary batch clearing (cpp:2845-2846) belongs to the driver's
   *   batch manager here.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {void}
   */
  EndRender(renderContext)
  {
    if (!this.display) return;

    Tr2QuadRenderer.Instance().DoneRendering(renderContext);

    const esm = renderContext.GetEffectStateManager();
    esm.BeginManagedRendering();
    esm.ApplyStandardStates(RenderingMode.RM_OPAQUE);

    this.PopulatePerFramePSData(this._perFramePS, renderContext);
    this.PopulatePerFrameVSData(this._perFrameVS, renderContext);
    this.ApplyPerFrameData(renderContext);

    if (this.lensflares.length)
    {
      GPU_REGION(renderContext, "Lens Flares");
      const visible = [];

      for (const lensflare of this.lensflares) lensflare.GetRenderables(this.updateContext.GetFrustum(), visible);

      if (visible.length)
      {
        renderContext.SetReadOnlyDepth(true);
        this.RenderRenderables(visible, this._secondaryBatches.get(TriBatchType.TRIBATCHTYPE_ADDITIVE), TriBatchType.TRIBATCHTYPE_ADDITIVE, RenderingMode.RM_ALPHA_ADDITIVE, renderContext);
        renderContext.SetReadOnlyDepth(false);
      }
      GPU_REGION_END(renderContext);
    }

    esm.EndManagedRendering();

    mat4.copy(this.viewLast, Tr2Renderer.GetViewTransform());
    mat4.copy(this.projectionLast, this.projection);

    this.ClearVariableStore();

    // An overlay visualizer draws over the finished frame (cpp:2857-2860).
    const visualizerEffect = this._visualizerEffects[this.visualizeMethod];
    if (visualizerEffect.type === VisualizerType.FULL_SCREEN_QUAD_OVERLAY)
    {
      Tr2Renderer.DrawTexture__EffectTexCoords(renderContext, visualizerEffect.effect, OVERLAY_TL, OVERLAY_BR);
    }

    // The cascaded shadow map's split colouring, over the frame (cpp:2862-2868).
    if (this.cascadedShadowMap && this.cascadedShadowMap.GetDebugSplitValue())
    {
      Tr2Renderer.DrawTexture__EffectTexCoords(renderContext, this.cascadedShadowMap.GetShadowEffect(), OVERLAY_TL, OVERLAY_BR);
    }

    // The instanced meshes' screen sizes, last (cpp:2870).
    this.instancedMeshManager.ReportUsedScreenSizes();
  }

  /**
   * Draws the scene's 3D UI objects over the finished frame: after the post process, into the destination it left
   * bound and with no depth buffer. The uiObjects' visibility and renderables are gathered here, with their quads
   * in a second cycle of the shared quad renderer, into the secondary batches, which are drawn opaque then
   * transparent and cleared. The scene's debug drawing follows.
   *
   * @adapted Carbon's Tr2RenderContext is the backend context; ours reaches AddGpuMarker through GetRenderContextAL().
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {void}
   * Carbon: EveSpaceScene::Render3DUI (trinity/trinity/Eve/EveSpaceScene.cpp:2874-2926).
   * @carbon
   */
  Render3DUI(renderContext)
  {
    renderContext.GetRenderContextAL().AddGpuMarker("EveSpaceScene::Render3DUI"); // __FUNCTION__

    const renderables = this._render3DUIRenderables;
    const transparentObjects = this._render3DUITransparentObjects;
    renderables.length = 0;
    transparentObjects.length = 0;
    const esm = renderContext.GetEffectStateManager();

    const frustum = this._render3DUIFrustum;
    frustum.DeriveFrustum(Tr2Renderer.GetViewTransform(), Tr2Renderer.GetViewPosition(), Tr2Renderer.GetProjectionTransform(), esm.GetViewport());

    esm.BeginManagedRendering();
    esm.ApplyStandardStates(RenderingMode.RM_OPAQUE);

    this.PopulatePerFramePSData(this._perFramePS, renderContext);
    this.PopulatePerFrameVSData(this._perFrameVS, renderContext);

    for (let i = 0; i < this.uiObjects.length; i++)
    {
      const object = this.uiObjects[i];
      object.UpdateVisibility(this.updateContext, IDENTITY);
    }

    for (let i = 0; i < this.uiObjects.length; i++)
    {
      const object = this.uiObjects[i];
      object.GetRenderables__Impostors(renderables, null);
    }

    this.GetAllBatchesFromRenderables(renderables, transparentObjects, false, this._secondaryBatches, renderContext);
    this.PrepareTransparentBatch(transparentObjects, this._secondaryBatches);

    this.UpdateQuadRenderer(frustum, this.uiObjects, renderContext);
    Tr2QuadRenderer.Instance().GetBatches(TriBatchType.TRIBATCHTYPE_OPAQUE, this._secondaryBatches.get(TriBatchType.TRIBATCHTYPE_OPAQUE));
    Tr2QuadRenderer.Instance().GetBatches(TriBatchType.TRIBATCHTYPE_ADDITIVE, this._secondaryBatches.get(TriBatchType.TRIBATCHTYPE_ADDITIVE));

    this.FinalizeBatches(this._secondaryBatches);
    this.UpdateVariableStore();

    this.ApplyPerFrameData(renderContext);

    this.RenderOpaqueBatches(this._secondaryBatches, renderContext);

    renderContext.SetReadOnlyDepth(true);
    this.RenderTransparentBatches(this._secondaryBatches, renderContext);
    renderContext.SetReadOnlyDepth(false);

    Tr2QuadRenderer.Instance().DoneRendering(renderContext);

    this.RenderDebugInfo(renderContext);

    esm.EndManagedRendering();
    esm.ApplyStandardStates(RenderingMode.RM_OPAQUE);

    this.ClearBatches(this._secondaryBatches);
  }

  /**
   * Carbon UpdateQuadRenderer (cpp:1867-1884): every object adds its quads for
   * the frame, then the renderer merges and uploads them. Carbon runs the adds
   * in parallel; here they run in order.
   *
   * @implemented
   * @param {object} frustum The frame's frustum.
   * @param {Array<object>} objects The objects to add quads from.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {void}
   * @carbon
   */
  UpdateQuadRenderer(frustum, objects, renderContext)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::UpdateQuadRenderer");
    const quadRenderer = Tr2QuadRenderer.Instance();

    for (let i = 0; i < objects.length; i++)
    {
      const object = objects[i];
      object.AddQuadsToQuadRenderer(frustum, quadRenderer);
    }

    quadRenderer.BeginRendering(renderContext);
    TelemetryZone.end(zone);
  }

  /**
   * Carbon GetQuadRenderer (cpp:1911-1914): the shared quad renderer.
   *
   * @implemented
   * @carbon
   * @returns {Tr2QuadRenderer} The shared quad renderer.
   */
  GetQuadRenderer()
  {
    return Tr2QuadRenderer.Instance();
  }

  /**
   * Carbon GetCameraAttachments (protected, EveSpaceScene.cpp:306-309): the
   * camera attachment parent's effect-child list, as the list's own root.
   *
   * @implemented
   * @returns {Array} The camera attachment parent's effect children.
   * @carbon
   */
  _GetCameraAttachments()
  {
    return this.cameraAttachmentParent.GetChildren();
  }

  /**
   * Carbon EveSpaceScene::RenderRenderables (cpp:1139-1159): each renderable's
   * per-object data and batches into the accumulator, then RenderBatch. No
   * pool allocator, no draw, as in Carbon.
   *
   * @implemented
   * @param {Array} renderables The renderables to draw.
   * @param {object} batch The accumulator to gather into.
   * @param {number} batchType The TriBatchType to gather.
   * @param {number} rm The RenderingMode to draw with.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @param {number} [reason] The render reason.
   * @returns {void}
   * Carbon declaration: EveSpaceScene::RenderRenderables (trinity/trinity/Eve/EveSpaceScene.h:386).
   * @carbon
   */
  RenderRenderables(renderables, batch, batchType, rm, renderContext, reason = undefined)
  {
    const allocator = renderContext.GetTriPoolAllocator();

    if (!allocator) return;

    batch.SetTriPoolAllocator(allocator);

    for (const renderable of renderables)
    {
      const objectData = renderable.GetPerObjectData(batch);
      renderable.GetBatches(batch, batchType, objectData, reason);
    }

    this.RenderBatch(batch, rm, renderContext);
  }

  /**
   * Carbon EveSpaceScene::RenderBatch (cpp:1169-1189): finalize, apply the
   * rendering mode's standard states, draw through the current visualizer -
   * its effect replacing every material, or the ordinary materials under an
   * overlay - and clear. VM_NONE has no effect, so its replacement draw is the
   * ordinary one.
   *
   * @implemented
   * @param {object} batch The accumulator to draw.
   * @param {number} rm The RenderingMode.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {void}
   * Carbon declaration: EveSpaceScene::RenderBatch (trinity/trinity/Eve/EveSpaceScene.h:382).
   * @carbon
   */
  RenderBatch(batch, rm, renderContext)
  {
    const visualizerEffect = this._visualizerEffects[this.visualizeMethod];

    batch.Finalize();
    renderContext.GetEffectStateManager().ApplyStandardStates(rm);
    switch (visualizerEffect.type)
    {
      case VisualizerType.PIXEL_SHADER_REPLACEMENT:
        renderContext.RenderBatchesWithOverride(batch, visualizerEffect.effect);
        break;
      case VisualizerType.FULL_SCREEN_QUAD_OVERLAY:
        renderContext.RenderBatches(batch);
        break;
      default:
        break;
    }
    batch.Clear();
  }

  /**
   * Carbon EveSpaceScene::RenderBackgroundPass (cpp:1922-1991): the nebula and
   * the rest of the background, drawn before the depth pass into the bound
   * scene colour. With a velocity map, it is bound in slot 1 and cleared (or
   * loaded, if already written this frame), and the pass marks it dirty for
   * the main pass.
   *
   * @adapted Carbon clears the velocity map with an explicit Clear after its
   *   pass hint; here the hint's CLEAR does it, as in our main pass. Planet LOD and visibility preserve Carbon's order (cpp:1943-1963).
   * @param {object|null} depthMap The scene depth.
   * @param {object|null} distortionMap The distortion map, if distortion is on.
   * @param {object|null} velocityMap The velocity map, if one is rendered.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {boolean} Whether any background distortion batches were drawn.
   * @carbon
   */
  RenderBackgroundPass(depthMap, distortionMap, velocityMap, renderContext)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::RenderBackgroundPass");
    try
    {
      let hasBackgroundDistortionBatches = false;

      if (!this.backgroundRenderingEnabled)
      {
        return hasBackgroundDistortionBatches;
      }
      if (!this.display)
      {
        return hasBackgroundDistortionBatches;
      }

      // Carbon cpp:1940-1965: LOD uses the previous estimate, then visibility
      // records the next one. Only the view and child frustum change here.
      if (this.planets.length)
      {
        Tr2Renderer.PushViewTransform();
        // Carbon: auto normalFrustum = m_updateContext.GetFrustum() copies (cpp:1948).
        const normalFrustum = this._backgroundNormalFrustum.Copy(this.updateContext.GetFrustum());
        const planetView = mat4.alloc();
        const planetProjection = mat4.alloc();
        try
        {
          this.CreatePlanetViewMatrix(Tr2Renderer.GetViewTransform(), planetView);
          Tr2Renderer.SetViewTransform(planetView);
          EveCamera.ModifyClipPlanes(Tr2Renderer.GetProjectionTransform(), 0.01, 1e5, planetProjection);
          this._planetFrustum.DeriveFrustum(planetView, Tr2Renderer.GetViewPosition(), planetProjection, renderContext.GetViewport());
          this.updateContext.SetFrustum(this._planetFrustum);
          for (let i = 0; i < this.planets.length; i++)
          {
            this.planets[i].SetRenderScale(this.planetScale);
            this.planets[i].UpdateLOD();
          }
          for (let i = 0; i < this.planets.length; i++) this.planets[i].UpdatePlanetVisibility(this.updateContext, this.planetScale);
        }
        finally
        {
          this.updateContext.SetFrustum(normalFrustum);
          Tr2Renderer.PopViewTransform();
          mat4.unalloc(planetProjection);
          mat4.unalloc(planetView);
        }
      }

      const esm = renderContext.GetEffectStateManager();
      GPU_REGION(renderContext, "Background");
      if (velocityMap)
      {
        esm.PushRenderTarget__TextureAL(velocityMap, 1);
        try
        {
          renderContext.RenderPassHint(COLOR_LOAD_STORE, this._velocityMapDirty ? COLOR_LOAD_STORE : COLOR_CLEAR_STORE, DEPTH_LOAD_STORE);
          hasBackgroundDistortionBatches = this.RenderBackgroundPassObjects(depthMap, distortionMap, renderContext, EveSpaceScene.BackgroundRenderingReason.BACKGROUND_RENDER_COLOR);
          this._velocityMapDirty = true;
        }
        finally
        {
          esm.PopRenderTarget(1);
        }
      }
      else
      {
        renderContext.RenderPassHint(COLOR_LOAD_STORE, DEPTH_LOAD_STORE);
        hasBackgroundDistortionBatches = this.RenderBackgroundPassObjects(depthMap, distortionMap, renderContext, EveSpaceScene.BackgroundRenderingReason.BACKGROUND_RENDER_COLOR);
      }

      if (this.planets.length) renderContext.Clear({ clearDepth: true, depth: 0 });
      GPU_REGION_END(renderContext);
      esm.EndManagedRendering();
      return hasBackgroundDistortionBatches;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon EveSpaceScene::UpdateImpostors (cpp:1724-1831): renders each queued
   * impostor into its atlas tile. DepthMap points at the atlas item's depth
   * buffer; each object is captured from ten bounding radii out along the line
   * from the camera, with a perspective that just fits its sphere, then its
   * opaque, transparent and additive batches are drawn.
   *
   * @adapted the batches go through the scene's secondary accumulators (the
   *   driver owns the primary gather here), cleared after each object; Carbon
   *   locks the saved DepthMap provider while it is swapped out, which a JS
   *   reference does not need.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {void}
   * @carbon
   */
  UpdateImpostors(renderContext)
  {
    const manager = this.impostorManager;
    if (!manager || manager.GetRenderQueueLength() === 0) return;

    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::UpdateImpostors");
    GPU_REGION(renderContext, "Impostors Update");
    const esm = renderContext.GetEffectStateManager();
    Tr2Renderer.PushViewTransform();
    Tr2Renderer.PushProjection();
    esm.PushViewport();
    try
    {
      manager.BeginUpdateAtlas(renderContext);
      try
      {
        const depthMapVar = this._depthMapHandle;
        const swapDepthMap = depthMapVar.GetType() === TriVariableContentType.TRIVARIABLE_TEXTURE_RES;
        const savedDepthMap = swapDepthMap ? depthMapVar.GetValue() : null;
        if (swapDepthMap) depthMapVar.SetValue(manager.GetItemDepthStencil());
        try
        {
          this.UpdateVariableStore();
          this._CaptureImpostors(manager, renderContext);
        }
        finally
        {
          if (swapDepthMap) depthMapVar.SetValue(savedDepthMap);
          this.UpdateVariableStore();
        }
      }
      finally
      {
        manager.EndUpdateAtlas(renderContext);
      }
    }
    finally
    {
      esm.PopViewport();
      Tr2Renderer.PopProjection();
      Tr2Renderer.PopViewTransform();
    }
    GPU_REGION_END(renderContext);
    TelemetryZone.end(zone);
  }

  /**
   * The per-impostor loop of Carbon UpdateImpostors (cpp:1780-1830).
   *
   * @param {*} manager The impostor manager whose render queue is captured.
   * @param {Tr2RenderContext} renderContext The render context the impostors are drawn with.
   */
  _CaptureImpostors(manager, renderContext)
  {
    const esm = renderContext.GetEffectStateManager();
    const scratch = EveSpaceScene._impostorScratch;
    const inverseView = Tr2Renderer.GetInverseViewTransform();
    const eye = vec3.set(scratch.eye, inverseView[12], inverseView[13], inverseView[14]);
    const up = vec3.set(scratch.up, inverseView[4], inverseView[5], inverseView[6]);
    const batches = this._secondaryBatches;
    const fakeViewport = { x: 0, y: 0, width: 128, height: 128 };

    for (let index = 0; index < manager.GetRenderQueueLength(); index++)
    {
      GPU_REGION(renderContext, "Impostor Update");

      const object = manager.BeginImpostorUpdate(index, renderContext);
      const sphere = vec4.set(scratch.sphere, 0, 0, 0, 1);
      object.GetImpostorBoundingSphere(sphere);
      const radius = sphere[3];
      const position = vec3.set(scratch.position, sphere[0], sphere[1], sphere[2]);
      const viewDir = vec3.normalize(scratch.viewDir, vec3.subtract(scratch.viewDir, eye, position));
      const distance = radius * 10;
      const eyePosition = vec3.scaleAndAdd(scratch.eyePosition, position, viewDir, distance);

      // XMMatrixLookToLH( eyePosition, viewDir, up ) is lookAtD3D toward eyePosition + viewDir.
      mat4.lookAtD3D(scratch.view, eyePosition, vec3.add(scratch.target, eyePosition, viewDir), up);
      mat4.perspectiveRHD3D(scratch.projection, radius * 2, radius * 2, distance - radius, distance + radius);
      Tr2Renderer.SetViewTransform(scratch.view);
      Tr2Renderer.SetProjectionTransform(scratch.projection);

      const frustum = new TriFrustum();
      frustum.DeriveFrustum(Tr2Renderer.GetViewTransform(), Tr2Renderer.GetViewPosition(), Tr2Renderer.GetProjectionTransform(), fakeViewport);

      this.PopulatePerFramePSData(this._perFramePS, renderContext);
      this.PopulatePerFrameVSData(this._perFrameVS, renderContext);
      this._perFrameVS.GetData()[VS_FOG_FACTORS + 2] = 0;
      this._perFrameVS.Invalidate();
      this.ApplyPerFrameData(renderContext);

      object.GetImpostorBatches(frustum, batches);
      this.FinalizeBatches(batches);

      esm.ApplyStandardStates(RenderingMode.RM_OPAQUE);
      renderContext.RenderBatches(batches.get(TriBatchType.TRIBATCHTYPE_OPAQUE));
      renderContext.SetReadOnlyDepth(true);
      esm.ApplyStandardStates(RenderingMode.RM_ALPHA);
      renderContext.RenderBatches(batches.get(TriBatchType.TRIBATCHTYPE_TRANSPARENT));
      esm.ApplyStandardStates(RenderingMode.RM_ALPHA_ADDITIVE);
      renderContext.RenderBatches(batches.get(TriBatchType.TRIBATCHTYPE_ADDITIVE));
      renderContext.SetReadOnlyDepth(false);

      this.ClearBatches(batches);
      manager.EndImpostorUpdate(index, renderContext);
      GPU_REGION_END(renderContext);
    }
  }

  static _impostorScratch = {
    eye: vec3.create(), up: vec3.create(), sphere: vec4.create(), position: vec3.create(), viewDir: vec3.create(),
    eyePosition: vec3.create(), target: vec3.create(), view: mat4.create(), projection: mat4.create()
  };

  /**
   * Carbon HasReflectionProbe (cpp:4069-4072).
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when a valid reflection probe is assigned.
   */
  HasReflectionProbe()
  {
    return !!this.reflectionProbe && this.reflectionProbe.IsValid();
  }

  /**
   * Carbon EnableShadowsInReflections (cpp:4117-4131): a 512 cascaded map for reflections, or none.
   *
   * @implemented
   * @carbon
   * @param {boolean} enable True to create the reflection shadow map, false to drop it.
   */
  EnableShadowsInReflections(enable)
  {
    if (enable)
    {
      if (!this.reflectionShadowMap)
      {
        this.reflectionShadowMap = new Tr2ShadowMap();
        this.reflectionShadowMap.Setup(512, CjsPerFrameLayouts.SHADOW_FRUSTUM_COUNT, false);
      }
    }
    else
    {
      this.reflectionShadowMap = null;
    }
  }

  /**
   * Carbon IsShadowsInReflectionsEnabled (cpp:4133-4136).
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when the reflection shadow map exists.
   */
  IsShadowsInReflectionsEnabled()
  {
    return this.reflectionShadowMap !== null;
  }

  /**
   * Carbon EveSpaceScene::RenderReflectionPass (cpp:1820-2058 at trinity 2387352d): renders the scene
   * into the reflection probe's cube faces. The volumetrics renderer is told it
   * is drawing a probe; reflection intensity is lowered so reflections of
   * reflections do not brighten; DepthMap points at each face's depth buffer;
   * jitter is off. Each face draws the background (planets culled against a
   * planet-scale frustum), ULTRA lens flares, then the visible dynamic objects
   * with depth, optional reflection shadows, fog and transparency.
   *
   * @adapted - `renderer` is passed in, as SetupCascadedShadows takes it here.
   *   - Raytraced shadows are unported, so the RAYTRACED quality
   *   draws no reflection shadows (Carbon's m_rtManager is absent).
   *   - Carbon locks the saved DepthMap provider while it is swapped out; a JS
   *   reference needs no lock.
   *   - Whether lens flares are drawn is the driver's: g_lensflaresInReflections and its reflectionQuality at ULTRA,
   *   as Carbon now hands each face `ViewInfo::ReflectionFace( lensflares )` (EveSpaceSceneRenderDriver.cpp:846);
   *   this pass read g_eveReflectionMode at ULTRA itself before trinity 8122108a.
   * @param {Tr2GpuResourcePool} gpuResourcePool The driver's pool.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @param {Tr2Renderer} renderer The renderer that draws screen quads.
   * @param {boolean} lensflares Whether the faces draw the scene's lens flares.
   * @param {Tr2LightManagerView|null} lightView The lights the faces' fog is lit by: the main view's, until the faces
   *   have views of their own.
   * @returns {void}
   */
  RenderReflectionPass(gpuResourcePool, renderContext, renderer, lensflares, lightView)
  {
    if (!this.HasReflectionProbe() || !this.display) return;

    const probe = this.reflectionProbe;
    const esm = renderContext.GetEffectStateManager();
    const volumetrics = this.volumetricsRenderer;
    volumetrics.SetIsReflectionProbe(true);
    try
    {
      const savedIntensity = this.currentReflectionIntensity;
      if (this.currentReflectionIntensity !== 0)
      {
        this.currentReflectionIntensity = Math.min(0.8, 1 / (this.currentReflectionIntensity * this.currentReflectionIntensity));
      }

      // Override DepthMap with each face's depth buffer (cpp:1847-1870 at trinity 2387352d).
      const depthMapVar = Tr2VariableStore.globalStore().GetVariable("DepthMap");
      const swapDepthMap = depthMapVar.GetType() === TriVariableContentType.TRIVARIABLE_TEXTURE_RES;
      const savedDepthMap = swapDepthMap ? depthMapVar.GetValue() : null;
      if (swapDepthMap) depthMapVar.SetValue(this._reflectionFaceDepth);

      mat4.copy(this._reflectionProjection, this.projection);
      mat4.copy(this._reflectionJitter, this.jitterMatrix);
      mat4.identity(this.jitterMatrix);
      // Carbon: auto normalFrustum = m_updateContext.GetFrustum() copies (cpp:1880 at trinity 2387352d).
      const normalFrustum = this._reflectionNormalFrustum.Copy(this.updateContext.GetFrustum());
      try
      {
        probe.InitRenderPass(renderContext);
        mat4.copy(this.projection, Tr2Renderer.GetProjectionTransform());

        for (let face = probe.GetStartFace(); face < probe.GetEndFace(); face += 1)
        {
          probe.StartRenderFace(face, renderContext);

          this.PopulatePerFramePSData(this._perFramePS, renderContext);
          this.PopulatePerFrameVSData(this._perFrameVS, renderContext);
          this.ApplyPerFrameData(renderContext);
          this._reflectionFaceDepth.SetTexture(probe.GetDepthBuffer(face));

          // Planets are culled against a planet-scale frustum (cpp:1897-1916 at trinity 2387352d).
          const view = mat4.copy(this._reflectionView, Tr2Renderer.GetViewTransform());
          Tr2Renderer.SetViewTransform(this.CreatePlanetViewMatrix(view, this._reflectionPlanetView));
          const planetProjection = EveCamera.ModifyClipPlanes(Tr2Renderer.GetProjectionTransform(), 0.01, 1e5, this._reflectionPlanetProjection);
          const planetFrustum = this._reflectionPlanetFrustum;
          planetFrustum.DeriveFrustum(Tr2Renderer.GetViewTransform(), Tr2Renderer.GetViewPosition(), planetProjection, esm.GetViewport());
          this.updateContext.SetFrustum(planetFrustum);
          for (let i = 0; i < this.planets.length; i++) this.planets[i].UpdatePlanetVisibility(this.updateContext, this.planetScale);
          Tr2Renderer.SetViewTransform(view);

          const currentFrustum = probe.GetFrustum(face, renderContext);
          this.updateContext.SetFrustum(currentFrustum);
          this.RenderBackgroundPassObjects(null, null, renderContext, EveSpaceScene.BackgroundRenderingReason.BACKGROUND_RENDER_REFLECTION);

          if (lensflares && this.lensflares.length)
          {
            const visible = this._reflectionLensflareRenderables;
            visible.length = 0;
            for (let i = 0; i < this.lensflares.length; i++) this.lensflares[i].GetRenderables(currentFrustum, visible);
            if (visible.length)
            {
              renderContext.SetReadOnlyDepth(true);
              this.RenderRenderables(visible, this._secondaryBatches.get(TriBatchType.TRIBATCHTYPE_ADDITIVE), TriBatchType.TRIBATCHTYPE_ADDITIVE,
                RenderingMode.RM_ALPHA_ADDITIVE, renderContext, Tr2RenderReason.TR2RENDERREASON_REFLECTION);
              renderContext.SetReadOnlyDepth(false);
            }
          }

          if (this.dynamicObjectReflectionEnabled && probe.ReadyForDynamicObjectReflections())
          {
            this._RenderReflectionDynamicObjects(face, currentFrustum, gpuResourcePool, renderContext, renderer, lightView);
          }
        }

        probe.EndRenderPass(renderContext);
        this.updateContext.SetFrustum(normalFrustum);
        this.currentReflectionIntensity = savedIntensity;
      }
      finally
      {
        if (swapDepthMap) depthMapVar.SetValue(savedDepthMap);
        this.UpdateVariableStore();
        mat4.copy(this.projection, this._reflectionProjection);
        mat4.copy(this.jitterMatrix, this._reflectionJitter);
      }
    }
    finally
    {
      volumetrics.SetIsReflectionProbe(false);
    }

    this.PopulatePerFramePSData(this._perFramePS, renderContext);
    this.PopulatePerFrameVSData(this._perFrameVS, renderContext);
    this.ApplyPerFrameData(renderContext);
  }

  /**
   * The dynamic-object block of Carbon's RenderReflectionPass (cpp:1947-2042 at trinity 2387352d):
   * the visible ITr2Renderables, depth first, optional reflection shadows, then
   * opaque, fog and transparent batches with culling left as the cube needs it.
   *
   * @adapted retains the separate reflection pass; Carbon's GatherBatches now takes a view reason
   *   (Eve/EveSpaceScene.cpp:1578-1583 at 1bcd480b).
   * @param {number} face The cube face being drawn.
   * @param {TriFrustum} currentFrustum The face's frustum, used for the reflection shadows.
   * @param {Tr2GpuResourcePool} gpuResourcePool The pool the pass's resources come from.
   * @param {Tr2RenderContext} renderContext The render context.
   * @param {Tr2Renderer} renderer The renderer handed to the shadow setup.
   * @param {Tr2LightManagerView|null} lightView The lights the face's fog is lit by.
   */
  _RenderReflectionDynamicObjects(face, currentFrustum, gpuResourcePool, renderContext, renderer, lightView)
  {
    const visibleRenderables = this._reflectionRenderables;
    visibleRenderables.length = 0;
    const reflectionRenderables = this.componentRegistry.GetComponents(EveComponentType.ReflectionRenderable);
    for (let i = 0; i < reflectionRenderables.length; i++)
    {
      if (reflectionRenderables[i].IsVisible(this.updateContext)) visibleRenderables.push(reflectionRenderables[i]);
    }

    const hasFog = !!this.volumetricsRenderer && this.volumetricsRenderer.HasFog();
    const batches = this._secondaryBatches;
    this.ClearBatches(batches);

    // Carbon: GatherBatches (Eve/EveSpaceScene.cpp:1578-1583 at 1bcd480b).
    // The reflection view passes its reason so non-reflecting instances are filtered.
    const hasInstancedBatches = this.instancedMeshManager.GetBatches(
      this.updateContext.GetFrustum(),
      this.updateContext.GetInvLodFactor(),
      this._reflectionInstancedBatches, Tr2RenderReason.TR2RENDERREASON_REFLECTION) > 0;

    this.instancedMeshManager.ReportUsedScreenSizes();

    if (!hasFog && !visibleRenderables.length && !hasInstancedBatches) return;

    const esm = renderContext.GetEffectStateManager();
    renderContext.Clear({ clearDepth: true, depth: 0 });
    // Left-handed cube targets: leave the cull mode alone.
    esm.BeginManagedRendering(CullMode.CULLMODE_NONE);

    const transparentObjects = this._reflectionTransparentObjects;
    transparentObjects.length = 0;
    this.GetAllBatchesFromRenderables(visibleRenderables, transparentObjects, false, batches, renderContext, Tr2RenderReason.TR2RENDERREASON_REFLECTION);
    this.PrepareTransparentBatch(transparentObjects, batches, Tr2RenderReason.TR2RENDERREASON_REFLECTION);
    this.FinalizeBatches(batches);

    esm.ApplyStandardStates(RenderingMode.RM_DEPTH_ONLY);
    renderContext.RenderBatches(batches.get(TriBatchType.TRIBATCHTYPE_OPAQUE), "Depth");
    renderContext.RenderBatches(batches.get(TriBatchType.TRIBATCHTYPE_DEPTH), "Depth");

    let shadowResources = EmptyShadowResources();
    if (this._enableShadows && this.shadowQualitySetting !== ShadowQuality.SHADOW_DISABLED && this.reflectionShadowMap)
    {
      // Raytraced shadows are unported (Carbon's m_rtManager), so only the cascaded branch can run.
      const reallyHaveShadows = this.shadowQualitySetting === ShadowQuality.SHADOW_RAYTRACED ? false : !!this.cascadedShadowMap;
      if (reallyHaveShadows)
      {
        esm.SetInvertedCullMode(false);
        shadowResources = this.SetupCascadedShadows(Tr2RenderReason.TR2RENDERREASON_REFLECTION, this.reflectionShadowMap, currentFrustum,
          this.reflectionProbe.GetDepthBuffer(face), gpuResourcePool, renderContext, renderer);
        esm.SetInvertedCullMode(true);
      }
    }
    EveSpaceScene.registerWithVariableStore(shadowResources, gpuResourcePool);

    renderContext.SetReadOnlyDepth(true);
    this.RenderOpaqueBatches(batches, renderContext);

    const store = Tr2VariableStore.globalStore();
    let froxelFog = null;
    if (this.volumetricsRenderer)
    {
      const viewport = esm.GetViewport();
      froxelFog = this.volumetricsRenderer.RenderFogIntoReflectionMap(renderContext, gpuResourcePool, viewport.width, viewport.height,
        this.sunDirection, this.currentSunColor, this.updateContext.GetOrigin(), Tr2Renderer.GetViewTransform(),
        Tr2Renderer.GetReversedDepthProjectionTransform(reflectionFogProjectionScratch), lightView);
    }
    store.RegisterVariable__TextureAL("EveSceneFroxelFogMap", froxelFog ? froxelFog.Get() : EMPTY_TEXTURE);

    this.RenderTransparentBatches(batches, renderContext);
    renderContext.SetReadOnlyDepth(false);

    store.RegisterVariable__TextureAL("EveSceneFroxelFogMap", EMPTY_TEXTURE);
    EveSpaceScene.registerWithVariableStore(EmptyShadowResources(), gpuResourcePool);

    this.ClearBatches(batches);
    esm.EndManagedRendering();

    // Carbon's shadowResources and froxelFog are pool handles, Tr2GpuResourcePool::Texture, that give their resources
    // back as the block ends (EveSpaceScene.cpp:1995, :2025, :2042 before trinity 8122108a); ours are given back here.
    // A part with nothing borrowed holds an empty handle, which has nothing to give back.
    if (shadowResources.shadowMap.IsValid()) gpuResourcePool.Free(shadowResources.shadowMap);
    if (shadowResources.cascadedShadowDepth.IsValid()) gpuResourcePool.Free(shadowResources.cascadedShadowDepth);
    if (shadowResources.pointLightShadowMap.IsValid()) gpuResourcePool.Free(shadowResources.pointLightShadowMap);
    if (shadowResources.pointLightShadowDepth.IsValid()) gpuResourcePool.Free(shadowResources.pointLightShadowDepth);
    if (froxelFog && froxelFog.IsValid()) gpuResourcePool.Free(froxelFog);
  }

  /**
   * Carbon EveSpaceScene::RenderBackgroundPassObjects (cpp:1999-2112): the
   * nebula - the background effect drawn as a camera-space screen quad with
   * opaque states - then the starfield, background objects, planets and warp
   * tunnel. For a reflection render the nebula intensity is swapped for the
   * background reflection intensity around the draw.
   *
   * @param {object|null} depthMap The scene depth.
   * @param {object|null} distortionMap The distortion map.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @param {number} reason An EveSpaceScene.BackgroundRenderingReason value.
   * @returns {boolean} Whether any background distortion batches were drawn.
   * @carbon
   */
  RenderBackgroundPassObjects(depthMap, distortionMap, renderContext, reason)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::RenderBackgroundPassObjects");
    let hasBackgroundDistortionBatches = false;
    const visible = [];
    const transparentObjects = [];

    if (this.backgroundEffect)
    {
      if (reason === EveSpaceScene.BackgroundRenderingReason.BACKGROUND_RENDER_REFLECTION)
      {
        this._nebulaIntensityHandle.SetValue(this.backgroundReflectionIntensity);
      }

      renderContext.GetEffectStateManager().ApplyStandardStates(RenderingMode.RM_OPAQUE);
      // Ask before drawing: renews what the effect holds, and skips it while its resource is not good.
      if (this.backgroundEffect.IsGood())
        Tr2Renderer.drawCameraSpaceScreenQuad(renderContext, this.backgroundEffect.GetShaderStateInterface(), this.backgroundEffect);

      if (reason === EveSpaceScene.BackgroundRenderingReason.BACKGROUND_RENDER_REFLECTION)
      {
        this._nebulaIntensityHandle.SetValue(this.currentNebulaIntensity);
      }
    }

    if (this.starfield)
    {
      this.starfield.GetBatches(this._secondaryBatches.get(TriBatchType.TRIBATCHTYPE_ADDITIVE), null);
      this.RenderBatch(this._secondaryBatches.get(TriBatchType.TRIBATCHTYPE_ADDITIVE), RenderingMode.RM_ALPHA_ADDITIVE, renderContext);
    }
    if (this.backgroundObjects.length)
    {
      for (const object of this.backgroundObjects)
      {
        object.UpdateVisibility(this.updateContext, IDENTITY);
        object.GetRenderables__Impostors(visible, null);
      }
      if (visible.length)
      {
        const esm = renderContext.GetEffectStateManager();
        this.GetAllBatchesFromRenderables(visible, transparentObjects, false, this._secondaryBatches, renderContext);
        this.PrepareTransparentBatch(transparentObjects, this._secondaryBatches);
        this.FinalizeBatches(this._secondaryBatches);

        esm.ApplyStandardStates(RenderingMode.RM_DEPTH_ONLY);
        renderContext.RenderBatches(this._secondaryBatches.get(TriBatchType.TRIBATCHTYPE_DEPTH), "Depth");

        this.RenderOpaqueBatches(this._secondaryBatches, renderContext);
        this.RenderTransparentBatches(this._secondaryBatches, renderContext);

        if (this._secondaryBatches.get(TriBatchType.TRIBATCHTYPE_OPAQUE).GetBatchCount() || this._secondaryBatches.get(TriBatchType.TRIBATCHTYPE_DECAL).GetBatchCount())
        {
          renderContext.Clear({ clearDepth: true, depth: 0 });
        }

        this.ClearBatches(this._secondaryBatches);
      }
      visible.length = 0;
      transparentObjects.length = 0;
    }
    if (this.planets.length)
    {
      this.RenderPlanets(renderContext);
      if (reason === EveSpaceScene.BackgroundRenderingReason.BACKGROUND_RENDER_COLOR)
      {
        renderContext.SetReadOnlyDepth(true);
        for (const flare of this.lensflares) flare.RunBackgroundOcclusionQueries(renderContext, this.updateContext);
        renderContext.SetReadOnlyDepth(false);
      }
    }
    if (this.warpTunnel)
    {
      renderContext.Clear({ clearDepth: true, depth: 0 });

      this.warpTunnel.UpdateVisibility(this.updateContext, IDENTITY);
      this.warpTunnel.GetRenderables__Impostors(visible, null);

      this.GetTransparentBatchesFromRenderables(visible, transparentObjects, distortionMap !== null, this._secondaryBatches, renderContext);
      this.PrepareTransparentBatch(transparentObjects, this._secondaryBatches);
      this.FinalizeBatches(this._secondaryBatches);
      this.RenderTransparentBatches(this._secondaryBatches, renderContext);
      if (reason === EveSpaceScene.BackgroundRenderingReason.BACKGROUND_RENDER_COLOR)
      {
        if (distortionMap !== null)
        {
          hasBackgroundDistortionBatches = this.RenderDistortionBatches(this._secondaryBatches, distortionMap, depthMap, renderContext);
        }
      }
      this.ClearBatches(this._secondaryBatches);
    }

    renderContext.GetEffectStateManager().EndManagedRendering();
    TelemetryZone.end(zone);
    return hasBackgroundDistortionBatches;
  }

  /** Native celestial visibility scratch, retained between frames. */
  _planetFrustum = new TriFrustum();

  /** RenderBackgroundPass's copy of the main view's frustum, Carbon's local (cpp:1948), put back after the planets. */
  _backgroundNormalFrustum = new TriFrustum();

  /** Render3DUI's renderables, Carbon's local list (EveSpaceScene.cpp:2879), emptied at the start of each call. */
  _render3DUIRenderables = [];

  /** Render3DUI's transparent objects, Carbon's local list (EveSpaceScene.cpp:2880), emptied at the start of each call. */
  _render3DUITransparentObjects = [];

  /** Render3DUI's frustum, Carbon's local (EveSpaceScene.cpp:2882), derived again on each call. */
  _render3DUIFrustum = new TriFrustum();

  /**
   * Carbon m_secondaryBatches, a BatchMap: the accumulators by TriBatchType, effect-sorted except the
   * order-preserving transparent one (EveSpaceScene.cpp:231-236).
   *
   * @type {Map<number, TriRenderBatchAccumulator>}
   * @carbon
   */
  _secondaryBatches = new Map([
    [ TriBatchType.TRIBATCHTYPE_OPAQUE, new TriRenderBatchAccumulator(EffectKeyGenerator) ],
    [ TriBatchType.TRIBATCHTYPE_DECAL, new TriRenderBatchAccumulator(EffectKeyGenerator) ],
    [ TriBatchType.TRIBATCHTYPE_ADDITIVE, new TriRenderBatchAccumulator(EffectKeyGenerator) ],
    [ TriBatchType.TRIBATCHTYPE_DISTORTION, new TriRenderBatchAccumulator(EffectKeyGenerator) ],
    [ TriBatchType.TRIBATCHTYPE_TRANSPARENT, new TriRenderBatchAccumulator(DefaultKeyGenerator) ],
    [ TriBatchType.TRIBATCHTYPE_DEPTH, new TriRenderBatchAccumulator(EffectKeyGenerator) ]
  ]);

  /** _RenderReflectionDynamicObjects's instanced batch types, each paired with its _secondaryBatches accumulator. */
  _reflectionInstancedBatches = [
    [ TriBatchType.TRIBATCHTYPE_OPAQUE, this._secondaryBatches.get(TriBatchType.TRIBATCHTYPE_OPAQUE) ],
    [ TriBatchType.TRIBATCHTYPE_DECAL, this._secondaryBatches.get(TriBatchType.TRIBATCHTYPE_DECAL) ],
    [ TriBatchType.TRIBATCHTYPE_ADDITIVE, this._secondaryBatches.get(TriBatchType.TRIBATCHTYPE_ADDITIVE) ],
    [ TriBatchType.TRIBATCHTYPE_DEPTH, this._secondaryBatches.get(TriBatchType.TRIBATCHTYPE_DEPTH) ]
  ];

  /**
   * Scales view translation only (EveSpaceScene.cpp:3916-3923).
   *
   * @adapted the output is caller-owned instead of returned by value.
   * @carbon
   * @param {mat4} original The view matrix to copy.
   * @param {mat4} out Receives the copy with its translation divided by planetCameraScale.
   * @returns {mat4} `out`.
   */
  CreatePlanetViewMatrix(original, out)
  {
    mat4.copy(out, original);
    out[12] /= this.planetCameraScale;
    out[13] /= this.planetCameraScale;
    out[14] /= this.planetCameraScale;
    return out;
  }

  /**
   * Updates planet children with the scaled camera required by child modifiers
   * (cpp:3836-3849).
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Passed to every planet's update.
   */
  UpdatePlanets(updateContext)
  {
    const view = mat4.alloc();
    Tr2Renderer.PushViewTransform();
    try
    {
      this.CreatePlanetViewMatrix(Tr2Renderer.GetViewTransform(), view);
      Tr2Renderer.SetViewTransform(view);
      for (let i = 0; i < this.planets.length; i++)
      {
        const planet = this.planets[i];
        planet.UpdatePlanetSyncronous(updateContext, this.planetScale);
      }
    }
    finally
    {
      Tr2Renderer.PopViewTransform();
      mat4.unalloc(view);
    }
  }

  /**
   * Collects native opaque/decal/additive/depth batches plus the transparency list
   * (cpp:896-916,1030-1052). Adapted: no parallel tasks; the context carries the pool.
   *
   * @adapted
   * @carbon
   * @param {Array} renderables The renderables to gather from; nothing happens when empty.
   * @param {Array} transparent Receives the renderables with transparent batches.
   * @param {boolean} includeDistortions True to gather distortion batches too.
   * @param {Map<number, ITriRenderBatchAccumulator>} batches The accumulators keyed by TriBatchType.
   * @param {Tr2RenderContext} context Supplies the pool allocator.
   * @param {number} [reason=TR2RENDERREASON_NORMAL] The Tr2RenderReason handed to GetBatches.
   */
  GetAllBatchesFromRenderables(renderables, transparent, includeDistortions, batches, context, reason = Tr2RenderReason.TR2RENDERREASON_NORMAL)
  {
    const pool = context.GetTriPoolAllocator();
    if (!renderables.length) return;
    for (const batch of batches.values()) batch.SetTriPoolAllocator(pool);
    const typeCount = includeDistortions ? ALL_BATCH_TYPES.length : ALL_BATCH_TYPES.length - 1;
    for (let i = 0; i < renderables.length; i++)
    {
      const item = renderables[i];
      const data = item.GetPerObjectData(batches.get(TriBatchType.TRIBATCHTYPE_OPAQUE));
      for (let t = 0; t < typeCount; t++) item.GetBatches(batches.get(ALL_BATCH_TYPES[t]), ALL_BATCH_TYPES[t], data, reason);
      if (item.HasTransparentBatches()) transparent.push({ object: item, distance: item.GetSortValue() });
    }
  }

  /**
   * Gathers additive and distortion batches from a list of renderables and populates the list of renderables with transparencies (cpp:1110-1127).
   *
   * @adapted no parallel tasks; the context carries the pool.
   * @carbon
   * @param {Array} renderables The renderables to gather from; nothing happens when empty.
   * @param {Array} transparent Receives the renderables with transparent batches.
   * @param {boolean} includeDistortions True to gather distortion batches too.
   * @param {Map<number, ITriRenderBatchAccumulator>} batches The accumulators keyed by TriBatchType.
   * @param {Tr2RenderContext} context Supplies the pool allocator.
   * @param {number} [reason=TR2RENDERREASON_NORMAL] The Tr2RenderReason handed to GetBatches.
   */
  GetTransparentBatchesFromRenderables(renderables, transparent, includeDistortions, batches, context, reason = Tr2RenderReason.TR2RENDERREASON_NORMAL)
  {
    const pool = context.GetTriPoolAllocator();
    if (!renderables.length) return;
    for (const batch of batches.values()) batch.SetTriPoolAllocator(pool);
    const typeCount = includeDistortions ? 2 : 1;
    for (let i = 0; i < renderables.length; i++)
    {
      const item = renderables[i];
      const data = item.GetPerObjectData(batches.get(TriBatchType.TRIBATCHTYPE_OPAQUE));
      for (let t = 0; t < typeCount; t++) item.GetBatches(batches.get(TRANSPARENT_BATCH_TYPES[t]), TRANSPARENT_BATCH_TYPES[t], data, reason);
      if (item.HasTransparentBatches()) transparent.push({ object: item, distance: item.GetSortValue() });
    }
  }

  /**
   * Stable front-to-back sort, visited backwards, as cpp:878-892.
   *
   * @implemented
   * @carbon
   * @param {Array<{object: *, distance: number}>} transparent The transparent renderables with their distances; sorted in place.
   * @param {Map<number, ITriRenderBatchAccumulator>} batches The accumulators keyed by TriBatchType; the transparent one receives the batches.
   * @param {number} [reason=TR2RENDERREASON_NORMAL] The Tr2RenderReason handed to GetBatches.
   */
  PrepareTransparentBatch(transparent, batches, reason = Tr2RenderReason.TR2RENDERREASON_NORMAL)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::PrepareTransparentBatch");
    transparent.sort((a, b) => a.distance - b.distance);
    const batch = batches.get(TriBatchType.TRIBATCHTYPE_TRANSPARENT);
    for (let index = transparent.length - 1; index >= 0; index--)
    {
      const item = transparent[index].object;
      item.GetBatches(batch, TriBatchType.TRIBATCHTYPE_TRANSPARENT, item.GetPerObjectData(batch), reason);
    }
    TelemetryZone.end(zone);
  }

  /**
   * Finalizes every accumulator in the native BatchMap (cpp:2959-2967).
   *
   * @implemented
   * @carbon
   * @param {Map<number, ITriRenderBatchAccumulator>} batches The accumulators to finalize.
   */
  FinalizeBatches(batches)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::FinalizeBatches");
    for (const batch of batches.values()) batch.Finalize();
    TelemetryZone.end(zone);
  }

  /**
   * Clears every accumulator in the native BatchMap (cpp:2945-2951).
   *
   * @implemented
   * @carbon
   * @param {Map<number, ITriRenderBatchAccumulator>} batches The accumulators to clear.
   */
  ClearBatches(batches)
  {
    for (const batch of batches.values()) batch.Clear();
  }

  /**
   * Carbon RenderOpaqueBatches (cpp:1198-1221): opaque then decal batches,
   * through the current visualizer as RenderBatch does.
   *
   * @implemented
   * @carbon
   * @param {Map<number, ITriRenderBatchAccumulator>} batches The accumulators keyed by TriBatchType.
   * @param {Tr2RenderContext} context Supplies the effect state manager.
   */
  RenderOpaqueBatches(batches, context)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::RenderOpaqueBatches");
    const visualizerEffect = this._visualizerEffects[this.visualizeMethod];
    const esm = context.GetEffectStateManager();

    switch (visualizerEffect.type)
    {
      case VisualizerType.PIXEL_SHADER_REPLACEMENT:
        esm.ApplyStandardStates(RenderingMode.RM_OPAQUE);
        context.RenderBatchesWithOverride(batches.get(TriBatchType.TRIBATCHTYPE_OPAQUE), visualizerEffect.effect);
        esm.ApplyStandardStates(RenderingMode.RM_DECAL);
        context.RenderBatchesWithOverride(batches.get(TriBatchType.TRIBATCHTYPE_DECAL), visualizerEffect.effect);
        break;
      case VisualizerType.FULL_SCREEN_QUAD_OVERLAY:
        esm.ApplyStandardStates(RenderingMode.RM_OPAQUE);
        context.RenderBatches(batches.get(TriBatchType.TRIBATCHTYPE_OPAQUE));
        esm.ApplyStandardStates(RenderingMode.RM_DECAL);
        context.RenderBatches(batches.get(TriBatchType.TRIBATCHTYPE_DECAL));
        break;
      default:
        break;
    }
    TelemetryZone.end(zone);
  }

  /**
   * Carbon RenderTransparentBatches (cpp:1230-1253): transparent then
   * additive batches, through the current visualizer as RenderBatch does.
   *
   * @implemented
   * @carbon
   * @param {Map<number, ITriRenderBatchAccumulator>} batches The accumulators keyed by TriBatchType.
   * @param {Tr2RenderContext} context Supplies the effect state manager.
   */
  RenderTransparentBatches(batches, context)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::RenderTransparentBatches");
    const visualizerEffect = this._visualizerEffects[this.visualizeMethod];
    const esm = context.GetEffectStateManager();

    switch (visualizerEffect.type)
    {
      case VisualizerType.PIXEL_SHADER_REPLACEMENT:
        esm.ApplyStandardStates(RenderingMode.RM_ALPHA);
        context.RenderBatchesWithOverride(batches.get(TriBatchType.TRIBATCHTYPE_TRANSPARENT), visualizerEffect.effect);
        esm.ApplyStandardStates(RenderingMode.RM_ALPHA_ADDITIVE);
        context.RenderBatchesWithOverride(batches.get(TriBatchType.TRIBATCHTYPE_ADDITIVE), visualizerEffect.effect);
        break;
      case VisualizerType.FULL_SCREEN_QUAD_OVERLAY:
        esm.ApplyStandardStates(RenderingMode.RM_ALPHA);
        context.RenderBatches(batches.get(TriBatchType.TRIBATCHTYPE_TRANSPARENT));
        esm.ApplyStandardStates(RenderingMode.RM_ALPHA_ADDITIVE);
        context.RenderBatches(batches.get(TriBatchType.TRIBATCHTYPE_ADDITIVE));
        break;
      default:
        break;
    }
    TelemetryZone.end(zone);
  }

  /**
   * Draws celestials at scale 1e6 with clips 0.01..1e5 (cpp:3852-3914).
   *
   * @adapted renderer globals are the supplied context; try/finally implements
   *   native scope guards. The background caller queries occlusion before clearing
   *   this pass's depth. Per-frame constants are refilled for both camera spaces.
   * @carbon
   * @param {Tr2RenderContext} context The render context the planets are drawn with.
   */
  RenderPlanets(context)
  {
    const view = mat4.alloc();
    const projection = mat4.alloc();
    const lastView = mat4.alloc();
    const lastProjection = mat4.alloc();
    let constantsChanged = false;
    Tr2Renderer.PushProjection();
    Tr2Renderer.PushViewTransform();
    try
    {
      this.CreatePlanetViewMatrix(Tr2Renderer.GetViewTransform(), view);
      Tr2Renderer.SetViewTransform(view);
      EveCamera.ModifyClipPlanes(this.projection, 0.01, 1e5, projection);
      // Carbon projection * jitter: gl-matrix applies projection first.
      mat4.multiply(projection, this.jitterMatrix, projection);
      Tr2Renderer.SetProjectionTransform(projection);
      const visible = [];
      for (const planet of this.planets) planet.GetRenderables(visible);
      if (!visible.length) return;

      constantsChanged = true;
      this.PopulatePerFramePSData(this._perFramePS, context);
      this.PopulatePerFrameVSData(this._perFrameVS, context);
      this.CreatePlanetViewMatrix(this.viewLast, lastView);
      EveCamera.ModifyClipPlanes(this.projectionLast, 0.01, 1e5, lastProjection);
      mat4.multiply(lastProjection, this.jitterMatrix, lastProjection);
      mat4.multiply(lastProjection, lastProjection, lastView);
      this._perFrameVS.SetAndTranspose("ViewProjectionLast", lastProjection);
      this.ApplyPerFrameData(context);
      const transparent = [];
      this.GetAllBatchesFromRenderables(visible, transparent, false, this._secondaryBatches, context);
      this.PrepareTransparentBatch(transparent, this._secondaryBatches);
      this.FinalizeBatches(this._secondaryBatches);
      const esm = context.GetEffectStateManager();
      esm.ApplyStandardStates(RenderingMode.RM_DEPTH_ONLY);
      context.RenderBatches(this._secondaryBatches.get(TriBatchType.TRIBATCHTYPE_DEPTH), "Depth");
      this.RenderOpaqueBatches(this._secondaryBatches, context);
      const oldDepth = context.GetRenderContextAL().GetReadOnlyDepth();
      context.SetReadOnlyDepth(true);
      esm.PushRenderTarget__TextureAL(null, 1);
      try
      {
        this.RenderTransparentBatches(this._secondaryBatches, context);
      }
      finally
      {
        context.SetReadOnlyDepth(oldDepth);
        esm.PopRenderTarget(1);
      }
    }
    finally
    {
      this.ClearBatches(this._secondaryBatches);
      Tr2Renderer.PopViewTransform();
      Tr2Renderer.PopProjection();
      mat4.unalloc(lastProjection);
      mat4.unalloc(lastView);
      mat4.unalloc(projection);
      mat4.unalloc(view);
      if (constantsChanged)
      {
        this.PopulatePerFramePSData(this._perFramePS, context);
        this.PopulatePerFrameVSData(this._perFrameVS, context);
        this.ApplyPerFrameData(context);
      }
    }
  }

  /**
   * Carbon EveSpaceScene::BackgroundRenderingReason (EveSpaceScene.h:640-643).
   *
   * @carbon
   */
  static BackgroundRenderingReason = BackgroundRenderingReason;

  /**
   * Carbon EveSpaceScene::RenderDepthPass (cpp:2118-2273): the opaque, decal
   * and depth batches drawn with the depth technique into the bound depth
   * buffer, and into the normal map and custom stencil when they are given.
   * Both targets and the depth are cleared to zero, reverse-Z's far.
   *
   * Carbon's Metal branch is the one taken (cpp:2174-2178, 2236-2238): with
   * no normal map, colour slot 0 is unbound for the pass rather than left on
   * the scene colour.
   *
   * @adapted The batches come in as `batchMap`: Carbon draws its own
   *   m_primaryBatches, and the gather that fills them is the driver's here.
   *   Not ported, each a later insertion at its place in this order: the
   *   mesh-morph update before the pass (cpp:2129-2145; nothing registers an
   *   ITr2MeshMorph). The sun angle and planet shadow casters follow the pass
   *   (cpp:2245-2272).
   * @param {object} depthMap The scene depth; the caller has bound it.
   * @param {object|null} normalMap The normal map, or null.
   * @param {object|null} customStencil The custom stencil target, or null.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @param {string} techniqueName The depth technique ("Depth" from the driver).
   * @param {object} batchMap The frame's batch map.
   * @returns {void}
   * @carbon
   */
  RenderDepthPass(depthMap, normalMap, customStencil, renderContext, techniqueName, batchMap)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::RenderDepthPass");
    try
    {
      if (!this.display) return;

      const esm = renderContext.GetEffectStateManager();
      let renderingMode;

      esm.BeginManagedRendering();
      GPU_REGION(renderContext, "Depth Pass");
      esm.SetRenderTarget(1, customStencil);
      esm.PushRenderTarget__Current();

      if (normalMap)
      {
        esm.SetRenderTarget(0, normalMap);
        if (customStencil)
        {
          renderContext.RenderPassHint(COLOR_CLEAR_STORE, COLOR_CLEAR_STORE, DEPTH_CLEAR_STORE);
          renderContext.Clear({ clearColor: true, color: [ 0, 0, 0, 0 ], slot: 1 });
        }
        else
        {
          renderContext.RenderPassHint(COLOR_CLEAR_STORE, DEPTH_CLEAR_STORE);
        }
        renderContext.Clear({ clearColor: true, clearDepth: true, color: [ 0, 0, 0, 0 ], depth: 0 });
        renderingMode = RenderingMode.RM_OPAQUE;
      }
      else
      {
        esm.SetRenderTarget(0, null);
        if (customStencil)
        {
          renderContext.RenderPassHint(COLOR_DONT_CARE, COLOR_CLEAR_STORE, DEPTH_CLEAR_STORE);
          renderContext.Clear({ clearColor: true, color: [ 0, 0, 0, 0 ], slot: 1 });
          renderingMode = RenderingMode.RM_OPAQUE;
        }
        else
        {
          renderContext.RenderPassHint(COLOR_DONT_CARE, DEPTH_CLEAR_STORE);
          renderingMode = RenderingMode.RM_DEPTH_ONLY;
        }
        renderContext.Clear({ clearDepth: true, depth: 0 });
      }

      this.ApplyPerFrameData(renderContext);

      for (let i = 0; i < DEPTH_PASS_BATCH_TYPES.length; i++)
      {
        esm.ApplyStandardStates(renderingMode);

        const accumulator = batchMap.GetAccumulator(DEPTH_PASS_BATCH_TYPES[i]);

        if (accumulator) renderContext.RenderBatches(accumulator, techniqueName);
      }

      const planetDepth = [];
      for (let i = 0; i < this.planets.length; i++)
      {
        const planet = this.planets[i];
        planet.GetZOnlyRenderables(planetDepth);
      }
      if (planetDepth.length)
      {
        // Carbon cpp:2203-2225: collect the ordinary-world proxy in the main depth space.
        for (let t = 0; t < DEPTH_PASS_BATCH_TYPES.length; t++)
        {
          const type = DEPTH_PASS_BATCH_TYPES[t];
          const batch = this._secondaryBatches.get(type);
          batch.SetTriPoolAllocator(renderContext.GetTriPoolAllocator());
          try
          {
            for (let p = 0; p < planetDepth.length; p++)
            {
              const item = planetDepth[p];
              item.GetBatches(batch, type, item.GetPerObjectData(batch), Tr2RenderReason.TR2RENDERREASON_NORMAL);
            }
            batch.Finalize();
            esm.ApplyStandardStates(renderingMode);
            renderContext.RenderBatches(batch, techniqueName);
          }
          finally
          {
            batch.Clear();
          }
        }
      }

      // Metal supports render-pass hints, so the hinted pass ends here
      // (cpp:2227-2231); without a normal map Carbon's Metal branch only pops.
      if (normalMap) renderContext.EndRenderPassHint();

      esm.PopRenderTarget();
      esm.SetRenderTarget(1, null);
      GPU_REGION_END(renderContext);
      esm.EndManagedRendering();
      if (this.volumetricsRenderer)
      {
        // Carbon cpp:2245-2272: identity of the shared translation curve selects the sun.
        let angle = 0;
        for (let i = 0; i < this.planets.length; i++)
        {
          const planet = this.planets[i];
          if (planet.GetTranslationCurve() !== null && planet.GetTranslationCurve() === this.sunBall)
          {
            const position = vec3.alloc();
            try
            {
              planet.GetWorldPosition(position);
              const distance = vec3.length(position);
              const radius = planet.GetRadius() * 0.5;
              // Native quirk: distance < radius or distance == 0 is not guarded; keep its NaN behavior.
              angle = Math.acos(Math.sqrt(distance * distance - radius * radius) / distance);
            }
            finally { vec3.unalloc(position); }
            break;
          }
        }
        this.volumetricsRenderer.SetSunAngle(angle);
        this.SetupPlanetsAsShadowCaster__Planets(this._planetShadowSpheres, 2);
        this.volumetricsRenderer.SetPlanets(this._planetShadowSpheres);
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /** Carbon's two nearest significant planet shadow spheres (cpp:2267-2271). */
  _planetShadowSpheres = [ vec4.create(), vec4.create() ];

  /**
   * m_planetPerObjData (EveSpaceScene.h:338-342), two packed float4 spheres.
   *
   * @carbon
   */
  _planetPerObjData = RawData.create("EvePlanetPerObjData");

  /**
   * m_planetPerObjBuffer, constructed in EveSpaceScene.cpp:283.
   *
   * @carbon
   */
  _planetPerObjBuffer = new Tr2ShaderBuffer();

  /**
   * Carbon SetupPlanetsAsShadowCaster (cpp:3991-4000): replace the previous
   * mesh's pixel constants before the shadow resolve reads its planet spheres.
   * Even a scene with no planets must bind two zero-radius spheres; otherwise
   * a hull's translated world matrix is interpreted as a pair of planets.
   *
   * @implemented
   * @param {Tr2RenderContext} renderContext The shadow pass context.
   * @carbon
   */
  SetupPlanetsAsShadowCaster__RenderContext(renderContext)
  {
    this.SetupPlanetsAsShadowCaster__Planets(this._planetShadowSpheres, 2);
    this._planetPerObjData.SetIndex("planetSphere", 0, this._planetShadowSpheres[0]);
    this._planetPerObjData.SetIndex("planetSphere", 1, this._planetShadowSpheres[1]);
    const data = this._planetPerObjData.GetData();
    this._planetPerObjBuffer.SetData(data, data.byteLength);
    this._planetPerObjBuffer.ApplyBuffer(renderContext);
  }

  /**
   * Selects the largest on-screen planets, excluding the sun and bodies behind it
   * (cpp:3938-3988). Adapted: caller-owned vec4 values represent native spheres.
   *
   * @adapted caller-owned vec4 spheres; a sunBall that ended with the object it moves reads as none (Carbon's keeps it)
   * @carbon
   * @param {Array<vec4>} planets Receives the selected spheres; unused slots are zeroed.
   * @param {number} maxPlanets How many slots to fill.
   */
  SetupPlanetsAsShadowCaster__Planets(planets, maxPlanets)
  {
    const sun = vec3.alloc();
    const position = vec3.alloc();
    vec3.set(sun, 0, 0, 0);
    const visible = [];
    try
    {
      const sunBall = this.sunBall !== null && !this.sunBall.IsDestructed() ? this.sunBall : null;
      if (sunBall !== null) sunBall.GetValueAt__Ticks(this.updateContext.GetTime(), sun);
      for (let i = 0; i < this.planets.length; i++)
      {
        const planet = this.planets[i];
        const size = planet.GetEstimatedPixelDiameter();
        if (!(size > 50)) continue;
        const curve = planet.GetTranslationCurve();
        if (curve !== null && curve === sunBall) continue;
        if (curve && sunBall !== null)
        {
          curve.GetValueAt__Ticks(this.updateContext.GetTime(), position);
          if ((position[0] - sun[0]) * -sun[0] + (position[1] - sun[1]) * -sun[1] + (position[2] - sun[2]) * -sun[2] < 0) continue;
        }
        planet.GetWorldPosition(position);
        visible.push({ size, sphere: [ position[0], position[1], position[2], planet.GetRadius() ] });
      }
      visible.sort((a, b) => b.size - a.size);
      for (let index = 0; index < maxPlanets; index++)
      {
        if (index < visible.length) vec4.copy(planets[index], visible[index].sphere);
        else vec4.set(planets[index], 0, 0, 0, 0);
      }
    }
    finally
    {
      vec3.unalloc(position);
      vec3.unalloc(sun);
    }
  }

  /**
   * Carbon RenderDistortionBatches (EveSpaceScene.cpp:1298-1325): draws the
   * DISTORTION batches additively into the distortion map, tested against the
   * scene depth. The map clears to Carbon's 0x007f7f00 (ARGB: red and green
   * 0x7f), the "no offset" value the Distortion.fx apply reads. The caller
   * holds the depth read-only, as Carbon's whole colour pass does.
   *
   * @implemented
   * @param {Map<number, TriRenderBatchAccumulator>} batches Carbon's BatchMap: the accumulators by TriBatchType.
   * @param {object} distortionMap The B8G8R8A8 target.
   * @param {object|null} depthMap The scene depth, or null.
   * @param {object} renderContext The frame's context.
   * @returns {boolean} Whether any distortion batch was drawn.
   * @carbon
   */
  RenderDistortionBatches(batches, distortionMap, depthMap, renderContext)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::RenderDistortionBatches");
    try
    {
      const accumulator = batches.get(TriBatchType.TRIBATCHTYPE_DISTORTION);
      if (!accumulator.GetBatchCount()) return false;

      const esm = renderContext.GetEffectStateManager();
      esm.PushRenderTarget__TextureAL(distortionMap);
      esm.PushDepthStencilBuffer__Current();
      try
      {
        if (depthMap) esm.SetDepthStencilBuffer(depthMap);

        renderContext.Clear({ clearColor: true, color: [ 0x7f / 255, 0x7f / 255, 0, 0 ] });

        this.ApplyPerFrameData(renderContext);

        esm.ApplyStandardStates(RenderingMode.RM_ALPHA_ADDITIVE);
        renderContext.RenderBatches(accumulator);
      }
      finally
      {
        esm.PopDepthStencilBuffer();
        esm.PopRenderTarget();
      }
      return true;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * m_enableShadows: C++-only, set in the constructor and never cleared (EveSpaceScene.cpp:180).
   *
   * @carbon
   */
  _enableShadows = true;

  /**
   * m_shadowBatches: one accumulator per cascade split (cpp:245-250). Carbon
   * gives each its own pool allocator; ours draw from the context's.
   *
   * @carbon
   */
  _shadowBatches = Array.from({ length: CjsPerFrameLayouts.SHADOW_FRUSTUM_COUNT }, () => new TriRenderBatchAccumulator(EffectKeyGenerator));

  /**
   * SetupCascadedShadows' locals that JavaScript would otherwise remake every frame: Carbon's cameraFrustums and
   * shadowFrustums arrays (cpp:669-670), each split's shadow caster records (cpp:714-748), and each split's
   * accumulator pair for the instanced mesh manager (cpp:777). Each call refills them; nothing reads them after it returns.
   */
  _cascadeCameraFrustums = Array.from({ length: CjsPerFrameLayouts.SHADOW_FRUSTUM_COUNT }, () => new TriFrustum());

  /** See _cascadeCameraFrustums. */
  _cascadeShadowFrustums = Array.from({ length: CjsPerFrameLayouts.SHADOW_FRUSTUM_COUNT }, () => new TriShadowOrthoFrustum());

  /** See _cascadeCameraFrustums. */
  _cascadeSplitSetups = new Array(CjsPerFrameLayouts.SHADOW_FRUSTUM_COUNT).fill(null);

  /** See _cascadeCameraFrustums. */
  _cascadeCasterInfo = Array.from({ length: CjsPerFrameLayouts.SHADOW_FRUSTUM_COUNT }, () => []);

  /** See _cascadeCameraFrustums. */
  _cascadeBatchPairs = this._shadowBatches.map(batches => [ [ TriBatchType.TRIBATCHTYPE_OPAQUE, batches ] ]);

  /** The shadow pass's per-frame vertex block, of which only ViewProjectionMat is set (cpp:803-804). */
  _shadowPerFrameVS = RawData.create("EveSpaceScenePerFrameVSData");

  /**
   * m_shadowPerFrameVSBuffer (h:549), by value; filled at cpp:812 and cpp:2335.
   *
   * @carbon
   */
  _shadowPerFrameVSBuffer = new Tr2ConstantBufferAL();

  /**
   * Carbon EveSpaceScene::RenderShadows (cpp:2558-2629): the cascaded shadow
   * map at LOW or HIGH shadow quality, then the point and spot light shadow
   * atlas.
   *
   * @adapted the view's light view stands in for the view (EveSceneView::ViewInfo, h:135), whose lightView is all
   *   this reads; the renderer is passed in for the resolve's blitter, as `Tr2ShadowMap.DrawToShadowMapResult` takes
   *   it. The raytraced branch waits on Tr2RaytracingManager, which is not ported, marked at its site.
   * @param {object} depthMap The scene depth.
   * @param {object|null} normalMap The depth pass's normal map (the raytraced branch reads it).
   * @param {object} gpuResourcePool The driver's pool.
   * @param {Tr2LightManagerView|null} lightView The view's lights, or null without a light manager.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @param {object} renderer The renderer owning the blitter.
   * @returns {object} ShadowResources: `shadowMap`, `cascadedShadowDepth`,
   *   `pointLightShadowMap`, `pointLightShadowDepth`, each a GpuResourceHandle,
   *   empty when absent.
   * @carbon
   */
  RenderShadows(depthMap, normalMap, gpuResourcePool, lightView, renderContext, renderer)
  {
    if (!this.display || !this._enableShadows) return EmptyShadowResources();

    let result = EmptyShadowResources();

    if (this.cascadedShadowMap
      && (this.shadowQualitySetting === ShadowQuality.SHADOW_LOW || this.shadowQualitySetting === ShadowQuality.SHADOW_HIGH))
    {
      result = this.SetupCascadedShadows(Tr2RenderReason.TR2RENDERREASON_NORMAL, this.cascadedShadowMap, this.updateContext.GetFrustum(), depthMap, gpuResourcePool, renderContext, renderer);
    }

    // Waiting: Tr2RaytracingManager (EveSpaceScene.cpp:2575-2606). Carbon's
    // `else if( m_rtManager && m_shadowQuality == SHADOW_RAYTRACED ... )`
    // branch goes here; it is the only caller of RenderVolumetricShadowMap
    // (cpp:2592), after the volumetrics renderer's own RenderShadows.

    const lightManager = Tr2LightManager.getInstance();

    if (lightManager
      && lightView !== null
      && lightView.GetShadowCastingLights().length > 0
      && this.shadowQualitySetting !== ShadowQuality.SHADOW_DISABLED
      && this.shadowQualitySetting !== ShadowQuality.SHADOW_RAYTRACED)
    {
      // PointLight/SpotLight shadow maps (cpp:2608-2626). The atlas creation may fail, so it is checked.
      GPU_REGION(renderContext, "PointLight/SpotLight Shadow Maps");
      const shadowMap = lightManager.GetShadowMapAtlas(gpuResourcePool);
      if (shadowMap.IsValid())
      {
        this.PrepareShadowMapForLights(renderContext, shadowMap.Get());
        const shadowCasters = this.componentRegistry.GetComponents(EveComponentType.ShadowCaster);
        const shadowCastingLights = lightView.GetShadowCastingLights();
        for (let i = 0; i < shadowCastingLights.length; i++)
        {
          this.RenderShadowMapForLight(renderContext, shadowCasters, lightView.GetLightData(shadowCastingLights[i]), shadowMap.Get());
        }
        this.FinishRenderingShadowMapForLights(renderContext);
        result.pointLightShadowDepth = shadowMap;
      }
      GPU_REGION_END(renderContext);
    }

    return result;
  }

  /**
   * Carbon EveSpaceScene::SetupCascadedShadows (cpp:648-841): splits the view
   * into cascades, finds each one's shadow casters, draws them with their
   * "Shadow" technique into the cascade's cell of the depth atlas, then
   * resolves the atlas against the scene depth into a screen-space shadow
   * factor.
   *
   * @adapted our own skip, not Carbon's: with a zero sun and no volumetrics or fog it returns the no-caster result.
   *   Carbon tests only the caster, volumetric and fog counts (cpp:648-664). Here a scene whose `currentSunColor`
   *   (Carbon m_currentSunColor) has red, green and blue all zero, and which holds no volumetric renderable and no
   *   froxel fog settings, draws no cascades: the casters' shadows would scale a zero sun, and nothing else reads the
   *   cascades. A volumetric or fog component keeps the full path, as those read the cascade result and the shadow
   *   map. Reflection views come through here too.
   *   Carbon reads the camera off Tr2Renderer's statics, which the
   *   render context holds here, and finds casters and gathers batches in
   *   parallel, which runs in order here.
   * @param {number} renderReason A `Tr2RenderReason`.
   * @param {Tr2ShadowMap} shadowMap The scene's cascaded shadow map.
   * @param {TriFrustum} viewFrustum The camera frustum.
   * @param {object} depthMap The scene depth.
   * @param {object} gpuResourcePool The driver's pool.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @param {object} renderer The renderer owning the blitter.
   * @returns {object} ShadowResources, as RenderShadows.
   * @carbon
   */
  SetupCascadedShadows(renderReason, shadowMap, viewFrustum, depthMap, gpuResourcePool, renderContext, renderer)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::SetupCascadedShadows");
    try
    {
      if (!this.componentRegistry) return EmptyShadowResources();

      const shadowCasters = this.componentRegistry.GetComponents(EveComponentType.ShadowCaster);
      const volumetricCount = this.componentRegistry.ComponentCount(EveComponentType.VolumetricRenderable);
      const fogCount = this.componentRegistry.ComponentCount(EveComponentType.FroxelFogSettings);

      if (shadowCasters.length + volumetricCount + fogCount === 0) return EmptyShadowResources();

      const sun = this.currentSunColor;
      if (volumetricCount + fogCount === 0 && sun[0] === 0 && sun[1] === 0 && sun[2] === 0) return EmptyShadowResources();

      shadowMap.UpdateSplitValues(Tr2Renderer.GetFrontClip(), Tr2Renderer.GetBackClip());

      const shadowMapSize = shadowMap.GetShadowMapSize();
      // trinity 25aac7a14 (EveSpaceScene.cpp:668 there): the cascades run over the map's split count.
      const splitCount = Math.min(shadowMap.GetShadowSplitCount(), CjsPerFrameLayouts.SHADOW_FRUSTUM_COUNT);

      // The frustum's left, right, top and bottom over the near plane, from the
      // projection (cpp:673-684); Carbon's _11, _22, _31 and _32 are 0, 5, 8, 9.
      const projection = Tr2Renderer.GetProjectionTransform();
      const rightMinusLeft = 2 / projection[0];
      const bottomMinusTop = 2 / -projection[5];
      const left = (projection[8] - 1) / 2 * rightMinusLeft;
      const top = (-projection[9] - 1) / 2 * bottomMinusTop;
      const right = rightMinusLeft + left;
      const bottom = bottomMinusTop + top;
      const sunDir = this.sunDirection;
      const cameraFrustums = this._cascadeCameraFrustums;
      const shadowFrustums = this._cascadeShadowFrustums;
      const splitSetups = this._cascadeSplitSetups;

      for (let splitIndex = 0; splitIndex < splitCount; ++splitIndex)
      {
        const splitSetup = shadowMap.SetupShadowSplit(splitIndex, Tr2Renderer.GetInverseViewTransform(), sunDir, viewFrustum.zNear, left, right, top, bottom);

        // The split's slice of the camera frustum, for half-space culling of
        // casters: a copy of the update context's frustum with its planes
        // replaced (cpp:694-697). The instanced mesh manager also reads its
        // view position and projection for instance pixel sizes.
        const cameraFrustum = cameraFrustums[splitIndex].Copy(this.updateContext.GetFrustum());
        // Carbon's Inverse returns its input when the determinant is zero
        // (Matrix.cpp:13-16), as it is for a split the near clip has passed;
        // gl-matrix returns null there.
        const viewProj = mat4.invert(cascadeViewProjScratch, splitSetup.invViewProj) ?? mat4.copy(cascadeViewProjScratch, splitSetup.invViewProj);

        cameraFrustum.ExtractFrustum(viewProj);
        TriShadowOrthoFrustum.create__AllFields(splitSetup.shadowFrustum, shadowMapSize, sunDir, shadowFrustums[splitIndex]);
        splitSetups[splitIndex] = splitSetup;
      }

      // Without the atlas there is nothing to draw into (cpp:704-708).
      const cascadedShadowDepth = shadowMap.PrepareShadowRendering(gpuResourcePool, renderContext);

      if (!cascadedShadowDepth.IsValid()) return EmptyShadowResources();

      const getBatchesZone = TelemetryZone.begin(TrinityTelemetryCategory(), "GetBatches");
      const allocator = renderContext.GetTriPoolAllocator();
      // Carbon's `float radius` out parameter, one for the whole gather.
      const radius = [ 0 ];

      for (let frustumIndex = 0; frustumIndex < splitCount; ++frustumIndex)
      {
        const batches = this._shadowBatches[frustumIndex];
        const shadowCasterInfo = this._cascadeCasterInfo[frustumIndex];
        let casterCount = 0;

        if (allocator) batches.SetTriPoolAllocator(allocator);

        for (let index = 0; index < shadowCasters.length; index++)
        {
          const caster = shadowCasters[index];

          if (caster.IsCastingShadow__ShadowFrustum(cameraFrustums[frustumIndex], shadowFrustums[frustumIndex], renderReason, radius))
          {
            const info = shadowCasterInfo[casterCount] ?? (shadowCasterInfo[casterCount] = { radius: 0, caster: null, perObjectData: null });
            info.radius = radius[0];
            info.caster = caster;
            casterCount++;
          }
        }

        for (let index = 0; index < casterCount; index++) shadowCasterInfo[index].perObjectData = shadowCasterInfo[index].caster.GetShadowPerObjectData(batches);
        for (let index = 0; index < casterCount; index++)
        {
          const info = shadowCasterInfo[index];
          info.caster.GetShadowBatches(batches, info.perObjectData, info.radius);
          // The records outlive the gather; they must not keep a caster alive.
          info.caster = null;
          info.perObjectData = null;
        }

        // Carbon cpp:775-779: the shared instanced meshes' casters for this split.
        this.instancedMeshManager.GetShadowBatches(cameraFrustums[frustumIndex], shadowFrustums[frustumIndex], this.updateContext.GetInvLodFactor(),
          this._cascadeBatchPairs[frustumIndex], renderReason);
        batches.Finalize();
      }
      TelemetryZone.end(getBatchesZone);

      GPU_REGION(renderContext, "Cascaded shadow maps");

      const esm = renderContext.GetEffectStateManager();
      const shaderTypeMask = renderContext.GetRenderContextAL().constructor.SHADER_TYPE_MASK;
      const perFrameVsMask = (1 << ShaderType.VERTEX_SHADER) | (shaderTypeMask & (
        (1 << ShaderType.COMPUTE_SHADER)
        | (1 << ShaderType.GEOMETRY_SHADER)
        | (1 << ShaderType.HULL_SHADER)
        | (1 << ShaderType.DOMAIN_SHADER)
      ));

      GPU_REGION(renderContext, "Cascade rendering");
      renderContext.SetRenderState(RenderState.RS_DEPTH_CLIP_ENABLE, 0);

      try
      {
        for (let splitIndex = 0; splitIndex < splitCount; ++splitIndex)
        {
          const batches = this._shadowBatches[splitIndex];

          if (batches.GetBatchCount() === 0)
          {
            batches.Clear();
            continue;
          }

          shadowMap.BeginShadowRendering(renderContext, splitIndex);

          // column_major for shaders: Carbon stores Transpose(lightViewProjection).
          this._shadowPerFrameVS.SetAndTranspose("ViewProjectionMat", splitSetups[splitIndex].lightViewProjection);

          const data = this._shadowPerFrameVS.GetData();

          Tr2RenderUtils.fillAndSetConstants(this._shadowPerFrameVSBuffer, data, data.byteLength, perFrameVsMask, PER_FRAME_VS, renderContext);

          const shadowRenderingZone = TelemetryZone.begin(TrinityTelemetryCategory(), "ShadowRendering");
          // The atlas is a forward-depth surface cleared to 1 (PrepareShadowRendering).
          esm.SetInvertedDepthTest(false);

          try
          {
            esm.ApplyStandardStates(RenderingMode.RM_OPAQUE);
            renderContext.RenderBatches(batches, "Shadow");
          }
          finally
          {
            esm.SetInvertedDepthTest(true);
          }
          TelemetryZone.end(shadowRenderingZone);

          batches.Clear();
        }

        shadowMap.EndShadowRendering(renderContext);
      }
      finally
      {
        renderContext.SetRenderState(RenderState.RS_DEPTH_CLIP_ENABLE, 1);
        GPU_REGION_END(renderContext);
      }

      this.PopulatePerFramePSData__ShadowMap(this._perFramePS, shadowMap, renderContext);
      this.ApplyPerFrameData(renderContext);

      this.SetupPlanetsAsShadowCaster__RenderContext(renderContext);

      const result = shadowMap.DrawToShadowMapResult(renderContext, gpuResourcePool, depthMap, cascadedShadowDepth.Get(), this.upscalingAmount, renderer);
      if (renderReason === Tr2RenderReason.TR2RENDERREASON_NORMAL
        && this.componentRegistry && this.volumetricsRenderer && volumetricCount > 0)
      {
        this.volumetricsRenderer.RenderShadows(this.componentRegistry, result.Get(), renderContext);
      }


      GPU_REGION_END(renderContext);
      return {
        shadowMap: result ?? new GpuResourceHandle(),
        cascadedShadowDepth,
        pointLightShadowMap: new GpuResourceHandle(),
        pointLightShadowDepth: new GpuResourceHandle()
      };
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon EveSpaceScene::RenderVolumetricShadowMap (cpp:2275-2291): for each
   * volumetric renderable, takes its shadow camera, and when it prepares its
   * cloud shadow map, draws the scene's shadow casters into it with
   * RenderIntoCloudShadowMap and publishes the map.
   *
   * Its only Carbon caller is RenderShadows' raytraced branch (cpp:2592),
   * which waits on Tr2RaytracingManager, so nothing calls it yet.
   *
   * @adapted the shadow camera is a plain record with
   *   ITr2VolumetricRenderable::ShadowInfo's fields (ITr2VolumetricRenderable.h:37-43),
   *   whose members start null where Carbon default-constructs them. The
   *   renderable assigns all four (EveChildCloud2.cpp:885-888), and allocating
   *   defaults it replaces would be per-frame garbage.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {void}
   * @carbon
   */
  RenderVolumetricShadowMap(renderContext)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::RenderVolumetricShadowMap");
    const shadowCasters = this.componentRegistry.GetComponents(EveComponentType.ShadowCaster);

    this.componentRegistry.ProcessComponents(EveComponentType.VolumetricRenderable, volumetric =>
    {
      const shadowInfo = { shadowFrustum: null, lightViewProj: null, aabbMax: null, shadowMapSize: 0 };

      volumetric.GetVolumetricShadowInfo(shadowInfo, this.sunDirection);

      if (volumetric.PrepareCloudShadowMap(renderContext))
      {
        this.RenderIntoCloudShadowMap(renderContext, shadowInfo, shadowCasters);
        volumetric.SetCloudShadowMapHandle();
      }
    });
    TelemetryZone.end(zone);
  }

  /**
   * Carbon: RenderIntoCloudShadowMap (Eve/EveSpaceScene.cpp:2293-2352 at 1bcd480b).
   * Draws the shadow casters between the camera and a cloud into the cloud's shadow
   * map, with their "Shadow" technique and the cloud's light view-projection.
   * The cloud's PrepareCloudShadowMap pushed the target, depth-stencil and
   * viewport this pops.
   *
   * @adapted Carbon reads the camera off Tr2Renderer's statics, which the
   *   render context holds here, as SetupCascadedShadows does; the aspect ratio
   *   is Tr2Renderer's `_22 / _11` of the projection (Tr2Renderer.cpp:80). The
   *   accumulator draws from the context's pool allocator, where Carbon gives
   *   it its own (cpp:245-250). Carbon fills a fresh PerFrameVSData of which it
   *   sets only ViewProjectionMat; ours reuses the cascades' record, which sets
   *   the same one field.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @param {object} cloudShadowInformation ITr2VolumetricRenderable::ShadowInfo:
   *   `{ shadowFrustum, lightViewProj, aabbMax, shadowMapSize }`.
   * @param {Array<IEveShadowCaster>} shadowCasters The registry's shadow casters.
   * @returns {void}
   * @carbon
   */
  RenderIntoCloudShadowMap(renderContext, cloudShadowInformation, shadowCasters)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::RenderIntoCloudShadowMap");
    const scratch = shadowPassScratch;

    // Get distance from camera to zFar (cpp:2297-2299).
    // Carbon quirk (CE-189), reproduced: aabbMax is the cloud's bound in LIGHT-VIEW
    // space (EveChildCloud2.cpp:875-888) while the view position is in world
    // space, so this distance mixes two frames.
    const dist = vec3.distance(Tr2Renderer.GetViewPosition(), cloudShadowInformation.aabbMax);

    // cpp:2301.
    mat4.perspectiveFovCarbon(scratch.cloudProjection, Tr2Renderer.GetFieldOfView(), Tr2Renderer.GetAspectRatio(), this.updateContext.GetFrustum().zNear, dist);

    // Carbon's Inverse returns its input when the determinant is zero
    // (Matrix.cpp:13-16); gl-matrix returns null there.
    if (!mat4.invert(scratch.cloudInverseProjection, scratch.cloudProjection)) mat4.copy(scratch.cloudInverseProjection, scratch.cloudProjection);

    // Carbon (row-vector): Inverse( projection ) * GetInverseViewTransform()
    // - the inverse projection applies first, so gl-matrix reverses the operands (cpp:2302).
    mat4.multiply(scratch.cloudInvViewProj, Tr2Renderer.GetInverseViewTransform(), scratch.cloudInverseProjection);

    if (!mat4.invert(scratch.cloudViewProj, scratch.cloudInvViewProj)) mat4.copy(scratch.cloudViewProj, scratch.cloudInvViewProj);

    // A default TriFrustum, of which only the planes are set (cpp:2305-2306).
    const frustum = new TriFrustum();

    frustum.ExtractFrustum(scratch.cloudViewProj);

    const batches = this._shadowBatches[0];
    const allocator = renderContext.GetTriPoolAllocator();

    if (allocator) batches.SetTriPoolAllocator(allocator);

    const shadowbatchesZone = TelemetryZone.begin(TrinityTelemetryCategory(), "get shadowbatches for volumetrics");
    const shadowFrustum = TriShadowOrthoFrustum.create__AllFields(cloudShadowInformation.shadowFrustum, cloudShadowInformation.shadowMapSize, this.sunDirection);

    const sizeInShadow = [ 0 ];

    for (let i = 0; i < shadowCasters.length; i++)
    {
      const caster = shadowCasters[i];
      // Carbon initializes the scalar per caster; reuse its JS output box.
      // The return value remains ignored (Eve/EveSpaceScene.cpp:2313-2316 at 1bcd480b).
      sizeInShadow[0] = 0;
      caster.IsCastingShadow__ShadowFrustum(frustum, shadowFrustum, Tr2RenderReason.TR2RENDERREASON_NORMAL, sizeInShadow);

      // special threshold check
      if (sizeInShadow[0] > 5)
      {
        const perObjData = caster.GetShadowPerObjectData(batches);

        caster.GetShadowBatches(batches, perObjData, sizeInShadow[0]);
      }
    }

    // The instanced meshes cull against the update context's frustum, not
    // the clipped one the casters were given (cpp:2322).
    // As Carbon has it: the instanced meshes take the update context's frustum (cpp:2322), the casters the cloud-clipped one (cpp:2314).
    this.instancedMeshManager.GetShadowBatches(this.updateContext.GetFrustum(), shadowFrustum, this.updateContext.GetInvLodFactor(),
      [ [ TriBatchType.TRIBATCHTYPE_OPAQUE, batches ] ]);
    TelemetryZone.end(shadowbatchesZone);

    batches.Finalize();

    // column_major for shaders: Carbon stores Transpose( lightViewProj ) (cpp:2327).
    this._shadowPerFrameVS.SetAndTranspose("ViewProjectionMat", cloudShadowInformation.lightViewProj);

    const data = this._shadowPerFrameVS.GetData();

    const shaderTypeMask = renderContext.GetRenderContextAL().constructor.SHADER_TYPE_MASK;
    // Carbon's perFrameVsMask (cpp:2329-2335): vertex, and every other non-pixel stage the backend has.
    const perFrameVsMask = (1 << ShaderType.VERTEX_SHADER) | (shaderTypeMask & (
      (1 << ShaderType.COMPUTE_SHADER)
      | (1 << ShaderType.GEOMETRY_SHADER)
      | (1 << ShaderType.HULL_SHADER)
      | (1 << ShaderType.DOMAIN_SHADER)
    ));

    Tr2RenderUtils.fillAndSetConstants(this._shadowPerFrameVSBuffer, data, data.byteLength, perFrameVsMask, PER_FRAME_VS, renderContext);

    const esm = renderContext.GetEffectStateManager();

    if (batches.GetBatchCount())
    {
      esm.SetInvertedDepthTest(false);

      try
      {
        esm.ApplyStandardStates(RenderingMode.RM_OPAQUE);
        renderContext.RenderBatches(batches, "Shadow");
      }
      finally
      {
        esm.SetInvertedDepthTest(true);
      }
    }

    batches.Clear();

    renderContext.SetReadOnlyDepth(false);

    esm.PopRenderTarget();
    esm.PopDepthStencilBuffer();
    esm.PopViewport();
    TelemetryZone.end(zone);
  }

  /**
   * Carbon EveSpaceScene::PrepareShadowMapForLights (cpp:2397-2410): binds
   * the light shadow atlas as the depth-stencil, with no colour target, and
   * clears it to 0 for the reversed-depth light projections.
   *
   * Carbon's empty `Tr2TextureAL()` is null here, as every other empty
   * target bind in this file. Carbon's CR only reports a failed clear, so the
   * result is ignored as in a release build.
   *
   * @implemented
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @param {object} shadowMap The light shadow atlas.
   * @returns {boolean} True, as Carbon's.
   * @carbon
   */
  PrepareShadowMapForLights(renderContext, shadowMap)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::PrepareShadowMapForLights");
    const esm = renderContext.GetEffectStateManager();

    // Using depth stencil as shadow map
    esm.PushRenderTarget__TextureAL(null);
    esm.PushDepthStencilBuffer__TextureAL(shadowMap);

    // we want a clean depth buffer for this
    renderContext.SetReadOnlyDepth(false);
    renderContext.Clear({ clearDepth: true, color: 0, depth: 0, stencil: 0 });

    TelemetryZone.end(zone);
    return true;
  }

  /**
   * Carbon: RenderShadowMapForSpotLight (Eve/EveSpaceScene.cpp:2412-2479 at 1bcd480b).
   * Draws the shadow casters seen by one light camera into its cell of the light
   * shadow atlas, with their "DynamicLightShadow" technique. Point lights
   * call it once per cube face.
   *
   * @adapted the accumulator draws from the context's pool allocator, where
   *   Carbon gives it its own (cpp:245-250). Carbon builds a temporary
   *   `TriShadowFrustum( shadowFrustum )` for every caster (cpp:2441 at 1bcd480b); each is
   *   a copy of the same frustum, so one built before the loop is the same
   *   value. The per-frame record is the cascades', as in
   *   RenderIntoCloudShadowMap.
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @param {Array<IEveShadowCaster>} shadowCasters The registry's shadow casters.
   * @param {number} shadowMapScale The cell's size in texels.
   * @param {number} shadowMapOffsetX The cell's left edge in texels.
   * @param {number} shadowMapOffsetY The cell's top edge in texels.
   * @param {vec3} lightPosition The light's world position.
   * @param {mat4} view The light camera's view.
   * @param {mat4} projection The light camera's reversed-depth projection.
   * @param {object} shadowMap The light shadow atlas.
   * @returns {void}
   * Carbon declaration: EveSpaceScene::RenderShadowMapForSpotLight (trinity/trinity/Eve/EveSpaceScene.h:681-690 at 1bcd480b).
   * @carbon
   */
  RenderShadowMapForSpotLight(renderContext, shadowCasters, shadowMapScale, shadowMapOffsetX, shadowMapOffsetY, lightPosition, view, projection, shadowMap)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::RenderShadowMapForSpotLight");
    const scratch = shadowPassScratch;
    const esm = renderContext.GetEffectStateManager();

    esm.PushViewport();
    esm.UpdateRenderTargetViewport(shadowMap.GetWidth(), shadowMap.GetHeight());
    esm.SetViewport({ width: shadowMapScale, height: shadowMapScale, x: shadowMapOffsetX, y: shadowMapOffsetY, minZ: 0, maxZ: 1 });

    // A 16 texel guard band inside the cell (cpp:2429-2431).
    const margin = 16;
    const marginScale = 1 - (margin / shadowMapScale);

    vec3.set(scratch.spotMarginScale, marginScale, marginScale, 1);
    mat4.fromScaling(scratch.spotMarginMatrix, scratch.spotMarginScale);

    // Carbon (row-vector): view * projection * marginMatrix - view first,
    // then projection, then the margin; gl-matrix reverses each pair (cpp:2432).
    mat4.multiply(scratch.spotViewProj, projection, view);
    mat4.multiply(scratch.spotViewProj, scratch.spotMarginMatrix, scratch.spotViewProj);

    const shadowFrustum = new TriFrustum();

    shadowFrustum.DeriveFrustum(view, lightPosition, projection, esm.GetViewport());

    const batches = this._shadowBatches[0];
    const allocator = renderContext.GetTriPoolAllocator();

    if (allocator) batches.SetTriPoolAllocator(allocator);

    const shadowbatchesZone = TelemetryZone.begin(TrinityTelemetryCategory(), "get shadowbatches for light");
    const casterShadowFrustum = TriShadowFrustum.create__Shadow(shadowFrustum);

    const sizeInShadow = [ 0 ];

    for (let i = 0; i < shadowCasters.length; i++)
    {
      const caster = shadowCasters[i];
      // Carbon initializes the scalar per caster; reuse its JS output box.
      // The return value remains ignored (Eve/EveSpaceScene.cpp:2440-2443 at 1bcd480b).
      sizeInShadow[0] = 0;
      caster.IsCastingShadow__ShadowFrustum(this.updateContext.GetFrustum(), casterShadowFrustum, Tr2RenderReason.TR2RENDERREASON_NORMAL, sizeInShadow);

      // special threshold check
      if (sizeInShadow[0] > 5)
      {
        const perObjData = caster.GetShadowPerObjectData(batches);

        caster.GetShadowBatches(batches, perObjData, Math.min(shadowMapScale, sizeInShadow[0]));
      }
    }

    this.instancedMeshManager.GetShadowBatches(this.updateContext.GetFrustum(), TriShadowFrustum.create__Shadow(shadowFrustum), this.updateContext.GetInvLodFactor(),
      [ [ TriBatchType.TRIBATCHTYPE_OPAQUE, batches ] ]);
    TelemetryZone.end(shadowbatchesZone);

    batches.Finalize();

    // column_major for shaders: Carbon stores Transpose( viewProj ) (cpp:2455).
    this._shadowPerFrameVS.SetAndTranspose("ViewProjectionMat", scratch.spotViewProj);

    const data = this._shadowPerFrameVS.GetData();

    const shaderTypeMask = renderContext.GetRenderContextAL().constructor.SHADER_TYPE_MASK;
    // Carbon's perFrameVsMask (cpp:2457-2463): vertex, and every other non-pixel stage the backend has.
    const perFrameVsMask = (1 << ShaderType.VERTEX_SHADER) | (shaderTypeMask & (
      (1 << ShaderType.COMPUTE_SHADER)
      | (1 << ShaderType.GEOMETRY_SHADER)
      | (1 << ShaderType.HULL_SHADER)
      | (1 << ShaderType.DOMAIN_SHADER)
    ));

    Tr2RenderUtils.fillAndSetConstants(this._shadowPerFrameVSBuffer, data, data.byteLength, perFrameVsMask, PER_FRAME_VS, renderContext);

    if (batches.GetBatchCount())
    {
      if (!esm.IsDepthTestInverted())
      {
        esm.SetInvertedDepthTest(true);

        // Carbon quirk (CE-188), reproduced: the ON_BLOCK_EXIT restore belongs to
        // this inner block (cpp:2467-2471), so it runs here, before the
        // draw; the casters draw with the depth test as it was found.
        esm.SetInvertedDepthTest(false);
      }

      esm.ApplyStandardStates(RenderingMode.RM_OPAQUE);
      renderContext.RenderBatches(batches, "DynamicLightShadow");
    }

    batches.Clear();
    esm.PopViewport();
    TelemetryZone.end(zone);
  }

  /**
   * Carbon EveSpaceScene::RenderShadowMapForLight (cpp:2481-2525): one
   * shadow-casting light's cells of the atlas. A point light (innerAngle at
   * most 0) draws six 90 degree cube faces into a 3x2 block of cells; a spot
   * light draws one cell with GetLightMatrices' camera.
   *
   * The light is one of Tr2LightManager.GetLightData()'s records, which
   * carries Carbon's PerLightData fields. The 10-bit cell fields are unpacked
   * by the light manager's GetUnpackedShadowMapData.
   *
   * @implemented
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @param {Array<IEveShadowCaster>} shadowCasters The registry's shadow casters.
   * @param {object} lightData The light's record.
   * @param {object} shadowMap The light shadow atlas.
   * @returns {void}
   * @carbon
   */
  RenderShadowMapForLight(renderContext, shadowCasters, lightData, shadowMap)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveSpaceScene::RenderShadowMapForLight");
    const scratch = shadowPassScratch;
    const lightManager = Tr2LightManager.getInstance();

    if (lightData.innerAngle <= 0)
    {
      // pointlight
      const fov = 90 / 360 * TRI_2PI;

      // we flip near and far plane for reverse z
      mat4.perspectiveZO(scratch.lightProjection, fov, 1, lightData.radius, lightData.radius / 1000);

      for (let y = 0; y < 2; y++)
      {
        for (let x = 0; x < 3; x++)
        {
          const direction = POINT_LIGHT_DIRECTIONS[x + y * 3];

          vec3.set(scratch.lightUp, direction[2], direction[0], direction[1]);
          vec3.subtract(scratch.lightAt, lightData.position, direction);
          mat4.lookAtCarbon(scratch.lightView, lightData.position, scratch.lightAt, scratch.lightUp);

          const cell = lightManager.GetUnpackedShadowMapData(lightData, scratch.lightCell);
          const shadowMapOffsetX = cell.shadowMapOffsetX + x * cell.shadowMapScale;
          const shadowMapOffsetY = cell.shadowMapOffsetY + y * cell.shadowMapScale;

          this.RenderShadowMapForSpotLight(renderContext, shadowCasters, cell.shadowMapScale, shadowMapOffsetX, shadowMapOffsetY,
            lightData.position, scratch.lightView, scratch.lightProjection, shadowMap);
        }
      }
    }
    else
    {
      // spotlight
      const matrices = this.GetLightMatrices(lightData, scratch.lightMatrices);
      const cell = lightManager.GetUnpackedShadowMapData(lightData, scratch.lightCell);

      this.RenderShadowMapForSpotLight(renderContext, shadowCasters, cell.shadowMapScale, cell.shadowMapOffsetX, cell.shadowMapOffsetY,
        lightData.position, matrices.view, matrices.projection, shadowMap);
    }
    TelemetryZone.end(zone);
  }

  /**
   * Carbon EveSpaceScene::FinishRenderingShadowMapForLights (cpp:2527-2534):
   * unbinds the atlas PrepareShadowMapForLights bound and rebinds the scene's
   * per-frame data, which the light passes replaced.
   *
   * @implemented
   * @param {Tr2RenderContext} renderContext The frame's context.
   * @returns {void}
   * @carbon
   */
  FinishRenderingShadowMapForLights(renderContext)
  {
    const esm = renderContext.GetEffectStateManager();

    renderContext.SetReadOnlyDepth(true);

    esm.PopRenderTarget();
    esm.PopDepthStencilBuffer();
    this.ApplyPerFrameData(renderContext);
  }

  /**
   * Carbon EveSpaceScene::GetLightMatrices (cpp:4138-4156): a spot light's
   * camera, a reversed-depth perspective whose near plane is the light's
   * radius and far plane a thousandth of it, looking along the light's
   * direction.
   *
   * @adapted Carbon's two output references become one record, filled and
   *   returned, as a C++ output pointer becomes the return value here.
   * @param {object} lightData The light's record.
   * @param {{projection: mat4, view: mat4}} out Receives the matrices.
   * @returns {{projection: mat4, view: mat4}} out
   * @carbon
   */
  GetLightMatrices(lightData, out)
  {
    // we flip near and far plane for reverse z
    const zn = lightData.radius;
    const zf = lightData.radius / 1000;
    const aspect = 1;
    const d = lightData.projectionPlaneDistance;
    const projection = mat4.identity(out.projection);

    // Carbon m[r][c] is flat r * 4 + c on the shared layout.
    projection[0] = d / aspect;
    projection[5] = d;
    projection[10] = zf / (zn - zf);
    projection[11] = -1;
    projection[14] = (zf * zn) / (zn - zf);
    projection[15] = 0;

    const up = Math.abs(lightData.direction[1]) < 0.7 ? LIGHT_UP_Y : LIGHT_UP_X;

    vec3.subtract(lightMatricesAtScratch, lightData.position, lightData.direction);
    mat4.lookAtCarbon(out.view, lightData.position, lightMatricesAtScratch, up);

    return out;
  }

  /**
   * Carbon scene fog/cloud ordering (EveSpaceScene.cpp:2354-2395).
   *
   * @adapted context transforms replace the renderer's pending view statics;
   *   returned pool handles require explicit release by the caller.
   * @carbon
   * @param {*} depthMap The scene depth; an invalid one returns empty textures.
   * @param {Tr2LightManagerView|null} lightView The view's lights the fog is lit by, or null for none.
   * @param {Tr2GpuResourcePool} gpuResourcePool The pool the textures come from.
   * @param {Tr2RenderContext} renderContext The render context.
   * @returns {Array} The fog and cloud textures, in that order; the empty path returns them reversed, as Carbon does.
   */
  RenderVolumetrics(depthMap, lightView, gpuResourcePool, renderContext)
  {
    if (!this.componentRegistry || !this.volumetricsRenderer || !depthMap.IsValid())
    {
      // Native bug: cpp:2358 reverses the ordinary (fog, clouds) tuple.
      return [Tr2VolumetricsRenderer.getEmptyVolumetricTexture(gpuResourcePool),
        Tr2VolumetricsRenderer.getEmptyFogTexture(gpuResourcePool)];
    }
    const fog = this.volumetricsRenderer.RenderFog(renderContext, gpuResourcePool,
      depthMap.GetWidth(), depthMap.GetHeight(), this.cascadedShadowMap, null,
      this.shadowQualitySetting, this.sunDirection, this.currentSunColor,
      this.updateContext.GetOrigin(), this.updateContext.GetOriginShift(),
      Tr2Renderer.GetViewTransform(), Tr2Renderer.GetReversedDepthProjectionTransform(volumetricsProjectionScratch),
      this.viewLast, this.projectionLast, lightView);
    try
    {
      const clouds = this.volumetricsRenderer.RenderVolumetrics(this.componentRegistry,
        this.updateContext.GetFrustum(), depthMap, fog.Get(), this.sunDirection,
        this._perFramePS.Get("VolumetricSlices"),
        this.shadowQualitySetting === ShadowQuality.SHADOW_RAYTRACED && this._enableShadows,
        gpuResourcePool, renderContext);
      return [fog, clouds];
    }
    catch (error)
    {
      gpuResourcePool.Free(fog);
      throw error;
    }
  }

  /**
   * Carbon EveSpaceScene::PopulateAndApplyPerFrameData: fills both per-frame
   * blocks and binds them. The render driver runs it before the GPU particle
   * update, whose kernels read the per-frame data.
   *
   * @implemented
   * @param {Tr2RenderContext} renderContext The context to bind on.
   * @returns {void}
   * @carbon
   */
  PopulateAndApplyPerFrameData(renderContext)
  {
    this.PopulatePerFramePSData(this._perFramePS, renderContext);
    this.PopulatePerFrameVSData(this._perFrameVS, renderContext);
    this.ApplyPerFrameData(renderContext);
  }

  /**
   * Carbon EveSpaceScene::ApplyUpscalingToPerFrameData (cpp:843-856): after the upscale, both per-frame blocks'
   * TargetResolution and ViewportSize become the display size, and both blocks are uploaded and bound again.
   *
   * @implemented
   * @param {number} width The display width.
   * @param {number} height The display height.
   * @param {Tr2RenderContext} renderContext The context to bind on.
   * @returns {void}
   * @carbon
   */
  ApplyUpscalingToPerFrameData(width, height, renderContext)
  {
    PER_FRAME_VEC2[0] = width;
    PER_FRAME_VEC2[1] = height;
    this._perFrameVS.Set("TargetResolution", PER_FRAME_VEC2);
    this._perFrameVS.Set("ViewportSize", PER_FRAME_VEC2);
    this._perFramePS.Set("TargetResolution", PER_FRAME_VEC2);
    this._perFramePS.Set("ViewportSize", PER_FRAME_VEC2);
    this.ApplyPerFrameData(renderContext);
  }

  /**
   * Carbon EveSpaceScene::ApplyPerFrameData (cpp:858-868): uploads and binds
   * both per-frame blocks. The VERTEX block is bound for every non-pixel
   * stage the backend has - vertex always, compute, geometry, hull and domain
   * where SHADER_TYPE_EXISTS - because compute passes read it too: dynamic
   * exposure's measure pass reads Time (register 45.x) to advance its
   * adaptation, and with the block bound for vertex only it read zero and
   * exposure never left its initial 0.
   *
   * The buffers are by-value members, sized by FillAndSetConstants as
   * Carbon's are.
   *
   * @implemented
   * @param {Tr2RenderContext} renderContext The context to bind on.
   * @returns {void}
   * @carbon
   */
  ApplyPerFrameData(renderContext)
  {
    this._FillAndSetPerFrameConstants(this._perFrameVS, this._perFramePS, renderContext);
  }

  /**
   * Fills and binds the per-frame VS and PS constant buffers from the given
   * records: ApplyPerFrameData's body (cpp:858-868), shared with
   * SetupTransformsForPicking's local records (cpp:3801-3808).
   *
   * @param {RawData} perFrameVS The per-frame vertex-shader record.
   * @param {RawData} perFramePS The per-frame pixel-shader record.
   * @param {Tr2RenderContext} renderContext The render context the buffers are bound on.
   */
  _FillAndSetPerFrameConstants(perFrameVS, perFramePS, renderContext)
  {
    const shaderTypeMask = renderContext.GetRenderContextAL().constructor.SHADER_TYPE_MASK;
    const perFrameVsMask = (1 << ShaderType.VERTEX_SHADER) | (shaderTypeMask & (
      (1 << ShaderType.COMPUTE_SHADER)
      | (1 << ShaderType.GEOMETRY_SHADER)
      | (1 << ShaderType.HULL_SHADER)
      | (1 << ShaderType.DOMAIN_SHADER)
    ));

    const vs = perFrameVS.GetData();
    const ps = perFramePS.GetData();

    Tr2RenderUtils.fillAndSetConstants(this._perFrameVSBuffer, vs, vs.byteLength, perFrameVsMask, PER_FRAME_VS, renderContext);
    Tr2RenderUtils.fillAndSetConstants(this._perFramePSBuffer, ps, ps.byteLength, 1 << ShaderType.PIXEL_SHADER, PER_FRAME_PS, renderContext);
  }

  /**
   * Fills the per-frame VERTEX constants (Carbon
   * EveSpaceScene::PopulatePerFrameVSData, cpp:3003-3056).
   *
   * Carbon reads the camera off `Tr2Renderer` statics and the render-target /
   * viewport sizes off `renderContext.m_esm`; here those are read through
   * _EngineFrameState from the render context. Everything the scene itself
   * owns - sun, fog, env-map rotation, the previous frame's view/projection -
   * is read from the scene, as Carbon does.
   *
   * Matrices are stored TRANSPOSED because the shaders are column_major, with
   * one deliberate exception Carbon calls out at cpp:3011-3012: the value wanted
   * for `ViewInverseTransposeMat` is already a transpose, so transposing it again
   * cancels and the inverse view is copied in as-is.
   *
   * Carbon's PopulatePerFrameVSData( data, renderContext ) (cpp:3003).
   *
   * @adapted Tr2Renderer view statics and the ESM's render-target/viewport sizes are read
   *   through _EngineFrameState.
   * @param {Object} data - the per-frame VS record to fill (Carbon m_perFrameVS,
   *   or a local one as the shadow pass uses, cpp:803-812)
   * @param {Object} renderContext - the frame's Tr2RenderContext
   * @returns {Object} data
   * @carbon
   */
  PopulatePerFrameVSData(data, renderContext)
  {
    const out = data;
    const frame = this._EngineFrameState(renderContext);
    const view = Tr2Renderer.GetViewTransform();
    // Carbon's frame is reverse-Z: the shaders get the REVERSED-depth
    // projection (cpp:3007), matching the inverted depth test and the clear to
    // 0 the driver sets. The forward one here put depth the other way round.
    const projection = Tr2Renderer.GetReversedDepthProjectionTransform(perFrameVSProjectionScratch);

    // column_major for shaders
    out.SetAndTranspose("ViewMat", view);
    out.SetAndTranspose("ProjectionMat", projection);

    // Carbon `view * proj` (row-vector); gl-matrix swaps the operands.
    mat4.multiply(perFrameMatrixScratch, projection, view);
    out.SetAndTranspose("ViewProjectionMat", perFrameMatrixScratch);

    // "need the transposed, but shader also needs column_major, so it is
    // transpose(transpose(m)) == m" (cpp:3011-3012): a plain copy.
    out.SetWithoutTransposing("ViewInverseTransposeMat", Tr2Renderer.GetInverseViewTransform());

    // Carbon `m_projectionLast * m_jitterMatrix` then `m_viewLast * that`.
    mat4.multiply(perFrameLastProjectionScratch, this.jitterMatrix, this.projectionLast);
    out.SetAndTranspose("ProjLast", perFrameLastProjectionScratch);
    out.SetAndTranspose("ViewLast", this.viewLast);
    mat4.multiply(perFrameMatrixScratch, perFrameLastProjectionScratch, this.viewLast);
    out.SetAndTranspose("ViewProjectionLast", perFrameMatrixScratch);

    // Each scene has a nebula, and that can be rotated and inverted by scaling.
    mat4.fromQuat(perFrameMatrixScratch, this.envMapRotation);
    out.SetAndTranspose("EnvMapRotationMat", perFrameMatrixScratch);

    this._FillSunData(out);

    PER_FRAME_VEC2[0] = frame.renderTargetWidth ?? 0;
    PER_FRAME_VEC2[1] = frame.renderTargetHeight ?? 0;
    out.Set("TargetResolution", PER_FRAME_VEC2);

    this._FillFovXY(out, frame);

    // Guarded so a zero-width fog band cannot divide by zero (cpp:3037-3042).
    let distance = this.fogEnd - this.fogStart;
    if (Math.abs(distance) < 1e-5)
    {
      distance = 1e-5;
    }
    out.Set("FogFactors", vec3.set(PER_FRAME_VEC3, this.fogEnd / distance, 1 / distance, this.fogMax));

    // Derived from SetupViewport in Tr2Renderer.cpp (cpp:3044-3050).
    const deviceViewport = frame.deviceViewport;
    const viewport = renderContext.GetViewport();
    out.Set("ViewportAdjustment", vec4.set(PER_FRAME_VEC4,
      viewport.x < 0 ? -1 : 1,
      viewport.y + viewport.height > frame.renderTargetHeight ? -1 : 1,
      deviceViewport.width / viewport.width,
      deviceViewport.height / viewport.height
    ));
    out.Set("Time", frame.animationTime);
    out.Set("Upscaling", this.upscalingAmount);

    PER_FRAME_VEC2[0] = deviceViewport.width;
    PER_FRAME_VEC2[1] = deviceViewport.height;
    out.Set("ViewportSize", PER_FRAME_VEC2);

    return out;
  }

  /**
   * Carbon's EveSpaceScene::BeginRender( enableDistortion, renderContext )
   * (cpp:1361-1477 at trinity 2387352d) - PARTIAL: only its tail is here (cpp:1468-1477 at trinity 2387352d): the
   * lensflares' pre-render update against this frame's frustum, then the
   * per-frame PS and VS fills and ApplyPerFrameData. Carbon populates after the
   * gather because the blended sun colour is only current once lights have been
   * gathered. The earlier part of Carbon's body (display gate, SH lighting,
   * data textures, jitter, the lighting-override blend, fog settings, managed
   * rendering, light manager, gather, raytraced shadows, UpdateVariableStore,
   * light gather) still runs in EveSpaceSceneRenderDriver._RenderMainPass.
   *
   * @adapted Only the tail of Carbon's BeginRender has moved here; the rest is still in the
   *   render driver.
   * @param {boolean} _enableDistortion - Carbon's gather flag; the gather is
   *   not in this part yet
   * @param {Object} renderContext - the frame's Tr2RenderContext
   * @returns {void}
   */
  BeginRender(_enableDistortion, renderContext)
  {
    if (!this.display) return;

    // The current visualizer's effect, created on first use (cpp:1437-1442).
    if (this.visualizeMethod !== EveVisualizeMethod.VM_NONE)
    {
      const visualizerEffect = this._visualizerEffects[this.visualizeMethod];
      if (!visualizerEffect.effect)
      {
        visualizerEffect.effect = new Tr2Effect();
        visualizerEffect.effect.SetEffectPathName(VISUALIZER_EFFECT_PATH[this.visualizeMethod]);
      }
    }

    // Carbon opens BeginRender's managed-rendering span here (cpp:1415-1416);
    // RenderBackgroundPass closes it (cpp:1989).
    const esm = renderContext.GetEffectStateManager();
    esm.BeginManagedRendering();
    esm.ApplyStandardStates(RenderingMode.RM_OPAQUE);

    for (let i = 0; i < this.lensflares.length; i++)
    {
      const lensflare = this.lensflares[i];
      lensflare.PrepareRender(this.updateContext.GetFrustum());
    }

    this.PopulatePerFramePSData(this._perFramePS, renderContext);
    this.PopulatePerFrameVSData(this._perFrameVS, renderContext);
    this.ApplyPerFrameData(renderContext);
  }

  /**
   * Carbon's PopulatePerFramePSData( data, renderContext ) (cpp:3058): fills
   * data with the scene's own cascaded shadow map.
   *
   * @implemented
   * @param {Object} data - the per-frame PS record to fill (Carbon m_perFramePS)
   * @param {Object} renderContext - the frame's Tr2RenderContext
   * @returns {Object} data
   * @carbon
   */
  PopulatePerFramePSData(data, renderContext)
  {
    return this.PopulatePerFramePSData__ShadowMap(data, this.cascadedShadowMap, renderContext);
  }

  /**
   * Carbon's PopulatePerFramePSData( data, shadowMap, renderContext )
   * (cpp:3063-3174), named by its extra shadowMap parameter: fills the
   * per-frame PIXEL constants.
   *
   * The cascaded-shadow block (ShadowMapValues / CascadeRanges /
   * ShadowMatrixVal / SplitInfo) is filled only when a shadow map is passed,
   * exactly as Carbon's `if( shadowMap )` gate does; without one the record
   * leaves the persistent cascade bytes untouched. `ShadowCameraRange` remains
   * disabled, so stale cascade bytes are not consumed until a map is supplied
   * again.
   *
   * @adapted Tr2Renderer statics, the ESM viewport, Tr2LightManager's atlas settings and the
   *   upscaler's mip bias are read through _EngineFrameState.
   * @param {Object} data - the per-frame PS record to fill
   * @param {Tr2ShadowMap|null} shadowMap - null disables cascade packing
   * @param {Object} renderContext - the frame's Tr2RenderContext
   * @returns {Object} data
   * @carbon
   */
  PopulatePerFramePSData__ShadowMap(data, shadowMap, renderContext)
  {
    const out = data;
    const frame = this._EngineFrameState(renderContext);
    // The reversed-depth projection, as the vertex fill (cpp:3128).
    const projection = Tr2Renderer.GetReversedDepthProjectionTransform(perFramePSProjectionScratch);

    out.SetAndTranspose("ViewMat", Tr2Renderer.GetViewTransform());

    // transpose(transpose(m)) == m, as in the vertex fill (cpp:3067-3068): a plain copy.
    out.SetWithoutTransposing("ViewInverseTransposeMat", Tr2Renderer.GetInverseViewTransform());

    mat4.fromQuat(perFrameMatrixScratch, this.envMapRotation);
    out.SetAndTranspose("EnvMapRotationMat", perFrameMatrixScratch);

    this._FillSunData(out);

    // The pixel fill alone overrides the sun's alpha with the roughness
    // (cpp:3075) - the vertex fill leaves the blended colour's own alpha.
    out.Set("Sun.DiffuseColor", vec4.set(PER_FRAME_VEC4,
      this.currentSunColor[0],
      this.currentSunColor[1],
      this.currentSunColor[2],
      this.defaultDiffuseRoughness
    ));

    out.Set("AmbientColor", vec3.set(PER_FRAME_VEC3, this.ambientColor[0], this.ambientColor[1], this.ambientColor[2]));
    out.Set("ReflectionIntensity", this.currentReflectionIntensity);
    out.Set("FogColor", vec4.set(PER_FRAME_VEC4, this.fogColor[0], this.fogColor[1], this.fogColor[2], this.fogMax));

    out.Set("GammaBrightness", frame.gammaBrightness ?? 0);

    PER_FRAME_VEC2[0] = frame.renderTargetWidth ?? 0;
    PER_FRAME_VEC2[1] = frame.renderTargetHeight ?? 0;
    out.Set("TargetResolution", PER_FRAME_VEC2);

    this._FillFovXY(out, frame);

    out.Set("ShadowCameraRange", SHADOW_CAMERA_RANGE);

    const viewport = renderContext.GetViewport();
    const device = frame.deviceViewport ?? viewport;

    PER_FRAME_VEC2[0] = viewport ? viewport.x : 0;
    PER_FRAME_VEC2[1] = viewport ? viewport.y : 0;
    out.Set("ViewportOffset", PER_FRAME_VEC2);
    PER_FRAME_VEC2[0] = device ? device.width : 0;
    PER_FRAME_VEC2[1] = device ? device.height : 0;
    out.Set("ViewportSize", PER_FRAME_VEC2);

    out.Set("Time", frame.animationTime ?? 0);

    out.Set("FrameIndex", frame.frameIndex ?? 0);
    // Carbon: LengthSq( m_jitterMatrix.GetTranslation() ) > 0 (cpp:3106).
    const jitter = this.jitterMatrix;
    out.Set("Jittering", jitter[12] * jitter[12] + jitter[13] * jitter[13] + jitter[14] * jitter[14] > 0 ? 1 : 0);

    // Carbon stores 1 << m_shadowQuality, not the enum value.
    out.Set("ShadowQuality", 1 << this.shadowQualitySetting);

    out.Set("InverseShadowMapAtlasSize", frame.inverseShadowMapAtlasSize ?? 0);
    out.Set("ShadowMapAtlasEntryMinSizeLog2", frame.shadowMapAtlasEntryMinSizeLog2 ?? 0);

    out.Set("ShadowMapSettings", SHADOW_MAP_SETTINGS);
    out.Set("ShadowLightness", 0);
    out.Set("DepthMapSampleCount", 1); // legacy

    // The reversed-depth projection's _43/_33, which the shader uses to turn a
    // depth sample back into a view-space distance (cpp:3128-3130).
    PER_FRAME_VEC2[0] = projection[14];
    PER_FRAME_VEC2[1] = projection[10];
    out.Set("ProjectionToView", PER_FRAME_VEC2);

    // Both from the view's camera, which SetCamera stored (cpp:3132-3133).
    out.Set("SceneMipLodBias", this.mipLodBias);
    out.Set("Upscaling", this.upscalingAmount);

    if (shadowMap)
    {
      this._FillShadowCascades(out, shadowMap, renderContext);
    }

    // Carbon writes Inverse(Transpose(P)). RawData supplies that terminal
    // transpose, so derive only the logical inverse here.
    mat4.invert(perFrameMatrixScratch, projection);
    out.SetAndTranspose("ProjectionInverseMat", perFrameMatrixScratch);

    out.Set("Debug", this.perFrameDebug);

    out.Set("VolumetricSlices", VOLUMETRIC_SLICES);

    this.volumetricsRenderer.PopulatePerFrameData(out);

    return out;
  }

  /**
   * The SunData block both fills share (cpp:3023-3027 / 3073-3077). The
   * direction is normalized AND negated: shaders work with the direction TO
   * the light, not the direction it travels.
   *
   * @param {RawData} out The record that receives the sun direction and colour.
   */
  _FillSunData(out)
  {
    vec3.normalize(sunDirectionScratch, this.sunDirection);
    out.Set("Sun.DirWorld", vec3.set(PER_FRAME_VEC3, -sunDirectionScratch[0], -sunDirectionScratch[1], -sunDirectionScratch[2]));
    out.Set("Sun.DiffuseColor", this.currentSunColor);
  }

  /**
   * FOV both ways - width in x, height in y (cpp:3034-3035 / 3091-3092).
   * Carbon recovers it from the NON reversed-depth projection, so a driver
   * that reverses depth must pass the original in `frame.projectionTransform`.
   *
   * @param {RawData} out The record that receives FovXY.
   * @param {object} frame Supplies projectionTransform and aspectRatio.
   */
  _FillFovXY(out, frame)
  {
    const source = frame.projectionTransform;
    const fovY = source ? EveCamera.CalculateFovFromProjection(source) : 0;

    PER_FRAME_VEC2[0] = fovY * (frame.aspectRatio ?? 1);
    PER_FRAME_VEC2[1] = fovY;
    out.Set("FovXY", PER_FRAME_VEC2);
  }

  /**
   * The cascaded-shadow block (cpp:3135-3162). Each cascade's shadow matrix is
   * rebased into the current view, flipped in y, remapped from (-1,+1) to
   * (0,1), then scaled and offset into its cell of the 8x2 atlas.
   *
   * @param {RawData} out The record that receives the cascade values and matrices.
   * @param {Tr2ShadowMap} shadowMap The cascaded shadow map.
   * @param {Tr2RenderContext} renderContext The render context; unused by the body.
   */
  _FillShadowCascades(out, shadowMap, renderContext)
  {
    const split = shadowMap.GetPerSplitData();

    for (let index = 0; index < 4; index++)
    {
      out.SetIndex("ShadowMapValues", index, split.ShadowMapValues[index]);
    }

    for (let index = 0; index < 16; index++)
    {
      out.SetIndex("CascadeRanges", index, split.CascadeRanges[index]);
    }

    const inverseView = Tr2Renderer.GetInverseViewTransform();
    const cellsX = 8;
    const cellsY = 2;

    for (let index = 0; index < CjsPerFrameLayouts.SHADOW_FRUSTUM_COUNT; index++)
    {
      const stored = split.ShadowMatrixVal[index];

      // Carbon stores Transpose(LVP), then computes inverseView * LVP. The JS
      // producer keeps logical LVP, so gl-matrix reverses only that product.
      mat4.multiply(perFrameMatrixScratch, stored, inverseView);

      // Flip y and change the range from (-1, +1) to (0, 1).
      mat4.multiply(perFrameMatrixScratch, SHADOW_CLIP_TO_UV, perFrameMatrixScratch);

      // Then into this cascade's cell of the 8x2 atlas.
      mat4.identity(perFrameLastProjectionScratch);
      mat4.translate(perFrameLastProjectionScratch, perFrameLastProjectionScratch, [
        (index % cellsX) / cellsX,
        Math.floor(index / cellsX) / cellsY,
        0
      ]);
      mat4.scale(perFrameLastProjectionScratch, perFrameLastProjectionScratch, [
        1 / cellsX,
        1 / cellsY,
        1
      ]);
      mat4.multiply(perFrameMatrixScratch, perFrameLastProjectionScratch, perFrameMatrixScratch);

      out.SetAndTransposeIndex("ShadowMatrixVal", index, perFrameMatrixScratch);
    }

    out.Set("SplitInfo", split.SplitInfo);
  }

  /**
   * Carbon EveSpaceScene::OnListModified (cpp:3388-3472): the scene's lists
   * register what enters them and unregister what leaves. An inserted object
   * joins the SH lighting manager as a secondary light source and the quad
   * renderer, and an entity in objects, backgroundObjects or planets joins the
   * component registry; a removed one leaves the manager (its SH lighting
   * cleared) and the registry; unloading a list does the same for all of it.
   * The EveEntity casts are Carbon's BlueCastPtr, a silent
   * BeClasses.QueryThisInterface; the other casts use BeClasses.DynamicCast.
   *
   * The subscribed BlueList raises these events from Append/Remove;
   * a plain array push raises none, and ReregisterEntities joins such late
   * objects instead.
   *
   * @implemented
   * @param {number} event A BLUELISTEVENT value.
   * @param {number} _key Index of the change.
   * @param {number} _key2 Second index (swap/move).
   * @param {object|null} value The inserted or removed item.
   * @param {Array} list The list that changed.
   * Carbon declaration: EveSpaceScene::OnListModified (trinity/trinity/Eve/EveSpaceScene.h:172).
   * @carbon
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = null)
  {
    const entityList = list === this.objects || list === this.backgroundObjects || list === this.planets;
    switch (event & BLUELISTEVENT.BELIST_EVENTMASK)
    {
      case BLUELISTEVENT.BELIST_UNLOADSTART:
        if (this._shLightingManager)
        {
          for (const item of list) this._LeaveShLighting(item);
        }
        if (entityList)
        {
          for (const item of list)
          {
            const entity = BeClasses.QueryThisInterface(item, EveEntity, item.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
            if (entity) entity.UnRegister(this.componentRegistry);
          }
        }
        break;
      case BLUELISTEVENT.BELIST_INSERTED:
      {
        if (this._shLightingManager) this._JoinShLighting(value);
        const spaceObject = BeClasses.DynamicCast(value, IEveSpaceObject2);
        if (spaceObject) spaceObject.RegisterWithQuadRenderer(Tr2QuadRenderer.Instance());
        if (entityList)
        {
          const entity = BeClasses.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
          if (entity) entity.Register(this.componentRegistry);
        }
        break;
      }
      case BLUELISTEVENT.BELIST_REMOVED:
        if (this._shLightingManager) this._LeaveShLighting(value);
        if (entityList)
        {
          const entity = BeClasses.QueryThisInterface(value, EveEntity, value.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT);
          if (entity) entity.UnRegister(this.componentRegistry);
        }
        break;
      default:
        break;
    }
  }

  /**
   * Re-registers the scene entities and their quad effects with the live registry.
   * Carbon ReregisterEntities (EveSpaceScene.cpp:4075-4099).
   *
   * @adapted Plain-array insertion has no Blue list event, so late objects also register their quad effects here;
   *   Carbon performs that registration in OnListModified (cpp:3434-3438).
   * @returns {void}
   */
  ReregisterEntities()
  {
    const quadRenderer = Tr2QuadRenderer.Instance();
    for (const collection of [this.objects, this.backgroundObjects, this.planets])
    {
      for (const object of collection)
      {
        // Carbon casts to IEveSpaceObject2 (BlueCastPtr, cpp:3434).
        const spaceObject = BeClasses.DynamicCast(object, IEveSpaceObject2);
        if (spaceObject) spaceObject.RegisterWithQuadRenderer(quadRenderer);
        // Carbon's BlueCastPtr<EveEntity>, a silent QueryInterface (cpp:4079, 4086, 4094).
        if (BeClasses.QueryThisInterface(object, EveEntity, object.constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT))
        {
          this.componentRegistry.ReRegister(object);
        }
      }
    }
    // Carbon re-registers the camera attachment parent without a cast (cpp:4099).
    this.componentRegistry.ReRegister(this.cameraAttachmentParent);
  }

  /**
   * Carbon method ClearComponentRegistry (EveSpaceScene.cpp:4102-4110, called
   * from the destructor cpp:326). Entity component-state is deliberately NOT
   * cleared beyond what Clear() does - either the scene is being destroyed
   * (entities go too) or entities move to another scene and re-register there.
   * The JS registry Clear() additionally detaches entity.registry when it
   * points at this registry - strictly more hygienic than Carbon; kept.
   *
   * @implemented
   * @carbon
   */
  ClearComponentRegistry()
  {
    this.componentRegistry.Clear();
    this.componentRegistry = null;
  }

  /**
   * Carbon method GetPostProcessDebug (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @returns {*} The debug post-process.
   */
  GetPostProcessDebug()
  {
    return this.postProcessDebug;
  }

  /**
   * Carbon method UpdateScene -> UpdateSceneFromScript (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   * @param {number} time The time given to Update as both the real and the simulation time.
   * @returns {void} Update's result, which is nothing.
   */
  UpdateScene(time)
  {
    return this.Update(time, time);
  }

  /** @carbon */
  static EveVisualizeMethod = EveVisualizeMethod;

  /** EveSpaceScene::VisualizerEffect::VisualizerType (h:584-589). */
  static VisualizerType = VisualizerType;

  /**
   * Carbon EveSpaceScene::PerThreadAccumulator (public, h:198-204).
   *
   * @carbon
   */
  static PerThreadAccumulator = EveSpaceScenePerThreadAccumulator;

  /** g_eveSpaceSceneGammaBrightness (TRI_REGISTER_SETTING "eveSpaceSceneGammaBrightness",
   * cpp:103-104): the tonemapper's OutputGamma and the per-frame GammaBrightness. */
  @be.setting({
    name: "eveSpaceSceneGammaBrightness",
    category: SettingCategory.LIGHTING
  })
  static eveSpaceSceneGammaBrightness = 1;

  /** g_eveSpaceSceneDynamicLighting ("eveSpaceSceneDynamicLighting", cpp:110-111): local lights, off as Carbon ships it. */
  @be.setting({
    name: "eveSpaceSceneDynamicLighting",
    category: SettingCategory.LIGHTING
  })
  static eveSpaceSceneDynamicLighting = false;

  /** g_enablePostProcessDebugging ("enablePostProcessDebugging", cpp:119-120): records how the post-process attributes combined. */
  @be.setting({
    name: "enablePostProcessDebugging",
    category: SettingCategory.DEBUGGING
  })
  static enablePostProcessDebugging = false;

  /** g_eveSpaceSceneVisibilityThreshold ("eveSpaceSceneVisibilityThreshold", cpp:76-77), in pixels. */
  @be.setting({
    name: "eveSpaceSceneVisibilityThreshold",
    category: SettingCategory.SCENE_DETAIL
  })
  static eveSpaceSceneVisibilityThreshold = 5;

  /** g_eveSpaceSceneLowDetailThreshold ("eveSpaceSceneLowDetailThreshold", cpp:82, 88). */
  @be.setting({
    name: "eveSpaceSceneLowDetailThreshold",
    category: SettingCategory.SCENE_DETAIL
  })
  static eveSpaceSceneLowDetailThreshold = 100;

  /** g_eveSpaceSceneMediumDetailThreshold ("eveSpaceSceneMediumDetailThreshold", cpp:83, 89). */
  @be.setting({
    name: "eveSpaceSceneMediumDetailThreshold",
    category: SettingCategory.SCENE_DETAIL
  })
  static eveSpaceSceneMediumDetailThreshold = 400;

  /** g_eveSpaceSceneHighDetailThreshold ("eveSpaceSceneHighDetailThreshold", cpp:84, 90). */
  @be.setting({
    name: "eveSpaceSceneHighDetailThreshold",
    category: SettingCategory.SCENE_DETAIL
  })
  static eveSpaceSceneHighDetailThreshold = 800;

  /** g_eveSpaceSceneLODFactor ("eveSpaceSceneLODFactor", cpp:85, 91). */
  @be.setting({
    name: "eveSpaceSceneLODFactor",
    category: SettingCategory.SCENE_DETAIL
  })
  static eveSpaceSceneLODFactor = 1;

  /** Carbon's `ShadowQuality` (Tr2LightManager.h:26). */
  static ShadowQuality = ShadowQuality;

  /**
   * Carbon SimplePriorityBlend (PriorityBlend.h:371-413) specialized to the
   * IEveLightingOverride::Overrides value type
   * { sunColor: vec4, sunIntensity, backgroundIntensity, reflectionIntensity }
   * (EveChildLightingOverride.h:15-32) - `+` and `* weight` componentwise.
   * Walks the (already priority-desc-sorted) list in equal-priority groups:
   *   factor = (1 / max(groupTotal, 1)) * remainingWeight
   * then subtracts the UNCLAMPED group total from remainingWeight. Two quirks
   * preserved exactly: (a) a group with total intensity 0.3 contributes at
   * weight 0.3*remaining and leaves 0.7 for lower priorities; (b) a group with
   * total 2 is normalized to consume exactly remainingWeight and terminates
   * (remaining goes to -1).
   * @param {Array} sources - [{ priority, intensity, value }] sorted high->low
   * @returns {{ sunColor: Float32Array, sunIntensity: number,
   *   backgroundIntensity: number, reflectionIntensity: number }} The module's
   *   one result record, refilled by the next call; the caller reads it at once.
   */
  static _SimplePriorityBlend(sources)
  {
    const result = priorityBlendScratch;
    vec4.zero(result.sunColor);
    result.sunIntensity = 0;
    result.backgroundIntensity = 0;
    result.reflectionIntensity = 0;
    let remainingWeight = 1;

    for (let first = 0; first < sources.length;)
    {
      // The range of sources sharing the current priority.
      let last = first + 1;
      while (last < sources.length && sources[last].priority === sources[first].priority)
      {
        last++;
      }

      let totalPriorityIntensity = 0;
      for (let index = first; index < last; index++)
      {
        totalPriorityIntensity += sources[index].intensity;
      }
      if (totalPriorityIntensity === 0)
      {
        first = last;
        continue;
      }

      const normalizationFactor = 1 / Math.max(totalPriorityIntensity, 1) * remainingWeight;

      for (let index = first; index < last; index++)
      {
        const weight = sources[index].intensity * normalizationFactor;
        const value = sources[index].value;
        vec4.scaleAndAdd(result.sunColor, result.sunColor, value.sunColor, weight);
        result.sunIntensity += value.sunIntensity * weight;
        result.backgroundIntensity += value.backgroundIntensity * weight;
        result.reflectionIntensity += value.reflectionIntensity * weight;
      }

      // Subtracts the UNCLAMPED total (PriorityBlend.h:405).
      remainingWeight -= totalPriorityIntensity;
      first = last;
      if (remainingWeight <= 0)
      {
        break;
      }
    }
    return result;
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
}


