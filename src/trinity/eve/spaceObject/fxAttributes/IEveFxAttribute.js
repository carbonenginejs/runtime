import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObject/Utils/fxAttributes/IEveFxAttribute.h


/** Required EVE effect-attribute update contract. */
@be.interface({
  name: "IEveFxAttribute",
  inherit: [ IRoot ]
})
export class IEveFxAttribute extends IRoot
{

  /**
   * Updates effect attributes during the asynchronous graph phase.
   *
   * @abstract
   * @carbon
   * @param {EveUpdateContext} _updateContext The frame's update context.
   */
  @be.abstract
  UpdateAsyncronous(_updateContext)
  {
  }

}
