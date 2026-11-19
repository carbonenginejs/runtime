import { meta } from "#schema";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/BackAndForth.h
import { vec3 } from "#math/vec3";
import { type } from "#schema";


/**
 * Per-agent scratch for the BackAndForth child behaviour: the locator the agent
 * is travelling to, the direction it approaches from, and how far through the
 * trip it is. The behaviour allocates one record per agent and rewrites it on
 * every behaviour update.
 *
 * @carbon
 */
@meta.define("BackAndForthData")
export class BackAndForthData
{
  /** @carbon */
  @type.vec3
  locatorTarget = vec3.create();

  /** @carbon */
  @type.vec3
  locatorDirection = vec3.create();

  /** @carbon */
  @type.int32
  locatorIndex = -1;

  /** @carbon */
  @type.boolean
  seek = true;

  /** @carbon */
  @type.boolean
  deliver = false;

  /** @carbon */
  @type.boolean
  arrived = true;

  /** @carbon */
  @type.float32
  timePassed = 0;
}
