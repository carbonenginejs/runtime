import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Include/ITriDuration.h:9-28
import { meta } from "#schema";
import { exposure as be } from "#be";


/**
 * Timing and editing contract shared by curves, but not all functions.
 * Carbon derives it from IRoot; this plain registered JavaScript interface
 * supplies only the native method obligations. Be::Time and TRIEXTRAPOLATION
 * representations remain the concrete class's responsibility.
 */
export class ITriDuration extends IRoot
{
  /**
   * Returns the curve's start time.
   * Native signature: Be::Time Start() = 0.
   *
   * @abstract
   * @returns {number|bigint} The concrete implementation's native Be::Time representation.
   * @carbon
   */
  Start()
  {
  }

  /**
   * Sets the curve's start time.
   * Native signature: void SetStartTime(Be::Time startTime) = 0.
   *
   * @abstract
   * @param {number|bigint} _startTime The concrete implementation's native Be::Time representation.
   * @returns {void}
   * @carbon
   */
  SetStartTime(_startTime)
  {
  }

  /**
   * Sorts curve data; Carbon notes that scaling time does not re-sort it.
   * Native signature: void Sort() = 0.
   *
   * @abstract
   * @returns {void}
   * @carbon
   */
  Sort()
  {
  }

  /**
   * Scales curve time coordinates.
   * Native signature: void ScaleTime(float s) = 0.
   *
   * @abstract
   * @param {number} _s Native float scale.
   * @returns {void}
   * @carbon
   */
  ScaleTime(_s)
  {
  }

  /**
   * Reverses the curve.
   * Native signature: void Reverse() = 0.
   *
   * @abstract
   * @returns {void}
   * @carbon
   */
  Reverse()
  {
  }

  /**
   * Scales curve values.
   * Native signature: void ScaleValue(float s) = 0.
   *
   * @abstract
   * @param {number} _s Native float scale.
   * @returns {void}
   * @carbon
   */
  ScaleValue(_s)
  {
  }

  /**
   * Returns the curve's length.
   * Native signature: float Length() = 0.
   *
   * @abstract
   * @returns {number} Native float length.
   * @carbon
   */
  Length()
  {
  }

  /**
   * Returns the curve's extrapolation mode.
   * Native signature: TRIEXTRAPOLATION Extrapolation() = 0.
   *
   * @abstract
   * @returns {number} Native TRIEXTRAPOLATION value.
   * @carbon
   */
  Extrapolation()
  {
  }
}

const abstractMethods = [ "Start", "SetStartTime", "Sort", "ScaleTime", "Reverse", "ScaleValue", "Length", "Extrapolation" ];
for (let i = 0; i < abstractMethods.length; i++)
{
  const method = abstractMethods[i];
  meta.decorateMethod(ITriDuration, method, meta.abstract);
}
be.interface({
  name: "ITriDuration",
  inherit: [ IRoot ]
})(ITriDuration);
