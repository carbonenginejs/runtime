import { exposure as be } from "#be";
import { IRoot } from "../../../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/ProceduralContainer/SelectionMethods/IEveProceduralSelectionMethod.h


/** Required procedural-child selection contract. */
@be.interface({
  name: "IEveProceduralSelectionMethod",
  inherit: [ IRoot ]
})
export class IEveProceduralSelectionMethod extends IRoot
{

  /**
   * Updates the procedural selection method during the asynchronous phase.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  UpdateAsyncronous(_updateContext)
  {
  }

  /**
   * Reports whether the selected child changed.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  IsSelectedChildModified()
  {
  }

  /**
   * Returns the volumes used to visualize this selection method.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  GetDebugVolumes(_out)
  {
  }

  /**
   * Returns the currently selected child reference.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  GetSelectedChild()
  {
  }

  /**
   * Accepts an optional procedural-selection variable.
   *
   * @adapted
   * @carbon
   */

  SetProceduralMethodVariable(_name, _value)
  {
  }

  /**
   * Returns Carbon's default procedural-selection variable result.
   *
   * @implemented
   * @carbon
   */

  GetProceduralMethodVariable(_name)
  {
    return "not Implemented";
  }

}
