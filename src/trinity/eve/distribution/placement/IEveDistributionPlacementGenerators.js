import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionPlacementGenerators/IEveDistributionPlacementGenerators.h


/** Required distribution placement-generator contract. */
@be.interface({
  name: "IEveDistributionPlacementGenerators",
  inherit: [ IRoot ]
})
export class IEveDistributionPlacementGenerators extends IRoot
{

  /**
   * Writes the generator's initial placement records.
   *
   * @abstract
   * @carbon
   * @param {Array} _out Unused by this abstract declaration.
   */
  @be.abstract
  GetInitialPlacements(_out)
  {
  }

  /**
   * Reports whether this generator requests placement regeneration.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  IsRequestingRegeneration()
  {
  }

  /**
   * Runs the optional synchronous placement-generator update hook.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused by this empty hook.
   */
  UpdateSyncronous(_updateContext)
  {
  }

}
