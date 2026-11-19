import { meta } from "#schema";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionAttributeModifiers/IEveDistributionModifier.h
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { type } from "#schema";


/**
 * One generated placement in a distribution: the initial transform the generator
 * produced, the extra translation, rotation and scale the attribute modifiers
 * have accumulated, and the identity and lifetime that let those modifiers
 * recognise the same placement between frames.
 *
 * @carbon
 */
@meta.define("PlacementDataWithIdentifier")
export class PlacementDataWithIdentifier
{
  /** @carbon */
  @type.vec3
  initialTranslation = vec3.create();

  /** @carbon */
  @type.quat
  initialRotation = quat.create();

  /** @carbon */
  @type.vec3
  initialScale = vec3.fromValues(1, 1, 1);

  /** @carbon */
  @type.vec3
  additionalTranslation = vec3.create();

  /** @carbon */
  @type.vec3
  translationFrameDelta = vec3.create();

  /** @carbon */
  @type.quat
  additionalRotation = quat.create();

  /** @carbon */
  @type.vec3
  additionalScale = vec3.fromValues(1, 1, 1);

  /** @carbon */
  @type.int32
  boneIndex = -1;

  /** @carbon */
  @type.float32
  lifeTime = 0;

  /** @carbon */
  @type.uint32
  uniqueID = 0;

  /** @carbon */
  @type.int32
  initialPlacementID = -1;
}
