import { CjsGraph } from "../../../global/graph/CjsGraph.js";
import { exposure as be } from "#be";
import { IRoot } from "../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/TriDevice.h
import { DestroyGlobalGpuResourcePool, Tr2GpuResourcePool } from "../Tr2GpuResourcePool/Tr2GpuResourcePool.js";
// Hand-maintained from Carbon source. Unimplemented backend methods here are
// unported Carbon behaviour, not a boundary: Carbon holds its handles on this
// class and calls the AL from it.
import * as CcpLog from "../../../global/logging/ccpLog.js";
import { meta, SettingApplies, SettingCategory, type } from "#schema";
import { getRegisteredConstructor } from "../../../global/blueexposure/registry.js";
import { PresentInterval, SwapEffect, UpscalingSetting, UpscalingTechnique } from "#consts/render-context";
import {
  convertProjectionCoordToWorldPickRay,
  screenToProjection
} from "../view/pickRay.js";
import { blue, BlueScriptCallback, EnumRegistrationType, IBlueEvents, ISimTimeRebaseNotify, BlueList } from "#blue";
import { TriStorageFlags } from "#consts/graphics";
import { TriGeometryRes } from "#trinity/resources/geometry";
import { ALResult, Failed } from "../../../trinityal/ALResult.js";
import { DestroyDeviceResources } from "../../../trinityal/Tr2DeviceResourceAL/Tr2BaseDeviceResourceAL.js";
import { TriViewport } from "../view/TriViewport.js";
import { Tr2RenderContext } from "../context/Tr2RenderContext.js";
import { Tr2Renderer } from "../Tr2Renderer.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { ExecuteMainThreadActions } from "../continueOnMainThread.js";
import { TRINITY } from "./trinityTickCookie.js";
import { trinity } from "../../CjsTrinity.js";
import { Tr2DeviceResourceState, TICKS_PER_SECOND, PREPARE_RETRY_SECONDS } from "./deviceResourceState.js";
import "#consts/renderContext/presentation";
import "#consts/renderContext/upscaling";
import { blueEnums } from "#enums/CjsBlueEnumRegistry";
import { TriCurveSet } from "../../curves/TriCurveSet.js";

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
  name: "TriDevice",
  inherit: [ IBlueEvents, ISimTimeRebaseNotify ],
  members: [
    [ be.ATTR_CHOOSER, "presentationInterval", be.READWRITE | be.NOTIFY | be.PERSIST | be.ENUM, "trinity.Tr2RenderContextEnum.PresentInterval" ],
    [ be.ATTR_CHOOSER, "swapEffect", be.READWRITE | be.NOTIFY | be.PERSIST | be.ENUM, "trinity.Tr2RenderContextEnum.SwapEffect" ],
    [ be.ATTR_CHOOSER, "throttlingState", be.READ, "trinity.TriDeviceThrottlingReasonChooser" ],
    [ be.ATTR_CHOOSER, "deviceType", be.READWRITE | be.ENUM, "trinity.TriDevice.DeviceType" ],
    [ be.ATTR, "allowThrottling", be.READWRITE ],
    [ be.ATTR, "onDeviceRemoved", be.READWRITE ],
    [ be.ATTR, "curveSets", be.READ | be.PERSIST ],
    [ be.ATTR, "supportedUpscalingTechniques", be.READ ],
    [ be.ATTR, "viewport", be.READ | be.PERSIST ],
    [ be.ATTR, "adapterWidth", be.READ ],
    [ be.ATTR, "adapterHeight", be.READ ],
    [ be.ATTR, "adapterRefreshRate", be.READ ],
    [ be.ATTR, "adapter", be.READ ],
    [ be.ATTR, "width", be.READ ],
    [ be.ATTR, "height", be.READ ],
    [ be.ATTR, "multiSampleType", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "multiSampleQuality", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "scene", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "backBufferCount", be.READWRITE | be.NOTIFY ],
    [ be.ATTR, "tickInterval", be.READWRITE ],
    [ be.ATTR, "mipLevelSkipCount", be.READWRITE ],
    [ be.ATTR, "animationTimeScale", be.READWRITE ],
    [ be.ATTR, "animationTime", be.READWRITE ],
    [ be.ATTR, "upscalingSetting", be.READ ],
    [ be.ATTR, "upscalingTechnique", be.READ ],
    [ be.ATTR, "frameGeneration", be.READ ],
    [ be.PROP, "disableGeometryLoad" ],
    [ be.PROP, "disableTextureLoad" ],
    [ be.PROP, "disableAsyncLoad" ],
    [ be.PROP, "minimumModelLOD" ],
    [ be.METHOD, "GetPickRayFromViewport", be.AS_METHOD ],
    [ be.METHOD, "DoesD3DDeviceExist", be.WRAP, "DeviceExists" ],
    [ be.METHOD, "CreateUpscalingContext", be.WRAP_OPTIONAL_ARGS, 1 ],
    [ be.METHOD, "DeleteUpscalingContext", be.WRAP ],
    [ be.METHOD, "GetRenderResolution", be.WRAP ],
    [ be.METHOD, "RefreshDeviceResources", be.WRAP ],
    [ be.METHOD, "Render", be.WRAP ],
    [ be.METHOD, "SetRenderJobs", be.WRAP ],
    [ be.METHOD, "GetRenderingPlatformID", be.WRAP ],
    [ be.METHOD, "SupportsRenderTargetFormat", be.WRAP ],
    [ be.METHOD, "IsVariableRefreshRateSupported", be.WRAP ],
    [ be.METHOD, "SupportsRaytracing", be.WRAP ],
    [ be.METHOD, "SetUpscaling", be.WRAP ],
    [ be.METHOD, "GetRenderContext", be.WRAP ],
    [ be.METHOD, "UpdateAvailableUpscalingTechniques", be.WRAP ]
  ]
})
// CARBON'S BASE LIST, AND IT HAS THREE ENTRIES (`TriDevice.h:33-36`):
//
//     BLUE_CLASS( TriDevice ) : public ITriDevice, public IBlueEvents,
//                               public ISimTimeRebaseNotify
//
// IBlueEvents and ISimTimeRebaseNotify are declared as additional bases below.
// They provide the tick and sim-clock rebase contracts independently of the
// JavaScript prototype parent. CjsGraph.cast recognizes these declarations.
//
// Native inheritance differs from Blue exposure: TriDevice_Blue.cpp maps only
// ITriDevice. Its declaration remains quarantined in trinity/dropped; this
// class currently composes the other two native contracts.
export class TriDevice extends IRoot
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
  curveSets = new BlueList(TriCurveSet, { className: "TriCurveSet" });

  /** m_supportedUpscalingTechniques (PTr2UpscalingTechniqueInfoStructureList) [READ] */
  @type.structList("Tr2UpscalingTechniqueInfo")
  supportedUpscalingTechniques = [];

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

  @type.object.ref.weak("ITr2Scene")
  scene = null;

  /** mBackBufferCount (int) [READWRITE, NOTIFY] */

  @type.int32
  backBufferCount = 1;

  /** mTickInterval (int) [READWRITE] */
  @type.int32
  tickInterval = 0;

  /** m_mipLevelSkipCount (unsigned int) [READWRITE] */
  @type.uint32
  mipLevelSkipCount = 0;

  /** m_animationTimeScale (float) [READWRITE] */
  @type.float32
  animationTimeScale = 1;

  /** m_animationTime (float) [READWRITE] */
  @type.float32
  animationTime = 0;

  /** m_upscalingSetting (Tr2UpscalingAL::Setting) [READ] */
  @type.uint32
  @type.enum("trinity.Tr2UpscalingAL.Setting")
  upscalingSetting = 1;

  /** m_upscalingTechnique (Tr2UpscalingAL::Technique) [READ] */
  @type.uint32
  @type.enum("trinity.Tr2UpscalingAL.Technique")
  upscalingTechnique = 0;

  /** m_upscalingWithFrameGeneration (bool) [READ] */
  @type.boolean
  frameGeneration = false;

  /**
   * Get/SetGeometryLoadDisabled (MAP_PROPERTY) - disables external geometry loads for batch processing.
   * Carbon: MAP_PROPERTY (trinity/trinity/TriDevice_Blue.cpp:237); getter GetGeometryLoadDisabled, setter SetGeometryLoadDisabled only reads and write Tr2Renderer::m_disableGeometryLoad.
   */
  @type.boolean
  disableGeometryLoad = false;

  /**
   * Get/SetTextureLoadDisabled (MAP_PROPERTY) - disables external texture loads for batch processing.
   * Carbon: MAP_PROPERTY (trinity/trinity/TriDevice_Blue.cpp:242); getter GetTextureLoadDisabled, setter SetTextureLoadDisabled only reads and write Tr2Renderer::m_disableTextureLoad.
   */
  @type.boolean
  disableTextureLoad = false;

  /**
   * Get/SetAsyncLoadDisabled (MAP_PROPERTY) - makes resource loads synchronous.
   * Carbon: MAP_PROPERTY (trinity/trinity/TriDevice_Blue.cpp:247); getter GetAsyncLoadDisabled, setter SetAsyncLoadDisabled only reads and write Tr2Renderer::m_disableAsyncLoad.
   */
  @type.boolean
  disableAsyncLoad = false;

  /**
   * m_minimumModelLOD (TriDevice.h:287, initialised to 0 at TriDevice.cpp:176): the first N model LODs
   * that are not loaded; 0 disables. Read and written through Get/SetMinimumModelLOD.
   *
   * @implemented
   * @carbon
   */
  _minimumModelLOD = 0;

  /**
   * Prevents the first N model LODs from loading, reducing VRAM usage; 0 disables.
   *
   * Carbon: TriDevice::GetMinimumModelLOD (trinity/trinity/TriDevice.cpp:1501-1504; TriDevice.h:220).
   *
   * @implemented
   * @returns {number} The minimum model LOD.
   * @carbon
   */
  GetMinimumModelLOD()
  {
    return this._minimumModelLOD;
  }

  /**
   * Sets the minimum model LOD and, when it changed, reloads every registered geometry resource so
   * it loads without those LODs.
   *
   * Carbon: TriDevice::SetMinimumModelLOD (trinity/trinity/TriDevice.cpp:1506-1528; TriDevice.h:290).
   *
   * @adapted Carbon walks the mutex-guarded static registry with a `dynamic_cast<TriGeometryRes*>`;
   *   this walks `GetResourcesRegistered()`'s snapshot with `CjsGraph.cast`, and needs no lock in this
   *   JS realm. `TriGeometryRes` does not register itself with the device yet (it is not a
   *   `Tr2DeviceResource` here), so only geometry a host registers is reloaded, and nothing reads the
   *   value when LODs are created.
   * @param {number} minimumModelLOD The first N model LODs to skip.
   * @returns {void}
   * @carbon
   */
  SetMinimumModelLOD(minimumModelLOD)
  {
    if (this._minimumModelLOD === minimumModelLOD) return;

    this._minimumModelLOD = minimumModelLOD;

    for (const resource of TriDevice.GetResourcesRegistered())
    {
      const geometry = CjsGraph.cast(resource, TriGeometryRes);
      if (!geometry) continue;

      geometry.Reload();
    }
  }

  /**
   * minimumModelLOD (MAP_PROPERTY): Carbon's property over GetMinimumModelLOD/SetMinimumModelLOD, which the macro calls.
   * Carbon: MAP_PROPERTY (trinity/trinity/TriDevice_Blue.cpp:285-289).
   *
   * @implemented
   * @type {number}
   */
  @type.int32
  get minimumModelLOD()
  {
    return this.GetMinimumModelLOD();
  }

  /** @implemented */
  set minimumModelLOD(value)
  {
    this.SetMinimumModelLOD(value);
  }

  /**
   * Width over height of the device viewport in pixels; zero when there is no
   * viewport or its height is zero.
   *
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
   * Maps window-space pixel coordinates into the [-1, 1] projection space.
   * DX maps viewport pixel CENTRES to view space, so for four pixels, pixel
   * 3 maps to 1 and pixel 0 to -1.
   *
   * @adapted
   * @carbon
   */
  ScreenToProjection(x, y, viewport = this.viewport, out)
  {
    const vx = x - (viewport?.x ?? 0);
    const vy = y - (viewport?.y ?? 0);
    const w = viewport?.width ?? 1;
    const h = viewport?.height ?? 1;
    out.x = (2 * vx) / (w - 1) - 1;
    out.y = -((2 * vy) / (h - 1) - 1);
    return out;
  }

  /**
   * Returns Carbon's script-facing `[rayDirection, rayStart]` pair for a screen
   * pixel under the supplied viewport and view/projection matrices.
   *
   * The returned vectors are detached from the picking helper's reusable
   * scratch storage, so a later query cannot mutate an earlier result.
   *
   * @adapted
   */
  GetPickRayFromViewport(x, y, viewport, view, projection)
  {
    const projected = screenToProjection(x, y, viewport);
    const ray = convertProjectionCoordToWorldPickRay(projected.x, projected.y, projection, view);
    if (!ray)
    {
      return null;
    }
    return [ new Float32Array(ray.direction), new Float32Array(ray.start) ];
  }

  /**
   * Time in seconds, recentered regularly (once per hour).
   *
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
  // Carbon keeps the frame counter in a file-scope `g_currentFrameCounter`
  // rather than on the device, and reads it back through
  // Tr2Renderer::GetCurrentFrameCounter. It is a device member here because
  // `gTriDev` is how everything reaches the device anyway, and a second
  // module-scope counter would be a second thing to keep in step.

  /** `g_currentFrameCounter` - the frame the device is on. */
  frameCounter = 0;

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
   * `Tr2Renderer::GetCurrentFrameCounter` reads this through gTriDev.
   *
   * @implemented
   */
  GetCurrentFrameCounter()
  {
    return this.frameCounter;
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
   *   operations are not ported. The clock, Update, HandleRenderTick, main-thread action drain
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
    if (activeTime !== undefined)
    {
      TriDevice.activeTime = activeTime;
    }

    this.frameCounter++;
    const now = TriDevice.activeTime;
    const interval = TriDevice.resourceSweepInterval;
    if (interval > 0 && now - this._lastResourceSweep >= interval * TICKS_PER_SECOND)
    {
      this._lastResourceSweep = now;
      this.CollectResources();
    }
    this._PreparePendingResources();

    let delta = Number(simTime) - this.simTime;
    if (!(delta > 0)) delta = 0;

    // cpp:817-822. Be::Time is 100ns ticks, so the seconds delta is the tick
    // delta over ten million; the clamp is applied to the SECONDS value, as
    // Carbon applies it to fDelta rather than to delta.
    let deltaSeconds = delta / 10000000;
    if (deltaSeconds > 1) deltaSeconds = 1;

    this.previousAnimationTime = this.animationTime;
    this.animationTime += deltaSeconds * this.animationTimeScale;

    // cpp:823-826. Carbon also rebases every animation player and Granny
    // control clock by the same amount here; neither is ported, so a clock
    // that runs past an hour will step those consumers.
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


    return this;
  }

  /**
   * Tears the device down and stops it being ticked (`TriDevice.cpp:687-691`).
   *
   * @adapted also releases the scene's and occlusion buffer's static GPU
   *   resources, which Carbon leaves to process exit. Both classes are reached
   *   by registered name, not imported: EveSpaceScene is a Tr2DeviceResource,
   *   whose module imports this one, so a static import here is a cycle. A
   *   class that was never loaded created no statics.
   * @returns {TriDevice} This device.
   * @carbon
   */
  InvalidateAndUnregisterForTicks()
  {
    // Carbon unregisters the device's tick here (TriDevice.cpp:688); Trinity owns the tick.
    for (const name of [ "EveSpaceScene", "Tr2OcclusionBuffer" ])
    {
      const Constructor = getRegisteredConstructor(name);
      if (Constructor) Constructor.ReleaseStaticResources();
    }
    DestroyGlobalGpuResourcePool();
    this.DestroyRenderContext();
    this._hwnd = null;
    this.width = 0;
    this.height = 0;
    return this;
  }

  /** Carbon's tick cookie, `TRINITY` (`TriDevice.cpp:148`); an alias of the module constant. */
  static TICK_COOKIE = TRINITY;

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
  _postUpdateCallbacks = [];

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
    // next use, prepares it again (docs internal/decisions/device-resource-registration.md,
    // Revised lifecycle § 3).
    const registered = TriDevice.GetResourcesRegistered();
    for (let i = 0; i < registered.length; i++)
    {
      registered[i].ReleaseResources(storage);
      if (registered[i]._state === Tr2DeviceResourceState.PREPARED) registered[i]._state = Tr2DeviceResourceState.NONE;
    }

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

    Tr2Renderer.prepareDeviceResources();
    return this;
  }

  /** Native static registry, alive before a device is attached (TriDevice.h:262). */
  static _resourcesRegistered = [];

  /** Registration generations for safe removal during callbacks. */
  static _registeredGenerations = [];

  /**
   * Idle scene-content lifetime, in seconds of Blue frame time: a registered resource unused for longer is released
   * at the next sweep. 0 or less: off, the sweep releases nothing. Read at every sweep (CollectResources), so a
   * change applies at the next one. Ours: Carbon has no idle sweep.
   * @type {number}
   */
  @meta.setting({
    name: "resourceIdleRule",
    category: SettingCategory.RESOURCES,
    applies: SettingApplies.ALWAYS
  })
  static resourceIdleRule = 30;

  /** Latest optional active-frame tick; shared with the static device registry. */
  static activeTime = 0;

  /**
   * Seconds of Blue frame time between idle sweeps. 0 or less: off, the sweep does not run. Read at every tick
   * (OnTick), so a change applies from the next tick. Ours: Carbon has no idle sweep.
   * @type {number}
   */
  @meta.setting({
    name: "resourceSweepInterval",
    category: SettingCategory.RESOURCES,
    applies: SettingApplies.ALWAYS
  })
  static resourceSweepInterval = 60;

  /**
   * The TriStorageFlags mask the idle sweep passes to ReleaseResources.
   *
   * The default is TRISTORAGE_ALL, so an idle resource frees whatever it owns. TRISTORAGE_VIDEOMEMORY is
   * Carbon's device-reset mask (TriDevice.cpp:888): with it a texture the backend reports as managed memory,
   * which the stub and WebGL2 do, is unregistered by the sweep without being freed. A resource in use is
   * never swept, whatever the mask: use renews it.
   *
   * Carbon has no idle sweep; its two masks are for reset and for full release.
   *
   * @type {number}
   */
  static resourceSweepStorage = TriStorageFlags.TRISTORAGE_ALL;

  /** Maximum preparation attempts per tick, with round-robin fairness. */
  resourcePrepareBudget = 32;

  /** Next registration to consider for preparation. */
  _resourcePrepareCursor = 0;

  /** Blue frame time of the last idle sweep. */
  _lastResourceSweep = 0;

  /**
   * Prepares pending registrations outside draw-time readiness checks.
   *
   * Bounded, retrying preparation supplements Carbon's device-reset walk.
   */
  _PreparePendingResources()
  {
    if (!Tr2Renderer.IsResourceCreationAllowed()) return;
    const resources = TriDevice._resourcesRegistered;
    const generations = TriDevice._registeredGenerations;
    const count = resources.length, now = TriDevice.activeTime;
    let attempts = 0;
    for (let visited = 0; visited < count && attempts < this.resourcePrepareBudget; visited++)
    {
      if (!resources.length) break;
      const index = this._resourcePrepareCursor % resources.length;
      this._resourcePrepareCursor = index + 1;
      const resource = resources[index], generation = generations[index];
      if ((resource._generation | 0) !== generation || CjsGraph.isDestructed(resource) ||
          resource._state === Tr2DeviceResourceState.PREPARED || now < resource._retryAt) continue;
      attempts++;
      let prepared = false;
      try { prepared = resource.PrepareResources() === true; }
      catch (error)
      {
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Device resource preparation failed: %s", error.message);
      }
      // A callback may destroy or unregister itself. Never resurrect it here.
      if ((resource._generation | 0) !== generation || CjsGraph.isDestructed(resource)) continue;
      resource._state = prepared ? Tr2DeviceResourceState.PREPARED : Tr2DeviceResourceState.NONE;
      resource._retryAt = prepared ? 0 : now + PREPARE_RETRY_SECONDS * TICKS_PER_SECOND;
    }
  }

  /**
   * Releases what idle scene content holds, by the resourceSweepStorage mask; infrastructure is explicitly exempt.
   *
   * Timer eviction supplements Carbon's explicit destruction and device reset.
   */
  static CollectResources()
  {
    if (TriDevice.resourceIdleRule <= 0) return;
    const expiry = TriDevice.activeTime - TriDevice.resourceIdleRule * TICKS_PER_SECOND;
    const storage = TriDevice.resourceSweepStorage;
    for (const resource of TriDevice.GetResourcesRegistered())
    {
      if (resource._neverPurge || CjsGraph.isDestructed(resource) || !(resource._stamp < expiry)) continue;
      // Unregister first: a release callback may renew and register a new generation.
      TriDevice.UnregisterResource(resource);
      resource.ReleaseResources(storage);
    }
    TriDevice.GetResourcesRegistered();
  }

  /** Active-device entry point for the idle sweep. */
  CollectResources()
  {
    TriDevice.CollectResources();
  }

  /**
   * @adapted Carbon TriDevice registry API (TriDevice.h:135-136,266).
   * @carbon
   */
  static RegisterResource(resource)
  {
    if (CjsGraph.isDestructed(resource)) return;
    // An installed class takes the fields on first use (`@be.inherit` copies methods).
    const generation = resource._generation | 0;
    if (resource._registeredGeneration === generation) return;
    resource._generation = generation;
    resource._registeredGeneration = generation;
    if (resource._stamp === undefined) resource._stamp = TriDevice.activeTime;
    TriDevice._resourcesRegistered.push(resource);
    TriDevice._registeredGenerations.push(generation);
  }

  /**
   * @adapted Exposes the native static registry through the active device.
   * @carbon
   */
  RegisterResource(resource)
  {
    return TriDevice.RegisterResource(resource);
  }

  /**
   * @adapted Carbon TriDevice registry API (TriDevice.h:135-136,266).
   * @carbon
   */
  static UnregisterResource(resource)
  {
    resource._state = Tr2DeviceResourceState.NONE;
    resource._generation = (resource._generation | 0) + 1;
  }

  /**
   * @adapted Exposes the native static registry through the active device.
   * @carbon
   */
  UnregisterResource(resource)
  {
    return TriDevice.UnregisterResource(resource);
  }

  /**
   * @adapted Carbon TriDevice registry API (TriDevice.h:135-136,266).
   * @carbon
   */
  static GetResourcesRegistered()
  {
    const resources = TriDevice._resourcesRegistered;
    const generations = TriDevice._registeredGenerations;
    const listed = [];
    let write = 0;
    for (let i = 0; i < resources.length; i++)
    {
      if ((resources[i]._generation | 0) !== generations[i]) continue;
      resources[write] = resources[i];
      generations[write++] = generations[i];
      listed.push(resources[i]);
    }
    resources.length = write;
    generations.length = write;
    return listed;
  }

  /**
   * @adapted Exposes the native static registry through the active device.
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
    const result = al ? al.SetPresentParameters(presentParameters, adapter) : ALResult.S_OK;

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
   *   layer's `CreateDevice`. `Tr2SyncToGpu::Flush`, `CreateUpscalingTechnique`
   *   and the display-mode read have no counterpart here. A creation still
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

    this.viewport.__init__(0, 0, this.width, this.height, 0, 1);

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
      mode: { ...(this._presentParam?.mode ?? {}), width, height },
      outputWindow: hwnd,
      software: this.deviceType === TriDevice.DeviceType.DEVICE_TYPE_SOFTWARE,
      windowed: type === TriDevice.DeviceScreenType.WINDOWED,
      presentInterval,
      variableRefreshRateSupported: this.IsVariableRefreshRateSupported()
    };

    // Carbon: CreateUpscalingTechnique( adapter ) then CreateDeviceInt. No
    // backend here offers upscaling, and CreateDeviceInt is the abstraction
    // layer's CreateDevice.
    Tr2RenderContext_GetMainThreadRenderContext().GetRenderContextAL()?.CreateDevice(pp);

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
   * @adapted Carbon delegates to an IBlueCallbackMan, which carries flags and a comparison
   *   function neither of which has a caller here; this is the list itself.
   * @param {Function} callback The callback.
   * @param {*} [context] Passed back to it.
   * @returns {TriDevice} This device.
   * @carbon
   */
  AddPostUpdateCallback(callback, context = null)
  {
    if (typeof callback === "function") this._postUpdateCallbacks.push({ callback, context });
    return this;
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
    for (const curveSet of [ ...this.curveSets ])
    {
      curveSet.Update__RealTimeSimTime(realTime, simTime);
    }

    const remaining = this.curveSets.filter(curveSet => curveSet.IsPlaying());
    this.curveSets.Clear();
    for (const curveSet of remaining) this.curveSets.push(curveSet);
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
   * @adapted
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

    this._renderJobs?.RunUpdate(realTime, simTime);

    for (const { callback, context } of [ ...this._postUpdateCallbacks ])
    {
      callback(context);
    }

    Tr2RenderContext_GetMainThreadRenderContext().Present();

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
   * Carbon method CreateUpscalingContext (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS).
   *
   * @notImplemented
   */
  CreateUpscalingContext(...args)
  {
    throw new Error("TriDevice.CreateUpscalingContext is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon method DeleteUpscalingContext (MAP_METHOD_AND_WRAP).
   *
   * @notImplemented
   */
  DeleteUpscalingContext(...args)
  {
    throw new Error("TriDevice.DeleteUpscalingContext is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon method GetRenderResolution (MAP_METHOD_AND_WRAP).
   *
   * @notImplemented
   */
  GetRenderResolution(...args)
  {
    throw new Error("TriDevice.GetRenderResolution is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon method RefreshDeviceResources (MAP_METHOD_AND_WRAP).
   *
   * @notImplemented
   */
  RefreshDeviceResources(...args)
  {
    throw new Error("TriDevice.RefreshDeviceResources is not implemented in CarbonEngineJS.");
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
   * TWO CARBON STEPS ARE MISSING, and they are absent rather than reworked.
   * `Tr2SyncToGpu::GetInstance().Tick()` has no port at all, and
   * `Tr2GpuProfiler` exists only as a generated shell with fields and no
   * `BeginFrame`/`EndFrame`. Both are named here so the gap is visible at the
   * site that needs them, rather than being discovered as a silent omission.
   *
   * @adapted Tr2SyncToGpu is unported and Tr2GpuProfiler is a fields-only shell, so their
   *   two calls are absent from the body. Everything else is Carbon's order verbatim.
   * @returns {boolean} True, as Carbon's does.
   */
  Render()
  {
    this.Throttle();

    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();

    // Tr2SyncToGpu::GetInstance().Tick() belongs here - unported.

    if (this.viewport) renderContext.SetViewport(this.viewport);

    // Tr2GpuProfiler::GetProfiler().BeginFrame(Tr2Renderer.GetCurrentFrameCounter()) belongs here - unported.

    Tr2Renderer.BeginFrame();
    Tr2Renderer.BeginRenderContext();
    Tr2Renderer.ReserveQuadListIndexBuffer(0);

    this._renderJobs?.Run(this.realTime, this.simTime);

    // Tr2GpuProfiler::GetProfiler().EndFrame() belongs here - unported.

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
   * @notSupported
   * @returns {void}
   * @carbon
   */
  Throttle()
  {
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
   * @notImplemented
   */
  GetRenderingPlatformID(...args)
  {
    throw new Error("TriDevice.GetRenderingPlatformID is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon method SupportsRenderTargetFormat (MAP_METHOD_AND_WRAP).
   *
   * @notImplemented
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

  /**
   * Carbon method SupportsRaytracing (MAP_METHOD_AND_WRAP).
   *
   * @notImplemented
   */
  SupportsRaytracing(...args)
  {
    throw new Error("TriDevice.SupportsRaytracing is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon method SetUpscaling (MAP_METHOD_AND_WRAP).
   *
   * @notImplemented
   */
  SetUpscaling(...args)
  {
    throw new Error("TriDevice.SetUpscaling is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon method GetRenderContext (MAP_METHOD_AND_WRAP).
   *
   * @notImplemented
   */
  GetRenderContext(...args)
  {
    throw new Error("TriDevice.GetRenderContext is not implemented in CarbonEngineJS.");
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
    this.supportedUpscalingTechniques = [];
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
