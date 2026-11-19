import { meta } from "#schema";

/**
 * @typedef {import("../CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 */


/**
 * Draws the layers it is handed into one of a doll's targets, in the order handed. No part rules, and it never
 * resolves a path: it is handed resources.
 *
 * Modelled on: `Tr2Blitter::Draw` (`Tr2Blitter.h:36-42`).
 */
@meta.define("CjsAvatarCompositor")
export class CjsAvatarCompositor
{

    /**
     * Composes one target from its layers, once every layer's inputs are good or failed; a failed layer is left out.
     * Layer 7.
     * @param {CjsAvatarDoll} doll The doll that owns the target.
     * @param {string} target The target's name.
     * @param {Array<*>} layers The layers, first drawn first.
     * @returns {boolean} True when the target was composed.
     */
    static compose(doll, target, layers)
    {
        return false;
    }

}
