import { exposure as be } from "#be";
import { IRoot } from "../../../../blue/exposure/IRoot.js";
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
   */
  @be.abstract
  GetInitialPlacements(_out)
  {
  }

  /**
   * Reports whether this generator requests placement regeneration.
   *
   * @abstract
   */
  @be.abstract
  IsRequestingRegeneration()
  {
  }

  /**
   * Runs the optional synchronous placement-generator update hook.
   *
   * @adapted
   */

  UpdateSyncronous(_updateContext)
  {
  }

}
