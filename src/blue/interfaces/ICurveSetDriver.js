import { IRoot } from "../exposure/IRoot.js";
// Source: blue/include/ICurveSetDriver.h:6-8
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";


/**
 * Supplies a curve set's driven time. Carbon derives this interface from IRoot;
 * the shared JavaScript interface follows Blue's plain-class convention.
 */
export class ICurveSetDriver extends IRoot
{
  /**
   * Returns the curve-set time selected by the concrete driver.
   * Native signature: double GetCurveSetTime(double time) = 0.
   *
   * @abstract
   * @param {number} _time The caller's time, represented by Carbon as a double.
   * @returns {number} The driven time, represented by Carbon as a double.
   * @carbon
   */
  GetCurveSetTime(_time)
  {
  }
}

CjsSchema.decorateMethod(ICurveSetDriver, "GetCurveSetTime", meta.abstract);
be.interface("ICurveSetDriver")(ICurveSetDriver);
