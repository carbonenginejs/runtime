import { meta } from "#schema";

/**
 * @typedef {import("./CjsAvatarDataPart.js").CjsAvatarDataPart} CjsAvatarDataPart
 * @typedef {import("./CjsAvatarDataPartType.js").CjsAvatarDataPartType} CjsAvatarDataPartType
 * @typedef {import("./CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 */


/**
 * The character catalogue's data: one vector per record class, of every item that exists, read from data and never
 * changed by a build. A part's part type is a field on its record, not a vector of its own.
 *
 * Modelled on: `EveSOFData`, one vector per record class (`EveSOFData.h:2398-2420`), with the generic holding the
 * category rules (`:2392`). Which further record classes exist (palettes, metadata, …) is settled in layer 1.
 */
@meta.define("CjsAvatarData")
export class CjsAvatarData
{

    /** @type {CjsAvatarDataGeneric|null} Facts that span part types: build order, bake order, defaults per sex. */
    generic = null;

    /** @type {CjsAvatarDataPartType[]} Every part type's rules. */
    partType = [];

    /** @type {CjsAvatarDataPart[]} Every item of every part type. */
    part = [];

}
