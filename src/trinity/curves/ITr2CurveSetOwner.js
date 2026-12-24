import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/ITr2CurveSetOwner.h:9-19
import { meta } from "#schema";


/** Contract for an object that plays and queries named curve sets. */
export class ITr2CurveSetOwner extends IRoot
{
  /**
   * Plays a named curve set and range.
   *
   * @abstract
   * @param {string} _name The curve set name.
   * @param {string} _rangeName The range name.
   * @returns {void}
   * @carbon
   */
  PlayCurveSet(_name, _rangeName)
  {
  }

  /**
   * Stops a named curve set.
   *
   * @abstract
   * @param {string} _name The curve set name.
   * @returns {void}
   * @carbon
   */
  StopCurveSet(_name)
  {
  }

  /**
   * Leaves explicit curve-set updates to owners that override this native default.
   *
   * @implemented
   * @param {string} _name The curve set name.
   * @param {number} _time The time supplied by the caller.
   * @returns {void}
   * @carbon
   */
  UpdateCurveSet(_name, _time)
  {
  }

  /**
   * Returns the duration of a named curve set.
   *
   * @abstract
   * @param {string} _name The curve set name.
   * @returns {number} The duration reported by the owner.
   * @carbon
   */
  GetCurveSetDuration(_name)
  {
  }

  /**
   * Returns the duration of a named range in a curve set.
   *
   * @abstract
   * @param {string} _name The curve set name.
   * @param {string} _rangeName The range name.
   * @returns {number} The range duration reported by the owner.
   * @carbon
   */
  GetRangeDuration(_name, _rangeName)
  {
  }

  /**
   * Leaves starting all curve sets to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  PlayAllCurveSets()
  {
  }

  /**
   * Leaves stopping all curve sets to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  StopAllCurveSets()
  {
  }
}

const abstractMethods = [ "PlayCurveSet", "StopCurveSet", "GetCurveSetDuration", "GetRangeDuration" ];
for (let i = 0; i < abstractMethods.length; i++)
{
  const name = abstractMethods[i];
  meta.decorateMethod(ITr2CurveSetOwner, name, meta.abstract);
}
be.interface({
  name: "ITr2CurveSetOwner",
  inherit: [ IRoot ]
})(ITr2CurveSetOwner);
