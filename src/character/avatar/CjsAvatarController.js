import { meta, SettingCategory } from "#schema";
import { blueEnums } from "#enums/CjsBlueEnumRegistry";
import { CjsAvatar } from "./CjsAvatar.js";
import { CjsAvatarDefinition } from "./CjsAvatarDefinition.js";
import { CjsAvatarDoll } from "./CjsAvatarDoll.js";
import { CjsAvatarPart } from "./CjsAvatarPart.js";
import { CjsCharacterRecipeModifier } from "../model/source/CjsCharacterRecipeModifier.js";
import { CjsAvatarDataPartType } from "./data/CjsAvatarDataPartType.js";
import { vec3 } from "#math/vec3";
import { CjsAvatarActionCarry } from "./animation/CjsAvatarActionCarry.js";
import { ITr2PickableScene } from "../../trinity/core/scene/ITr2PickableScene.js";

/**
 * @typedef {import("./CjsAvatarFactory.js").CjsAvatarFactory} CjsAvatarFactory
 * @typedef {import("./CjsAvatarFactory.js").CjsAvatarSectionData} CjsAvatarSectionData
 * @typedef {import("./CjsAvatarFactory.js").CjsAvatarSectionNodeData} CjsAvatarSectionNodeData
 * @typedef {import("./CjsAvatarFactory.js").CjsAvatarSculptControlData} CjsAvatarSculptControlData
 * @typedef {import("./CjsAvatarFactory.js").CjsAvatarSculptGroupData} CjsAvatarSculptGroupData
 * @typedef {import("./CjsAvatarFactory.js").CjsAvatarBackdropPlacementData} CjsAvatarBackdropPlacementData
 * @typedef {import("./CjsAvatarFactory.js").CjsAvatarDefaultLightData} CjsAvatarDefaultLightData
 * @typedef {import("./CjsAvatarFactory.js").CjsAvatarStageCharacterData} CjsAvatarStageCharacterData
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarListEntry} CjsAvatarListEntry
 * @typedef {import("./data/CjsAvatarDataMgr.js").CjsAvatarAnimationListEntry} CjsAvatarAnimationListEntry
 * @typedef {import("./CjsAvatarBackdrop.js").CjsAvatarBackdrop} CjsAvatarBackdrop
 * @typedef {import("./CjsAvatarBackdrop.js").CjsAvatarBackdropPlacement} CjsAvatarBackdropPlacement
 * @typedef {import("../trinity/interior/Tr2InteriorScene.js").Tr2InteriorScene} Tr2InteriorScene
 * @typedef {import("../model/source/CjsCharacterLightRig.js").CjsCharacterLightRig} CjsCharacterLightRig
 * @typedef {import("../../trinity/shader/Tr2Effect.js").Tr2Effect} Tr2Effect
 * @typedef {import("../../trinity/core/view/TriProjection.js").TriProjection} TriProjection
 * @typedef {import("../../trinity/core/view/TriView.js").TriView} TriView
 * @typedef {import("../../trinity/core/view/TriViewport.js").TriViewport} TriViewport
 */


/**
 * A whole-body sculpt control as the panel shows it (`CjsAvatarController.GetSculptControlData`): the control, its value
 * and its range.
 * @typedef {CjsAvatarSculptControlData & { value: number, min: number, max: number }} CjsAvatarSculptControlEntry
 */

/**
 * One morph as the panel's Morphs sliders show it (`CjsAvatarController.GetMorphListData`): its name in the bake's
 * spelling, its label, its current weight and its range.
 * @typedef {{ name: string, label: string, weight: number, min: number, max: number }} CjsAvatarMorphListEntry
 */

/**
 * The sculpt zone under a pixel of the shown avatar (`CjsAvatarController.PickSculptZone`): the region pressed, the
 * zone's value and the sculpt location it selects, the hit's world point and texture coordinate, the location's morph
 * for each drag direction (`GetSculptMorphData`, "" for none) and each of those morphs' weight now, by name.
 * @typedef {{ region: string, zone: number, location: string, position: number[], uv: number[],
 *   morphs: Object<string, string>, weights: Object<string, number> }} CjsAvatarSculptZoneEntry
 */

/**
 * A part's own colour values, as an edit sets them (`CjsAvatarController._GetCustomColorValues`): its own colours on,
 * and each area's colour and specular colour, RGBA.
 * @typedef {{ customColors: boolean, color1: number[], color2: number[], color3: number[],
 *   specularColor1: number[], specularColor2: number[], specularColor3: number[] }} CjsAvatarColorValues
 */

/**
 * The avatar stage's shadow quality, the `characterShadowQuality` setting's values. The shadow map size each gives the
 * stage's scene is data, the generic's `stageShadowSizes` by these names (`CjsAvatarController.ApplyShadowQuality`).
 * Ours: Carbon's `Tr2InteriorScene` takes one size (`m_shadowSize`, `Tr2InteriorScene.h:120`),
 * named as Carbon's own `ShadowQuality` chooser is (`EveSpaceSceneRenderDriver_Blue.cpp:25-30`).
 */
export const CjsAvatarShadowQuality = {
    /** No shadow-casting lights. */
    OFF: 0,

    /** The generic's low size. */
    LOW: 1,

    /** The generic's medium size. */
    MEDIUM: 2,

    /** The generic's high size. */
    HIGH: 3,

    /** The generic's ultra size. */
    ULTRA: 4
};

// Ours, with no Carbon exposure: registered under its own name so a setting can name it (meta.setting `enum`).
blueEnums.Create("CjsAvatarShadowQuality", CjsAvatarShadowQuality, {
    members: [
        { name: "OFF", value: CjsAvatarShadowQuality.OFF, description: "No shadow-casting lights." },
        { name: "LOW", value: CjsAvatarShadowQuality.LOW, description: "The generic's low shadow map size." },
        { name: "MEDIUM", value: CjsAvatarShadowQuality.MEDIUM, description: "The generic's medium shadow map size." },
        { name: "HIGH", value: CjsAvatarShadowQuality.HIGH, description: "The generic's high shadow map size." },
        { name: "ULTRA", value: CjsAvatarShadowQuality.ULTRA, description: "The generic's ultra shadow map size." }
    ]
});

/**
 * Owns one character's definition and decides what to build. The UI, an agent's loader or a game calls it; it is the
 * runtime door for a character, so no host writes its own.
 *
 * It reads a recipe into a definition, has the catalogue load the records it names, then asks the avatar factory to
 * build. Every edit door but a sex switch ends the same way, once the records and models it names have loaded: it sets
 * the part's values, which flags it (`CjsAvatarPart.OnModified`), and has the avatar factory update the shown doll in
 * place for whatever is flagged (`CjsAvatarFactory.UpdateSlots`), a part, colour, sculpt or archetype edit alike: only
 * the slots and outputs the change reaches are built again, beside the drawn ones, which draw until the new ones are
 * good (`CjsAvatar.SetLOD`). An edit of a part's colours or weight alone writes them into the doll's composition
 * instead (`CjsAvatarFactory.UpdateValues`), and a member a host writes and commits is applied in the controller's
 * per-frame pass (`Update`). A sex switch is a new character: `LoadDefault` with the other sex returns a new avatar
 * (another rig and updater), which the host puts in the scene in place of the old one, and ends the old one.
 * The panel's lists (options, palettes, morphs, sections) are asked through the controller, which asks the avatar
 * factory; only the factory reads the catalogue. So are the stage's (light rigs, backdrops), which need no avatar, and
 * the backdrop is drawn through the controller (`SetBackdrop`), so the host names only a backdrop and its scene.
 * One door at a time: the caller awaits a door before it calls the next. It does not build anything itself.
 *
 * No Carbon pattern: `EveSOFDNA` is a temporary the SOF makes per build (`EveSOF.cpp:578`). Ours (extensions
 * register).
 */
export class CjsAvatarController
{

    /** The class's registered name; never `Function.name`. The controller is a runtime door, not on the graph. */
    static className = "CjsAvatarController";

    /** Scratch for `_applyScale`; a scale edit allocates nothing. */
    static scratch = { vec3_0: vec3.create() };

    /**
     * Whether a sculpt edit holds each morph to the archetype's sculpt limits (`GetSculptLimitData`) where they name it.
     * Off: every morph's weight lies in
     * minus to plus the generic's `sculptRange` (data, 1 as shipped), which a limit-less morph keeps on too. Ours:
     * the client's creator is Python.
     * @type {boolean}
     */
    @meta.setting({
      name: "characterSculptRestricted",
      category: SettingCategory.CHARACTERS
    })
    static characterSculptRestricted = false;

    /**
     * The avatar stage's shadow quality (`CjsAvatarShadowQuality`), which `ApplyShadowQuality` gives a stage's scene as
     * the generic's size for it. Low by default: 1024, the size Carbon's scene starts with (`m_shadowSize`,
     * `Tr2InteriorScene.cpp:119`). Read at each `ApplyShadowQuality`, so the host calls it again after a change. Ours:
     * the client's creator is Python.
     * @type {number}
     */
    @meta.setting({
      name: "characterShadowQuality",
      category: SettingCategory.CHARACTERS,
      enum: CjsAvatarShadowQuality
    })
    static characterShadowQuality = CjsAvatarShadowQuality.LOW;

    /** @type {CjsAvatarFactory|null} The avatar factory this controller asks to build. */
    _factory = null;

    /** @type {CjsAvatarDefinition|null} The character's definition. */
    _definition = null;

    /** @type {CjsAvatar|null} The avatar built from the definition. */
    _avatar = null;

    /** @type {CjsAvatarBackdrop|null} The backdrop `SetBackdrop` draws, made at its first call; null before. */
    _backdrop = null;

    /**
     * @type {?number} The shadow-casting light count the stage's scene had at the first `ApplyShadowQuality`, which it
     *   takes back when shadows come on again after Off; null before.
     */
    _shadowCount = null;

    /**
     * @type {number} The debug mode `SetDebugMode` chose (`CjsAvatar.DebugMode`), which each avatar the controller builds
     *   takes, so a sex switch keeps it; `DEBUG_NONE` by default.
     */
    _debugMode = CjsAvatar.DebugMode.DEBUG_NONE;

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
     * then as `Load`. It is also the sex switch. A different sex requires a new rig, updater and
     * avatar, which the host swaps into the scene for the old one; the old avatar, its doll and updater are the host's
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
     * The door for a definition's values (`CjsAvatarDefinition.GetValues`): a new definition of them, its sex, its
     * scale, each modifier made of its values (`CjsCharacterRecipeModifier.from`) and each part made of its values
     * (`CjsAvatarPart.from`), then as `Load`. The values are read as they are: a sex or part type the catalogue does not
     * know fails where the load reads it. Values that hold no scale (saved before the scale was one of them) take the
     * catalogue's default (`CjsAvatarFactory.GetDefaultScaleData`), as a part member the values do not hold keeps its
     * default (`CjsAvatarPart.from`).
     *
     * Ours: the load half of the definition's values; `ReadRecipe` makes a definition the same way from a recipe.
     * @adapted the records and models load through resMan, which answers a promise in the browser.
     * @param {import("./CjsAvatarDefinition.js").CjsAvatarDefinitionValues} values The values.
     * @returns {Promise<CjsAvatar>}
     */
    async LoadValues(values)
    {
        const definition = new CjsAvatarDefinition();
        definition.sex = values.sex;
        definition.scale = Object.hasOwn(values, "scale") ? values.scale : this._factory.GetDefaultScaleData();
        for (const modifier of values.modifiers) definition.modifiers.push(CjsCharacterRecipeModifier.from(modifier));
        for (const name in values.parts) definition.SetPart(name, CjsAvatarPart.from(values.parts[name]));
        return this._Load(definition);
    }

    /**
     * The values of the definition's parts under one of the catalogue's section map headings, by part type name
     * (`CjsAvatarFactory.GetSectionPartTypes`): an outfit is the "clothes" heading's. Each is the part's values
     * (`CjsAvatarPart.GetValues`); a part type the definition does not hold is left out.
     *
     * Ours: a slice of the definition's values (`CjsAvatarDefinition.GetValues`), to load into another definition of the
     * same sex (`LoadSectionValues`).
     * @param {string} heading A heading's name, such as "clothes".
     * @returns {Object<string, object>} A new object.
     */
    GetSectionValues(heading)
    {
        const values = this._definition.GetValues(), types = this._factory.GetSectionPartTypes(heading), parts = {};
        for (let i = 0; i < types.length; i++) if (Object.hasOwn(values.parts, types[i])) parts[types[i]] = values.parts[types[i]];
        return parts;
    }

    /**
     * Loads the definition with its parts under a section map heading replaced (`GetSectionValues`): every part under the
     * heading is taken off, the given parts under it are set, and the rest of the definition (sex, scale, modifiers and
     * every other part) stays; then as `LoadValues`. A given part type outside the heading is ignored. The parts must
     * suit the definition's sex: an option the sex's catalogue lacks fails where the load reads it.
     *
     * Ours: applies a saved slice of values, such as an outfit, to another character.
     * @param {string} heading A heading's name, such as "clothes".
     * @param {Object<string, object>} parts Part values by part type name, as `GetSectionValues` gives them.
     * @returns {Promise<CjsAvatar>}
     */
    async LoadSectionValues(heading, parts)
    {
        const values = this._definition.GetValues(), types = this._factory.GetSectionPartTypes(heading);
        for (let i = 0; i < types.length; i++)
        {
            delete values.parts[types[i]];
            if (Object.hasOwn(parts, types[i])) values.parts[types[i]] = parts[types[i]];
        }
        return this.LoadValues(values);
    }

    /**
     * Sets the parts under a section map heading on the loaded avatar, in place (`GetSectionValues`): each given part
     * under the heading takes its values, palettes included, and each worn part under it that the given parts lack is
     * taken off, unless the sex's default makes it not overridable (`CjsAvatarPart.overridable`), which stays worn. One
     * edit (`_ApplyPartChanges`) with no option change, so no palette rule replaces the given palettes. A given part type
     * outside the heading is ignored. Each given part type's option records load first (`LoadOptionData`).
     *
     * Ours: applies a saved slice of values, such as an outfit, to a character that is already drawn, keeping its
     * avatar and what is bound to it, where `LoadSectionValues` builds a new avatar.
     * @adapted the records and models load through resMan, which answers a promise in the browser; the edit builds once
     *   they have loaded, and the shown doll draws meanwhile.
     * @param {string} heading A heading's name, such as "clothes".
     * @param {Object<string, object>} parts Part values by part type name, as `GetSectionValues` gives them.
     * @returns {Promise<void>}
     * @throws {Error} With no avatar loaded, or for an option the catalogue does not offer the sex.
     */
    async SetSectionValues(heading, parts)
    {
        const definition = this._GetLoadedDefinition(), types = this._factory.GetSectionPartTypes(heading), changes = new Map();
        for (let i = 0; i < types.length; i++)
        {
            if (Object.hasOwn(parts, types[i]))
            {
                await this.LoadOptionData(types[i]);
                changes.set(types[i], parts[types[i]]);
                continue;
            }
            const part = definition.GetPart(types[i]);
            if (part !== null && part.enabled && part.overridable) changes.set(types[i], { enabled: false });
        }
        await this._ApplyPartChanges(changes, []);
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
     * Has the avatar factory build the definition into a new doll (`CjsAvatarFactory.BuildFromDefinition`), which takes
     * the parts' flags, and set up a new avatar's animation (`CjsAvatarFactory.SetupAnimation`), then shows the doll on
     * the avatar (`CjsAvatar.SetFrontDoll`), posed by its updater, and hands the avatar a new sculpt zone highlight
     * for its sex (`CjsAvatarFactory.CreateSculptOverlay`), its own, as the host ends an avatar it swaps out, and the debug mode
     * chosen (`SetDebugMode`). The new avatar's transform takes the definition's scale first (`_applyScale`), so a host
     * that then places and turns it (`SetPosition`, `SetRotation`) keeps the scale, as Carbon's `SetRotation` keeps the
     * transform's (`Tr2IntSkinnedObject.cpp:414-428`). The controller steps with the new avatar (`CjsAvatar.RegisterUpdateable`, `Update`), and
     * leaves the avatar it had, which the avatar does not do for it (`CjsAvatar.UnRegisterUpdateable`). The movement
     * controller calls back as each loop starts (`Tr2Controller::RegisterCallback`): `_StartWaitingSequence` and
     * `_PlayWaitingClip`. Only a load and a sex switch build; every other edit updates the doll (`_Apply`).
     * @returns {CjsAvatar}
     */
    _Build()
    {
        const doll = new CjsAvatarDoll();
        this._factory.BuildFromDefinition(this._definition, doll);
        this._ClearChangedParts();

        const avatar = new CjsAvatar();
        CjsAvatarController._applyScale(avatar, this._definition.scale);
        this._factory.SetupAnimation(this._definition, avatar);
        avatar.SetFrontDoll(doll);
        avatar.SetSculptOverlay(this._factory.CreateSculptOverlay(this._definition.sex));
        avatar.debugMode = this._debugMode;

        const sex = this._definition.sex, movement = this._factory.GetMovementData(sex);
        if (movement !== null)
        {
            const controller = avatar.controllers.find(value => value.name === movement.name);
            controller.RegisterCallback(movement.sequenceCallback, () => CjsAvatarController._startWaitingSequence(avatar, movement));
            controller.RegisterCallback(movement.clipCallback, () => this._PlayWaitingClip(avatar, sex, movement));
        }

        if (this._avatar !== null) this._avatar.UnRegisterUpdateable(this);
        avatar.RegisterUpdateable(this);
        return avatar;
    }

    /**
     * The controller's per-frame pass, as an updateable of the avatar it built (`CjsAvatar.PrePhysicsUpdate`): applies
     * what the parts' flags say (`_UpdateChangedParts`), so a member written directly and notified (`OnModified(keys)`)
     * reaches the doll on the next frame, then builds again for scene inputs the avatar's holder changed
     * (`_UpdateSceneInputs`). A clean definition costs one read of its bit. Changes notified between two
     * frames are applied in one pass, which is the throttle a host wants for a slider. The doll composes in the avatar's
     * update before this pass (`CjsAvatar.PrePhysicsUpdate`), so a notified value composes one frame later.
     *
     * Ours: the definition's bit read in its owner's per-frame pass, as `Tr2Sprite2dContainer` reads `m_isDirty` in its
     * own render and clears it once it has rebuilt (`Tr2Sprite2dContainer.cpp:166, 186, 202`); stepped as Carbon's
     * `ITr2Updateable` (`ITr2Updateable.h`) is, through the avatar's plugin doors.
     * @param {number} realTime Wall-clock Blue time in ticks.
     * @param {number} simTime Scene time in ticks.
     * @returns {void}
     */
    Update(realTime, simTime)
    {
        this._UpdateChangedParts();
        this._UpdateSceneInputs();
    }

    /**
     * Builds the doll again for the avatar's scene inputs (`CjsAvatar.sceneInputs`) where they are not the ones its last
     * build or update drew for (`CjsAvatarDoll.GetUpdateBuild`, its `reads.sceneInputs`): the avatar factory updates the
     * doll for no part (`CjsAvatarFactory.UpdateSlots`), so only the steps whose reads name the scene inputs build their
     * slots again, on the catalogue's entries for them (`CjsAvatarBuildLayer.pickSceneEntries`). The same inputs cost one
     * comparison.
     *
     * Ours (the V5 character entries): the inputs read in the controller's per-frame pass, as its part flags are
     * (`_UpdateChangedParts`).
     * @returns {void}
     */
    _UpdateSceneInputs()
    {
        const avatar = this._avatar, doll = avatar.GetFrontDoll();
        if (doll.GetUpdateBuild().reads.sceneInputs === avatar.sceneInputs) return;

        this._factory.UpdateSlots(this._definition, doll, [], avatar.sceneInputs);
    }

    /**
     * Chooses a part's option: the item it wears, when it is worn (`SetEnabled`); for the archetype, another foundation
     * of the sex (its morph target and maps), on the same avatar. An edit (`_ApplyPartChanges`). A new option's palettes
     * follow its part type's `optionPalette` rule (`_ApplyOptionPalettes`).
     * @adapted the records and models load through resMan, which answers a promise in the browser; the edit builds once
     *   they have loaded, and the shown doll draws meanwhile.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name (`CjsAvatarPart.option`; `ListOptionNames`).
     * @returns {Promise<void>}
     * @throws {Error} With no avatar loaded (`Load`, `LoadDefault`), or for an option the catalogue does not offer the
     *   definition's sex.
     */
    async SetOption(partTypeName, option)
    {
        const part = this._GetLoadedDefinition().GetPart(partTypeName);
        await this._ApplyPartChanges(new Map([ [ partTypeName, { option } ] ]), part === null || part.option !== option ? [ partTypeName ] : []);
    }

    /**
     * Wears or takes off a part, keeping its option. A
     * part the sex's default makes not overridable (`CjsAvatarPart.overridable`) is not taken off. A part worn with no
     * option takes the option its part type's section gives a part with none (`CjsAvatarFactory.GetWornOptionData`):
     * a section whose part type offers too few options to choose from has only its switch, which wears the one it
     * offers. An edit (`_ApplyPartChanges`): a switch on a part that wears no option changes nothing the rules wear, so
     * nothing is built.
     * @adapted the records and models load through resMan, which answers a promise in the browser; the edit builds once
     *   they have loaded, and the shown doll draws meanwhile.
     * @param {string} partTypeName The part type's name.
     * @param {boolean} enabled Whether it is worn.
     * @returns {Promise<void>}
     * @throws {Error} With no avatar loaded (`Load`, `LoadDefault`), for a part type the catalogue does not hold, or a
     *   part that is not overridable taken off.
     */
    async SetEnabled(partTypeName, enabled)
    {
        this._CheckPartType(partTypeName);
        const definition = this._GetLoadedDefinition(), part = definition.GetPart(partTypeName), values = { enabled };
        if (part !== null && !enabled && !part.overridable) throw new Error("Avatar edit: the " + partTypeName + " part may not be taken off");

        // A section that offers no choice of option: its switch wears the one it offers.
        if (enabled && (part === null || part.option === ""))
        {
            await this.LoadOptionData(partTypeName);
            const option = this._factory.GetWornOptionData(definition, partTypeName);
            if (option !== "") values.option = option;
        }

        await this._ApplyPartChanges(new Map([ [ partTypeName, values ] ]), values.option === undefined ? [] : [ partTypeName ]);
    }

    /**
     * Sets a garment's tuck state: which version of its dependant mesh is drawn (`CjsAvatarPart.tuck`; the names are
     * `ListTuckStateNames`). An edit (`_ApplyPartChanges`).
     * @adapted the records and models load through resMan, which answers a promise in the browser; the edit builds once
     *   they have loaded, and the shown doll draws meanwhile.
     * @param {string} partTypeName The part type's name.
     * @param {number} tuck The state's index.
     * @returns {Promise<void>}
     * @throws {Error} For a part type the catalogue does not hold.
     */
    async SetTuck(partTypeName, tuck)
    {
        await this._ApplyPartChanges(new Map([ [ partTypeName, { tuck } ] ]), []);
    }

    /**
     * Puts a part back to the sex's default: the part the sex's default DNA gives its part type
     * (`CjsAvatarFactory.ReadDefault`), else a part of the class defaults (not worn), in place of the part the
     * definition has, flagged as every new part is. An edit (`_Apply`), the archetype's too.
     *
     * Ours: it sets the part's default and its default palette's colours.
     * @adapted the records and models load through resMan, which answers a promise in the browser; the edit builds once
     *   they have loaded, and the shown doll draws meanwhile.
     * @param {string} partTypeName The part type's name.
     * @returns {Promise<void>}
     * @throws {Error} For a part type the catalogue does not hold.
     */
    async ResetPart(partTypeName)
    {
        if (!this.HasPartTypeData(partTypeName)) throw new Error("Avatar edit: the catalogue holds no part type " + partTypeName);
        await this._Apply(definition => definition.SetPart(partTypeName, this._factory.ReadDefault(definition.sex).GetPart(partTypeName) ?? new CjsAvatarPart()));
    }

    /**
     * Puts the sculpt back to the sex's default: the archetype's part takes the sculpt its default part has (none), as
     * `SetSculpt` writes it (`_SetPartValues`): each entry it holds is deleted and each default one added, the edits
     * a held list takes by GUID.
     * @returns {void}
     */
    ResetSculpt()
    {
        const archetype = this._factory.GetArchetypeName(), fresh = this._factory.ReadDefault(this._definition.sex).GetPart(archetype);
        const edits = this._definition.GetPart(archetype).sculpt.map(row => ({ _guid: row.GetGuid(), _delete: true }));
        if (fresh !== null) for (const row of fresh.sculpt) edits.push({ _type: "CjsDataFloat", name: row.name, value: row.value });
        this._SetPartValues(archetype, { sculpt: edits });
    }

    /**
     * A part change: checks every change first (a part type the catalogue holds, an option it offers the sex,
     * `HasOptionData`), so a refused edit writes nothing; loads the records the new values name; then, as one edit
     * (`_Apply`), sets each part's values through the attribute set, which flags it (`CjsAvatarPart.OnModified`), or, for
     * a part type the definition has no part for (one its recipe or default does not wear), gives it a new part of the
     * values, flagged as every new part is, and lets each part whose option changed keep or give up its palettes
     * (`_ApplyOptionPalettes`), which reads the new option's records.
     * @param {Map<string, Object<string, *>>} changes Each part's values to set, by part type name.
     * @param {string[]} optionChanged The part types whose option the values change.
     * @returns {Promise<void>}
     * @throws {Error} For a part type the catalogue does not hold, or an option it does not offer the sex.
     */
    async _ApplyPartChanges(changes, optionChanged)
    {
        // Checked first, so an edit the catalogue refuses leaves the definition as it was.
        const archetype = this._factory.GetArchetypeName();
        for (const [ partTypeName, values ] of changes)
        {
            if (!this.HasPartTypeData(partTypeName)) throw new Error("Avatar edit: the catalogue holds no part type " + partTypeName);
            if (values.option !== undefined && values.option !== "" && !this.HasOptionData(partTypeName, values.option))
                throw new Error("Avatar edit: the catalogue offers no " + partTypeName + " option " + values.option);
        }

        const write = definition =>
        {
            for (const [ partTypeName, values ] of changes)
            {
                const part = definition.GetPart(partTypeName);
                if (part !== null) part.SetValues(values);
                else definition.SetPart(partTypeName, CjsAvatarPart.from(values));
            }
        };

        // The new options' records first: the palettes they keep or give up are read from them.
        const options = this._CopyDefinition();
        write(options);
        await this._factory.LoadRecords(options);
        await this._Apply(definition =>
        {
            write(definition);
            for (const partTypeName of optionChanged) if (partTypeName !== archetype) this._ApplyOptionPalettes(definition, partTypeName);
        });
    }

    /**
     * The end of every part edit: loads the records and models the edit's values name, written into a copy of the
     * definition (`_CopyDefinition`), then writes them into the definition and has the avatar factory update the shown
     * doll at once, in place, for the parts flagged (`_UpdateDoll`). The definition never names what is not loaded, so
     * an edit that applies at once in the meantime (a colour, the sculpt) updates the doll against what it draws. The doll
     * keeps drawing what it had until the slots built again are good (`CjsAvatar.SetLOD`). An edit that changes the
     * outfit drops the recipe's utility shapes from the definition first (`_DropRecipeShapes`).
     * @adapted the records and models load through resMan, which answers a promise in the browser; the edit is written
     *   once they have loaded.
     * @param {function(CjsAvatarDefinition): void} write Writes the edit's values into a definition.
     * @returns {Promise<void>}
     */
    async _Apply(write)
    {
        const copy = this._CopyDefinition();
        write(copy);
        await this._factory.LoadRecords(copy);
        await this._factory.LoadModels(copy);
        write(this._definition);
        this._DropRecipeShapes();
        this._UpdateDoll();
    }

    /**
     * Drops the definition's kept recipe entries that are utility shapes (`CjsAvatarFactory.HasRecipeShapeData`) once an
     * edit has changed a worn part: any part but the archetype's flagged for a rebuild (`CjsAvatarPart.IsDirty`: an
     * option, a switch, a tuck state, a part put back), which is what the rules fit (`CjsAvatarRules.fitting`). They are
     * the fitting the game gave the recipe's outfit, so they no longer describe the outfit, and the values no longer save
     * them (`CjsAvatarDefinition.GetValues`). A value edit (a colour, a weight) flags no rebuild, and the archetype is no
     * fitting item, so neither drops them. With none kept, nothing changes.
     *
     * Ours: the client's paper doll is Python.
     * @returns {void}
     */
    _DropRecipeShapes()
    {
        const definition = this._definition, archetype = this._factory.GetArchetypeName();
        if (!definition.GetPartTypeNames().some(name => name !== archetype && definition.GetPart(name).IsDirty())) return;
        definition.modifiers = definition.modifiers.filter(modifier => !this._factory.HasRecipeShapeData(modifier));
    }

    /**
     * A copy of the definition for an edit's loads (`_Apply`): its sex and scale, and a copy of each part (its `Clone()`,
     * which copies the authored values rows) set on it. Its flags are its own and are dropped with it.
     * @returns {CjsAvatarDefinition}
     */
    _CopyDefinition()
    {
        const definition = this._definition, copy = new CjsAvatarDefinition();
        copy.sex = definition.sex;
        copy.scale = definition.scale;
        for (const name of definition.GetPartTypeNames())
            copy.SetPart(name, definition.GetPart(name).Clone());
        return copy;
    }

    /**
     * Has the avatar factory update the shown doll for the parts flagged (`CjsAvatarFactory.UpdateSlots`), then clears
     * the flags; an update that throws leaves them for the next.
     * @returns {void}
     */
    _UpdateDoll()
    {
        this._factory.UpdateSlots(this._definition, this._avatar.GetFrontDoll(), this._GetChangedParts(), this._avatar.sceneInputs);
        this._ClearChangedParts();
    }

    /**
     * What a part's chosen palettes do once its option changed, by its part type's `optionPalette` rule
     * (`CjsAvatarDataPartType.OptionPalette`): a chosen palette stays under `keep`, and under `listed` while the new
     * option offers it (`GetPaletteListData`); otherwise it gives way, with the recipe's colour variation, so the part
     * type's rule picks the new option's (`CjsAvatarDataMgr.GetPartPaletteData`). A part with none chosen takes the
     * new option's. Its secondary palette is the one the new option gives it (`_GetSecondaryPalette`). The new option's
     * records must be loaded (`LoadRecords`).
     *
     * Ours: its switches are part type data.
     * @param {CjsAvatarDefinition} definition The definition the part is in: the controller's, or a copy of it (`_Apply`).
     * @param {string} partTypeName The part type's name.
     * @returns {void}
     */
    _ApplyOptionPalettes(definition, partTypeName)
    {
        const part = definition.GetPart(partTypeName), Rule = CjsAvatarDataPartType.OptionPalette;
        const { optionPalette } = this._factory.GetOptionPaletteData(partTypeName), values = {};

        const kept = part.palette !== "" && optionPalette !== Rule.reset
            && (optionPalette !== Rule.listed || this.GetPaletteListData(partTypeName, part.option).flatMap(entry => entry.paths).includes(part.palette));
        if (!kept && (part.palette !== "" || part.colorVariation !== ""))
        {
            values.palette = "";
            values.colorVariation = "";
        }

        const secondary = this._GetSecondaryPalette(partTypeName, part.option, part.secondaryPalette);
        if (secondary !== part.secondaryPalette) values.secondaryPalette = secondary;
        if (Object.keys(values).length > 0) part.SetValues(values);
    }

    /**
     * The secondary palette a part holds once its option changed or its palettes take over from its own colours
     * (`_ApplyOptionPalettes`, `_AddSecondaryPalette`): the one it holds, unless the option does not offer it where it
     * offers any; a part left with none takes its part type's `secondaryPaletteFallback`
     * (`CjsAvatarDataPartType.SecondaryPaletteFallback`) of the option's secondary palettes, else none. With none, the
     * areas the secondary palettes set are left to the compose effect's own constants
     * (`CjsAvatarCompositor.setValues` writes no colour for an area no palette sets). The option's records must be loaded
     * (`LoadRecords`).
     *
     * Ours: its rule is part type data.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The part's option.
     * @param {string} secondary The secondary palette the part holds, or "".
     * @returns {string} The secondary palette's `res:` path, or "".
     */
    _GetSecondaryPalette(partTypeName, option, secondary)
    {
        const { secondaryPalettes, secondaryPaletteFallback } = this._factory.GetOptionPaletteData(partTypeName);
        const menu = secondaryPalettes ? this.GetSecondaryPaletteListData(partTypeName, option) : [], secondaries = menu.flatMap(entry => entry.paths);

        if (secondary !== "" && secondaries.length > 0 && !secondaries.includes(secondary)) secondary = "";
        if (secondary === "" && secondaryPaletteFallback === CjsAvatarDataPartType.SecondaryPaletteFallback.first && menu.length > 0) secondary = menu[0].path;
        return secondary;
    }

    /**
     * Adds to a palette edit's values (`SetPalette`, `SetColorVariation`), which turn the part's own colours off, the
     * secondary palette the part then holds (`_GetSecondaryPalette`): its own colours set every area until now, and a
     * part with none would leave the areas a secondary palette sets to the compose effect's own constants.
     * @param {string} partTypeName The part type's name.
     * @param {Object<string, *>} values The edit's values.
     * @returns {Object<string, *>} The values given, added to.
     * @throws {Error} For a part type the definition has no part for.
     */
    _AddSecondaryPalette(partTypeName, values)
    {
        const part = this._definition.GetPart(partTypeName);
        if (part === null) throw new Error("Avatar edit: the definition has no " + partTypeName + " part");

        const secondary = this._GetSecondaryPalette(partTypeName, part.option, part.secondaryPalette);
        if (secondary !== part.secondaryPalette) values.secondaryPalette = secondary;
        return values;
    }

    /**
     * Sets a part's palette (`_SetPartValues`): a colour edit. The palette's record must be
     * one the catalogue holds once the definition's records are loaded (`HasPaletteData`); "" chooses none (the neutral
     * entry of a section's menu, `GetPaletteListData`) and drops the recipe's colour variation with it, which would
     * otherwise choose by name, so the part draws what its part type's rule gives with none chosen
     * (`CjsAvatarDataMgr.GetPartPaletteData`). The part's own colours give way to the palette (`customColors` off),
     * and are kept for
     * `SetCustomColors` (`_KeepCustomColors`). A part with no secondary palette takes the one its option gives it
     * (`_AddSecondaryPalette`), as an option change gives it.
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
        this._KeepCustomColors(partTypeName);
        const values = { palette, customColors: false };
        if (palette === "") values.colorVariation = "";
        this._SetPartValues(partTypeName, this._AddSecondaryPalette(partTypeName, values));
    }

    /**
     * Sets a part's colour variation (`_SetPartValues`): a colour edit. The part type's
     * palette rule resolves the name (`CjsAvatarDataMgr.GetPartPaletteData`); the part's own colours give way to it
     * (`customColors` off) and are kept for `SetCustomColors` (`_KeepCustomColors`). A part with no secondary palette
     * takes the one its option gives it (`_AddSecondaryPalette`).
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
        this._KeepCustomColors(partTypeName);
        const values = { colorVariation, customColors: false };
        this._SetPartValues(partTypeName, this._AddSecondaryPalette(partTypeName, values));
    }

    /**
     * Sets a part's secondary palette, the colours of the areas it sets over the palette's (eye shadow's and hair's
     * areas 2 and 3; `CjsAvatarDataMgr.GetPartPaletteData`) (`_SetPartValues`): a colour edit. The palette's record must be one the catalogue holds once the definition's records are loaded
     * (`HasPaletteData`); "" chooses none. The part's own colours give way (`customColors` off), and are kept for
     * `SetCustomColors` (`_KeepCustomColors`).
     * @adapted the records load through resMan, which answers a promise in the browser; the edit applies once they have
     *   loaded, and the shown doll draws meanwhile.
     * @param {string} partTypeName The part type's name.
     * @param {string} palette The secondary palette's `res:` path (`GetSecondaryPaletteListData`), or "".
     * @returns {Promise<void>}
     * @throws {Error} For a part type the definition has no part for, or a palette the catalogue does not hold.
     */
    async SetSecondaryPalette(partTypeName, palette)
    {
        await this._factory.LoadRecords(this._definition);
        if (palette !== "" && !this._factory.HasPaletteData(palette)) throw new Error("Avatar edit: the catalogue holds no palette " + palette);
        this._KeepCustomColors(partTypeName);
        this._SetPartValues(partTypeName, { secondaryPalette: palette, customColors: false });
    }

    /**
     * Sets a part's weight, the strength a weighted part type's layers draw at (`CjsAvatarSources.getWeight`; blush,
     * eye shadow, eyeliner) (`_SetPartValues`). Its range is data (`GetValueRangeData`).
     * @param {string} partTypeName The part type's name.
     * @param {number} weight The weight.
     * @returns {void}
     * @throws {Error} For a part type the definition has no part for.
     */
    SetWeight(partTypeName, weight)
    {
        this._SetPartValues(partTypeName, { weight });
    }

    /**
     * Sets the archetype's strength, the weight its morph target bakes at (`CjsAvatarBuildMorph.getWeights`)
     * (`_SetPartValues`: the morph step bakes again where it reaches). Its range is data (`GetValueRangeData`).
     * @param {number} strength The strength.
     * @returns {void}
     */
    SetStrength(strength)
    {
        this._SetPartValues(this._factory.GetArchetypeName(), { strength });
    }

    /**
     * Sets the character's uniform scale, which makes it taller or shorter (`CjsAvatarDefinition.scale`): a value edit.
     * The definition keeps it, so its values save and load it (`GetValues`, `LoadValues`), and the avatar's transform
     * takes it now (`_applyScale`). Nothing is built: the doll, its slots and its composition are untouched. Its range
     * is data (`GetValueRangeData`, the `scale` row).
     *
     * Ours: the door that sets the definition's scale; the transform write is Carbon's `SetScaling`.
     * @param {number} scale The scale, 1 for the character as authored.
     * @returns {void}
     * @throws {Error} With no avatar loaded (`Load`, `LoadDefault`).
     */
    SetScale(scale)
    {
        const avatar = this._GetLoadedAvatar();
        this._GetLoadedDefinition().scale = scale;
        CjsAvatarController._applyScale(avatar, scale);
    }

    /**
     * The character's uniform scale (`CjsAvatarDefinition.scale`, `SetScale`), for a panel.
     * @returns {number}
     * @throws {Error} With no avatar loaded (`Load`, `LoadDefault`).
     */
    GetScale()
    {
        return this._GetLoadedDefinition().scale;
    }

    /**
     * Writes a uniform scale into an avatar's transform through Carbon's `Tr2IntSkinnedObject::SetScaling`
     * (`Tr2IntSkinnedObject.cpp:431-445`), which keeps the transform's rotation and translation: so its world bounds,
     * its draws, its shadows and its picks are scaled about its own place.
     * @param {CjsAvatar} avatar The avatar.
     * @param {number} scale The scale.
     * @returns {void}
     */
    static _applyScale(avatar, scale)
    {
        avatar.SetScaling(vec3.set(CjsAvatarController.scratch.vec3_0, scale, scale, scale));
    }

    /**
     * Sets a part's own colours for its three areas and their specular colours (`_SetPartValues`; they name no record
     * to load): a colour edit. They win over the palette (`customColors` on), as a recipe entry's own colours do.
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
        });
    }

    /**
     * Turns a part's own colours on (`_GetCustomColorValues`): the panel's "Custom colours" choice. A part whose own
     * colours a palette edit turned off (`customColorsKept`) takes them back; one turned on for the first time starts
     * from the colours it draws: each area its palette or its part type's default colours colour keeps that colour, and
     * an area neither colours takes the part's stored colour (that area drew its operation's own value before; and a
     * part neither colours at all draws through the colourised operation from then on, `CjsAvatarSources.getMapLayers`).
     * As `SetColors` writes them.
     * @param {string} partTypeName The part type's name.
     * @returns {void}
     * @throws {Error} With no avatar loaded (`Load`, `LoadDefault`), for a part type the catalogue does not hold, or for
     *   one the definition has no part for.
     */
    SetCustomColors(partTypeName)
    {
        this._SetPartValues(partTypeName, this._GetCustomColorValues(partTypeName));
    }

    /**
     * Sets one colour area of a part's own colours, the part's own colours turning on as `SetCustomColors` turns them on
     * where they were off, with the other areas and every specular colour as that gives them, as `SetColors` writes them.
     * @param {string} partTypeName The part type's name.
     * @param {number} area The area, 1 to 3 (`GetOptionColorAreaData`).
     * @param {ArrayLike<number>} color The area's colour, RGBA.
     * @returns {void}
     * @throws {RangeError} For an area other than 1 to 3.
     * @throws {Error} With no avatar loaded, for a part type the catalogue does not hold, or for one the definition has
     *   no part for.
     */
    SetColor(partTypeName, area, color)
    {
        if (area !== 1 && area !== 2 && area !== 3) throw new RangeError("Avatar edit: no colour area " + area);
        const values = this._GetCustomColorValues(partTypeName);
        values["color" + area] = Array.from(color);
        this._SetPartValues(partTypeName, values);
    }

    /**
     * A part's own colour values with its own colours on: its stored colours and specular colours where it has its own
     * on, or kept them (`customColorsKept`); else each area's colour and specular colour as it draws them
     * (`GetPartColorData`), its stored one for an area that answers none (its palette sets no colour there and its part
     * type has no default colours). With its own colours on, the part's kept flag is not read until a palette edit sets
     * it again (`_KeepCustomColors`).
     * @param {string} partTypeName The part type's name.
     * @returns {CjsAvatarColorValues}
     * @throws {Error} With no avatar loaded, for a part type the catalogue does not hold, or for one the definition has no
     *   part for.
     */
    _GetCustomColorValues(partTypeName)
    {
        this._CheckPartType(partTypeName);
        const part = this._GetLoadedDefinition().GetPart(partTypeName);
        if (part === null) throw new Error("Avatar edit: the definition has no " + partTypeName + " part");

        const own = part.customColors || part.customColorsKept, drawn = own ? null : this.GetPartColorData(partTypeName);
        const values = { customColors: true };
        for (let i = 0; i < 3; i++)
        {
            const color = drawn === null ? null : drawn.colors[i], specular = drawn === null ? null : drawn.specularColors[i];
            values["color" + (i + 1)] = Array.from(color ?? part["color" + (i + 1)]);
            values["specularColor" + (i + 1)] = Array.from(specular ?? part["specularColor" + (i + 1)]);
        }
        return values;
    }

    /**
     * Keeps a part's own colours for a palette edit (`customColorsKept`), so `SetCustomColors` gives them back: kept when
     * the part has them on, or kept them from an earlier palette edit; the colours stay in the part, unchanged, while its
     * palette draws. Written on the part directly: it is editor state, not one of the part's values, so the values door
     * does not carry it (`CjsAvatarPart.customColorsKept`). Nothing for a part type the definition has no part for, which
     * the edit then refuses.
     * @param {string} partTypeName The part type's name.
     * @returns {void}
     */
    _KeepCustomColors(partTypeName)
    {
        const part = this._definition.GetPart(partTypeName);
        if (part !== null) part.customColorsKept = part.customColors || part.customColorsKept;
    }

    /**
     * Checks that the catalogue holds a part type, for a door that takes one.
     * @param {string} partTypeName The part type's name.
     * @returns {void}
     * @throws {Error} For a part type the catalogue does not hold.
     */
    _CheckPartType(partTypeName)
    {
        if (!this._factory.HasPartTypeData(partTypeName)) throw new Error("Avatar controller: the catalogue holds no part type " + partTypeName);
    }

    /**
     * Sculpts morphs (`_SetPartValues`; the limits and default morphs were loaded with the archetype): the archetype's
     * part takes each weight in its sculpt (`CjsAvatarPart.sculpt`), and the doll's morph step bakes its morphs again
     * into the geometry they baked into, keeping every slot and mesh. A morph is keyed by its name in lower case, as the bake
     * keys it (`CjsAvatarBuildMorph.namedWeights`), the spelling the sculpt limits and default morphs come in
     * (`CjsAvatarDataMgr.GetSculptLimitData`, `CjsAvatarFactory.GetDefaultMorphData`) and the part's sculpt is kept in:
     * the limits files write `FatShape`, the meshes `fatShape`, and a caller either, so a caller's name is read in lower
     * case here, at the door. Each
     * weight is clamped to its morph's range (`GetSculptRangeData`): the archetype's sculpt limits where the
     * `characterSculptRestricted` setting is on and they name its morph, else minus to plus the generic's `sculptRange`. A weight equal to
     * the morph's current one (its sculpt, else the sex's default morph, else 0) changes nothing; 0 takes the morph out
     * of the sculpt, unless a default morph names it, which keeps the 0. An edit that changes nothing bakes nothing.
     *
     * Ours: several morphs in one edit (a drag moves several, the Weight control two), so the doll bakes once.
     * @param {Object<string, number>} weights Each morph's weight, by its name without the generic's
     *   `morphNameSuffix`, in any case (`fatShape`).
     * @returns {void}
     */
    SetSculpt(weights)
    {
        const archetype = this._factory.GetArchetypeName(), part = this._definition.GetPart(archetype);
        // The limits and default morphs name each morph in the bake's spelling already.
        const limits = this._GetSculptLimits(), defaults = this._GetDefaultMorphs();

        // The weights clamped and laid over the part's sculpt, as the edits a held list takes by GUID: an entry it holds
        // is deleted, and a changed or new weight added as a new entry, so the part hears its list change (an entry
        // edited in place would tell only the entry); a weight it already bakes is no edit. A new entry names its class:
        // GraphUpdater asks for `_type` when a registered class extends CjsDataFloat, as a host's may.
        const edits = [];
        for (const name in weights)
        {
            const key = name.toLowerCase(), range = this._GetSculptRange(key, limits);
            const weight = Math.fround(Math.min(range.max, Math.max(range.min, weights[name])));
            if (weight === this._GetSculptWeight(key, part.sculpt, defaults)) continue;
            const row = part.sculpt.find(entry => entry.name === key);
            if (row !== undefined) edits.push({ _guid: row.GetGuid(), _delete: true });
            if (weight !== 0 || defaults.has(key)) edits.push({ _type: "CjsDataFloat", name: key, value: weight });
        }
        if (edits.length === 0) return;

        this._SetPartValues(archetype, { sculpt: edits });
    }

    /**
     * The range a sculpt edit holds one morph's weight to (`SetSculpt`), for the panel's sliders: the archetype's sculpt
     * limits where the `characterSculptRestricted` setting is on and they name the morph; else minus to plus the
     * generic's `sculptRange`.
     * @param {string} name The morph's name, in any case.
     * @returns {{ min: number, max: number }} A new object.
     */
    GetSculptRangeData(name)
    {
        return this._GetSculptRange(name.toLowerCase(), this._GetSculptLimits());
    }

    /**
     * A morph's current weight, as a sculpt edit compares a new one with it (`SetSculpt`) and the panel shows it
     * (`GetSculptControlData`, `GetMorphListData`): its sculpt, else the sex's default morph, else 0.
     * @param {string} key The morph's name in the bake's spelling.
     * @param {Iterable<{ name: string, value: number }>} sculpt The archetype part's sculpt (`CjsAvatarPart.sculpt`).
     * @param {Map<string, number>} defaults The sex's default morphs (`_GetDefaultMorphs`).
     * @returns {number}
     */
    _GetSculptWeight(key, sculpt, defaults)
    {
        for (const row of sculpt) if (row.name === key) return row.value;
        return defaults.get(key) ?? 0;
    }

    /**
     * The sex's default morphs by name, in the bake's spelling (`CjsAvatarFactory.GetDefaultMorphData`).
     * @returns {Map<string, number>}
     */
    _GetDefaultMorphs()
    {
        return new Map(this._factory.GetDefaultMorphData(this._definition.sex).map(entry => [ entry.name, entry.value ]));
    }

    /**
     * The archetype's sculpt limits by morph name, in the bake's spelling (`GetSculptLimitData`).
     * @returns {Map<string, { name: string, min: number, max: number }>}
     */
    _GetSculptLimits()
    {
        return new Map(this._factory.GetSculptLimitData(this._definition).map(limit => [ limit.name, limit ]));
    }

    /**
     * One morph's sculpt range (`GetSculptRangeData`).
     * @param {string} key The morph's name in the bake's spelling.
     * @param {Map<string, { name: string, min: number, max: number }>} limits The archetype's sculpt limits.
     * @returns {{ min: number, max: number }}
     */
    _GetSculptRange(key, limits)
    {
        const limit = CjsAvatarController.characterSculptRestricted ? limits.get(key) : undefined;
        if (limit !== undefined) return { min: limit.min, max: limit.max };
        const range = this._factory.GetSculptRangeData();
        return { min: -range, max: range };
    }

    /**
     * The weights a sculpt drag gives a location's morphs, for the caller to pass to `SetSculpt`; it writes nothing.
     * Each of the generic's drag axes (`CjsAvatarFactory.GetSculptDragData`) that the location has a morph for, in
     * either of its directions, starts at its direction's weight at the press less its negative direction's, and adds the
     * pixels dragged right and down, each times the axis's `drag`, times the drag scale; an axis the location alone has
     * morphs for takes its `oneModeDrag` instead. Above 0 the value is its direction's morph weight and its negative
     * direction's is 0, below 0 the negative direction's morph takes its size, as a sculpt control splits its value
     * (`SetSculptControl`); each weight is then held to its morph's range (`GetSculptRangeData`), as `SetSculpt` holds
     * it, so it is the weight the edit keeps.
     *
     * Ours: its axes, one-mode rule and scale are data, with `SetSculpt`'s range.
     * Carbon has no sculpting code; the client's creator is Python.
     * @param {Object<string, string>} morphs The location's morph for each drag direction, "" for none
     *   (`GetSculptMorphData`, `PickSculptZone`).
     * @param {Object<string, number>} weights Each of those morphs' weight at the press, by name (`PickSculptZone`).
     * @param {number} dx Canvas pixels dragged right since the press.
     * @param {number} dy Canvas pixels dragged down since the press.
     * @returns {Object<string, number>} Each of the location's morphs, by name, and its weight. A new object.
     */
    GetSculptDragWeightData(morphs, weights, dx, dy)
    {
        const { scale, axes } = this._factory.GetSculptDragData(), limits = this._GetSculptLimits();
        const held = (key, value) =>
        {
            const range = this._GetSculptRange(key, limits);
            return Math.min(range.max, Math.max(range.min, value));
        };

        // The axes the location has a morph for; one alone takes its one-mode drag.
        const moved = axes.filter(axis => morphs[axis.direction] !== "" || morphs[axis.negativeDirection] !== "");
        const out = {};
        for (const axis of moved)
        {
            const positive = morphs[axis.direction], negative = morphs[axis.negativeDirection];
            const drag = moved.length === 1 ? axis.oneModeDrag : axis.drag;
            const start = (positive === "" ? 0 : weights[positive]) - (negative === "" ? 0 : weights[negative]);
            const value = start + (drag[0] * dx + drag[1] * dy) * scale;
            if (positive !== "") out[positive] = held(positive, Math.max(0, value));
            if (negative !== "") out[negative] = held(negative, Math.max(0, -value));
        }
        return out;
    }

    /**
     * Sets a whole-body sculpt control (`GetSculptControlData`): a control with a negative morph gives its morph the
     * value above 0 and its negative morph the value's size below 0, each other 0; one without gives its morph the
     * value. One sculpt edit (`SetSculpt`), each weight held to its morph's range.
     *
     * Ours: the controls' split is data.
     * @param {string} name The control's name (`weight`, `muscularity`).
     * @param {number} value The control's value.
     * @returns {void}
     * @throws {Error} For a control the generic does not name.
     */
    SetSculptControl(name, value)
    {
        const control = this._factory.GetSculptControlData(this._definition, this._avatar.GetFrontDoll()).find(row => row.name === name);
        if (control === undefined) throw new Error("Avatar edit: no sculpt control " + name);
        if (control.negativeMorph === "") this.SetSculpt({ [control.morph]: value });
        else this.SetSculpt({ [control.morph]: Math.max(0, value), [control.negativeMorph]: Math.max(0, -value) });
    }

    /**
     * The whole-body sculpt controls the doll's body offers (`CjsAvatarFactory.GetSculptControlData`), each with
     * its title, its value (its morph's weight less its negative morph's, each its current weight, `_GetSculptWeight`)
     * and its range (its morph's greatest weight; below 0, its negative morph's greatest weight negated, else its
     * morph's least), for the panel's Shape step.
     * @returns {CjsAvatarSculptControlEntry[]}
     */
    GetSculptControlData()
    {
        const part = this._definition.GetPart(this._factory.GetArchetypeName()), limits = this._GetSculptLimits(), defaults = this._GetDefaultMorphs();
        const weight = key => key === "" ? 0 : this._GetSculptWeight(key, part.sculpt, defaults);

        return this._factory.GetSculptControlData(this._definition, this._avatar.GetFrontDoll()).map(control =>
        {
            const range = this._GetSculptRange(control.morph, limits);
            const min = control.negativeMorph === "" ? range.min : -this._GetSculptRange(control.negativeMorph, limits).max;
            return { ...control, value: weight(control.morph) - weight(control.negativeMorph), min, max: range.max };
        });
    }

    /**
     * Sets values on one part through the attribute set, which flags it (`CjsAvatarPart.OnModified`), then updates the
     * doll for the parts flagged (`_UpdateChangedParts`): the edits whose records are loaded already (a colour, a
     * weight, the strength, the sculpt), so the update runs now. One that builds no slot (a colour or sculpt edit) is in
     * at once; one that builds a slot draws once it is good (`CjsAvatar.SetLOD`).
     * @param {string} partTypeName The part type's name.
     * @param {Object<string, *>} values The part's values to set.
     * @returns {void}
     * @throws {Error} For a part type the definition has no part for.
     */
    _SetPartValues(partTypeName, values)
    {
        const part = this._definition.GetPart(partTypeName);
        if (part === null) throw new Error("Avatar edit: the definition has no " + partTypeName + " part");
        part.SetValues(values);
        this._UpdateChangedParts();
    }

    /**
     * Updates the shown doll for what the parts' flags say, once the definition's bit is set: a part that needs a
     * rebuild (`CjsAvatarPart.IsDirty`) has the avatar factory update the doll for every part flagged (`_UpdateDoll`);
     * parts whose values alone changed (`CjsAvatarPart.IsValuesDirty`: a colour, a weight) have it write the values into
     * the doll's composition (`CjsAvatarFactory.UpdateValues`), which runs no rule and rebuilds nothing. Then the flags
     * are cleared. With the bit clear nothing changed, and nothing runs. The bit is cleared before the work: a pass that
     * throws is not run again, each frame (`Update`), until an edit sets the bit, and the parts keep their flags, so that
     * edit reads them again.
     *
     * Ours: the definition's bit read as a container reads its own before it rebuilds
     * (`Tr2Sprite2dContainer.cpp:166, 186`), the parts' two flags deciding the work, as `Tr2Material` marks its constants
     * (`MarkConstantBuffersDirty`, `Tr2Material.cpp:336-362`) apart from what it binds (`ResourceChanged`, `:321-334`).
     * The container clears its bit after the work, only once it has captured (`:186`, `:202`), so a capture that fails
     * is tried again next frame; it fails by a return value, and nothing there throws. A pass of ours that throws would
     * throw every frame and stop the avatar's later updateables with it, so the bit is cleared first.
     * @returns {void}
     */
    _UpdateChangedParts()
    {
        const definition = this._definition;
        if (!definition.IsDirty()) return;
        definition.ClearDirty();

        for (const name of definition.GetPartTypeNames())
        {
            if (!definition.GetPart(name).IsDirty()) continue;
            this._UpdateDoll();
            return;
        }

        this._factory.UpdateValues(definition, this._avatar.GetFrontDoll(), this._GetChangedParts(), this._avatar.sceneInputs);
        this._ClearChangedParts();
    }

    /**
     * The part types whose parts changed since the last build or update, read from each part's flags: a rebuild, or
     * values alone (an update reads both again). A part starts flagged, so the first build sees every part.
     * @returns {string[]}
     */
    _GetChangedParts()
    {
        const definition = this._definition, changed = [];
        for (const name of definition.GetPartTypeNames())
        {
            const part = definition.GetPart(name);
            if (part.IsDirty() || part.IsValuesDirty()) changed.push(name);
        }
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
     * The sculpt zones and each region's highlight pattern for the definition's sex, for sculpt picking, asked of the
     * avatar factory (`CjsAvatarDataMgr.GetSculptData`).
     * @returns {{ regions: Array<{ name: string, zoneMap: string, pattern: string,
     *   zones: Array<{ value: number, location: string }> }> }}
     */
    GetSculptData()
    {
        return this._factory.GetSculptData(this._definition.sex);
    }

    /**
     * Has the avatar factory read each sculpt region's zone map (`CjsAvatarFactory.LoadSculptZoneData`): call it as
     * sculpting is switched on, before `GetSculptZoneData`.
     * @adapted the catalogue reads through resMan, which answers a promise in the browser.
     * @returns {Promise<boolean>} Whether every region's zone map is read.
     */
    async LoadSculptZoneData()
    {
        return this._factory.LoadSculptZoneData();
    }

    /**
     * The sculpt zone at a texture coordinate a sculpt pick hit in a region, asked of the avatar factory
     * (`CjsAvatarFactory.GetSculptZoneData`).
     * @param {string} region The region's name (`head`, `body`).
     * @param {number} u The texture coordinate across.
     * @param {number} v The texture coordinate down.
     * @returns {?{ value: number, location: string }} A new object, or null where the texel is no zone's.
     */
    GetSculptZoneData(region, u, v)
    {
        return this._factory.GetSculptZoneData(region, u, v);
    }

    /**
     * A sculpt location's morph for each drag direction, as the doll's body carries it, asked of the avatar
     * factory (`CjsAvatarFactory.GetSculptMorphData`): each a key `SetSculpt` takes, or "" for none.
     * @param {string} location The sculpt location (`GetSculptZoneData`).
     * @returns {Object<string, string>} Each direction's morph, by direction.
     */
    GetSculptMorphData(location)
    {
        return this._factory.GetSculptMorphData(this._definition, this._avatar.GetFrontDoll(), location);
    }

    /**
     * The sculpt zone under a pixel of the shown avatar, for sculpt picking: what a press there sculpts. It picks the
     * scene at the pixel once over every sculpt region (`GetSculptData`) and once over each region alone, each render
     * between `BeginSculptPick` and `EndSculptPick` (`CjsAvatarSculptPick`), all asked for before any read back is
     * awaited: a pick renders before it first yields, so nothing else draws what `BeginSculptPick` set. The region
     * whose own pick hits the avatar at the same point as the pick over every region is the one pressed: identical draws
     * give identical positions, so the points are compared without tolerance, which could take a region just in front at
     * a seam. Its zone at the hit's texture coordinate (`GetSculptZoneData`) names the location, and the doll's body
     * its morphs (`GetSculptMorphData`), each with its weight now (the one a sculpt edit compares with, as
     * `GetMorphListData` gives it), the start a drag passes to `GetSculptDragWeightData`.
     *
     * Ours: Carbon has no sculpting code, and its area pick cannot
     * name a skinned area (`CjsAvatarSculptPick`).
     * @adapted the scene's pick reads back from the device, which answers a promise in the browser.
     * @param {Tr2InteriorScene} scene The scene the avatar is in.
     * @param {number} x Pixel column in the viewport.
     * @param {number} y Pixel row in the viewport.
     * @param {TriProjection} projection The camera projection.
     * @param {TriView} view The camera view.
     * @param {TriViewport} viewport The viewport the pixel is in.
     * @returns {Promise<?CjsAvatarSculptZoneEntry>} A new object; null where the pixel misses the avatar's sculpt
     *   regions, the texel is no zone's, or the body carries none of the location's morphs.
     */
    async PickSculptZone(scene, x, y, projection, view, viewport)
    {
        const { PICK_OBJECT, PICK_POSITION, PICK_UV } = ITr2PickableScene.PickComponent;
        const avatar = this._avatar, regions = this.GetSculptData().regions.map(region => region.name);
        const submit = region =>
        {
            this.BeginSculptPick(region);
            try
            {
                return scene.Pick(x, y, projection, view, viewport, PICK_OBJECT | PICK_POSITION | PICK_UV);
            }
            finally
            {
                this.EndSculptPick();
            }
        };
        const [ picked, ...alone ] = await Promise.all([ submit(""), ...regions.map(submit) ]);
        const position = picked.get(PICK_POSITION), uv = picked.get(PICK_UV);
        if (picked.get(PICK_OBJECT) !== avatar || position === null) return null;

        const same = result =>
        {
            const point = result.get(PICK_POSITION);
            return result.get(PICK_OBJECT) === avatar && point !== null && point[0] === position[0] && point[1] === position[1] && point[2] === position[2];
        };
        const index = alone.findIndex(same);
        if (index < 0) return null;
        const region = regions[index], zone = this.GetSculptZoneData(region, uv[0], uv[1]);
        if (zone === null) return null;

        const morphs = this.GetSculptMorphData(zone.location), names = Object.values(morphs).filter(name => name !== "");
        if (names.length === 0) return null;
        const part = this._definition.GetPart(this._factory.GetArchetypeName()), defaults = this._GetDefaultMorphs();
        const weights = {};
        for (const name of names) weights[name] = this._GetSculptWeight(name, part.sculpt, defaults);
        return { region, zone: zone.value, location: zone.location, position: Array.from(position), uv: Array.from(uv), morphs, weights };
    }

    /**
     * Shows one sculpt zone of a region on the shown doll, pressed at a point (`CjsAvatar.ShowSculptZone`). A part edit's
     * swap and a colour edit hide it; a sculpt edit keeps it.
     * @param {string} region The region's name (`head`, `body`).
     * @param {number} zone The zone's value (`GetSculptZoneData`).
     * @param {ArrayLike<number>} position The pressed point, in world space.
     * @returns {boolean} False, and nothing shown, while the highlight's effect is not good.
     */
    ShowSculptZone(region, zone, position)
    {
        return this._avatar.ShowSculptZone(region, zone, position);
    }

    /**
     * Hides the sculpt zone shown, if any (`CjsAvatar.HideSculptZone`).
     * @returns {void}
     */
    HideSculptZone()
    {
        this._avatar.HideSculptZone();
    }

    /**
     * Sets what a sculpt pick of the shown doll draws (`CjsAvatarFactory.BeginSculptPick`): `PickSculptZone` calls it
     * just before it renders a pick, and `EndSculptPick` just after, in a `finally`.
     * @param {string} region The one region to show (`head`, `body`), or "" for every region.
     * @returns {void}
     */
    BeginSculptPick(region)
    {
        this._factory.BeginSculptPick(this._definition, this._avatar.GetFrontDoll(), region);
    }

    /**
     * Puts back what `BeginSculptPick` set (`CjsAvatarFactory.EndSculptPick`).
     * @returns {void}
     */
    EndSculptPick()
    {
        this._factory.EndSculptPick();
    }

    /**
     * Has the avatar factory load what the panel lists for one part type's options, for the definition's sex
     * (`CjsAvatarFactory.LoadOptionData`): call it as a section opens, before its list doors.
     * @adapted the catalogue loads through resMan, which answers a promise in the browser.
     * @param {string} partTypeName The part type's name.
     * @returns {Promise<boolean>} Whether every record loaded.
     */
    async LoadOptionData(partTypeName)
    {
        return this._factory.LoadOptionData(this._definition.sex, partTypeName);
    }

    /**
     * The options a part type offers the definition's sex, for the panel's option dropdown, asked of the avatar factory
     * (`CjsAvatarDataMgr.ListOptionNames`); loaded by `LoadOptionData`. Each is a value `SetOption` takes.
     * @param {string} partTypeName The part type's name.
     * @returns {string[]}
     */
    ListOptionNames(partTypeName)
    {
        return this._factory.ListOptionNames(this._definition.sex, partTypeName);
    }

    /**
     * The options a part type offers the definition's sex, each its name (a value `SetOption` takes, as
     * `ListOptionNames` lists them) and its label, for the panel's option dropdown, asked of the avatar factory
     * (`CjsAvatarDataMgr.GetOptionListData`); loaded by `LoadOptionData`.
     * @param {string} partTypeName The part type's name.
     * @returns {CjsAvatarListEntry[]} New objects.
     * @throws {Error} With no avatar loaded (`Load`, `LoadDefault`), or for a part type the catalogue does not hold.
     */
    GetOptionListData(partTypeName)
    {
        this._CheckPartType(partTypeName);
        return this._factory.GetOptionListData(this._GetLoadedDefinition().sex, partTypeName);
    }

    /**
     * The palettes the panel's palette dropdown offers for one option, labelled, asked of the avatar factory
     * (`CjsAvatarDataMgr.GetPaletteListData`); loaded by `LoadOptionData`. An entry stands for each of its `paths`: the
     * panel shows a part's palette as the entry whose `paths` hold it.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {Array<{ path: string, label: string, paths: string[] }>}
     */
    GetPaletteListData(partTypeName, option)
    {
        return this._factory.GetPaletteListData(this._definition.sex, partTypeName, option);
    }

    /**
     * The secondary palettes the panel offers for one option, labelled, asked of the avatar factory
     * (`CjsAvatarDataMgr.GetSecondaryPaletteListData`); loaded by `LoadOptionData`.
     * @param {string} partTypeName The part type's name.
     * @param {string} option The option's name.
     * @returns {Array<{ path: string, label: string, paths: string[] }>}
     */
    GetSecondaryPaletteListData(partTypeName, option)
    {
        return this._factory.GetSecondaryPaletteListData(this._definition.sex, partTypeName, option);
    }

    /**
     * One part's colours and specular colours as its layers draw them, for the panel's colour fields and the start of a
     * custom colour edit, asked of the avatar factory (`CjsAvatarFactory.GetPartColorData`).
     * @param {string} partTypeName The part type's name.
     * @returns {?{ colors: Array<?Float32Array>, specularColors: Array<?Float32Array> }}
     */
    GetPartColorData(partTypeName)
    {
        return this._factory.GetPartColorData(this._definition, partTypeName);
    }

    /**
     * The palette one part draws, by its part type's rule, for the panel's palette dropdown, asked of the avatar factory
     * (`CjsAvatarFactory.GetDrawnPalette`): the panel shows the menu entry whose `paths` hold it (`GetPaletteListData`),
     * the neutral entry only when it is "". A part that holds only a recipe's colour variation draws a named palette
     * though its own `palette` is "".
     * @param {string} partTypeName The part type's name.
     * @returns {string} The palette's `res:` path, or "" for none.
     */
    GetDrawnPalette(partTypeName)
    {
        return this._factory.GetDrawnPalette(this._definition, partTypeName);
    }

    /**
     * The doll's sculpt morphs of one group, or its fitting morphs, for the panel's Morphs section, asked of the
     * avatar factory (`CjsAvatarFactory.ListMorphNames`): names in the bake's spelling, each a key `SetSculpt` takes.
     * @param {string} group The group's name (`CjsAvatarDataGeneric.sculptGroups`, `sculptFittingGroup`).
     * @returns {string[]}
     */
    ListMorphNames(group)
    {
        return this._factory.ListMorphNames(this._definition, this._avatar.GetFrontDoll(), group);
    }

    /**
     * The groups the panel's Morphs section lists the morphs in, in order, each its name (a group `ListMorphNames` and
     * `GetMorphListData` take) and its title, asked of the avatar factory (`CjsAvatarFactory.GetSculptGroupData`): the
     * sculpt groups, then the fitting group.
     * @returns {CjsAvatarSculptGroupData[]} New objects.
     */
    GetSculptGroupData()
    {
        return this._factory.GetSculptGroupData();
    }

    /**
     * The doll's morphs of one group (`ListMorphNames`), for the panel's Morphs sliders, each its name in the
     * bake's spelling (a key `SetSculpt` takes), its label (`CjsAvatarFactory.GetMorphListData`), its current weight
     * (`_GetSculptWeight`, the weight a sculpt edit compares with) and its range (`GetSculptRangeData`).
     * @param {string} group The group's name (`GetSculptGroupData`).
     * @returns {CjsAvatarMorphListEntry[]} New objects.
     * @throws {Error} With no avatar loaded (`Load`, `LoadDefault`), or for a group `GetSculptGroupData` does not list.
     */
    GetMorphListData(group)
    {
        const definition = this._GetLoadedDefinition();
        this._GetLoadedAvatar();
        if (!this._factory.GetSculptGroupData().some(entry => entry.name === group)) throw new Error("Avatar controller: no sculpt group " + group);

        const part = definition.GetPart(this._factory.GetArchetypeName()), limits = this._GetSculptLimits(), defaults = this._GetDefaultMorphs();
        const morphs = this._factory.GetMorphListData(definition, this._avatar.GetFrontDoll(), group);
        return morphs.map(morph =>
        {
            const range = this._GetSculptRange(morph.name, limits), weight = this._GetSculptWeight(morph.name, part.sculpt, defaults);
            return { name: morph.name, label: morph.label, weight, min: range.min, max: range.max };
        });
    }

    /**
     * The fitting weights the doll's worn items give, for the fitting sliders, asked of the avatar factory
     * (`CjsAvatarFactory.GetFittingWeightData`).
     * @returns {Array<{ name: string, weight: number }>}
     */
    GetFittingWeightData()
    {
        return this._factory.GetFittingWeightData(this._avatar.GetFrontDoll());
    }

    /**
     * The sexes the catalogue holds, for the panel's sex field, asked of the avatar factory (`ListSexNames`). Another
     * sex is a new avatar (`LoadDefault`).
     * @returns {string[]}
     */
    ListSexNames()
    {
        return this._factory.ListSexNames();
    }

    /**
     * The sexes the catalogue holds, each its name (a sex `LoadDefault` takes) and its label, for the panel's sex field,
     * asked of the avatar factory (`CjsAvatarFactory.GetSexListData`). Needs no avatar.
     * @returns {CjsAvatarListEntry[]} New objects.
     */
    GetSexListData()
    {
        return this._factory.GetSexListData();
    }

    /**
     * The shipped recipes for the definition's sex, each its `res:` path (`name`, which `Load` takes) and its label, for
     * the panel's recipe list, asked of the avatar factory (`CjsAvatarFactory.GetRecipeListData`).
     * @adapted the recipes are read through resMan, which answers a promise in the browser.
     * @returns {Promise<CjsAvatarListEntry[]>} New objects.
     * @throws {Error} With no avatar loaded (`Load`, `LoadDefault`).
     */
    async GetRecipeListData()
    {
        return this._factory.GetRecipeListData(this._GetLoadedDefinition().sex);
    }

    /**
     * The shipped recipes for the definition's sex, for the panel's recipe list, asked of the avatar factory
     * (`CjsAvatarFactory.ListRecipeNames`). One loads as a new avatar (`Load`).
     * @adapted the recipes are read through resMan, which answers a promise in the browser.
     * @returns {Promise<string[]>}
     */
    async ListRecipeNames()
    {
        return this._factory.ListRecipeNames(this._definition.sex);
    }

    /**
     * The range the panel offers each part value in (`weight`, `strength`) and an animation layer's weight
     * (`layerWeight`, `SetParameterObjectValue`), asked of the avatar factory
     * (`CjsAvatarFactory.GetValueRangeData`).
     * @returns {Array<{ name: string, min: number, max: number, step: number }>}
     */
    GetValueRangeData()
    {
        return this._factory.GetValueRangeData();
    }

    /**
     * The panel's sections for the definition, one per part type, asked of the avatar factory
     * (`CjsAvatarFactory.GetSectionData`): each its title for the definition's sex, whether it is offered for that sex
     * and the fields it shows, each its name (a `CjsAvatarPart` member, or `sex`), label and colour area
     * (`color1`-`color3` set areas 1 to 3; the panel shows one while `GetOptionColorAreaData` lists its area), so the
     * panel draws them and decides nothing. A palette or colour field shows only in a section whose `colors` switch is
     * on. A field with choices counts the choices loaded: until a part type's options are loaded (`LoadOptionData`), its
     * section counts only the items the definition's records loaded, so its Item field may show only once they are. Where the panel lists them is `GetSectionMapData`.
     * @returns {CjsAvatarSectionData[]} New objects.
     * @throws {Error} With no avatar loaded (`Load`, `LoadDefault`).
     */
    GetSectionData()
    {
        return this._factory.GetSectionData(this._GetLoadedDefinition());
    }

    /**
     * Where the panel lists the definition's sections, in the creator's order, asked of the avatar factory
     * (`CjsAvatarFactory.GetSectionMapData`): headings, each its name, its title for the definition's sex and its
     * contents, nested to any depth, and rows, each one section as `GetSectionData` gives it, every section once. The
     * panel draws the headings and rows as given and decides nothing.
     * @returns {CjsAvatarSectionNodeData[]} New objects.
     * @throws {Error} With no avatar loaded (`Load`, `LoadDefault`).
     */
    GetSectionMapData()
    {
        return this._factory.GetSectionMapData(this._GetLoadedDefinition());
    }

    /**
     * The avatar's animation layers, for the panel's animation section, asked of the avatar factory
     * (`CjsAvatarFactory.GetAnimationListData`): each layer's name (`layer`, "" for the base), its title, the catalogue
     * row it came from (`group`: the layers of one `blends` row, the mouth's visemes, share it; "" for a row that is one
     * layer), its default clip
     * (`clip`), the parameters node and parameter its weight is (`parameters`, `amount`; "" for none), which
     * `SetParameterObjectValue` and `GetParameterObjectValue` take, its default weight (`weight`, the graph's; a reset
     * sets it back), its class (`layerClass`), and its clip choices, each its name and label, which
     * `SetAnimationLayerClip` takes; the panel sets weights and pauses through this controller.
     * @returns {CjsAvatarAnimationListEntry[]} New objects.
     * @throws {Error} With no avatar loaded (`Load`, `LoadDefault`).
     */
    GetAnimationListData()
    {
        return this._factory.GetAnimationListData(this._GetLoadedDefinition().sex);
    }

    /**
     * Reads the avatar's live selected layer clip, rather than the catalogue's initial choice.
     * Ours: UI restoration of an idle/fidget pick; movement state is read separately.
     * @param {string} [layerName=""] The layer name, empty for the base layer.
     * @returns {string} The selected clip name.
     */
    GetAnimationLayerClip(layerName = "")
    {
        return this._GetLoadedAvatar().GetAnimationLayerClip(layerName);
    }

    /**
     * Plays another of a layer's clip choices, by the names `GetAnimationListData` lists (`""` and `female_walk`):
     * the avatar factory loads the clip's file (`CjsAvatarFactory.LoadAnimationClip`), then the avatar plays it on the
     * layer (`CjsAvatar.SetAnimationLayerClip`). A clip that does not load is logged and the layer plays on as before.
     * The clip plays as authored, its root motion included: Carbon's layer samples every track it has
     * (`Tr2GrannyAnimationLayer.cpp:663-680`) and moves no model. A base-layer clip (layer "", Carbon's unnamed layer)
     * replaces the whole pose, so the pick first fires the movement's clip event on the avatar's controllers
     * (`CjsAvatar.HandleControllerEvent`), whose handler fades from the pose drawn into the clip
     * (`CjsAvatarBuildMovement`); a character with no movement takes the clip without a fade. A base-layer pick made
     * while the movement plays a transition clip held until it ends waits for it: the pick is kept in the movement
     * controller's clip variable, in place of any request waiting, and plays as the next loop starts
     * (`_PlayWaitingClip`). A later pick or request made during the same hold replaces it. The fade runs on the
     * avatar's animation time, so a pick while the animation is paused keeps showing the pose drawn, and fades into the
     * clip once it plays again.
     * @param {string} layerName The layer's name.
     * @param {string} clipName The clip's name.
     * @returns {Promise<boolean>} Whether the clip is taken: it plays now, or after the transition clip holding, unless
     *   a later pick or request replaces it; false for a clip that does not load.
     * @throws {Error} With no avatar loaded, or for a layer or clip the avatar does not have.
     */
    async SetAnimationLayerClip(layerName, clipName)
    {
        const avatar = this._GetLoadedAvatar(), definition = this._GetLoadedDefinition();
        if (!await this._factory.LoadAnimationClip(definition, layerName, clipName)) return false;

        const movement = layerName === "" ? this._factory.GetMovementData(definition.sex) : null;
        if (movement !== null && this._IsMovementHeld(avatar, movement))
        {
            const clips = this._factory.GetAnimationListData(definition.sex).find(row => row.layer === "").clips;
            CjsAvatarController._requestMovement(avatar, movement, 0, clips.findIndex(clip => clip.name === clipName) + 1, 0);
            return true;
        }

        if (movement !== null) avatar.HandleControllerEvent(movement.clipEvent);
        avatar.SetAnimationLayerClip(layerName, clipName);
        return true;
    }

    /**
     * Requests a movement state of the avatar, as the movement states file names them (`FORWARD` walks, `IDLE`
     * stops) or an emote of the catalogue (`EMOTE` plays its clip once and hands back),
     * turned by `turn`, which chooses the transition (a 180 turns about before walking): sets the turn, the
     * state and the request on the avatar's controllers (`CjsAvatar.SetControllerVariable`), whose movement controller
     * takes it at its next update (`CjsAvatarBuildMovement`). While the movement plays a transition clip that holds
     * until it ends (`Tr2SyncToAnimation`), the request waits in the variables, as any variable set on Carbon's state
     * machine does: the state held reads the variables only to find where it hands over to, and the loop it hands over
     * to takes the request as it starts (`Tr2StateMachineState.cpp:190-203`, `Tr2StateMachine.cpp:145-149`). So the
     * last request made during the hold is the one taken, and it replaces a pick or sequence waiting. A request for the
     * state held changes nothing. The first request or sequence keeps where the avatar stands as its home
     * (`CjsAvatar.movementHome`).
     * @param {string} state The state's name.
     * @param {number} [turn=0] The turn, in degrees, 0 to 360.
     * @returns {boolean} True: the request is taken, now or after the transition clip holding, unless a later request
     *   replaces it.
     * @throws {Error} With no avatar loaded, a sex with no movement, or a state its character cannot be in.
     */
    SetMovementState(state, turn = 0)
    {
        const avatar = this._GetLoadedAvatar(), data = this._GetMovementData(), value = data.states.findIndex(row => row.name === state);
        if (value < 0) throw new Error("Avatar movement: the character cannot be in " + state);
        CjsAvatarController._keepMovementHome(avatar);

        avatar.SetControllerVariable(data.variables.turn, turn);
        avatar.SetControllerVariable(data.variables.state, value);
        CjsAvatarController._requestMovement(avatar, data, 1, 0, 0);
        return true;
    }

    /**
     * Plays a named movement sequence of the avatar, the catalogue's `movementSequences`: stops any other, puts a
     * sequence that starts at home at the avatar's home moved and turned by its start offset (`CjsAvatarActionCarry`),
     * and starts its timeline (`Tr2TimelineController::Start`), whose steps request their states at their times. Asked
     * for while the movement plays a transition clip that holds until it ends, the other sequences stop and this one
     * waits in the movement controller's sequence variable, in place of any request or pick waiting, and starts as the
     * next loop starts (`_startWaitingSequence`); a later request made during the same hold replaces it.
     * @param {string} name The sequence's name, as `GetMovementListData` lists it.
     * @returns {boolean} True: the sequence is taken, now or after the transition clip holding, unless a later request
     *   replaces it.
     * @throws {Error} With no avatar loaded, a sex with no movement, or a sequence it does not have.
     */
    PlayMovementSequence(name)
    {
        const avatar = this._GetLoadedAvatar(), data = this._GetMovementData(), index = data.sequences.findIndex(row => row.name === name);
        if (index < 0) throw new Error("Avatar movement: no sequence " + name);
        CjsAvatarController._keepMovementHome(avatar);
        for (const other of data.sequences) avatar.controllers.find(controller => controller.name === other.name).Stop();

        if (this._IsMovementHeld(avatar, data)) CjsAvatarController._requestMovement(avatar, data, 0, 0, index + 1);
        else CjsAvatarController._startMovementSequence(avatar, data.sequences[index]);
        return true;
    }

    /**
     * Starts a movement sequence's timeline; a sequence that starts at home is first put at the avatar's home, moved and
     * turned by its start offset (`CjsAvatarActionCarry`).
     * @param {import("./CjsAvatar.js").CjsAvatar} avatar The avatar.
     * @param {import("./data/CjsAvatarDataMgr.js").CjsAvatarMovementSequence} sequence The sequence.
     * @returns {void}
     */
    static _startMovementSequence(avatar, sequence)
    {
        if (sequence.startsAtHome)
        {
            const home = avatar.movementHome;
            CjsAvatarActionCarry.place(avatar, home[0], home[1], home[2]);
            CjsAvatarActionCarry.move(avatar, sequence.offset[0], sequence.offset[1], sequence.offsetYaw);
        }
        avatar.controllers.find(controller => controller.name === sequence.name).Start();
    }

    /**
     * Sets the movement's one request in its controller's variables, in place of any request waiting for a transition
     * clip that holds: the request trigger, a base-layer clip (its place among the base layer's choices plus one) or a
     * sequence (its place plus one), each 0 for none. The state machine takes the trigger at its next update, or the
     * loop the held transition hands over to takes it as it starts; that loop also starts the sequence
     * (`_startWaitingSequence`) or plays the clip (`_PlayWaitingClip`).
     *
     * Ours: only one request waits. A ship's stance has one variable, so its newest value is the only request; the
     * movement's request is three variables, so each door writes all three and the last door called is the one taken.
     * @param {import("./CjsAvatar.js").CjsAvatar} avatar The avatar.
     * @param {import("./data/CjsAvatarDataMgr.js").CjsAvatarMovementData} data Its movement.
     * @param {number} request The request trigger.
     * @param {number} clip The clip's place plus one.
     * @param {number} sequence The sequence's place plus one.
     * @returns {void}
     */
    static _requestMovement(avatar, data, request, clip, sequence)
    {
        avatar.SetControllerVariable(data.variables.request, request);
        avatar.SetControllerVariable(data.variables.clip, clip);
        avatar.SetControllerVariable(data.variables.sequence, sequence);
    }

    /**
     * The movement's sequence callback (`sequenceCallback`, the first action of each loop, registered in `_Build`):
     * as a loop starts, starts the sequence that waited for a transition clip (`_requestMovement`) and clears it. It
     * runs before the loop's fade keeps the avatar's place, so a sequence that starts at home cuts there.
     * @param {import("./CjsAvatar.js").CjsAvatar} avatar The avatar.
     * @param {import("./data/CjsAvatarDataMgr.js").CjsAvatarMovementData} data Its movement.
     * @returns {void}
     */
    static _startWaitingSequence(avatar, data)
    {
        const controller = avatar.controllers.find(value => value.name === data.name), sequence = controller.GetFloatVariableByName(data.variables.sequence);
        if (sequence === 0) return;
        controller.SetVariable(data.variables.sequence, 0);
        CjsAvatarController._startMovementSequence(avatar, data.sequences[sequence - 1]);
    }

    /**
     * The movement's clip callback (`clipCallback`, the last action of each loop, after its play, registered in
     * `_Build`): as a loop starts, plays the base-layer clip that waited for a transition clip (`_requestMovement`) in
     * place of the loop's, and clears it. The clip fades in as a pick made outside a hold does.
     * @param {import("./CjsAvatar.js").CjsAvatar} avatar The avatar.
     * @param {string} sex Its sex, among whose base-layer clip choices the clip's place is.
     * @param {import("./data/CjsAvatarDataMgr.js").CjsAvatarMovementData} data Its movement.
     * @returns {void}
     */
    _PlayWaitingClip(avatar, sex, data)
    {
        const controller = avatar.controllers.find(value => value.name === data.name), clip = controller.GetFloatVariableByName(data.variables.clip);
        if (clip === 0) return;
        controller.SetVariable(data.variables.clip, 0);
        const clips = this._factory.GetAnimationListData(sex).find(row => row.layer === "").clips;
        avatar.HandleControllerEvent(data.clipEvent);
        avatar.SetAnimationLayerClip("", clips[clip - 1].name);
    }

    /**
     * The avatar's movement, for a panel and a host: the state playing (its state machine's loop, or the loop the
     * transition playing hands over to: an emote reads as the state it hands back to), the request waiting for a
     * transition clip that holds (`_requestMovement`; null for none, else the state, the base-layer clip or the sequence
     * it asks for, "" for the other two), the states the character can be in, the sequences it can play, and the
     * sequences a save and a load play ("" for none); null for a character with no movement (its movement states could
     * not be read).
     * @returns {{ state: string, waiting: { state: string, clip: string, sequence: string }|null, states: string[],
     *   sequences: string[], saveSequence: string, loadSequence: string }|null} New objects.
     * @throws {Error} With no avatar loaded.
     */
    GetMovementListData()
    {
        const avatar = this._GetLoadedAvatar(), sex = this._GetLoadedDefinition().sex, data = this._factory.GetMovementData(sex);
        if (data === null) return null;
        const controller = avatar.controllers.find(value => value.name === data.name), current = controller.stateMachines[0].currentState;
        const state = data.states.some(row => row.name === current.name) ? current.name : current.transitions[0].name;

        let waiting = null;
        const clip = controller.GetFloatVariableByName(data.variables.clip), sequence = controller.GetFloatVariableByName(data.variables.sequence);
        if (clip !== 0) waiting = { state: "", clip: this._factory.GetAnimationListData(sex).find(row => row.layer === "").clips[clip - 1].name, sequence: "" };
        else if (sequence !== 0) waiting = { state: "", clip: "", sequence: data.sequences[sequence - 1].name };
        else if (controller.GetFloatVariableByName(data.variables.request) === 1 && this._IsMovementHeld(avatar, data))
        {
            waiting = { state: data.states[controller.GetFloatVariableByName(data.variables.state)].name, clip: "", sequence: "" };
        }
        return {
            state,
            waiting,
            states: data.states.map(row => row.name),
            sequences: data.sequences.map(row => row.name),
            saveSequence: data.saveSequence,
            loadSequence: data.loadSequence
        };
    }

    /**
     * Keeps the avatar's place as its movement home (`CjsAvatar.movementHome`) at its first movement request.
     * @param {import("./CjsAvatar.js").CjsAvatar} avatar The avatar.
     * @returns {void}
     */
    static _keepMovementHome(avatar)
    {
        if (avatar.movementHome === null) avatar.movementHome = CjsAvatarActionCarry.readPlace(avatar, vec3.create()); // alloc: kept as the avatar's movement home
    }

    /**
     * The loaded avatar's sex's movement (`CjsAvatarFactory.GetMovementData`).
     * @returns {import("./data/CjsAvatarDataMgr.js").CjsAvatarMovementData}
     * @throws {Error} For a sex with no movement.
     */
    _GetMovementData()
    {
        const data = this._factory.GetMovementData(this._GetLoadedDefinition().sex);
        if (data === null) throw new Error("Avatar movement: the character has no movement");
        return data;
    }

    /**
     * Whether the avatar's movement holds its state until a clip ends: its state machine's current state has a
     * finalizer that does not let it transition yet (`ITr2StateMachineStateFinalizer::CanTransition`,
     * `Tr2StateMachineState.cpp:293-321`).
     * @param {import("./CjsAvatar.js").CjsAvatar} avatar The avatar.
     * @param {import("./data/CjsAvatarDataMgr.js").CjsAvatarMovementData} data Its movement.
     * @returns {boolean}
     */
    _IsMovementHeld(avatar, data)
    {
        const controller = avatar.controllers.find(value => value.name === data.name), state = controller.stateMachines[0].currentState;
        return state.finalizer !== null && !state.finalizer.CanTransition(controller);
    }

    /**
     * Sets the value of the graph parameter a layer's weight is, by its parameters node and name, as
     * `GetAnimationListData` lists them (`Controls`/`EmotionsAmount`, `Controls`/`BreathingAmount`, `Visemes`/`AA`), on
     * the avatar (`CjsAvatar.SetParameterObjectValue`). Each weight is its own: setting one leaves the others.
     * @param {string} nodeName The parameters node's name.
     * @param {string} name The parameter's name.
     * @param {number} value The value.
     * @returns {void}
     * @throws {Error} With no avatar loaded, or for a node and name no layer's weight is.
     */
    SetParameterObjectValue(nodeName, name, value)
    {
        this._GetLoadedAvatar().SetParameterObjectValue(nodeName, name, value);
    }

    /**
     * The value of the graph parameter a layer's weight is, by its parameters node and name, on the avatar
     * (`CjsAvatar.GetParameterObjectValue`), for the panel's amounts.
     * @param {string} nodeName The parameters node's name.
     * @param {string} name The parameter's name.
     * @returns {number}
     * @throws {Error} With no avatar loaded, or for a node and name no layer's weight is.
     */
    GetParameterObjectValue(nodeName, name)
    {
        return this._GetLoadedAvatar().GetParameterObjectValue(nodeName, name);
    }

    /**
     * Pauses or resumes the avatar's animation, its movement with it: the avatar holds its animation time and hands the
     * toggle to its updater, Carbon's door (`Tr2GrannyAnimation::TogglePauseAnimations`, `Tr2GrannyAnimation.cpp:2029-2046`),
     * and to its timelines (`CjsAvatar.TogglePauseAnimations`).
     * @param {boolean} pause Whether to pause.
     * @returns {void}
     * @throws {Error} With no avatar loaded.
     */
    TogglePauseAnimations(pause)
    {
        this._GetLoadedAvatar().TogglePauseAnimations(pause);
    }

    /**
     * The avatar's debug modes for a debug menu, each its name, which `SetDebugMode` takes, its label and its value,
     * asked of the avatar factory (`CjsAvatarFactory.GetDebugModeListData`). Needs no avatar.
     * @returns {Array<{ name: string, label: string, value: number }>} New objects.
     */
    GetDebugModeListData()
    {
        return this._factory.GetDebugModeListData();
    }

    /**
     * The name of the debug mode `SetDebugMode` chose (`GetDebugModeListData`), for a debug menu's value: the mode whose
     * value is the controller's; `DEBUG_NONE`'s until one is chosen.
     * @returns {string}
     * @throws {Error} For a mode value the catalogue does not list.
     */
    GetDebugMode()
    {
        const mode = this._factory.GetDebugModeListData().find(entry => entry.value === this._debugMode);
        if (mode === undefined) throw new Error("Avatar controller: the catalogue lists no debug mode of value " + this._debugMode);
        return mode.name;
    }

    /**
     * Draws the avatar in a debug mode by its name (`GetDebugModeListData`): its `debugMode` takes the mode's value, and
     * so does each avatar the controller builds after (a sex switch). Nothing is built: the doll binds its areas' own
     * effects to flat maps from the next frame, and puts back what they bound when the mode is off again
     * (`CjsAvatarDoll.SetDebugMode`). With no avatar loaded the mode waits for the first.
     * @param {string} name The mode's name.
     * @returns {void}
     * @throws {Error} For a name the catalogue does not list.
     */
    SetDebugMode(name)
    {
        const mode = this._factory.GetDebugModeListData().find(entry => entry.name === name);
        if (mode === undefined) throw new Error("Avatar controller: the catalogue lists no debug mode " + name);

        this._debugMode = mode.value;
        if (this._avatar !== null) this._avatar.debugMode = mode.value;
    }

    /**
     * The definition, for a door that reads it.
     * @returns {CjsAvatarDefinition}
     * @throws {Error} With no avatar loaded (`Load`, `LoadDefault`).
     */
    _GetLoadedDefinition()
    {
        if (this._definition === null) throw new Error("Avatar controller: no avatar is loaded");
        return this._definition;
    }

    /**
     * The avatar, for a door that acts on it.
     * @returns {CjsAvatar}
     * @throws {Error} With no avatar loaded (`Load`, `LoadDefault`).
     */
    _GetLoadedAvatar()
    {
        if (this._avatar === null) throw new Error("Avatar controller: no avatar is loaded");
        return this._avatar;
    }

    /**
     * The light set a stage lists its rigs from and the rig it starts with and its reset puts back, and the stage's own
     * sun, ambient and clear colour, which the host gives its scene and its frame and its environment reset puts back,
     * asked of the avatar factory (`CjsAvatarFactory.GetDefaultLightData`). Needs no avatar.
     * @returns {CjsAvatarDefaultLightData} A new object.
     */
    GetDefaultLightData()
    {
        return this._factory.GetDefaultLightData();
    }

    /**
     * Where the characters on a stage stand, in the order a host fills them, and the names a host gives them, asked of
     * the avatar factory (`CjsAvatarFactory.GetStageCharacterData`). A host puts each character's avatar at its place, and
     * a movement keeps that place as the avatar's home (`SetMovementState`). Needs no avatar.
     * @returns {CjsAvatarStageCharacterData} A new object.
     */
    GetStageCharacterData()
    {
        return this._factory.GetStageCharacterData();
    }

    /**
     * A light set's rigs for the stage's rig menu, each its `res:` path (`name`) and label, asked of the avatar factory
     * (`CjsAvatarFactory.GetLightListData`). Needs no avatar.
     * @param {string} set The light set's name (`GetDefaultLightData`).
     * @returns {CjsAvatarListEntry[]}
     * @throws {Error} For a set the generic does not name, or a rig whose path its `lightLabelPattern` does not match.
     */
    GetLightListData(set)
    {
        return this._factory.GetLightListData(set);
    }

    /**
     * Has the avatar factory read the named light rigs (`CjsAvatarFactory.LoadLightData`): call it before `GetLightData`.
     * @adapted the catalogue reads through resMan, which answers a promise in the browser.
     * @param {string[]} names The rigs' `res:` paths.
     * @returns {Promise<boolean>} Whether every named rig loaded.
     */
    async LoadLightData(names)
    {
        return this._factory.LoadLightData(names);
    }

    /**
     * A light rig, read (`LoadLightData`), asked of the avatar factory (`CjsAvatarFactory.GetLightData`): a new rig whose
     * `lights` the host adds to its stage's scene.
     * @param {string} name The rig's `res:` path.
     * @returns {CjsCharacterLightRig}
     * @throws {Error} For a rig not read (`LoadLightData`).
     */
    GetLightData(name)
    {
        return this._factory.GetLightData(name);
    }

    /**
     * The backdrops for the background menu, each its name and label, asked of the avatar factory
     * (`CjsAvatarFactory.GetBackdropListData`). Needs no avatar.
     * @returns {CjsAvatarListEntry[]}
     */
    GetBackdropListData()
    {
        return this._factory.GetBackdropListData();
    }

    /**
     * The placement a backdrop takes where a call names none, and the fit and wrap names with their labels, for the
     * background panel, asked of the avatar factory (`CjsAvatarFactory.GetBackdropPlacementData`).
     * @returns {CjsAvatarBackdropPlacementData}
     */
    GetBackdropPlacementData()
    {
        return this._factory.GetBackdropPlacementData();
    }

    /**
     * Draws a backdrop behind a scene by its name, or none for "" (`CjsAvatarBackdrop.Show`): the backdrop this set
     * before ends; a background effect the scene had from elsewhere is replaced but not ended. The controller's
     * backdrop is made at the first call (`CjsAvatarFactory.CreateBackdrop`). Needs no avatar.
     * @param {Tr2InteriorScene} scene The scene the backdrop draws behind.
     * @param {string} name The backdrop's name (`GetBackdropListData`), or "".
     * @param {Partial<CjsAvatarBackdropPlacement>} [placement={}] The placement (`SetBackdropPlacement`).
     * @returns {?Tr2Effect} The scene's backdrop effect, or null for none.
     * @throws {Error} For a name the catalogue does not list, or a fit or wrap the generic does not name.
     */
    SetBackdrop(scene, name, placement = {})
    {
        let path = "";
        if (name !== "")
        {
            const backdrop = this._factory.GetBackdropData(name);
            if (backdrop === null) throw new Error("Avatar stage: the catalogue lists no backdrop " + name);
            path = backdrop.path;
        }

        this._backdrop ??= this._factory.CreateBackdrop();
        return this._backdrop.Show(scene, path, placement);
    }

    /**
     * Places the backdrop `SetBackdrop` drew (`CjsAvatarBackdrop.SetPlacement`); nothing while none is drawn. A value
     * the placement leaves out takes the default (`GetBackdropPlacementData`).
     * @param {Partial<CjsAvatarBackdropPlacement>} [placement={}] The fit and wrap names, the offset in screen widths
     *   and heights, the scale after fitting, and the RGBA colour outside the image in border mode.
     * @returns {?Tr2Effect} The backdrop effect, or null.
     * @throws {TypeError} For a fit or wrap the generic does not name.
     */
    SetBackdropPlacement(placement = {})
    {
        this._backdrop ??= this._factory.CreateBackdrop();
        return this._backdrop.SetPlacement(placement);
    }

    /**
     * The reflection maps for the stage's reflection menu, each its `res:` path (`name`) and label, asked of the avatar
     * factory (`CjsAvatarFactory.GetReflectionListData`). Needs no avatar.
     * @returns {CjsAvatarListEntry[]}
     */
    GetReflectionListData()
    {
        return this._factory.GetReflectionListData();
    }

    /**
     * Has a scene reflect a cube map, or none for "": the scene holds the map as its background cube map
     * (`backgroundCubemapPath`) and publishes it under the catalogue's names (`backgroundCubemapVariableNames`,
     * `CjsAvatarFactory.ListReflectionVariableNames`), so every effect in it that leaves one of those inputs unbound
     * samples it. Call it before the scene's avatar is built: an effect finds the names as it binds. Needs no avatar.
     * @param {Tr2InteriorScene} scene The scene.
     * @param {string} path The map's `res:` path (`GetReflectionListData`, `GetDefaultLightData`), or "".
     * @returns {void}
     */
    SetReflection(scene, path)
    {
        const names = this._factory.ListReflectionVariableNames();
        scene.backgroundCubemapVariableNames.splice(0, scene.backgroundCubemapVariableNames.length, ...names);
        scene.OnModified("backgroundCubemapVariableNames");
        scene.backgroundCubemapPath = path;
        scene.OnModified("backgroundCubemapPath");
    }

    /**
     * Gives a stage's scene the shadows of the `characterShadowQuality` setting: its `shadowSize` the generic's size for
     * the quality (`CjsAvatarFactory.GetShadowSizeData`), or, for a size of 0 (Off), no shadow-casting lights
     * (`shadowCount` 0, the size kept). Shadows coming on again take back the light count the scene had at the first
     * call. Each assignment notifies the scene (`Tr2InteriorScene.OnModified`), which marks its maps dirty; the next
     * shadow pass rebuilds them once. Repeated values still notify. Call it once the scene is made and again after
     * the setting changes. Needs no avatar.
     * @param {Tr2InteriorScene} scene The stage's scene.
     * @returns {void}
     * @throws {Error} For a quality the generic gives no size.
     */
    ApplyShadowQuality(scene)
    {
        const size = this._factory.GetShadowSizeData(blueEnums.GetValueName("CjsAvatarShadowQuality", CjsAvatarController.characterShadowQuality));
        this._shadowCount ??= scene.shadowCount;

        // Off is no shadow-casting lights, not renderShadows false: Tr2InteriorScene::RenderShadows binds white to the
        // shadow inputs only after its renderShadows gate (Tr2InteriorScene.cpp:711-750), so a stopped pass would leave
        // the last maps sampled, and switching off mid-session would freeze the old shadows.
        scene.renderShadows = true;
        scene.OnModified("renderShadows");
        scene.shadowCount = size > 0 ? this._shadowCount : 0;
        scene.OnModified("shadowCount");
        if (size > 0)
        {
            scene.shadowSize = size;
            scene.OnModified("shadowSize");
        }
    }

    /**
     * One part's values, for the panel's section: a plain copy of the definition's part (`GetValues`, every persisted
     * member, defaults included, and its class as `_type`), which the caller owns; null for a part type the definition
     * has no part for.
     * The panel reads a part through this, never the live definition (`GetDefinition`).
     * @param {string} partTypeName The part type's name.
     * @returns {?Object<string, *>} A new object; null for a part type the catalogue holds that the definition has no
     *   part for.
     * @throws {Error} With no avatar loaded (`Load`, `LoadDefault`), or for a part type the catalogue does not hold.
     */
    GetPartData(partTypeName)
    {
        this._CheckPartType(partTypeName);
        const part = this._GetLoadedDefinition().GetPart(partTypeName);
        return part === null ? null : part.GetValues();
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
