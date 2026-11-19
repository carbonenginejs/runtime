import { meta, type } from "#schema";
import { ICjsGraphRoot } from "../../global/graph/ICjsGraphRoot.js";

/**
 * What a space object is, filled in by the library and read-only to a UI:
 * separate from the user's writable `name`. Ours. Null where it is not known.
 */
@meta.define({
  name: "TnySpaceObjectIdentity",
  members: [
    [ meta.ATTR, "dna", meta.READ ],
    [ meta.ATTR, "typeID", meta.READ ],
    [ meta.ATTR, "typeName", meta.READ ],
    [ meta.ATTR, "graphicID", meta.READ ],
    [ meta.ATTR, "hull", meta.READ ],
    [ meta.ATTR, "faction", meta.READ ],
    [ meta.ATTR, "race", meta.READ ]
  ],
  chainTo: ICjsGraphRoot
})
export class TnySpaceObjectIdentity extends ICjsGraphRoot
{

    /**
     * The DNA the object was built from.
     * @type {string|null}
     */
    @type.string
    dna = null;

    /**
     * The SDE type ID.
     * @type {number|null}
     */
    @type.int32
    typeID = null;

    /**
     * The SDE type name.
     * @type {string|null}
     */
    @type.string
    typeName = null;

    /**
     * The SDE graphic ID.
     * @type {number|null}
     */
    @type.int32
    graphicID = null;

    /**
     * The SOF hull.
     * @type {string|null}
     */
    @type.string
    hull = null;

    /**
     * The SOF faction.
     * @type {string|null}
     */
    @type.string
    faction = null;

    /**
     * The SOF race.
     * @type {string|null}
     */
    @type.string
    race = null;

    /**
     * Stable identity for diagnostics and registration.
     * @type {string}
     */
    static className = "TnySpaceObjectIdentity";

}
