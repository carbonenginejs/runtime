import { exposure as be } from "#be";
import { IRoot } from "../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/IEveDistributionMethod.h


/** Required distribution placement contract. */
@be.interface({
  name: "IEveDistributionMethod",
  inherit: [ IRoot ]
})
export class IEveDistributionMethod extends IRoot
{

  /**
   * Regenerates the distribution's complete placement data.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  RegeneratePlacementData()
  {
  }

  /**
   * Returns the number of available placements.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  GetNumberOfPlacements()
  {
  }

  /**
   * Returns placement data for the requested entry.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  GetPlacementData(_index)
  {
  }

  /**
   * Writes the center of the requested placement data.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  GetPlacementDataCenter(_index, _out)
  {
  }

  /**
   * Reports whether the distribution produces dynamic movement.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  GetHasDynamicMovement()
  {
  }

  /**
   * Runs the optional synchronous distribution update hook.
   *
   * @adapted
   * @carbon
   */

  UpdateSyncronous(_updateContext)
  {
  }

  /**
   * Runs the optional asynchronous distribution update hook.
   *
   * @adapted
   * @carbon
   */

  UpdateAsyncronous(_updateContext)
  {
  }

  /**
   * Accepts an optional controller variable.
   *
   * @adapted
   * @carbon
   */

  SetControllerVariable(_name, _value)
  {
  }

}
