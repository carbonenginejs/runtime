import { meta, type } from "#schema";
import "../../model/source/CjsCharacterDataSex.js";
import "../../model/source/CjsCharacterDataPartGroup.js";
import "../../model/source/CjsCharacterDataMeshDependant.js";
import "../../model/source/CjsCharacterDataBodyCarrier.js";
import "../../model/source/CjsCharacterDataString.js";
import "./CjsAvatarDataTarget.js";

/**
 * @typedef {import("../../model/source/CjsCharacterDataSex.js").CjsCharacterDataSex} CjsCharacterDataSex
 * @typedef {import("./CjsAvatarDataTarget.js").CjsAvatarDataTarget} CjsAvatarDataTarget
 * @typedef {import("../../model/source/CjsCharacterDataPartGroup.js").CjsCharacterDataPartGroup} CjsCharacterDataPartGroup
 * @typedef {import("../../model/source/CjsCharacterDataMeshDependant.js").CjsCharacterDataMeshDependant} CjsCharacterDataMeshDependant
 * @typedef {import("../../model/source/CjsCharacterDataBodyCarrier.js").CjsCharacterDataBodyCarrier} CjsCharacterDataBodyCarrier
 * @typedef {import("../../model/source/CjsCharacterDataString.js").CjsCharacterDataString} CjsCharacterDataString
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
        [ meta.ATTR, "defaultVariation", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "exclusiveParts", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "meshDependants", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bodyCarriers", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "bodyCarrierGarmentDependants", meta.READWRITE | meta.PERSIST ]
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

    /**
     * The part types that cannot be worn together: each group's members are part type names, of which the paper doll
     * rules let one be worn (`CjsAvatarRules.exclusiveParts`). Today's generic's (`CjsCharacterGeneric.exclusiveParts`).
     * @type {CjsCharacterDataPartGroup[]}
     */
    @type.list("CjsCharacterDataPartGroup")
    exclusiveParts = [];

    /**
     * The dependant meshes drawn with an owner's diffuse, each its owner and the owner's state member by part type
     * (`CjsAvatarRules.meshDependantStates`). Today's generic's (`CjsCharacterGeneric.meshDependants`).
     * @type {CjsCharacterDataMeshDependant[]}
     */
    @type.list("CjsCharacterDataMeshDependant")
    meshDependants = [];

    /**
     * The nude body carriers, each its folder below the sex's root and the dependant categories its metadata names as
     * its own carriers (`CjsAvatarRules.bodyCarriers`). Today's generic's (`CjsCharacterGeneric.bodyCarriers`).
     * @type {CjsCharacterDataBodyCarrier[]}
     */
    @type.list("CjsCharacterDataBodyCarrier")
    bodyCarriers = [];

    /**
     * The dependant categories whose model folders are body pieces a garment can ask for (sleeves, collar, hood).
     * Today's generic's (`CjsCharacterGeneric.bodyCarrierGarmentDependants`).
     * @type {CjsCharacterDataString[]}
     */
    @type.list("CjsCharacterDataString")
    bodyCarrierGarmentDependants = [];

}
