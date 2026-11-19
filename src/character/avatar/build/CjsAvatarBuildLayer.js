import { meta } from "#schema";

/**
 * @typedef {import("../../model/catalog/CjsCharacterPart.js").CjsCharacterPart} CjsCharacterPart
 * @typedef {import("../CjsAvatarPart.js").CjsAvatarPart} CjsAvatarPart
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 */


/**
 * Build code for baked layers: parts that only bake into the composed targets (makeup, scars, tattoos), through the sources. It builds its own kind only, writing into the part type's slot in the
 * handed doll, with resources held by path. Which part types use it is data: the part type's rules name it.
 *
 * Modelled on: EveSOF (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:524-4326)
 * One `Setup*` section, split into its own class (extensions
 * register).
 */
@meta.define("CjsAvatarBuildLayer")
export class CjsAvatarBuildLayer
{

    /**
     * Builds one part into the doll's slot for its part type, or updates that slot in place.
     * Layer 8.
     * @param {CjsCharacterPart} partData The part's record.
     * @param {CjsAvatarPart} part The part's settings.
     * @param {CjsAvatarDoll} doll The doll to write into.
     * @returns {void}
     */
    static setup(partData, part, doll)
    {
    }

}
