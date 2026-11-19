import { meta } from "#schema";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/SeekTarget.h
import { vec3 } from "#math/vec3";
import { type } from "#schema";


/**
 * Per-agent scratch for the SeekTarget child behaviour: the locator being
 * sought, the position and direction of the approach, and whether the agent has
 * spawned and arrived. The behaviour allocates one record per agent and rewrites
 * it on every behaviour update.
 *
 * @carbon
 */
@meta.define("SeekTargetData")
export class SeekTargetData
{
  /** @carbon */
  @type.int32
  bucketId = -1;

  /** @carbon */
  @type.int32
  locatorIndex = -1;

  /** @carbon */
  @type.float32
  timePassed = 0;

  /** @carbon */
  @type.vec3
  position = vec3.create();

  /** @carbon */
  @type.vec3
  direction = vec3.create();

  /** @carbon */
  @type.boolean
  arrived = true;

  /** @carbon */
  @type.boolean
  hasSpawned = false;
}
