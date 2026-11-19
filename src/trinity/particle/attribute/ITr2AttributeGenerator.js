import { exposure as be } from "#be";
import { IRoot } from "../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/ITr2AttributeGenerator.h


/** Required particle-attribute generation contract. */
@be.interface({
  name: "ITr2AttributeGenerator",
  inherit: [ IRoot ]
})
export class ITr2AttributeGenerator extends IRoot
{

  /**
   * Binds this generator to a particle-system declaration.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  Bind(_particleSystem, _boundElements)
  {
  }

  /**
   * Writes this generator's attribute values for one particle.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  Generate(_position, _velocity, _index)
  {
  }

}
