import { BeClasses } from "#exposure/registry";
// Source: blue/include/IBlueOS.h, blue/src/BlueOS.h and BlueOS.cpp.
// Host-driven clock and tick pump; scheduler, IO and process services remain on the interface.
import { exposure as be } from "#be";
import { meta, type } from "#schema";
import { BeInfo } from "./BeInfo.js";
import { IBlueEvents } from "../interfaces/IBlueEvents.js";
import { IBlueOS } from "../interfaces/IBlueOS.js";
import { CcpTime } from "../CcpTime.js";
import { CcpDateTime } from "../CcpDateTime.js";
import { BeTimer } from "#exposure/BeTimer";
import { CcpStaticStatisticsEntry } from "../../global/statistics/CcpStaticStatisticsEntry.js";
import { CcpStatisticsType_t } from "../../global/consts/ccpStatistics.js";
import { GetLogCounter, SetLogCounter, LogType, CCP_LOG, CCP_LOGERR, CCP_LOGERR_CH, CCP_LOG_DEFINE_CHANNEL, formatMessage } from "#logging";
import { BLUEERROR } from "#consts/blue";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { BlueStatistics, g_statistics } from "./BlueStatistics.js";
import { CjsBlueScheduler } from "./CjsBlueScheduler.js";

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
  // BeInfo's members (IBlueOS.h:56-90): BlueOS's second C++ base, whose fields it declares itself.

  /** `mStructSize`: the size of BeInfo, which has no meaning without C++ layout. */
  structSize = 0;


  /** `mRealTime`: the frame's real time, set at construction and by each pump. */
  realTime = 0;


  /** `mSimTime`: the frame's simulation time, set at construction and by each pump. */
  simTime = 0;


  /** `mSimDilation`: the factor between real and simulation time advancing (BlueOS.cpp:258). */
  simDilation = 1;


  /** `mDilationSyncFactor`: the dilation synchronization is based on (BlueOS.cpp:261). */
  dilationSyncFactor = 1;


  /** `mFps`: frames a second, averaged by each pump (BlueOS.cpp:738-754). */
  fps = 0;


  /** `mFpsRefreshRate`: how long the frame rate is averaged over, in ticks, as Startup sets it (BlueOS.cpp:805). */
  fpsRefreshRate = 10000000;


  /** `mLockFramerate`: a frame rate lock, 0 for none; Carbon reads it nowhere (BlueOS.cpp:806). */
  lockFramerate = 0;


  /** `m_pumpTicksTotal`: pump calls since creation. */
  pumpTicksTotal = 0;


  /** `m_ioRunsTotal`: special IO scheduling runs; 0, as Startup sets it (BlueOS.cpp:802), and nothing counts them. */
  ioRunsTotal = 0;


  /** `mSleepTime`: 1, as Startup sets it (BlueOS.cpp:797); the pump no longer reads it. */
  sleepTime = 1;


  /** `mOverrideFG`: -1 always background, 1 always foreground, 0 neither, as Startup sets it (BlueOS.cpp:798). */
  overrideFG = 0;


  /** `mStartTime`: set nowhere in Carbon. */
  startTime = 0;


  /** `mExtraFakeTime`: set nowhere in Carbon. */
  extraFakeTime = 0;


  /** `mTimeWarp`: the speed of time, 1; obsolete (BlueOS.cpp:284). */
  timeWarp = 1;


  /** `mTurnOffSetError`: quiets SetError for one report. */
  turnOffSetError = false;


  /**
   * `mErrorLog`: the errors SetError recorded, oldest first; each `{ error, source, description, timestamp, osError }`,
   * as Carbon's `IBlueOS::Error` (IBlueOS.h:157-164).
   *
   * @type {Array<{error: number, source: string|null, description: string|null, timestamp: number, osError: number}>}
   */
  _errorLog = [];


  /** The next error's timestamp: Carbon's function-static counter in SetError (BlueOS.cpp:1209-1210). */
  static _errorCounter = 0;


  /** `s_chErr`: the channel the error log is flushed to (BlueOS.cpp:51). */
  static _errorChannel = CCP_LOG_DEFINE_CHANNEL("ERR");


  /** `mTimeAdjusted`: 0; obsolete (BlueOS.cpp:285). */
  timeAdjusted = 0;


  /** `mMiniDump`: whether the executable writes its own minidumps (BlueOS.cpp:294). */
  miniDump = false;


  /** `mBuildno`: the build number, -1 as the constructor sets it (BlueOS.cpp:289). */
  buildno = -1;


  /**
   * `mUTCAdj` (BlueOS.h:73): the Blue time at the host clock's origin, in ticks on the runtime epoch
   * (`BLUE_EPOCH_UNIX_MS`), which GetActualTime adds the elapsed host time to. SetTime sets it.
   */
  _startTime = 0;


  /** The host clock at construction, in milliseconds. */
  _originMs = 0;


  /** `mTimer` (BlueOS.h:79): the performance timer GetCycles reads, reset by the constructor (BlueOS.cpp:283). */
  timer = new BeTimer();


  /** `mExitTime` (BlueOS.h:130): the actual time the last pump ended, 0 before the first (BlueOS.cpp:276). */
  exitTime = 0;


  /** `mExternalTime`: the time between the last pump's end and this one's start (BlueOS.cpp:710-713). */
  externalTime = 0;


  /**
   * `mAdvanceTimeInPump`: true, as the constructor sets it (BlueOS.cpp:242); false stops PumpOS computing the
   * frame's times, for a host that sets them with SetTime.
   */
  advanceTimeInPump = true;


  /**
   * Last pump's host milliseconds; NaN until the first frame, so the field holds a number from construction, as the
   * previous times do.
   */
  _activeClockSample = NaN;


  /**
   * `sPrevActualTime` (BlueOS.cpp:489): the actual time ComputeTimeValues last read; NaN before its first call, where
   * Carbon's function static is initialised. A number from construction, so storing each frame's time does not box it.
   */
  _prevActualTime = NaN;


  /** `mTimeStamps` (BlueOS.h:126): the last pumps' actual times, for the running frame-rate average. */
  _timeStamps = new Float64Array(nTimeStamps);


  /** `mTimeStampIdx`: the slot the last pump wrote; -1 before the first (BlueOS.cpp:803). */
  _timeStampIdx = -1;


  /**
   * `sPrevSmoothedTime` (BlueOS.cpp:510): the smoothed time ComputeTimeValues last read; NaN before its first call,
   * where Carbon's function static is initialised. A number from construction, as `_prevActualTime`.
   */
  _prevSmoothedTime = NaN;


  /** `mNominalDeltaTSec` (BlueOS.cpp:421): the delta used when the nominal one is chosen, in seconds. */
  nominalDeltaT_sec = 0.033;


  /** `mUseNominalDeltaT` (BlueOS.cpp:423-434): false, as InitVariableTicking sets it. */
  useNominalDeltaT = false;


  /** `mUseSmoothedDeltaT` (BlueOS.cpp:437): false, as InitVariableTicking sets it. */
  useSmoothedDeltaT = false;


  /** `mTimeScaler` (BlueOS.cpp:439): scales the delta used, 1 as InitVariableTicking sets it. */
  timeScaler = 1;


  /** `mDilationSyncBaseWallclockTime`: the real time of the last sync, the constructor's real time (BlueOS.cpp:259). */
  _dilationSyncBaseWallclockTime = 0;


  /** `mDilationSyncBaseSimTime`: the simulation time of the last sync, the constructor's (BlueOS.cpp:260). */
  _dilationSyncBaseSimTime = 0;


  /** `mSimClockLockedToRealClock`: true until EnableSimDilation, while the simulation time is the real time. */
  _simClockLockedToRealClock = true;


  /** `mDynamicSimDilationEnabled`: whether this node runs its own simulation clock, set by EnableSimDilation. */
  _dynamicSimDilationEnabled = false;


  /** `mMinSimDilation`: the least dilation allowed (BlueOS.cpp:269). */
  minSimDilation = 0.1;


  /** `mMaxSimDilation`: the most dilation allowed (BlueOS.cpp:270). */
  maxSimDilation = 1;


  /** `mDilationOverloadThreshold`: how long, in ticks, the node is overloaded before it slows (BlueOS.cpp:271). */
  dilationOverloadThreshold = 10 * 1000 * 10000;


  /** `mDilationUnderloadThreshold`: how long, in ticks, the node is underloaded before it speeds up (BlueOS.cpp:272). */
  dilationUnderloadThreshold = 2 * 1000 * 10000;


  /** `mDilationOverloadAdjustment`: the factor that slows the dilation (BlueOS.cpp:273). */
  dilationOverloadAdjustment = 0.8254;


  /** `mDilationUnderloadAdjustment`: the factor that speeds the dilation up (BlueOS.cpp:274). */
  dilationUnderloadAdjustment = 1.059254;


  /** `mDebugLevel`: the level of debug checks, 0 (BlueOS.cpp:287); its heap check is Windows-only (:86-110). */
  debuglevel = 0;


  /** `mLanguageID`: the language resources load in, "EN" (BlueOS.cpp:244); GetLanguageId returns it. */
  languageID = "EN";


  /** `mUseRDTSC`: whether to time with the rdtsc instruction, false (BlueOS.cpp:300); Carbon reads it nowhere. */
  useRDTSC = false;


  /** `m_desiredFrameTimeMilliseconds{10}` (BlueOS.h:195): the frame time Sleep paces to, which only Stackless pumps call. */
  _desiredFrameTimeMilliseconds = 10;


  /** `m_startupArgs` (BlueOS.h:150): the startup arguments, as SetStartupArgs was given them. */
  _startupArgs = [];


  /** `m_startupArgsMap` (BlueOS.h:151): each argument after the first, by name, to the value after its `=`. */
  _startupArgsMap = new Map();


  /** `mSlugTimeMinMs`: the least slug delay, in milliseconds, 0 (BlueOS.cpp:444). */
  slugTimeMinMs = 0;


  /** `mSlugTimeMaxMs`: the most slug delay, in milliseconds, 0 (BlueOS.cpp:445). */
  slugTimeMaxMs = 0;


  /** `mSlugTimeCurrentMs`: the slug delay now, in milliseconds (BlueOS.cpp:446). */
  slugTimeCurrentMs = 0;


  /** `mSlugTimeDeltaMs`: how fast the slug delay moves, in milliseconds a second (BlueOS.cpp:447). */
  slugTimeDeltaMs = 1;


  /** `mIsSlugTimeIncreasing`: whether the slug delay is rising (BlueOS.cpp:448). */
  isSlugTimeIncreasing = true;


  /**
   * `mPID`: the process ID (BlueOS.cpp:246).
   *
   * @adapted the library makes no process calls, so it runs in a page; the ID is 0
   * @type {number}
   */
  pid = 0;


  /** `m_frameTimeTimeout( 0 )` (BlueOS.cpp:241): the frame time, in milliseconds, past which the process hangs; 0 is off. */
  _frameTimeTimeout = 0;


  /**
   * Ours: the scheduler, standing in for the tasklet and thread work Carbon's pump drives. The pump starts its frame,
   * then runs its walks and jobs in BeRecycler's slot (BlueOS.cpp:762).
   *
   * @type {CjsBlueScheduler}
   */
  scheduler = new CjsBlueScheduler();

  /** Registrants of `RegisterForTicks`, each with the cookie it supplied. */
  _tickers = [];

  /** The tickers a pump ticks, copied from `_tickers` into this one array, made once (TickTickers' copy, BlueOS.cpp:2176). */
  _tickSnapshot = [];

  /** `mInsidePump` (BlueOS.h:84): whether a pump is running, so a pump called from inside it returns. */
  _insidePump = false;

  /** The frame's times ComputeTimeValues writes, Carbon's out-parameters as one record, made once. */
  _timeValues = { actualTime: 0, deltaT_sec: 0 };


  /**
   * `mFrameClock` (BlueOS.h:56), Blue's READWRITE `frameClock` attribute
   * (BlueOS_Blue.cpp:280, "Clock that ticks on frame basis"): an optional
   * object the host installs to filter the frame's real time. Its
   * `Sample()` returns a sequence whose first entry is the time, in Blue
   * ticks on the runtime epoch, and SetTime calls its `Rebase()`. Null samples the actual time.
   *
   * Carbon's game client installs a Python clock here; that algorithm is not
   * in Carbon's source, so none ships with the runtime. A plain field with no
   * row: no member may hold a Python object pointer.
   * @type {?{ Sample(): ArrayLike<number>, Rebase(): void }}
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

    this._originMs = BlueOS.monotonic();
    this.SetTime();
    this.realTime = this.GetActualTime();
    this.simTime = this.realTime;
    this._dilationSyncBaseWallclockTime = this.realTime;
    this._dilationSyncBaseSimTime = this.simTime;

    // BlueOS.cpp:302-303.
    this.InitSlug();
    this.InitVariableTicking();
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
   *   (CcpTime.cpp:219-246, :271-286). UTC is `CcpTime.timeToFileTime`.
   * - There is no server-sync adjustment, and the host clock is anchored at
   *   construction. It reads performance.now, which later wallclock
   *   adjustments do not move.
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
    return this.simTime;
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
   * Carbon's PumpOS outside Apple builds (BlueOS.cpp:640-645): the pump is PumpOSInternal.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  PumpOS()
  {
    this._PumpOSInternal();
  }


  /**
   * `PumpOSInternal` (BlueOS.cpp:647-775): refreshes the frame clock and ticks the registrants (`TickTickers`). A
   * pump called from inside one returns (BlueOS.cpp:674-679), and the pump is counted after the ticks (:734).
   *
   * Real time is the smoothed time (BlueOS.cpp:512, 552) and simulation time
   * follows it, as Carbon's does while the sim clock is locked to the real one
   * (:554-556); both are on the runtime epoch (see GetActualTime) and are what
   * OnTick receives (BlueOS.cpp:2190).
   *
   * The optional fourth OnTick argument is our accumulated active-frame time in Blue ticks. Its per-realm origin survives OS replacement; only pumping advances it, with deltas clamped to 0–100 ms. Real/sim clocks and the registration cookie keep their existing meaning.
   *
   * At its end, as Carbon's (BlueOS.cpp:767-772), it adds the frame's log counts to their statistics and updates
   * Blue's statistics (`g_statistics.Update`).
   *
   * After the ticks, the scheduler's walks and jobs run in BeRecycler's slot (BlueOS.cpp:762), then the desMan's
   * pending deletes (`BeClasses->ProcessPendingDeletes`, :763), before the statistics.
   *
   * @adapted the scheduler's frame start (budgets and settings written to its managers) runs first, before the frame
   *   clock; Carbon has no scheduler. The Stackless work (the sleep and packet delivery, :687-696) is not ported;
   *   EvaluateTimeDilation, whose whole body is Stackless, is called empty.
   * @adapted `_insidePump` clears in a finally: a host frame clock's exception propagates (see GetSmoothedTime), and
   *   without it every later pump would return silently
   * @returns {void}
   */
  _PumpOSInternal()
  {
    // BLUE_STATS_ZONE (BlueOS.cpp:649).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlueOS/PumpOS");

    // BlueOS.cpp:674-679: a pump called from inside one returns.
    if (this._insidePump)
    {
      TelemetryZone.end(zone);
      return;
    }
    this._insidePump = true;

    try
    {
      // Ours: the scheduler's frame start writes this frame's budgets and settings before anything spends them.
      this.scheduler.Tick();

      const activeSample = BlueOS.monotonic();
      if (!Number.isNaN(this._activeClockSample))
      {
        // Browser suspension is not resource disuse. A resumed frame contributes
        // at most 100 ms, never the whole hidden/breakpoint/loading interval.
        BlueOS.activeTime += Math.min(100, Math.max(0, activeSample - this._activeClockSample))
          * TICKS_PER_MILLISECOND;
      }
      this._activeClockSample = activeSample;

      // BlueOS.cpp:701-713: the frame's times when the pump advances time, and the time spent outside the pump.
      const times = this._timeValues;
      times.actualTime = 0;
      times.deltaT_sec = 0;
      if (this.advanceTimeInPump)
      {
        this.ComputeTimeValues(times);
      }
      const actualTime = times.actualTime;
      if (this.exitTime)
      {
        this.externalTime = actualTime - this.exitTime;
      }

      this.DoSlug(times.deltaT_sec);

      // BlueOS.cpp:729.
      this._EvaluateTimeDilation();

      this._TickTickers();

      this.pumpTicksTotal++;

      // The timestamp goes into the rotating array, and the frame rate is averaged over fpsRefreshRate's worth of
      // pumps, as many as the array holds (BlueOS.cpp:735-754).
      this._timeStampIdx = (this._timeStampIdx + 1) % nTimeStamps;
      this._timeStamps[this._timeStampIdx] = actualTime;
      let steps = Math.trunc(this.fps * this.fpsRefreshRate * 1e-7);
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
      this.fps = denominator ? steps / denominator : 0;

      // BlueOS.cpp:762: BeRecycler's slot. The walks keep alive what this frame used and run the desMan's claims.
      this.scheduler.RunWalks();
      // BlueOS.cpp:763: the deletes act on what the claims walk found this frame.
      BeClasses.graph.desMan.ProcessPendingDeletes();

      this.CaptureLogCountsToStats();
      g_statistics.Update();
      this.exitTime = this.GetActualTime();
    }
    finally
    {
      this._insidePump = false;
      TelemetryZone.end(zone);
    }
  }


  /**
   * `EvaluateTimeDilation` (BlueOS.cpp:1870-1964): its whole body is under CCP_STACKLESS (:1872-1963), so in the
   * build the port follows it does nothing.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  _EvaluateTimeDilation()
  {
  }


  /**
   * `TickTickers` (BlueOS.cpp:2173-2202): ticks a copy of the registrants, each with the real and simulation time and
   * its cookie, passing over one an earlier tick removed. A tick's exception is reported as Carbon reports a Python
   * ticker's (`PyFlushError`, BluePython.cpp:1014-1023): through SetError, and the next registrant ticks.
   *
   * @adapted the copy is one array made once, not a new one each pump; OnTick's fourth argument is our active time (see
   *   PumpOS); JavaScript has no Python exception handler, so the exception goes straight to SetError
   * @returns {void}
   */
  _TickTickers()
  {
    // The copy is cut back only when the list has shrunk: setting an array's length every pump costs as much as the
    // copy.
    const tickers = this._tickSnapshot;
    const count = this._tickers.length;
    if (tickers.length > count) tickers.length = count;
    for (let i = 0; i < count; i++) tickers[i] = this._tickers[i];

    for (let i = 0; i < count; i++)
    {
      const entry = tickers[i];
      // The ticker was removed during a different tick. An entry still at its index is still registered, so only one
      // that has moved is searched for.
      if (this._tickers[i] !== entry && this._FindTicker(entry.cb, entry.cookie) < 0) continue;

      try
      {
        entry.cb.OnTick(this.realTime, this.simTime, entry.cookie, BlueOS.activeTime);
      }
      catch (error)
      {
        this.SetError(BLUEERROR.BEDEF, null, "Unhandled exception: %s\n%s", entry.cookie, error instanceof Error ? error.stack : String(error));
      }
    }
  }


  /**
   * `std::find` over `mTickers` (BlueOS.cpp:327, :341, :2180): the index of the registration with this callback and
   * cookie, matched as `Ticker::operator==` matches (BlueOS.h:113), or -1.
   *
   * @param {object} cb The IBlueEvents object.
   * @param {*} cookie The cookie supplied at registration.
   * @returns {number} The registration's index, or -1.
   */
  _FindTicker(cb, cookie)
  {
    const tickers = this._tickers;
    for (let i = 0; i < tickers.length; i++)
    {
      if (tickers[i].cb === cb && tickers[i].cookie === cookie) return i;
    }
    return -1;
  }


  /**
   * The frame's times (BlueOS.cpp:479-635): the actual and smoothed deltas since the last call, each clamped at 0 and
   * set in milliseconds on its statistic; the real time is the smoothed time and the simulation time follows it; the
   * delta used, by default the actual one, in seconds, set on its statistic in milliseconds.
   *
   * @adapted Carbon's two out-parameters are one record the caller gives. Its previous times are
   *   function statics, one for the process; here they are the OS's own. The sync nudge (:516-532) is Stackless-only,
   *   and the pending dilation events and the sync master (:563-581, :589-597) are set only by the Stackless
   *   sim-clock packet (:1772-1861), so none of them is ported.
   * @param {{actualTime: number, deltaT_sec: number}} out Receives the actual time, in Blue ticks, and the delta used, in
   *   seconds.
   * @returns {void}
   * @carbon
   */
  ComputeTimeValues(out)
  {
    // BLUE_STATS_ZONE (BlueOS.cpp:481).
    const zone = TelemetryZone.begin(BlueStatistics.blueTelemetryZoneCategory(), "BlueOS/ComputeTimeValues");
    const actualTime = this.GetActualTime();
    if (Number.isNaN(this._prevActualTime)) this._prevActualTime = actualTime;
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
    if (Number.isNaN(this._prevSmoothedTime)) this._prevSmoothedTime = smoothedTime;
    let smoothedDeltaT = smoothedTime - this._prevSmoothedTime;
    if (smoothedDeltaT < 0)
    {
      CCP_LOG("Clamping negative smoothedDeltaT of %f secs to zero", smoothedDeltaT / ONE_SECOND_F);
      smoothedDeltaT = 0;
    }
    STAT_smoothedDeltaT.Set(Math.trunc(smoothedDeltaT / TICKS_PER_MILLISECOND));
    this._prevSmoothedTime = smoothedTime;

    this.realTime = smoothedTime;

    if (this._simClockLockedToRealClock)
    {
      this.simTime = this.realTime;
    }
    else if (this._dynamicSimDilationEnabled)
    {
      this.simTime = Math.trunc(this._dilationSyncBaseSimTime + (this.realTime - this._dilationSyncBaseWallclockTime) * this.simDilation);
    }
    else
    {
      this.simTime += Math.trunc(smoothedDeltaT * this.simDilation);
    }

    let deltaT_sec;
    if (this.useNominalDeltaT) deltaT_sec = this.nominalDeltaT_sec;
    else if (this.useSmoothedDeltaT) deltaT_sec = smoothedDeltaT / ONE_SECOND_F;
    else deltaT_sec = actualDeltaT / ONE_SECOND_F;

    deltaT_sec *= this.timeScaler;

    if (deltaT_sec < 0) CCP_LOGERR("ERROR: deltaT_sec < 0 --- value is %f", deltaT_sec);

    STAT_usedDeltaT.Set(Math.trunc(deltaT_sec * 1000));

    TelemetryZone.end(zone);
    out.actualTime = actualTime;
    out.deltaT_sec = deltaT_sec;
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
   * Carbon `PyEnableSimDilation` (BlueOS.cpp:1617-1636), exposed as EnableSimDilation: this node runs its own
   * simulation clock from now on. The first call moves the simulation time and its sync base by `offset`.
   *
   * @implemented
   * @param {number} [offset=0] Ticks to move the simulation clock.
   * @returns {void}
   */
  EnableSimDilation(offset = 0)
  {
    this._simClockLockedToRealClock = false;
    if (this._dynamicSimDilationEnabled === false)
    {
      this.simTime += offset;
      this._dilationSyncBaseSimTime += offset;
    }
    this._dynamicSimDilationEnabled = true;
  }


  /**
   * Carbon `PyRegisterClientIDForSimTimeUpdates` (BlueOS.cpp:1638-1677), exposed as RegisterClientIDForSimTimeUpdates:
   * outside Stackless, as here, its body is empty.
   *
   * @implemented
   * @param {number} _clientID Client ID.
   * @returns {void}
   */
  RegisterClientIDForSimTimeUpdates(_clientID)
  {
  }


  /**
   * Carbon `PyUnregisterClientIDForSimTimeUpdates` (BlueOS.cpp:1679-1712), exposed as
   * UnregisterClientIDForSimTimeUpdates: outside Stackless, as here, its body is empty.
   *
   * @implemented
   * @param {number} _clientID Client ID.
   * @returns {void}
   */
  UnregisterClientIDForSimTimeUpdates(_clientID)
  {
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
    return this.realTime;
  }


  /**
   * `SetTime` (BlueOS.cpp:1062-1094): sets the actual time to `time`, or to the system time when it is 0, waiting
   * for the system clock to move so the time is taken at its edge; moves the real time to it and the simulation time
   * by the difference times the dilation; and rebases the frame clock. With no time it spins until Date.now moves,
   * up to a millisecond; the constructor calls it so.
   *
   * @adapted Uses the shared runtime epoch rather than absolute FILETIME; the system time is Date.now's.
   * @param {number} [time=0] Blue ticks since the runtime epoch, or 0 for now.
   * @returns {void}
   */
  SetTime(time = 0)
  {
    if (!time)
    {
      const t0 = BlueOS.timeNow();
      for (;;)
      {
        time = BlueOS.timeNow();
        if (t0 !== time)
        {
          break;
        }
      }
    }
    const wc = Math.round((BlueOS.monotonic() - this._originMs) * TICKS_PER_MILLISECOND);
    this._startTime = time - wc;
    const diff = time - this.realTime;

    this.realTime = time;
    this.simTime += Math.trunc(diff * this.simDilation);
    if (this.frameClock)
    {
      this.frameClock.Rebase();
    }
  }


  /**
   * Carbon `PyGetTime` (BlueOS.cpp:1347-1367), exposed as GetTime and deprecated there: the actual time when
   * `benchmark` is non-zero, else the frame's real time.
   *
   * @adapted Uses the shared runtime epoch rather than absolute FILETIME.
   * @param {number} [benchmark=0] Non-zero for the actual time.
   * @returns {number} Blue ticks since the runtime epoch.
   */
  GetTime(benchmark = 0)
  {
    return benchmark ? this.GetActualTime() : this.realTime;
  }


  /**
   * Carbon `PyGetWallclockTime` (BlueOS.cpp:1369-1372), exposed as GetWallclockTime: the frame's real time.
   *
   * @adapted Uses the shared runtime epoch rather than absolute FILETIME.
   * @returns {number} Blue ticks since the runtime epoch.
   */
  GetWallclockTime()
  {
    return this.realTime;
  }


  /**
   * Carbon `PyGetWallclockTimeNow` (BlueOS.cpp:1374-1379), exposed as GetWallclockTimeNow: the actual time now.
   *
   * @adapted Uses the shared runtime epoch rather than absolute FILETIME.
   * @returns {number} Blue ticks since the runtime epoch.
   */
  GetWallclockTimeNow()
  {
    return this.GetActualTime();
  }


  /**
   * Carbon `PyGetSystemTimeNow` (BlueOS.cpp:1381-1384 at blue db76c93), exposed as GetSystemTimeNow: the operating
   * system's clock now, in GetWallclockTimeNow's units, without Blue's clock smoothing or server time sync.
   *
   * @adapted Uses the shared runtime epoch rather than absolute FILETIME.
   * @returns {number} Blue ticks since the runtime epoch.
   */
  GetSystemTimeNow()
  {
    return BlueOS.timeNow();
  }


  /**
   * Carbon `PyGetSimTime` (BlueOS.cpp:1381-1384), exposed as GetSimTime: the frame's simulation time.
   *
   * @adapted Uses the shared runtime epoch rather than absolute FILETIME.
   * @returns {number} Blue ticks since the runtime epoch.
   */
  GetSimTime()
  {
    return this.simTime;
  }


  /**
   * Carbon `PyGetCycles` (BlueOS.cpp:1386-1394), exposed as GetCycles: the performance timer's count since the
   * constructor reset it, and its frequency.
   *
   * @implemented
   * @returns {number[]} The count and the counts a second.
   */
  GetCycles()
  {
    return [ this.timer.GetCycles(), BeTimer.getFreq() ];
  }


  /**
   * Carbon `PyTimeDiffInMs` (BlueOS.cpp:1419-1452), exposed as TimeDiffInMs: `t2 - t1` in whole milliseconds,
   * truncated as C++'s integer division.
   *
   * @implemented
   * @param {number} t1 The first time, in Blue ticks.
   * @param {number} t2 The second time, in Blue ticks.
   * @returns {number} Milliseconds.
   */
  TimeDiffInMs(t1, t2)
  {
    return Math.trunc((t2 - t1) / TICKS_PER_MILLISECOND);
  }


  /**
   * Carbon `PyTimeDiffInUs` (BlueOS.cpp:1455-1488), exposed as TimeDiffInUs: `t2 - t1` in whole microseconds,
   * truncated as C++'s integer division.
   *
   * @implemented
   * @param {number} t1 The first time, in Blue ticks.
   * @param {number} t2 The second time, in Blue ticks.
   * @returns {number} Microseconds.
   */
  TimeDiffInUs(t1, t2)
  {
    return Math.trunc((t2 - t1) / 10);
  }


  /**
   * Carbon `PyTimeFromDouble` (BlueOS.cpp:1491-1501), exposed as TimeFromDouble: seconds as Blue ticks.
   *
   * @implemented
   * @param {number} secs Seconds.
   * @returns {number} Blue ticks.
   */
  TimeFromDouble(secs)
  {
    return CcpTime.timeFromDouble(secs);
  }


  /**
   * Carbon `PyTimeAsDouble` (BlueOS.cpp:1504-1517), exposed as TimeAsDouble: Blue ticks as seconds.
   *
   * @implemented
   * @param {number} time Blue ticks.
   * @returns {number} Seconds.
   */
  TimeAsDouble(time)
  {
    return CcpTime.timeAsDouble(time);
  }


  /**
   * Carbon `PyTimeAddSec` (BlueOS.cpp:1520-1537), exposed as TimeAddSec: a time plus seconds.
   *
   * @implemented
   * @param {number} time Blue ticks.
   * @param {number} secs Seconds.
   * @returns {number} Blue ticks.
   */
  TimeAddSec(time, secs)
  {
    return time + CcpTime.timeFromDouble(secs);
  }


  /**
   * Carbon `PyGetTimeParts` (BlueOS.cpp:1540-1577), exposed as GetTimeParts: a time's UTC calendar fields.
   *
   * @adapted The time is on the shared runtime epoch and converts to FILETIME for the calendar; Carbon reports a
   *   failed conversion through SetError and returns NULL, which Python raises, and here it throws.
   * @param {number} time Blue ticks since the runtime epoch.
   * @returns {number[]} Year, month, day of the week, day, hour, minute, second and milliseconds.
   * @throws {Error} When the time is no representable date.
   */
  GetTimeParts(time)
  {
    const st = new CcpDateTime();

    if (!CcpTime.timeAsDateTime(st, Number(CcpTime.timeToFileTime(time))))
    {
      throw new Error("Couldn't convert time.");
    }

    return [ st.year, st.month, st.dayOfWeek, st.day, st.hour, st.minute, st.second, st.milliseconds ];
  }


  /**
   * Carbon `PyGetTimeFromParts` (BlueOS.cpp:1580-1608), exposed as GetTimeFromParts: the time of UTC calendar fields,
   * each cast to an unsigned 16-bit value.
   *
   * @adapted The time is on the shared runtime epoch, converted from the calendar's FILETIME; Carbon reports a failed
   *   conversion through SetError and returns NULL, which Python raises, and here it throws.
   * @param {number} year Year.
   * @param {number} month Month, 1-12.
   * @param {number} day Day of the month.
   * @param {number} hour Hour.
   * @param {number} minute Minute.
   * @param {number} second Second.
   * @param {number} milliseconds Milliseconds.
   * @returns {number} Blue ticks since the runtime epoch.
   * @throws {Error} When the fields are no representable date.
   */
  GetTimeFromParts(year, month, day, hour, minute, second, milliseconds)
  {
    const dt = new CcpDateTime();
    dt.year = year & 0xFFFF;
    dt.month = month & 0xFFFF;
    dt.day = day & 0xFFFF;
    dt.hour = hour & 0xFFFF;
    dt.minute = minute & 0xFFFF;
    dt.second = second & 0xFFFF;
    dt.milliseconds = milliseconds & 0xFFFF;
    const { ok, time } = CcpTime.timeFromDateTime(dt);
    if (!ok)
    {
      throw new Error("Couldn't convert time.");
    }

    // The FILETIME is whole milliseconds, which the round recovers from the Number's quantisation of a value that size.
    return CcpTime.timeFromFileTime(BigInt(Math.round(time / TICKS_PER_MILLISECOND)) * BigInt(TICKS_PER_MILLISECOND));
  }


  /**
   * Carbon `PyGetCpuTime` (BlueOS.cpp:1611-1615), exposed as GetCpuTime: no longer supported, so it always raises.
   *
   * @implemented
   * @returns {never}
   * @throws {Error} Always, as Carbon's RuntimeError.
   */
  GetCpuTime()
  {
    throw new Error("GetCpuTime no longer supported");
  }


  /**
   * Carbon `PyCarbonIoFastWakeup` (BlueOS_Blue.cpp:13-17), exposed as CarbonIoFastWakeup: no longer has an effect, so
   * it returns false. Python's deprecation warning is left out.
   *
   * @implemented
   * @param {boolean} _wakeup Ignored.
   * @returns {boolean} False.
   */
  CarbonIoFastWakeup(_wakeup)
  {
    return false;
  }


  /**
   * Carbon `PyCarbonIoManualWakeup` (BlueOS_Blue.cpp:19-23), exposed as CarbonIoManualWakeup: no longer has an effect,
   * so it returns false. Python's deprecation warning is left out.
   *
   * @implemented
   * @param {boolean} _manual Ignored.
   * @returns {boolean} False.
   */
  CarbonIoManualWakeup(_manual)
  {
    return false;
  }


  /**
   * `SetError` (BlueOS.cpp:1145-1230): records an error in the log and logs its message; `BEFLUSH` logs the whole
   * log and clears it, `BECLEAR` clears it, and a log past 256 errors is flushed first.
   *
   * @adapted `BE32` records no platform error: JavaScript has no last error to read, so its `osError` stays 0
   * @adapted a reporter is its class's Blue name: there is no `Be::Clsid` object to hold
   * @param {number} error A `BLUEERROR` value or an HRESULT.
   * @param {string|null} reporter The reporting class's Blue name, or null.
   * @param {string|null} format A printf-style message, or null for none.
   * @param {...*} args The message's arguments.
   * @returns {void}
   */
  SetError(error, reporter, format, ...args)
  {
    if (this.turnOffSetError)
    {
      this.turnOffSetError = false;
      return;
    }

    if (error === BLUEERROR.BEFLUSH)
    {
      const text = this.FormatError();
      if (text.length) CCP_LOGERR_CH(BlueOS._errorChannel, "%s", text);
    }
    if (error === BLUEERROR.BEFLUSH || error === BLUEERROR.BECLEAR)
    {
      this._errorLog.length = 0;
      return;
    }

    if (this._errorLog.length > 256)
    {
      CCP_LOGERR_CH(BlueOS._errorChannel, "Autoflushing blue error log:");
      this.SetError(BLUEERROR.BEFLUSH, null, "");
      this.SetError(BLUEERROR.BECLEAR, null, "");
    }

    const entry = { error, source: reporter, description: null, timestamp: BlueOS._errorCounter++, osError: 0 };
    if (format !== null)
    {
      entry.description = formatMessage(format, args);
      CCP_LOGERR("%s", entry.description);
    }
    this._errorLog.push(entry);
  }


  /**
   * `GetError` (BlueOS.cpp:1233-1238): the logged error at an index, oldest first.
   *
   * @implemented
   * @param {number} index Index into the error log, from 0.
   * @returns {{error: number, source: string|null, description: string|null, timestamp: number, osError: number}|null}
   *   The error, or null past the last.
   */
  GetError(index)
  {
    return index < this._errorLog.length ? this._errorLog[index] : null;
  }


  /**
   * `FormatError` (BlueOS.cpp:1241-1332): the error log as text, newest first, each line its timestamp, its code,
   * its source and its description, a description's later lines indented.
   *
   * @adapted returns the text, where Carbon allocates it into an out parameter; `BE32` prints no platform message; the
   *   source is the reporter's name, where Carbon prints its Clsid's module and name
   * @returns {string} The text; empty for an empty log.
   */
  FormatError()
  {
    if (this._errorLog.length === 0) return "";

    let text = "\n";
    for (let i = this._errorLog.length - 1; i >= 0; i--)
    {
      const entry = this._errorLog[i];
      text += `${entry.timestamp} : `;
      if (entry.error === BLUEERROR.BE32) text += `{${entry.osError}:}`;
      else if (entry.error !== BLUEERROR.BEDEF) text += "[Unknown]";
      if (entry.error !== BLUEERROR.BEDEF) text += " in ";
      text += entry.source !== null ? entry.source : "in unknown source";

      let description = entry.description;
      if (description !== null) text += ": ";
      while (description !== null && description.length)
      {
        const newline = description.indexOf("\n");
        if (newline === -1)
        {
          text += description + "\n";
          description = null;
          continue;
        }
        let next = newline + 1;
        while (description[next] === "\n" || description[next] === "\r" || description[next] === " ") ++next;
        text += description.slice(0, newline);
        if (next < description.length) text += "\n    ";
        description = description.slice(next);
      }
    }
    return text;
  }


  /**
   * `GetLanguageId` (BlueOS.cpp:2131-2134): the language resources load in.
   *
   * @implemented
   * @returns {string} The language ID.
   */
  GetLanguageId()
  {
    return this.languageID;
  }


  /**
   * `GetDesiredFrameTimeMilliseconds` (BlueOS.cpp:2148-2151).
   *
   * @implemented
   * @returns {number} Milliseconds.
   */
  GetDesiredFrameTimeMilliseconds()
  {
    return this._desiredFrameTimeMilliseconds;
  }


  /**
   * `SetDesiredFrameTimeMilliseconds` (BlueOS.cpp:2153-2156).
   *
   * @implemented
   * @param {number} val Milliseconds.
   * @returns {void}
   */
  SetDesiredFrameTimeMilliseconds(val)
  {
    this._desiredFrameTimeMilliseconds = val;
  }


  /**
   * Blue's `desiredFrameTimeMilliseconds` property (BlueOS_Blue.cpp:301-308), over its getter and setter.
   *
   * @implemented
   * @returns {number} Milliseconds.
   */
  get desiredFrameTimeMilliseconds()
  {
    return this.GetDesiredFrameTimeMilliseconds();
  }

  /**
   * Sets Blue's `desiredFrameTimeMilliseconds` through SetDesiredFrameTimeMilliseconds.
   *
   * @implemented
   * @param {number} val Milliseconds.
   */
  set desiredFrameTimeMilliseconds(val)
  {
    this.SetDesiredFrameTimeMilliseconds(val);
  }


  /**
   * `SetStartupArgs` (BlueOS.cpp:2080-2103): keeps the arguments and maps each after the first, less a leading `/`,
   * by its name to the value after its first `=`, or to "".
   *
   * @implemented
   * @param {string[]} args The arguments.
   * @returns {void}
   */
  SetStartupArgs(args)
  {
    this._startupArgs = args;

    for (let i = 1; i < this._startupArgs.length; ++i)
    {
      let argName = this._startupArgs[i];
      let argValue = "";

      if (argName[0] === "/")
      {
        argName = argName.slice(1);
      }

      const assignPos = argName.indexOf("=");
      if (assignPos !== -1)
      {
        argValue = argName.slice(assignPos + 1);
        argName = argName.slice(0, assignPos);
      }

      this._startupArgsMap.set(argName, argValue);
    }
  }


  /**
   * `GetStartupArgs` (BlueOS.cpp:2105-2108).
   *
   * @implemented
   * @returns {string[]} The arguments.
   */
  GetStartupArgs()
  {
    return this._startupArgs;
  }


  /**
   * `HasStartupArg` (BlueOS.cpp:2110-2118): whether the argument was given.
   *
   * @implemented
   * @param {string} arg The argument's name.
   * @returns {boolean} Whether it was given.
   */
  HasStartupArg(arg)
  {
    return this._startupArgsMap.has(arg);
  }


  /**
   * `GetStartupArgValue` (BlueOS.cpp:2120-2129): the argument's value, or "" when it was not given.
   *
   * @implemented
   * @param {string} arg The argument's name.
   * @returns {string} The value.
   */
  GetStartupArgValue(arg)
  {
    const value = this._startupArgsMap.get(arg);
    return value === undefined ? "" : value;
  }


  /**
   * `InitVariableTicking` (BlueOS.cpp:418-440): the variable-tick settings the constructor starts with.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  InitVariableTicking()
  {
    this.nominalDeltaT_sec = 0.033;

    // START_WITH_CONSTANT_TICKS is a constant false (BlueOS.cpp:423), so full variable ticking is chosen (:430-434).
    this.useNominalDeltaT = false;

    this.useSmoothedDeltaT = false;

    this.timeScaler = 1;
  }


  /**
   * `InitSlug` (BlueOS.cpp:442-449): the slug delay the constructor starts with, none.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  InitSlug()
  {
    this.slugTimeMinMs = 0;
    this.slugTimeMaxMs = 0;
    this.slugTimeCurrentMs = 0;
    this.slugTimeDeltaMs = 1;
    this.isSlugTimeIncreasing = true;
  }


  /**
   * `UpdateSlugTime` (BlueOS.cpp:451-471): moves the slug delay towards its maximum, then back to its minimum, by
   * mSlugTimeDeltaMs milliseconds a second.
   *
   * @implemented
   * @param {number} deltaTime The frame's delta, in seconds.
   * @returns {void}
   */
  UpdateSlugTime(deltaTime)
  {
    if (this.isSlugTimeIncreasing)
    {
      this.slugTimeCurrentMs = Math.fround(this.slugTimeCurrentMs + this.slugTimeDeltaMs * deltaTime * 1000);
      if (this.slugTimeCurrentMs > this.slugTimeMaxMs)
      {
        this.slugTimeCurrentMs = this.slugTimeMaxMs;
        this.isSlugTimeIncreasing = false;
      }
    }
    else
    {
      this.slugTimeCurrentMs = Math.fround(this.slugTimeCurrentMs - this.slugTimeDeltaMs * deltaTime * 1000);
      if (this.slugTimeCurrentMs < this.slugTimeMinMs)
      {
        this.slugTimeCurrentMs = this.slugTimeMinMs;
        this.isSlugTimeIncreasing = true;
      }
    }
  }


  /**
   * `DoSlug` (BlueOS.cpp:473-477): a deliberate delay in the main loop, to test frame-rate compensation.
   *
   * @adapted a browser's main thread cannot sleep, so the delay is computed and not slept
   * @param {number} deltaTime The frame's delta, in seconds.
   * @returns {void}
   */
  DoSlug(deltaTime)
  {
    this.UpdateSlugTime(deltaTime);
  }


  /**
   * `GetFrameTimeTimeout` (BlueOS.cpp:2136-2139).
   *
   * @implemented
   * @returns {number} Milliseconds.
   */
  GetFrameTimeTimeout()
  {
    return this._frameTimeTimeout;
  }


  /**
   * `SetFrameTimeTimeout` (BlueOS.cpp:2143-2148): the frame time past which the process hangs, 0 for none.
   *
   * @adapted the runtime starts no watchdog thread, so the value is stored and nothing detects a hang
   * @param {number} val Milliseconds.
   * @returns {void}
   */
  SetFrameTimeTimeout(val)
  {
    this._frameTimeTimeout = val;
  }


  /**
   * Blue's `frameTimeTimeout` property (BlueOS_Blue.cpp:292-299), over its getter and setter.
   *
   * @implemented
   * @returns {number} Milliseconds.
   */
  get frameTimeTimeout()
  {
    return this.GetFrameTimeTimeout();
  }

  /**
   * Sets Blue's `frameTimeTimeout` through SetFrameTimeTimeout.
   *
   * @implemented
   * @param {number} val Milliseconds.
   */
  set frameTimeTimeout(val)
  {
    this.SetFrameTimeTimeout(val);
  }


  /**
   * Carbon `PySetAppTitle` (BlueOS.cpp:1969-1986), exposed as SetAppTitle: sets the console's title.
   *
   * @notSupported the library makes no console calls, so it runs in a page; does nothing
   * @param {string} _title The title.
   * @returns {void}
   */
  SetAppTitle(_title)
  {
  }


  /**
   * Carbon `PyShellExecute` (BlueOS.cpp:1989-2064), exposed as ShellExecute: opens a file or URL with the shell.
   *
   * @notSupported the library makes no shell calls, so it runs in a page; does nothing
   * @param {string} _path A res path or URL.
   * @param {string} [_parameter] Program arguments.
   * @returns {void}
   */
  ShellExecute(_path, _parameter)
  {
  }


  /**
   * `Terminate` (BlueOS.cpp:985-1055), exposed through PyTerminate (:2066-2077): runs the termination steps and ends
   * the process.
   *
   * @notSupported the library makes no process calls, so it runs in a page; does nothing
   * @param {number} [_retCode=0] The process's return code.
   * @returns {void}
   */
  Terminate(_retCode = 0)
  {
  }


  /**
   * Carbon `PyGetExeFilePids` (BlueOS_Blue.cpp:73-164), exposed as GetExeFilePids: the process IDs of the running
   * ExeFile instances.
   *
   * @notSupported the library makes no process calls, so it runs in a page; finds none
   * @returns {number[]} An empty list.
   */
  GetExeFilePids()
  {
    return [];
  }


  /**
   * `ShowErrorMessageBox` (BlueOS.cpp:2217-2234): a modal error message box.
   *
   * @notSupported the library makes no OS window calls, so it runs in a page; does nothing, as Carbon's does on a platform with none
   * @param {string} _title The box's title.
   * @param {string} _message The message.
   * @returns {void}
   */
  ShowErrorMessageBox(_title, _message)
  {
  }


  /**
   * `GetInfo` (BlueOS.cpp:1340-1343): the OS's own BeInfo members, live.
   *
   * @implemented
   * @returns {BlueOS} This OS, as its BeInfo.
   */
  GetInfo()
  {
    return this;
  }


  /**
   * `GetSleepTime` (BlueOS.cpp:2160-2164): mSleepTime, which the pump no longer reads. Python's deprecation warning
   * is left out.
   *
   * @implemented
   * @returns {number} The sleep time.
   */
  GetSleepTime()
  {
    return this.sleepTime;
  }


  /**
   * `SetSleepTime` (BlueOS.cpp:2166-2170): sets mSleepTime, which the pump no longer reads. Python's deprecation
   * warning is left out.
   *
   * @implemented
   * @param {number} val The sleep time.
   * @returns {void}
   */
  SetSleepTime(val)
  {
    this.sleepTime = val;
  }


  /**
   * Blue's `sleeptime` property (BlueOS_Blue.cpp:258-263), over GetSleepTime and SetSleepTime.
   *
   * @implemented
   * @returns {number} The sleep time.
   */
  get sleeptime()
  {
    return this.GetSleepTime();
  }

  /**
   * Sets Blue's `sleeptime` through SetSleepTime.
   *
   * @implemented
   * @param {number} val The sleep time.
   */
  set sleeptime(val)
  {
    this.SetSleepTime(val);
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

    if (this._FindTicker(cb, cookie) < 0)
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
    const index = this._FindTicker(cb, cookie);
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
   * The system time, Carbon's `TimeNow` (core/CcpTime.h), in Blue ticks on the runtime epoch.
   *
   * @adapted Date.now's milliseconds on the shared runtime epoch rather than absolute FILETIME.
   * @returns {number} Blue ticks since the runtime epoch.
   */
  static timeNow()
  {
    return (Date.now() - CcpTime.BLUE_EPOCH_UNIX_MS) * TICKS_PER_MILLISECOND;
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

// Left out (BlueOS_Blue.cpp:168-558): timeSyncAdjust, timeSyncAdjustFactor and StacklessMain, which only Stackless
// builds have; frameClock, a Python object pointer; and isOnMainTasklet, whose BeResMan->IsOnMainThread()
// (BlueOS.cpp:1057-1060) BlueOS cannot reach: the blue holder imports BlueOS.
meta.decorateField(BlueOS, "pumpTicksTotal", type.int32);
meta.decorateField(BlueOS, "ioRunsTotal", type.int32);
meta.decorateField(BlueOS, "fps", type.float64);
meta.decorateField(BlueOS, "fpsRefreshRate", type.int64);
meta.decorateField(BlueOS, "lockFramerate", type.float64);
for (const name of [ "minSimDilation", "maxSimDilation", "simDilation", "dilationSyncFactor", "dilationOverloadAdjustment",
  "dilationUnderloadAdjustment" ]) meta.decorateField(BlueOS, name, type.float64);
meta.decorateField(BlueOS, "dilationOverloadThreshold", type.int64);
meta.decorateField(BlueOS, "dilationUnderloadThreshold", type.int64);
meta.decorateField(BlueOS, "slugTimeMinMs", type.float32);
meta.decorateField(BlueOS, "slugTimeMaxMs", type.float32);
meta.decorateField(BlueOS, "pid", type.uint32);
meta.decorateField(BlueOS, "frameTimeTimeout", type.uint32);
meta.decorateField(BlueOS, "useNominalDeltaT", type.boolean);
meta.decorateField(BlueOS, "useSmoothedDeltaT", type.boolean);
meta.decorateField(BlueOS, "nominalDeltaT_sec", type.float32);
meta.decorateField(BlueOS, "timeScaler", type.float32);
meta.decorateField(BlueOS, "sleeptime", type.int32);
meta.decorateField(BlueOS, "debuglevel", type.int32);
meta.decorateField(BlueOS, "languageID", type.wstring);
meta.decorateField(BlueOS, "useRDTSC", type.boolean);
meta.decorateField(BlueOS, "desiredFrameTimeMilliseconds", type.uint32);
meta.decorateField(BlueOS, "overrideFG", type.int32);
meta.decorateField(BlueOS, "miniDump", type.boolean);
meta.decorateField(BlueOS, "externalTime", type.int64);
meta.decorateField(BlueOS, "advanceTimeInPump", type.boolean);
be.define({
  name: "BlueOS",
  // BlueOS.h:41-43: the C++ base list, in Carbon's order.
  inherit: [ IBlueOS, BeInfo ],
  interfaces: [ IBlueOS ],
  members: [
    [ be.ATTR, "framesTotal", be.READ, "pumpTicksTotal" ],
    [ be.ATTR, "ioRunsTotal", be.READ ],
    [ be.ATTR, "fps", be.READ | be.PERSIST ],
    [ be.ATTR, "fpsRefreshRate", be.READWRITE ],
    [ be.ATTR, "lockFramerate", be.READWRITE ],
    [ be.METHOD, "EnableSimDilation", be.AS_METHOD ],
    [ be.ATTR, "minSimDilation", be.READWRITE ],
    [ be.ATTR, "maxSimDilation", be.READWRITE ],
    [ be.ATTR, "simDilation", be.READ ],
    [ be.ATTR, "desiredSimDilation", be.READ, "dilationSyncFactor" ],
    [ be.ATTR, "dilationOverloadThreshold", be.READWRITE ],
    [ be.ATTR, "dilationUnderloadThreshold", be.READWRITE ],
    [ be.ATTR, "dilationOverloadAdjustment", be.READWRITE ],
    [ be.ATTR, "dilationUnderloadAdjustment", be.READWRITE ],
    [ be.METHOD, "RegisterClientIDForSimTimeUpdates", be.AS_METHOD ],
    [ be.METHOD, "UnregisterClientIDForSimTimeUpdates", be.AS_METHOD ],
    [ be.ATTR, "slugTimeMinMs", be.READWRITE ],
    [ be.ATTR, "slugTimeMaxMs", be.READWRITE ],
    [ be.ATTR, "useNominalDeltaT", be.READWRITE ],
    [ be.ATTR, "useSmoothedDeltaT", be.READWRITE ],
    [ be.ATTR, "nominalDeltaT_sec", be.READWRITE ],
    [ be.ATTR, "timeScaler", be.READWRITE ],
    [ be.METHOD, "CarbonIoFastWakeup" ],
    [ be.METHOD, "CarbonIoManualWakeup" ],
    [ be.PROP, "sleeptime" ],
    [ be.ATTR, "overridefg", be.READWRITE | be.PERSIST, "overrideFG" ],
    [ be.ATTR, "debuglevel", be.READWRITE ],
    [ be.ATTR, "languageID", be.READWRITE ],
    [ be.ATTR, "miniDump", be.READWRITE ],
    [ be.ATTR, "pid", be.READ ],
    [ be.ATTR, "externalTime", be.READ ],
    [ be.ATTR, "useRDTSC", be.READWRITE ],
    [ be.ATTR, "advanceTimeInPump", be.READWRITE ],
    [ be.PROP, "frameTimeTimeout" ],
    [ be.PROP, "desiredFrameTimeMilliseconds" ],
    [ be.METHOD, "GetTime", be.AS_METHOD ],
    [ be.METHOD, "GetWallclockTime", be.AS_METHOD ],
    [ be.METHOD, "GetWallclockTimeNow", be.AS_METHOD ],
    [ be.METHOD, "GetSystemTimeNow", be.AS_METHOD ],
    [ be.METHOD, "GetSimTime", be.AS_METHOD ],
    [ be.METHOD, "GetCycles", be.AS_METHOD ],
    [ be.METHOD, "SetTime", be.AS_METHOD ],
    [ be.METHOD, "TimeDiffInMs", be.AS_METHOD ],
    [ be.METHOD, "TimeDiffInUs", be.AS_METHOD ],
    [ be.METHOD, "TimeFromDouble", be.AS_METHOD ],
    [ be.METHOD, "TimeAsDouble", be.AS_METHOD ],
    [ be.METHOD, "TimeAddSec", be.AS_METHOD ],
    [ be.METHOD, "GetTimeParts", be.AS_METHOD ],
    [ be.METHOD, "GetTimeFromParts", be.AS_METHOD ],
    [ be.METHOD, "GetCpuTime", be.AS_METHOD ],
    [ be.METHOD, "SetAppTitle", be.AS_METHOD ],
    [ be.METHOD, "ShellExecute", be.AS_METHOD ],
    [ be.METHOD, "Pump", be.WRAP, "PumpOS" ],
    [ be.METHOD, "Terminate", be.AS_METHOD ],
    [ be.METHOD, "GetExeFilePids" ],
    [ be.METHOD, "GetStartupArgs", be.WRAP ],
    [ be.METHOD, "SetStartupArgs", be.WRAP ],
    [ be.METHOD, "HasStartupArg", be.WRAP ],
    [ be.METHOD, "GetStartupArgValue", be.WRAP ],
    [ be.METHOD, "ShowErrorMessageBox", be.WRAP ]
  ]
})(BlueOS);
