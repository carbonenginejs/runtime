import { meta } from "#schema";
import { blue } from "#blue";
import { LOADOBJECT_INIT_FLAG } from "#consts/blue";
import * as CcpLog from "../../../global/logging/ccpLog.js";
import { CjsGraph } from "../../../global/graph/CjsGraph.js";
import "../../model/index.js";
import { CjsCharacterPart } from "../../model/catalog/CjsCharacterPart.js";
import { CjsCharacterPdpType } from "../../formats/characterPdpType.js";
import { CjsCharacterObjectBuilder } from "../../formats/CjsCharacterObjectBuilder.js";
import { CjsCharacterLibraryConfiguration } from "../../library/CjsCharacterLibraryConfiguration.js";
import { genericDefaults } from "../../factory/defaults/generic.js";
import partCategories from "../../factory/defaults/partCategories.json" with { type: "json" };
import defaultFemalePaperDoll from "../../factory/defaults/defaultFemalePaperDoll.json" with { type: "json" };
import defaultMalePaperDoll from "../../factory/defaults/defaultMalePaperDoll.json" with { type: "json" };
import { CjsCharacterTextureRoles } from "../../library/CjsCharacterTextureRoles.js";
import avatarData from "./avatarData.json" with { type: "json" };
import { CjsAvatarData } from "./CjsAvatarData.js";
import { CjsAvatarRules } from "../CjsAvatarRules.js";

/**
 * @typedef {import("./CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("./CjsAvatarDataPartType.js").CjsAvatarDataPartType} CjsAvatarDataPartType
 * @typedef {import("../../model/catalog/CjsProjectedDecal.js").CjsProjectedDecal} CjsProjectedDecal
 * @typedef {import("../../model/source/CjsCharacterColorVariation.js").CjsCharacterColorVariation} CjsCharacterColorVariation
 * @typedef {import("../../library/CjsCharacterTextureRoles.js").CjsCharacterTextureRoleSet} CjsCharacterTextureRoleSet
 */

/**
 * One map of an item, decoded: its path, its name's parts and its texture role (the role table's entry: the property
 * it draws into, its operation, the role it is an input of, `replace` or `add`, whether it draws through its item's
 * diffuse coverage). An empty `operation` or `inputOf` is none.
 * @typedef {{ path: string, family: string, region: string, suffix: string, tier: string, property: string,
 *   operation: string, inputOf: string, plan: string, covered: boolean }} CjsAvatarMapRole
 */

/**
 * An item's maps, as the catalogue hands them to the sources (`GetPartMapData`): each map's role, the map names in its
 * folders that no rule draws, and its projection (a `.proj` record directly in its part folder), or null.
 * @typedef {{ roles: CjsAvatarMapRole[], skipped: string[], projectedDecal: ?CjsProjectedDecal }} CjsAvatarMapData
 */

/**
 * One palette file of an item: its path, its name and the colour areas (1 to 3) it sets.
 * @typedef {{ path: string, name: string, areas: number[] }} CjsAvatarPalette
 */

/**
 * An item's palettes and the one it takes (`GetPartPaletteData`): every palette offered; the chosen one's path ("" for
 * none); its colours and specular colours for the areas it sets (null for the others, and all null with no palette or
 * an unloaded one); and its pattern, or null for none.
 * @typedef {{ palettes: CjsAvatarPalette[], palette: string, colors: Array<?Float32Array>,
 *   specularColors: Array<?Float32Array>, pattern: ?CjsAvatarPattern }} CjsAvatarPaletteData
 */

/**
 * A patterned palette's pattern, as a compositing layer draws it: the pattern texture's path, its three colours (the
 * texture's R, G and B select them), the colours of areas 2 and 3 under it, its placement (offset x, y; repeat x, y)
 * and its rotation in degrees.
 * @typedef {{ map: string, colours: Float32Array[], areas: Float32Array[], transform: Float32Array,
 *   rotation: number }} CjsAvatarPattern
 */


/**
 * The character catalogue: holds the data and its lookups. Only the avatar factory reads from it. It lists files
 * internally through `blue.paths` and loads only through resMan.
 *
 * `SetData` builds one map by name per record class, as Carbon's does; a lookup answers the caller's own copy, made
 * by Blue's copier, so changing it never changes the catalogue. Parts are also supplied lazily: `LoadPartData` reads
 * the named parts' records through resMan into the part map, after which their lookups are synchronous.
 *
 * Doors are added in the layer whose consumer needs them: `LoadData`/`SetData`, `LoadPartData` and the lookups the
 * factory uses in layer 1; `Update<Type>Data`, `Has<Type>Data` and `List<Type>Names` with editing in layer 10.
 *
 * Modelled on: `EveSOFDataMgr` (`EveSOFDataMgr.h:839-871`; `EveSOFDataMgr.cpp:191-660`). Ours (extensions register).
 */
@meta.define("CjsAvatarDataMgr")
export class CjsAvatarDataMgr
{

    /** @type {Map<string, CjsCharacterPart>} Every loaded part record by name. */
    _partData = new Map();

    /** @type {Map<string, CjsAvatarDataPartType>} Every part type's rules by name. */
    _partTypeData = new Map();

    /** @type {CjsAvatarDataGeneric|null} The facts that span part types. */
    _genericData = null;

    /**
     * Every indexed character source's configured kind, by its `res:` path; null until the first lazy load indexes them
     * through `blue.paths` (`_IndexSources`).
     * @type {Map<string, string>|null}
     */
    _sourceKinds = null;

    /**
     * The texture tables `CjsCharacterTextureRoles` reads map names by, built from the generic in `SetData`, as
     * `EveSOFDataMgr::GenerateGenericData` builds its derived tables once (`EveSOFDataMgr.cpp:1892-2103`).
     * @type {CjsCharacterTextureRoleSet|null}
     */
    _textureRoles = null;

    /**
     * Loads the whole catalogue from one file through resMan, then `SetData`, as `EveSOFDataMgr::LoadData` does
     * (`EveSOFDataMgr.cpp:592-611`).
     * @adapted resMan's LoadObject answers a promise in the browser, so this does too.
     * @param {string} filePath The catalogue's `res:` path.
     * @returns {Promise<boolean>}
     */
    async LoadData(filePath)
    {
        CcpLog.CCP_LOGNOTICE("Avatar catalogue: start loading data from: %s", filePath);
        const data = await blue.resMan.LoadObject(filePath);
        if (!data)
        {
            CcpLog.CCP_LOGERR("Couldn't find avatar catalogue resource file %s or it is not of correct type!", filePath);
            return false;
        }
        if (!this.SetData(data))
        {
            CcpLog.CCP_LOGERR("resource set avatar catalogue resource file: %s", filePath);
            return false;
        }
        return true;
    }

    /**
     * Takes catalogue data handed in and builds the lookups from it: clears every map, then indexes each record class
     * by name, failing on a duplicate, as `EveSOFDataMgr::SetData` and `LoadHullData` do (`EveSOFDataMgr.cpp:514-589,
     * 645-660`).
     * @param {CjsAvatarData} data The data.
     * @returns {boolean}
     */
    SetData(data)
    {
        if (!data)
        {
            CcpLog.CCP_LOGERR("No data passed to CjsAvatarDataMgr::SetData");
            return false;
        }

        this._partData.clear();
        this._partTypeData.clear();
        this._genericData = null;
        this._textureRoles = null;

        if (!CjsAvatarDataMgr.indexByName(data.partType, this._partTypeData, "part type"))
        {
            CcpLog.CCP_LOGERR("Error loading part type data!");
            return false;
        }
        CcpLog.CCP_LOGNOTICE("Avatar catalogue: loaded %d part types", this._partTypeData.size);

        if (!CjsAvatarDataMgr.indexByName(data.part, this._partData, "part"))
        {
            CcpLog.CCP_LOGERR("Error loading part data!");
            return false;
        }
        CcpLog.CCP_LOGNOTICE("Avatar catalogue: loaded %d parts", this._partData.size);

        if (!data.generic)
        {
            CcpLog.CCP_LOGERR("Error loading generic data!");
            return false;
        }
        this._genericData = data.generic;
        this._textureRoles = CjsAvatarDataMgr.textureRoleSet(data.generic);
        CcpLog.CCP_LOGNOTICE("Avatar catalogue: loaded generics");
        return true;
    }

    /**
     * Loads the named part records and what each names, so a synchronous build can follow: for each part not in the
     * part map, its folder's own `metadata.yaml` and every `.type`, `.color` and `.proj` below its folder, each read
     * through resMan and identified by its path (`_pdpID`), joined into one `CjsCharacterPart` whose `partType` is the
     * part type whose category holds it. A part that has no indexed file, or one of whose records does not load, is
     * logged and left out; the others still load. Call `SetData` first: the part types and sexes come from its data.
     *
     * Ours: the lazy supply today's library makes (`CjsCharacterLibraryManager.GetPart` and `JoinPart`), moved here.
     * Carbon loads its whole data in `LoadData`; the paper doll's content is thousands of files, read as they are needed.
     * @param {string[]} names Part names: each part folder's `res:` path, without a trailing slash.
     * @returns {Promise<boolean>} Whether every named part is in the part map.
     */
    async LoadPartData(names)
    {
        this._IndexSources();

        const pending = names.filter(name => !this._partData.has(name));
        const parts = await Promise.all(pending.map(name => this._LoadPart(name)));

        let loaded = true;
        for (const part of parts)
        {
            if (part === null) loaded = false;
            else this._partData.set(part.name, part);
        }
        return loaded;
    }

    /**
     * One part record, for the avatar factory: the caller's copy, or null when the catalogue has none.
     * @adapted Carbon answers a const pointer into its map (`EveSOFDataMgr.cpp:201-209`); JavaScript has no const, so
     *   the answer is a copy.
     * @param {string} name The part's name.
     * @returns {CjsCharacterPart|null}
     */
    GetPartData(name)
    {
        const record = this._partData.get(name);
        return record === undefined ? null : blue.classes.CloneTo(record, null);
    }

    /**
     * One part type's rules, for the avatar factory and the paper doll rules: the caller's copy, or null.
     * @adapted As `GetPartData`: a copy for Carbon's const pointer.
     * @param {string} name The part type's name.
     * @returns {CjsAvatarDataPartType|null}
     */
    GetPartTypeData(name)
    {
        const record = this._partTypeData.get(name);
        return record === undefined ? null : blue.classes.CloneTo(record, null);
    }

    /**
     * The facts that span part types: the caller's copy, or null before data is set.
     * @adapted As `GetPartData`: a copy for Carbon's const pointer (`EveSOFDataMgr.cpp:356-359`).
     * @returns {CjsAvatarDataGeneric|null}
     */
    GetGenericData()
    {
        return this._genericData === null ? null : blue.classes.CloneTo(this._genericData, null);
    }

    /**
     * The names of one part type's items for one sex, sorted, listed through `blue.paths` by its options rule: the
     * category folder itself (`self`); each first-level folder below it (`folder`); or each folder holding a `types/`
     * folder (`type`). Lists only indexed character sources, as `LoadPartData` loads them. Call `SetData` first.
     *
     * Ours: the listing today's library makes for its options (`CjsCharacterLibraryManager.FetchOptions`), moved here.
     * @param {string} sex The sex's name.
     * @param {string} partTypeName The part type's name.
     * @returns {string[]} Part folders' `res:` paths, without a trailing slash.
     */
    ListPartNames(sex, partTypeName)
    {
        this._IndexSources();
        const partType = this._partTypeData.get(partTypeName);
        const folder = this._genericData.sexes.find(value => value.name === sex).root + partType.category;
        if (partType.options === "self") return [ folder ];

        const names = new Set();
        for (const path of blue.paths.Filter(folder + "/", path => this._sourceKinds.has(path)))
        {
            // A file directly in the category folder is in no item.
            const end = partType.options === "folder" ? path.indexOf("/", folder.length + 1) : path.lastIndexOf("/types/");
            if (end > 0 && (partType.options === "folder" || this._sourceKinds.get(path) === CjsAvatarDataMgr.typeKind)) names.add(path.slice(0, end));
        }
        return Array.from(names).sort();
    }

    /**
     * Every part type's name, in the catalogue's order (the order its data lists them).
     * @returns {string[]}
     */
    ListPartTypeNames()
    {
        return Array.from(this._partTypeData.keys());
    }

    /**
     * The folders directly below a folder that hold an indexed character source anywhere below them, sorted: the
     * variation folders of a part, the version folders of a dependant. Lists through `blue.paths`, as `ListPartNames`.
     *
     * Ours: the folder test today's library makes on its file list (`CjsCharacterLibraryManager.FetchOptionPart` and
     * `FetchDependantPart`, a folder that lists any file), moved here.
     * @param {string} folder A folder's `res:` path, without a trailing slash.
     * @returns {string[]} The folders' `res:` paths, without a trailing slash.
     */
    ListFolderNames(folder)
    {
        this._IndexSources();
        const names = new Set();
        for (const path of blue.paths.Filter(folder + "/", path => this._sourceKinds.has(path)))
        {
            const end = path.indexOf("/", folder.length + 1);
            if (end > 0) names.add(path.slice(0, end));
        }
        return Array.from(names).sort();
    }

    /**
     * The folders directly below a folder that hold a model directly in them (a model source that is not a lower LOD),
     * sorted: the body pieces a garment can ask for, in one of the generic's garment dependant categories.
     *
     * Ours: the listing today's library makes for the body carriers (`CjsCharacterLibraryManager.FetchBodyCarriers`,
     * `CjsCharacterLibraryManager.js:405, 413-421`), moved here.
     * @param {string} folder A folder's `res:` path, without a trailing slash.
     * @returns {string[]} The folders' `res:` paths, without a trailing slash.
     */
    ListModelFolderNames(folder)
    {
        this._IndexSources();
        const names = new Set();
        for (const path of blue.paths.Filter(folder + "/", path => this._sourceKinds.get(path) === CjsAvatarDataMgr.modelKind))
        {
            const rest = path.slice(folder.length + 1).split("/");
            if (rest.length === 2 && !CjsAvatarDataMgr.lowerLodModel.test(rest[1])) names.add(folder + "/" + rest[0]);
        }
        return Array.from(names).sort();
    }

    /**
     * One item's maps by role, at the character texture quality (`CjsCharacterTextureRoles.characterTextureQuality`),
     * for the avatar factory to hand to the sources. The part type is the one whose category holds the item, and its
     * maps rule says where the maps are and how each is read:
     * - `name`: the maps directly in the part folder, one per name, a variation's folder's replacing the part folder's
     *   of that name; a variation with no folder that is not the generic's `defaultVariation` throws;
     * - `composed`: the composed maps directly in the item folder (`CjsCharacterTextureRoles.readFolder`);
     * - `variation`: as `composed` over the variation's folder then the part folder, a name in the first found first;
     * - `catalog`: one map per name directly in the part folder; a variation, or a name with two maps at its tier, throws;
     * - `garment`: the garment maps (`CjsCharacterTextureRoles.pickGarmentMaps`) and the cut masks of the part and of
     *   each dependant its metadata names, each read as the generic's `textureGarmentRoles` say, in the region of the
     *   part type's first `regions` entry;
     * - any other rule (`accessory`, or none): no maps.
     * Each map's role comes from the generic's texture roles. The records the folders hold must be loaded
     * (`LoadPartData`) for a garment's dependants and the projection.
     *
     * Ours: today's `CjsCharacterLibraryManager.FetchOptionMaps` (`CjsCharacterLibraryManager.js:946-1012`), its `name`,
     * `composed`, `variation`, `catalog` and `garment` rules moved here over the catalogue's own listing, with the
     * role decode and tier rules `CjsCharacterTextureRoles` holds (read from the library until it moves, as the
     * source configuration is), and the projection `FetchOptionPart` finds (:830).
     * @param {string} partName The part folder's `res:` path, without a trailing slash: the item's own, or the one its
     *   `.type` names.
     * @param {string} option The item folder's `res:` path, without a trailing slash: the folder its part type lists.
     * @param {string} variation The variation its `.type` or recipe names, or "".
     * @returns {CjsAvatarMapData}
     * @throws {Error} For a map name the role table does not source, and as each rule above says.
     */
    GetPartMapData(partName, option, variation)
    {
        this._IndexSources();
        const partType = this._partTypeData.get(this.GetPartTypeName(option));
        const folders = this._PartFolders(partName, variation), base = partName + "/", roles = this._textureRoles;
        const result = { roles: [], skipped: [], projectedDecal: this._GetProjectedDecal(partName) };

        switch (partType.maps)
        {
            case "composed":
            {
                const read = CjsCharacterTextureRoles.readFolder(roles, option + "/", this._ListFiles(option));
                result.roles = read.roles.map(CjsAvatarDataMgr.mapRole);
                result.skipped = read.skipped;
                break;
            }

            case "variation":
            {
                // A name is found in the variation's folder, else the part folder.
                const byName = new Map(), skipped = new Set();
                for (const folder of folders)
                {
                    const read = CjsCharacterTextureRoles.readFolder(roles, folder, this._ListFiles(folder.slice(0, -1)));
                    for (const role of read.roles)
                    {
                        const stem = CjsCharacterTextureRoles.splitTier(role.path)[0];
                        const name = stem.slice(stem.lastIndexOf("/") + 1);
                        if (!byName.has(name)) byName.set(name, role);
                    }
                    for (const name of read.skipped) skipped.add(name);
                }
                result.roles = Array.from(byName.values(), CjsAvatarDataMgr.mapRole);
                result.skipped = Array.from(skipped);
                break;
            }

            case "name":
            {
                const files = this._ListFiles(partName);
                const variant = variation !== "" ? base + variation + "/" : base, own = CjsAvatarDataMgr.mapsIn(files, variant);
                if (variant !== base && own.length === 0 && variation !== this._genericData.defaultVariation)
                {
                    throw new Error("Map decal part " + partName + " names a variation with no folder: " + variation);
                }
                const paths = new Map();
                if (variant !== base) CjsAvatarDataMgr.pickByName(CjsAvatarDataMgr.mapsIn(files, base), paths);
                CjsAvatarDataMgr.pickByName(own, paths);
                result.roles = Array.from(paths.values(), path => CjsAvatarDataMgr.mapRole(CjsCharacterTextureRoles.lookup(roles, path)));
                break;
            }

            case "catalog":
            {
                if (variation !== "") throw new Error("Catalog part " + partName + " names a variation: " + variation);
                const direct = CjsAvatarDataMgr.mapsIn(this._ListFiles(partName), base);
                for (const stem of new Set(direct.map(path => CjsCharacterTextureRoles.splitTier(path)[0].slice(base.length))))
                {
                    const candidates = CjsCharacterTextureRoles.tierCandidates(direct, stem);
                    if (candidates.length !== 1) throw new Error("Ambiguous catalog map: " + base + stem);
                    result.roles.push(CjsAvatarDataMgr.mapRole(CjsCharacterTextureRoles.lookup(roles, candidates[0])));
                }
                break;
            }

            case "garment":
                result.roles = this._GetGarmentRoles(partType, partName, folders);
                break;
        }
        return result;
    }

    /**
     * One item's palettes and the one it takes, for the avatar factory to hand to the sources. Its part type's palettes
     * rule lists them:
     * - `own`: the `.color` files directly in the item folder;
     * - `shared`: those, then those in the category's shared palette folder (the generic's `sharedPaletteFolder`);
     * - `variant`: its own where one is named as its `.type`'s colour variant, else the shared ones;
     * - `styles`: the palette named as its `.type`'s colour variant, else the generic's first default, in its variation's
     *   folder or its part folder;
     * - any other rule (`folders`, or none): none.
     * Each palette sets the colour areas the generic's `paletteAreas` give its name. The one taken: the palette chosen by
     * path; else the one named as the recipe's colour variation, then as the `.type`'s colour variant, then each of the
     * generic's `defaultPalettes`; else the part type's `paletteFallback`; else none. Its colours are read from its record,
     * which must be loaded (`LoadPartData` of a folder holding it); an unloaded one is logged and gives none. A patterned
     * one also gives its pattern (`_GetPattern`).
     *
     * Ours: today's `CjsCharacterLibraryManager.FetchPalettes`, `ResolveColors` and `_FallbackPalette`
     * (`CjsCharacterLibraryManager.js:1074-1129, 1193-1247, 1797-1802`) and `paletteRecord` (:671-676), moved here. The
     * colour areas an item paints are read from its texels, so restricting the colours to them is the compositor's
     * (layer 7); the provided colours of `ResolveColors` are the part's own, which the sources lay over these.
     * @param {string} partName The part folder's `res:` path, without a trailing slash.
     * @param {string} option The item folder's `res:` path, without a trailing slash.
     * @param {string} variation The variation its `.type` or recipe names, or "".
     * @param {string} palette The chosen palette's `res:` path, or "".
     * @param {string} colorVariation The palette name a recipe names, or "".
     * @param {string} colorVariant The palette name the item's `.type` names, or "".
     * @returns {CjsAvatarPaletteData}
     */
    GetPartPaletteData(partName, option, variation, palette, colorVariation, colorVariant)
    {
        this._IndexSources();
        const partType = this._partTypeData.get(this.GetPartTypeName(option)), generic = this._genericData;
        const own = this._PalettesIn(option);
        let paths = [];
        switch (partType.palettes)
        {
            case "own":
                paths = own;
                break;

            case "shared":
                paths = Array.from(new Set([ ...own, ...this._PalettesIn(this._SharedPaletteFolder(option, partType)) ]));
                break;

            case "variant":
                paths = own.some(path => CjsAvatarDataMgr.paletteName(path) === colorVariant) ? own : this._PalettesIn(this._SharedPaletteFolder(option, partType));
                break;

            case "styles":
            {
                const name = colorVariant !== "" ? colorVariant : generic.defaultPalettes[0];
                for (const folder of this._PartFolders(partName, variation))
                {
                    const found = this._PalettesIn(folder.slice(0, -1)).find(path => CjsAvatarDataMgr.paletteName(path) === name);
                    if (found !== undefined)
                    {
                        paths = [ found ];
                        break;
                    }
                }
                break;
            }
        }

        const palettes = paths.map(path => ({ path, name: CjsAvatarDataMgr.paletteName(path), areas: this._PaletteAreas(path) }));
        const chosen = this._ChoosePalette(palettes, partType, palette, colorVariation, colorVariant);
        const result = { palettes, palette: chosen === null ? "" : chosen.path, colors: [ null, null, null ], specularColors: [ null, null, null ], pattern: null };
        if (chosen === null) return result;

        const record = this._GetColorVariation(chosen.path);
        if (record === null)
        {
            CcpLog.CCP_LOGERR("Avatar catalogue: the palette %s is not loaded", chosen.path);
            return result;
        }
        const colors = [ record.color1, record.color2, record.color3 ], specular = [ record.specularColor1, record.specularColor2, record.specularColor3 ];
        for (const area of chosen.areas)
        {
            result.colors[area - 1] = Float32Array.from(colors[area - 1]);
            result.specularColors[area - 1] = Float32Array.from(specular[area - 1]);
        }
        if (record.pattern !== "") result.pattern = this._GetPattern(record);
        return result;
    }

    /**
     * A patterned palette record's pattern: its texture, named by the record's `pattern` lower-cased between the
     * generic's `patternFolder` and `patternSuffix`, and its pattern colours, area colours, placement and rotation.
     *
     * Ours: today's `CjsCharacterColorVariation.patternOf` (`CjsCharacterColorVariation.js:118-127`), its
     * `patternRoot` and `_z.dds` ending now generic data.
     * @param {CjsCharacterColorVariation} record The palette record.
     * @returns {CjsAvatarPattern}
     */
    _GetPattern(record)
    {
        const generic = this._genericData;
        return {
            map: generic.patternFolder + record.pattern.toLowerCase() + generic.patternSuffix,
            colours: [ record.patternColor1, record.patternColor2, record.patternColor3 ].map(color => Float32Array.from(color)),
            areas: [ record.patternAreaColor2, record.patternAreaColor3 ].map(color => Float32Array.from(color)),
            transform: Float32Array.from(record.patternTransform),
            rotation: record.patternRotation
        };
    }

    /**
     * The palette an item takes (`GetPartPaletteData`), or null.
     * @param {CjsAvatarPalette[]} palettes Its palettes.
     * @param {CjsAvatarDataPartType} partType Its part type's rules.
     * @param {string} palette The chosen palette's path, or "".
     * @param {string} colorVariation The recipe's palette name, or "".
     * @param {string} colorVariant The `.type`'s palette name, or "".
     * @returns {CjsAvatarPalette|null}
     */
    _ChoosePalette(palettes, partType, palette, colorVariation, colorVariant)
    {
        const named = name => name === "" ? undefined : palettes.find(record => record.name === name);
        const found = palettes.find(record => palette !== "" && record.path === palette) ?? named(colorVariation) ?? named(colorVariant)
            ?? this._genericData.defaultPalettes.map(named).find(record => record !== undefined);
        if (found !== undefined) return found;
        if (partType.paletteFallback === "first") return palettes[0] ?? null;
        if (partType.paletteFallback === "firstArea1") return palettes.find(record => record.areas.length === 1 && record.areas[0] === 1) ?? null;
        return null;
    }

    /**
     * A garment's maps as roles: each map the garment names pick (`CjsCharacterTextureRoles.pickGarmentMaps`), then its
     * cut masks, its own and each dependant folder's its metadata names (utility shapes are not folders). A map's role
     * is the entry of the generic's `textureGarmentRoles` for its map whose suffix ends its name, else that map's first.
     * @param {CjsAvatarDataPartType} partType The part type's rules.
     * @param {string} partName The part folder's `res:` path.
     * @param {string[]} folders The folders searched, most specific first, each ending in "/".
     * @returns {CjsAvatarMapRole[]}
     * @throws {Error} For a folder holding two candidates for one garment name at one tier.
     */
    _GetGarmentRoles(partType, partName, folders)
    {
        const roles = this._textureRoles, root = this._GetSexRoot(partName), region = partType.regions[0].value;
        const maps = CjsCharacterTextureRoles.pickGarmentMaps(roles, folders, this._ListFiles(partName));

        // The cut masks: its own, then each dependant folder's (`CjsCharacterLibraryManager.js:341-349`).
        const masks = [ maps.cutMask ];
        const metadata = this._FirstMetadata(folders);
        if (metadata !== null)
        {
            for (const path of CjsAvatarRules.decodeModifiers(metadata, metadata._pdpID).dependants)
            {
                const folder = root + path.toLowerCase() + "/";
                masks.push(CjsCharacterTextureRoles.pickGarmentMaps(roles, [ folder ], this._ListFiles(folder.slice(0, -1))).cutMask);
            }
        }

        const result = [];
        for (const key of Object.keys(maps))
        {
            const paths = key === "cutMask" ? Array.from(new Set(masks)) : [ maps[key] ];
            for (const path of paths)
            {
                if (path === null) continue;
                const [ stem, tier ] = CjsCharacterTextureRoles.splitTier(path);
                const entries = this._genericData.textureGarmentRoles.filter(entry => entry.name === key);
                const ending = stem.slice(stem.lastIndexOf("_") + 1);
                const suffix = (entries.find(entry => entry.value === ending) ?? entries[0]).value;
                result.push(CjsAvatarDataMgr.mapRole({ path, family: "", region, suffix, tier, ...roles.table[suffix] }));
            }
        }
        return result;
    }

    /**
     * The folders an item's maps are searched in, most specific first, each ending in "/": its variation's folder where
     * the catalogue lists one, then its part folder.
     * @param {string} partName The part folder's `res:` path.
     * @param {string} variation The variation, or "".
     * @returns {string[]}
     */
    _PartFolders(partName, variation)
    {
        const own = partName + "/" + variation;
        return variation !== "" && this.ListFolderNames(partName).includes(own) ? [ own + "/", partName + "/" ] : [ partName + "/" ];
    }

    /**
     * The first metadata of loaded part records, among folders, that has one.
     * @param {string[]} folders The folders, each ending in "/".
     * @returns {object|null} The metadata record (the catalogue's own; not handed out).
     */
    _FirstMetadata(folders)
    {
        for (const folder of folders)
        {
            const record = this._partData.get(folder.slice(0, -1));
            if (record !== undefined && record.metadata !== null) return record.metadata;
        }
        return null;
    }

    /**
     * The projection directly in a part folder: a copy of the loaded part's `.proj` record whose file is directly in it,
     * or null.
     * @param {string} partName The part folder's `res:` path.
     * @returns {CjsProjectedDecal|null}
     */
    _GetProjectedDecal(partName)
    {
        const record = this._partData.get(partName);
        if (record === undefined) return null;
        const found = record.projectedDecals.find(decal => decal._pdpID.lastIndexOf("/") === partName.length);
        return found === undefined ? null : blue.classes.CloneTo(found, null);
    }

    /**
     * A palette's record, from the loaded part whose folder is the nearest above it that the catalogue holds.
     * @param {string} path The `.color` file's `res:` path.
     * @returns {CjsCharacterColorVariation|null} The catalogue's own record; not handed out.
     */
    _GetColorVariation(path)
    {
        for (let end = path.lastIndexOf("/"); end > 0; end = path.lastIndexOf("/", end - 1))
        {
            const record = this._partData.get(path.slice(0, end));
            if (record === undefined) continue;
            const found = record.colorVariations.find(value => value._pdpID === path);
            if (found !== undefined) return found;
        }
        return null;
    }

    /**
     * The `.color` files directly in a folder, sorted.
     * @param {string} folder The folder's `res:` path, without a trailing slash.
     * @returns {string[]}
     */
    _PalettesIn(folder)
    {
        return this._ListFiles(folder).filter(path => this._sourceKinds.get(path) === CjsAvatarDataMgr.paletteKind && path.lastIndexOf("/") === folder.length);
    }

    /**
     * The shared palette folder of an item's category (the generic's `sharedPaletteFolder`).
     * @param {string} option The item folder's `res:` path.
     * @param {CjsAvatarDataPartType} partType Its part type's rules.
     * @returns {string} The folder's `res:` path, without a trailing slash.
     */
    _SharedPaletteFolder(option, partType)
    {
        return this._GetSexRoot(option) + partType.category + "/" + this._genericData.sharedPaletteFolder;
    }

    /**
     * The colour areas a palette sets: those of the first of the generic's `paletteAreas` whose name ends its name.
     * @param {string} path The palette's `res:` path.
     * @returns {number[]} The areas, ascending.
     */
    _PaletteAreas(path)
    {
        const name = CjsAvatarDataMgr.paletteName(path);
        const mask = this._genericData.paletteAreas.find(entry => name.endsWith(entry.name)).value;
        const areas = [];
        for (let i = 0; i < 3; i++) if (mask[i] !== 0) areas.push(i + 1);
        return areas;
    }

    /**
     * The paper doll root of the sex whose content holds a path.
     * @param {string} path A `res:` path below a sex's root.
     * @returns {string}
     */
    _GetSexRoot(path)
    {
        return this._genericData.sexes.find(sex => path.startsWith(sex.root)).root;
    }

    /**
     * The indexed character sources below a folder.
     * @param {string} folder The folder's `res:` path, without a trailing slash.
     * @returns {string[]}
     */
    _ListFiles(folder)
    {
        return blue.paths.Filter(folder + "/", path => this._sourceKinds.has(path));
    }

    /**
     * Joins one part folder's records. Null, logged, for a folder with no indexed file or a record that does not load.
     * @param {string} name The part folder's `res:` path.
     * @returns {Promise<CjsCharacterPart|null>}
     */
    async _LoadPart(name)
    {
        const files = blue.paths.Filter(name + "/", path => this._sourceKinds.has(path));
        if (files.length === 0)
        {
            CcpLog.CCP_LOGERR("Avatar catalogue: no part data for %s", name);
            return null;
        }

        const part = new CjsCharacterPart();
        part.name = name;
        part._pdpID = name;
        part._pdpType = CjsCharacterPdpType.PART;
        part.partType = this.GetPartTypeName(name);

        // The folder's own metadata, then every type, colour variation and projection below it, in path order.
        const metadataPath = name + "/metadata.yaml";
        const listed = files.filter(path => path === metadataPath || CjsAvatarDataMgr.partListKinds.includes(this._sourceKinds.get(path)));
        const records = await Promise.all(listed.map(path => CjsAvatarDataMgr.loadRecord(path)));

        for (let i = 0; i < listed.length; i++)
        {
            const record = records[i];
            if (record === null)
            {
                CcpLog.CCP_LOGERR("Avatar catalogue: part %s left out: %s did not load", name, listed[i]);
                return null;
            }

            if (listed[i] === metadataPath)
            {
                part.metadata = record;
                part.dependantModifiers = record.dependantModifiers.map(modifier => blue.classes.CloneTo(modifier, null));
                part.occludesModifiers = record.occludesModifiers.map(modifier => blue.classes.CloneTo(modifier, null));
            }
            else part[this._sourceKinds.get(listed[i])].push(record);
        }
        return part;
    }

    /**
     * The part type whose category folder holds a part, under either sex's paper doll root; "" when none does. The
     * avatar factory asks it of a recipe entry's folder, which need not exist (`feet/feet_nude`).
     * @param {string} name The part folder's `res:` path.
     * @returns {string}
     */
    GetPartTypeName(name)
    {
        for (const sex of this._genericData.sexes)
        {
            for (const partType of this._partTypeData.values())
            {
                const folder = sex.root + partType.category;
                if (name === folder || name.startsWith(folder + "/")) return partType.name;
            }
        }
        return "";
    }

    /**
     * Indexes every configured character source's kind through `blue.paths`, once, and registers the character object
     * builders on Blue's resMan with this index answering each path's kind.
     *
     * Ours: today's `CjsCharacterLibraryBuilder.Index` and the registration in `CjsCharacterLibraryManager.Initialize`,
     * moved here (both go at the cutover). The configuration is still read from `library/` until it moves.
     */
    _IndexSources()
    {
        if (this._sourceKinds !== null) return;
        const configuration = CjsCharacterLibraryConfiguration.shipped();

        const excluded = new Set();
        for (const root of configuration.roots)
        {
            for (const pattern of configuration.excludes)
            {
                for (const path of blue.paths.Filter(root, pattern)) excluded.add(path);
            }
        }

        const sourceKinds = new Map();
        for (const row of configuration.getRows())
        {
            for (const path of blue.paths.Filter(row.match))
            {
                if (!excluded.has(path)) sourceKinds.set(path, row.kind);
            }
        }
        this._sourceKinds = sourceKinds;

        CjsCharacterObjectBuilder.registerObjectBuilders(blue.resMan, path =>
        {
            const kind = sourceKinds.get(path);
            return kind === undefined || configuration.kinds[kind].pathOnly ? null : kind;
        }, configuration);
    }

    /** The source kinds a part joins below its folder; each is also the part record's list of that name. */
    static partListKinds = [ "types", "colorVariations", "projectedDecals" ];

    /** The source kind of a `.type`, whose folder's parent is the item that offers it (`ListPartNames`). */
    static typeKind = "types";

    /** The source kind of a model (`.black`, listed as `.red`), as the shipped configuration names it (`getRows`). */
    static modelKind = "blackResources";

    /** A lower LOD's model file name, which is not a folder's model (`CjsCharacterLibraryManager.js:405`). */
    static lowerLodModel = /_lod\d+\.(black|red)$/u;

    /** The source kind of a palette (`.color`), as the shipped configuration names it. */
    static paletteKind = "colorVariations";

    /** The extension of a composed map, as `CjsCharacterTextureRoles.splitTier` reads it. */
    static mapExtension = ".png";

    /**
     * The texture tables `CjsCharacterTextureRoles` reads, from a generic's texture members, as today's library builds
     * them (`CjsCharacterLibraryManager._TextureRoles`, `CjsCharacterLibraryManager.js:2038-2056`).
     * @param {CjsAvatarDataGeneric} generic The generic.
     * @returns {CjsCharacterTextureRoleSet}
     */
    static textureRoleSet(generic)
    {
        const garment = {};
        for (const entry of generic.textureGarmentMaps) (garment[entry.name] ??= []).push(entry.value);
        const table = {};
        for (const role of generic.textureRoles)
        {
            table[role.name] = {
                families: role.families.map(entry => entry.str), property: role.property,
                channels: Object.fromEntries(role.channels.map(entry => [ entry.name, entry.value ])),
                operation: role.operation, inputOf: role.inputOf, plan: role.plan, covered: role.covered,
                source: role.source, derived: role.derived
            };
        }
        return {
            regions: generic.textureRegions.map(entry => entry.str),
            atlas: Object.fromEntries(generic.textureAtlas.map(entry => [ entry.name, Array.from(entry.value) ])),
            atlasTolerance: generic.textureAtlasTolerance,
            table,
            garment
        };
    }

    /**
     * A map's role as the catalogue hands it: the decoded role's name parts and its drawing facts.
     * @param {object} role A role from `CjsCharacterTextureRoles.lookup`, or one built as it builds them.
     * @returns {CjsAvatarMapRole}
     */
    static mapRole(role)
    {
        return {
            path: role.path, family: role.family, region: role.region, suffix: role.suffix, tier: role.tier,
            property: role.property, operation: role.operation, inputOf: role.inputOf, plan: role.plan, covered: role.covered
        };
    }

    /**
     * The composed maps directly in a folder.
     * @param {string[]} files The listed files.
     * @param {string} folder The folder's `res:` path, ending in "/".
     * @returns {string[]}
     */
    static mapsIn(files, folder)
    {
        return files.filter(file => file.startsWith(folder) && file.lastIndexOf("/") === folder.length - 1 && file.endsWith(CjsAvatarDataMgr.mapExtension));
    }

    /**
     * Picks one map per name among maps of one folder, at the character texture quality, into a map by name; a name
     * already there is replaced.
     * @param {string[]} maps The maps.
     * @param {Map<string, string>} paths The picks, by name.
     * @returns {void}
     */
    static pickByName(maps, paths)
    {
        for (const map of maps)
        {
            const stem = CjsCharacterTextureRoles.splitTier(map)[0], name = stem.slice(stem.lastIndexOf("/") + 1);
            paths.set(name, CjsCharacterTextureRoles.pickTier(stem + CjsAvatarDataMgr.mapExtension, maps));
        }
    }

    /**
     * A palette's name: its file name without the extension.
     * @param {string} path The palette's `res:` path.
     * @returns {string}
     */
    static paletteName(path)
    {
        return CjsAvatarDataMgr.optionName(path);
    }

    /**
     * An option's name, as today's library and the default DNA name options: the last segment of its source's path,
     * without the extension (`.../types/eyes_01.type` is `eyes_01`; the folder `.../skintone/basic` is `basic`;
     * `CjsCharacterLibraryManager.js:735, 748, 759`).
     * @param {string} path A `.type`'s or an item folder's `res:` path.
     * @returns {string}
     */
    static optionName(path)
    {
        const name = path.slice(path.lastIndexOf("/") + 1);
        const extension = name.lastIndexOf(".");
        return extension < 0 ? name : name.slice(0, extension);
    }

    /**
     * Reads one character source through resMan as its record, identified by its path (`_pdpID`).
     * @param {string} path The source's `res:` path.
     * @returns {Promise<object|null>} The record; null, logged by resMan, when it does not load.
     */
    static async loadRecord(path)
    {
        const record = await blue.resMan.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_INITIALIZE, CjsCharacterObjectBuilder.getLoadOptions(path));
        if (record !== null) record._pdpID = path;
        return record;
    }

    /**
     * The catalogue's shipped data, for `SetData`: the generic's bake order, target order and palette and garment
     * rules, and each part type's build class, targets and rules (`avatarData.json`); each part type's category path
     * (its row's own, else `partCategories.json`'s) and that category's rules, the sexes, the exclusive part groups, the
     * mesh dependants, the body carriers and the texture tables (all from the shipped generic,
     * `factory/defaults/generic.js`); and each sex's default DNA (`factory/defaults/default*PaperDoll.json`, keyed by the
     * sex it names). Built with the graph. No part is listed: parts come through `LoadPartData`.
     * @returns {CjsAvatarData}
     * @throws {Error} For a part type with no category path, or whose category has no single rule row.
     */
    static shippedData()
    {
        const partType = avatarData.partType.map(row =>
        {
            const partCategory = row.partCategory ?? partCategories.parts[row.name];
            if (partCategory === undefined) throw new Error("No category path for the part type " + row.name);
            const { name, ...rules } = CjsAvatarDataMgr.categoryRules(genericDefaults.categories, partCategory);
            return { ...rules, ...row, partCategory, category: name };
        });

        const defaults = {};
        for (const dna of [ defaultFemalePaperDoll, defaultMalePaperDoll ]) defaults[dna.sex] = structuredClone(dna);

        return CjsGraph.from(CjsAvatarData, {
            generic: {
                ...avatarData.generic, sexes: genericDefaults.sexes, defaults,
                exclusiveParts: genericDefaults.exclusiveParts, meshDependants: genericDefaults.meshDependants,
                bodyCarriers: genericDefaults.bodyCarriers, bodyCarrierGarmentDependants: genericDefaults.bodyCarrierGarmentDependants,
                textureRoles: genericDefaults.textureRoles, textureRegions: genericDefaults.textureRegions,
                textureAtlas: genericDefaults.textureAtlas, textureAtlasTolerance: genericDefaults.textureAtlasTolerance,
                textureGarmentMaps: genericDefaults.textureGarmentMaps
            },
            partType,
            part: []
        });
    }

    /**
     * The category rule row a part's category path reads: the row of that path, else the one row below it with a maps
     * rule, as `partCategories.json` states (`tattoo` reads `tattoo/head`; `skintone` reads `skintone/basic`).
     * @param {Array<{ name: string, maps: string }>} categories The generic's category rows, in values.
     * @param {string} path The part's category path.
     * @returns {{ name: string }} The row.
     * @throws {Error} When no row, or more than one row below the path, matches.
     */
    static categoryRules(categories, path)
    {
        const own = categories.find(row => row.name === path);
        if (own !== undefined) return own;

        const below = categories.filter(row => row.name.startsWith(path + "/") && row.maps);
        if (below.length !== 1) throw new Error("The category " + path + " has " + below.length + " rule rows with maps below it, not one");
        return below[0];
    }

    /**
     * Indexes records by `name` into a map, logging and failing on a repeated name, as `LoadHullData` does
     * (`EveSOFDataMgr.cpp:650-656`).
     * @param {Array<{name: string}>} records The records.
     * @param {Map<string, object>} map The map to fill.
     * @param {string} what The record class's name for the log.
     * @returns {boolean}
     */
    static indexByName(records, map, what)
    {
        for (const record of records)
        {
            if (map.has(record.name))
            {
                CcpLog.CCP_LOGERR("Found a duplicate %s name: %s", what, record.name);
                return false;
            }
            map.set(record.name, record);
        }
        return true;
    }

}
