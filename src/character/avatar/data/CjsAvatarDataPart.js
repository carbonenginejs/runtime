import { meta } from "#schema";


/**
 * One item that exists: a hair style, a top, a tattoo. Its part type is a field, as a hull's category is on its
 * record. Paths are resource paths for resMan; nothing here is loaded. The full field list is settled in layer 1.
 *
 * Modelled on: `EveSOFDataHull` (`EveSOFData.h:1568`).
 */
@meta.define("CjsAvatarDataPart")
export class CjsAvatarDataPart
{

    /** @type {string} The item's name. */
    name = "";

    /** @type {string} The name of the part type this item belongs to. */
    partType = "";

    /** @type {string} The sex this item is made for, or empty when it fits both. */
    sex = "";

}
