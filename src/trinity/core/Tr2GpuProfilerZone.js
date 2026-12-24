// Source: trinity/trinity/Tr2GpuProfiler.h
// Source: trinity/trinity/Tr2GpuProfiler.cpp
// Source: trinity/trinity/StdAfx.h
import { meta } from "#schema";
import { Tr2GpuRegion } from "#trinityal";
import { Tr2GpuProfiler } from "./Tr2GpuProfiler.js";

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
 * Carbon's GPU_REGION (trinity/trinity/StdAfx.h:148-150): a Tr2GpuRegion and a Tr2GpuProfilerZone with no owner around a span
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
