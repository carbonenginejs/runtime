import { meta } from "#schema";
import * as CcpLog from "../../global/logging/ccpLog.js";
import { CjsGraph } from "../../global/graph/CjsGraph.js";
import { CjsCharacterFactory } from "../factory/CjsCharacterFactory.js";
import { CjsAvatarDataMgr } from "./data/CjsAvatarDataMgr.js";
import { CjsAvatarDefinition } from "./CjsAvatarDefinition.js";
import { CjsAvatarPart } from "./CjsAvatarPart.js";
import { CjsAvatarRules } from "./CjsAvatarRules.js";

/**
 * @typedef {import("./CjsAvatarDoll.js").CjsAvatarDoll} CjsAvatarDoll
 * @typedef {import("./data/CjsAvatarDataPartType.js").CjsAvatarDataPartType} CjsAvatarDataPartType
 * @typedef {import("./data/CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("../model/source/CjsCharacterRecipeModifier.js").CjsCharacterRecipeModifier} CjsCharacterRecipeModifier
 * @typedef {import("../model/source/CjsCharacterType.js").CjsCharacterType} CjsCharacterType
 * @typedef {import("./CjsAvatarRules.js").CjsAvatarRulesData} CjsAvatarRulesData
 * @typedef {import("./CjsAvatarRules.js").CjsAvatarRulesResult} CjsAvatarRulesResult
 */

/**
 * A recipe entry read over its part type: the part type's name and the part values the entry sets.
 * @typedef {{ partType: string, values: Object<string, *> }} CjsAvatarRecipeEdit
 */


/**
 * The avatar factory: a thin entry that turns a definition into a doll. It runs the paper doll rules, then each
 * build class in the order the part-type rules give, and each writes its part type's slot in the handed doll. It
 * builds real objects with resources held by path, keeps nothing it creates, and is the only reader of catalogue
 * data. It also reads a recipe into a definition, since resolving an entry reads the catalogue.
 *
 * Modelled on: EveSOF::BuildFromDNA (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:179-308)
 * It calls its `Setup*` sections; `BuildChild` and
 * `SetupTurretMaterialFrom*` write into a handed object (`EveSOF.h:56, 62-64`); `EveSOF` holds its data manager
 * (`EveSOF.h:165`) and reads its own DNA against it (`EveSOF::CreateDna`, `EveSOF.cpp:576-589`). The sections are
 * split into build classes, found by the name in each part type's rules.
 */
@meta.define("CjsAvatarFactory")
export class CjsAvatarFactory
{

    /** @type {CjsAvatarDataMgr|null} The catalogue, handed in; nothing else holds it. */
    _dataMgr = null;

    /**
     * Hands the factory its catalogue.
     * @param {CjsAvatarDataMgr} dataMgr The catalogue, its data set.
     * @returns {void}
     */
    SetDataMgr(dataMgr)
    {
        this._dataMgr = dataMgr;
    }

    /**
     * Reads a `.prs` recipe into a new definition. The sex is the recipe's, else the one given; the catalogue's default
     * DNA keys are the sexes it knows. Each entry is resolved through the catalogue (`_ReadRecipeEntry`): the part type
     * whose category holds its path, and the option it selects. A part type takes the last entry for it. Then each
     * part type the sex's default DNA or the recipe names gets a part: its default's values with its entry's values
     * over them, unless the default is not overridable, as `CjsCharacterFactory.merge` lays a DNA over the defaults
     * (`CjsCharacterFactory.js:100-118`). An entry no part applies is kept in the definition's `modifiers` and logged;
     * the rest of the recipe reads.
     *
     * Modelled on: `EveSOF::CreateDna` (`EveSOF.cpp:576-589`), which reads a DNA against the data manager and logs what
     * it cannot find (`EveSOFDNA.cpp:235-302`).
     * @adapted the recipe and the records its entries name load through resMan, which answers a promise in the browser.
     * @param {string} path The recipe's `res:` path, read through resMan (`CjsCharacterFactory.fetchRecipe`).
     * @param {string} [sex=""] The sex, for a recipe that names none.
     * @returns {Promise<CjsAvatarDefinition>}
     * @throws {Error} For a recipe and a call that name no sex the catalogue knows.
     */
    async ReadRecipe(path, sex = "")
    {
        const recipe = await CjsCharacterFactory.fetchRecipe(path);
        const generic = this._dataMgr.GetGenericData();
        const recipeSex = recipe.sex || sex;
        if (!Object.hasOwn(generic.defaults, recipeSex)) throw new Error("The recipe " + path + " names no sex the catalogue knows, and none was given");

        const definition = new CjsAvatarDefinition();
        definition.sex = recipeSex;
        const root = generic.sexes.find(value => value.name === recipeSex).root;

        // Each entry over its part type; the last for a part type applies, and an earlier one is kept.
        const edits = new Map(), types = new Map();
        for (const entry of recipe.modifiers)
        {
            const edit = await this._ReadRecipeEntry(path, root, recipeSex, entry, generic.defaultVariation, types);
            if (edit === null)
            {
                definition.modifiers.push(entry);
                continue;
            }

            const previous = edits.get(edit.partType);
            if (previous !== undefined)
            {
                CcpLog.CCP_LOGWARN("Avatar recipe %s: a later entry for %s replaces %s; kept", path, edit.partType, previous.entry.path);
                definition.modifiers.push(previous.entry);
            }
            edits.set(edit.partType, { entry, values: edit.values });
        }

        // The sex's default DNA first, then each part type's entry over its default.
        const defaults = generic.defaults[recipeSex].parts;
        for (const name of new Set([ ...Object.keys(defaults), ...edits.keys() ]))
        {
            const base = defaults[name] ?? {}, edit = edits.get(name);
            let values = base;
            if (edit !== undefined && base.overridable === false)
            {
                CcpLog.CCP_LOGWARN("Avatar recipe %s: %s is not overridable; %s kept", path, name, edit.entry.path);
                definition.modifiers.push(edit.entry);
            }
            else if (edit !== undefined) values = { ...base, ...edit.values };

            definition.SetPart(name, CjsGraph.from(CjsAvatarPart, values));
        }
        return definition;
    }

    /**
     * Resolves one recipe entry through the catalogue, as today's reader does (`CjsCharacterFactory.readRecipe`,
     * `CjsCharacterFactory.js:291-347`, with `CjsCharacterLibraryManager.ResolveRecipeEntry` and `FetchRecipeOption`,
     * `CjsCharacterLibraryManager.js:1734-1777`). Its part type is the one whose category holds its folder. Its option:
     * for the archetype, its folder below the root, when that is an item; for a part type whose options are `.type`s,
     * the first of all its items' types (by path) that names the entry's folder and variation and, where the type names
     * a colour variant, the entry's colour variation; otherwise the item that is its folder. With no option: an entry
     * naming its part type's bare state turns the part off, and an entry of a part type that takes a recipe option
     * names its folder and variation when the catalogue has that folder. Names compare without case, as res paths do.
     * The entry's weight, when above zero, its own three colours and their specular colours, or else its colour
     * variation, go with it. Null, logged, for an entry with no part type or no option.
     * @adapted the catalogue's records load through resMan, which answers a promise in the browser.
     * @param {string} path The recipe's `res:` path, for the log.
     * @param {string} root The sex's paper doll root.
     * @param {string} sex The sex's name.
     * @param {CjsCharacterRecipeModifier} entry The entry.
     * @param {string} defaultVariation The variation an empty one stands for.
     * @param {Map<string, CjsCharacterType[]>} types Each part type's types read so far by this recipe.
     * @returns {Promise<CjsAvatarRecipeEdit|null>}
     */
    async _ReadRecipeEntry(path, root, sex, entry, defaultVariation, types)
    {
        const lower = entry.path.toLowerCase(), name = root + lower;
        const partTypeName = this._dataMgr.GetPartTypeName(name);
        if (partTypeName === "")
        {
            CcpLog.CCP_LOGWARN("Avatar recipe %s: %s is in no part type; kept", path, entry.path);
            return null;
        }
        const partType = this._dataMgr.GetPartTypeData(partTypeName);

        let option = null;
        if (partType.options === "type")
        {
            const same = (a, b) => (a || defaultVariation).toLowerCase() === (b || defaultVariation).toLowerCase();
            const wanted = entry.colorVariation.toLowerCase();
            const found = (await this._GetTypes(sex, partTypeName, types)).find(type => type.partPath.toLowerCase() === lower
                && same(type.variation, entry.variation) && (!type.colorVariant || type.colorVariant.toLowerCase() === wanted));
            if (found !== undefined) option = CjsAvatarDataMgr.optionName(found._pdpID);
        }
        else if (this._dataMgr.ListPartNames(sex, partTypeName).includes(name)) option = partType.archetype ? lower : CjsAvatarDataMgr.optionName(name);

        if (partType.archetype && option !== null) return { partType: partTypeName, values: CjsAvatarFactory._EntryValues(entry, { option }) };

        if (option === null && partType.nudeSuffix !== "" && lower.endsWith(partType.nudeSuffix)) return { partType: partTypeName, values: { enabled: false } };

        if (option === null && !(partType.recipeOption && await this._dataMgr.LoadPartData([ name ])))
        {
            CcpLog.CCP_LOGWARN("Avatar recipe %s: no %s option presets %s (variation '%s', colour variation '%s'); kept",
                path, partTypeName, entry.path, entry.variation, entry.colorVariation);
            return null;
        }

        const values = option === null
            ? { enabled: true, option: "", recipePath: lower, recipeVariation: entry.variation.toLowerCase() }
            : { enabled: true, option };
        return { partType: partTypeName, values: CjsAvatarFactory._EntryValues(entry, values) };
    }

    /**
     * Adds an entry's weight and colours to its part values: its weight when above zero; its own three colours and
     * their specular colours, which then win over a palette; or else its colour variation. A pattern's own colours and
     * a colour list of another length are logged and not carried.
     * @param {CjsCharacterRecipeModifier} entry The entry.
     * @param {Object<string, *>} values The part values so far.
     * @returns {Object<string, *>} The same values.
     */
    static _EntryValues(entry, values)
    {
        if (entry.weight > 0) values.weight = entry.weight;

        if (entry.pattern !== "") CcpLog.CCP_LOGNOTICE("Avatar recipe entry %s: the pattern %s's own colours are not carried", entry.path, entry.pattern);
        if (entry.colors.length === 3)
        {
            values.customColors = true;
            values.color1 = Array.from(entry.colors[0]);
            values.color2 = Array.from(entry.colors[1]);
            values.color3 = Array.from(entry.colors[2]);
            values.specularColor1 = Array.from(entry.specularColor1);
            values.specularColor2 = Array.from(entry.specularColor2);
            values.specularColor3 = Array.from(entry.specularColor3);
        }
        else
        {
            if (entry.colors.length !== 0) CcpLog.CCP_LOGNOTICE("Avatar recipe entry %s: %d colours, not one per area; not carried", entry.path, entry.colors.length);
            values.colorVariation = entry.colorVariation;
        }
        return values;
    }

    /**
     * Every `.type` of one part type's items for a sex, sorted by path, each once: the items are loaded through the
     * catalogue first. Read once per recipe.
     * @adapted the catalogue's records load through resMan, which answers a promise in the browser.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @param {Map<string, CjsCharacterType[]>} types The types read so far, by part type.
     * @returns {Promise<CjsCharacterType[]>}
     */
    async _GetTypes(sex, partTypeName, types)
    {
        if (!types.has(partTypeName))
        {
            const names = this._dataMgr.ListPartNames(sex, partTypeName);
            await this._dataMgr.LoadPartData(names);
            types.set(partTypeName, this._CollectTypes(names));
        }
        return types.get(partTypeName);
    }

    /**
     * Every `.type` of the named items the catalogue holds, sorted by path, each once.
     * @param {string[]} names The items' names.
     * @returns {CjsCharacterType[]}
     */
    _CollectTypes(names)
    {
        // An item's records hold every type below its folder, so a nested item's appear twice.
        const byPath = new Map();
        for (const name of names)
        {
            const part = this._dataMgr.GetPartData(name);
            if (part === null) continue;
            for (const type of part.types) byPath.set(type._pdpID, type);
        }
        return Array.from(byPath.values()).sort((a, b) => a._pdpID < b._pdpID ? -1 : a._pdpID > b._pdpID ? 1 : 0);
    }

    /**
     * The `.type` each part's option names, for the part types whose options are `.type`s: the first, by path, of its
     * part type's items' types whose name is the option, as `ReadRecipe` chose it. The items must be loaded.
     * @param {CjsAvatarDefinition} definition The definition.
     * @returns {Map<string, CjsCharacterType>} By part type name; a part whose option no `.type` names has none.
     */
    _GetOptionTypes(definition)
    {
        const types = new Map();
        for (const partTypeName of definition.GetPartTypeNames())
        {
            const part = definition.GetPart(partTypeName);
            if (part.option === "" || this._dataMgr.GetPartTypeData(partTypeName).options !== "type") continue;
            const found = this._CollectTypes(this._dataMgr.ListPartNames(definition.sex, partTypeName))
                .find(type => CjsAvatarDataMgr.optionName(type._pdpID) === part.option);
            if (found !== undefined) types.set(partTypeName, found);
        }
        return types;
    }

    /**
     * The records the paper doll rules read beyond a definition's items, each with the variation its dependants are
     * read for: each part's option folder and, where it has one, its variation's folder (`CjsAvatarRules.optionFolder`);
     * each nude body carrier's folder; and each body piece's folder.
     * @param {CjsAvatarDefinition} definition The definition.
     * @param {string} root The sex's paper doll root.
     * @param {Map<string, CjsCharacterType>} types The `.type` each part's option names (`_GetOptionTypes`).
     * @returns {Array<{ name: string, variation: string }>}
     */
    _GetRuleFolders(definition, root, types)
    {
        const folders = [];
        for (const partTypeName of definition.GetPartTypeNames())
        {
            const partType = this._dataMgr.GetPartTypeData(partTypeName), part = definition.GetPart(partTypeName);
            if (partType.archetype || !CjsAvatarRules.hasOption(part)) continue;
            const where = CjsAvatarRules.optionFolder(root, partType, part, types.get(partTypeName));
            if (where === null) continue;
            folders.push({ name: where.base, variation: where.variation });
            const own = where.base + "/" + where.variation;
            if (where.variation !== "" && this._IsFolder(own)) folders.push({ name: own, variation: where.variation });
        }

        const generic = this._dataMgr.GetGenericData();
        for (const carrier of generic.bodyCarriers) folders.push({ name: root + carrier.path, variation: "" });
        for (const name of this._GetBodyPieces(generic, root)) folders.push({ name, variation: "" });
        return folders;
    }

    /**
     * The dependant folders the records of `_GetRuleFolders` name in their metadata (`dependantModifiers`), and each
     * one's folder for the owner's variation, where the catalogue lists them. The rule folders must be loaded.
     * @param {string} root The sex's paper doll root.
     * @param {Array<{ name: string, variation: string }>} folders The rule folders.
     * @returns {string[]} The dependant folders' names.
     */
    _GetDependantFolders(root, folders)
    {
        const names = new Set();
        for (const { name, variation } of folders)
        {
            const record = this._dataMgr.GetPartData(name);
            if (record === null || record.metadata === null) continue;
            for (const modifier of record.metadata.dependantModifiers)
            {
                const folder = root + modifier.path.toLowerCase();
                if (!this._IsFolder(folder)) continue;
                names.add(folder);
                if (variation !== "" && this._IsFolder(folder + "/" + variation)) names.add(folder + "/" + variation);
            }
        }
        return Array.from(names);
    }

    /**
     * The body pieces a garment can ask for: the model folders of each of the generic's garment dependant categories,
     * in category order (`CjsCharacterLibraryManager.FetchBodyCarriers`, `CjsCharacterLibraryManager.js:413-421`).
     * @param {CjsAvatarDataGeneric} generic The generic.
     * @param {string} root The sex's paper doll root.
     * @returns {string[]} The folders' names.
     */
    _GetBodyPieces(generic, root)
    {
        return generic.bodyCarrierGarmentDependants.flatMap(category => this._dataMgr.ListModelFolderNames(root + category.str));
    }

    /**
     * Whether the catalogue lists a folder: an indexed source lies below it.
     * @param {string} name The folder's `res:` path.
     * @returns {boolean}
     */
    _IsFolder(name)
    {
        return this._dataMgr.ListFolderNames(name.slice(0, name.lastIndexOf("/"))).includes(name);
    }

    /**
     * Reads what the paper doll rules apply to a definition from the catalogue, its records loaded (`LoadRecords`):
     * the generic, every part type's rules in the catalogue's order, the `.type` each option names, every record the
     * rules read, and the body pieces. Each is the rules' own copy.
     * @param {CjsAvatarDefinition} definition The definition.
     * @returns {CjsAvatarRulesData}
     */
    ReadRulesData(definition)
    {
        const generic = this._dataMgr.GetGenericData();
        const root = generic.sexes.find(value => value.name === definition.sex).root;

        const partTypes = new Map();
        for (const name of this._dataMgr.ListPartTypeNames()) partTypes.set(name, this._dataMgr.GetPartTypeData(name));

        const types = this._GetOptionTypes(definition);
        const folders = this._GetRuleFolders(definition, root, types);
        const parts = new Map();
        for (const name of [ ...folders.map(folder => folder.name), ...this._GetDependantFolders(root, folders) ])
        {
            const record = this._dataMgr.GetPartData(name);
            if (record !== null) parts.set(name, record);
        }
        return { generic, partTypes, types, parts, bodyPieces: this._GetBodyPieces(generic, root) };
    }

    /**
     * Runs the paper doll rules over a definition whose records are loaded: reads what they apply from the catalogue
     * (`ReadRulesData`), then `CjsAvatarRules.apply`. The definition is not changed. The build runs it first (layer 8).
     *
     * Modelled on: `EveSOF::BuildFromDNA` reading its data manager before its `Setup*` sections (`EveSOF.cpp:576-589`).
     * @param {CjsAvatarDefinition} definition The definition.
     * @returns {CjsAvatarRulesResult}
     */
    ApplyRules(definition)
    {
        return CjsAvatarRules.apply(definition, this.ReadRulesData(definition));
    }

    /**
     * Has the catalogue load every record a definition's parts name, so the build that follows is synchronous: each
     * part type's items for the definition's sex, the folder a part's recipe option names, and the folder the chosen
     * `.type` names where it is not one of the items; then what the paper doll rules read (`_GetRuleFolders`, then
     * `_GetDependantFolders`).
     * @adapted the catalogue loads through resMan, which answers a promise in the browser.
     * @param {CjsAvatarDefinition} definition The definition.
     * @returns {Promise<boolean>} Whether every record loaded; one that did not is logged by the catalogue.
     */
    async LoadRecords(definition)
    {
        const generic = this._dataMgr.GetGenericData();
        const root = generic.sexes.find(value => value.name === definition.sex).root;

        const names = [];
        for (const partTypeName of definition.GetPartTypeNames())
        {
            const part = definition.GetPart(partTypeName);
            for (const name of this._dataMgr.ListPartNames(definition.sex, partTypeName)) names.push(name);
            if (part.recipePath !== "") names.push(root + part.recipePath);
        }
        let loaded = await this._dataMgr.LoadPartData(names);

        // The part folder a chosen `.type` names may lie outside its part type's items.
        const types = new Map(), named = [];
        for (const partTypeName of definition.GetPartTypeNames())
        {
            const part = definition.GetPart(partTypeName);
            if (part.option === "" || this._dataMgr.GetPartTypeData(partTypeName).options !== "type") continue;
            const found = (await this._GetTypes(definition.sex, partTypeName, types)).find(type => CjsAvatarDataMgr.optionName(type._pdpID) === part.option);
            if (found !== undefined) named.push(root + found.partPath.toLowerCase());
        }
        if (!await this._dataMgr.LoadPartData(named)) loaded = false;

        // What the paper doll rules read: the option and carrier folders, then the dependants their metadata names.
        const folders = this._GetRuleFolders(definition, root, this._GetOptionTypes(definition));
        if (!await this._dataMgr.LoadPartData(folders.map(folder => folder.name))) loaded = false;
        if (!await this._dataMgr.LoadPartData(this._GetDependantFolders(root, folders))) loaded = false;
        return loaded;
    }

    /**
     * Builds every part type of the definition into an empty doll. The records must already be loaded.
     * Layer 8.
     * @param {CjsAvatarDefinition} definition The character's definition.
     * @param {CjsAvatarDoll} doll The doll to fill.
     * @returns {void}
     */
    BuildFromDefinition(definition, doll)
    {
    }

    /**
     * Rebuilds the named part types' slots in a doll in place.
     * Layer 10.
     * @param {CjsAvatarDefinition} definition The character's definition.
     * @param {CjsAvatarDoll} doll The doll to update.
     * @param {string[]} partTypes The part types whose slots changed.
     * @returns {void}
     */
    UpdateSlots(definition, doll, partTypes)
    {
    }

}
