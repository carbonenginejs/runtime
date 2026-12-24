// Source: trinity/trinity/Tr2ProfileTimer.h
// Source: trinity/trinity/Tr2ProfileTimer.cpp
import { meta } from "#schema";
import { BlueOS, BlueStatistics } from "#blue";
import { Tr2GpuTimerAL } from "#trinityal";
import { CcpStatistics } from "../../global/statistics/CcpStatistics.js";
import { CcpStatisticsType_t } from "../../global/consts/ccpStatistics.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "./context/Tr2RenderContext.js";
import { Tr2DeviceResource } from "./device/Tr2DeviceResource.js";

/**
 * Times a span of rendering: its CPU time, and its GPU time through a GPU timer, each captured only when asked. With a
 * statistics name it writes each into an entry, `<name>/cpuTime` and `<name>/gpuTime`, found or made at its first end.
 * Held by value by what it times (`TriRenderStep`, the space render driver's sections).
 *
 * Carbon: Tr2ProfileTimer (trinity/trinity/Tr2ProfileTimer.h:7-40)
 * Its body: trinity/trinity/Tr2ProfileTimer.cpp:1-188.
 *
 * @adapted the CPU span is timed by `BlueOS.monotonic()`, in milliseconds, where Carbon reads `CcpGetTimestamp` over its
 *   frequency.
 * @carbon
 */
@meta.define({
  name: "Tr2ProfileTimer",
  carbon: "Tr2ProfileTimer",
  inherit: [ Tr2DeviceResource ]
})
export class Tr2ProfileTimer extends Tr2DeviceResource
{
  /** @type {Tr2GpuTimerAL} m_gpuTimer (h:31): the GPU timer, created while GPU time is captured. */
  _gpuTimer = new Tr2GpuTimerAL();

  /** @type {number} m_beginTime (h:32): the span's start, in `BlueOS.monotonic()` milliseconds. */
  _beginTime = 0;

  /** @type {import("../../global/statistics/CcpStaticStatisticsEntry.js").CcpStaticStatisticsEntry|null} m_statEntryCpu (h:33). */
  _statEntryCpu = null;

  /** @type {import("../../global/statistics/CcpStaticStatisticsEntry.js").CcpStaticStatisticsEntry|null} m_statEntryGpu (h:34). */
  _statEntryGpu = null;

  /** @type {string} m_statName (h:35): the entries' name, without its `/cpuTime` or `/gpuTime`. */
  _statName = "";

  /** @type {number} m_cpuTime (h:36): the last span's CPU time in seconds, -1 before one is captured. */
  _cpuTime = -1;

  /** @type {boolean} m_captureGpuTime (h:38). */
  _captureGpuTime = false;

  /** @type {boolean} m_captureCpuTime (h:39). */
  _captureCpuTime = false;

  /**
   * The entry of a name, or a new time entry of that name, not reset per frame (cpp:8-19, a file-local function).
   * @param {string} name The entry's name.
   * @returns {import("../../global/statistics/CcpStaticStatisticsEntry.js").CcpStaticStatisticsEntry}
   */
  static _GetOrCreateStatisticsEntry(name)
  {
    const entries = CcpStatistics.GetEntryArray();
    for (let i = 0; i < entries.length; i++) if (entries[i].GetName() === name) return entries[i];
    return BlueStatistics.createDynamicEntry(name, false, CcpStatisticsType_t.CST_TIME, "");
  }

  /**
   * Lets go of the GPU timer (cpp:34-41).
   *
   * Quirk (Tr2ProfileTimer.cpp:37-40; Carbon known defect CE-321): the timer is reset for the storage its memory
   * class names, then reset again whatever the storage, so it is let go of on every release.
   * @param {number} s TriStorageFlags.
   * @returns {void}
   * @carbon
   */
  ReleaseResources(s)
  {
    if (this._gpuTimer.GetMemoryClass() & s) this._gpuTimer.Destroy();
    this._gpuTimer.Destroy();
  }

  /**
   * Creates the GPU timer again while GPU time is captured (cpp:44-52).
   * @returns {boolean} True.
   * @carbon
   */
  _OnPrepareResources()
  {
    if (this._captureGpuTime && !this._gpuTimer.IsValid()) this._gpuTimer.Create(Tr2RenderContext_GetMainThreadRenderContext());
    return true;
  }

  /**
   * Starts the span: the GPU timer, if it has one, and the CPU clock while CPU time is captured (cpp:55-65).
   * @param {object} renderContext The render context.
   * @returns {void}
   * @carbon
   */
  Begin(renderContext)
  {
    if (this._gpuTimer.IsValid()) this._gpuTimer.Begin(renderContext);
    if (this._captureCpuTime) this._beginTime = BlueOS.monotonic();
  }

  /**
   * Ends the span (cpp:68-118). The CPU time is kept, and with a statistics name written to `<name>/cpuTime`; the GPU
   * timer is ended, and its time written to `<name>/gpuTime`, never below 0. An entry is found or made at the first end
   * with a name, and written from the next; without a name, or without capture, the entry is let go of.
   * @param {object} renderContext The render context.
   * @returns {void}
   * @carbon
   */
  End(renderContext)
  {
    if (this._captureCpuTime)
    {
      const endTime = BlueOS.monotonic();
      this._cpuTime = (endTime - this._beginTime) / 1000;
      if (!this._statEntryCpu)
      {
        if (this._statName !== "") this._statEntryCpu = Tr2ProfileTimer._GetOrCreateStatisticsEntry(this._statName + "/cpuTime");
      }
      else if (this._statName === "") this._statEntryCpu = null;
      else this._statEntryCpu.Set__double(this._cpuTime);
    }
    else if (this._statEntryCpu) this._statEntryCpu = null;

    if (this._gpuTimer.IsValid())
    {
      this._gpuTimer.End(renderContext);
      if (!this._statEntryGpu)
      {
        if (this._statName !== "") this._statEntryGpu = Tr2ProfileTimer._GetOrCreateStatisticsEntry(this._statName + "/gpuTime");
      }
      else if (this._statName === "") this._statEntryGpu = null;
      else this._statEntryGpu.Set__double(Math.max(0, this._gpuTimer.GetTime(renderContext)));
    }
    else if (this._statEntryGpu) this._statEntryGpu = null;
  }

  /**
   * Whether GPU time is captured (cpp:121-124).
   * @returns {boolean}
   * @carbon
   */
  GetCaptureGpuTime()
  {
    return this._captureGpuTime;
  }

  /**
   * Turns GPU time capture on, creating the GPU timer, or off, letting go of it (cpp:127-143).
   * @param {boolean} capture Whether to capture.
   * @returns {void}
   * @carbon
   */
  SetCaptureGpuTime(capture)
  {
    if (this._captureGpuTime === capture) return;
    this._captureGpuTime = capture;
    if (capture) this._gpuTimer.Create(Tr2RenderContext_GetMainThreadRenderContext());
    else this._gpuTimer.Destroy();
  }

  /**
   * Whether CPU time is captured (cpp:146-149).
   * @returns {boolean}
   * @carbon
   */
  GetCaptureCpuTime()
  {
    return this._captureCpuTime;
  }

  /**
   * Turns CPU time capture on or off (cpp:152-155).
   * @param {boolean} capture Whether to capture.
   * @returns {void}
   * @carbon
   */
  SetCaptureCpuTime(capture)
  {
    this._captureCpuTime = capture;
  }

  /**
   * The last GPU time in milliseconds, or -1 without a GPU timer (cpp:158-166).
   * @returns {number}
   * @carbon
   */
  GpuTime()
  {
    if (this._gpuTimer.IsValid()) return this._gpuTimer.GetTime(Tr2RenderContext_GetMainThreadRenderContext()) * 1000;
    return -1;
  }

  /**
   * The last CPU time in milliseconds, or -1 while CPU time is not captured (cpp:169-176).
   * @returns {number}
   * @carbon
   */
  CpuTime()
  {
    if (this._captureCpuTime) return this._cpuTime * 1000;
    return -1;
  }

  /**
   * The entries' name (cpp:179-182).
   * @returns {string}
   * @carbon
   */
  GetStatName()
  {
    return this._statName;
  }

  /**
   * Sets the entries' name (cpp:185-188).
   * @param {string} name The name.
   * @returns {void}
   * @carbon
   */
  SetStatName(name)
  {
    this._statName = name;
  }

  /**
   * Carbon: ~Tr2ProfileTimer, implicit: m_gpuTimer (trinity/trinity/Tr2ProfileTimer.h:31): the GPU timer goes with it.
   * The Tr2DeviceResource level's _Destructor unregisters it.
   *
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this._gpuTimer.Destroy();
  }
}
