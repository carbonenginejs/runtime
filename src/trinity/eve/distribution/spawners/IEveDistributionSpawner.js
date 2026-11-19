import { exposure as be } from "#be";
import { IRoot } from "../../../../blue/exposure/IRoot.js";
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
   * @adapted
   * @carbon
   */

  Reset()
  {
  }

  /**
   * Restarts spawner state without regenerating placement data.
   *
   * @adapted
   * @carbon
   */

  Restart()
  {
  }

  /**
   * Runs the optional synchronous spawning update hook.
   *
   * @adapted
   * @carbon
   */

  UpdateSyncronous(_updateContext)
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
