import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * What a space object is, filled in by the library and read-only to a UI:
 * separate from the user's writable `name`. Ours. Unknown IDs are -1 and unknown strings are empty.
 */
@meta.define({
  name: "TnySpaceObjectIdentity",
  members: [
    [ meta.ATTR, "dna", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "typeID", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "typeName", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "graphicID", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "hull", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "faction", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "race", meta.READ | meta.PERSIST ]
  ]
})
export class TnySpaceObjectIdentity extends ICjsGraphRoot
{

    /**
     * The DNA the object was built from.
     * @type {string}
     */
    @type.string
    dna = "";

    /**
     * The SDE type ID.
     * @type {number}
     */
    @type.int32
    typeID = -1;

    /**
     * The SDE type name.
     * @type {string}
     */
    @type.string
    typeName = "";

    /**
     * The SDE graphic ID.
     * @type {number}
     */
    @type.int32
    graphicID = -1;

    /**
     * The SOF hull.
     * @type {string}
     */
    @type.string
    hull = "";

    /**
     * The SOF faction.
     * @type {string}
     */
    @type.string
    faction = "";

    /**
     * The SOF race.
     * @type {string}
     */
    @type.string
    race = "";

    /**
     * Stable identity for diagnostics and registration.
     * @type {string}
     */
    static className = "TnySpaceObjectIdentity";

}
