import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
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
   * @param {object} _updateContext Scene-wide EveUpdateContext.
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
   * @param {*} _out Not in Carbon's signature, which takes no argument.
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
   * @param {string} _name The variable name; unused by the default.
   * @param {number} _value The variable value; unused by the default.
   * @implemented
   * @carbon
   */
  SetProceduralMethodVariable(_name, _value)
  {
  }

  /**
   * Returns Carbon's default procedural-selection variable result.
   *
   * @param {*} _name Not in Carbon's signature, which takes no argument.
   * @returns {string} Always "not Implemented".
   * @implemented
   * @carbon
   */
  GetProceduralMethodVariable(_name)
  {
    return "not Implemented";
  }

}
