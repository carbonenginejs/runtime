// Source: trinity/trinity/Include/IEveBallpark.h
import { exposure as be } from "#be";
import { IEveReferencePoint } from "./IEveReferencePoint.js";


/** Required host ballpark contract used by EVE scene updates. */
@be.interface("IEveBallpark")
export class IEveBallpark extends IEveReferencePoint
{

  /**
   * Writes the current and smoothed reference-point deltas for a time.
   *
   * @abstract
   * @carbon
   * @param {number} _time The time to evaluate.
   * @param {vec3} _referencePoint Receives the reference-point delta.
   * @param {vec3} _smoothedReferencePoint Receives the smoothed reference-point delta.
   */
  @be.abstract
  Delta(_time, _referencePoint, _smoothedReferencePoint)
  {
  }

  /**
   * Writes the reference-point velocity delta for a time.
   *
   * @abstract
   * @carbon
   * @param {number} _time The time to evaluate.
   * @param {vec3} _velocity Receives the velocity delta.
   */
  @be.abstract
  DeltaVel(_time, _velocity)
  {
  }

  /**
   * Returns the ballpark unit scale.
   *
   * @abstract
   * @carbon
   */
  @be.abstract
  GetUnitBase()
  {
  }

  /**
   * Sets the ballpark unit scale.
   *
   * @abstract
   * @carbon
   * @param {number} _unit The new unit scale.
   */
  @be.abstract
  SetUnitBase(_unit)
  {
  }

}
