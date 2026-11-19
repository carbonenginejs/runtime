import { IRoot } from "../../blue/exposure/IRoot.js";
// Source: trinity/trinity/ITr2DynamicBindingOwner.h:5-9
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";


/** Contract for an object that supplies named roots to dynamic bindings. */
export class ITr2DynamicBindingOwner extends IRoot
{
  /**
   * Returns the named object roots used to resolve dynamic binding paths.
   *
   * @abstract
   * @returns {Object<string, object>} The owner's parameter map.
   */

  GetParameterMap()
  {
  }
}

CjsSchema.decorateMethod(ITr2DynamicBindingOwner, "GetParameterMap", meta.abstract);
be.inherit(IRoot)(ITr2DynamicBindingOwner);
be.interface("ITr2DynamicBindingOwner")(ITr2DynamicBindingOwner);
