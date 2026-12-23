import { meta } from "#schema";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/DroneAgent.h
// Promoted to hand-maintained source 2026-07-23 (Carbon-verified property shell; schema eve/child/behaviors/DroneAgent.json.).
import { type } from "#schema";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";

/**
 * DroneAgent (eve/child/behaviors) - generated from schema shapeHash c50899e8....
 *
 * @carbon
 */
@meta.define({
  name: "DroneAgent",
  notOwned: [
    "closestAgentInGroup"
  ]
})
export class DroneAgent
{

  /**
   * closestAgentInGroup (DroneAgent*)
   *
   * @carbon
   */
  @type.object.ref("DroneAgent")
  closestAgentInGroup = null;

  /**
   * rotation (Quaternion)
   *
   * @carbon
   */
  @type.quat
  rotation = quat.create();

  /**
   * position (Vector3)
   *
   * @carbon
   */
  @type.vec3
  position = vec3.create();

  /**
   * acceleration (Vector3)
   *
   * @carbon
   */
  @type.vec3
  acceleration = vec3.create();

  /**
   * velocity (Vector3)
   *
   * @carbon
   */
  @type.vec3
  velocity = vec3.create();

  /**
   * accelerationLength (float)
   *
   * @carbon
   */
  @type.float32
  accelerationLength = 0;

  /**
   * velocityLength (float)
   *
   * @carbon
   */
  @type.float32
  velocityLength = 0;

  /**
   * target (Vector3)
   *
   * @carbon
   */
  @type.vec3
  target = vec3.create();

  /**
   * targetDirection (Vector3)
   *
   * @carbon
   */
  @type.vec3
  targetDirection = vec3.create();

  /**
   * id (int)
   *
   * @carbon
   */
  @type.int32
  id = 0;

  /**
   * lifetime (float)
   *
   * @carbon
   */
  @type.float32
  lifetime = 0;

  /**
   * playFX (bool)
   *
   * @carbon
   */
  @type.boolean
  playFX = false;

  /**
   * fxStartTime (Be::Time)
   *
   * @carbon
   */
  @type.float64
  fxStartTime = -1;

  /**
   * lastTransform (Matrix)
   *
   * @carbon
   */
  @type.mat4
  lastTransform = mat4.create();

  /**
   * xfade (float)
   *
   * @carbon
   */
  @type.float32
  xfade = 0;

  /**
   * isVisible (bool)
   *
   * @carbon
   */
  @type.boolean
  isVisible = false;

  /**
   * screenSize (float)
   *
   * @carbon
   */
  @type.float32
  screenSize = 0;

}
