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
import avatarData from "./avatarData.json" with { type: "json" };
import { CjsAvatarData } from "./CjsAvatarData.js";

/**
 * @typedef {import("./CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("./CjsAvatarDataPartType.js").CjsAvatarDataPartType} CjsAvatarDataPartType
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
     * The catalogue's shipped data, for `SetData`: the generic's bake order and target order and each part type's
     * build class, targets and rules (`avatarData.json`); each part type's category path (its row's own, else
     * `partCategories.json`'s) and that category's rules, the sexes, the exclusive part groups, the mesh dependants and
     * the body carriers (all from the shipped generic,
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
                bodyCarriers: genericDefaults.bodyCarriers, bodyCarrierGarmentDependants: genericDefaults.bodyCarrierGarmentDependants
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
