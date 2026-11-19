import { meta } from "#schema";

/**
 * @typedef {import("./CjsAvatarData.js").CjsAvatarData} CjsAvatarData
 * @typedef {import("./CjsAvatarDataPart.js").CjsAvatarDataPart} CjsAvatarDataPart
 * @typedef {import("./CjsAvatarDataPartType.js").CjsAvatarDataPartType} CjsAvatarDataPartType
 */


/**
 * The character catalogue: holds the data and its lookups. Only the avatar factory reads from it. It lists files
 * internally through `blue.paths` and loads only through resMan.
 *
 * Doors are added in the layer whose consumer needs them: `LoadData`/`SetData` and the lookups the factory uses in
 * layer 1; `Update<Type>Data`, `Has<Type>Data` and `List<Type>Names` with editing in layer 10.
 *
 * Modelled on: `EveSOFDataMgr` (`EveSOFDataMgr.h:839-840`; `EveSOFDataMgr_Blue.cpp:17-91`).
 */
@meta.define("CjsAvatarDataMgr")
export class CjsAvatarDataMgr
{

    /** @type {CjsAvatarData|null} The catalogue's data. */
    _data = null;

    /**
     * Loads the whole catalogue from one file, through resMan.
     * Layer 1.
     * @param {string} filePath The catalogue's `res:` path.
     * @returns {boolean}
     */
    LoadData(filePath)
    {
        return false;
    }

    /**
     * Takes catalogue data handed in, and builds the lookups from it.
     * Layer 1.
     * @param {CjsAvatarData} data The data.
     * @returns {boolean}
     */
    SetData(data)
    {
        return false;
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
     * One part record, for the avatar factory.
     * Layer 1.
     * @param {string} name The part's name.
     * @returns {CjsAvatarDataPart|null}
     */
    GetPartData(name)
    {
        return null;
    }

    /**
     * One part type's rules, for the avatar factory and the paper doll rules.
     * Layer 1.
     * @param {string} name The part type's name.
     * @returns {CjsAvatarDataPartType|null}
     */
    GetPartTypeData(name)
    {
        return null;
    }

}
