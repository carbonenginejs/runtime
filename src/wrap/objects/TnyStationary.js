import { meta } from "#schema";
import { EveStation2 } from "../../trinity/eve/spaceObject/EveStation2.js";
import { TnySpaceObject } from "./TnySpaceObject.js";

/**
 * A station or structure (EveStation2). Ours, after ccpwgl's TnyStationary.
 */
@meta.define({
  name: "TnyStationary",
  chainTo: TnySpaceObject
})
export class TnyStationary extends TnySpaceObject
{

    /**
     * Native class accepted by this wrapper.
     * @type {Function}
     */
    static wrappedClass = EveStation2;

    /**
     * Stable identity for diagnostics and registration.
     * @type {string}
     */
    static className = "TnyStationary";

}
