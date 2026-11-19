import { meta } from "#schema";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/SeekTarget.h
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { type } from "#schema";


/**
 * Position and orientation pair handed to seek-target child behaviours.
 *
 * @carbon
 */
@meta.define("LocatorData")
export class LocatorData
{
  /** @carbon */
  @type.vec3
  position = vec3.create();

  /** @carbon */
  @type.quat
  direction = quat.create();
}
