// Source: core/include/CcpTelemetry.h
// Source: core/CcpTelemetry.cpp

import * as CcpLog from "#logging";
import { CcpColor } from "../consts/ccpColor.js";
import { CcpTelemetryConfig } from "./CcpTelemetryConfig.js";

/**
 * A registered category that zones are tagged with: its name, its colour and its bit in the capture mask. Opaque to
 * callers, who only ever get one from `ccpTelemetryCategoryRegister` or `ccpTelemetryGetRegisteredCategories`.
 *
 * Carbon: CcpTelemetryCategory (core/CcpTelemetry.cpp:74-79)
 *
 * @typedef {object} CcpTelemetryCategory
 * @property {string} name The name it was registered with.
 * @property {number} color A `CcpColor`.
 * @property {bigint} captureBit Its bit in the capture mask; none for the placeholder.
 */

/**
 * A handler told when a capture starts and stops.
 *
 * Carbon: CcpOnTelemetryEventHandler (core/include/CcpTelemetry.h:74)
 *
 * @callback CcpOnTelemetryEventHandler
 * @param {number} event A `CcpTelemetry.CcpTelemetryEvent` value.
 * @param {*} userData What the handler was registered with.
 * @returns {void}
 */

/** s_ch (CcpTelemetry.cpp:16). */
const s_ch = CcpLog.CCP_LOG_DEFINE_CHANNEL("Telemetry");

/** CCP_TELEMETRY_CATEGORIES_MAX (cpp:147). */
const CCP_TELEMETRY_CATEGORIES_MAX = 64;

/** ProfilerState (cpp:80-85). */
const ProfilerState = { Stopped: 0, StartRequested: 1, Started: 2, StopRequested: 3 };

/**
 * Carbon's telemetry: session control, categories and capture masks, for the zones a `TelemetryZone` records.
 *
 * The header's free functions, as statics.
 *
 * Modelled on: CcpTelemetry (core/include/CcpTelemetry.h:39-122)
 *
 * @adapted Carbon streams zones to a connected Tracy profiler; ours are the browser's User Timing marks and measures,
 *   which its performance panel records. There is
 *   no server to start and no client to connect, so a requested capture starts at the next tick and stays connected.
 *   Locks, allocations, threads and fibers have no counterpart and are not ported.
 */
export class CcpTelemetry
{
  /**
   * CcpTelemetryEvent (h:68-72).
   *
   * @enum {number}
   */
  static CcpTelemetryEvent = Object.freeze({
    CCP_TELEMETRY_STARTED: 0,
    CCP_TELEMETRY_STOPPED: 1
  });

  /** TMCM_GENERAL and TMCM_CPP (h:29-30): the legacy bits of the built-in "general" and "cpp" categories. */
  static TMCM_GENERAL = 1;

  /** @see TMCM_GENERAL */
  static TMCM_CPP = 2;

  /** @type {number} s_telemetryTick (cpp:122). */
  static _telemetryTick = 0;

  /** @type {CcpTelemetryConfig} s_config (cpp:124). */
  static _config = new CcpTelemetryConfig();

  /** @type {number} s_profilerState (cpp:87). */
  static _profilerState = ProfilerState.Stopped;

  /**
   * @type {number} s_profilerStartTime (cpp:90), in `performance.now()` milliseconds. Carbon reads steady_clock itself
   * (cpp:636); global/statistics sits below Blue, so this does not read `BlueOS.monotonic()`.
   */
  static _profilerStartTime = 0;

  /** @type {Array<[CcpOnTelemetryEventHandler, *]>} The event handlers and their user data (cpp:138-142). */
  static _eventHandlers = [];

  /**
   * s_registeredProfilerCategories (cpp:152-156): the slots, the three built-in categories first.
   *
   * @type {Array<CcpTelemetryCategory|null>}
   */
  static _registeredProfilerCategories = [
    { name: "general", color: CcpColor.SteelBlue, captureBit: BigInt(CcpTelemetry.TMCM_GENERAL) },
    { name: "cpp", color: CcpColor.Yellow, captureBit: BigInt(CcpTelemetry.TMCM_CPP) },
    { name: "core", color: CcpColor.LimeGreen, captureBit: 1n << 2n },
    ...Array.from({ length: CCP_TELEMETRY_CATEGORIES_MAX - 3 }, () => null)
  ];

  /** @type {bigint} s_profilerCategoryCaptureMask (cpp:158): empty until set. */
  static _profilerCategoryCaptureMask = 0n;

  /** The placeholder a failed registration answers: no name, no capture bit (cpp:246). */
  static _emptyCategory = { name: "", color: CcpColor.White, captureBit: 0n };

  /**
   * IsProfilerCategoryActive (cpp:160-163).
   * @param {bigint} captureBit A category's bit.
   * @returns {boolean} Whether the capture mask has it.
   */
  static _isProfilerCategoryActive(captureBit)
  {
    return (CcpTelemetry._profilerCategoryCaptureMask & captureBit) !== 0n;
  }

  /**
   * Whether two categories are the same: by name alone (cpp:176-179).
   *
   * Carbon: operator==( const CcpTelemetryCategory&, const CcpTelemetryCategory& )
   *
   * @param {CcpTelemetryCategory} lhs A category.
   * @param {CcpTelemetryCategory} rhs A category.
   * @returns {boolean} Whether they share a name.
   */
  static equals(lhs, rhs)
  {
    return lhs.name === rhs.name;
  }

  /**
   * A category's name (cpp:198-201).
   *
   * Carbon: CcpTelemetryCategoryGetName
   *
   * @param {CcpTelemetryCategory} category The category.
   * @returns {string} Its name.
   */
  static ccpTelemetryCategoryGetName(category)
  {
    return category.name;
  }

  /**
   * A category's colour (cpp:210-213).
   *
   * Carbon: CcpTelemetryCategoryGetColor
   *
   * @param {CcpTelemetryCategory} category The category.
   * @returns {number} Its `CcpColor`.
   */
  static ccpTelemetryCategoryGetColor(category)
  {
    return category.color;
  }

  /**
   * Registers a category, or answers the one of that name; the colour of an existing one is kept. An empty name or
   * full slots answer the placeholder and false (cpp:244-276).
   *
   * Carbon: CcpTelemetryCategoryRegister
   *
   * @param {string} name The name.
   * @param {number} [color=CcpColor.SteelBlue] A `CcpColor`.
   * @returns {[CcpTelemetryCategory, boolean]} The category, and whether it is a registered one.
   */
  static ccpTelemetryCategoryRegister(name, color = CcpColor.SteelBlue)
  {
    if (name === "")
    {
      CcpLog.CCP_LOGERR_CH(s_ch, "Cannot register a Profiler Category without a name");
      return [ CcpTelemetry._emptyCategory, false ];
    }

    const slots = CcpTelemetry._registeredProfilerCategories;
    for (let i = 0; i < slots.length; ++i)
    {
      const entry = slots[i];
      if (entry === null)
      {
        slots[i] = { name, color, captureBit: 1n << BigInt(i) };
        CcpLog.CCP_LOG_CH(s_ch, "Registered a new Profiler Category for '%s'", name);
        return [ slots[i], true ];
      }
      if (entry.name === name)
      {
        CcpLog.CCP_LOGERR_CH(s_ch, "A Profiler Category with the name %s already exists, returning existing entry.", name);
        return [ entry, true ];
      }
    }

    return [ CcpTelemetry._emptyCategory, false ];
  }

  /**
   * Every registered category, in registration order, the built-in ones first (cpp:293-309).
   *
   * Carbon: CcpTelemetryGetRegisteredCategories
   *
   * @returns {CcpTelemetryCategory[]} The categories.
   */
  static ccpTelemetryGetRegisteredCategories()
  {
    const result = [];
    for (const entry of CcpTelemetry._registeredProfilerCategories)
    {
      if (entry === null) break;
      result.push(entry);
    }
    return result;
  }

  /**
   * Replaces the categories captured; more than the slots leaves the mask as it was and answers false (cpp:333-353).
   *
   * Carbon: CcpTelemetrySetActiveCategories
   *
   * @param {CcpTelemetryCategory[]} categories The categories.
   * @returns {boolean} Whether the mask was set.
   */
  static ccpTelemetrySetActiveCategories(categories)
  {
    if (categories.length > CcpTelemetry._registeredProfilerCategories.length)
    {
      CcpLog.CCP_LOGERR_CH(s_ch, "Failed setting active Profiler Category because more %lu maskNames were passed in, but only %lu are allowed",
        categories.length, CcpTelemetry._registeredProfilerCategories.length);
      return false;
    }

    let newActiveProfilerCategory = 0n;
    for (const category of categories) newActiveProfilerCategory |= category.captureBit;

    CcpTelemetry._profilerCategoryCaptureMask = newActiveProfilerCategory;

    return true;
  }

  /**
   * The categories captured, in registry order (cpp:362-379).
   *
   * Carbon: CcpTelemetryGetActiveCategories
   *
   * @returns {CcpTelemetryCategory[]} The categories.
   */
  static ccpTelemetryGetActiveCategories()
  {
    const result = [];
    CcpTelemetry._registeredProfilerCategories.forEach((entry, index) =>
    {
      if (entry !== null && (CcpTelemetry._profilerCategoryCaptureMask & (1n << BigInt(index))) !== 0n) result.push(entry);
    });
    return result;
  }

  /**
   * Whether a capture is started and a client connected (cpp:388-391).
   *
   * Carbon: CcpTelemetryIsConnected
   *
   * @adapted User Timing has no client: a started capture is connected.
   * @returns {boolean} Whether zones are recorded.
   */
  static ccpTelemetryIsConnected()
  {
    return CcpTelemetry._profilerState === ProfilerState.Started;
  }

  /**
   * Whether a capture was requested and waits to start (cpp:398-401).
   *
   * Carbon: CcpTelemetryIsConnectionRequested
   *
   * @adapted it waits only for the next tick, as there is no client to connect.
   * @returns {boolean} Whether a start is pending.
   */
  static ccpTelemetryIsConnectionRequested()
  {
    return CcpTelemetry._profilerState === ProfilerState.StartRequested;
  }

  /**
   * Carbon: CcpTelemetryIsStarted (cpp:411-414)
   *
   * @returns {boolean} Whether a capture is running.
   */
  static ccpTelemetryIsStarted()
  {
    return CcpTelemetry._profilerState === ProfilerState.Started;
  }

  /**
   * Carbon: CcpTelemetryIsStopped (cpp:424-427)
   *
   * @returns {boolean} Whether no capture is running or pending.
   */
  static ccpTelemetryIsStopped()
  {
    return CcpTelemetry._profilerState === ProfilerState.Stopped;
  }

  /**
   * Requests a capture: it starts at the next tick. A capture started or pending answers false (cpp:564-580).
   *
   * Carbon: CcpStartTelemetry( const CcpTelemetryConfig& )
   *
   * Quirk (CcpTelemetry.cpp:564-598; Carbon known defect CE-323): only a started or pending start is refused, so a
   * start before the next tick overwrites a requested stop, and the stopped event handlers never run.
   *
   * @adapted there are no fibers to reset.
   * @param {CcpTelemetryConfig} config The capture's configuration.
   * @returns {boolean} Whether the request was taken.
   */
  static ccpStartTelemetry(config)
  {
    if (CcpTelemetry._profilerState === ProfilerState.Started || CcpTelemetry._profilerState === ProfilerState.StartRequested)
    {
      CcpLog.CCP_LOGERR_CH(s_ch, "Cannot start profiler - already started");
      return false;
    }

    CcpTelemetry._config = Object.assign(new CcpTelemetryConfig(), config);
    CcpTelemetry._telemetryTick = 1;
    CcpTelemetry._profilerState = ProfilerState.StartRequested;
    return true;
  }

  /**
   * Requests the capture stop: it stops at the next tick (cpp:589-598).
   *
   * Carbon: CcpStopTelemetry
   *
   * Quirk (CcpTelemetry.cpp:564-598; Carbon known defect CE-323): the request is only recorded, so a start before
   * the next tick replaces it and the stop never happens.
   *
   * @returns {void}
   */
  static ccpStopTelemetry()
  {
    if (CcpTelemetry._profilerState === ProfilerState.Stopped || CcpTelemetry._profilerState === ProfilerState.StopRequested) return;

    CcpLog.CCP_LOG_CH(s_ch, "Profiler stop requested");
    CcpTelemetry._profilerState = ProfilerState.StopRequested;
  }

  /**
   * Moves the capture on, once a frame: a requested start starts and tells the handlers, a running capture marks the
   * frame and stops when its duration is up, a requested stop stops and tells the handlers (cpp:622-718).
   *
   * Carbon: CcpTelemetryTick
   *
   * @adapted the start needs no server and no client, so it is taken at once; Tracy's frame mark is a
   *   `performance.mark("Frame")`; a running capture cannot lose its client.
   * @returns {void}
   */
  static ccpTelemetryTick()
  {
    switch (CcpTelemetry._profilerState)
    {
      case ProfilerState.StartRequested:
      {
        CcpLog.CCP_LOG_CH(s_ch, "Telemetry server connected to Profiler");
        CcpTelemetry._profilerState = ProfilerState.Started;
        CcpTelemetry._profilerStartTime = performance.now();
        // A copy, in case a handler removes one.
        for (const [ handler, userData ] of [ ...CcpTelemetry._eventHandlers ])
          handler(CcpTelemetry.CcpTelemetryEvent.CCP_TELEMETRY_STARTED, userData);
        break;
      }
      case ProfilerState.Started:
      {
        performance.mark("Frame");
        ++CcpTelemetry._telemetryTick;
        if (CcpTelemetry._config.captureDuration !== 0
          && performance.now() - CcpTelemetry._profilerStartTime >= CcpTelemetry._config.captureDuration)
        {
          CcpLog.CCP_LOG_CH(s_ch, "Finalizing timed profiler run");
          CcpTelemetry.ccpStopTelemetry();
        }
        break;
      }
      case ProfilerState.StopRequested:
      {
        CcpLog.CCP_LOG_CH(s_ch, "Stopping Telemetry Server");
        performance.mark("Frame");
        ++CcpTelemetry._telemetryTick;
        CcpTelemetry._profilerState = ProfilerState.Stopped;
        for (const [ handler, userData ] of [ ...CcpTelemetry._eventHandlers ])
          handler(CcpTelemetry.CcpTelemetryEvent.CCP_TELEMETRY_STOPPED, userData);
        break;
      }
      case ProfilerState.Stopped:
        break;
    }
  }

  /**
   * What is left of a timed capture, never below zero; zero for one until stopped (cpp:725-728).
   *
   * Carbon: CcpTelemetryRemainingCaptureDuration
   *
   * @returns {number} Milliseconds.
   */
  static ccpTelemetryRemainingCaptureDuration()
  {
    return Math.max(0, CcpTelemetry._config.captureDuration - (performance.now() - CcpTelemetry._profilerStartTime));
  }

  /**
   * Carbon: CcpTelemetryGetTickCount (cpp:776-779)
   *
   * @returns {number} The ticks since the capture was requested.
   */
  static ccpTelemetryGetTickCount()
  {
    return CcpTelemetry._telemetryTick;
  }

  /**
   * Adds a handler; told at once of a capture already connected (cpp:828-835).
   *
   * Carbon: CcpRegisterTelemetryEventHandler
   *
   * @param {CcpOnTelemetryEventHandler} handler The handler.
   * @param {*} userData What it is told with.
   * @returns {void}
   */
  static ccpRegisterTelemetryEventHandler(handler, userData)
  {
    CcpTelemetry._eventHandlers.push([ handler, userData ]);
    if (CcpTelemetry.ccpTelemetryIsConnected()) handler(CcpTelemetry.CcpTelemetryEvent.CCP_TELEMETRY_STARTED, userData);
  }

  /**
   * Removes a handler registered with the same user data (cpp:845-853).
   *
   * Carbon: CcpUnregisterTelemetryEventHandler
   *
   * @param {CcpOnTelemetryEventHandler} handler The handler.
   * @param {*} userData What it was registered with.
   * @returns {void}
   */
  static ccpUnregisterTelemetryEventHandler(handler, userData)
  {
    const handlers = CcpTelemetry._eventHandlers;
    const index = handlers.findIndex(([ h, data ]) => h === handler && data === userData);
    if (index !== -1) handlers.splice(index, 1);
  }
}
