import { meta } from "#schema";
import { blue } from "#blue";
import * as CcpLog from "../../../global/logging/ccpLog.js";

/**
 * @typedef {import("./CjsAvatarData.js").CjsAvatarData} CjsAvatarData
 * @typedef {import("./CjsAvatarDataGeneric.js").CjsAvatarDataGeneric} CjsAvatarDataGeneric
 * @typedef {import("./CjsAvatarDataPartType.js").CjsAvatarDataPartType} CjsAvatarDataPartType
 * @typedef {import("../../model/catalog/CjsCharacterPart.js").CjsCharacterPart} CjsCharacterPart
 */


/**
 * The character catalogue: holds the data and its lookups. Only the avatar factory reads from it. It lists files
 * internally through `blue.paths` and loads only through resMan.
 *
 * `SetData` builds one map by name per record class, as Carbon's does; a lookup answers the caller's own copy, made
 * by Blue's copier, so changing it never changes the catalogue.
 *
 * Doors are added in the layer whose consumer needs them: `LoadData`/`SetData` and the lookups the factory uses in
 * layer 1; `Update<Type>Data`, `Has<Type>Data` and `List<Type>Names` with editing in layer 10.
 *
 * Modelled on: `EveSOFDataMgr` (`EveSOFDataMgr.h:839-871`; `EveSOFDataMgr.cpp:191-660`). Ours (extensions register).
 */
@meta.define("CjsAvatarDataMgr")
export class CjsAvatarDataMgr
{

    /** @type {Map<string, CjsCharacterPart>} Every part record by name. */
    _partData = new Map();

    /** @type {Map<string, CjsAvatarDataPartType>} Every part type's rules by name. */
    _partTypeData = new Map();

    /** @type {CjsAvatarDataGeneric|null} The facts that span part types. */
    _genericData = null;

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
     * Loads the named part records and everything they need, so a synchronous build can follow. Lazy supply only:
     * eager data is already whole.
     * Layer 1.
     * @cjs
     * @param {string[]} names Part names.
     * @returns {Promise<void>}
     */
    async LoadPartData(names)
    {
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
