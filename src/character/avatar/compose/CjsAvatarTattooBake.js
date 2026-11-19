import { meta } from "#schema";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 */


/**
 * Projects a tattoo onto the doll's head mesh and gives the result to the compositor as a bake layer.
 * Check `WodBakingScene` (`character/trinity/wod/WodBakingScene.js`, "the avatar to be baked in this scene") before
 * this is designed.
 *
 * Ours until that check says otherwise (extensions register).
 */
@meta.define("CjsAvatarTattooBake")
export class CjsAvatarTattooBake
{

    /**
     * Bakes one tattoo layer once the doll's head mesh is good.
     * Layer 6.
     * @param {CjsAvatarDoll} doll The doll whose head mesh is drawn on.
     * @param {*} layer The tattoo's layer from the sources.
     * @returns {*} The baked layer.
     */
    static bake(doll, layer)
    {
        return null;
    }

}
