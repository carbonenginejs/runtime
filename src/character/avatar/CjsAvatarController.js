import { meta } from "#schema";
import { CjsGraph } from "../../global/graph/CjsGraph.js";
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
 * build. A colour edit (`SetPalette`, `SetColorVariation`, `SetColors`) and a sculpt edit (`SetSculpt`) apply at once,
 * in place on the shown doll, once the records they name have loaded: the avatar factory updates the slots of the parts
 * it flagged, or bakes the doll's morphs again (`CjsAvatarFactory.UpdateSlots`). A part change will build on a back
 * doll, which the avatar swaps in once good, the same slots then applied to the old front (`BeginEdit`). It does not
 * build anything itself.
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
        this._TakeChangedParts();
        const avatar = new CjsAvatar();
        this._factory.SetupAnimation(this._definition, avatar);
        avatar.SetFrontDoll(doll);
        return avatar;
    }

    /**
     * Sets a part's palette, in place on the shown doll: a colour edit. The palette's record must be one the catalogue
     * holds once the definition's records are loaded (`HasPaletteData`); "" chooses none, so the part type's rule picks
     * one. The part's own colours give way to the palette (`customColors` off), as today's palette edit resets them
     * (Graphene `characterComponentEditing.js:100-106`).
     * @adapted the records load through resMan, which answers a promise in the browser; the edit applies once they have
     *   loaded, and the shown doll draws meanwhile.
     * @param {string} partTypeName The part type's name.
     * @param {string} palette The palette's `res:` path, or "".
     * @returns {Promise<void>}
     * @throws {Error} For a part type the definition has no part for, or a palette the catalogue does not hold.
     */
    async SetPalette(partTypeName, palette)
    {
        await this._factory.LoadRecords(this._definition);
        if (palette !== "" && !this._factory.HasPaletteData(palette)) throw new Error("Avatar edit: the catalogue holds no palette " + palette);
        this._SetPartValues(partTypeName, { palette, customColors: false });
    }

    /**
     * Sets a part's colour variation, in place on the shown doll: a colour edit. The part type's palette rule resolves
     * the name (`CjsAvatarDataMgr.GetPartPaletteData`); the part's own colours give way to it (`customColors` off).
     * @adapted the records load through resMan, which answers a promise in the browser; the edit applies once they have
     *   loaded, and the shown doll draws meanwhile.
     * @param {string} partTypeName The part type's name.
     * @param {string} colorVariation The palette's name, or "".
     * @returns {Promise<void>}
     * @throws {Error} For a part type the definition has no part for.
     */
    async SetColorVariation(partTypeName, colorVariation)
    {
        await this._factory.LoadRecords(this._definition);
        this._SetPartValues(partTypeName, { colorVariation, customColors: false });
    }

    /**
     * Sets a part's own colours for its three areas and their specular colours, in place on the shown doll: a colour
     * edit. They win over the palette (`customColors` on), as a recipe entry's own colours do.
     * @adapted the records load through resMan, which answers a promise in the browser; the edit applies once they have
     *   loaded, and the shown doll draws meanwhile.
     * @param {string} partTypeName The part type's name.
     * @param {ArrayLike<number>[]} colors The three areas' colours, each RGBA.
     * @param {ArrayLike<number>[]} specularColors The three areas' specular colours, each RGB and the gloss.
     * @returns {Promise<void>}
     * @throws {Error} For a part type the definition has no part for.
     */
    async SetColors(partTypeName, colors, specularColors)
    {
        await this._factory.LoadRecords(this._definition);
        this._SetPartValues(partTypeName, {
            customColors: true,
            color1: Array.from(colors[0]), color2: Array.from(colors[1]), color3: Array.from(colors[2]),
            specularColor1: Array.from(specularColors[0]), specularColor2: Array.from(specularColors[1]), specularColor3: Array.from(specularColors[2])
        });
    }

    /**
     * Sculpts morphs, in place on the shown doll: the archetype's part takes each weight in its sculpt
     * (`CjsAvatarPart.sculpt`), and the avatar factory bakes the doll's morphs again into the geometry they baked into
     * (`CjsAvatarFactory.UpdateSlots`, which keeps every slot and mesh). Each weight is clamped to the archetype's sculpt
     * limits where they name its morph, compared without case (the files write `FatShape`, the meshes `fatShape`); a
     * morph they do not name keeps its weight. A weight equal to the morph's current one (its sculpt, else the sex's
     * default morph, else 0) changes nothing; 0 takes the morph out of the sculpt, unless a default morph names it, which
     * keeps the 0. An edit that changes nothing bakes nothing.
     *
     * Ours: today's `CjsPaperDollArchetype.SetSculpt` (`CjsPaperDollArchetype.js:172-186`) with Graphene's limit clamp
     * (`TrinityCharacter.js:2578-2582`), for several morphs in one edit (a drag moves several, the Weight control two),
     * so the doll bakes once.
     * @adapted the records load through resMan, which answers a promise in the browser; the edit applies once they have
     *   loaded, and the shown doll draws meanwhile.
     * @param {Object<string, number>} weights Each morph's weight, by its name as the meshes spell it without the
     *   generic's `morphNameSuffix` (`fatShape`).
     * @returns {Promise<void>}
     */
    async SetSculpt(weights)
    {
        await this._factory.LoadRecords(this._definition);
        const archetype = this._factory.GetArchetypeName(), part = this._definition.GetPart(archetype);
        const limits = new Map(this._factory.GetSculptLimitData(this._definition).map(limit => [ limit.name.toLowerCase(), limit ]));
        const defaults = new Map(this._factory.GetDefaultMorphData(this._definition.sex).map(entry => [ entry.name.toLowerCase(), entry.value ]));

        // The weights clamped and laid over the part's sculpt; a weight it already bakes is no edit.
        const sculpt = new Map(part.sculpt);
        let changed = false;
        for (const name in weights)
        {
            const key = name.toLowerCase(), limit = limits.get(key);
            const weight = Math.fround(limit === undefined ? weights[name] : Math.min(limit.max, Math.max(limit.min, weights[name])));
            if (weight === (sculpt.get(name) ?? defaults.get(key) ?? 0)) continue;
            if (weight === 0 && !defaults.has(key)) sculpt.delete(name);
            else sculpt.set(name, weight);
            changed = true;
        }
        if (!changed) return;

        this._SetPartValues(archetype, { sculpt: Object.fromEntries(sculpt) });
    }

    /**
     * Sets values on one part through the attribute set, which flags it (`CjsAvatarPart.OnModified`), then has the
     * avatar factory update the shown doll in place for the parts flagged (`CjsAvatarFactory.UpdateSlots`); an avatar
     * whose doll gained or lost a mesh resets its rig bindings (`Tr2SkinnedObject::ResetAnimationBindings`,
     * `Tr2SkinnedObject.cpp:475-481`).
     * @param {string} partTypeName The part type's name.
     * @param {Object<string, *>} values The part's values to set.
     * @returns {void}
     * @throws {Error} For a part type the definition has no part for.
     */
    _SetPartValues(partTypeName, values)
    {
        const part = this._definition.GetPart(partTypeName);
        if (part === null) throw new Error("Avatar edit: the definition has no " + partTypeName + " part");
        CjsGraph.set(part, values);

        if (this._factory.UpdateSlots(this._definition, this._avatar.GetFrontDoll(), this._TakeChangedParts())) this._avatar.ResetAnimationBindings();
    }

    /**
     * The part types whose parts changed since the last build or update, read from each part's flag; the flags and the
     * definition's bit are cleared (`CjsAvatarPart.ClearDirty`, `CjsAvatarDefinition.ClearDirty`). A part starts flagged,
     * so the first build clears every part.
     * @returns {string[]}
     */
    _TakeChangedParts()
    {
        const definition = this._definition, changed = [];
        for (const name of definition.GetPartTypeNames())
        {
            const part = definition.GetPart(name);
            if (!part.IsDirty()) continue;
            changed.push(name);
            part.ClearDirty();
        }
        definition.ClearDirty();
        return changed;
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
     * Whether the catalogue holds a part type, asked of the avatar factory (`CjsAvatarDataMgr.HasPartTypeData`): an
     * edit's check, as `EveSOFDNA::ValidateContent` checks a DNA's names (`EveSOFDNA.cpp:130-199`).
     * @param {string} partTypeName The part type's name.
     * @returns {boolean}
     */
    HasPartTypeData(partTypeName)
    {
        return this._factory.HasPartTypeData(partTypeName);
    }

    /**
     * Whether the definition's sex is offered an option of a part type, asked of the avatar factory
     * (`CjsAvatarDataMgr.HasOptionData`): an edit's check.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {boolean}
     */
    HasOptionData(partTypeName, option)
    {
        return this._factory.HasOptionData(this._definition.sex, partTypeName, option);
    }

    /**
     * Whether the catalogue holds a palette, asked of the avatar factory (`CjsAvatarDataMgr.HasPaletteData`): an edit's
     * check.
     * @param {string} path The palette's `res:` path.
     * @returns {boolean}
     */
    HasPaletteData(path)
    {
        return this._factory.HasPaletteData(path);
    }

    /**
     * A garment option's tuck state names for the definition's sex, for the panel's Tucking stepper, asked of the avatar
     * factory (`CjsAvatarDataMgr.ListTuckStateNames`).
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {string[]}
     */
    ListTuckStateNames(partTypeName, option)
    {
        return this._factory.ListTuckStateNames(this._definition.sex, partTypeName, option);
    }

    /**
     * The colour areas an option paints for the definition's sex, for the panel's colour slots, asked of the avatar
     * factory (`CjsAvatarDataMgr.GetOptionColorAreaData`).
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {number[]}
     */
    GetOptionColorAreaData(partTypeName, option)
    {
        return this._factory.GetOptionColorAreaData(this._definition.sex, partTypeName, option);
    }

    /**
     * The definition's archetype's sculpt limits, for the panel's Morphs section, asked of the avatar factory
     * (`CjsAvatarDataMgr.GetSculptLimitData`), which knows where the archetype is.
     * @returns {Array<{ name: string, min: number, max: number }>}
     */
    GetSculptLimitData()
    {
        return this._factory.GetSculptLimitData(this._definition);
    }

    /**
     * The sculpt zones and the highlight's pattern, for sculpt picking, asked of the avatar factory
     * (`CjsAvatarDataMgr.GetSculptData`).
     * @returns {{ pattern: string, regions: Array<{ name: string, zoneMap: string,
     *   zones: Array<{ value: number, location: string }> }> }}
     */
    GetSculptData()
    {
        return this._factory.GetSculptData();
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
