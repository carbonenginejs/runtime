import { meta } from "#schema";
// Source: trinity/trinity/Eve/SpaceObject/Children/IEveSpaceObjectChild.h
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { type } from "#schema";


/**
 * The parameter block a parent passes down when updating a space-object child:
 * the parent references, the parent's bone array, the child's world placement,
 * and the owner's motion and activation state. Rebuilt by the parent for each
 * child update, so nothing in it survives the call.
 *
 * @carbon
 */
@meta.define("EveChildUpdateParams")
export class EveChildUpdateParams
{
  /** @carbon */
  @type.object.weak("IEveSpaceObject2")
  spaceObjectParent = null;

  /** @carbon */
  @type.object.weak("EveSpaceObjectChild")
  childParent = null;

  /** @carbon */
  @type.uint64
  boneCount = 0;

  /** @carbon */
  @type.object.weak("Float4x3")
  bones = null;

  /** @carbon */
  @type.float32
  ownerMaxSpeed = 0;

  /** @carbon */
  @type.float32
  activationStrength = 1;

  /** @carbon */
  @type.float32
  controllerUpdateFrequency = 0.5;

  /** @carbon */
  @type.boolean
  isVisible = true;

  /** @carbon */
  @type.mat4
  localToWorldTransform = mat4.create();

  /** @carbon */
  @type.vec3
  worldVelocity = vec3.create();
}
