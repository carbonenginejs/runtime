import { blue, CjsLoadingObject, IRoot } from "#blue";
import { meta } from "#schema";
import { LOADOBJECT_INIT_FLAG } from "#consts/blue";
import { CjsCharacterObjectBuilder } from "../../formats/CjsCharacterObjectBuilder.js";
import { CjsAvatarNextLibraryBuilder } from "./CjsAvatarNextLibraryBuilder.js";
import { libraryFromValues, partSets, validateLibraryComplete } from "./copyItem.js";
import { CjsYamlFormat } from "../../../resource/formats/yaml/CjsYamlFormat.js";

/** Ownership of this class's loader functions; cleared registrations are skipped when restoring a displaced loader. */
const sourceLoaders = new WeakMap();

/**
 * Loads and holds the character library; only this owner requests its source files from resMan.
 * Modelled on: EveSOFDataMgr (trinity/trinity/Eve/SpaceObjectFactory/EveSOFDataMgr.cpp:514-611)
 * The browser uses promises; the approved character source cache shares each file request until SetData.
 * It is an `IRoot`, as `EveSOFDataMgr` is (`EveSOFDataMgr.h:16-17`). It declares no members.
 */
@meta.define({
    name: "CjsAvatarNextDataMgr",
    inherit: [ IRoot ],
    interfaces: [ IRoot ]
})
export class CjsAvatarNextDataMgr extends IRoot
{
    /** The installed library, or null before loading. */
    _library = null;

    /** Source requests since SetData: their shared promise and resolved successful value (null while pending). */
    _sourceData = new Map();

    /** Prebuilt paths whose parsed document failed completeness and must be reloaded on the next request. */
    _invalidDocuments = new Set();

    /** The source builder, or null for a prebuilt library. */
    _builder = null;

    /** This manager's format registrations and the loaders they displaced. */
    _loaders = null;

    /**
     * Loads a prebuilt library through resMan and installs it.
     * @param {string} path The library document's resource path.
     * @returns {Promise<boolean>} Whether the document loaded.
     */
    async LoadData(path)
    {
        this._RegisterLibraryReader();
        const files = this._sourceData, invalid = this._invalidDocuments;
        const pending = this._LoadFile(path, { ext: "cjsavatar", reload: invalid.has(path) });
        const request = files.get(path);
        const library = await pending;
        if (library === null) return false;
        try { validateLibraryComplete(library); }
        catch (error)
        {
            // The decoded resMan builder is valid YAML but invalid catalogue content. Retry that path only.
            // A second waiter on this acquisition must not remove a newer request for the same path.
            if (files.get(path) === request)
            {
                files.delete(path);
                invalid.add(path);
            }
            throw error;
        }
        return this.SetData(library);
    }

    /**
     * Builds a library from resource paths, then optionally builds every listed item.
     * @param {boolean} [lazy=false] Keep only listings until Fetch when true.
     * @returns {Promise<boolean>} True after the library is installed and requested builds finish.
     */
    async LoadSources(lazy = false)
    {
        const builder = new CjsAvatarNextLibraryBuilder();
        const library = builder.BuildListing();
        this.SetData(library);
        this._builder = builder;
        this._RegisterSources(builder.configuration, builder.sourceKinds);
        if (!lazy) await builder.BuildAll(this);
        return true;
    }

    /**
     * Materializes an archetype's supporting folders and dependencies through their own lists.
     * The root item is installed before traversal, so a head may refer back to it without re-entering its build.
     * Prebuilt libraries use only their saved records; absent content fails at the list lookup.
     * @param {CjsAvatarNextLibrarySex} owner The selected sex owner.
     * @param {string} name The archetype's listed name.
     * @returns {Promise<void>}
     */
    async LoadFoundationData(owner, name)
    {
        const archetype = await owner.archetype.Fetch(name);
        const loaded = new Map([ [ archetype.folder, archetype ] ]), visited = new Set(), active = new Set();
        const visit = async folder =>
        {
            if (active.has(folder)) throw new Error("Cyclic authored foundation dependency " + folder);
            if (visited.has(folder)) return;
            active.add(folder);
            let item = loaded.get(folder);
            if (item === undefined)
            {
                const entry = owner.archetype.listing.find(row => row.path === owner.foundation.root + folder);
                if (entry !== undefined) item = await owner.archetype.Fetch(entry.name);
                else
                {
                    if (!owner.parts.Has(folder) && this._builder !== null) this._builder.ListFoundationPart(owner, folder);
                    item = await owner.parts.Fetch(folder);
                }
                loaded.set(folder, item);
            }
            for (const dependency of item.dependantParts) await visit(dependency.path);
            active.delete(folder);
            visited.add(folder);
        };
        const facts = owner.foundation;
        await visit(archetype.folder);
        if (archetype.head !== "") await visit(archetype.head);
        for (const folder of [ facts.genericHead, facts.body, ...facts.bodyFallbacks.map(row => row.value) ]) await visit(folder);
    }

    /**
     * Materializes the declared body carriers and their supporting sleeve records.
     * A prebuilt library must already contain this supporting listing and content; it never queries a source index.
     * @param {CjsAvatarNextLibrarySex} owner The selected sex owner.
     * @returns {Promise<void>}
     */
    async LoadBodyData(owner)
    {
        const rules = this._library.generic.foundation;
        if (this._builder !== null) this._builder.ListBodyParts(owner);
        for (const carrier of rules.bodyCarriers)
        {
            const item = await owner.parts.Fetch(carrier.path);
            for (const dependency of item.dependants)
            {
                if (!carrier.dependants.some(category => dependency.str.startsWith(category.str + "/"))) continue;
                if (!owner.parts.Has(dependency.str) && this._builder !== null) this._builder.ListFoundationPart(owner, dependency.str);
                await owner.parts.Fetch(dependency.str);
            }
        }
        for (const category of rules.bodyCarrierGarmentDependants)
            for (const name of owner.parts.ListNames())
                if (name.startsWith(category.str + "/") && name.slice(category.str.length + 1).indexOf("/") === -1)
                    await owner.parts.Fetch(name);
    }

    /**
     * Materializes a wearable's base, selected variation and dependent supporting folders.
     * Prebuilt catalogues use their saved records without consulting a source index.
     * @param {CjsAvatarNextLibrarySex} owner The selected sex owner.
     * @param {CjsAvatarNextPartDataItem} item The selected wearable.
     * @returns {Promise<void>}
     */
    async LoadWearableData(owner, item)
    {
        if (this._builder !== null) this._builder.ListWearableParts(owner, item);
        for (const folder of [ item.folder, ...item.dependants.map(row => row.str) ])
        {
            await owner.parts.Fetch(folder);
            if (item.variation !== "" && owner.parts.Has(folder + "/" + item.variation))
                await owner.parts.Fetch(folder + "/" + item.variation);
        }
    }

    /**
     * Replaces the library, forgets source requests, and attaches this manager to its lists.
     * @param {CjsAvatarNextLibrary|null} library The library to install.
     * @returns {boolean} False for null, as EveSOFDataMgr::SetData does.
     */
    SetData(library)
    {
        if (library === null) return false;
        this._UnregisterSources();
        this._sourceData = new Map();
        this._invalidDocuments = new Set();
        this._builder = null;
        this._library = library;
        for (const owner of [ library.female, library.male ])
            for (const list of [ ...partSets(owner), owner.parts ]) list.SetDataMgr(this, owner);
        for (const list of [ library.palettes, library.patterns ]) list.SetDataMgr(this);
        return true;
    }

    /**
     * Returns the library for the factory.
     * @returns {CjsAvatarNextLibrary|null} The installed catalogue.
     */
    GetLibrary()
    {
        return this._library;
    }

    /**
     * Loads one typed character source; simultaneous and later requests share its promise.
     * @param {string} path The canonical source path.
     * @returns {Promise<object|null>} Its record, or null for a failed request.
     */
    LoadSourceData(path)
    {
        return this._LoadFile(path, CjsCharacterObjectBuilder.getLoadOptions(path));
    }

    /**
     * Reads raw Granny geometry for the factory's bind-position measurement through resMan.
     * @param {string} resFilePath The geometry resource path.
     * @returns {Promise<object|null>} The good raw resource, or null on failure.
     */
    async LoadRawGeometry(resFilePath)
    {
        const resource = blue.resMan.GetResource(resFilePath, { ex: "raw" });
        await blue.resMan.Ready(resource);
        return resource.IsGood() ? resource : null;
    }

    /**
     * Delegates one lazy entry to the source builder.
     * @param {string} itemClass The registered item class.
     * @param {object} entry Its listing row.
     * @param {CjsAvatarNextPartDataList|null} [set=null] The owning part list, null for shared data.
     * @param {CjsAvatarNextLibrarySex|null} [owner=null] The sex owner, null for shared data.
     * @returns {Promise<object|null>} The built item, or null when its failure rule skips it.
     */
    BuildItem(itemClass, entry, set = null, owner = null)
    {
        return this._builder.BuildItem(this, itemClass, entry, set, owner);
    }

    /**
     * Clears held data and restores this manager's source-format registrations.
     * @returns {void}
     */
    Clear()
    {
        this._UnregisterSources();
        this._sourceData = new Map();
        this._invalidDocuments = new Set();
        this._builder = null;
        this._library = null;
    }

    /**
     * Keeps a file promise, removing both thrown and null failures so the next request retries.
     * @param {string} path The canonical path.
     * @param {object} options The resMan object-loader route.
     * @returns {Promise<object|null>} The shared request.
     */
    _LoadFile(path, options)
    {
        const files = this._sourceData;
        let request = files.get(path);
        if (request === undefined)
        {
            request = { promise: null, value: null };
            request.promise = Promise.resolve().then(() => blue.resMan.LoadObject(path, LOADOBJECT_INIT_FLAG.LDOBJ_DONT_INITIALIZE, options)).then(record =>
            {
                request.value = record;
                if (record === null && files.get(path) === request) files.delete(path);
                return record;
            }, error =>
            {
                if (files.get(path) === request) files.delete(path);
                throw error;
            });
            files.set(path, request);
        }
        return request.promise;
    }

    /**
     * Reads an already successful acquisition for factory preparation, without waiting or starting a request.
     * Pending, absent and failed requests are not loaded model evidence.
     * @param {string} resFilePath The previously requested native model path.
     * @returns {object|null} The owned resolved source, or null; callers must not mutate it.
     */
    _FindLoadedSourceData(resFilePath)
    {
        const request = this._sourceData.get(resFilePath);
        return request === undefined ? null : request.value;
    }

    /**
     * Registers existing character parsers using this builder's path index.
     * @param {CjsCharacterLibraryConfiguration} configuration The library's format configuration.
     * @param {Map<string,string>} kinds Source kinds by canonical path.
     * @returns {void}
     */
    _RegisterSources(configuration, kinds)
    {
        const resMan = blue.resMan;
        const extensions = CjsCharacterObjectBuilder.getExtensions(configuration);
        const displaced = new Map(extensions.map(extension => [ extension, CjsLoadingObject.getObjectLoader(extension) ]));
        CjsCharacterObjectBuilder.registerObjectBuilders(resMan, path =>
        {
            const kind = kinds.get(path);
            return kind === undefined || configuration.kinds[kind].pathOnly ? null : kind;
        }, configuration);
        this._loaders = { active: true, displaced, registered: new Map(extensions.map(extension => [ extension, CjsLoadingObject.getObjectLoader(extension) ])) };
        for (const [extension, loader] of this._loaders.registered) sourceLoaders.set(loader, { owner: this._loaders, extension });
    }

    /**
     * Decodes an authored YAML values document once and hydrates a fresh library for each object request.
     * The explicit cjsavatar route uses graph _type and _id/_ref markers, not native Red/Black syntax.
     * @returns {void}
     */
    _RegisterLibraryReader()
    {
        const extension = "cjsavatar";
        if (this._loaders !== null && this._loaders.registered.has(extension)) return;
        if (this._loaders === null) this._loaders = { active: true, displaced: new Map(), registered: new Map() };
        const loader = (bytes, context) =>
        {
            const values = CjsYamlFormat.readRaw(bytes, { sourceName: context.path });
            return {
                /**
                 * IBlueObjectBuilder's CreateObjectWithYield, which LoadObject builds with: the whole build in one step.
                 * @returns {Generator<undefined, CjsAvatarNextLibrary>} The build; its value is the hydrated library.
                 */
                *CreateObjectWithYield()
                {
                    return this.CreateObject();
                },
                /**
                 * Creates a detached catalogue through its existing graph-values boundary.
                 * @returns {CjsAvatarNextLibrary} The hydrated library.
                 */
                CreateObject()
                {
                    return libraryFromValues(values);
                }
            };
        };
        this._loaders.displaced.set(extension, CjsLoadingObject.getObjectLoader(extension));
        CjsLoadingObject.registerObjectBuilder(extension, loader);
        this._loaders.registered.set(extension, loader);
        sourceLoaders.set(loader, { owner: this._loaders, extension });
    }

    /**
     * Restores displaced loaders only while this manager's registration still owns the extension.
     * @returns {void}
     */
    _UnregisterSources()
    {
        if (this._loaders === null) return;
        this._loaders.active = false;
        const { displaced, registered } = this._loaders;
        for (const [ extension, loader ] of registered)
        {
            if (CjsLoadingObject.getObjectLoader(extension) !== loader) continue;
            let before = displaced.get(extension);
            while (sourceLoaders.has(before))
            {
                const previous = sourceLoaders.get(before);
                if (previous.owner.active) break;
                before = previous.owner.displaced.get(previous.extension);
            }
            if (before === null) CjsLoadingObject.objectLoaders.delete(extension);
            else CjsLoadingObject.registerObjectLoader(extension, before);
        }
        this._loaders = null;
    }
}
