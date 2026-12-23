import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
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
   * @param {number} _index Unused by this abstract declaration.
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
   * @param {number} _index Unused by this abstract declaration.
   * @param {vec3} _out Unused by this abstract declaration.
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
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused by this empty hook.
   */
  UpdateSyncronous(_updateContext)
  {
  }

  /**
   * Runs the optional asynchronous distribution update hook.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused by this empty hook.
   */
  UpdateAsyncronous(_updateContext)
  {
  }

  /**
   * Accepts an optional controller variable.
   *
   * @implemented
   * @carbon
   * @param {string} _name The controller variable name; unused by this empty hook.
   * @param {number} _value The controller variable value; unused by this empty hook.
   */
  SetControllerVariable(_name, _value)
  {
  }

}
