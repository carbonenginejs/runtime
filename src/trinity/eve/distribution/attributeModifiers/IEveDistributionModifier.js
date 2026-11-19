import { exposure as be } from "#be";
import { IRoot } from "../../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionAttributeModifiers/IEveDistributionModifier.h


/** Required distribution attribute-modifier contract. */
@be.interface({
  name: "IEveDistributionModifier",
  inherit: [ IRoot ]
})
export class IEveDistributionModifier extends IRoot
{

  /**
   * Applies this modifier to one distribution placement.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  ProcessDistributionModifier(_placement, _context)
  {
  }

  /**
   * Reports whether this modifier changes placement transforms.
   * Carbon declaration: IEveDistributionModifier::AffectsTransform (trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionAttributeModifiers/IEveDistributionModifier.h:58).
   *
   * @implemented
   * @carbon
   */
  AffectsTransform()
  {
    return false;
  }

}
