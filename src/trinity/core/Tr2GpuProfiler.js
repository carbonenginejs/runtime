// Source: trinity/trinity/Tr2GpuProfiler.h
// Source: trinity/trinity/Tr2GpuProfiler.cpp
// Source: trinity/trinity/Tr2GpuProfiler_Blue.cpp
import { IRoot } from "#exposure/IRoot";
import { exposure as be } from "#be";
import { meta } from "#schema";
import { Succeeded, Tr2FenceAL, Tr2GpuRegion, Tr2GpuTimerAL, Tr2PipelineStatsQueryAL } from "#trinityal";
import { Tr2RenderContext_GetMainThreadRenderContext } from "./context/Tr2RenderContext.js";

/**
 * One entry of a captured frame, Carbon's nested Tr2GpuProfiler::Zone (Tr2GpuProfiler.h:36-47). A start holds the
 * zone's pipeline statistics query and GPU timer; an end holds empty ones, as Carbon's default-constructed Zone does.
 *
 * @typedef {object} Tr2GpuProfilerZoneRecord
 * @property {number} type A `Tr2GpuProfiler.ZoneType`.
 * @property {Tr2PipelineStatsQueryAL} query The zone's pipeline statistics.
 * @property {Tr2GpuTimerAL} timer The zone's GPU time.
 * @property {?object} owner The object the zone belongs to, or null.
 * @property {string} message The zone's label.
 */

/**
 * One captured zone of a frame report: its owner, label, statistics (`"GPU Time"` in seconds and each pipeline
 * statistic by its label) and child zones, as Carbon's Python tuple `(owner, label, stats, children)`.
 *
 * @typedef {[ ?object, string, Object<string, number>, Array ]} Tr2GpuProfilerReport
 */

/**
 * Captures one frame's GPU work as a tree of zones, each with its GPU time and pipeline statistics. `Capture` asks
 * for the next frame; the device brackets every frame with `BeginFrame` and `EndFrame`, and the renderers open and
 * close zones with `Begin` and `End` while a frame is captured. Once the frame's fence is reached, `GetFrameReport`
 * reads the tree.
 *
 * Carbon: Tr2GpuProfiler (trinity/trinity/Tr2GpuProfiler.h:8-57)
 * Its body: trinity/trinity/Tr2GpuProfiler.cpp:15-210; its exposure: Tr2GpuProfiler_Blue.cpp:6-43.
 *
 * A backend that refuses a query or timer leaves that zone's handle invalid and the capture goes on, as Carbon's
 * release-build CR only evaluates its call (ALResult.h:92-93): WebGPU has no pipeline statistics, so its zones
 * report GPU time alone.
 */
@be.define({
  name: "Tr2GpuProfiler",
  // Tr2GpuProfiler.h:8: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // Tr2GpuProfiler_Blue.cpp:27-40.
  members: [
    [ be.METHOD, "Capture", be.WRAP ],
    [ be.METHOD, "GetFrameReport", be.WRAP ],
    [ be.METHOD, "IsReportReady", be.WRAP, "IsDataReady" ],
    [ be.METHOD, "ClearData", be.WRAP ]
  ]
})
export class Tr2GpuProfiler extends IRoot
{
  /**
   * Carbon's nested Tr2GpuProfiler::Zone::Type (Tr2GpuProfiler.h:38-42): a zone's start, or the marker that closes
   * it.
   *
   * @enum {number}
   */
  static ZoneType = Object.freeze({ REGION_BEGIN: 0, REGION_END: 1 });

  /**
   * s_profiler (cpp:10): the one profiler every caller shares, made on first use.
   *
   * @type {?Tr2GpuProfiler}
   */
  static _profiler = null;

  /**
   * m_zones (h:51): the captured frame's zones, in the order they were opened and closed.
   *
   * @type {Tr2GpuProfilerZoneRecord[]}
   */
  _zones = [];

  /**
   * m_stack (h:52): the indices in `_zones` of the zones still open.
   *
   * @type {number[]}
   */
  _stack = [];

  /**
   * m_frameFence (h:54): put at the end of the captured frame; reached once its GPU work is done.
   *
   * @type {Tr2FenceAL}
   */
  _frameFence = new Tr2FenceAL();

  /**
   * m_pendingCapture (h:55): whether the next frame is to be captured.
   *
   * @type {boolean}
   */
  _pendingCapture = false;

  /**
   * m_capturing (h:56): whether this frame is being captured.
   *
   * @type {boolean}
   */
  _capturing = false;

  /**
   * The shared profiler (cpp:21-24), which Python reaches as the module function `trinity.GetGpuProfiler`
   * (Tr2GpuProfiler_Blue.cpp:8-15).
   *
   * @returns {Tr2GpuProfiler} The profiler.
   * @carbon
   */
  static GetProfiler()
  {
    if (Tr2GpuProfiler._profiler === null) Tr2GpuProfiler._profiler = new Tr2GpuProfiler();
    return Tr2GpuProfiler._profiler;
  }

  /**
   * Asks for the next frame to be captured (cpp:26-29).
   *
   * @returns {void}
   * @carbon
   */
  Capture()
  {
    this._pendingCapture = true;
  }

  /**
   * Whether this frame is being captured (cpp:31-34).
   *
   * @returns {boolean}
   * @carbon
   */
  IsCapturing()
  {
    return this._capturing;
  }

  /**
   * Starts a frame, before any of its GPU work (cpp:36-52). When a capture was asked for, the previous capture is
   * let go of and the frame's root zone, "Frame <number>", is opened.
   *
   * @param {number} frameNumber The frame's number.
   * @returns {void}
   * @carbon
   */
  BeginFrame(frameNumber)
  {
    if (!this._pendingCapture) return;

    this._capturing = true;
    this._pendingCapture = false;
    this._ClearZones();
    this._stack.length = 0;
    this._frameFence.Destroy();

    this.Begin(null, "Frame " + frameNumber, Tr2RenderContext_GetMainThreadRenderContext());
  }

  /**
   * Ends a frame, after all of its GPU work is submitted (cpp:54-68): the frame's fence is put, every zone still
   * open is closed, and the capture ends.
   *
   * @returns {void}
   * @carbon
   */
  EndFrame()
  {
    if (!this._capturing) return;

    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    this._frameFence.Create(renderContext);
    this._frameFence.PutFence(renderContext);

    while (this._stack.length > 0) this.End(renderContext);
    this._capturing = false;
  }

  /**
   * Opens a zone while a frame is captured (cpp:70-88): its query and timer are made on the main context and
   * begun on the given one.
   *
   * @param {?object} owner The object the zone belongs to, or null.
   * @param {string} label The zone's label.
   * @param {object} context The render context the zone's work is recorded on.
   * @returns {void}
   * @carbon
   */
  Begin(owner, label, context)
  {
    if (!this._capturing) return;

    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    const zone = Tr2GpuProfiler._Zone(Tr2GpuProfiler.ZoneType.REGION_BEGIN, owner, label);
    zone.query.Create(renderContext);
    zone.timer.Create(renderContext);
    zone.query.Begin(context);
    zone.timer.Begin(context);

    this._stack.push(this._zones.length);
    this._zones.push(zone);
  }

  /**
   * Closes the zone opened last (cpp:90-103), and records the end of it.
   *
   * @param {object} renderContext The render context the zone's work is recorded on.
   * @returns {void}
   * @carbon
   */
  End(renderContext)
  {
    if (!this._capturing) return;

    const last = this._zones[this._stack.pop()];
    last.query.End(renderContext);
    last.timer.End(renderContext);

    this._zones.push(Tr2GpuProfiler._Zone(Tr2GpuProfiler.ZoneType.REGION_END, null, ""));
  }

  /**
   * Whether the captured frame's GPU work is done, so its report can be read (cpp:105-111).
   *
   * @returns {boolean}
   * @carbon
   */
  IsDataReady()
  {
    return this._frameFence.IsReached(Tr2RenderContext_GetMainThreadRenderContext()).isReached;
  }

  /**
   * The captured frame's root zone and everything under it (cpp:113-138), or null when nothing was captured.
   *
   * @adapted Carbon raises Python's RuntimeError when the data is not ready; this throws an Error with its message.
   * @returns {?Tr2GpuProfilerReport} The root zone's report.
   * @carbon
   */
  GetFrameReport()
  {
    if (!this.IsDataReady()) throw new Error("Data is not ready");

    const roots = this.GetRegionReport({ index: 0 });
    return roots.length > 0 ? roots[0] : null;
  }

  /**
   * The reports of the zones from a position up to the end that closes their parent (cpp:140-204), each with its
   * children; the position moves past what was read.
   *
   * @adapted Carbon's `size_t& index` is a cursor object, as JavaScript has no reference parameters.
   * @param {{index: number}} cursor The position in the captured zones.
   * @returns {Tr2GpuProfilerReport[]} The zones' reports.
   * @carbon
   */
  GetRegionReport(cursor)
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    const result = [];

    while (cursor.index < this._zones.length)
    {
      const zone = this._zones[cursor.index++];
      if (zone.type === Tr2GpuProfiler.ZoneType.REGION_END) return result;

      const children = zone.type === Tr2GpuProfiler.ZoneType.REGION_BEGIN ? this.GetRegionReport(cursor) : [];

      const stats = { "GPU Time": zone.timer.GetTime(renderContext) };
      const { result: statsResult, data } = zone.query.GetStats(renderContext);
      if (Succeeded(statsResult))
      {
        const count = Tr2PipelineStatsQueryAL.GetValueCount(data);
        for (let i = 0; i < count; i++) stats[Tr2PipelineStatsQueryAL.GetLabel(data, i)] = Tr2PipelineStatsQueryAL.GetValue(data, i);
      }

      result.push([ zone.owner, zone.message, stats, children ]);
    }
    return result;
  }

  /**
   * Lets go of the captured data (cpp:206-210).
   *
   * @returns {void}
   * @carbon
   */
  ClearData()
  {
    this._ClearZones();
    this._stack.length = 0;
  }

  /**
   * Carbon: ~Tr2GpuProfiler, implicit: m_zones, m_frameFence (trinity/trinity/Tr2GpuProfiler.h:51-54): the zones'
   * queries and timers, and the frame's fence, are let go of.
   *
   * @returns {void}
   */
  _Destructor()
  {
    this._ClearZones();
    this._frameFence.Destroy();
  }

  /**
   * Empties `_zones`, letting go of each zone's query and timer, as clearing Carbon's vector of Zones releases their
   * handles (cpp:42, :208).
   *
   * @returns {void}
   */
  _ClearZones()
  {
    for (let i = 0; i < this._zones.length; i++)
    {
      this._zones[i].query.Destroy();
      this._zones[i].timer.Destroy();
    }
    this._zones.length = 0;
  }

  /**
   * A zone record with empty handles, as Carbon's `Zone capture;` (cpp:74, :99).
   *
   * @param {number} type A `Tr2GpuProfiler.ZoneType`.
   * @param {?object} owner The object the zone belongs to, or null.
   * @param {string} message The zone's label.
   * @returns {Tr2GpuProfilerZoneRecord} The record.
   */
  static _Zone(type, owner, message)
  {
    return { type, query: new Tr2PipelineStatsQueryAL(), timer: new Tr2GpuTimerAL(), owner, message };
  }
}

/**
 * A profiled span of GPU work: the global profiler's Begin where it begins and its End where it ends.
 *
 * Carbon: Tr2GpuProfilerZone (trinity/trinity/Tr2GpuProfiler.h:59-70)
 * Its body: trinity/trinity/Tr2GpuProfiler.cpp:213-222.
 *
 * @adapted Carbon's is a stack object that ends at scope end; JavaScript has none, so the site calls the static `begin`
 *   and `end`, in a `finally` where it returns early between the two, and nothing is allocated
 * @carbon
 */
export class Tr2GpuProfilerZone
{
  /**
   * Carbon's constructor (Tr2GpuProfiler.cpp:213-217): opens a zone on the global profiler.
   *
   * @adapted a static, since no object is made
   * @param {?object} owner The object the zone belongs to, or null.
   * @param {string} label The zone's label.
   * @param {object} renderContext The render context the zone's work is recorded on.
   * @returns {void}
   */
  static begin(owner, label, renderContext)
  {
    Tr2GpuProfiler.GetProfiler().Begin(owner, label, renderContext);
  }

  /**
   * Carbon's destructor (Tr2GpuProfiler.cpp:219-222): closes the zone opened last.
   *
   * @adapted a static the site calls where the scope ends
   * @param {object} renderContext The context `begin` was given.
   * @returns {void}
   */
  static end(renderContext)
  {
    Tr2GpuProfiler.GetProfiler().End(renderContext);
  }
}

meta.define({ name: "Tr2GpuProfilerZone", carbon: "Tr2GpuProfilerZone" })(Tr2GpuProfilerZone);

/**
 * Carbon's GPU_REGION (trinity/StdAfx.h:148-150): a Tr2GpuRegion and a Tr2GpuProfilerZone with no owner around a span
 * of GPU work. This begins both; GPU_REGION_END ends them.
 *
 * @param {object} renderContext The render context the span is recorded on.
 * @param {string} label The marker and zone label.
 * @returns {void}
 */
export function GPU_REGION(renderContext, label)
{
  Tr2GpuRegion.begin(renderContext, label);
  Tr2GpuProfilerZone.begin(null, label, renderContext);
}

/**
 * Ours: the scope end C++ gives GPU_REGION's two objects, the zone first, as C++ destroys them in reverse.
 *
 * @param {object} renderContext The context GPU_REGION was given.
 * @returns {void}
 */
export function GPU_REGION_END(renderContext)
{
  Tr2GpuProfilerZone.end(renderContext);
  Tr2GpuRegion.end(renderContext);
}
