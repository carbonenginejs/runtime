import { meta } from "#schema";
import { CjsAvatar } from "./CjsAvatar.js";
import { CjsAvatarDoll } from "./CjsAvatarDoll.js";

/**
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
     * The door: reads a recipe, waits for the catalogue records and models it names, builds the first doll
     * synchronously and returns the avatar showing it. It waits for records only; the avatar is ready to show when its
     * doll `IsGood`. The definition is the controller's from the moment it is read (`GetDefinition`).
     * @param {string} path The recipe's `res:` path, read through resMan.
     * @param {string} [sex=""] The sex, for a recipe that names none.
     * @returns {Promise<CjsAvatar>}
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
     * The door for a sex's default character: a definition of the sex's default DNA (`CjsAvatarFactory.ReadDefault`),
     * then as `Load`.
     *
     * Modelled on: `EveSOF::Build` (`EveSOF.cpp:596-603`), which builds from a DNA it makes of names, with no DNA file.
     * @param {string} sex The sex.
     * @returns {Promise<CjsAvatar>}
     * @throws {Error} For a sex the catalogue has no default DNA for.
     */
    async LoadDefault(sex)
    {
        this._definition = this._factory.ReadDefault(sex);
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
     * Has the catalogue load every record the definition names, then every model its build draws, then the animation
     * it plays, through the avatar factory, so the build that follows is synchronous.
     * @returns {Promise<boolean>} Whether every record, model and animation resource loaded; one that did not is logged.
     */
    async _LoadRecords()
    {
        const records = await this._factory.LoadRecords(this._definition);
        const models = await this._factory.LoadModels(this._definition);
        return await this._factory.LoadAnimation(this._definition) && models && records;
    }

    /**
     * Has the avatar factory build the definition into a new doll and set up a new avatar's animation
     * (`CjsAvatarFactory.SetupAnimation`), then shows the doll on the avatar (`CjsAvatar.SetFrontDoll`), posed by its
     * updater. The controller builds nothing itself.
     * @returns {CjsAvatar}
     */
    _Build()
    {
        const doll = new CjsAvatarDoll();
        this._factory.BuildFromDefinition(this._definition, doll);
        const avatar = new CjsAvatar();
        this._factory.SetupAnimation(this._definition, avatar);
        avatar.SetFrontDoll(doll);
        return avatar;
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
