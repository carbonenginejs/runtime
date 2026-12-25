import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * A CCP skin a ship wears, read-only. Ours. Unknown IDs are -1 and unknown strings are empty.
 */
@meta.define({
  name: "TnySkinIdentity",
  members: [
    [ meta.ATTR, "skinID", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "name", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "material", meta.READ | meta.PERSIST ]
  ]
})
export class TnySkinIdentity extends ICjsGraphRoot
{

    /**
     * The SDE skin ID.
     * @type {number}
     */
    @type.int32
    skinID = -1;

    /**
     * The skin's name.
     * @type {string}
     */
    @type.string
    name = "";

    /**
     * The arguments of the DNA's material clause joined with ";", or "" without one.
     * @type {string}
     */
    @type.string
    material = "";

    /**
     * Stable identity for diagnostics and registration.
     * @type {string}
     */
    static className = "TnySkinIdentity";

}
