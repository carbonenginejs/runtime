import { meta } from "#schema";
import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { CjsAvatar } from "./CjsAvatar.js";
import { CjsAvatarDoll } from "./CjsAvatarDoll.js";
import { CjsAvatarPart } from "./CjsAvatarPart.js";

/**
 * @typedef {import("./CjsAvatarDefinition.js").CjsAvatarDefinition} CjsAvatarDefinition
 * @typedef {import("./CjsAvatarFactory.js").CjsAvatarFactory} CjsAvatarFactory
 */


/**
 * Owns one character's definition and decides what to build. The UI, an agent's loader or a game calls it; it is the
 * runtime door for a character, so no host writes its own.
 *
 * It reads a recipe into a definition, has the catalogue load the records it names, then asks the avatar factory to
 * build. Every edit door applies once the records and models it names have loaded, and the shown doll draws meanwhile:
 * - a part change (`SetOption`, `SetEnabled`, `SetTuck`) has the avatar factory build a new doll of the whole
 *   definition, which the avatar holds as its back doll and swaps in once it is good and composed
 *   (`CjsAvatar.SetLOD`); a back doll still building ends, so the latest edit wins;
 * - a colour edit (`SetPalette`, `SetColorVariation`, `SetColors`) and a sculpt edit (`SetSculpt`) apply in place on
 *   the newest doll, the back doll while one builds and else the shown one: the avatar factory updates the slots of
 *   the parts flagged (`CjsAvatarFactory.UpdateSlots`), or, for values no rule reads (`SetColors`, `SetSculpt`), gives
 *   them new layers or bakes the doll's morphs again (`CjsAvatarFactory.UpdateValues`);
 * - a sex switch is a new character: `LoadDefault` with the other sex returns a new avatar, which the host puts in
 *   the scene in place of the old one, and ends the old one.
 * One door at a time: the caller awaits a door before it calls the next. It does not build anything itself.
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
        return this._Load(await this._factory.ReadRecipe(path, sex));
    }

    /**
     * The door for a sex's default character: a definition of the sex's default DNA (`CjsAvatarFactory.ReadDefault`),
     * then as `Load`. It is also the sex switch (layer 10 decision 7): another sex is another rig and updater, so a new
     * avatar, which the host swaps into the scene for the old one; the old avatar, its dolls and updater are the host's
     * to end.
     *
     * Modelled on: `EveSOF::Build` (`EveSOF.cpp:596-603`), which builds from a DNA it makes of names, with no DNA file.
     * @param {string} sex The sex.
     * @returns {Promise<CjsAvatar>}
     * @throws {Error} For a sex the catalogue has no default DNA for.
     */
    async LoadDefault(sex)
    {
        return this._Load(this._factory.ReadDefault(sex));
    }

    /**
     * Takes a definition as the controller's, has the catalogue load every record it names, then every model its build
     * draws, then the animation it plays, through the avatar factory, and builds the first doll synchronously
     * (`_Build`). A record, model or animation resource that did not load is logged by the catalogue or resMan, and the
     * build leaves out what it cannot draw.
     * @param {CjsAvatarDefinition} definition The definition.
     * @returns {Promise<CjsAvatar>}
     */
    async _Load(definition)
    {
        this._definition = definition;
        await this._factory.LoadRecords(definition);
        await this._factory.LoadModels(definition);
        await this._factory.LoadAnimation(definition);
        this._avatar = this._Build();
        return this._avatar;
    }

    /**
     * Has the avatar factory build the definition into a new doll (`_BuildDoll`) and set up a new avatar's animation
     * (`CjsAvatarFactory.SetupAnimation`), then shows the doll on the avatar (`CjsAvatar.SetFrontDoll`), posed by its
     * updater.
     * @returns {CjsAvatar}
     */
    _Build()
    {
        const doll = this._BuildDoll();
        const avatar = new CjsAvatar();
        this._factory.SetupAnimation(this._definition, avatar);
        avatar.SetFrontDoll(doll);
        return avatar;
    }

    /**
     * Has the avatar factory build the whole definition into a new doll, then takes the parts' flags: the doll is
     * built from every change so far.
     * @returns {CjsAvatarDoll}
     */
    _BuildDoll()
    {
        const doll = new CjsAvatarDoll();
        this._factory.BuildFromDefinition(this._definition, doll);
        this._ClearChangedParts();
        return doll;
    }

    /**
     * Chooses a part's option: the item it wears, when it is worn (`SetEnabled`). A part change, so a new back doll.
     * @adapted the records and models load through resMan, which answers a promise in the browser; the edit builds once
     *   they have loaded, and the shown doll draws meanwhile.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name (`CjsAvatarPart.option`).
     * @returns {Promise<void>}
     * @throws {Error} For an option the catalogue does not offer the definition's sex.
     */
    async SetOption(partTypeName, option)
    {
        if (!this.HasOptionData(partTypeName, option)) throw new Error("Avatar edit: the catalogue offers no " + partTypeName + " option " + option);
        await this._SetPartChange(partTypeName, { option });
    }

    /**
     * Wears or takes off a part, keeping its option, as today's switch keeps it (`CjsPaperDollComponent.SwitchOn`). A
     * part the sex's default makes not overridable (`CjsAvatarPart.overridable`) is not taken off. A part change, so a
     * new back doll.
     * @adapted the records and models load through resMan, which answers a promise in the browser; the edit builds once
     *   they have loaded, and the shown doll draws meanwhile.
     * @param {string} partTypeName The part type's name.
     * @param {boolean} enabled Whether it is worn.
     * @returns {Promise<void>}
     * @throws {Error} For a part type the catalogue does not hold, or a part that is not overridable taken off.
     */
    async SetEnabled(partTypeName, enabled)
    {
        const part = this._definition.GetPart(partTypeName);
        if (part !== null && !enabled && !part.overridable) throw new Error("Avatar edit: the " + partTypeName + " part may not be taken off");
        await this._SetPartChange(partTypeName, { enabled });
    }

    /**
     * Sets a garment's tuck state: which version of its dependant mesh is drawn (`CjsAvatarPart.tuck`; the names are
     * `ListTuckStateNames`). A part change, so a new back doll.
     * @adapted the records and models load through resMan, which answers a promise in the browser; the edit builds once
     *   they have loaded, and the shown doll draws meanwhile.
     * @param {string} partTypeName The part type's name.
     * @param {number} tuck The state's index.
     * @returns {Promise<void>}
     * @throws {Error} For a part type the catalogue does not hold.
     */
    async SetTuck(partTypeName, tuck)
    {
        await this._SetPartChange(partTypeName, { tuck });
    }

    /**
     * A part change: sets the values on the part through the attribute set, which flags it (`CjsAvatarPart.OnModified`),
     * or, for a part type the definition has no part for (one its recipe or default does not wear), gives it a new part
     * of the values, flagged as every new part is; awaits the records and models the changed definition names, then has
     * the avatar factory build the whole definition into a new doll (`_BuildDoll`), which the avatar holds as its back
     * doll (`CjsAvatar.SetBackDoll`, which ends one still building) and swaps in once it is good and composed. The shown
     * doll is not touched.
     * @param {string} partTypeName The part type's name.
     * @param {Object<string, *>} values The part's values to set.
     * @returns {Promise<void>}
     * @throws {Error} For a part type the catalogue does not hold.
     */
    async _SetPartChange(partTypeName, values)
    {
        const part = this._definition.GetPart(partTypeName);
        if (part !== null) CjsGraph.set(part, values);
        else if (this.HasPartTypeData(partTypeName)) this._definition.SetPart(partTypeName, CjsGraph.from(CjsAvatarPart, values));
        else throw new Error("Avatar edit: the catalogue holds no part type " + partTypeName);

        await this._factory.LoadRecords(this._definition);
        await this._factory.LoadModels(this._definition);
        this._avatar.SetBackDoll(this._BuildDoll());
    }

    /**
     * Sets a part's palette, in place on the newest doll (`_SetPartValues`): a colour edit. The palette's record must be
     * one the catalogue holds once the definition's records are loaded (`HasPaletteData`); "" chooses none, so the part
     * type's rule picks one. The part's own colours give way to the palette (`customColors` off), as today's palette edit resets them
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
     * Sets a part's colour variation, in place on the newest doll (`_SetPartValues`): a colour edit. The part type's
     * palette rule resolves the name (`CjsAvatarDataMgr.GetPartPaletteData`); the part's own colours give way to it
     * (`customColors` off).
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
     * Sets a part's own colours for its three areas and their specular colours, in place on the newest doll
     * (`_SetPartValues`, through `CjsAvatarFactory.UpdateValues`: no rule reads a part's colours, and they name no
     * record to load): a colour edit. They win over the palette (`customColors` on), as a recipe entry's own colours do.
     * @param {string} partTypeName The part type's name.
     * @param {ArrayLike<number>[]} colors The three areas' colours, each RGBA.
     * @param {ArrayLike<number>[]} specularColors The three areas' specular colours, each RGB and the gloss.
     * @returns {void}
     * @throws {Error} For a part type the definition has no part for.
     */
    SetColors(partTypeName, colors, specularColors)
    {
        this._SetPartValues(partTypeName, {
            customColors: true,
            color1: Array.from(colors[0]), color2: Array.from(colors[1]), color3: Array.from(colors[2]),
            specularColor1: Array.from(specularColors[0]), specularColor2: Array.from(specularColors[1]), specularColor3: Array.from(specularColors[2])
        }, false);
    }

    /**
     * Sculpts morphs, in place on the newest doll (`_SetPartValues`, through `CjsAvatarFactory.UpdateValues`: no rule
     * reads the sculpt, and the limits and default morphs were loaded with the archetype): the archetype's part takes
     * each weight in its sculpt (`CjsAvatarPart.sculpt`), and the doll's morph step bakes its morphs again into the
     * geometry they baked into, keeping every slot and mesh. A morph is keyed by its name in lower case, as the bake
     * keys it (`CjsAvatarBuildMorph.namedWeights`), the spelling the sculpt limits and default morphs come in
     * (`CjsAvatarDataMgr.GetSculptLimitData`, `CjsAvatarFactory.GetDefaultMorphData`): the limits files write `FatShape`,
     * the meshes `fatShape`, and a caller either; a key of the part's sculpt in another case is folded into it. Each weight is clamped to the
     * archetype's sculpt limits where they name its morph; a morph they do not name keeps its weight. A weight equal to
     * the morph's current one (its sculpt, else the sex's default morph, else 0) changes nothing; 0 takes the morph out
     * of the sculpt, unless a default morph names it, which keeps the 0. An edit that changes nothing bakes nothing.
     *
     * Ours: today's `CjsPaperDollArchetype.SetSculpt` (`CjsPaperDollArchetype.js:172-186`) with Graphene's limit clamp
     * (`TrinityCharacter.js:2578-2582`), for several morphs in one edit (a drag moves several, the Weight control two),
     * so the doll bakes once.
     * @param {Object<string, number>} weights Each morph's weight, by its name without the generic's
     *   `morphNameSuffix`, in any case (`fatShape`).
     * @returns {void}
     */
    SetSculpt(weights)
    {
        const archetype = this._factory.GetArchetypeName(), part = this._definition.GetPart(archetype);
        // The limits and default morphs name each morph in the bake's spelling already.
        const limits = new Map(this._factory.GetSculptLimitData(this._definition).map(limit => [ limit.name, limit ]));
        const defaults = new Map(this._factory.GetDefaultMorphData(this._definition.sex).map(entry => [ entry.name, entry.value ]));

        // The part's sculpt by key, then the weights clamped and laid over it; a weight it already bakes is no edit.
        const sculpt = new Map();
        for (const [ name, weight ] of part.sculpt) sculpt.set(name.toLowerCase(), weight);
        let changed = false;
        for (const name in weights)
        {
            const key = name.toLowerCase(), limit = limits.get(key);
            const weight = Math.fround(limit === undefined ? weights[name] : Math.min(limit.max, Math.max(limit.min, weights[name])));
            if (weight === (sculpt.get(key) ?? defaults.get(key) ?? 0)) continue;
            if (weight === 0 && !defaults.has(key)) sculpt.delete(key);
            else sculpt.set(key, weight);
            changed = true;
        }
        if (!changed) return;

        this._SetPartValues(archetype, { sculpt: Object.fromEntries(sculpt) }, false);
    }

    /**
     * Sets values on one part through the attribute set, which flags it (`CjsAvatarPart.OnModified`), then has the
     * avatar factory update the newest doll in place for the parts flagged: the back doll while one builds, so the swap
     * shows the edit, else the shown doll. An edit of values a rule reads (`rules`: a palette, a colour variation) runs
     * `CjsAvatarFactory.UpdateSlots`; the shown doll's avatar resets its rig bindings when the doll gained or lost a
     * mesh (`Tr2SkinnedObject::ResetAnimationBindings`, `Tr2SkinnedObject.cpp:475-481`); the swap rebinds a back doll's
     * meshes. Any other runs `CjsAvatarFactory.UpdateValues`, which changes no mesh. The flags are cleared once the
     * update has run, so an update that throws leaves them for the next.
     * @param {string} partTypeName The part type's name.
     * @param {Object<string, *>} values The part's values to set.
     * @param {boolean} [rules=true] Whether a paper doll rule or a catalogue record may read the values.
     * @returns {void}
     * @throws {Error} For a part type the definition has no part for.
     */
    _SetPartValues(partTypeName, values, rules = true)
    {
        const part = this._definition.GetPart(partTypeName);
        if (part === null) throw new Error("Avatar edit: the definition has no " + partTypeName + " part");
        CjsGraph.set(part, values);

        const back = this._avatar.GetBackDoll(), doll = back ?? this._avatar.GetFrontDoll(), changed = this._GetChangedParts();
        if (!rules) this._factory.UpdateValues(this._definition, doll, changed);
        else if (this._factory.UpdateSlots(this._definition, doll, changed) && back === null) this._avatar.ResetAnimationBindings();
        this._ClearChangedParts();
    }

    /**
     * The part types whose parts changed since the last build or update, read from each part's flag. A part starts
     * flagged, so the first build sees every part.
     * @returns {string[]}
     */
    _GetChangedParts()
    {
        const definition = this._definition, changed = [];
        for (const name of definition.GetPartTypeNames()) if (definition.GetPart(name).IsDirty()) changed.push(name);
        return changed;
    }

    /**
     * Clears every part's flag and the definition's bit once a build or update has taken them (`CjsAvatarPart.ClearDirty`,
     * `CjsAvatarDefinition.ClearDirty`).
     * @returns {void}
     */
    _ClearChangedParts()
    {
        const definition = this._definition;
        for (const name of definition.GetPartTypeNames()) definition.GetPart(name).ClearDirty();
        definition.ClearDirty();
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
