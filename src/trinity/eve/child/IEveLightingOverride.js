import { IRoot } from "../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildLightingOverride.h
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";


/** Contract for an EVE entity that contributes a weighted lighting override. */
export class IEveLightingOverride extends IRoot
{

  /**
   * Returns the priority, blend intensity, and lighting values to contribute.
   *
   * @abstract
   * @carbon
   */
  GetOverrides()
  {
  }
}

CjsSchema.decorateMethod(IEveLightingOverride, "GetOverrides", meta.abstract);
be.interface({
  name: "IEveLightingOverride",
  inherit: [ IRoot ]
})(IEveLightingOverride);
