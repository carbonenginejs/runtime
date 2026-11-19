import { IRoot } from "../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Lights/ITr2LightOwner.h:10-16
//
// Carbon also registers this as the "LightOwner" component type (ITr2LightOwner.h:18,
// REGISTER_COMPONENT_TYPE); the component registry is a separate mechanism and is not
// declared here.
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";


/** Contract for an object that owns lights and hands them to a light manager. */
export class ITr2LightOwner extends IRoot
{
  /**
   * Adds this owner's lights to the manager.
   *
   * @abstract
   * @param {object} _lightManager The Tr2LightManager collecting lights.
   * @returns {void}
   * @carbon
   */
  GetLights(_lightManager)
  {
  }

  /**
   * Leaves adding a light to owners that override this native default.
   *
   * @adapted
   * @param {object} _light The Tr2Light.
   * @returns {void}
   * @carbon
   */
  AddLight(_light)
  {
  }

  /**
   * Leaves clearing lights to owners that override this native default.
   *
   * @adapted
   * @returns {void}
   * @carbon
   */
  ClearLights()
  {
  }
}

CjsSchema.decorateMethod(ITr2LightOwner, "GetLights", meta.abstract);
be.interface({
  name: "ITr2LightOwner",
  inherit: [ IRoot ]
})(ITr2LightOwner);
