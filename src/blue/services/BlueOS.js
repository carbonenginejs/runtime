import { BeClasses } from "#exposure/registry";
// Source: blue/include/IBlueOS.h, blue/src/BlueOS.h and BlueOS.cpp.
// Host-driven clock and tick pump; scheduler, IO and process services remain on the interface.
import { exposure as be } from "#be";
import { BeInfo } from "./BeInfo.js";
import { IBlueEvents } from "../interfaces/IBlueEvents.js";
import { IBlueOS } from "../interfaces/IBlueOS.js";
import { CcpTime } from "../CcpTime.js";
import { CcpStaticStatisticsEntry } from "../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsType_t } from "../../global/consts/ccpStatistics.js";
import { GetLogCounter, SetLogCounter, LogType, CCP_LOG, CCP_LOGERR } from "#logging";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { BlueStatistics, g_statistics } from "./BlueStatistics.js";

// BlueOS.cpp:61-64: the log counts, which CaptureLogCountsToStats adds every frame.
const logInfo = new CcpStaticStatisticsEntry("Blue/logInfo", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Count of info logs");
const logNotice = new CcpStaticStatisticsEntry("Blue/logNotice", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Count of notice logs");
const logWarn = new CcpStaticStatisticsEntry("Blue/logWarn", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Count of warning logs");
const logErr = new CcpStaticStatisticsEntry("Blue/logErr", false, CcpStatisticsType_t.CST_COUNTER_LOW, "Count of error logs");

// BlueOS.cpp:401-406: the frame's deltas in milliseconds, which ComputeTimeValues sets. Counters, not times, as Carbon
// explains at :397-399.
const STAT_actualDeltaT = new CcpStaticStatisticsEntry("Blue/actualDeltaT", true, CcpStatisticsType_t.CST_COUNTER_HIGH, "Actual Delta-Time value");
const STAT_smoothedDeltaT = new CcpStaticStatisticsEntry("Blue/smoothedDeltaT", true, CcpStatisticsType_t.CST_COUNTER_HIGH, "Smoothed Delta-Time value");
const STAT_usedDeltaT = new CcpStaticStatisticsEntry("Blue/usedDeltaT", true, CcpStatisticsType_t.CST_COUNTER_HIGH, "Used Delta-Time value");

/** 100ns ticks in a millisecond. */
const TICKS_PER_MILLISECOND = 10000;

/** `ONE_SECOND_F` (BlueOS.cpp:415): 100ns ticks in a second. */
const ONE_SECOND_F = TICKS_PER_MILLISECOND * 1000;

/** `nTimeStamps` (BlueOS.h:37): the pumps the frame-rate average can span. */
const nTimeStamps = 150;

/**
 * Carbon's `BeOS`, as much of it as is honest: the clock and the pump.
 *
 * Composed at runtime without authored fields or serialized instance state.
 *
 * Carbon: BlueOS (blue/src/BlueOS.h:41)
 */
export class BlueOS extends IBlueOS
{
  /**
   * The wallclock at construction, in Blue ticks on the runtime epoch
   * (`BLUE_EPOCH_UNIX_MS`), as the anchor for elapsed host time.
   */
  _startTime = 0;


  /** The host clock at construction, in milliseconds. */
  _originMs = 0;


  /** `m_pumpTicksTotal` - pump cycles since creation. */
  _pumpTicks = 0;


  /** Last pump's host milliseconds; null until the first frame. */
  _activeClockSample = null;


  /** `mRealTime`: the frame's real time, set at construction and by each pump. */
  _realTime = 0;


  /** `mSimTime`: the frame's simulation time, set at construction and by each pump. */
  _simTime = 0;


  /** `sPrevActualTime` (BlueOS.cpp:489): the actual time ComputeTimeValues last read; null before its first call. */
  _prevActualTime = null;


  /** `mTimeStamps` (BlueOS.h:126): the last pumps' actual times, for the running frame-rate average. */
  _timeStamps = new Float64Array(nTimeStamps);


  /** `mTimeStampIdx`: the slot the last pump wrote; -1 before the first (BlueOS.cpp:803). */
  _timeStampIdx = -1;


  /** `mFps`: frames a second, averaged by each pump (BlueOS.cpp:738-754). */
  _fps = 0;


  /** `mFpsRefreshRate`: how long the frame rate is averaged over, in ticks (BlueOS.cpp:805). */
  _fpsRefreshRate = 10000000;


  /** `sPrevSmoothedTime` (BlueOS.cpp:510): the smoothed time ComputeTimeValues last read; null before its first call. */
  _prevSmoothedTime = null;


  /** `mNominalDeltaTSec` (BlueOS.cpp:421): the delta used when the nominal one is chosen, in seconds. */
  _nominalDeltaTSec = 0.033;


  /** `mUseNominalDeltaT` (BlueOS.cpp:423-434): false, as InitVariableTicking sets it. */
  _useNominalDeltaT = false;


  /** `mUseSmoothedDeltaT` (BlueOS.cpp:437): false, as InitVariableTicking sets it. */
  _useSmoothedDeltaT = false;


  /** `mTimeScaler` (BlueOS.cpp:439): scales the delta used, 1 as InitVariableTicking sets it. */
  _timeScaler = 1;


  /** Registrants of `RegisterForTicks`, each with the cookie it supplied. */
  _tickers = [];


  /**
   * `mFrameClock` (BlueOS.h:56), Blue's READWRITE `frameClock` attribute
   * (BlueOS_Blue.cpp:280, "Clock that ticks on frame basis"): an optional
   * object the host installs to filter the frame's real time. Its
   * `Sample()` returns a sequence whose first entry is the time, in Blue
   * ticks on the runtime epoch. Null samples the actual time.
   *
   * Carbon's game client installs a Python clock here; that algorithm is not
   * in Carbon's source, so none ships with the runtime. A plain field with no
   * row: no member may hold a Python object pointer.
   * @type {?{ Sample(): ArrayLike<number> }}
   */
  frameClock = null;


  /**
   * Anchors the host clock to the current wallclock, and starts real and
   * simulation time there, as Carbon's constructor does (BlueOS.cpp:255-256).
   * @adapted Browser host time is anchored to the shared runtime epoch.
   */
  constructor()
  {
    super();

    const wallclock = Date.now();
    this._originMs = BlueOS.monotonic();
    this._startTime = Math.round((wallclock - CcpTime.BLUE_EPOCH_UNIX_MS) * TICKS_PER_MILLISECOND);
    this._realTime = this._startTime;
    this._simTime = this._realTime;
  }


  /**
   * Reads the current time in Blue ticks from the wallclock anchor and elapsed
   * host milliseconds.
   *
   * Adapted, two ways:
   * - Carbon returns absolute Blue UTC, `mUTCAdj + mWallclock`
   *   (BlueOS.cpp:1102-1107). Ours counts the same 100ns ticks from the
   *   runtime epoch, 2026-01-01 UTC (`BLUE_EPOCH_UNIX_MS`), because absolute
   *   FILETIME (about 1.3e17) is past Number.MAX_SAFE_INTEGER, and one shared
   *   epoch lets pages, workers and the server exchange times without
   *   offsets. Differences are unchanged. Carbon's own TimeIsUTC reads values
   *   this small as stopwatch time, so TimeAsDouble keeps full precision
   *   (CcpTime.cpp:219-246, :271-286). UTC is `TimeToFileTime` in CcpTime.
   * - There is no server-sync adjustment, and the host clock is anchored at
   *   construction. The performance.now path avoids later wallclock
   *   adjustments; the Date.now fallback can move backwards.
   *
   * @adapted Uses the shared runtime epoch rather than absolute FILETIME.
   * @returns {number} Blue ticks since the runtime epoch.
   */
  GetActualTime()
  {
    const elapsedMs = BlueOS.monotonic() - this._originMs;
    return this._startTime + Math.round(elapsedMs * TICKS_PER_MILLISECOND);
  }


  /**
   * Returns the current frame's simulation time, `mSimTime` (BlueOS.h:51),
   * on the runtime epoch (see GetActualTime). It is set at construction and by
   * each PumpOS, so every reader in one frame sees the same value.
   *
   * @adapted Uses the shared runtime epoch rather than absolute FILETIME.
   * @returns {number} Blue ticks since the runtime epoch.
   */
  GetCurrentFrameTime()
  {
    return this._simTime;
  }


  /**
   * Carbon's GetSmoothedTime (BlueOS.cpp:1109-1138): the installed frame
   * clock's sample, or the actual time when none is installed.
   *
   * @adapted Carbon falls back to the actual time when the Python call fails;
   *   a JavaScript frame clock that throws propagates.
   * @returns {number} Blue ticks since the runtime epoch.
   */
  GetSmoothedTime()
  {
    if (!this.frameClock)
    {
      return this.GetActualTime();
    }

    return this.frameClock.Sample()[0];
  }


  /**
   * Refreshes the frame clock and delivers a tick to a snapshot of registrants.
   *
   * Real time is the smoothed time (BlueOS.cpp:512, 552) and simulation time
   * follows it, as Carbon's does while the sim clock is locked to the real one
   * (:554-556); both are on the runtime epoch (see GetActualTime) and are what
   * OnTick receives (BlueOS.cpp:2190).
   *
   * The optional fourth OnTick argument is our accumulated active-frame time in Blue ticks. Its per-realm origin survives OS replacement; only pumping advances it, with deltas clamped to 0–100 ms. Real/sim clocks and the registration cookie keep their existing meaning.
   *
   * At its end, as Carbon's (BlueOS.cpp:767-772), it adds the frame's log counts to their statistics and updates
   * Blue's statistics (`g_statistics.Update`), before a callback's failure is rethrown.
   *
   * @adapted Carbon also drives scheduler, IO and recycling work, and the desMan's deletes, which our library tick
   *   runs after this pump, so the statistics update before them, not after (BlueOS.cpp:763-772). Carbon
   *   can also dilate or rebase simulation time; none of that is ported. The frame's times are ComputeTimeValues's
   *   (:700-708), as Carbon's with time advancing in the pump. It increments the pump count before callbacks rather
   *   than after them, permits nested pumping, and still calls snapshot entries
   *   removed during another callback. Native pumping guards reentrancy and checks
   *   current registration before each tick (BlueOS.cpp:674-679,2172-2182).
   *   Callback exceptions are caught so delivery continues. The retained failure
   *   is rethrown only if truthy; falsy thrown values may be swallowed. The method
   *   returns this service instead of Carbon's void return.
   * @returns {BlueOS} This service when no truthy failure remains.
   * @throws {*} The retained callback failure, when truthy.
   */
  PumpOS()
  {
    // BLUE_STATS_ZONE (BlueOS.cpp:649).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlueOS/PumpOS");
    try
    {
      const activeSample = BlueOS.monotonic();
      if (this._activeClockSample !== null)
      {
        // Browser suspension is not resource disuse. A resumed frame contributes
        // at most 100 ms, never the whole hidden/breakpoint/loading interval.
        BlueOS.activeTime += Math.min(100, Math.max(0, activeSample - this._activeClockSample))
          * TICKS_PER_MILLISECOND;
      }
      this._activeClockSample = activeSample;

      this._pumpTicks++;
      const { actualTime } = this.ComputeTimeValues();

      const realTime = this._realTime;
      const simTime = this._simTime;
      const activeTime = BlueOS.activeTime;
      let failure = null;

      // Snapshot entries remain eligible even if removed during an earlier callback.
      const tickers = this._tickers.slice();
      for (let i = 0; i < tickers.length; i++)
      {
        const entry = tickers[i];

        try
        {
          entry.cb.OnTick(realTime, simTime, entry.cookie, activeTime);
        }
        catch (error)
        {
          failure ??= error;
        }
      }

      // The timestamp goes into the rotating array, and the frame rate is averaged over fpsRefreshRate's worth of
      // pumps, as many as the array holds (BlueOS.cpp:735-754).
      this._timeStampIdx = (this._timeStampIdx + 1) % nTimeStamps;
      this._timeStamps[this._timeStampIdx] = actualTime;
      let steps = Math.trunc(this._fps * this._fpsRefreshRate * 1e-7);
      if (steps >= nTimeStamps)
      {
        steps = nTimeStamps - 1;
      }
      else if (steps < 1)
      {
        steps = 1;
      }
      let last = this._timeStampIdx - steps;
      if (last < 0)
      {
        last += nTimeStamps;
      }
      const denominator = (actualTime - this._timeStamps[last]) * 1e-7;
      this._fps = denominator ? steps / denominator : 0;

      this.CaptureLogCountsToStats();
      g_statistics.Update();

      if (failure)
      {
        throw failure;
      }

      return this;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }


  /**
   * The frame's times (BlueOS.cpp:479-635): the actual and smoothed deltas since the last call, each clamped at 0 and
   * set in milliseconds on its statistic; the real time is the smoothed time and the simulation time follows it; the
   * delta used, by default the actual one, in seconds, set on its statistic in milliseconds.
   *
   * @adapted Carbon writes its two results through out-parameters; they are returned. Its previous times are
   *   function statics, one for the process; here they are the OS's own. The simulation time is locked to the real
   *   time, so the sync nudge and dilation (:516-532, :561-602) are not ported.
   * @returns {{actualTime: number, deltaT_sec: number}} The actual time, in Blue ticks, and the delta used, in seconds.
   * @carbon
   */
  ComputeTimeValues()
  {
    // BLUE_STATS_ZONE (BlueOS.cpp:481).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlueOS/ComputeTimeValues");
    const actualTime = this.GetActualTime();
    this._prevActualTime ??= actualTime;
    let actualDeltaT = actualTime - this._prevActualTime;
    if (actualDeltaT < 0)
    {
      CCP_LOG("Clamping negative actualDeltaT of %f secs to zero", actualDeltaT / ONE_SECOND_F);
      actualDeltaT = 0;
    }
    // CCP_STATS_SET casts to uint64_t, so the milliseconds are whole.
    STAT_actualDeltaT.Set(Math.trunc(actualDeltaT / TICKS_PER_MILLISECOND));
    this._prevActualTime = actualTime;

    const smoothedTime = this.GetSmoothedTime();
    this._prevSmoothedTime ??= smoothedTime;
    let smoothedDeltaT = smoothedTime - this._prevSmoothedTime;
    if (smoothedDeltaT < 0)
    {
      CCP_LOG("Clamping negative smoothedDeltaT of %f secs to zero", smoothedDeltaT / ONE_SECOND_F);
      smoothedDeltaT = 0;
    }
    STAT_smoothedDeltaT.Set(Math.trunc(smoothedDeltaT / TICKS_PER_MILLISECOND));
    this._prevSmoothedTime = smoothedTime;

    this._realTime = smoothedTime;
    this._simTime = this._realTime;

    let deltaT_sec;
    if (this._useNominalDeltaT) deltaT_sec = this._nominalDeltaTSec;
    else if (this._useSmoothedDeltaT) deltaT_sec = smoothedDeltaT / ONE_SECOND_F;
    else deltaT_sec = actualDeltaT / ONE_SECOND_F;

    deltaT_sec *= this._timeScaler;

    if (deltaT_sec < 0) CCP_LOGERR("ERROR: deltaT_sec < 0 --- value is %f", deltaT_sec);

    STAT_usedDeltaT.Set(Math.trunc(deltaT_sec * 1000));

    TelemetryZone.end(zone);
    return { actualTime, deltaT_sec };
  }


  /**
   * Adds each severity's log count since the last frame to its statistic, then sets the count to 0
   * (BlueOS.cpp:2204-2215).
   * @returns {void}
   * @carbon
   */
  CaptureLogCountsToStats()
  {
    logInfo.Add(GetLogCounter(LogType.LOGTYPE_INFO));
    logNotice.Add(GetLogCounter(LogType.LOGTYPE_NOTICE));
    logWarn.Add(GetLogCounter(LogType.LOGTYPE_WARN));
    logErr.Add(GetLogCounter(LogType.LOGTYPE_ERR));

    SetLogCounter(LogType.LOGTYPE_INFO, 0);
    SetLogCounter(LogType.LOGTYPE_NOTICE, 0);
    SetLogCounter(LogType.LOGTYPE_WARN, 0);
    SetLogCounter(LogType.LOGTYPE_ERR, 0);
  }


  /**
   * Returns the current frame's real time, `mRealTime`, on the runtime epoch:
   * the value OnTick received as realTime. Hosts that drive a scene pass this
   * and GetCurrentFrameTime as its real and simulation time.
   *
   * Carbon exposes mRealTime to Python but declares no C++ accessor on IBlueOS.
   *
   * @returns {number} Blue ticks since the runtime epoch.
   */
  GetRealTime()
  {
    return this._realTime;
  }


  /**
   * Returns a new BeInfo snapshot containing clocks and the pump count.
   *
   * @adapted Carbon returns its live state (BlueOS.cpp:1339-1342). A retained
   *   JavaScript snapshot does not update. Only the frame's real and simulation
   *   times, construction time, pump count, frame rate and its refresh rate are
   *   populated, on the runtime epoch; other fields retain BeInfo defaults.
   *   Simulation dilation and rebasing are not represented.
   * @returns {BeInfo} A new, partially populated snapshot.
   */
  GetInfo()
  {
    const info = new BeInfo();
    info.realTime = this._realTime;
    info.simTime = this._simTime;
    info.startTime = this._startTime;
    info.pumpTicksTotal = this._pumpTicks;
    info.fps = this._fps;
    info.fpsRefreshRate = this._fpsRefreshRate;
    return info;
  }


  /**
   * Registers a callback and cookie for pump ticks, ignoring duplicate pairs.
   *
   * @adapted Schema identity enforces IBlueEvents at runtime. Carbon accepts a
   *   typed pointer and returns void; this method returns the service.
   * @param {object} cb An object implementing IBlueEvents.
   * @param {*} [cookie=null] Value passed back on each tick.
   * @returns {BlueOS} This service.
   * @throws {TypeError} If cb does not declare IBlueEvents.
   */
  RegisterForTicks(cb, cookie = null)
  {
    // Enforce the declared IBlueEvents interface before registration.
    if (!BeClasses.DynamicCast(cb, IBlueEvents))
    {
      throw new TypeError("BlueOS.RegisterForTicks expects an IBlueEvents.");
    }

    if (!this._tickers.some(entry => entry.cb === cb && entry.cookie === cookie))
    {
      this._tickers.push({ cb, cookie });
    }

    return this;
  }


  /**
   * Removes the registration matching both callback and cookie, if present.
   *
   * @adapted Returns this service instead of Carbon's void return.
   * @param {object} cb The registered IBlueEvents object.
   * @param {*} [cookie=null] The cookie supplied at registration.
   * @returns {BlueOS} This service.
   */
  UnregisterForTicks(cb, cookie = null)
  {
    const index = this._tickers.findIndex(entry => entry.cb === cb && entry.cookie === cookie);
    if (index >= 0)
    {
      this._tickers.splice(index, 1);
    }

    return this;
  }


  /**
   * Checks whether a callback is registered with any cookie.
   *
   * Carbon exposes no registration query. This method checks callback identity without delivering ticks.
   *
   * @param {object} cb An IBlueEvents object.
   * @returns {boolean} Whether any registration contains the callback.
   */
  IsRegisteredForTicks(cb)
  {
    return this._tickers.some(entry => entry.cb === cb);
  }


  /**
   * `RegisterForSimTimeRebase` (BlueOS.cpp:1752-1760).
   *
   * @notSupported Carbon rebases only on a server TiDi sync packet
   *   (BNT_SIMCLOCK_SYNC_INIT, BlueOS.cpp:1788-1809), which cannot reach the browser.
   *   Call sites are commented out where Carbon has them.
   * @param {object} _cb An object implementing ISimTimeRebaseNotify; unused.
   * @returns {never}
   * @throws {Error} Always.
   */
  RegisterForSimTimeRebase(_cb)
  {
    throw new Error("RegisterForSimTimeRebase: no TiDi sync reaches the browser, so the simulation clock is never rebased.");
  }


  /**
   * `UnregisterForSimTimeRebase` (BlueOS.cpp:1762-1768).
   *
   * @notSupported Nothing can register (RegisterForSimTimeRebase), because no TiDi
   *   sync reaches the browser.
   * @param {object} _cb An object implementing ISimTimeRebaseNotify; unused.
   * @returns {never}
   * @throws {Error} Always.
   */
  UnregisterForSimTimeRebase(_cb)
  {
    throw new Error("UnregisterForSimTimeRebase: no TiDi sync reaches the browser, so nothing is registered for a rebase.");
  }


  /**
   * Returns the fallback result for a runtime without Stackless Python.
   *
   * @adapted Carbon invokes StacklessMain and reports whether it succeeds with
   *   Stackless support (BlueOS.cpp:855-896). This method follows only its
   *   non-Stackless branch; it does not query scheduler status or run a scheduler.
   * @returns {boolean} False.
   */
  RunStackless()
  {
    return false;
  }


  /**
   * Reads host milliseconds from performance.now, which every browser and Node have.
   *
   * Browser host-clock adapter for native timing consumers.
   *
   * @returns {number} Host milliseconds since the page or process started.
   */
  static monotonic()
  {
    return performance.now();
  }


  /**
   * Shared active-frame time, in Blue ticks, retained across OS replacements.
   *
   * Carbon has no resource-age clock; our lifetime emulation consumes the optional fourth tick argument. This is independent of real/sim time.
   *
   * @type {number}
   */
  static activeTime = 0;
}

// Carbon's row: BlueOS_Blue.cpp:474-479 (Pump). frameClock (:280) holds a Python object pointer and has no row.
be.define({
  name: "BlueOS",
  // BlueOS.h:41-43: the C++ base list, in Carbon's order.
  inherit: [ IBlueOS, BeInfo ],
  interfaces: [ IBlueOS ],
  members: [
    [ be.METHOD, "Pump", be.WRAP, "PumpOS" ]
  ]
})(BlueOS);
