// Source: trinity/trinityal/include/Tr2RenderContextAL.h:7-25
//
// Carbon's GPU_REGION_AL scope: a debug group around a span of GPU work, pushed
// where the scope begins and popped where it ends. Carbon's object is a stack
// object that pops in its destructor; JavaScript has no scope-end destructor, so
// a site calls `begin` and `end` itself, as TelemetryZone's sites do, and
// nothing is allocated.

import { meta } from "#schema";
import { RenderContextALOf } from "./renderContextAL.js";

/**
 * A debug group around a span of GPU work.
 *
 * Carbon: Tr2GpuRegion (trinity/trinityal/include/Tr2RenderContextAL.h:7-22)
 *
 * @adapted Carbon's is a stack object that pops at scope end; JavaScript has none, so the site calls the static `begin`
 *   and `end`, in a `finally` where it returns early between the two, and nothing is allocated
 * @carbon
 */
export class Tr2GpuRegion
{
  /**
   * Carbon's constructor (Tr2RenderContextAL.h:10-14): pushes the marker.
   *
   * @adapted a static, since no object is made
   * @param {object} renderContext A Trinity render context, or the AL context; Carbon takes the AL by its upcast.
   * @param {string} name The marker.
   * @returns {void}
   */
  static begin(renderContext, name)
  {
    RenderContextALOf(renderContext).PushGpuMarker(name);
  }

  /**
   * Carbon's destructor (Tr2RenderContextAL.h:15-18): pops the marker.
   *
   * @adapted a static the site calls where the scope ends
   * @param {object} renderContext The context `begin` was given.
   * @returns {void}
   */
  static end(renderContext)
  {
    RenderContextALOf(renderContext).PopGpuMarker();
  }
}

meta.define({ name: "Tr2GpuRegion", carbon: "Tr2GpuRegion" })(Tr2GpuRegion);
