import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Include/IEveReferencePoint.h


/** Required time-varying world reference-point contract. */
@be.interface({
  name: "IEveReferencePoint",
  inherit: [ IRoot ]
})

export class IEveReferencePoint extends IRoot
{

  /**
   * Writes the world reference point for the requested time.
   *
   * @abstract
   * @carbon
   * @param {number} _time The time to evaluate.
   * @param {vec3} _out Receives the reference point.
   */
  @be.abstract
  GetReferencePoint(_time, _out)
  {
  }

}
