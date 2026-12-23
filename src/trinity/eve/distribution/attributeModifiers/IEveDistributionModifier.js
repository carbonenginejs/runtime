import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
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
   * @param {PlacementDataWithIdentifier} _placement The placement to modify; unused by this abstract declaration.
   * @param {*} _context Unused by this abstract declaration.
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
   * @returns {boolean} Always false.
   */
  AffectsTransform()
  {
    return false;
  }

}
