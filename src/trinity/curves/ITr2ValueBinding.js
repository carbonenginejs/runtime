import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Include/ITr2ValueBinding.h:7-11
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";


/**
 * Contract for applying a value binding. Carbon derives this interface from
 * IRoot; JavaScript uses a plain registered interface without model behavior.
 */
export class ITr2ValueBinding extends IRoot
{
  /**
   * Copies the bound value to its destination.
   * Native signature: void CopyValue() = 0.
   *
   * @abstract
   * @returns {void}
   * @carbon
   */
  CopyValue()
  {
  }
}

CjsSchema.decorateMethod(ITr2ValueBinding, "CopyValue", meta.abstract);
be.interface({
  name: "ITr2ValueBinding",
  inherit: [ IRoot ]
})(ITr2ValueBinding);
