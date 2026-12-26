// Source: blue/include/BlueStatistics.h:107-206
// Source: blue/src/BlueStatistics.cpp:14-80, :193-352, :354-491
// Source: blue/src/BlueStatistics_Blue.cpp:474-1030, :1030-1405
import { exposure as be } from "#be";
import { type } from "#schema";
import { IRoot } from "#exposure/IRoot";
import { CcpStatistics } from "../../global/statistics/CcpStatistics.js";
import { CcpStaticStatisticsEntry } from "../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpTelemetry } from "../../global/statistics/CcpTelemetry.js";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { CcpTelemetryConfig } from "../../global/statistics/CcpTelemetryConfig.js";
import { BeClasses } from "#exposure/registry";
import { CcpColor } from "../../global/consts/ccpColor.js";
import { CcpStatisticsEntry } from "./CcpStatisticsEntry.js";
import { BlueTelemetryCategory } from "./BlueTelemetryCategory.js";
import { TelemetryCategoryError } from "./TelemetryCategoryError.js";

/** Carbon's names for the entry types, by `CcpStatisticsType_t` (_Blue.cpp:478). */
const TYPE_NAMES = [ "counterHigh", "counterLow", "memory", "time" ];

/** s_isTelemetryCppCaptureEnabled, s_isTelemetryTaskletCaptureEnabled, s_isTelemetryPythonCaptureEnabled (cpp:19-21). */
const s_captureEnabled = { cpp: true, tasklet: true, python: false };

/** @type {Map<*, Array<?TelemetryZone>>} s_pythonZones (cpp:29): the zones scripts entered and have not left, by key; null for one not recorded. */
const s_pythonZones = new Map();

/** s_timespanId (_Blue.cpp:719-721): the last time span's id. */
let s_timespanId = 0xf00000000;

/** @type {Map<number, number>} Each open time span's beginning, by id, in `performance.now()` milliseconds. */
const s_timespans = new Map();

/**
 * TelemetryEventHandler (cpp:214-239): when a capture stops, the zones scripts left open end, and the handler takes
 * itself out; the next start registers it again.
 *
 * Quirk (CcpTelemetry.cpp:564-598; Carbon known defect CE-323): a start before the next tick replaces a requested
 * stop, so this handler is not called, and the zones left open stay open.
 *
 * @adapted Python's profiler, which a start installs while `isPythonCaptureEnabled`, has no counterpart.
 * @param {number} event A `CcpTelemetry.CcpTelemetryEvent` value.
 * @returns {void}
 */
function TelemetryEventHandler(event)
{
  if (event !== CcpTelemetry.CcpTelemetryEvent.CCP_TELEMETRY_STOPPED) return;

  for (const zones of s_pythonZones.values()) for (const zone of zones) TelemetryZone.end(zone);
  s_pythonZones.clear();

  CcpTelemetry.ccpUnregisterTelemetryEventHandler(TelemetryEventHandler, null);
}

/**
 * @typedef {object} BlueStatisticsAccumulatorEntry
 * @property {import("../interfaces/ICcpStatisticsAccumulator.js").ICcpStatisticsAccumulator} accumulator The
 *   accumulator that takes the entry's value every frame.
 * @property {CcpStaticStatisticsEntry} stat The entry.
 */

/**
 * Blue's statistics, the module object `statistics` (`blue.statistics`): the door to Core's registry
 * (`CcpStatistics`). Its `Update` runs at the end of every Blue pump: Core's capture, then each accumulator takes its
 * entry's value, then, between `BeginCapture` and `EndCapture`, every entry's value is recorded per frame.
 *
 * Carbon: BlueStatistics (blue/include/BlueStatistics.h:107-206)
 *
 * @adapted telemetry is the browser's User Timing, through `CcpTelemetry`, where Carbon's is Tracy.
 */
@be.define({
  name: "BlueStatistics",
  // BlueStatistics.h:107: the C++ base list.
  inherit: [ IRoot ],
  // BlueStatistics_Blue.cpp:1032-1404, in Carbon's order.
  members: [
    [ be.METHOD, "Register" ],
    [ be.METHOD, "Unregister" ],
    [ be.METHOD, "RegisterDerived" ],
    [ be.METHOD, "UnregisterDerived" ],
    [ be.METHOD, "Find" ],
    [ be.METHOD, "GetDescriptions" ],
    [ be.METHOD, "GetStats" ],
    [ be.METHOD, "GetValues" ],
    [ be.METHOD, "ResetPeaks" ],
    [ be.METHOD, "ResetDerived" ],
    [ be.METHOD, "GetSingleStat" ],
    [ be.METHOD, "SetAccumulator", be.WRAP ],
    [ be.METHOD, "GetAccumulator", be.WRAP ],
    [ be.METHOD, "RegisterTelemetryCategory" ],
    [ be.METHOD, "GetRegisteredTelemetryCategories" ],
    [ be.METHOD, "SetActiveTelemetryCategories" ],
    [ be.METHOD, "GetActiveTelemetryCategories" ],
    [ be.METHOD, "StartTelemetry", be.WRAP ],
    [ be.METHOD, "StartTelemetryFromConfig", be.WRAP ],
    [ be.METHOD, "StartTimedTelemetry", be.WRAP ],
    [ be.METHOD, "StartTelemetryDump", be.WRAP ],
    [ be.METHOD, "PauseTelemetry", be.WRAP ],
    [ be.METHOD, "ResumeTelemetry", be.WRAP ],
    [ be.METHOD, "StopTelemetry", be.WRAP ],
    [ be.PROP_RO, "isTelemetryConnectionRequested" ],
    [ be.PROP_RO, "telemetrySamplingTimeLeft" ],
    [ be.PROP_RO, "isTelemetryConnected" ],
    [ be.PROP_RO, "isTelemetryPaused" ],
    [ be.PROP_RO, "isTelemetryStarted" ],
    [ be.PROP, "isCppCaptureEnabled" ],
    [ be.PROP, "isTaskletCaptureEnabled" ],
    [ be.PROP, "isPythonCaptureEnabled" ],
    [ be.ATTR, "telemetryMaxThreadCount", be.READWRITE ],
    [ be.METHOD, "SetTimelineSectionName", be.WRAP ],
    [ be.METHOD, "EnterZone" ],
    [ be.METHOD, "LeaveZone" ],
    [ be.METHOD, "AppendToZone" ],
    [ be.METHOD, "BeginTimeSpan" ],
    [ be.METHOD, "EndTimeSpan" ],
    [ be.METHOD, "BeginCapture", be.WRAP ],
    [ be.METHOD, "EndCapture", be.WRAP ]
  ]
})
export class BlueStatistics extends IRoot
{
  /** @type {Map<string, BlueStatisticsAccumulatorEntry>} m_accumulators (h:198): each accumulator by its entry's name. */
  _accumulators = new Map();

  /** @type {Map<string, number[]>} m_capture (h:199): each entry's values, one per frame, while capturing. */
  _capture = new Map();

  /** @type {boolean} m_isCapturing (h:201). */
  _isCapturing = false;

  /**
   * m_telemetryMaxThreadCount (h:202): the threads a capture is sized for; nothing reads it in the browser.
   */
  @type.uint32
  telemetryMaxThreadCount = 512;

  /**
   * Makes a Core entry, which registers it (cpp:201-204).
   * @param {string} name The name.
   * @param {boolean} reset Whether it resets every frame.
   * @param {number} type A `CcpStatisticsType_t`.
   * @param {string} desc The description.
   * @returns {CcpStaticStatisticsEntry} The entry.
   * @carbon
   */
  static createDynamicEntry(name, reset, type, desc)
  {
    return new CcpStaticStatisticsEntry(name, reset, type, desc);
  }

  /**
   * One frame of statistics, at the end of Blue's pump (cpp:371-394; BlueOS.cpp:767-772): Core's capture, each
   * accumulator takes its entry's value, then, while capturing, every entry's value is recorded under its name.
   * @returns {void}
   * @carbon
   */
  Update()
  {
    CcpStatistics.Update();

    for (const { accumulator, stat } of this._accumulators.values()) accumulator.Add(stat.GetValue());

    this.UpdateTelemetry();

    if (this._isCapturing)
    {
      for (const entry of CcpStatistics.GetEntryArray())
      {
        const name = entry.GetName();
        let values = this._capture.get(name);
        if (values === undefined) this._capture.set(name, values = []);
        values.push(entry.GetValue());
      }
    }
  }

  /**
   * Moves telemetry on, once a frame (cpp:310-316).
   * @returns {void}
   * @carbon
   */
  UpdateTelemetry()
  {
    CcpTelemetry.ccpTelemetryTick();
  }

  /**
   * The category of the zones scripts enter: "blue", registered on first use (cpp:34-40).
   * @returns {import("../../global/statistics/CcpTelemetry.js").CcpTelemetryCategory} The category.
   * @carbon
   */
  static blueTelemetryZoneCategory()
  {
    return BlueStatistics._blueCategory ??= CcpTelemetry.ccpTelemetryCategoryRegister("blue", CcpColor.DodgerBlue)[0];
  }

  /** @type {?import("../../global/statistics/CcpTelemetry.js").CcpTelemetryCategory} The "blue" category, once registered. */
  static _blueCategory = null;

  /**
   * Enters a zone for a key, while a capture runs (cpp:42-50).
   * @param {*} key Whose zones these are.
   * @param {string} name The zone's name.
   * @param {string} filename The source file.
   * @param {number} lineno The source line.
   * @returns {void}
   * @carbon
   */
  static blueTelemetryEnterZone(key, name, filename, lineno)
  {
    if (!CcpTelemetry.ccpTelemetryIsStarted()) return;

    let zones = s_pythonZones.get(key);
    if (zones === undefined) s_pythonZones.set(key, zones = []);
    zones.push(TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), name, filename, lineno));
  }

  /**
   * Leaves a key's innermost zone (cpp:54-68).
   * @param {*} key Whose zone.
   * @returns {void}
   * @carbon
   */
  static blueTelemetryLeaveZone(key)
  {
    const zones = s_pythonZones.get(key);
    if (zones === undefined) return;

    TelemetryZone.end(zones.pop());
    if (zones.length === 0) s_pythonZones.delete(key);
  }

  /**
   * Attaches text to a key's innermost zone (cpp:70-79).
   * @param {*} key Whose zone.
   * @param {string} text The text.
   * @returns {void}
   * @carbon
   */
  static blueTelemetryZoneAddText(key, text)
  {
    const zones = s_pythonZones.get(key);
    if (zones === undefined) return;

    const zone = zones[zones.length - 1];
    if (zone !== null) zone.text(text);
  }

  /**
   * Registers a telemetry category, or answers the one of that name (_Blue.cpp:953-989).
   * @param {string} name The name.
   * @param {?import("./BlueTelemetryColor.js").BlueTelemetryColor} [color=null] Its colour; steel blue when none.
   * @returns {BlueTelemetryCategory} The category.
   * @throws {TelemetryCategoryError} When it cannot be registered.
   * @carbon
   */
  RegisterTelemetryCategory(name, color = null)
  {
    const [ category, ok ] = CcpTelemetry.ccpTelemetryCategoryRegister(name, color === null ? CcpColor.SteelBlue : color.GetColor());
    if (!ok) throw new TelemetryCategoryError(`Could not register the Telemetry category '${name}'`);

    return BlueStatistics._wrapTelemetryCategory(category);
  }

  /**
   * Every registered category (_Blue.cpp:991-994).
   * @returns {BlueTelemetryCategory[]} The categories.
   * @carbon
   */
  GetRegisteredTelemetryCategories()
  {
    return CcpTelemetry.ccpTelemetryGetRegisteredCategories().map(BlueStatistics._wrapTelemetryCategory);
  }

  /**
   * Replaces the categories captured (_Blue.cpp:996-1019).
   * @param {BlueTelemetryCategory[]} categories The categories.
   * @returns {void}
   * @throws {TypeError} When one is not an attached BlueTelemetryCategory.
   * @throws {TelemetryCategoryError} When they cannot be set.
   * @carbon
   */
  SetActiveTelemetryCategories(categories)
  {
    const unwrapped = categories.map(category =>
    {
      // UnwrapTelemetryCategories (_Blue.cpp:920-951).
      const wrapper = BeClasses.DynamicCast(category, BlueTelemetryCategory);
      const attached = wrapper === null ? null : wrapper.GetCategory();
      if (attached === null) throw new TypeError("expected a sequence of BlueTelemetryCategory");
      return attached;
    });
    if (!CcpTelemetry.ccpTelemetrySetActiveCategories(unwrapped)) throw new TelemetryCategoryError("Could not set the active Telemetry categories");
  }

  /**
   * The categories captured (_Blue.cpp:1021-1024).
   * @returns {BlueTelemetryCategory[]} The categories.
   * @carbon
   */
  GetActiveTelemetryCategories()
  {
    return CcpTelemetry.ccpTelemetryGetActiveCategories().map(BlueStatistics._wrapTelemetryCategory);
  }

  /**
   * WrapTelemetryCategory (_Blue.cpp:885-891): a new wrapper attached to a category.
   * @param {import("../../global/statistics/CcpTelemetry.js").CcpTelemetryCategory} category The category.
   * @returns {BlueTelemetryCategory} The wrapper.
   */
  static _wrapTelemetryCategory(category)
  {
    const wrapper = new BlueTelemetryCategory();
    wrapper.AttachCategory(category);
    return wrapper;
  }

  /**
   * Requests a capture until stopped (cpp:209-212).
   * @param {string} server The name of the application profiled.
   * @returns {void}
   * @carbon
   */
  StartTelemetry(server)
  {
    this.StartTimedTelemetry(server, 0);
  }

  /**
   * Requests a capture as a config sets it; nothing without a config (cpp:241-256).
   * @param {?import("./BlueStatisticsTelemetryConfig.js").BlueStatisticsTelemetryConfig} config The config.
   * @returns {void}
   * @carbon
   */
  StartTelemetryFromConfig(config)
  {
    if (config === null) return;

    // Map BlueStatisticsTelemetryConfig to carbon-core CcpTelemetryConfig (cpp:245-251).
    const coreTelemetryConfig = new CcpTelemetryConfig();
    coreTelemetryConfig.applicationName = config.applicationName;
    coreTelemetryConfig.captureDuration = Math.trunc(config.captureDuration * 1000);
    coreTelemetryConfig.trackMemoryAllocations = config.trackMemory;
    coreTelemetryConfig.trackLocks = config.trackLocks;
    CcpTelemetry.ccpStartTelemetry(coreTelemetryConfig);
    CcpTelemetry.ccpRegisterTelemetryEventHandler(TelemetryEventHandler, null);
  }

  /**
   * Requests a capture for a period, or until stopped for 0 (cpp:258-263).
   * @param {string} server The name of the application profiled.
   * @param {number} samplePeriod Seconds.
   * @returns {void}
   * @carbon
   */
  StartTimedTelemetry(server, samplePeriod)
  {
    const config = new CcpTelemetryConfig();
    config.applicationName = server;
    config.captureDuration = Math.trunc(Math.fround(samplePeriod) * 1000);
    CcpTelemetry.ccpStartTelemetry(config);
    CcpTelemetry.ccpRegisterTelemetryEventHandler(TelemetryEventHandler, null);
  }

  /**
   * Deprecated in Carbon, and does nothing (cpp:265-268).
   * @param {string} _dumpFolder Unread.
   * @param {number} _samplePeriod Unread.
   * @returns {void}
   * @carbon
   */
  StartTelemetryDump(_dumpFolder, _samplePeriod)
  {
  }

  /**
   * Deprecated in Carbon, and does nothing (cpp:270-273).
   * @returns {void}
   * @carbon
   */
  PauseTelemetry()
  {
  }

  /**
   * Deprecated in Carbon, and does nothing (cpp:275-278).
   * @returns {void}
   * @carbon
   */
  ResumeTelemetry()
  {
  }

  /**
   * Requests the capture stop (cpp:280-283).
   * @returns {void}
   * @carbon
   */
  StopTelemetry()
  {
    CcpTelemetry.ccpStopTelemetry();
  }

  /**
   * Carbon: BlueStatistics::IsTelemetryConnected (cpp:285-288)
   * @returns {boolean} Whether a capture is connected.
   * @carbon
   */
  IsTelemetryConnected()
  {
    return CcpTelemetry.ccpTelemetryIsConnected();
  }

  /**
   * Carbon: BlueStatistics::IsTelemetryConnectionRequested (cpp:290-293)
   * @returns {boolean} Whether a start is pending.
   * @carbon
   */
  IsTelemetryConnectionRequested()
  {
    return CcpTelemetry.ccpTelemetryIsConnectionRequested();
  }

  /**
   * What is left of a timed capture (cpp:295-298).
   * @returns {number} Seconds.
   * @carbon
   */
  TelemetrySamplingTimeLeft()
  {
    return Math.fround(Math.trunc(CcpTelemetry.ccpTelemetryRemainingCaptureDuration()) / 1000);
  }

  /**
   * Deprecated in Carbon: always false (cpp:300-303).
   * @returns {boolean} False.
   * @carbon
   */
  IsTelemetryPaused()
  {
    return false;
  }

  /**
   * Carbon: BlueStatistics::IsTelemetryStarted (cpp:305-308)
   * @returns {boolean} Whether a capture runs.
   * @carbon
   */
  IsTelemetryStarted()
  {
    return CcpTelemetry.ccpTelemetryIsStarted();
  }

  /**
   * Carbon's body is empty (cpp:449-451).
   * @param {string} _name Unread.
   * @returns {void}
   * @carbon
   */
  SetTimelineSectionName(_name)
  {
  }

  /**
   * Carbon: BlueStatistics::SetCppCaptureEnabled (cpp:453-456)
   * @param {boolean} b Whether C++ zones are captured.
   * @returns {void}
   * @carbon
   */
  SetCppCaptureEnabled(b)
  {
    s_captureEnabled.cpp = b;
  }

  /**
   * Carbon: BlueStatistics::IsCppCaptureEnabled (cpp:458-461)
   * @returns {boolean} The flag.
   * @carbon
   */
  IsCppCaptureEnabled()
  {
    return s_captureEnabled.cpp;
  }

  /**
   * Carbon: BlueStatistics::SetTaskletCaptureEnabled (cpp:463-466)
   * @adapted kept, but there are no tasklets to capture.
   * @param {boolean} b The flag.
   * @returns {void}
   */
  SetTaskletCaptureEnabled(b)
  {
    s_captureEnabled.tasklet = b;
  }

  /**
   * Carbon: BlueStatistics::IsTaskletCaptureEnabled (cpp:468-471)
   * @returns {boolean} The flag.
   * @carbon
   */
  IsTaskletCaptureEnabled()
  {
    return s_captureEnabled.tasklet;
  }

  /**
   * Carbon: BlueStatistics::SetPythonCaptureEnabled (cpp:473-476)
   * @adapted kept, but nothing profiles script calls (TelemetryEventHandler).
   * @param {boolean} b The flag.
   * @returns {void}
   */
  SetPythonCaptureEnabled(b)
  {
    s_captureEnabled.python = b;
  }

  /**
   * Carbon: BlueStatistics::IsPythonCaptureEnabled (cpp:478-481)
   * @returns {boolean} The flag.
   * @carbon
   */
  IsPythonCaptureEnabled()
  {
    return s_captureEnabled.python;
  }

  /**
   * `GetTelemetryMaxThreadCount` (BlueStatistics.cpp:483-486): the threads a capture is sized for.
   *
   * @implemented
   * @returns {number} The thread count.
   * @carbon
   */
  GetTelemetryMaxThreadCount()
  {
    return this.telemetryMaxThreadCount;
  }

  /**
   * `SetTelemetryMaxThreadCount` (BlueStatistics.cpp:488-491).
   *
   * @implemented
   * @param {number} maxThreadCount The thread count.
   * @returns {void}
   * @carbon
   */
  SetTelemetryMaxThreadCount(maxThreadCount)
  {
    this.telemetryMaxThreadCount = maxThreadCount;
  }

  /**
   * Enters a zone named by a script (_Blue.cpp:658-688).
   * @adapted Carbon keys a script's zones by its Python frame and records the frame's file and line; JavaScript
   *   has no frames, so one stack holds them, keyed by this door, with no file or line.
   * @param {string} zone The zone's name.
   * @returns {void}
   */
  EnterZone(zone)
  {
    BlueStatistics.blueTelemetryEnterZone(this, zone, "", 0);
  }

  /**
   * Leaves the innermost zone a script entered (_Blue.cpp:690-696).
   * @adapted keyed by this door, as `EnterZone`.
   * @returns {void}
   */
  LeaveZone()
  {
    BlueStatistics.blueTelemetryLeaveZone(this);
  }

  /**
   * Attaches text to the innermost zone a script entered (_Blue.cpp:698-717).
   * @adapted keyed by this door, as `EnterZone`.
   * @param {string} appendText The text.
   * @returns {void}
   */
  AppendToZone(appendText)
  {
    BlueStatistics.blueTelemetryZoneAddText(this, appendText);
  }

  /**
   * Begins a time span and answers its id (_Blue.cpp:723-745).
   * @adapted a span is a measure between its calls, which Carbon's are not, as Tracy has no spans (_Blue.cpp:719-766);
   *   User Timing has measures.
   * @param {string} _label The span's label, given again to `EndTimeSpan`.
   * @returns {number} The id.
   */
  BeginTimeSpan(_label)
  {
    ++s_timespanId;
    // performance.measure closes the span and takes a performance-timeline time, so this reads that clock itself.
    if (CcpTelemetry.ccpTelemetryIsStarted()) s_timespans.set(s_timespanId, performance.now());
    return s_timespanId;
  }

  /**
   * Ends a time span: a measure from its beginning, under its label (_Blue.cpp:747-766).
   * @adapted as `BeginTimeSpan`: Carbon's does nothing.
   * @param {number} id The span's id.
   * @param {string} label Its label.
   * @returns {void}
   */
  EndTimeSpan(id, label)
  {
    const start = s_timespans.get(id);
    if (start === undefined) return;

    s_timespans.delete(id);
    performance.measure(label, { start });
  }

  /**
   * isTelemetryConnectionRequested (MAP_PROPERTY_READONLY, _Blue.cpp:1262-1267): over IsTelemetryConnectionRequested.
   *
   * @implemented
   * @returns {boolean} The value of `IsTelemetryConnectionRequested`.
   */
  @type.boolean
  get isTelemetryConnectionRequested()
  {
    return this.IsTelemetryConnectionRequested();
  }

  /**
   * telemetrySamplingTimeLeft (MAP_PROPERTY_READONLY, _Blue.cpp:1269-1274): over TelemetrySamplingTimeLeft.
   *
   * @implemented
   * @returns {number} The value of `TelemetrySamplingTimeLeft`, in seconds.
   */
  @type.float32
  get telemetrySamplingTimeLeft()
  {
    return this.TelemetrySamplingTimeLeft();
  }

  /**
   * isTelemetryConnected (MAP_PROPERTY_READONLY, _Blue.cpp:1276-1281): over IsTelemetryConnected.
   *
   * @implemented
   * @returns {boolean} The value of `IsTelemetryConnected`.
   */
  @type.boolean
  get isTelemetryConnected()
  {
    return this.IsTelemetryConnected();
  }

  /**
   * isTelemetryPaused (MAP_PROPERTY_READONLY, _Blue.cpp:1283-1288): over IsTelemetryPaused.
   *
   * @implemented
   * @returns {boolean} The value of `IsTelemetryPaused`.
   */
  @type.boolean
  get isTelemetryPaused()
  {
    return this.IsTelemetryPaused();
  }

  /**
   * isTelemetryStarted (MAP_PROPERTY_READONLY, _Blue.cpp:1290-1295): over IsTelemetryStarted.
   *
   * @implemented
   * @returns {boolean} The value of `IsTelemetryStarted`.
   */
  @type.boolean
  get isTelemetryStarted()
  {
    return this.IsTelemetryStarted();
  }

  /**
   * isCppCaptureEnabled (MAP_PROPERTY, _Blue.cpp:1297-1305): over IsCppCaptureEnabled and SetCppCaptureEnabled.
   *
   * @implemented
   * @returns {boolean} The value of `IsCppCaptureEnabled`.
   */
  @type.boolean
  get isCppCaptureEnabled()
  {
    return this.IsCppCaptureEnabled();
  }

  /**
   * Sets isCppCaptureEnabled through `SetCppCaptureEnabled`.
   *
   * @implemented
   * @param {boolean} value Whether C++ zones are captured.
   */
  set isCppCaptureEnabled(value)
  {
    this.SetCppCaptureEnabled(value);
  }

  /**
   * isTaskletCaptureEnabled (MAP_PROPERTY, _Blue.cpp:1307-1311): over IsTaskletCaptureEnabled and
   * SetTaskletCaptureEnabled.
   *
   * @implemented
   * @returns {boolean} The value of `IsTaskletCaptureEnabled`.
   */
  @type.boolean
  get isTaskletCaptureEnabled()
  {
    return this.IsTaskletCaptureEnabled();
  }

  /**
   * Sets isTaskletCaptureEnabled through `SetTaskletCaptureEnabled`.
   *
   * @implemented
   * @param {boolean} value Whether tasklet capture is enabled.
   */
  set isTaskletCaptureEnabled(value)
  {
    this.SetTaskletCaptureEnabled(value);
  }

  /**
   * isPythonCaptureEnabled (MAP_PROPERTY, _Blue.cpp:1313-1317): over IsPythonCaptureEnabled and
   * SetPythonCaptureEnabled.
   *
   * @implemented
   * @returns {boolean} The value of `IsPythonCaptureEnabled`.
   */
  @type.boolean
  get isPythonCaptureEnabled()
  {
    return this.IsPythonCaptureEnabled();
  }

  /**
   * Sets isPythonCaptureEnabled through `SetPythonCaptureEnabled`.
   *
   * @implemented
   * @param {boolean} value Whether Python capture is enabled.
   */
  set isPythonCaptureEnabled(value)
  {
    this.SetPythonCaptureEnabled(value);
  }

  /**
   * Starts recording every entry's value per frame, from an empty record (cpp:354-358).
   * @returns {void}
   * @carbon
   */
  BeginCapture()
  {
    this._isCapturing = true;
    this._capture.clear();
  }

  /**
   * Stops recording, and gives each entry's values per frame, by name in name order, as Carbon's `std::map` holds
   * them (cpp:360-369). The record stays until the next `BeginCapture`.
   * @returns {Object<string, number[]>} The values per frame, by entry name.
   * @carbon
   */
  EndCapture()
  {
    this._isCapturing = false;
    const result = {};
    for (const name of [ ...this._capture.keys() ].sort()) result[name] = this._capture.get(name).slice();
    return result;
  }

  /**
   * Gives an entry, looked up by name in the entries and then the derived entries, an accumulator that takes its
   * value every frame; a null accumulator takes it away (cpp:397-436). A name no entry has sets nothing.
   * @param {string} name The entry's name.
   * @param {?import("../interfaces/ICcpStatisticsAccumulator.js").ICcpStatisticsAccumulator} lg The accumulator.
   * @returns {void}
   * @carbon
   */
  SetAccumulator(name, lg)
  {
    if (lg === null)
    {
      this._accumulators.delete(name);
      return;
    }

    const stat = BlueStatistics._FindEntry(name);
    if (stat !== null) this._accumulators.set(name, { accumulator: lg, stat });
  }

  /**
   * The accumulator of an entry's name, or null (cpp:438-447).
   * @param {string} name The entry's name.
   * @returns {?import("../interfaces/ICcpStatisticsAccumulator.js").ICcpStatisticsAccumulator} The accumulator.
   * @carbon
   */
  GetAccumulator(name)
  {
    const entry = this._accumulators.get(name);
    return entry === undefined ? null : entry.accumulator;
  }

  /**
   * Registers a script's entry: makes its Core entry, which registers itself (_Blue.cpp:768-786).
   * @param {CcpStatisticsEntry} entry The entry.
   * @returns {void}
   * @carbon
   */
  Register(entry)
  {
    entry.GetAttachedStat();
  }

  /**
   * Unregisters nothing.
   *
   * Bug (BlueStatistics_Blue.cpp:788-804; Carbon known defect CE-318): Carbon casts the entry to a
   * `CcpStaticStatisticsEntry` and returns without unregistering it.
   * @param {CcpStatisticsEntry} _entry The entry.
   * @returns {void}
   * @carbon
   */
  Unregister(_entry)
  {
  }

  /**
   * Adds a derived entry for Core's `Update` to calculate (_Blue.cpp:806-824).
   * @param {import("../../global/statistics/CcpDerivedStatisticsEntry.js").CcpDerivedStatisticsEntry} entry The
   *   entry.
   * @returns {void}
   * @carbon
   */
  RegisterDerived(entry)
  {
    CcpStatistics.RegisterDerived(entry);
  }

  /**
   * Takes a derived entry out of Core's derived entries (_Blue.cpp:826-844).
   * @param {import("../../global/statistics/CcpDerivedStatisticsEntry.js").CcpDerivedStatisticsEntry} entry The
   *   entry.
   * @returns {void}
   * @carbon
   */
  UnregisterDerived(entry)
  {
    CcpStatistics.UnregisterDerived(entry);
  }

  /**
   * A script's entry attached to the entry of a name, looked up in the entries and then the derived entries, or null
   * (_Blue.cpp:846-883). Each call makes a new one.
   * @param {string} name The entry's name.
   * @returns {?CcpStatisticsEntry} The entry.
   * @carbon
   */
  Find(name)
  {
    const stat = BlueStatistics._FindEntry(name);
    if (stat === null) return null;

    const entry = new CcpStatisticsEntry();
    entry.AttachStat(stat);
    return entry;
  }

  /**
   * Each entry's description and type name, by its name: the entries, then the derived entries (_Blue.cpp:474-507).
   *
   * Quirk (CcpStatistics.cpp:61, :105; Carbon known defect CE-319): a derived entry is in both arrays.
   * @returns {Object<string, [string, string]>} `{ name: [description, type] }`.
   * @carbon
   */
  GetDescriptions()
  {
    const result = {};
    for (const entry of [ ...CcpStatistics.GetEntryArray(), ...CcpStatistics.GetDerivedEntryArray() ])
    {
      result[entry.GetName()] = [ entry.GetDescription(), TYPE_NAMES[entry.GetType()] ];
    }
    return result;
  }

  /**
   * Each entry's name, value and peak: the entries, then the derived entries (_Blue.cpp:510-547).
   *
   * Quirk (CcpStatistics.cpp:61, :105; Carbon known defect CE-319): a derived entry is in both arrays, so it is listed
   * twice.
   * @returns {Array<[string, number, number]>} `[name, value, peak]` per entry.
   * @carbon
   */
  GetStats()
  {
    const result = [];
    for (const entry of [ ...CcpStatistics.GetEntryArray(), ...CcpStatistics.GetDerivedEntryArray() ])
    {
      result.push([ entry.GetName(), entry.GetValue(), entry.GetPeak() ]);
    }
    return result;
  }

  /**
   * Each entry's value and peak, by its name: the entries, then the derived entries (_Blue.cpp:549-580).
   *
   * Quirk (CcpStatistics.cpp:61, :105; Carbon known defect CE-319): a derived entry is in both arrays.
   * @returns {Object<string, [number, number]>} `{ name: [value, peak] }`.
   * @carbon
   */
  GetValues()
  {
    const result = {};
    for (const entry of [ ...CcpStatistics.GetEntryArray(), ...CcpStatistics.GetDerivedEntryArray() ])
    {
      result[entry.GetName()] = [ entry.GetValue(), entry.GetPeak() ];
    }
    return result;
  }

  /**
   * Resets every entry's peak, then every derived entry's (_Blue.cpp:582-602).
   * @returns {void}
   * @carbon
   */
  ResetPeaks()
  {
    for (const entry of CcpStatistics.GetEntryArray()) entry.ResetPeak();
    for (const entry of CcpStatistics.GetDerivedEntryArray()) entry.ResetPeak();
  }

  /**
   * Resets every derived entry and its peak (_Blue.cpp:604-616).
   * @returns {void}
   * @carbon
   */
  ResetDerived()
  {
    for (const entry of CcpStatistics.GetDerivedEntryArray())
    {
      entry.Reset();
      entry.ResetPeak();
    }
  }

  /**
   * The value of the entry of a name, looked up in the entries and then the derived entries, or null
   * (_Blue.cpp:618-651).
   * @param {string} stat The entry's name.
   * @returns {?number} The value.
   * @throws {TypeError} For an empty name, where Carbon returns NULL with no exception set, which Python raises.
   * @carbon
   */
  GetSingleStat(stat)
  {
    if (!stat) throw new TypeError("GetSingleStat: the stat name is empty");

    const entry = BlueStatistics._FindEntry(stat);
    return entry === null ? null : entry.GetValue();
  }

  /**
   * The first entry of a name in the entries, then in the derived entries, or null: the search each of
   * `SetAccumulator`, `Find` and `GetSingleStat` writes out (cpp:409-430; _Blue.cpp:632-648, :856-880).
   * @param {string} name The name.
   * @returns {?CcpStaticStatisticsEntry} The entry.
   */
  static _FindEntry(name)
  {
    for (const entry of CcpStatistics.GetEntryArray()) if (entry.GetName() === name) return entry;
    for (const entry of CcpStatistics.GetDerivedEntryArray()) if (entry.GetName() === name) return entry;
    return null;
  }
}

/**
 * `g_statistics` (cpp:14-17): the one BlueStatistics, Blue's `statistics` module object, which `PumpOS` updates.
 * `blue.statistics` is this object.
 */
export const g_statistics = new BlueStatistics();
