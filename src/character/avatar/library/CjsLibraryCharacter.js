import { CjsAvatar } from "../CjsAvatar.js";
import { CjsAvatarLibBuilder } from "./CjsAvatarLibBuilder.js";
import { CjsAvatarLibData } from "./CjsAvatarLibData.js";
import { CjsAvatarLibFactory } from "./CjsAvatarLibFactory.js";
import defaults from "./defaults/defaultLibrary.json" with { type: "json" };

/**
 * The character library's one door, and its only async part. It holds a `CjsAvatarLibFactory` (`factory`) and installs
 * into the factory's `dataMgr` what a part list needs before the factory builds it; neither the factory nor its manager
 * knows the door. It never edits an avatar: whatever holds an avatar awaits `EnsurePartData` and then has the factory
 * build or change it.
 *
 * The data comes from `provider`, the library builder unless a host gives another object with its methods
 * (`ListParts`, `BuildPart`, `BuildColorSet`, `BuildSex`, `Build`), or from a document a host hands in
 * (`SetDocument`), which needs no provider. The first need of every call is `LoadData`'s, made once, one of two ways
 * by `lazyData`:
 * - full: the provider's female document, with the male sex from the provider's male document; nothing else is read;
 * - lazy: the default document, each sex's facts from the provider (`BuildSex`), and before each build the records the
 *   part list needs that the manager lacks: its parts, their dependants, the garment body pieces they list, every
 *   version of each mesh dependant, and the parts' colour sets. Each is installed with the manager's `Update*` under
 *   its listed name.
 *
 * A name that names nothing follows the manager's nulls: the provider logs what it cannot read and nothing is
 * installed; the plan then logs the missing part and the build answers null.
 *
 * Ours: Carbon installs its library whole and builds synchronously (EveSOFDataMgr::LoadData,
 * trinity/trinity/Eve/SpaceObjectFactory/EveSOFDataMgr.cpp:592-610), which a browser loading per record cannot.
 */
export class CjsLibraryCharacter
{

    /** Whether the door reads its data per record (lazy) or installs whole documents (full); set it before `LoadData`. */
    lazyData = true;

    /**
     * Where the door's data comes from: the library builder, or a host's object with the builder's methods. A door
     * given a document (`SetDocument`) never asks it.
     * @type {CjsAvatarLibBuilder|object|null}
     */
    provider = new CjsAvatarLibBuilder();

    /** The factory the door installs for. */
    factory = new CjsAvatarLibFactory();

    /** The one data load, made by the first `LoadData`; every later call answers it. */
    _dataLoad = null;

    /**
     * Installs the data every build needs first, once: a call during or after that load answers the same load.
     *
     * @returns {Promise<boolean>} Whether the manager took the data.
     */
    LoadData()
    {
        this._dataLoad ??= this.lazyData ? this._LoadSexes() : this._LoadDocuments();
        return this._dataLoad;
    }

    /**
     * Lazy mode's load: the default document, then each sex's facts from the provider.
     *
     * @returns {Promise<boolean>} Whether the manager took the data.
     */
    async _LoadSexes()
    {
        const dataMgr = this.factory.dataMgr;
        if (!dataMgr.SetData(CjsAvatarLibData.from(structuredClone(defaults), { source: "json", skipInitialize: true }))) return false;

        const sexes = await Promise.all([ this.provider.BuildSex("female"), this.provider.BuildSex("male") ]);
        return dataMgr.UpdateSex("female", sexes[0]) && dataMgr.UpdateSex("male", sexes[1]);
    }

    /**
     * Full mode's load: the provider's female document, with the male sex from its male document.
     *
     * @returns {Promise<boolean>} Whether the manager took the data.
     */
    async _LoadDocuments()
    {
        const documents = await Promise.all([ this.provider.Build("female"), this.provider.Build("male") ]);
        documents[0].male = documents[1].male;
        return this.factory.dataMgr.SetData(documents[0]);
    }

    /**
     * Installs a whole library a host hands in, as values or a document; the door then reads nothing.
     *
     * @param {object} values The library's values.
     * @returns {Promise<boolean>} Whether the manager took it.
     */
    SetDocument(values)
    {
        this.lazyData = false;
        this._dataLoad = Promise.resolve(this.factory.dataMgr.SetData(CjsAvatarLibData.from(values, { source: "json", skipInitialize: true })));
        return this._dataLoad;
    }

    /**
     * The names of one part type's parts: the provider's listing in lazy mode, the installed parts otherwise.
     *
     * @param {string} sex The sex.
     * @param {string} partType The part type.
     * @returns {Promise<string[]>} The names.
     */
    async FetchPartNames(sex, partType)
    {
        await this.LoadData();
        if (this.lazyData) return this.provider.ListParts(sex, partType);

        const names = [];
        for (const part of this.factory.dataMgr.GetSexData(sex).parts.values()) if (part.category === partType) names.push(part.name);
        return names;
    }

    /**
     * Reads one part from the provider and installs it with the colour sets it names that the manager lacks.
     *
     * @param {string} sex The sex.
     * @param {string} partType The part type.
     * @param {string} name The part's listed name.
     * @returns {Promise<import("./CjsAvatarLibDataMgr.js").CjsAvatarLibPartData|null>} The installed record, or null
     *   when the provider reads nothing.
     */
    async FetchPart(sex, partType, name)
    {
        const part = await this.provider.BuildPart(sex, partType, name);
        if (part === null) return null;

        const dataMgr = this.factory.dataMgr;
        dataMgr.UpdatePart(sex, name, part);
        const colorSets = await Promise.all(part.colorSets.filter(colorSet => !dataMgr.HasColorSetData(colorSet)).map(colorSet => this.provider.BuildColorSet(colorSet)));
        for (const colorSet of colorSets) if (colorSet !== null) dataMgr.UpdateColorSet(colorSet.name, colorSet);
        return dataMgr.GetPartData(sex, name);
    }

    /**
     * Installs what a part list needs that the manager lacks; in full mode, only `LoadData`'s data.
     *
     * @param {import("./CjsAvatarPartData.js").CjsAvatarPartData} partData The part list.
     * @returns {Promise<void>}
     */
    async EnsurePartData(partData)
    {
        await this.LoadData();
        if (!this.lazyData) return;

        const sex = partData.sex, dataMgr = this.factory.dataMgr, sexData = dataMgr.GetSexData(sex);
        let listing = null;

        // The listed name of every part, by part type, read once and only when a name's part type is needed.
        const list = async () =>
        {
            const partTypes = [ ...sexData.partTypes.keys() ];
            const names = await Promise.all(partTypes.map(partType => this.provider.ListParts(sex, partType)));
            listing = new Map();
            for (let i = 0; i < partTypes.length; i++) for (const name of names[i]) listing.set(name, partTypes[i]);
        };

        // The part list's parts, then the parts each record names, as far as they go: its dependants, and the garment
        // body pieces among its modifier dependants (the others are not parts).
        const generic = dataMgr.GetGenericData();
        const records = await Promise.all(partData.parts.map(entry => dataMgr.HasPartData(sex, entry.name)
            ? dataMgr.GetPartData(sex, entry.name) : this.FetchPart(sex, entry.category, entry.name)));
        const seen = new Set();
        while (records.length > 0)
        {
            const record = records.pop();
            if (record === null) continue;

            const pieces = record.modifierDependants.filter(name => generic.bodyCarrierGarmentDependants.some(partType => name.startsWith(partType + "/")));
            const missing = [ ...record.dependants, ...pieces ].filter(name => !seen.has(name) && !dataMgr.HasPartData(sex, name));
            if (missing.length === 0) continue;
            for (const name of missing) seen.add(name);
            if (listing === null) await list();
            const named = missing.filter(name => listing.has(name));
            records.push(...await Promise.all(named.map(name => this.FetchPart(sex, listing.get(name), name))));
        }

        // Every version of each mesh dependant not yet installed; the plan picks one by its owner's state.
        const wanted = [];
        for (const entry of generic.meshDependants)
        {
            let installed = false;
            for (const part of sexData.parts.values()) if (part.partPath === entry.path) installed = true;
            if (!installed) wanted.push(entry.path);
        }
        if (wanted.length === 0) return;

        if (listing === null) await list();
        const versions = [];
        for (const [ name, partType ] of listing)
        {
            if (wanted.some(path => name === path || name.startsWith(path + "/"))) versions.push(this.FetchPart(sex, partType, name));
        }
        await Promise.all(versions);
    }

    /**
     * Builds an avatar from a part list, after installing what it needs.
     *
     * @param {import("./CjsAvatarPartData.js").CjsAvatarPartData} partData The part list.
     * @param {number} [sceneInputs] The scene inputs the holder supplies (`CjsAvatar.SceneInputs`); the interior's by
     *   default. Build into a scene that already exists (`CjsAvatarLibFactory`).
     * @returns {Promise<CjsAvatar|null>} The avatar, or null when the part list does not resolve.
     */
    async BuildFromPartData(partData, sceneInputs = CjsAvatar.SceneInputs.SCENE_INPUTS_INTERIOR)
    {
        await this.EnsurePartData(partData);
        return this.factory.BuildFromPartData(partData, sceneInputs);
    }
}
