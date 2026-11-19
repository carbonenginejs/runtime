import { meta } from "#schema";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/Inertia.h
import { vec3 } from "#math/vec3";
import { type } from "#schema";


/**
 * Per-agent scratch for the Inertia child behaviour: the acceleration carried
 * over from the previous update and the weight it is blended in with. The
 * behaviour allocates one record per agent and rewrites it on every behaviour
 * update.
 *
 * @carbon
 */
@meta.define("InertiaData")
export class InertiaData
{
  /** @carbon */
  @type.vec3
  agentAccel = vec3.create();

  /** @carbon */
  @type.float32
  inertiaWeight = 0;
}
