import { meta } from "#schema";

/**
 * @typedef {import("./CjsAvatar.js").CjsAvatar} CjsAvatar
 * @typedef {import("./CjsAvatarDefinition.js").CjsAvatarDefinition} CjsAvatarDefinition
 * @typedef {import("./CjsAvatarFactory.js").CjsAvatarFactory} CjsAvatarFactory
 */


/**
 * Owns one character's definition and decides what to build. The UI, an agent's loader or a game calls it; it is the
 * runtime door for a character, so no host writes its own.
 *
 * It reads a recipe into a definition, has the catalogue load the records it names, then asks the avatar factory to
 * build. While editing it reads the definition's bit in its own update, collects the changed parts, and asks the
 * avatar factory to update those slots on the back doll; after the avatar swaps, it applies the same slots to the old
 * front. It does not build anything itself.
 *
 * No Carbon pattern: `EveSOFDNA` is a temporary the SOF makes per build (`EveSOF.cpp:578`). Ours (extensions
 * register).
 */
@meta.define("CjsAvatarController")
export class CjsAvatarController
{

    /** @type {CjsAvatarFactory|null} The avatar factory this controller asks to build. */
    _factory = null;

    /** @type {CjsAvatarDefinition|null} The character's definition. */
    _definition = null;

    /** @type {CjsAvatar|null} The avatar built from the definition. */
    _avatar = null;

    /** @type {string[]} The part types asked of the back doll, applied to the old front after the swap. */
    _pendingSlots = [];

    /**
     * The door: reads a recipe, waits for the catalogue records it names, builds the first doll synchronously and
     * returns the avatar. It waits for records only; the avatar is ready to show when it `IsGood`.
     * Layers 2 and 8.
     * @param {string} path The recipe's `res:` path, read through resMan.
     * @returns {Promise<CjsAvatar>}
     */
    async Load(path)
    {
        return null;
    }

    /**
     * Reads a recipe into a new definition. The sex picks the rule set; its defaults fill what the recipe leaves out.
     * Layer 2.
     * @param {string} path The recipe's `res:` path, read through resMan.
     * @returns {Promise<CjsAvatarDefinition>}
     */
    async _ReadRecipe(path)
    {
        return null;
    }

    /**
     * Has the catalogue load every record the definition names, so the build that follows is synchronous.
     * Layer 2.
     * @returns {Promise<void>}
     */
    async _LoadRecords()
    {
    }

    /**
     * Builds the avatar's first doll from the definition and shows it.
     * Layer 8.
     * @returns {CjsAvatar}
     */
    _Build()
    {
        return null;
    }

    /**
     * Enters edit mode: gives the avatar a back doll built from the definition.
     * Layer 10.
     * @returns {void}
     */
    BeginEdit()
    {
    }

    /**
     * Leaves edit mode: takes the back doll off the avatar.
     * Layer 10.
     * @returns {void}
     */
    EndEdit()
    {
    }

    /**
     * The host's per-frame call. Reads the definition's bit, asks for changed slots on the back doll, and after a
     * swap applies them to the old front.
     * Layer 10.
     * @returns {void}
     */
    Update()
    {
    }

    /**
     * The definition.
     * @returns {CjsAvatarDefinition|null}
     */
    GetDefinition()
    {
        return this._definition;
    }

    /**
     * The avatar.
     * @returns {CjsAvatar|null}
     */
    GetAvatar()
    {
        return this._avatar;
    }

}
