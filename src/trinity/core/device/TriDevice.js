import { exposure as be } from "#be";
import { ITriDevice } from "./ITriDevice.js";
// Source: trinity/trinity/TriDevice.h
// Hand-maintained from Carbon source. Unimplemented backend methods here are
// unported Carbon behaviour, not a boundary: Carbon holds its handles on this
// class and calls the AL from it.
import * as CcpLog from "#logging";
import { meta, type, SettingCategory } from "#schema";
import { BeClasses } from "#exposure/registry";
import { INVALID_UPSCALING_CONTEXT_ID, PresentInterval, SwapEffect, UpscalingResult, UpscalingSetting, UpscalingTechnique } from "#consts/render-context";
import { convertProjectionCoordToWorldPickRay } from "../view/pickRay.js";
import { vec2 } from "#math/vec2";
import { vec3 } from "#math/vec3";
import { blue, BlueCallbackMan, BlueScriptCallback, EnumRegistrationType, IBlueEvents, ISimTimeRebaseNotify, BlueList } from "#blue";
import { TriStorageFlags } from "#consts/graphics";
import { ALResult, Failed } from "../../../trinityal/ALResult.js";
import { DestroyDeviceResources } from "../../../trinityal/Tr2DeviceResourceAL/Tr2BaseDeviceResourceAL.js";
import { TriViewport } from "../view/TriViewport.js";
import { ExecuteMainThreadActions } from "../continueOnMainThread.js";
import { TRINITY } from "./trinityTickCookie.js";
import { g_currentFrameCounter, setCurrentFrameCounter } from "./currentFrameCounter.js";
import { minimumModelLOD, setMinimumModelLOD } from "./minimumModelLOD.js";
import { mipLevelSkipCount, setMipLevelSkipCount } from "./mipLevelSkipCount.js";
import { Tr2DeviceResourceState } from "./deviceResourceState.js";
import { CjsTriDeviceResources } from "./CjsTriDeviceResources.js";
import "#consts/renderContext/presentation";
import "#consts/renderContext/upscaling";
import { blueEnums } from "#enums/CjsBlueEnumRegistry";
import { TriCurveSet } from "../../curves/TriCurveSet.js";
import { BlueStructureList } from "#exposure/BlueStructureList";
import { Tr2UpscalingTechniqueInfo } from "./Tr2UpscalingTechniqueInfo.js";
import { BeTimer } from "#exposure/BeTimer";
import { CcpStaticStatisticsEntry } from "../../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsStopwatch } from "../../../global/statistics/CcpStatisticsStopwatch.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";
import { CcpStatisticsType_t } from "../../../global/consts/ccpStatistics.js";

// TriDevice.cpp:110-127: the device's statistics. GeneratedFrames (:126) is declared with Tr2UpscalingAL, which no
// backend here has.
const g_ccpStatistics_deviceOnTick = new CcpStaticStatisticsEntry("Trinity/device/OnTick", true, CcpStatisticsType_t.CST_TIME, "Time spent in TriDevice::OnTick");
const g_ccpStatistics_fpsRaw = new CcpStaticStatisticsEntry("FPSRaw", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Raw frames per second");
const g_ccpStatistics_fps = new CcpStaticStatisticsEntry("FPS", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Frames per second");
const g_ccpStatistics_smoothedFrameTime = new CcpStaticStatisticsEntry("Trinity/SmoothedFrameTime", false, CcpStatisticsType_t.CST_TIME, "Frame time smoothed over a number of frames");
const g_ccpStatistics_frameTime = new CcpStaticStatisticsEntry("Trinity/FrameTime", false, CcpStatisticsType_t.CST_TIME, "Frame time");
const g_ccpStatistics_frameTimeMin = new CcpStaticStatisticsEntry("Trinity/FrameTime/Min", false, CcpStatisticsType_t.CST_TIME, "Frame time (min)");
const g_ccpStatistics_frameTimeMax = new CcpStaticStatisticsEntry("Trinity/FrameTime/Max", false, CcpStatisticsType_t.CST_TIME, "Frame time (max)");
const g_ccpStatistics_frameTimeAbove100ms = new CcpStaticStatisticsEntry("Trinity/FrameTimeAbove100ms", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of frames where the frame time was above 100ms (but below 200)");
const g_ccpStatistics_frameTimeAbove200ms = new CcpStaticStatisticsEntry("Trinity/FrameTimeAbove200ms", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of frames where the frame time was above 200ms (but below 300)");
const g_ccpStatistics_frameTimeAbove300ms = new CcpStaticStatisticsEntry("Trinity/FrameTimeAbove300ms", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of frames where the frame time was above 300ms (but below 400)");
const g_ccpStatistics_frameTimeAbove400ms = new CcpStaticStatisticsEntry("Trinity/FrameTimeAbove400ms", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of frames where the frame time was above 400ms (but below 500)");
const g_ccpStatistics_frameTimeAbove500ms = new CcpStaticStatisticsEntry("Trinity/FrameTimeAbove500ms", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Number of frames where the frame time was above 500ms");
const g_ccpStatistics_presentTime = new CcpStaticStatisticsEntry("Trinity/PresentTime", true, CcpStatisticsType_t.CST_TIME, "Time spent in Present call");
const g_ccpStatistics_activeFrameTime = new CcpStaticStatisticsEntry("Trinity/ActiveFrameTime", true, CcpStatisticsType_t.CST_TIME, "Frame time not counting persent or throttle time");
const g_ccpStatistics_throttleTime = new CcpStaticStatisticsEntry("Trinity/ThrottleTime", true, CcpStatisticsType_t.CST_TIME, "Time spent throttling");
const g_ccpStatistics_smoothedGeneratedFrames = new CcpStaticStatisticsEntry("Trinity/smoothedGeneratedFrames", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Smoothed fps (+ generated) over a number of frames");

// TriDevice.cpp:702-709: OnTick's function statics. The timer starts on the first tick, as a function static is
// constructed on the first call.
/** @type {BeTimer|null} */
let s_frameTimer = null;
const s_fpsValuesCount = 64;
const s_frameTimeValues = new Float64Array(s_fpsValuesCount);
const s_generatedFrames = new Float64Array(s_fpsValuesCount);
let s_frameTimeSum = 0.0;
let s_currentFpsValue = 0;
let s_generatedFpsSum = 0;

// ShouldSkipFrame's function static (cpp:1264).
let s_tickCounter = 0;

// Carbon's TriDevice.cpp includes the classes (:6, :7, :15; Tr2RenderContext.h through StdAfx.h). Each module leads
// back to a Tr2DeviceResource, whose module imports this one, so the Trinity index hands them in
// (TriDevice.registerClasses).
let Tr2GpuResourcePool, TriGeometryRes;
let Tr2RenderContext, Tr2RenderContext_GetMainThreadRenderContext, Tr2Renderer, Tr2GpuProfiler;

/** @typedef {typeof import("../Tr2GpuResourcePool/Tr2GpuResourcePool.js").Tr2GpuResourcePool} Tr2GpuResourcePoolClass */
/** @typedef {typeof import("../../resources/geometry/TriGeometryRes.js").TriGeometryRes} TriGeometryResClass */
/** @typedef {typeof import("../context/Tr2RenderContext.js").Tr2RenderContext} Tr2RenderContextClass */
/** @typedef {typeof import("../context/Tr2RenderContext.js").Tr2RenderContext_GetMainThreadRenderContext} Tr2RenderContext_GetMainThreadRenderContextFunction */
/** @typedef {typeof import("../Tr2Renderer.js").Tr2Renderer} Tr2RendererClass */
/** @typedef {typeof import("../Tr2GpuProfiler.js").Tr2GpuProfiler} Tr2GpuProfilerClass */

/**
 * The classes and functions the Trinity index hands to TriDevice, under Carbon's names.
 *
 * @typedef {object} TriDeviceClasses
 * @property {Tr2GpuResourcePoolClass} Tr2GpuResourcePool
 * @property {TriGeometryResClass} TriGeometryRes
 * @property {Tr2RenderContextClass} Tr2RenderContext
 * @property {Tr2RenderContext_GetMainThreadRenderContextFunction} Tr2RenderContext_GetMainThreadRenderContext
 * @property {Tr2RendererClass} Tr2Renderer
 * @property {Tr2GpuProfilerClass} Tr2GpuProfiler
 */

/** TriDevice reasons for throttling; Carbon's chooser lists the first two and does not register the enum. */
const ThrottlingReason = Object.freeze({
  WINDOW_OUT_OF_FOCUS: 1,
  WINDOW_HIDDEN: 2,
  THERMAL_STATE: 4
});

// Source: trinity/trinity/TriDevice_Blue.cpp:158
blueEnums.Create("trinity.TriDeviceThrottlingReasonChooser", ThrottlingReason, {
  chooser: [
    { name: "WINDOW_OUT_OF_FOCUS", value: ThrottlingReason.WINDOW_OUT_OF_FOCUS, description: "" },
    { name: "WINDOW_HIDDEN", value: ThrottlingReason.WINDOW_HIDDEN, description: "" }
  ]
});


/**
 * TriDevice (trinityCore) - generated from schema shapeHash 1db3a492....
 *
 * Device loss follows Carbon's DX path (HandleRenderTick, ChangeDevice), with
 * two divergences: the main render context and its abstraction layer are kept
 * and replace their device rather than being destroyed and rebuilt; and the
 * loss is read from the layer's IsValid, with the replacement spanning ticks
 * because WebGPU creates devices asynchronously. Effects, textures and
 * geometry do not register with this device yet, so they do not survive a loss.
 */
@be.define({
  notOwned: [
    "scene"
  ],
  name: "TriDevice",
  // TriDevice.h:33-36: the C++ base list, in Carbon's order.
  inherit: [ ITriDevice, IBlueEvents, ISimTimeRebaseNotify ],
  interfaces: [ ITriDevice ],
  members: [
    [ be.ATTR_CHOOSER, "swapEffect", be.READWRITE | be.NOTIFY | be.PERSIST | be.ENUM, "trinity.Tr2RenderContextEnum.SwapEffect" ],
    [ be.ATTR, "multiSampleType", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR_CHOOSER, "presentationInterval", be.READWRITE | be.NOTIFY | be.PERSIST | be.ENUM, "trinity.Tr2RenderContextEnum.PresentInterval" ],
    [ be.ATTR, "adapterWidth", be.READ ],
    [ be.ATTR, "adapterHeight", be.READ ],
    [ be.ATTR, "adapterRefreshRate", be.READ ],
    [ be.ATTR, "adapter", be.READ ],
    [ be.ATTR, "multiSampleQuality", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "scene", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "width", be.READ ],
    [ be.ATTR, "height", be.READ ],
    [ be.ATTR, "viewport", be.READ | be.PERSIST ],
    [ be.ATTR_CHOOSER, "deviceType", be.READWRITE | be.ENUM, "trinity.TriDevice.DeviceType" ],
    [ be.ATTR, "backBufferCount", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "tickInterval", be.READWRITE ],
    [ be.ATTR_CHOOSER, "throttlingState", be.READ, "trinity.TriDeviceThrottlingReasonChooser" ],
    [ be.ATTR, "allowThrottling", be.READWRITE ],
    [ be.PROP, "disableGeometryLoad" ],
    [ be.PROP, "disableTextureLoad" ],
    [ be.PROP, "disableAsyncLoad" ],
    [ be.ATTR, "mipLevelSkipCount", be.READWRITE ],
    [ be.ATTR, "upscalingTechnique", be.READ ],
    [ be.ATTR, "upscalingSetting", be.READ ],
    [ be.ATTR, "frameGeneration", be.READ ],
    [ be.ATTR, "supportedUpscalingTechniques", be.READ ],
    [ be.PROP, "minimumModelLOD" ],
    [ be.ATTR, "curveSets", be.READ | be.PERSIST ],
    [ be.ATTR, "animationTime", be.READWRITE ],
    [ be.ATTR, "animationTimeScale", be.READWRITE ],
    [ be.ATTR, "onDeviceRemoved", be.READWRITE ],
    [ be.METHOD, "Render", be.WRAP ],
    [ be.METHOD, "GetPickRayFromViewport", be.AS_METHOD ],
    [ be.METHOD, "DoesD3DDeviceExist", be.WRAP, "DeviceExists" ],
    [ be.METHOD, "RefreshDeviceResources", be.WRAP ],
    [ be.METHOD, "GetRenderContext", be.WRAP ],
    [ be.METHOD, "GetRenderingPlatformID", be.WRAP ],
    [ be.METHOD, "SetRenderJobs", be.WRAP ],
    [ be.METHOD, "SupportsRenderTargetFormat", be.WRAP ],
    [ be.METHOD, "IsVariableRefreshRateSupported", be.WRAP ],
    [ be.METHOD, "SetUpscaling", be.WRAP ],
    [ be.METHOD, "CreateUpscalingContext", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "DeleteUpscalingContext", be.WRAP ],
    [ be.METHOD, "UpdateAvailableUpscalingTechniques", be.WRAP ],
    [ be.METHOD, "GetRenderResolution", be.WRAP ],
    [ be.METHOD, "SupportsRaytracing", be.WRAP ]
  ]
})
export class TriDevice extends ITriDevice
{

  /** @carbon */
  static ThrottlingReason = ThrottlingReason;

  /** @carbon */
  static DeviceScreenType = Object.freeze({ WINDOWED: 0, FULLSCREEN: 1, NO_ADAPTER: 2 });

  /** @carbon */
  static DeviceType = { DEVICE_TYPE_HARDWARE: 0, DEVICE_TYPE_SOFTWARE: 1 };

  /** @carbon */
  static ApplicationActivation = Object.freeze({ APP_ACTIVATED: 0, APP_DEACTIVATED: 1 });

  /**
   * Takes the classes this module cannot import. The Trinity index calls it once, after every class is defined.
   *
   * Ours: C++ links every class, so Carbon's TriDevice includes them; an ES module that imported them would
   * import its own device resources in a cycle. Named as Blue's class registration (BlueClasses::RegisterClasses,
   * BlueClasses.cpp:296-302).
   *
   * @param {TriDeviceClasses} classes The classes under Carbon's names.
   */
  static registerClasses(classes)
  {
    ({
      Tr2GpuResourcePool,
      TriGeometryRes,
      Tr2RenderContext,
      Tr2RenderContext_GetMainThreadRenderContext,
      Tr2Renderer,
      Tr2GpuProfiler
    } = classes);
  }

  /**
   * The Tr2Renderer the Trinity index supplied, for Tr2DeviceResource.PrepareResources, which cannot import it
   * either.
   *
   * @returns {Tr2RendererClass} The class.
   */
  static get Tr2Renderer()
  {
    return Tr2Renderer;
  }

  /**
   * The Tr2RenderContext_GetMainThreadRenderContext the Trinity index supplied, for TriTextureRes.CreateFromHostBitmap
   * (Carbon's USE_MAIN_THREAD_RENDER_CONTEXT, Tr2RenderContext.h:163), which cannot import it either.
   *
   * @returns {Tr2RenderContext_GetMainThreadRenderContextFunction} The function.
   */
  static get Tr2RenderContext_GetMainThreadRenderContext()
  {
    return Tr2RenderContext_GetMainThreadRenderContext;
  }

  /**
   * mPresentParam.presentInterval (Tr2PresentParametersAL - enum Tr2PresentParametersAL) [READWRITE, NOTIFY, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/TriDevice_Blue.cpp:214); chooser Tr2RenderContextEnum_PresentInterval_Chooser (trinity/trinity/Tr2RenderContext_Blue.cpp:277).
   */
  @type.int32
  @type.enum("trinity.Tr2RenderContextEnum.PresentInterval")
  presentationInterval = 1;

  /**
   * mSwapEffect (Tr2RenderContextEnum::SwapEffect - enum SwapEffect) [READWRITE, NOTIFY, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/TriDevice_Blue.cpp:212); chooser Tr2RenderContextEnum_SwapEffect_Chooser (trinity/trinity/Tr2RenderContext_Blue.cpp:265).
   */
  @type.int32
  @type.enum("trinity.Tr2RenderContextEnum.SwapEffect")
  swapEffect = 0;

  /**
   * m_throttlingState (uint32_t) [READ]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/TriDevice_Blue.cpp:234); chooser TriDeviceThrottlingReasonChooser (trinity/trinity/TriDevice_Blue.cpp:158).
   */
  @type.uint32
  throttlingState = 0;

  /**
   * m_deviceType (DeviceType - enum DeviceType) [READWRITE, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/TriDevice_Blue.cpp:229); chooser TriDeviceTypeChooser (trinity/trinity/TriDevice_Blue.cpp:151).
   */
  @type.int32
  @type.enum("trinity.TriDevice.DeviceType")
  deviceType = 0;

  /** m_allowThrottling (bool) [READWRITE] */
  @type.boolean
  allowThrottling = true;

  /** m_onDeviceRemoved (BlueScriptCallback) [READWRITE] */
  @type.scriptCallback
  onDeviceRemoved = null;

  /** m_curveSets (PTriCurveSetVector) [READ, PERSIST] */
  @type.list("TriCurveSet")
  curveSets = new BlueList();

  /** m_supportedUpscalingTechniques (PTr2UpscalingTechniqueInfoStructureList) [READ] */
  @type.structList("Tr2UpscalingTechniqueInfo")
  supportedUpscalingTechniques = new BlueStructureList(Tr2UpscalingTechniqueInfo);

  /** mViewport (PTriViewport) [READ, PERSIST] */

  /** Carbon: mViewport (trinity/trinity/TriDevice.h:63).
   * P-prefixed TYPEDEF_BLUECLASS storage is embedded (BlueClass.h:250-254), not a pointer.
   */
  @type.object.embed("TriViewport")
  viewport = new TriViewport();

  /** mDisplayMode.width (Tr2DisplayModeInfo) [READ] */
  @type.uint32
  adapterWidth = 0;

  /** mDisplayMode.height (Tr2DisplayModeInfo) [READ] */
  @type.uint32
  adapterHeight = 0;

  /** mDisplayMode.refreshRateDenominator (Tr2DisplayModeInfo) [READ] */
  @type.uint32
  adapterRefreshRate = 0;

  /** mAdapter (int) [READ] */
  @type.int32
  adapter = 0;

  /** mWidth (int32_t) [READ] */
  @type.int32
  width = 0;

  /** mHeight (int32_t) [READ] */
  @type.int32
  height = 0;

  /** mPresentParam.msaaType (Tr2PresentParametersAL) [READWRITE, NOTIFY, PERSIST] */


  @type.uint32
  multiSampleType = 0;

  /** mPresentParam.msaaQuality (Tr2PresentParametersAL) [READWRITE, NOTIFY, PERSIST] */


  @type.uint32
  multiSampleQuality = 0;

  /** m_scene (ITr2ScenePtr) [READWRITE, NOTIFY] */
  @type.object.ref("ITr2Scene")
  scene = null;

  /** mBackBufferCount (int) [READWRITE, NOTIFY] */
  @type.int32
  backBufferCount = 1;

  /** mTickInterval (int) [READWRITE] */
  @type.int32
  tickInterval = 0;

  /**
   * m_mipLevelSkipCount (MAP_ATTRIBUTE READWRITE, TriDevice_Blue.cpp:252-256): high-detail mip levels a resizable
   * texture skips at load.
   *
   * @adapted kept in mipLevelSkipCount.js, not on the device: TriTextureRes reads it at load, and an ES module import of the Trinity root there closes an import cycle.
   * @returns {number} The mip levels skipped.
   * @type {number}
   */
  @type.uint32
  get mipLevelSkipCount()
  {
    return mipLevelSkipCount;
  }

  /**
   * Sets `mipLevelSkipCount`; textures loaded afterwards skip that many.
   *
   * @param {number} value The mip levels to skip.
   */
  set mipLevelSkipCount(value)
  {
    setMipLevelSkipCount(value);
  }

  /** m_animationTimeScale (float) [READWRITE] */
  @type.float32
  animationTimeScale = 1;

  /** m_animationTime (float) [READWRITE] */
  @type.float32
  animationTime = 0;

  /** m_upscalingSetting (Tr2UpscalingAL::Setting) [READ] */
  @type.uint32
  @type.enum("trinity.Tr2UpscalingAL.Setting")
  @meta.ui({
    group: "Upscaling"
  })
  upscalingSetting = 1;

  /** m_upscalingTechnique (Tr2UpscalingAL::Technique) [READ] */
  @type.int32
  @type.enum("trinity.Tr2UpscalingAL.Technique")
  @meta.ui({
    group: "Upscaling"
  })
  upscalingTechnique = 0;

  /** m_upscalingWithFrameGeneration (bool) [READ] */
  @type.boolean
  @meta.ui({
    group: "Upscaling"
  })
  frameGeneration = false;

  /**
   * m_upscalingChanged (bool), false at construction (TriDevice.cpp:171): set by SetUpscaling when a value differs.
   * The backends' device code reads it (TriDevice11.cpp:109, TriDevice12.cpp:334); none here offers upscaling.
   *
   * @carbon
   */
  _upscalingChanged = false;

  /**
   * disableGeometryLoad (MAP_PROPERTY, TriDevice_Blue.cpp:237-241): Carbon's property over GetGeometryLoadDisabled and
   * SetGeometryLoadDisabled; set, TriGeometryRes prepares nothing, for batch processing of files.
   *
   * @returns {boolean} What `GetGeometryLoadDisabled` returns.
   * @implemented
   * @type {boolean}
   */
  @type.boolean
  get disableGeometryLoad()
  {
    return this.GetGeometryLoadDisabled();
  }

  /**
   * Sets `disableGeometryLoad` through `SetGeometryLoadDisabled`.
   *
   * @param {boolean} value Whether geometry loads are disabled.
   * @implemented
   */
  set disableGeometryLoad(value)
  {
    this.SetGeometryLoadDisabled(value);
  }

  /**
   * disableTextureLoad (MAP_PROPERTY, TriDevice_Blue.cpp:242-246): Carbon's property over GetTextureLoadDisabled and
   * SetTextureLoadDisabled; set, a texture made afterwards loads nothing, for batch processing of files.
   *
   * @returns {boolean} What `GetTextureLoadDisabled` returns.
   * @implemented
   * @type {boolean}
   */
  @type.boolean
  get disableTextureLoad()
  {
    return this.GetTextureLoadDisabled();
  }

  /**
   * Sets `disableTextureLoad` through `SetTextureLoadDisabled`.
   *
   * @param {boolean} value Whether texture loads are disabled.
   * @implemented
   */
  set disableTextureLoad(value)
  {
    this.SetTextureLoadDisabled(value);
  }

  /**
   * disableAsyncLoad (MAP_PROPERTY, TriDevice_Blue.cpp:247-251): Carbon's property over GetAsyncLoadDisabled and
   * SetAsyncLoadDisabled.
   *
   * Quirk (TriDevice_Blue.cpp:247-251, TriDevice.cpp:410-441; Carbon known defect CE-495): the switch is documented as
   * making resource loads synchronous, but nothing reads it (Tr2Renderer::IsAsyncLoadDisabled has no caller), so
   * setting it changes nothing.
   *
   * @returns {boolean} What `GetAsyncLoadDisabled` returns.
   * @implemented
   * @type {boolean}
   */
  @type.boolean
  get disableAsyncLoad()
  {
    return this.GetAsyncLoadDisabled();
  }

  /**
   * Sets `disableAsyncLoad` through `SetAsyncLoadDisabled`.
   *
   * @param {boolean} value Stored, and read by nothing.
   * @implemented
   */
  set disableAsyncLoad(value)
  {
    this.SetAsyncLoadDisabled(value);
  }

  /**
   * `SetGeometryLoadDisabled` (TriDevice.cpp:410-413): sets Tr2Renderer's `disableGeometryLoad`.
   *
   * @implemented
   * @param {boolean} value Whether geometry loads are disabled.
   * @returns {void}
   * @carbon
   */
  SetGeometryLoadDisabled(value)
  {
    Tr2Renderer.disableGeometryLoad = value;
  }

  /**
   * `SetTextureLoadDisabled` (TriDevice.cpp:414-417): sets Tr2Renderer's `disableTextureLoad`.
   *
   * @implemented
   * @param {boolean} value Whether texture loads are disabled.
   * @returns {void}
   * @carbon
   */
  SetTextureLoadDisabled(value)
  {
    Tr2Renderer.disableTextureLoad = value;
  }

  /**
   * `SetEffectLoadDisabled` (TriDevice.cpp:418-421): sets Tr2Renderer's `disableEffectLoad`. Blue does not expose it.
   *
   * @implemented
   * @param {boolean} value Whether effect loads are disabled.
   * @returns {void}
   * @carbon
   */
  SetEffectLoadDisabled(value)
  {
    Tr2Renderer.disableEffectLoad = value;
  }

  /**
   * `SetAsyncLoadDisabled` (TriDevice.cpp:422-425): sets Tr2Renderer's `disableAsyncLoad`, which nothing reads
   * (CE-495, at `disableAsyncLoad`).
   *
   * @implemented
   * @param {boolean} value Stored, and read by nothing.
   * @returns {void}
   * @carbon
   */
  SetAsyncLoadDisabled(value)
  {
    Tr2Renderer.disableAsyncLoad = value;
  }

  /**
   * `GetGeometryLoadDisabled` (TriDevice.cpp:426-429).
   *
   * @implemented
   * @returns {boolean} Tr2Renderer's `disableGeometryLoad`.
   * @carbon
   */
  GetGeometryLoadDisabled()
  {
    return Tr2Renderer.disableGeometryLoad;
  }

  /**
   * `GetTextureLoadDisabled` (TriDevice.cpp:430-433).
   *
   * @implemented
   * @returns {boolean} Tr2Renderer's `disableTextureLoad`.
   * @carbon
   */
  GetTextureLoadDisabled()
  {
    return Tr2Renderer.disableTextureLoad;
  }

  /**
   * `GetEffectLoadDisabled` (TriDevice.cpp:434-437).
   *
   * @implemented
   * @returns {boolean} Tr2Renderer's `disableEffectLoad`.
   * @carbon
   */
  GetEffectLoadDisabled()
  {
    return Tr2Renderer.disableEffectLoad;
  }

  /**
   * `GetAsyncLoadDisabled` (TriDevice.cpp:438-441).
   *
   * @implemented
   * @returns {boolean} Tr2Renderer's `disableAsyncLoad`.
   * @carbon
   */
  GetAsyncLoadDisabled()
  {
    return Tr2Renderer.disableAsyncLoad;
  }

  /**
   * `GetMipLevelSkipCount` (TriDevice.h:185-191): how many high-detail mip levels a resizable texture skips at load.
   *
   * @implemented
   * @returns {number} `mipLevelSkipCount`.
   * @carbon
   */
  GetMipLevelSkipCount()
  {
    return mipLevelSkipCount;
  }

  /**
   * Prevents the first N model LODs from loading, reducing VRAM usage; 0 disables.
   *
   * Carbon: TriDevice::GetMinimumModelLOD (trinity/trinity/TriDevice.cpp:1501-1504; TriDevice.h:220).
   *
   * @adapted reads m_minimumModelLOD from minimumModelLOD.js, not a device member: TriGeometryRes reads it at load, and an ES module import of the device there closes an import cycle.
   * @returns {number} The minimum model LOD.
   * @carbon
   */
  GetMinimumModelLOD()
  {
    return minimumModelLOD;
  }

  /**
   * Sets the minimum model LOD and, when it changed, reloads every registered geometry resource so
   * it loads without those LODs.
   *
   * Carbon: TriDevice::SetMinimumModelLOD (trinity/trinity/TriDevice.cpp:1506-1528; TriDevice.h:290).
   *
   * @adapted writes m_minimumModelLOD into minimumModelLOD.js, not a device member: TriGeometryRes reads it at load, and an ES module import of the device there closes an import cycle.
   *   Carbon walks the mutex-guarded static registry with a `dynamic_cast<TriGeometryRes*>`;
   *   this walks `GetResourcesRegistered()`'s snapshot with `BeClasses.DynamicCast`, and needs no lock in this
   *   JS realm. `TriGeometryRes` does not register itself with the device yet (it is not a
   *   `Tr2DeviceResource` here), so only geometry a host registers is reloaded; a geometry loaded later reads
   *   the new value.
   * @param {number} value The first N model LODs to skip.
   * @returns {void}
   * @carbon
   */
  SetMinimumModelLOD(value)
  {
    if (minimumModelLOD === value) return;

    setMinimumModelLOD(value);

    for (const resource of TriDevice.GetResourcesRegistered())
    {
      const geometry = BeClasses.DynamicCast(resource, TriGeometryRes);
      if (!geometry) continue;

      geometry.Reload();
    }
  }

  /**
   * minimumModelLOD (MAP_PROPERTY): Carbon's property over GetMinimumModelLOD/SetMinimumModelLOD, which the macro calls.
   * Carbon: MAP_PROPERTY (trinity/trinity/TriDevice_Blue.cpp:285-289).
   *
   * @returns {number} What `GetMinimumModelLOD` returns.
   * @implemented
   * @type {number}
   */
  @type.int32
  get minimumModelLOD()
  {
    return this.GetMinimumModelLOD();
  }

  /**
   * Sets the minimum model LOD through `SetMinimumModelLOD`.
   *
   * @param {number} value The minimum model LOD.
   * @implemented
   */
  set minimumModelLOD(value)
  {
    this.SetMinimumModelLOD(value);
  }

  /**
   * Width over height of the device viewport in pixels; zero when there is no
   * viewport or its height is zero.
   *
   * @returns {number} The aspect ratio, or 0.
   * @implemented
   * @carbon
   */
  AspectRatio()
  {
    const viewport = this.viewport;
    if (!viewport || !viewport.height)
    {
      return 0;
    }
    return viewport.width / viewport.height;
  }

  /**
   * Maps window-space pixel coordinates into the [-1, 1] projection space under the device's viewport
   * (TriDevice.cpp:1132-1135).
   *
   * @adapted Carbon's two float output pointers are the returned `{ x, y }`.
   * @param {number} x Screen x, in pixels.
   * @param {number} y Screen y, in pixels.
   * @returns {{x: number, y: number}} Projection coordinates.
   * @carbon
   */
  ScreenToProjection(x, y)
  {
    return this.ScreenToProjection__Viewport(x, y, this.viewport);
  }

  /**
   * Maps window-space pixel coordinates into the [-1, 1] projection space under a viewport
   * (TriDevice.cpp:1137-1150). DX maps viewport pixel CENTRES to view space, so for four pixels, pixel 3 maps to 1
   * and pixel 0 to -1.
   *
   * @adapted Carbon's two float output pointers are the returned `{ x, y }`.
   * @param {number} x Screen x, in pixels.
   * @param {number} y Screen y, in pixels.
   * @param {TriViewport} viewport The viewport the pixel is in.
   * @returns {{x: number, y: number}} Projection coordinates.
   * @carbon
   */
  ScreenToProjection__Viewport(x, y, viewport)
  {
    const vx = x - viewport.x;
    const vy = y - viewport.y;
    return {
      x: (2 * vx) / (viewport.width - 1) - 1,
      y: -((2 * vy) / (viewport.height - 1) - 1)
    };
  }

  /**
   * Returns Carbon's script-facing `[rayDirection, rayStart]` pair for a screen
   * pixel under the supplied viewport and view/projection matrices
   * (TriDevice.cpp:1124-1130; TriDevice_Blue.cpp:32-74). When a matrix cannot be
   * inverted no ray is written, and both vectors stay zero, as Carbon's
   * default-constructed Vector3 locals do (TriDevice_Blue.cpp:63-64).
   *
   * The returned vectors are detached from the picking helper's reusable
   * scratch storage, so a later query cannot mutate an earlier result.
   *
   * @param {number} x Screen x in pixels.
   * @param {number} y Screen y in pixels.
   * @param {object} viewport The viewport the pixel lies in.
   * @param {mat4} view The view transform.
   * @param {mat4} projection The projection transform.
   * @returns {Array<Float32Array>} `[rayDirection, rayStart]`.
   * @adapted JavaScript has no reference parameters: answers [rayDirection, rayStart] in new arrays, as Carbon's script
   *   form does; the ray helper answers a shared record, or null for a matrix with no inverse where Carbon's returns
   *   false before writing its out parameters (TriMath.cpp:1070-1083), so its vectors are copied out only when it
   *   answers one
   */
  GetPickRayFromViewport(x, y, viewport, view, projection)
  {
    const pRay = vec3.create();
    const pStart = vec3.create();
    const projected = this.ScreenToProjection__Viewport(x, y, viewport);
    const ray = convertProjectionCoordToWorldPickRay(projected.x, projected.y, projection, view);
    if (ray !== null)
    {
      pRay.set(ray.direction);
      pStart.set(ray.start);
    }
    return [ pRay, pStart ];
  }

  /**
   * Time in seconds, recentered regularly (once per hour).
   *
   * @returns {number} The animation time in seconds.
   * @implemented
   * @carbon
   */
  GetAnimationTime()
  {
    return this.animationTime;
  }

  /**
   * Elapsed animation time since startTime, correct across the hourly
   * ANIMATION_TIME_MAX recenter.
   *
   * @param {number} startTime An earlier animation time, in seconds.
   * @returns {number} The elapsed seconds.
   * @implemented
   * @carbon
   */
  GetAnimationTimeElapsed(startTime)
  {
    let elapsed = this.animationTime - startTime;
    if (elapsed < 0)
    {
      elapsed += TriDevice.ANIMATION_TIME_MAX;
    }
    return elapsed;
  }

  // Source: trinity/trinity/TriDevice.cpp:697,805-833
  //
  // The clock half of Carbon's tick. The rest of TriDevice::OnTick - the crash
  // key, the scheduled event, Update, HandleRenderTick, the main-thread action
  // queue and the resource-pool sweep - is not ported, and this does not
  // pretend otherwise.
  //
  // The frame counter is Carbon's file-scope `g_currentFrameCounter`, kept in
  // its own module (currentFrameCounter.js) as Carbon keeps it outside the
  // device: OnTick advances it, and Tr2Renderer::GetCurrentFrameCounter and the
  // resources that renew at most once a frame read it there, without importing
  // the device or the Trinity root.

  /**
   * m_simTime, the simulation clock the animation delta is taken from.
   *
   * @carbon
   */
  simTime = 0;

  /**
   * m_realTime.
   *
   * @carbon
   */
  realTime = 0;

  /** The animation time before the current tick, for the render-time vector. */
  previousAnimationTime = 0;

  /**
   * The frame the device is on, `g_currentFrameCounter`; Carbon's reader is Tr2Renderer::GetCurrentFrameCounter.
   *
   * @returns {number} The frame counter, -1 before the first tick.
   * @implemented
   */
  GetCurrentFrameCounter()
  {
    return g_currentFrameCounter;
  }

  /**
   * Blue's tick: advance the frame counter and the animation time by the
   * simulation delta (`TriDevice::OnTick`, `TriDevice.cpp:697,805-833`).
   *
   * THIS IS A CALLBACK, not a method a caller invokes directly. Carbon
   * declares it under an `// IBlueEvents` banner (`TriDevice.h:154-159`) and
   * the device hands ITSELF to `BeOS->RegisterForTicks( this, TRINITY )`
   * (`TriDevice.cpp:310`), so the pump calls it. `blue.os` is that pump here.
   *
   * BOTH TIMES ARE `Be::Time` - 100-nanosecond ticks since the client started,
   * not seconds. Carbon divides the delta by 10,000,000 to get the seconds the
   * animation clock advances by, and so does this. The clamp is to one second,
   * so a stall does not jump every animation forward, and the clock recentres
   * hourly.
   *
   * The fourth tick argument drives only our resource-lifetime adaptation.
   *
   * @adapted Carbon's OnTick also sets a crash key and schedules the next event; those two
   *   operations are not ported, nor the frame-generation half of its frame statistics, as no backend
   *   generates frames. The frame statistics, clock, Update, HandleRenderTick, main-thread action drain
   *   and resource-pool sweep are. The cookie is accepted so the signature matches
   *   IBlueEvents, and ignored because Carbon's body ignores it too - it exists for
   *   registrants that register more than once.
   * @param {number} realTime Time since the client started, in 100ns ticks.
   * @param {number} simTime The same, slowed under load to manage it.
   * @param {*} [_cookie] The cookie this device registered with; unread.
   * @param {number} [activeTime] Our optional active-frame ticks; omitted freezes retention.
   * @returns {TriDevice} This device.
   * Carbon declaration: TriDevice::OnTick (trinity/trinity/TriDevice.h:156).
   */
  OnTick(realTime = 0, simTime = 0, _cookie = null, activeTime = undefined)
  {
    // TRINITY_STATS_SCOPED_TIME (cpp:699): a zone and a stopwatch over the tick.
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), g_ccpStatistics_deviceOnTick.GetName());
    const stopwatchStart = CcpStatisticsStopwatch.begin();

    // cpp:701-725: the frame time since the last tick, against the present and throttle times last captured.
    if (s_frameTimer === null) s_frameTimer = new BeTimer();
    const frameTime = s_frameTimer.GetSeconds();
    g_ccpStatistics_activeFrameTime.Set__double(frameTime - g_ccpStatistics_presentTime.GetValue() - g_ccpStatistics_throttleTime.GetValue());
    g_ccpStatistics_frameTime.Set__double(frameTime);
    if (g_ccpStatistics_frameTimeMin.GetValue() > 0)
    {
      g_ccpStatistics_frameTimeMin.Set__double(Math.min(frameTime, g_ccpStatistics_frameTimeMin.GetValue()));
    }
    else
    {
      g_ccpStatistics_frameTimeMin.Set__double(frameTime);
    }
    g_ccpStatistics_frameTimeMax.Set__double(Math.max(frameTime, g_ccpStatistics_frameTimeMax.GetValue()));

    // cpp:727-746: Carbon compares against float literals.
    if (frameTime > 0.5)
    {
      g_ccpStatistics_frameTimeAbove500ms.Inc();
    }
    else if (frameTime > Math.fround(0.4))
    {
      g_ccpStatistics_frameTimeAbove400ms.Inc();
    }
    else if (frameTime > Math.fround(0.3))
    {
      g_ccpStatistics_frameTimeAbove300ms.Inc();
    }
    else if (frameTime > Math.fround(0.2))
    {
      g_ccpStatistics_frameTimeAbove200ms.Inc();
    }
    else if (frameTime > Math.fround(0.1))
    {
      g_ccpStatistics_frameTimeAbove100ms.Inc();
    }

    let fps = 0.0;
    if (frameTime > 0.0)
    {
      fps = 1.0 / frameTime;
    }
    g_ccpStatistics_fpsRaw.Set(Math.trunc(fps));

    if (frameTime > 0.5)
    {
      // cpp:756-765: a stall fills the window, to show it on frame-rate graphs.
      s_frameTimeSum = frameTime * s_fpsValuesCount;
      s_frameTimeValues.fill(frameTime);
    }

    // cpp:766-779: without frame generation the generated frames are zero.
    s_generatedFrames[s_currentFpsValue] = 0;
    s_generatedFpsSum = 0;

    s_frameTimeSum -= s_frameTimeValues[s_currentFpsValue];
    s_frameTimeValues[s_currentFpsValue] = frameTime;
    s_frameTimeSum += frameTime;
    ++s_currentFpsValue;
    s_currentFpsValue %= s_fpsValuesCount;

    let avgFps = 0.0;
    let avgFrametime = 0.0;
    if (frameTime > 0.0)
    {
      avgFrametime = s_frameTimeSum / s_fpsValuesCount;
      avgFps = 1.0 / avgFrametime;
    }

    g_ccpStatistics_fps.Set(Math.trunc(100.0 * avgFps));
    g_ccpStatistics_smoothedFrameTime.Set__double(avgFrametime);
    g_ccpStatistics_smoothedGeneratedFrames.Set(Math.trunc(100.0 * (s_generatedFpsSum / s_fpsValuesCount) * avgFps));

    s_frameTimer.Reset();

    if (activeTime !== undefined)
    {
      TriDevice.activeTime = activeTime;
    }

    setCurrentFrameCounter(g_currentFrameCounter + 1);
    TriDevice.resources.Update();

    let delta = Number(simTime) - this.simTime;
    if (!(delta > 0)) delta = 0;

    // cpp:817-822. Be::Time is 100ns ticks, so the seconds delta is the tick
    // delta over ten million; the clamp is applied to the SECONDS value, as
    // Carbon applies it to fDelta rather than to delta.
    let deltaSeconds = delta / 10000000;
    if (deltaSeconds > 1) deltaSeconds = 1;

    this.previousAnimationTime = this.animationTime;
    this.animationTime += deltaSeconds * this.animationTimeScale;

    // cpp:825-833. Carbon also rebases every cmf animation player's start and
    // stop times and Granny's control clocks by the same amount here. Neither
    // is ported: Tr2GrannyAnimationLayer requests hold elapsed time, advanced
    // across this recentre by Tr2GrannyAnimation._AnimationTimeSince, and the
    // avatar's actions take elapsed time with CjsAvatar.GetAnimationTimeElapsed.
    if (this.animationTime > TriDevice.ANIMATION_TIME_MAX)
    {
      this.animationTime -= TriDevice.ANIMATION_TIME_MAX;
    }

    this.simTime = Number(simTime) || 0;
    this.realTime = Number(realTime) || 0;

    // cpp:840-845. ExecuteMainThreadActions closes Carbon's tick after the
    // render tick, followed by the pool sweep against the recording-frame clock.
    this.Update(this.realTime, this.simTime);
    this.HandleRenderTick(this.realTime, this.simTime);

    ExecuteMainThreadActions();
    Tr2GpuResourcePool.ClearAllUnusedResources();

    CcpStatisticsStopwatch.end(g_ccpStatistics_deviceOnTick, stopwatchStart);
    TelemetryZone.end(zone);
    return this;
  }

  /**
   * Tears the device down and forgets its window and size (`TriDevice.cpp:687-692`).
   *
   * @adapted no tick to unregister: Trinity, not the device, holds the Blue tick and stops it in Shutdown.
   * @returns {TriDevice} This device.
   * @carbon
   */
  InvalidateAndUnregisterForTicks()
  {
    this.DestroyRenderContext();
    this._hwnd = null;
    this.width = 0;
    this.height = 0;
    return this;
  }

  /** Carbon's tick cookie, `TRINITY` (`TriDevice.cpp:148`); an alias of the module constant. */
  static TICK_COOKIE = TRINITY;

  /** The copy of curveSets Update walks, reused across frames. */
  static _curveSetsScratch = [];

  // ==========================================================================
  // THE DEVICE LIFECYCLE. Source: TriDevice.cpp:230-341, :480-487, :669-691,
  // :1019-1060, and TriDeviceStub.cpp:16-37 for the headless backend.
  //
  // This is the path that ends in `BeOS->RegisterForTicks`, which is why it
  // matters beyond device creation: until something here runs, nothing ticks
  // the device and the animation clock never moves.
  //
  // CARBON SPLITS IT PER BACKEND AND WE HAVE ONE SEAM INSTEAD. `CreateDeviceInt`
  // and `DeviceExists` live in TriDevice11/12/Metal/Stub; the abstraction layer
  // is that seam here, so device creation is the AL's `CreateDevice` and
  // existence is the ambient context's own `IsValid`. The headless backend
  // (`TriDeviceStub.cpp:34-37`) answers existence exactly that way, which is the
  // evidence this is the right seam rather than a convenience.
  // ==========================================================================

  /**
   * Carbon mHwnd - the output window the device presents to.
   *
   * @carbon
   */
  _hwnd = null;

  /**
   * Carbon mPresentParam - the present parameters the device was created with.
   *
   * @carbon
   */
  _presentParam = null;

  /**
   * Carbon mDeviceLost.
   *
   * @carbon
   */
  _deviceLost = false;

  /**
   * Whether this device made the main context's device, standing in for
   * Carbon's non-null `m_d3dDevice11`/`m_device`: HandleRenderTick tells a
   * removed device (made, now invalid) from none at all by it. Set by
   * InitD3DDevice, cleared by DestroyRenderContext.
   */
  _hasDevice = false;

  /**
   * Carbon m_postUpdateCallbacks (TriDevice.h:313).
   *
   * @carbon
   */
  _postUpdateCallbacks = new BlueCallbackMan();

  /**
   * Whether a device exists at all (`TriDeviceStub.cpp:31-37`).
   *
   * Carbon's comment is worth keeping: this is a LOWER-level question than
   * "do we have a valid render context", so it can be true while that is still
   * false. On the headless backend the two coincide, because the AL's validity
   * IS the device.
   *
   * @implemented
   * @returns {boolean} Whether the ambient context has a live backend.
   */
  DeviceExists()
  {
    return Tr2RenderContext_GetMainThreadRenderContext().IsValid();
  }

  /**
   * The Blue-exposed spelling of `DeviceExists`.
   *
   * TWO NAMES FOR ONE METHOD, AND BOTH ARE CARBON'S. The C++ method is
   * `DeviceExists` (`TriDevice.h:209`); `TriDevice_Blue.cpp` exposes it to
   * script as `DoesD3DDeviceExist`, which is why the generated schema carries
   * both. The alias forwards rather than being the implementation, so there is
   * one body to be wrong.
   *
   * @implemented
   * @returns {boolean} Whether the ambient context has a live backend.
   */
  DoesD3DDeviceExist()
  {
    return this.DeviceExists();
  }

  /**
   * Releases the device's resources and the ambient render context with it
   * (`TriDevice.cpp:480-487`).
   *
   * @implemented
   * @returns {TriDevice} This device.
   * @carbon
   */
  DestroyRenderContext()
  {
    if (this.DeviceExists())
    {
      this.ReleaseDeviceResources(TriStorageFlags.TRISTORAGE_ALL);
      Tr2RenderContext.DestroyMainThreadRenderContext();
    }
    this._hasDevice = false;
    return this;
  }

  /**
   * Releases device storage before a device is reset or replaced
   * (`TriDevice.cpp:493-596`): every registered resource's
   * `ReleaseResources`, then the effect state manager's and the renderer's
   * releases (`:528-529`), then every abstraction-layer resource of that
   * memory class (`DestroyDeviceResources`, `:592`), then the render
   * context's own device objects (`:594`).
   *
   * Carbon's Python `OnInvalidate` walk (`:531-590`) has no counterpart: there
   * is no Python here.
   *
   * @adapted Carbon guards against a resource unregistering itself mid-iteration with an
   *   s_resourcesToBeRemoved set and an s_iteratingForRelease flag; iterating over a copy of
   *   the registry answers the same problem without two statics to keep in step. Carbon also
   *   logs a warning for a null entry, which this registry cannot hold because
   *   RegisterResource refuses it at the door.
   * @param {number} [storage] A `TriStorage` mask.
   * @returns {TriDevice} This device.
   * @carbon
   */
  ReleaseDeviceResources(storage = TriStorageFlags.TRISTORAGE_ALL)
  {
    // Trinity's registry, walked as a copy: a release may unregister. A scene-content
    // resource drops back to NONE and keeps its entry, so the prepare walk below, or its
    // next use, prepares it again.
    const registered = TriDevice.GetResourcesRegistered();
    for (let i = 0; i < registered.length; i++)
    {
      registered[i].ReleaseResources(storage);
      if (registered[i]._state === Tr2DeviceResourceState.PREPARED) registered[i]._state = Tr2DeviceResourceState.NONE;
    }

    for (const resource of TriDevice.resources.GetResourcesStored()) resource.ReleaseResources(storage);

    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    renderContext.GetEffectStateManager().ReleaseDeviceResources(storage);
    Tr2Renderer.releaseDeviceResources(storage);

    // TriStorage bits are Tr2ALMemoryType bits (VIDEO 1, MANAGED 2).
    DestroyDeviceResources(storage);
    renderContext.GetRenderContextAL().ReleaseDeviceResources();
    return this;
  }

  /**
   * Rebuilds every registered resource after a device comes up
   * (`TriDevice.cpp:1038-1059`).
   *
   * @adapted Carbon's third step is RebuildDeviceResourcesInPython, which has no
   *   counterpart: there is no Python here and no second resource registry to rebuild.
   * @returns {TriDevice} This device.
   * @carbon
   */
  PrepareDeviceResources()
  {
    // Trinity's registry: a resource a prepare registers is prepared on its own use.
    const registered = TriDevice.GetResourcesRegistered();
    for (let i = 0; i < registered.length; i++)
    {
      registered[i].PrepareResources();
    }

    for (const resource of TriDevice.resources.GetResourcesStored()) resource.PrepareResources();

    Tr2Renderer.prepareDeviceResources();
    return this;
  }

  /** Latest optional active-frame tick; the device-resource lifecycle's clock. */
  static activeTime = 0;

  /**
   * The device-resource lifecycle: Carbon's static registry (TriDevice.h:262-266) and what is ours around it,
   * use stamps, tick preparation and idle purge. Static, as Carbon's registry is, so it exists before a device is
   * attached.
   *
   * @type {CjsTriDeviceResources}
   */
  static resources = new CjsTriDeviceResources(this);

  /**
   * Carbon: TriDevice::RegisterResource (trinity/trinity/TriDevice.cpp:1086-1090).
   *
   * @adapted Forwards to the device-resource lifecycle (`TriDevice.resources.Add`), which holds the registry.
   * @param {Tr2DeviceResource} resource The resource.
   * @returns {void}
   * @carbon
   */
  static RegisterResource(resource)
  {
    TriDevice.resources.Add(resource);
  }

  /**
   * @adapted Exposes the native static registry through the active device.
   * @param {Tr2DeviceResource} resource The resource.
   * @returns {void}
   * @carbon
   */
  RegisterResource(resource)
  {
    TriDevice.resources.Add(resource);
  }

  /**
   * Carbon: TriDevice::UnregisterResource (trinity/trinity/TriDevice.cpp:1092-1104).
   *
   * @adapted Forwards to `TriDevice.resources.Remove`, which also has the resource release its device objects. It
   *   does not delete the resource: its holder does, through the desMan.
   * @param {Tr2DeviceResource} resource The resource.
   * @returns {void}
   * @carbon
   */
  static UnregisterResource(resource)
  {
    TriDevice.resources.Remove(resource);
  }

  /**
   * @adapted Exposes the native static registry through the active device.
   * @param {Tr2DeviceResource} resource The resource.
   * @returns {void}
   * @carbon
   */
  UnregisterResource(resource)
  {
    TriDevice.resources.Remove(resource);
  }

  /**
   * Carbon: TriDevice::GetResourcesRegistered (trinity/trinity/TriDevice.cpp:1061-1065).
   *
   * @adapted Forwards to `TriDevice.resources.GetResourcesRegistered`, which returns a fresh array.
   * @returns {Tr2DeviceResource[]} The registered resources.
   * @carbon
   */
  static GetResourcesRegistered()
  {
    return TriDevice.resources.GetResourcesRegistered();
  }

  /**
   * The registered device resources, read from the static registry.
   *
   * @adapted Exposes the native static registry through the active device.
   * @returns {Tr2DeviceResource[]} What the static `GetResourcesRegistered` returns.
   * @carbon
   */
  GetResourcesRegistered()
  {
    return TriDevice.GetResourcesRegistered();
  }

  /**
   * Hands the present parameters to the ambient render context
   * (`TriDevice.cpp:1019-1037`).
   *
   * The early return is Carbon's: a software device with no output window has
   * nothing to present to, and saying so is not a failure.
   *
   * @adapted the failed HRESULT is logged through CcpLog; Carbon's separate
   *   LogAllLiveResources video-memory inventory is still unavailable here.
   * @param {number} adapter Which adapter.
   * @param {object} presentParameters A `Tr2PresentParametersAL`.
   * @returns {boolean} Whether the parameters were accepted.
   * @carbon
   */
  SetPresentParameters(adapter, presentParameters)
  {
    if (!this._hwnd && presentParameters.software) return true;

    const al = Tr2RenderContext_GetMainThreadRenderContext().GetRenderContextAL();
    const result = al ? al.SetPresentParameters(adapter, presentParameters) : ALResult.S_OK;

    if (Failed(result))
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Device Reset failed: 0x%X", result);
      return false;
    }
    return true;
  }

  /** Carbon's function-static s_deviceLostCount (`TriDevice11.cpp:49`). */
  static _deviceLostCount = 0;

  /**
   * Whether the device was removed and is not yet replaced (`TriDevice.h:193-196`).
   *
   * @implemented
   * @returns {boolean} Carbon's mDeviceLost.
   * @carbon
   */
  IsDeviceLost()
  {
    return this._deviceLost;
  }

  /**
   * Replaces the device when a reset is not enough (`TriDevice.cpp:340-420`):
   * release everything, create the device, take the new parameters, then
   * `InitD3DDevice` and `PrepareDeviceResources`.
   *
   * @adapted the render context is kept rather than destroyed and rebuilt (see
   *   HandleRenderTick), so the device is created through the kept abstraction
   *   layer's `CreateDevice`. `Tr2SyncToGpu::Flush` and the display-mode read have no
   *   counterpart here. A creation still
   *   pending (`E_DEVICELOST`, WebGPU's asynchronous device request) returns
   *   false without logging, so the next tick asks again.
   * @param {number} adapter Which adapter.
   * @param {*} hWnd The output window; a canvas here.
   * @param {object|null} pp Present parameters, or null for the current ones.
   * @returns {boolean} Whether a device now exists.
   * Carbon declaration: TriDevice::ChangeDevice (trinity/trinity/TriDevice.h:98).
   * @carbon
   */
  ChangeDevice(adapter, hWnd, pp)
  {
    let resetOnly = true;
    const adaptersChanged = adapter !== this.adapter;
    if (!this.DeviceExists() || hWnd !== this._hwnd || adaptersChanged)
    {
      resetOnly = false; // reset is not enough, we need to recreate the device.
    }

    if (!pp) pp = this._presentParam;

    if (resetOnly && this.ResetDevice(adapter, pp)) return true;

    if (this.DeviceExists()) this.ReleaseDeviceResources(TriStorageFlags.TRISTORAGE_ALL);

    // cpp:374: the upscaling technique, then the device.
    this.CreateUpscalingTechnique(adapter);
    const result = Tr2RenderContext_GetMainThreadRenderContext().GetRenderContextAL().CreateDevice(pp);
    if (Failed(result))
    {
      if (result !== ALResult.E_DEVICELOST)
      {
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Failed to create device: 0x%X", result);
      }
      return false;
    }

    this.adapter = adapter;
    this._hwnd = hWnd;
    this.width = pp.mode.width;
    this.height = pp.mode.height;
    this._presentParam = pp;

    if (!this.SetPresentParameters(this.adapter, this._presentParam)) return false;

    this.InitD3DDevice();
    if (adaptersChanged || this.supportedUpscalingTechniques.length === 0)
    {
      this.UpdateAvailableUpscalingTechniques();
    }
    this.PrepareDeviceResources();

    return true;
  }

  /**
   * Resets the existing device in place (`TriDevice.cpp:872-930`): release the
   * video-memory resources, re-apply the present parameters, then
   * `InitD3DDevice` and `PrepareDeviceResources`.
   *
   * @adapted Carbon's reentrancy guard and `SetResourceCreationAllowed`
   *   toggling are not ported (resource creation follows device validity here,
   *   see `Tr2Renderer.IsResourceCreationAllowed`), nor is the display-mode
   *   re-read.
   * @param {number} [adapter] Which adapter.
   * @param {object|null} [pp] Present parameters, or null for the current ones.
   * @returns {boolean} Whether the reset succeeded.
   * @carbon
   */
  ResetDevice(adapter = this.adapter, pp = null)
  {
    this.ReleaseDeviceResources(TriStorageFlags.TRISTORAGE_VIDEOMEMORY);

    if (!this.DeviceExists())
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Device Reset: No device available");
      return false;
    }

    if (!pp) pp = this._presentParam;

    if (!this.SetPresentParameters(adapter, pp)) return false;

    this.width = pp.mode.width;
    this.height = pp.mode.height;
    this._presentParam = pp;

    if (!this.InitD3DDevice())
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Device Reset: Failed to initialize device");
      return false;
    }

    this.adapter = adapter;
    this.PrepareDeviceResources();
    return true;
  }

  /**
   * Fills in the default viewport once a device exists
   * (`TriDevice.cpp:315-338`).
   *
   * @adapted Carbon also reads the adapter display mode into mDisplayMode when there is an
   *   output window or the device is not software. That enumeration has no browser counterpart
   *   - see CreateSimpleDevice - so the viewport half is ported and the display-mode half is
   *   not.
   * @returns {boolean} False when there is no device to describe.
   * @carbon
   */
  InitD3DDevice()
  {
    if (!this.DeviceExists()) return false;

    this.viewport.x = 0;
    this.viewport.y = 0;
    this.viewport.width = this.width;
    this.viewport.height = this.height;
    this.viewport.minZ = 0;
    this.viewport.maxZ = 1;

    this._deviceLost = false;
    this._hasDevice = true;
    return true;
  }

  /**
   * Creates a device and starts ticking it (`TriDevice.cpp:230-312`).
   *
   * THE LAST LINE IS THE POINT: `BeOS->RegisterForTicks( this, TRINITY )`. A
   * device that was never created is never ticked, which is why the animation
   * clock sat at zero before this existed.
   *
   * FULLSCREEN IS REFUSED, and that is the one genuine platform limitation
   * here. Carbon reads the adapter's current display mode and adopts its
   * format and refresh rate (`cpp:252-262`); a browser cannot enumerate display
   * modes and its Fullscreen API does not change one, so there is nothing
   * truthful to put in those fields. Windowed and adapterless creation are
   * complete.
   *
   * @adapted CreateUpscalingTechnique and the nvperfhud accommodation have no
   *   backend implementation here. Device-creation failure is logged through
   *   CcpLog; display-mode enumeration remains the explicit refusal above.
   * @param {*} hwnd The output window; a canvas here.
   * @param {number} width Back-buffer width.
   * @param {number} height Back-buffer height.
   * @param {number} [type] A `TriDevice.DeviceScreenType`.
   * @param {number} [presentInterval] A `PresentInterval`.
   * @param {number} [adapter] Which adapter.
   * @returns {boolean} Whether a device now exists.
   * Carbon declaration: TriDevice::CreateSimpleDevice (trinity/trinity/TriDevice.h:116).
   * @carbon
   */
  CreateSimpleDevice(
    hwnd,
    width,
    height,
    type = TriDevice.DeviceScreenType.WINDOWED,
    presentInterval = this.presentationInterval,
    adapter = 0
  )
  {
    // Clean out the old resources and the old device, if there is one.
    this.DestroyRenderContext();

    if (type === TriDevice.DeviceScreenType.FULLSCREEN)
    {
      throw new Error(
        "TriDevice.CreateSimpleDevice cannot create a FULLSCREEN device: "
        + "adapter display-mode enumeration is not available in CarbonEngineJS."
      );
    }

    const pp = {
      ...(this._presentParam ?? {}),
      mode: { ...(this._presentParam !== null ? this._presentParam.mode : {}), width, height },
      outputWindow: hwnd,
      software: this.deviceType === TriDevice.DeviceType.DEVICE_TYPE_SOFTWARE,
      windowed: type === TriDevice.DeviceScreenType.WINDOWED,
      presentInterval,
      variableRefreshRateSupported: this.IsVariableRefreshRateSupported()
    };

    // Carbon: CreateUpscalingTechnique( adapter ) then CreateDeviceInt, the
    // abstraction layer's CreateDevice (cpp:274-275).
    this.CreateUpscalingTechnique(adapter);
    Tr2RenderContext_GetMainThreadRenderContext().GetRenderContextAL().CreateDevice(pp);

    if (!this.DeviceExists())
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Failed to create compatible device!");
      return false;
    }

    this._presentParam = pp;
    this.width = width;
    this.height = height;
    this._hwnd = hwnd;
    this._deviceLost = false;

    // Tr2VideoAdapterInfo::AreAdaptersDifferent (cpp:288). Adapters are indices
    // here, so the comparison is the identity Carbon's helper performs.
    const adapterChanged = adapter !== this.adapter;
    this.adapter = adapter;

    if (type !== TriDevice.DeviceScreenType.NO_ADAPTER
      && !this.SetPresentParameters(this.adapter, this._presentParam))
    {
      return false;
    }

    if (!this.InitD3DDevice()) return false;

    if (adapterChanged || this.supportedUpscalingTechniques.length === 0)
    {
      this.UpdateAvailableUpscalingTechniques();
    }

    this.PrepareDeviceResources();

    // Carbon ends with BeOS->RegisterForTicks( this, TRINITY ) (TriDevice.cpp:310);
    // Trinity registers for the tick here and forwards it (CjsTrinity.OnTick).
    return true;
  }

  /**
   * Adopts present parameters supplied by the application, and starts or stops
   * ticking accordingly (`ITriDevice::SetPresentation`, `TriDevice.cpp:669-685`).
   *
   * Carbon's own comment is "Called from the App to set some attributes", and
   * passing null is how the App says it is done: that branch tears the device
   * down and unregisters it.
   *
   * @implemented
   * @param {number} adapter Which adapter.
   * @param {object|null} presentParameters A `Tr2PresentParametersAL`, or null.
   * @returns {boolean} True, as Carbon's does unconditionally.
   * @carbon
   */
  SetPresentation(adapter, presentParameters)
  {
    if (presentParameters)
    {
      this.adapter = adapter;
      this._presentParam = presentParameters;
      this._hwnd = presentParameters.outputWindow;
      this.width = presentParameters.mode.width;
      this.height = presentParameters.mode.height;
      // Carbon registers the device for ticks here (TriDevice.cpp:678); Trinity owns the tick.
    }
    else
    {
      this.InvalidateAndUnregisterForTicks();
    }
    return true;
  }

  /**
   * The present parameters this device holds, or null.
   *
   * Adapted: Carbon's mPresentParam is a member its own methods read directly; a private
   * field needs an accessor for a host to see what the device was created with.
   *
   * @returns {object|null} A `Tr2PresentParametersAL`.
   */
  GetPresentParameters()
  {
    return this._presentParam;
  }

  /**
   * The output window this device presents to, or null.
   *
   * Adapted: Carbon's mHwnd is a member its own methods read directly; same reason as
   * GetPresentParameters.
   *
   * @returns {*} The window, a canvas here.
   */
  GetOutputWindow()
  {
    return this._hwnd;
  }

  /**
   * Registers a callback to run after the update, before the frame
   * (`TriDevice.cpp:1189-1192`).
   *
   * @implemented
   * @param {Function} callback The callback, run once.
   * @param {*} [context] Passed back to it.
   * @returns {void}
   * @carbon
   */
  AddPostUpdateCallback(callback, context = null)
  {
    this._postUpdateCallbacks.Add(callback, context);
  }

  // ==========================================================================
  // THE TICK BODY. Source: TriDevice.cpp:840-845, TriDeviceStub.cpp:16-28.
  // ==========================================================================

  /**
   * The simulation half of the tick (`TriDevice.cpp:444-477`): update every
   * playing curve set, and drop the ones that finished.
   *
   * ITERATED OVER A COPY, as Carbon does and for the reason Carbon gives: a
   * curve set finishing can add curve sets to this list.
   *
   * @adapted Carbon opens with TriSrand( simTime ), seeding its global random stream so a
   *   frame is reproducible from its simulation time; the math layer's random is not a
   *   seedable global, so there is nothing to seed. The BlueList refcount dance around Remove
   *   has no counterpart either, because a JS array holds no references to release.
   * @param {number} realTime Time since the client started, in 100ns ticks.
   * @param {number} simTime The same, for simulation.
   * @returns {TriDevice} This device.
   * @carbon
   */
  Update(realTime, simTime)
  {
    // Carbon updates a copy, since a finishing curve set may add curve sets (TriDevice.cpp:452-463); the copy reuses one
    // array.
    const copy = TriDevice._curveSetsScratch;
    const count = this.curveSets.length;
    for (let i = 0; i < count; i++) copy[i] = this.curveSets[i];
    for (let i = 0; i < count; i++)
    {
      copy[i].Update__RealTimeSimTime(realTime, simTime);
      copy[i] = null;
    }

    // Carbon removes the curve sets that stopped, in place (TriDevice.cpp:465-475).
    for (let i = 0; i < this.curveSets.length;)
    {
      if (!this.curveSets[i].IsPlaying()) this.curveSets.Remove(i);
      else i++;
    }
    return this;
  }

  /**
   * The render half of the tick (`TriDeviceStub.cpp:16-28`).
   *
   * PRESENTATION IS HERE, AND IT IS BEFORE THE FRAME. The previous frame is
   * presented at the top of THIS tick, then the new one is rendered - which is
   * what overlaps CPU and GPU work, and why `Render` does not present.
   *
   * DEVICE LOSS FOLLOWS CARBON'S DX PATH (`TriDevice11.cpp:43-110`,
   * `TriDevice12.cpp:290-315`): on removal, call `onDeviceRemoved`, release
   * every device resource and mark the device lost; every later tick tries
   * `ChangeDevice` until a device exists again.
   *
   * Adapted, two divergences:
   * 1. The main render context and its abstraction layer are KEPT, not
   *    destroyed (Carbon calls `Tr2RenderContext::DestroyMainThreadRenderContext`
   *    and `CreateDeviceInt` builds a new one). The host composes the WebGPU
   *    abstraction layer and nothing in the runtime can build one again, so the
   *    kept layer replaces its own device instead.
   * 2. Removal is learned from the layer's `IsValid`, not from
   *    `GetDeviceRemovedReason`, which the neutral layer does not have; and the
   *    replacement spans ticks, because WebGPU creates devices asynchronously.
   * The callback's reason is `E_DEVICELOST` and its message a fixed string:
   * there is no HRESULT, `BeGetErrorMessage`, GPU marker or page-fault report
   * here, so marker and resource description are empty.
   *
   * @adapted the two divergences above: the context is kept, and removal is learned from IsValid across ticks.
   * @param {number} realTime Time since the client started, in 100ns ticks.
   * @param {number} simTime The same, for simulation.
   * @returns {TriDevice} This device.
   * @carbon
   */
  HandleRenderTick(realTime, simTime)
  {
    // TriDevice12.cpp:308-315: a lost device is replaced before anything else.
    if (this._deviceLost)
    {
      this.ChangeDevice(this.adapter, this._hwnd, null);
      return this;
    }

    // TriDevice12.cpp:323-327.
    if (this.ShouldSkipFrame())
    {
      this.Throttle();
      return this;
    }

    // A device this one made that is no longer valid has been removed.
    if (this._hasDevice && !this.DeviceExists())
    {
      TriDevice._deviceLostCount += 1;
      const onDeviceRemoved = BlueScriptCallback.from(this.onDeviceRemoved);
      if (onDeviceRemoved && onDeviceRemoved.IsValid())
      {
        onDeviceRemoved.CallVoid(ALResult.E_DEVICELOST, "Device lost", TriDevice._deviceLostCount, "", "", "");
      }
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Device removed, reason: 0x%x", ALResult.E_DEVICELOST);

      this.ReleaseDeviceResources(TriStorageFlags.TRISTORAGE_ALL);
      this._deviceLost = true;
      return this;
    }

    if (this._renderJobs !== null) this._renderJobs.RunUpdate(realTime, simTime);

    // Carbon's BlueCallbackMan runs one callback a tick (TriDeviceStub.cpp:23, CallbackMan.cpp:306-319).
    this._postUpdateCallbacks.Update();

    // TriDevice12.cpp:358-362.
    const presentZone = TelemetryZone.begin(TrinityTelemetryCategory(), g_ccpStatistics_presentTime.GetName());
    const presentStopwatchStart = CcpStatisticsStopwatch.begin();
    Tr2RenderContext_GetMainThreadRenderContext().Present();
    CcpStatisticsStopwatch.end(g_ccpStatistics_presentTime, presentStopwatchStart);
    TelemetryZone.end(presentZone);

    this.Render();
    return this;
  }

  /**
   * Carbon's `ISimTimeRebaseNotify` half (`TriDevice.cpp:848-851`): the
   * simulation clock was MOVED, so carry the device's copy with it.
   *
   * @implemented
   * @param {number} oldTime The simulation time before the move.
   * @param {number} newTime The simulation time after it.
   * @returns {TriDevice} This device.
   * @carbon
   */
  OnSimClockRebase(oldTime, newTime)
  {
    this.simTime += newTime - oldTime;
    return this;
  }

  /**
   * Carbon: ~TriDevice (trinity/trinity/TriDevice.cpp:224-228): clears m_scene and unregisters for sim-time rebase.
   *
   * @adapted No UnregisterForSimTimeRebase: the constructor's registration (cpp:214) is not made, because
   *   BlueOS.RegisterForSimTimeRebase is unsupported in the browser.
   * @returns {void}
   */
  _Destructor()
  {
    this.scene = null;
  }

  /**
   * Creates an upscaling context on the main-thread render context, reusing `existingContext` when one is given, and
   * answers its id (TriDevice.cpp:1354-1373).
   *
   * @adapted Carbon's Tr2RenderContext is its AL context, so the call goes through GetRenderContextAL();
   *   Tr2UpscalingAL::UpscalingContextParams is not in the AL, so the params are a record of its members
   *   (Tr2UpscalingAL.h:110-121); an unassigned Be::Optional is undefined
   * @param {number} displayWidth The display width.
   * @param {number} displayHeight The display height.
   * @param {number} sourceFormat A `PixelFormat`.
   * @param {number} depthFormat A `DepthStencilFormat`.
   * @param {boolean} allowFramegen Whether frame generation is allowed.
   * @param {number} [existingContext] A context id to reuse.
   * @returns {number} The context's id, or `INVALID_UPSCALING_CONTEXT_ID` when none is created.
   * @carbon
   */
  CreateUpscalingContext(displayWidth, displayHeight, sourceFormat, depthFormat, allowFramegen, existingContext)
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext().GetRenderContextAL();

    const params = {
      displayWidth,
      displayHeight,
      sourceFormat,
      depthFormat,
      allowFramegen,
      renderContext
    };

    const context = renderContext.CreateUpscalingContext(params, existingContext !== undefined ? existingContext : INVALID_UPSCALING_CONTEXT_ID);
    if (context)
    {
      return context.GetID();
    }
    return INVALID_UPSCALING_CONTEXT_ID;
  }

  /**
   * Deletes an upscaling context on the main-thread render context (TriDevice.cpp:1375-1380).
   *
   * @adapted Carbon's Tr2RenderContext is its AL context, so the call goes through GetRenderContextAL()
   * @param {number} contextID The context id.
   * @returns {void}
   * @carbon
   */
  DeleteUpscalingContext(contextID)
  {
    Tr2RenderContext_GetMainThreadRenderContext().GetRenderContextAL().DeleteUpscalingContext(contextID);
  }

  /**
   * The render dimensions of an upscaling context, or (-1, -1) when upscaling is off or the context does not exist
   * (TriDevice.cpp:1382-1397).
   *
   * @adapted Carbon's Tr2RenderContext is its AL context, so the call goes through GetRenderContextAL();
   *   Tr2UpscalingContextAL's out-parameter GetRenderDimensions is a returned { width, height }
   * @param {number} upscalingContextId The context id.
   * @returns {vec2} The render width and height.
   * @carbon
   */
  GetRenderResolution(upscalingContextId)
  {
    const out = vec2.fromValues(-1, -1); // alloc: returned by value to the Blue caller
    if (this.upscalingTechnique !== UpscalingTechnique.NONE)
    {
      const upscalingContext = Tr2RenderContext_GetMainThreadRenderContext().GetRenderContextAL().GetUpscalingContext(upscalingContextId);

      if (upscalingContext !== null)
      {
        const { width, height } = upscalingContext.GetRenderDimensions();
        vec2.set(out, width, height);
      }
    }
    return out;
  }

  /**
   * Releases every device resource, sets the present parameters again and prepares the resources
   * (TriDevice_Blue.cpp:15-20).
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  RefreshDeviceResources()
  {
    this.ReleaseDeviceResources(TriStorageFlags.TRISTORAGE_ALL);
    this.SetPresentParameters(this.adapter, this._presentParam);
    this.PrepareDeviceResources();
  }

  /**
   * The backend-neutral frame body (`TriDevice.cpp:1151-1187`).
   *
   * THE ORDER IS THE CONTRACT, and two parts of it are load bearing:
   *
   * - the bracket is ASYMMETRIC. `EndRenderContext` rewinds the per-object
   *   pool before ending the scene, so every transient payload leased during
   *   the frame dies inside the bracket that leased it;
   * - PRESENTATION IS NOT HERE. The previous frame is presented at the top of
   *   the NEXT tick, which is what overlaps CPU and GPU work.
   *
   * ONE CARBON STEP IS MISSING, and it is absent rather than reworked:
   * `Tr2SyncToGpu::GetInstance().Tick()` has no port at all. It is named here
   * so the gap is visible at the site that needs it.
   *
   * @adapted Tr2SyncToGpu is unported, so its call is absent from the body.
   *   Everything else is Carbon's order verbatim.
   * @returns {boolean} True, as Carbon's does.
   */
  Render()
  {
    this.Throttle();

    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();

    // Tr2SyncToGpu::GetInstance().Tick() belongs here - unported.

    if (this.viewport) renderContext.SetViewport(this.viewport);

    Tr2GpuProfiler.GetProfiler().BeginFrame(Tr2Renderer.GetCurrentFrameCounter());

    renderContext.ResetSkippedBatchCount();
    Tr2Renderer.BeginFrame();
    Tr2Renderer.BeginRenderContext();
    Tr2Renderer.ReserveQuadListIndexBuffer(0);

    if (this._renderJobs !== null) this._renderJobs.Run(this.realTime, this.simTime);

    Tr2GpuProfiler.GetProfiler().EndFrame();

    Tr2Renderer.EndRenderContext();
    Tr2Renderer.EndFrame();

    return true;
  }

  /**
   * Sleeps the frame when the window is out of focus, hidden, or the machine
   * is thermally throttled (`TriDevice.cpp:1227-1260`).
   *
   * Adapted: Carbon throttles by blocking the render thread with CcpThreadSleep and by
   * shrinking the TBB thread pool. A browser has neither: blocking the main thread is what a
   * frame budget is trying to avoid, and requestAnimationFrame already stops delivering
   * frames to a hidden document, which is the case this exists for. Kept as a call site so
   * the frame body is Carbon's order and a host that CAN throttle has somewhere to do it.
   *
   * @notSupported a browser cannot sleep the main thread or resize a thread pool, and requestAnimationFrame already pauses a hidden page
   * @returns {void}
   * @carbon
   */
  Throttle()
  {
  }

  /**
   * Whether this tick draws nothing (`TriDevice.cpp:1262-1276`): while the window is hidden, all but one tick in 50, since
   * the update still has work to do now and then; and while the GPU is behind.
   *
   * @adapted the GPU check is ours. Carbon blocks in Present until an earlier frame is done (MetalWorkQueue.mm:557,
   *   Tr2PrimaryRenderContextDx12.cpp:972); JavaScript cannot block, so the frame is not started.
   * @returns {boolean} Whether to skip the frame.
   * @carbon
   */
  ShouldSkipFrame()
  {
    if (this.allowThrottling && this.GetThrottling(ThrottlingReason.WINDOW_HIDDEN))
    {
      s_tickCounter = (s_tickCounter + 1) % 50;
      if (s_tickCounter !== 0) return true;
    }
    return Tr2RenderContext_GetMainThreadRenderContext().IsFrameLimitReached();
  }

  /**
   * Turns one reason for throttling on or off (`TriDevice.cpp:1278-1288`).
   *
   * @implemented
   * @param {number} reason A `TriDevice.ThrottlingReason` value.
   * @param {boolean} on Whether it applies.
   * @returns {void}
   * @carbon
   */
  SetThrottling(reason, on)
  {
    if (on) this.throttlingState |= reason;
    else this.throttlingState &= ~reason;
  }

  /**
   * Whether a reason for throttling applies (`TriDevice.cpp:1290-1293`).
   *
   * @implemented
   * @param {number} reason A `TriDevice.ThrottlingReason` value.
   * @returns {boolean} Whether it is on.
   * @carbon
   */
  GetThrottling(reason)
  {
    return (this.throttlingState & reason) !== 0;
  }

  /**
   * The render jobs the frame body runs (`TriDevice.cpp:1119-1122`).
   *
   * @implemented
   * @param {object|null} renderJobs A `Tr2RenderJobs`, or null to detach.
   * @returns {TriDevice} This device.
   */
  SetRenderJobs(renderJobs)
  {
    this._renderJobs = renderJobs ?? null;
    return this;
  }

  /**
   * The render jobs installed on this device, or null.
   *
   * Adapted: Carbon's m_renderJobs is a member the frame body reads directly; a private
   * field needs an accessor for anyone else to see what is installed.
   *
   * @returns {object|null} The installed `Tr2RenderJobs`.
   */
  GetRenderJobs()
  {
    return this._renderJobs;
  }

  /**
   * Carbon m_renderJobs (TriDevice.h:311).
   *
   * @carbon
   */
  _renderJobs = null;

  /**
   * Carbon method GetRenderingPlatformID (MAP_METHOD_AND_WRAP).
   *
   * @param {...*} args Carbon's arguments; unused, the method throws.
   * @throws {Error} Always.
   * @notImplemented not yet ported: returns TRINITY_PLATFORM
   */
  GetRenderingPlatformID(...args)
  {
    throw new Error("TriDevice.GetRenderingPlatformID is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon method SupportsRenderTargetFormat (MAP_METHOD_AND_WRAP).
   *
   * @param {...*} args Carbon's arguments; unused, the method throws.
   * @throws {Error} Always.
   * @notImplemented not yet ported: asks Tr2VideoAdapterInfo whether the format is supported as a render target, on
   *   mAdapter when the main-thread render context is valid and on DEFAULT_ADAPTER otherwise
   */
  SupportsRenderTargetFormat(...args)
  {
    throw new Error("TriDevice.SupportsRenderTargetFormat is not implemented in CarbonEngineJS.");
  }

  /**
   * Whether the adapter supports a variable refresh rate (G-Sync, FreeSync).
   *
   * @adapted Carbon asks the adapter through DXGI. A browser is never told whether the
   *   display has a variable refresh rate - requestAnimationFrame reports no such thing - so
   *   the only truthful answer is no. Constant rather than a refusal because
   *   CreateSimpleDevice records it in the present parameters on every creation, and a device
   *   that cannot be created is worse than one that reports a capability it does not have.
   * @returns {boolean} False.
   */
  IsVariableRefreshRateSupported()
  {
    return false;
  }

  /** g_raytracingEnabled (TRI_REGISTER_SETTING "raytracingEnabled", TriDevice.cpp:136-137), true by default. */
  @be.setting({
    name: "raytracingEnabled",
    category: SettingCategory.DEVICE
  })
  static raytracingEnabled = true;

  /**
   * Whether raytracing is enabled and the render context supports it (TriDevice.cpp:1399-1403).
   *
   * @implemented
   * @returns {boolean} True when both hold.
   * @carbon
   */
  SupportsRaytracing()
  {
    return TriDevice.raytracingEnabled && Tr2RenderContext_GetMainThreadRenderContext().GetCaps().SupportsRaytracing();
  }

  /**
   * Carbon: TriDevice::CreateUpscalingTechnique (trinity/trinity/TriDevice.cpp:1330-1344): enables the device's
   * upscaling technique on the render context, then takes back what was applied.
   *
   * @adapted the render-scale technique (CjsRenderScaleUpscalingTechnique) is enabled where the device asks for none. It makes
   *   no context while the cjsRenderScale setting is 1, so a view renders exactly as with none, and the setting can
   *   change while the page runs.
   * @param {number} adapter The adapter.
   * @returns {void}
   */
  CreateUpscalingTechnique(adapter)
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext().GetRenderContextAL();
    const technique = this.upscalingTechnique === UpscalingTechnique.NONE ? UpscalingTechnique.CJS_RENDER_SCALE : this.upscalingTechnique;

    if (renderContext.EnableUpscaling(technique, this.upscalingSetting, this.frameGeneration, adapter) !== UpscalingResult.OK)
    {
      CcpLog.CCP_LOGWARN_CH(CcpLog.GetModuleChannel("trinity"), "Could not enable upscaling");
    }
    // What was applied, when the request was refused or corrected.
    const setup = renderContext.GetUpscalingSetup();
    this.upscalingTechnique = setup.technique;
    this.upscalingSetting = setup.setting;
    this.frameGeneration = setup.frameGeneration;

    this._upscalingChanged = false;
  }

  /**
   * Stores the upscaling technique, setting and frame generation flag, and marks a change when any differs
   * (TriDevice.cpp:1346-1352).
   *
   * @implemented
   * @param {number} technique A `UpscalingTechnique`.
   * @param {number} setting A `UpscalingSetting`.
   * @param {boolean} frameGeneration Whether frame generation is on.
   * @returns {void}
   * @carbon
   */
  SetUpscaling(technique, setting, frameGeneration)
  {
    this._upscalingChanged = technique !== this.upscalingTechnique || setting !== this.upscalingSetting || frameGeneration !== this.frameGeneration;
    this.upscalingTechnique = technique;
    this.upscalingSetting = setting;
    this.frameGeneration = frameGeneration;
  }

  /**
   * The main-thread render context (TriDevice.cpp:1108-1112).
   *
   * @implemented
   * @returns {Tr2RenderContext} The context.
   * @carbon
   */
  GetRenderContext()
  {
    return Tr2RenderContext_GetMainThreadRenderContext();
  }

  /**
   * Refreshes the list of upscaling techniques this adapter offers
   * (`TriDevice.cpp:1330` and the DX12 backends).
   *
   * @adapted Carbon enumerates DLSS, FSR and XeSS through vendor SDKs. No backend here
   *   offers any of them, so the list is empty - which is the truthful answer, not a stub.
   *   SetUpscaling still REFUSES, because that is the verb where a caller asks for upscaling
   *   and would otherwise be silently given none. CreateSimpleDevice calls this on every
   *   creation, so a refusal here would break device creation to report a capability nobody
   *   asked for.
   * @returns {TriDevice} This device.
   */
  UpdateAvailableUpscalingTechniques()
  {
    // TriDevice.cpp:1304.
    this.supportedUpscalingTechniques.clear();
    return this;
  }

  /** One hour - the animation-clock recenter period. */
  static ANIMATION_TIME_MAX = 3600;

  static PresentInterval = PresentInterval;

  /** @carbon */
  static SwapEffect = SwapEffect;

  static UpscalingSetting = UpscalingSetting;

  static UpscalingTechnique = UpscalingTechnique;

}

// Registered as Carbon registers it (trinity/trinity/TriDevice_Blue.cpp:164).
blue.enums.Create("trinity.TriDevice.DeviceType", TriDevice.DeviceType, {
  exposedName: "TriDeviceType", exposure: EnumRegistrationType.ENUM_REG_ENUM_OBJECT_ON_MODULE,
  chooser: [
    { name: "HARDWARE", value: TriDevice.DeviceType.DEVICE_TYPE_HARDWARE, description: "Hardware device" },
    { name: "SOFTWARE", value: TriDevice.DeviceType.DEVICE_TYPE_SOFTWARE, description: "Software device" }
  ]
});
