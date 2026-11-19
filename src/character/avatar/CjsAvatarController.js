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
     * Hands the controller the avatar factory it asks.
     * @param {CjsAvatarFactory} factory The factory, its catalogue set.
     * @returns {void}
     */
    SetFactory(factory)
    {
        this._factory = factory;
    }

    /**
     * The door: reads a recipe, waits for the catalogue records it names, builds the first doll synchronously and
     * returns the avatar. It waits for records only; the avatar is ready to show when it `IsGood`. The definition is
     * the controller's from the moment it is read (`GetDefinition`); the avatar is null until `_Build` builds (layer 8).
     * @param {string} path The recipe's `res:` path, read through resMan.
     * @param {string} [sex=""] The sex, for a recipe that names none.
     * @returns {Promise<CjsAvatar|null>}
     * @throws {Error} For a recipe and a call that name no sex the catalogue knows.
     */
    async Load(path, sex = "")
    {
        this._definition = await this._ReadRecipe(path, sex);
        await this._LoadRecords();
        this._avatar = this._Build();
        return this._avatar;
    }

    /**
     * Reads a recipe into a new definition, through the avatar factory, which reads the catalogue. The sex picks the
     * rule set; its defaults fill what the recipe leaves out.
     * @param {string} path The recipe's `res:` path, read through resMan.
     * @param {string} sex The sex, for a recipe that names none.
     * @returns {Promise<CjsAvatarDefinition>}
     */
    async _ReadRecipe(path, sex)
    {
        return this._factory.ReadRecipe(path, sex);
    }

    /**
     * Has the catalogue load every record the definition names, through the avatar factory, so the build that follows
     * is synchronous.
     * @returns {Promise<boolean>} Whether every record loaded; one that did not is logged.
     */
    async _LoadRecords()
    {
        return this._factory.LoadRecords(this._definition);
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
