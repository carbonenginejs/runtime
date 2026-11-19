import { meta, type } from "#schema";
import "../../model/source/CjsCharacterDataSex.js";

/**
 * @typedef {import("../../model/source/CjsCharacterDataSex.js").CjsCharacterDataSex} CjsCharacterDataSex
 */


/**
 * Catalogue facts that span part types. The engine reads these and trusts them; changing an order means editing
 * this data.
 *
 * Modelled on: `EveSOFDataGeneric` (`EveSOFData.h:2392`).
 */
@meta.define({
    name: "CjsAvatarDataGeneric",
    members: [
        [ meta.ATTR, "buildOrder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bakeOrder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sexes", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataGeneric
{

    /** Part type names in the order the avatar factory runs their build classes. */
    @type.string.array()
    buildOrder = [];

    /** Part type names in the order their layers bake, first drawn first. */
    @type.string.array()
    bakeOrder = [];

    /**
     * Each sex's resource facts, keyed by `name`: its paper doll root, below which every part type's category sits,
     * and the rest of today's generic sex record (`CjsCharacterDataSex`).
     * @type {CjsCharacterDataSex[]}
     */
    @type.list("CjsCharacterDataSex")
    sexes = [];

}
