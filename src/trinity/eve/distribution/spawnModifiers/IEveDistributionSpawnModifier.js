import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionSpawnModifiers/IEveDistributionSpawnModifier.h


/** Required distribution spawn-modifier contract. */
@be.interface({
  name: "IEveDistributionSpawnModifier",
  inherit: [ IRoot ]
})
export class IEveDistributionSpawnModifier extends IRoot
{

  /**
   * Applies this modifier to one newly spawned placement.
   *
   * @abstract
   * @carbon
   * @param {PlacementDataWithIdentifier} _placement The spawning placement; unused by this abstract declaration.
   * @param {number} _context Unused by this abstract declaration; the implementations receive the pool size here.
   */
  @be.abstract
  ProcessSpawnModifier(_placement, _context)
  {
  }

}
