import { meta, type } from "#schema";
import "./CjsAvatarDataGeneric.js";
import "./CjsAvatarDataPartType.js";
import "../../model/catalog/CjsCharacterPart.js";

/**
 * @typedef {import("../../model/catalog/CjsCharacterPart.js").CjsCharacterPart} CjsCharacterPart
 * @typedef {import("./CjsAvatarDataPartType.js").CjsAvatarDataPartType} CjsAvatarDataPartType
 * @typedef {import("./CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 */


/**
 * The character catalogue's data: one vector per record class, of every item that exists, read from data and never
 * changed by a build. A part's part type is a field on its record, not a vector of its own.
 *
 * Modelled on: EveSOFData (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:2398-2420)
 * One vector per record class, with the generic holding the
 * facts that span part types (`:2392`).
 */
@meta.define({
    name: "CjsAvatarData",
    members: [
        [ meta.ATTR, "generic", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "partType", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "part", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarData
{

    /** @type {CjsAvatarDataGeneric|null} Facts that span part types: bake and target order, the sexes and their default DNA. */
    @type.object.ref("CjsAvatarDataGeneric")
    generic = null;

    /** @type {CjsAvatarDataPartType[]} Every part type's rules. */
    @type.list("CjsAvatarDataPartType")
    partType = [];

    /** @type {CjsCharacterPart[]} Every item of every part type that is loaded. */
    @type.list("CjsCharacterPart")
    part = [];

}
