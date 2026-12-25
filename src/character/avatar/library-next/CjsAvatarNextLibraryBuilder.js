import { blue } from "#blue";
import * as CcpLog from "#logging";
import "../../model/catalog/CjsAvatarPartMetaData.js";
import "../../model/catalog/CjsProjectedDecal.js";
import "../../model/catalog/CjsCharacterModifier.js";
import "../../model/catalog/CjsCharacterPart.js";
import "../../model/source/CjsCharacterAnimationData.js";
import "../../model/source/CjsCharacterAnimationDataEntry.js";
import "../../model/source/CjsCharacterAnimationInfo.js";
import "../../model/source/CjsCharacterAnimationInfoEntry.js";
import "../../model/source/CjsCharacterAnimationOffset.js";
import "../../model/source/CjsCharacterAnimationOffsets.js";
import "../../model/source/CjsCharacterAttributes.js";
import "../../model/source/CjsCharacterBackground.js";
import "../../model/source/CjsCharacterBaseColor.js";
import "../../model/source/CjsCharacterBindPose.js";
import "../../model/source/CjsCharacterBlendShapes.js";
import "../../model/source/CjsCharacterCamera.js";
import "../../model/source/CjsCharacterColorVariation.js";
import "../../model/source/CjsCharacterCurveCacheList.js";
import "../../model/source/CjsCharacterCurveSetMetadata.js";
import "../../../global/data/CjsDataString.js";
import "../../../global/data/CjsDataDouble.js";
import "../../model/source/CjsCharacterFaceMapping.js";
import "../../model/source/CjsCharacterFaceMappingEntry.js";
import "../../model/source/CjsCharacterFaceTweakSettings.js";
import "../../model/source/CjsCharacterFemale.js";
import "../../model/source/CjsCharacterField.js";
import "../../model/source/CjsCharacterFieldSet.js";
import "../../model/source/CjsCharacterFieldTri.js";
import "../../model/source/CjsCharacterFieldTriangle.js";
import "../../model/source/CjsCharacterFieldTriCorner.js";
import "../../model/source/CjsCharacterFieldVertexData.js";
import "../../model/source/CjsCharacterFieldVertexPosition.js";
import "../../model/source/CjsCharacterHookNames.js";
import "../../model/source/CjsCharacterKeymap.js";
import "../../model/source/CjsCharacterLightRig.js";
import "../../model/source/CjsCharacterMale.js";
import "../../model/source/CjsCharacterMaterial.js";
import "../../model/source/CjsCharacterMaterialSet.js";
import "../../model/source/CjsCharacterModifierNames.js";
import "../../model/source/CjsCharacterMovementState.js";
import "../../model/source/CjsCharacterMovementStates.js";
import "../../model/source/CjsCharacterPose.js";
import "../../model/source/CjsCharacterPoseTransform.js";
import "../../model/source/CjsCharacterPosition.js";
import "../../model/source/CjsCharacterPost.js";
import "../../model/source/CjsCharacterPostBaseNames.js";
import "../../model/source/CjsCharacterPreset.js";
import "../../model/source/CjsCharacterRecipe.js";
import "../../model/source/CjsCharacterRecipeModifier.js";
import "../../model/source/CjsCharacterScene.js";
import "../../model/source/CjsCharacterSceneCharacter.js";
import "../../model/source/CjsCharacterSculptingLimit.js";
import "../../model/source/CjsCharacterSculptingLimits.js";
import "../../model/source/CjsCharacterStaticState.js";
import "../../model/source/CjsCharacterTransition.js";
import "../../model/source/CjsCharacterType.js";
import "../../model/resources/CjsCharacterClip.js";
import "../../model/resources/CjsCharacterGState.js";
import "../../model/resources/CjsCharacterNamedValue.js";
import "../../model/resources/CjsCharacterRig.js";
import "../../model/resources/CjsCharacterTexture.js";
import { CjsCharacterLibraryConfiguration } from "../data/CjsCharacterLibraryConfiguration.js";
import { CjsCharacterTextureRoles } from "../data/CjsCharacterTextureRoles.js";
import { CjsAvatarNextLibrary } from "./CjsAvatarNextLibrary.js";
import { CjsAvatarNextPartData } from "./CjsAvatarNextPartData.js";
import { CjsAvatarNextPartDataListEntry } from "./CjsAvatarNextPartDataListEntry.js";
import { CjsAvatarNextPartDataPaletteListEntry } from "./CjsAvatarNextPartDataPaletteListEntry.js";
import { CjsAvatarNextPartDataPatternListEntry } from "./CjsAvatarNextPartDataPatternListEntry.js";
import { itemFromValues, itemAs, partSets, validateLibraryComplete } from "./copyItem.js";
import { CjsDataColor } from "../../../global/data/CjsDataColor.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";
import { CjsDataDouble } from "../../../global/data/CjsDataDouble.js";

/**
 * Turns indexed character sources into the character catalogue, without requesting files itself.
 * Modelled on: EveSOFDataMgr::SetData (trinity/trinity/Eve/SpaceObjectFactory/EveSOFDataMgr.cpp:514-588)
 * Character YAML decoding stays in CjsCharacterObjectBuilder; the manager owns every resMan request.
 */
export class CjsAvatarNextLibraryBuilder
{
    /** Stable identity for this non-graph helper. */
    static className = "CjsAvatarNextLibraryBuilder";

    /** The library being built. */
    library = new CjsAvatarNextLibrary();

    /** Source-format declarations read from the library's generic. */
    configuration = null;

    /** Source kinds by canonical resource path. */
    sourceKinds = new Map();

    /** Sorted indexed paths, including path-only texture and model records. */
    _paths = [];

    /** The generic's texture-role tables in the path decoder's shape. */
    _roles = null;

    /**
     * Emits materialized catalogue content as graph values for a prebuilt document.
     * A caller may supply a selected-content catalogue; included unresolved rows are never discarded.
     * @param {CjsAvatarNextLibrary} library The catalogue to emit.
     * @returns {object} Persisted content with its types and references, without class-owned rules or session guids.
     */
    static getValues(library)
    {
        validateLibraryComplete(library);
        return library.GetValues({ skipGUIDs: true });
    }

    /**
     * Builds unloaded lists from blue.paths; no content is requested.
     * @returns {CjsAvatarNextLibrary} The library with its source listings.
     */
    BuildListing()
    {
        const library = this.library;
        this.configuration = new CjsCharacterLibraryConfiguration(library.generic);
        const excluded = new Set();
        for (const root of this.configuration.roots)
            for (const pattern of this.configuration.excludes)
                for (const path of blue.paths.Filter(root, pattern)) excluded.add(path);
        // Static table names are deliberately not indexed or read by this builder.
        for (const row of this.configuration.getRows())
        {
            if (row.kind === "staticResources") continue;
            for (const path of blue.paths.Filter(row.match))
                if (!excluded.has(path)) this.sourceKinds.set(path, row.kind);
        }
        this._paths = Array.from(this.sourceKinds.keys()).sort();
        this._roles = CjsAvatarNextLibraryBuilder.textureRoles(library.generic);
        for (const owner of [ library.female, library.male ])
        {
            for (const set of partSets(owner))
            {
                const prefix = owner.foundation.root + set.folder + "/";
                let paths = [];
                switch (set.options)
                {
                    case CjsAvatarNextPartData.Options.TYPE:
                        paths = this._Below(prefix).filter(path => this.sourceKinds.get(path) === "types");
                        break;
                    case CjsAvatarNextPartData.Options.FOLDER:
                        paths = Array.from(new Set(this._Below(prefix).filter(path => path.slice(prefix.length).includes("/"))
                            .map(path => prefix + path.slice(prefix.length).split("/")[0])));
                        break;
                    case CjsAvatarNextPartData.Options.SELF:
                        if (this._Below(prefix).length) paths = [ prefix.slice(0, -1) ];
                        break;
                }
                const names = paths.map(path => CjsAvatarNextLibraryBuilder.nameFromPath(path));
                const counts = new Map();
                for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
                paths.forEach((path, index) =>
                {
                    const entry = new CjsAvatarNextPartDataListEntry();
                    entry.name = counts.get(names[index]) === 1 ? names[index] : path.slice(prefix.length).replace(/\.type$/u, "").replace("/types/", "/");
                    entry.path = path;
                    set.listing.push(entry);
                });
            }
        }
        for (const path of this._paths)
        {
            if (this.sourceKinds.get(path) === "colorVariations" && path.includes("/" + library.generic.sharedPaletteFolder + "/"))
            {
                const entry = new CjsAvatarNextPartDataPaletteListEntry();
                entry.name = path;
                entry.path = path;
                library.palettes.listing.push(entry);
            }
        }
        for (const path of blue.paths.Filter(library.generic.patternFolder + "*" + library.generic.patternSuffix))
        {
            const entry = new CjsAvatarNextPartDataPatternListEntry();
            entry.name = path.slice(library.generic.patternFolder.length, -library.generic.patternSuffix.length);
            entry.path = path;
            library.patterns.listing.push(entry);
        }
        return library;
    }

    /**
     * Builds every listed record through the same door used by lazy Fetch, then its foundation/body and garment supports.
     * Owners without archetypes do not request body content; skipped items remain listed and retryable.
     * @param {CjsAvatarNextDataMgr} manager The source-file owner.
     * @returns {Promise<void>}
     */
    async BuildAll(manager)
    {
        for (const owner of [ this.library.female, this.library.male ])
            for (const set of partSets(owner))
                for (const entry of set.listing) entry.item = await this.BuildItem(manager, set.itemClass, entry, set, owner);
        for (const owner of [ this.library.female, this.library.male ])
        {
            for (const entry of owner.archetype.listing) await manager.LoadFoundationData(owner, entry.name);
            if (owner.archetype.listing.length !== 0) await manager.LoadBodyData(owner);
            for (const set of partSets(owner))
                if (set.maps === CjsAvatarNextPartData.Maps.GARMENT)
                    for (const entry of set.listing)
                        if (entry.item !== null) await manager.LoadWearableData(owner, entry.item);
        }
        for (const entry of this.library.palettes.listing) entry.item = await this.BuildItem(manager, "CjsAvatarNextPartDataColor", entry);
        for (const entry of this.library.patterns.listing) entry.item = await this.BuildItem(manager, "CjsAvatarNextPartDataPattern", entry);
    }

    /**
     * Builds one typed item, palette or path-only pattern from its listing entry.
     * @param {CjsAvatarNextDataMgr} manager The source-file owner.
     * @param {string} itemClass The registered output class.
     * @param {object} entry The listing entry.
     * @param {CjsAvatarNextPartDataList|null} [set=null] The actual list, null for shared records.
     * @param {CjsAvatarNextLibrarySex|null} [owner=null] The sex owning these records.
     * @returns {Promise<object|null>} A new record, or null when its set's failure rule skips it.
     */
    async BuildItem(manager, itemClass, entry, set = null, owner = null)
    {
        if (itemClass === "CjsAvatarNextPartDataColor") return this._Color(manager, entry.path, entry.name);
        if (itemClass === "CjsAvatarNextPartDataPattern") return itemFromValues(itemClass, {
            name: entry.name, layer1: { textureName: entry.name, textureResFilePath: entry.path }
        });
        if (itemClass === "CjsAvatarNextFoundationPartItem") return this._FoundationPart(manager, entry, owner);
        try { return await this._Part(manager, set, entry, owner); }
        catch (error)
        {
            if (set.partFailure !== CjsAvatarNextPartData.PartFailure.SKIP) throw error;
            CcpLog.CCP_LOGERR("Character library: skipped %s: %s", entry.path, error.message);
            return null;
        }
    }

    /**
     * Reads a required typed source through the manager.
     * @param {CjsAvatarNextDataMgr} manager The source-file owner.
     * @param {string} path The canonical source path.
     * @returns {Promise<object>} The source record.
     */
    async _Read(manager, path)
    {
        const record = await manager.LoadSourceData(path);
        if (record === null) throw new Error("Character source did not load: " + path);
        return record;
    }

    /**
     * Resolves a part's variation, metadata, maps and colours into its own item class.
     * @param {CjsAvatarNextDataMgr} manager The source-file owner.
     * @param {CjsAvatarNextPartData} set The part type's rules.
     * @param {CjsAvatarNextPartDataListEntry} entry The listing entry.
     * @param {CjsAvatarNextLibrarySex} owner The sex owning these records.
     * @returns {Promise<CjsAvatarNextPartDataItem>} A new item.
     */
    async _Part(manager, set, entry, owner)
    {
        const root = owner.foundation.root;
        let base = entry.path, variation = "", colorVariant = "", option = entry.path;
        if (set.options === CjsAvatarNextPartData.Options.TYPE)
        {
            const type = await this._Read(manager, entry.path);
            base = root + type.partPath.toLowerCase();
            variation = type.variation.toLowerCase();
            colorVariant = type.colorVariant.toLowerCase();
            option = entry.path.slice(0, entry.path.lastIndexOf("/types/"));
        }
        const folders = this._Folders(base, variation);
        const baseMetadata = await this._Metadata(manager, [ base + "/" ]);
        const metadata = await this._Metadata(manager, folders);
        const item = itemFromValues(set.itemClass, { name: entry.name, typeID: entry.typeID === null ? null : entry.typeID.GetValues(),
            folder: base.slice(root.length), variation,
            model: itemAs(set, "CjsAvatarNextPartDataArchetype") === null ? this._Model(folders) : this._FoundationModel(owner, base) });
        if (set.requiresModel && item.model === "") throw new Error("Required part model is absent: " + base);
        this._ApplyMetadata(item, metadata);
        let accessoryFolders = folders;
        if (set.maps === CjsAvatarNextPartData.Maps.ACCESSORY)
        {
            const extra = baseMetadata === null ? "" : baseMetadata.alternativeTextureSourcePath.toLowerCase().replace(/\/$/u, "");
            accessoryFolders = Array.from(new Set([ ...folders, ...(extra ? [ root + extra + "/" ] : []), option + "/" ]));
            item.partPath = base.slice(root.length);
            item.textureSource = extra;
        }
        if (set.occlusionSource === CjsAvatarNextPartData.OcclusionSource.BASE)
        {
            const utility = this.library.generic.utilityShapeFolder + "/";
            item.occludes.Remove(-1);
            if (baseMetadata !== null) for (const value of baseMetadata.occludesModifiers)
            {
                const str = value.path.toLowerCase();
                if (!str.startsWith(utility)) item.occludes.Append(itemFromValues("CjsAvatarNextDataString", { str }));
            }
        }
        item.maps.Remove(-1);
        for (const value of this._Maps(set, base, option, variation, folders, accessoryFolders, item.dependants.map(row => root + row.str + "/")))
            item.maps.Append(itemFromValues("CjsAvatarNextPartDataMap", value));
        await this._Palettes(manager, set, entry, item, base, option, variation, colorVariant, accessoryFolders, owner);
        await this._Specific(manager, set, entry, item, base, folders, metadata, owner);
        return item;
    }

    /**
     * Copies decoded metadata into the existing typed item fields. Each weight is a CjsDataDouble pointer that sources always fill (the modifier's weight defaults to 1); null only for a value never set.
     * @param {CjsAvatarNextPartDataItem} item The item being populated.
     * @param {object|null} metadata Its decoded source, or null when absent.
     * @returns {void}
     */
    _ApplyMetadata(item, metadata)
    {
        if (metadata !== null)
        {
            item.numColorAreas = metadata.numColorAreas;
            for (const key of Object.keys(item.flags)) item.flags[key] = metadata[key];
            const utility = this.library.generic.utilityShapeFolder + "/";
            for (const [source, ordinary, shapes, dependant] of [
                [metadata.dependantModifiers, item.dependants, item.shapes.requests, true],
                [metadata.occludesModifiers, item.occludes, item.shapes.occlusions, false]
            ]) for (const modifier of source)
            {
                const path = modifier.path.toLowerCase();
                const record = itemFromValues("CjsAvatarNextPartDataModifier", { path, weight: { _type: "CjsDataDouble", value: modifier.weight } });
                if (path.startsWith(utility)) shapes.push(record);
                else
                {
                    if (!ordinary.some(row => row.str === path)) ordinary.Append(itemFromValues("CjsAvatarNextDataString", { str: path }));
                    if (dependant) item.dependantParts.push(record);
                }
            }
        }
    }

    /**
     * Adds one supporting folder to its owner's lazy listing, using its full relative identity.
     * @param {CjsAvatarNextLibrarySex} owner The owning sex.
     * @param {string} folder The full folder below its paperdoll root.
     * @returns {void}
     */
    ListFoundationPart(owner, folder)
    {
        const path = owner.foundation.root + folder;
        if (this._Direct(path + "/").length === 0) throw new Error("Missing foundation part " + folder);
        const entry = new CjsAvatarNextPartDataListEntry();
        entry.name = folder;
        entry.path = path;
        owner.parts.listing.push(entry);
    }

    /**
     * Lists the nude carriers and direct model folders in the declared garment-body categories.
     * These use the existing sex-owned supporting records; nested variation folders are not additional carriers.
     * @param {CjsAvatarNextLibrarySex} owner The selected sex owner.
     * @returns {void}
     */
    ListBodyParts(owner)
    {
        const rules = this.library.generic.foundation, root = owner.foundation.root;
        const folders = rules.bodyCarriers.map(row => row.path);
        for (const category of rules.bodyCarrierGarmentDependants)
        {
            const prefix = root + category.str + "/", names = new Set();
            for (const path of this._Below(prefix))
            {
                const rest = path.slice(prefix.length).split("/");
                if (rest.length === 2 && /\.(red|black)$/u.test(rest[1]) && !/_lod\d+\.(red|black)$/u.test(rest[1]))
                    names.add(category.str + "/" + rest[0]);
            }
            for (const name of Array.from(names).sort()) folders.push(name);
        }
        for (const folder of folders) if (!owner.parts.Has(folder)) this.ListFoundationPart(owner, folder);
    }

    /**
     * Lists required wearable/dependency bases and indexed selected-variation folders.
     * Each record retains its full folder identity, including the variation suffix.
     * @param {CjsAvatarNextLibrarySex} owner The selected sex owner.
     * @param {CjsAvatarNextPartDataItem} item The selected wearable.
     * @returns {void}
     */
    ListWearableParts(owner, item)
    {
        for (const folder of [ item.folder, ...item.dependants.map(row => row.str) ])
        {
            if (!owner.parts.Has(folder)) this.ListFoundationPart(owner, folder);
            if (item.variation === "") continue;
            const variation = folder + "/" + item.variation;
            if (!owner.parts.Has(variation) && this._Direct(owner.foundation.root + variation + "/").length !== 0)
                this.ListFoundationPart(owner, variation);
        }
    }

    /**
     * Builds one supporting folder without wearable selection or a synthetic .type option.
     * @param {CjsAvatarNextDataMgr} manager The source-file owner.
     * @param {CjsAvatarNextPartDataListEntry} entry The full folder identity and resource path.
     * @param {CjsAvatarNextLibrarySex} owner The owning sex.
     * @returns {Promise<CjsAvatarNextFoundationPartItem>} The supporting content record.
     */
    async _FoundationPart(manager, entry, owner)
    {
        const metadata = await this._Metadata(manager, [ entry.path + "/" ]);
        const item = itemFromValues("CjsAvatarNextFoundationPartItem", {
            name: entry.name, folder: entry.name, model: this._FoundationModel(owner, entry.path),
            maps: this._FoundationMaps(entry.path),
            metadataResFilePath: this._MetadataPath([ entry.path + "/" ]),
            alternativeTextureSourcePath: metadata === null ? "" : metadata.alternativeTextureSourcePath
        });
        this._ApplyMetadata(item, metadata);
        return item;
    }

    /**
     * Selects the declared generic head model or the sole direct foundation model; ambiguity fails.
     * @param {CjsAvatarNextLibrarySex} owner The owning sex and its foundation configuration.
     * @param {string} base The absolute folder resource path without a trailing slash.
     * @returns {string} The model path, or empty when a non-head folder has no model.
     */
    _FoundationModel(owner, base)
    {
        const models = Array.from(new Set(this._Direct(base + "/").filter(path => /\.(red|black)$/u.test(path))
            .map(path => path.replace(/\.red$/u, ".black"))));
        if (base === owner.foundation.root + owner.foundation.genericHead)
        {
            const model = base + "/" + this.library.generic.foundation.headModel;
            if (!models.includes(model)) throw new Error("Missing configured foundation head model " + model);
            return model;
        }
        if (models.length > 1) throw new Error("Ambiguous foundation model " + base);
        return models.length === 0 ? "" : models[0];
    }

    /**
     * Validates the first authored archetype definition before normalizing its folder content.
     * @param {CjsAvatarNextDataMgr} manager The source-file owner.
     * @param {string} base The archetype's absolute folder resource path.
     * @param {string} folder Its relative folder identity.
     * @returns {Promise<void>}
     */
    async _ValidateFoundationType(manager, base, folder)
    {
        const path = this._Below(base + "/types/").find(path => this.sourceKinds.get(path) === "types");
        if (path === undefined) return;
        const type = await this._Read(manager, path);
        if (type.variation !== "" || type.colorVariant !== "" || type.bloodlineIDs.length !== 0)
            throw new Error("Unsupported foundation definition");
        if (type.partPath.toLowerCase() !== folder) throw new Error("Foundation type " + path + " names " + type.partPath + ", not " + folder);
    }

    /**
     * Finds the first authored metadata in variation-before-base order.
     * @param {CjsAvatarNextDataMgr} manager The source-file owner.
     * @param {string[]} folders Folders ending in a slash.
     * @returns {Promise<object|null>} Its metadata, or null when none is listed.
     */
    async _Metadata(manager, folders)
    {
        const path = this._MetadataPath(folders);
        return path === "" ? null : this._Read(manager, path);
    }

    /**
     * Identifies the selected metadata file independently of source-record storage defaults.
     * @param {string[]} folders Variation-before-base folders, ending in a slash.
     * @returns {string} The indexed source path; empty when metadata is absent.
     */
    _MetadataPath(folders)
    {
        for (const folder of folders)
            if (this.sourceKinds.has(folder + "metadata.yaml")) return folder + "metadata.yaml";
        return "";
    }

    /**
     * Builds the additional fields declared by particular item classes.
     * @param {CjsAvatarNextDataMgr} manager The source-file owner.
     * @param {CjsAvatarNextPartData} set The set's rules.
     * @param {object} entry The listing entry.
     * @param {object} item The item under construction.
     * @param {string} base Its part folder.
     * @param {string[]} folders Variation and base folders.
     * @param {object|null} metadata Selected metadata.
     * @param {CjsAvatarNextLibrarySex} owner The sex owning these records.
     * @returns {Promise<void>}
     */
    async _Specific(manager, set, entry, item, base, folders, metadata, owner)
    {
        if (itemAs(item, "CjsAvatarNextPartDataSkinItem") !== null)
            for (const path of this._Direct(base + "/").filter(path => path.endsWith(".base")))
            {
                const source = await this._Read(manager, path);
                item.bases.push(itemFromValues("CjsDataVector4", { name: CjsAvatarNextLibraryBuilder.nameFromPath(path), value: Array.from(source.value) }));
            }
        if (itemAs(item, "CjsAvatarNextPartDataTattooItem") !== null)
        {
            const path = this._Direct(base + "/").find(path => path.endsWith(".proj"));
            if (path !== undefined) item.projection = await this._Read(manager, path);
        }
        if (itemAs(item, "CjsAvatarNextPartDataHairItem") !== null)
        {
            item.lod2Replacement = metadata === null ? "" : metadata.lod2Replacement;
            item.lods = Array.from(new Set(folders.flatMap(folder => blue.paths.Filter(folder + "*_lod*.gr2")
                .filter(path => path.lastIndexOf("/") === folder.length - 1))));
            // Physics files remain excluded by the current source configuration; no physics reader is introduced.
        }
        if (itemAs(item, "CjsAvatarNextPartDataBeardItem") !== null)
            item.furModel = folders.map(folder => folder + set.effectFile).find(path => this._HasModel(path)) ?? "";
        if (itemAs(item, "CjsAvatarNextPartDataArchetypeItem") !== null)
        {
            await this._ValidateFoundationType(manager, base, item.folder);
            item.metadataResFilePath = this._MetadataPath(folders);
            item.alternativeTextureSourcePath = metadata === null ? "" : metadata.alternativeTextureSourcePath;
            const root = owner.foundation.root, prefix = root + set.bloodlineHeadFolder + "/";
            const heads = [];
            for (const path of this._Below(prefix).filter(path => path.endsWith("/metadata.yaml") && path.slice(prefix.length).split("/").length === 2))
            {
                const source = await this._Read(manager, path);
                if (source.dependantModifiers.some(value => value.path.toLowerCase() === base.slice(root.length))) heads.push(path.slice(root.length, -"/metadata.yaml".length));
            }
            if (heads.length > 1) throw new Error("Archetype has more than one head: " + base);
            if (heads.length === 1)
            {
                item.head = heads[0];
                item.bloodlineName = new RegExp(set.bloodlinePattern, "u").exec(heads[0])[0];
                const code = new RegExp(set.morphTargetPattern, "u").exec(CjsAvatarNextLibraryBuilder.nameFromPath(base));
                if (code === null) throw new Error("Archetype names no morph target: " + base);
                item.morphTarget = (set.morphTargetUpperCase ? code[1].toUpperCase() : code[1]) + set.morphTargetSuffix;
            }
        }
    }

    /**
     * Builds a colour record while keeping palette placement separate from shared pattern layers.
     * @param {CjsAvatarNextDataMgr} manager The source-file owner.
     * @param {string} path The colour source path.
     * @param {string} name Its catalogue identity.
     * @returns {Promise<CjsAvatarNextPartDataColor>} The detached colour record.
     */
    async _Color(manager, path, name)
    {
        const source = await this._Read(manager, path);
        const item = itemFromValues("CjsAvatarNextPartDataColor", {});
        item.name = name;
        for (const key of [ "color1", "color2", "color3", "specularColor1", "specularColor2", "specularColor3" ]) item[key] = source[key].slice();
        item.pattern = source.pattern.toLowerCase();
        for (const key of [ "patternColor1", "patternColor2", "patternColor3", "patternAreaColor2", "patternAreaColor3" ])
            item[key] = CjsDataColor.from({ value: Array.from(source[key]) });
        item.patternTransform = CjsDataVector4.from({ value: Array.from(source.patternTransform) });
        item.patternRotation = CjsDataDouble.from({ value: source.patternRotation });
        return item;
    }

    /**
     * Resolves type-selected colours, otherwise keeps the palette options the folder offers.
     * @param {CjsAvatarNextDataMgr} manager The source-file owner.
     * @param {CjsAvatarNextPartData} set The palette rules.
     * @param {object} entry The listing entry.
     * @param {object} item The item to fill.
     * @param {string} base The referenced part folder.
     * @param {string} option The folder containing the .type file.
     * @param {string} variation The selected variation.
     * @param {string} colorVariant The .type's colour name, or empty.
     * @param {string[]} accessoryFolders The accessory source folders.
     * @param {CjsAvatarNextLibrarySex} owner The sex owning these records.
     * @returns {Promise<void>}
     */
    async _Palettes(manager, set, entry, item, base, option, variation, colorVariant, accessoryFolders, owner)
    {
        const own = this._Colors(option + "/"), root = owner.foundation.root;
        const shared = this._Colors(root + set.folder + "/" + this.library.generic.sharedPaletteFolder + "/");
        let paths = [];
        switch (set.palettes)
        {
            case CjsAvatarNextPartData.Palettes.OWN: paths = own; break;
            case CjsAvatarNextPartData.Palettes.SHARED: paths = [ ...own, ...shared ]; break;
            case CjsAvatarNextPartData.Palettes.VARIANT:
                paths = own.some(path => CjsAvatarNextLibraryBuilder.nameFromPath(path) === colorVariant) ? own : shared;
                break;
            case CjsAvatarNextPartData.Palettes.FOLDERS: paths = accessoryFolders.flatMap(folder => this._Colors(folder)); break;
            case CjsAvatarNextPartData.Palettes.STYLES:
            {
                const name = colorVariant || this.library.generic.defaultPalettes[0];
                const chosen = this._Folders(base, variation).flatMap(folder => this._Colors(folder)).find(path => CjsAvatarNextLibraryBuilder.nameFromPath(path) === name);
                if (chosen !== undefined) paths.push(chosen);
                for (const other of set.listing)
                {
                    const source = await this._Read(manager, other.path);
                    const otherName = source.colorVariant.toLowerCase() || this.library.generic.defaultPalettes[0];
                    const found = this._Folders(root + source.partPath.toLowerCase(), source.variation.toLowerCase()).flatMap(folder => this._Colors(folder))
                        .find(path => CjsAvatarNextLibraryBuilder.nameFromPath(path) === otherName);
                    if (found !== undefined) paths.push(found);
                }
                break;
            }
        }
        paths = Array.from(new Set(paths));
        if (set.skipPatternedPalettes)
        {
            const kept = [];
            for (const path of paths) if ((await this._Read(manager, path)).pattern === "") kept.push(path);
            paths = kept;
        }
        if (colorVariant !== "")
        {
            const chosen = paths.find(path => CjsAvatarNextLibraryBuilder.nameFromPath(path) === colorVariant);
            if (chosen !== undefined)
            {
                if (this.library.palettes.Has(chosen)) item.palette = chosen;
                else item.color = await this._Color(manager, chosen, CjsAvatarNextLibraryBuilder.nameFromPath(chosen));
            }
            if (chosen !== undefined) return;
        }
        for (const path of paths)
        {
            const offered = itemFromValues("CjsAvatarNextPartDataPalette", { name: CjsAvatarNextLibraryBuilder.nameFromPath(path) });
            if (this.library.palettes.Has(path)) offered.palette = path;
            else offered.color = await this._Color(manager, path, offered.name);
            item.offeredPalettes.push(offered);
        }
    }

    /**
     * Resolves map paths by the type's rule, preserving all available tiers of every chosen family.
     * Archetype families use the foundation's suffix rules; they are not composed-map names.
     * @param {CjsAvatarNextPartData} set The map rule.
     * @param {string} base The referenced part folder.
     * @param {string} option The .type's own folder.
     * @param {string} variation The authored variation.
     * @param {string[]} folders Variation-before-base folders.
     * @param {string[]} accessoryFolders Accessory folders in search order.
     * @param {string[]} dependants Dependant folders whose cut masks the garment adds.
     * @returns {object[]} Plain map families for hydration.
     */
    _Maps(set, base, option, variation, folders, accessoryFolders, dependants)
    {
        const Maps = CjsAvatarNextPartData.Maps, byStem = new Map();
        const add = (path, role, region) => this._AddMap(byStem, path, role, region);
        if (itemAs(set, "CjsAvatarNextPartDataArchetype") !== null) return this._FoundationMaps(base);
        else if (set.maps === Maps.GARMENT)
        {
            const maps = CjsCharacterTextureRoles.pickGarmentMaps(this._roles, folders, this._Below(base + "/"));
            for (const [name, path] of Object.entries(maps)) if (path !== null)
            {
                const ending = CjsCharacterTextureRoles.splitTier(path)[0].split("_").at(-1);
                const rows = this.library.generic.textureGarmentRoles.filter(row => row.name === name);
                const role = (rows.find(row => row.value === ending) ?? rows[0]).value;
                add(path, role, set.regions[0].value);
            }
            for (const folder of dependants)
            {
                const path = CjsCharacterTextureRoles.pickGarmentMaps(this._roles, [folder], this._Below(folder)).cutMask;
                if (path !== null) add(path, this.library.generic.textureGarmentRoles.find(row => row.name === "cutMask").value, set.regions[0].value);
            }
        }
        else if (set.maps === Maps.ACCESSORY)
        {
            const maps = CjsCharacterTextureRoles.pickAccessoryMaps(this._roles, accessoryFolders, folder => this._Below(folder));
            for (const [region, roles] of Object.entries(maps))
                for (const [role, found] of Object.entries(roles)) if (found !== null) add(found.path, role, region);
        }
        else if (set.maps === Maps.NAME || set.maps === Maps.CATALOG)
        {
            if (set.maps === Maps.CATALOG && variation !== "") throw new Error("Catalog part names a variation: " + base);
            const baseMaps = this._Direct(base + "/").filter(path => path.endsWith(".png"));
            const variantMaps = variation === "" ? baseMaps : this._Direct(base + "/" + variation + "/").filter(path => path.endsWith(".png"));
            if (set.maps === Maps.NAME && variation !== "" && variantMaps.length === 0 && variation !== this.library.generic.defaultVariation)
                throw new Error("Map decal names a variation with no maps: " + base + "/" + variation);
            const names = new Map();
            for (const maps of set.maps === Maps.CATALOG ? [baseMaps] : [baseMaps, variantMaps])
                for (const path of maps)
                {
                    const [stem] = CjsCharacterTextureRoles.splitTier(path);
                    const chosen = CjsCharacterTextureRoles.pickTier(stem + ".png", maps);
                    // Every direct PNG must have a declared role, including names that readFolder would skip.
                    const role = CjsCharacterTextureRoles.lookup(this._roles, chosen);
                    names.set(stem.slice(stem.lastIndexOf("/") + 1), role);
                }
            for (const role of names.values()) add(role.path, role.suffix, role.region);
        }
        else if (set.maps !== "")
        {
            const search = set.maps === Maps.COMPOSED ? [ option + "/" ] : set.maps === Maps.CATALOG ? [ base + "/" ] : folders;
            const names = new Set();
            for (const folder of search)
            {
                const read = CjsCharacterTextureRoles.readFolder(this._roles, folder, this._Below(folder));
                for (const role of read.roles)
                {
                    const name = CjsCharacterTextureRoles.splitTier(role.path)[0].slice(folder.length);
                    if (!names.has(name)) { names.add(name); add(role.path, role.suffix, role.region); }
                }
            }
        }
        return Array.from(byStem.values());
    }

    /**
     * Collects every family and tier matching the shared foundation suffix declarations.
     * @param {string} base The absolute folder resource path without a trailing slash.
     * @returns {object[]} Plain typed-map values; no texture quality is preselected.
     */
    _FoundationMaps(base)
    {
        const byStem = new Map();
        const add = (path, role, region) => this._AddMap(byStem, path, role, region);
        const files = this._Direct(base + "/").filter(path => path.endsWith(".png"));
        for (const { name, value } of this.library.generic.foundation.maps)
        {
            const region = name.slice(0, name.indexOf(".")), role = value.slice(value.lastIndexOf("_") + 1);
            for (const path of files)
                if (CjsCharacterTextureRoles.splitTier(path)[0].endsWith(value)) add(path, role, region);
        }
        return Array.from(byStem.values());
    }

    /**
     * Adds one map family with all its directly indexed tiers, retaining competing families.
     * @param {Map<string,object>} byStem The collected families.
     * @param {string} path A path belonging to the family.
     * @param {string} role The declared role suffix.
     * @param {string} region The declared region.
     * @returns {void}
     */
    _AddMap(byStem, path, role, region)
    {
        const [stem] = CjsCharacterTextureRoles.splitTier(path);
        if (byStem.has(stem + "|" + region)) return;
        const tiers = this._Direct(stem.slice(0, stem.lastIndexOf("/") + 1)).filter(file => file.endsWith(".png") && CjsCharacterTextureRoles.splitTier(file)[0] === stem)
            .map(file => ({ tier: CjsCharacterTextureRoles.splitTier(file)[1].replace(/^_/u, ""), path: file }));
        byStem.set(stem + "|" + region, { role, region, tiers });
    }

    /**
     * The direct non-LOD model, preferring the folder's own name, variation before base.
     * @param {string[]} folders Search folders ending in a slash.
     * @returns {string} A .black object path, or empty.
     */
    _Model(folders)
    {
        for (const folder of folders)
        {
            const models = this._Direct(folder).filter(path => /\.(red|black)$/u.test(path) && !/_lod\d+\.(red|black)$/u.test(path)).map(path => path.replace(/\.red$/u, ".black"));
            if (models.length === 0) continue;
            const own = folder + folder.slice(0, -1).split("/").at(-1) + ".black";
            return models.includes(own) ? own : models[0];
        }
        return "";
    }

    /**
     * Whether a model is indexed under its stored or remote-listing spelling.
     * @param {string} path The .black object path.
     * @returns {boolean} Whether it exists in the index.
     */
    _HasModel(path)
    {
        return this.sourceKinds.has(path) || this.sourceKinds.has(path.replace(/\.black$/u, ".red"));
    }

    /**
     * Variation-before-base folders present in the index.
     * @param {string} base The part folder without a trailing slash.
     * @param {string} variation The variation, or empty.
     * @returns {string[]} Folders ending in a slash.
     */
    _Folders(base, variation)
    {
        const own = base + "/" + variation + "/";
        return variation !== "" && this._Below(own).length ? [ own, base + "/" ] : [ base + "/" ];
    }

    /**
     * Lists indexed paths below a prefix, using its sorted lower bound.
     * @param {string} prefix The prefix, including a trailing slash for folders.
     * @returns {string[]} Matching paths in index order.
     */
    _Below(prefix)
    {
        let low = 0, high = this._paths.length;
        while (low < high)
        {
            const middle = (low + high) >>> 1;
            if (this._paths[middle] < prefix) low = middle + 1;
            else high = middle;
        }
        const result = [];
        for (let i = low; i < this._paths.length && this._paths[i].startsWith(prefix); i++) result.push(this._paths[i]);
        return result;
    }

    /**
     * Lists only files directly inside a folder.
     * @param {string} folder The folder ending in a slash.
     * @returns {string[]} Direct file paths.
     */
    _Direct(folder)
    {
        return this._Below(folder).filter(path => path.lastIndexOf("/") === folder.length - 1);
    }

    /**
     * Lists direct colour sources without reading them.
     * @param {string} folder The folder ending in a slash.
     * @returns {string[]} Colour file paths.
     */
    _Colors(folder)
    {
        return this._Direct(folder).filter(path => this.sourceKinds.get(path) === "colorVariations");
    }

    /**
     * A source's basename without its extension.
     * @param {string} path The canonical source path.
     * @returns {string} Its filename stem, or final folder name.
     */
    static nameFromPath(path)
    {
        return path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/u, "");
    }

    /**
     * Gives the existing texture-path decoder the generic's own tables.
     * @param {CjsAvatarNextLibraryGeneric} generic The library's generic rules.
     * @returns {object} The decoder's role set.
     */
    static textureRoles(generic)
    {
        const garment = {}, table = {};
        for (const row of generic.textureGarmentMaps) (garment[row.name] ??= []).push(row.value);
        for (const role of generic.textureRoles) table[role.name] = {
            families: role.families.map(row => row.str), property: role.property,
            channels: Object.fromEntries(role.channels.map(row => [row.name, row.value])), operation: role.operation,
            inputOf: role.inputOf, plan: role.plan, covered: role.covered, source: role.source, derived: role.derived
        };
        return { regions: generic.textureRegions.map(row => row.str), table, garment };
    }
}
