import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionSpawners/IEveDistributionSpawner.h


/** Distribution spawner contract with Carbon's optional no-op hooks. */
@be.interface({
  name: "IEveDistributionSpawner",
  inherit: [ IRoot ]
})
export class IEveDistributionSpawner extends IRoot
{

  /**
   * Resets the spawner against regenerated placement data.
   *
   * @implemented
   * @carbon
   */
  Reset()
  {
  }

  /**
   * Restarts spawner state without regenerating placement data.
   *
   * @implemented
   * @carbon
   */
  Restart()
  {
  }

  /**
   * Runs the optional synchronous spawning update hook.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} _updateContext The update context; unused by this empty hook.
   */
  UpdateSyncronous(_updateContext)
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
