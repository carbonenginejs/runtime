import { meta } from "#schema";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/FollowASpline.h
import { type } from "#schema";


/**
 * Per-agent scratch for the FollowASpline child behaviour: which tunnel the
 * agent is locked onto and which point along it the agent is heading for. The
 * behaviour allocates one record per agent and rewrites it on every behaviour
 * update.
 *
 * @carbon
 */
@meta.define("FollowASplineData")
export class FollowASplineData
{
  /** @carbon */
  @type.int32
  tunnelLock = -1;

  /** @carbon */
  @type.int32
  tunnelPoint = 0;
}
