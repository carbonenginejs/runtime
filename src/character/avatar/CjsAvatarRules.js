import { meta } from "#schema";

/**
 * @typedef {import("./CjsAvatarDefinition.js").CjsAvatarDefinition} CjsAvatarDefinition
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarDataMgr} CjsAvatarDataMgr
 */


/**
 * The paper doll rules: applies the part-type rules to a definition. Suppression, tuck, exclusive parts, fitting
 * weights and visibility. Synchronous, no geometry; the rules themselves are data and this class holds none.
 * Called by the avatar factory.
 *
 * No Carbon class; ours (extensions register).
 */
@meta.define("CjsAvatarRules")
export class CjsAvatarRules
{

    /**
     * The part types the rules leave out of this definition's build, because another part suppresses them.
     * Layer 3.
     * @param {CjsAvatarDefinition} definition The character's definition.
     * @param {CjsAvatarDataMgr} dataMgr The catalogue.
     * @returns {string[]}
     */
    static getSuppressed(definition, dataMgr)
    {
        return [];
    }

    /**
     * Which garments tuck into which, for this definition.
     * Layer 3.
     * @param {CjsAvatarDefinition} definition The character's definition.
     * @param {CjsAvatarDataMgr} dataMgr The catalogue.
     * @returns {*}
     */
    static getTucks(definition, dataMgr)
    {
        return null;
    }

    /**
     * The fitting weights each garment gets from the body it sits on.
     * Layer 3.
     * @param {CjsAvatarDefinition} definition The character's definition.
     * @param {CjsAvatarDataMgr} dataMgr The catalogue.
     * @returns {*}
     */
    static getFittingWeights(definition, dataMgr)
    {
        return null;
    }

    /**
     * Which body and garment areas are visible once every part is placed.
     * Layer 3.
     * @param {CjsAvatarDefinition} definition The character's definition.
     * @param {CjsAvatarDataMgr} dataMgr The catalogue.
     * @returns {*}
     */
    static getVisibility(definition, dataMgr)
    {
        return null;
    }

}
