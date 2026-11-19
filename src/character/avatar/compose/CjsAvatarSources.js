import { meta } from "#schema";

/**
 * @typedef {import("../../model/catalog/CjsCharacterPart.js").CjsCharacterPart} CjsCharacterPart
 * @typedef {import("../CjsAvatarPart.js").CjsAvatarPart} CjsAvatarPart
 */


/**
 * Turns one part's records and settings into bake layers for the compositor, each with its resources held by path.
 * Called by the baked-layer build class. Holds no rule: target, order and blend come from the part-type rules.
 *
 * No Carbon class; ours (extensions register).
 */
@meta.define("CjsAvatarSources")
export class CjsAvatarSources
{

    /**
     * The bake layers one part produces.
     * Layer 6.
     * @param {CjsCharacterPart} partData The part's record.
     * @param {CjsAvatarPart} part The part's settings.
     * @returns {Array<*>}
     */
    static getLayers(partData, part)
    {
        return [];
    }

}
