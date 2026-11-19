import { meta, type } from "#schema";
import "../../model/source/CjsCharacterDataSex.js";
import "./CjsAvatarDataTarget.js";

/**
 * @typedef {import("../../model/source/CjsCharacterDataSex.js").CjsCharacterDataSex} CjsCharacterDataSex
 * @typedef {import("./CjsAvatarDataTarget.js").CjsAvatarDataTarget} CjsAvatarDataTarget
 */

/**
 * A character DNA: a sex's default paper doll, in today's form (`factory/defaults/default*PaperDoll.json`). Each part
 * named starts in the values given; every other part starts switched off.
 * @typedef {{ sex: string, description?: string, parts: Object<string, object> }} CjsAvatarDataDNA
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
        [ meta.ATTR, "targetOrder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "sexes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "defaults", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "defaultVariation", meta.READWRITE | meta.PERSIST ]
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
     * The composed targets after the foundation, in binding order, each with its rules.
     * @type {CjsAvatarDataTarget[]}
     */
    @type.list("CjsAvatarDataTarget")
    targetOrder = [];

    /**
     * Each sex's resource facts, keyed by `name`: its paper doll root, below which every part type's category sits,
     * and the rest of today's generic sex record (`CjsCharacterDataSex`).
     * @type {CjsCharacterDataSex[]}
     */
    @type.list("CjsCharacterDataSex")
    sexes = [];

    /**
     * Each sex's default DNA, keyed by sex: the sexes a recipe may name are its keys. No record class holds a DNA, so
     * each is the plain object today's files state, held as a script object (Carbon's PYOBJECTPTR, as the client's
     * Python holds a dict) and copied out whole with the generic. No file reader reads it: `shippedData` supplies it.
     * @type {Object<string, CjsAvatarDataDNA>}
     */
    @type.pyObject
    defaults = {};

    /**
     * The variation a recipe entry or a `.type` means when it names none: the two match when their variations, this
     * one standing for an empty one, are equal without case (`CjsCharacterLibraryManager.js:1741`).
     */
    @type.string
    defaultVariation = "";

}
