import { IRoot } from "../../../blue/exposure/IRoot.js";
// Source: trinity/trinity/Tr2GrannyAnimation.h:31-35
import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";


/** Contract for an object that owns a Granny animation controller. */
export class ITr2GrannyAnimationOwner extends IRoot
{

  /**
   * The owned animation controller (h:34).
   *
   * @abstract
   * @returns {Tr2GrannyAnimation|null}
   * @carbon
   */
  GetAnimationController()
  {
  }
}

CjsSchema.decorateMethod(ITr2GrannyAnimationOwner, "GetAnimationController", meta.abstract);
be.interface({
  name: "ITr2GrannyAnimationOwner",
  inherit: [ IRoot ]
})(ITr2GrannyAnimationOwner);
