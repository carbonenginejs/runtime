import { meta } from "#schema";


/**
 * Catalogue facts that span part types. The engine reads these and trusts them; changing an order means editing
 * this data.
 *
 * Modelled on: `EveSOFDataGeneric` (`EveSOFData.h:2392`).
 */
@meta.define("CjsAvatarDataGeneric")
export class CjsAvatarDataGeneric
{

    /** @type {string[]} Part type names in the order the avatar factory runs their build classes. */
    buildOrder = [];

    /** @type {string[]} Part type names in the order their layers bake, first drawn first. */
    bakeOrder = [];

    /** @type {Map<string, string>} Each sex's default recipe path, filling what a recipe leaves out. */
    defaults = new Map();

}
