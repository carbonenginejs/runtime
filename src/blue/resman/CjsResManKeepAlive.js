import { resourceSelection } from "../getResources.js";

/**
 * The keep-alive job of a budgeted walk: renews every resource the walk reaches.
 *
 * Ours. A walk job has three methods, documented here rather than declared as an interface:
 * `matchClass(classInfo)` says whether the job wants a class's instances, `Visit(object)` handles one, and
 * `EndCycle()` runs when a cycle over every root has finished. The job holds no state, so one instance on each
 * resource manager (`BlueResMan.keepAlive`) serves every walk.
 */
export class CjsResManKeepAlive
{

  /** The registered name; a plain class, never hydrated. */
  static className = "CjsResManKeepAlive";

  /**
   * Whether a class's instances are resources: `GetResources`' own predicate. Device resources are not matched,
   * so they idle out as before; widening this test is the one change that would renew them.
   *
   * @param {object} classInfo The class's graph record.
   * @returns {boolean} Whether the walk should hand its instances to `Visit`.
   */
  matchClass(classInfo)
  {
    return resourceSelection.matchClass(classInfo);
  }

  /**
   * Renews one resource: `BlueAsyncRes.KeepAlive`, one stamp of the manager's activity time.
   *
   * @param {BlueAsyncRes} resource The resource.
   */
  Visit(resource)
  {
    resource.KeepAlive();
  }

  /** Nothing to finish: renewal holds no state across a cycle. */
  EndCycle()
  {
  }
}
