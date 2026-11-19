import { IRoot } from "../exposure/IRoot.js";
// Source: blue/include/ITriFunction.h:30-34
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";


/**
 * Base contract for functions whose current value advances over time. Carbon
 * derives this interface from IRoot; JavaScript follows Blue's plain registered
 * interface convention without supplying a new root implementation.
 */
export class ITriFunction extends IRoot
{
  /**
   * Updates the current value at the supplied time.
   * Native signature: void UpdateValue(double time) = 0.
   *
   * @abstract
   * @param {number} _time Native double time.
   * @returns {void}
   * @carbon
   */
  UpdateValue(_time)
  {
  }

  /**
   * Retains Carbon's optional, empty reset operation.
   * Native signature: void Reset() {}.
   *
   * @adapted
   * @returns {void}
   * @carbon
   */
  Reset()
  {
  }
}

CjsSchema.decorateMethod(ITriFunction, "UpdateValue", meta.abstract);
be.interface("ITriFunction")(ITriFunction);
