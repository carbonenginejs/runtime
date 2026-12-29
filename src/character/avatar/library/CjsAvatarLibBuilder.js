import { normalizeResourcePath } from "#utils/path";
import { CjsAvatarLibDataMeshCopy } from "./CjsAvatarLibDataMeshCopy.js";
import { CjsAvatarLibDataUtilityShape } from "./CjsAvatarLibDataUtilityShape.js";
import { blue } from "#blue";
import * as CcpLog from "#logging";
import { CjsCharacterObjectBuilder } from "../../formats/CjsCharacterObjectBuilder.js";
import "../../model/source/CjsCharacterType.js";
import "../../model/source/CjsCharacterColorVariation.js";
import "../../model/catalog/CjsAvatarPartMetaData.js";
import { CjsAvatarLibData } from "./CjsAvatarLibData.js";
import { CjsAvatarLibDataColorSet } from "./CjsAvatarLibDataColorSet.js";
import { CjsAvatarLibDataMap } from "./CjsAvatarLibDataMap.js";
import { CjsAvatarLibDataPart } from "./CjsAvatarLibDataPart.js";
import defaults from "./defaults/defaultLibrary.json" with { type: "json" };

/** The source layout is separate from the document of part types the library installs. */
const sources = {
    archetype: { folder: "archetypes", head: true },
    hair: { folder: "hair", shared: "hair/colors" },
    topinner: { carrier: "torso_nude", sleeves: [ "dependants/sleevesupper", "dependants/sleeveslower" ] },
    bottominner: { carrier: "legs_nude" },
    hands: { carrier: "hands_nude" },
    feet: { folder: "feet", carrier: "feet_nude", masks: "dependants/bootmasks/" }
};

const { generic } = defaults;
for (const name of [ generic.browCarrier, ...generic.bodyCarrierGarmentDependants ]) sources[name] = { pieces: true };
for (const row of generic.meshDependants) sources[row.path.slice(0, row.path.lastIndexOf("/"))] = { versions: row.path };

const tiers = [ "_4k", "_512", "_256" ];
const bodyModels = { female: "basenude/basenude.black", male: "topinner/torso_nude/torso_nude.black" };
const lashFolder = "makeup/eyelashes/eyelashes_01";
const lashes = { colorize_head_l: "lash_detail", colorize_head_z: "lash_zones", comp_head_s: "lash_specular" };

/** Character text records consumed by this library, with the tuple slots in file order. */
const formats = {
    kinds: {
        type: { className: "CjsCharacterType", envelope: true, slots: [ "partPath", "variation", "colorVariant", "bloodlineIDs" ] },
        color: { className: "CjsCharacterColorVariation" },
        yaml: { className: "paperDoll.AvatarPartMetaData" }
    },
    tagNames: {},
    sourceLists: {
        CjsCharacterColorVariation: {
            colors: [ "color1", "color2", "color3" ],
            specularColors: [ "specularColor1", "specularColor2", "specularColor3" ],
            patternColors: [ "patternColor1", "patternColor2", "patternColor3", "patternAreaColor2", "patternAreaColor3", "patternTransform", "patternRotation" ]
        }
    },
    getRows: () => Object.keys(formats.kinds).map(kind => ({ kind, match: "*." + kind }))
};

/**
 * The paper doll's logical root, including its trailing slash.
 * @param {string} sex The sex.
 * @returns {string} The root path.
 */
function root(sex)
{
    return "res:/graphics/character/" + sex + "/paperdoll/";
}

/**
 * The last segment of a resource or part path.
 * @param {string} path The resource or part path.
 * @returns {string} Its last segment.
 */
function leaf(path)
{
    return path.slice(path.lastIndexOf("/") + 1);
}

/**
 * Read a text record or the inert model the factory copies. LoadObjectWithoutInitialize passes
 * LDOBJ_DONT_INITIALIZE to LoadObject. Reader failures return null, but a rejected tuple throws during creation.
 * @param {string} path The resource path.
 * @returns {Promise<object|null>} The authored record or null.
 */
async function load(path)
{
    try
    {
        const record = path.endsWith(".black")
            ? await blue.resMan.LoadObjectWithoutInitialize(path)
            : await blue.resMan.LoadObject(path, undefined, CjsCharacterObjectBuilder.getLoadOptions(path));
        return record ?? skip(path);
    }
    catch (error)
    {
        CcpLog.CCP_LOGWARN("Character library: cannot prepare %s (%s)", path, error.message);
        return null;
    }
}

/**
 * An unusable item leaves the other items available.
 * @param {string} path The failed source.
 * @returns {null} No item.
 */
function skip(path)
{
    CcpLog.CCP_LOGWARN("Character library: cannot prepare %s", path);
    return null;
}

/**
 * Compare three diffuse and three specular RGBA tuples, including gloss.
 * @param {CjsAvatarLibDataColorSet} a The installed set.
 * @param {CjsAvatarLibDataColorSet} b The candidate.
 * @returns {boolean} Every channel differs by at most 1e-6.
 */
function sameColors(a, b)
{
    for (let i = 0; i < 3; i++)
    {
        for (let j = 0; j < 4; j++)
        {
            if (Math.abs(a.colors[i].value[j] - b.colors[i].value[j]) > 1e-6 ||
                Math.abs(a.specularColors[i].value[j] - b.specularColors[i].value[j]) > 1e-6) return false;
        }
    }
    return true;
}

/**
 * A tier file cannot substitute for its absent base. A DDS beside a PNG tier family is a different format.
 * @param {string[]} files The folder entries.
 * @param {string} [dir] Folder for missing base diagnostics during preparation.
 * @returns {string[]} The base map names.
 */
function textures(files, dir)
{
    if (dir)
    {
        const missing = new Set();
        for (const file of files)
        {
            const base = file.replace(/_(4k|512|256)\.png$/u, ".png");
            if (base !== file && !files.includes(base)) missing.add(base);
        }
        for (const name of missing) skip(dir + "/" + name);
    }
    return files.filter(file => file.endsWith(".png") && !/_(4k|512|256)\.png$/u.test(file));
}

/**
 * The folder's own model, or the first full-detail model. Remote directory lists spell .black as .red.
 * @param {string} folder The folder path.
 * @param {string[]} files The folder entries.
 * @returns {string} The model path, or an empty string if none is authored.
 */
function model(folder, files)
{
    const names = files.filter(file => /\.(red|black)$/u.test(file) && !/_lod\d+\./u.test(file))
        .map(file => file.replace(/\.red$/u, ".black")).sort();
    const own = leaf(folder) + ".black";
    return names.length ? folder + "/" + (names.includes(own) ? own : names[0]) : "";
}

/**
 * Add a texture only once. A variation precedes its base, and a part precedes its dependants.
 * @param {CjsAvatarLibDataPart} part The part receiving the map.
 * @param {string} name The map role.
 * @param {string} path The base texture path.
 * @param {string[]} files Names in the same source folder.
 * @returns {void}
 */
function addMap(part, name, path, files)
{
    if (part.maps.some(map => map.name === name)) return;
    const map = new CjsAvatarLibDataMap();
    map.name = name;
    map.resFilePath = path;
    const file = leaf(path);
    map.tiers = tiers.filter(tier => files.includes(file.slice(0, -4) + tier + file.slice(-4)));
    part.maps.push(map);
}

/**
 * Name composition, accessory and garment textures as the library's role decoder expects.
 * @param {string} file The base file.
 * @param {string} path The part path.
 * @returns {string} The authored role.
 */
function role(file, path)
{
    const name = file.slice(0, -4);
    if (path.startsWith("accessories/"))
    {
        const suffix = name.slice(name.lastIndexOf("_") + 1);
        const region = generic.textureRegions.find(value => name.endsWith(value + "_" + suffix));
        return (region ?? "acc") + "_" + suffix;
    }
    if (/^(comp|colorize)_/u.test(name)) return name.slice(name.indexOf("_") + 1);
    if (name.startsWith(leaf(path) + "_")) return name.slice(leaf(path).length);
    return name;
}

/**
 * Non-utility paths in order, with repeats suppressed.
 * @param {object[]} entries Modifier entries.
 * @returns {string[]} The lower-case part paths.
 */
function pathsOf(entries)
{
    const names = entries.map(entry => entry.path.toLowerCase());
    return [ ...new Set(names.filter(name => !name.startsWith("utilityshapes/"))) ];
}

/**
 * Keep fitting weights separate from part suppression, including negative and zero weights.
 * @param {object[]} entries Modifier entries.
 * @param {object[]} shapes Destination utility rows.
 * @returns {void}
 */
function addShapes(entries, shapes)
{
    for (const entry of entries)
    {
        const path = entry.path.toLowerCase();
        if (!path.startsWith("utilityshapes/")) continue;
        const shape = new CjsAvatarLibDataUtilityShape();
        shape.modifierPath = path;
        shape.targetName = leaf(path);
        shape.weight = entry.weight;
        shapes.push(shape);
    }
}

/**
 * Quantize a mesh's distinct bind positions at ten thousand steps per metre.
 * @param {object} mesh An authored mesh.
 * @returns {Promise<Set<string>>} The position keys. Unreadable geometry contributes no overlap.
 */
async function positions(mesh)
{
    const keys = new Set();
    try
    {
        const raw = await blue.resMan.FetchResource(mesh.geometryResPath, { ex: "raw" });
        const data = raw.IsGood() ? raw.GetGrannyMesh(mesh.meshIndex) : null;
        if (!data) skip(mesh.geometryResPath);
        else
        {
            const values = data.vertex.position;
            for (let i = 0; i < values.length; i += 3)
            {
                keys.add(Math.round(values[i] * 10000) + "," + Math.round(values[i + 1] * 10000) + "," + Math.round(values[i + 2] * 10000));
            }
        }
    }
    catch (error)
    {
        CcpLog.CCP_LOGWARN("Character library: cannot measure %s (%s)", mesh.geometryResPath, error.message);
    }
    return keys;
}

/**
 * Record the maximum per-name overlap as a fraction of distinct garment vertices. Only a builder request
 * keeps the bind positions. The plan receives the fraction and decides which carriers to hide.
 * @param {object} part The item being prepared.
 * @param {object[]} carriers Nude models including any native sleeves.
 * @param {Map} cache Position promises for just this request.
 * @returns {Promise<void>}
 */
async function measure(part, carriers, cache)
{
    const read = mesh =>
    {
        const key = mesh.geometryResPath + "#" + mesh.meshIndex;
        if (!cache.has(key)) cache.set(key, positions(mesh));
        return cache.get(key);
    };
    for (const carrier of carriers)
    {
        if (carrier.partPath === part.partPath) continue;
        let share = 0;
        for (const mesh of part.model.meshes)
        {
            const original = carrier.model.meshes.find(row => row.name === mesh.name);
            if (!original) continue;
            const [ own, source ] = await Promise.all([ read(mesh), read(original) ]);
            let count = 0;
            for (const key of own) if (source.has(key)) count++;
            if (count) share = Math.max(share, count / own.size);
        }
        if (share)
        {
            const copy = new CjsAvatarLibDataMeshCopy();
            copy.carrier = carrier.partPath;
            copy.share = share;
            part.meshCopies.push(copy);
        }
    }
}

/**
 * Take the inert transparent effect of the character-select mesh on the generic head's geometry and index.
 * @param {object} row The sex record.
 * @param {object} head Its generic model.
 * @returns {Promise<object|null>} The authored effect or null.
 */
async function eyeWet(row, head)
{
    const path = "res:/graphics/character/unique/characterselect/deteis" + row.name + "clothing/unique.black";
    const named = head.meshes.filter(mesh => mesh.name === row.eyeWetMesh);
    if (named.length !== 1 || !named[0].transparentAreas.length) return skip(row.eyeWetMesh);
    const reference = await load(path);
    if (!reference) return null;
    if (!reference.visualModel) return skip(path);
    const meshes = reference.visualModel.meshes, wet = named[0];
    const geometry = normalizeResourcePath(wet.geometryResPath);
    const matches = meshes.filter(mesh => mesh.meshIndex === wet.meshIndex && normalizeResourcePath(mesh.geometryResPath) === geometry);
    if (matches.length !== 1 || meshes.filter(mesh => mesh.name === matches[0].name).length !== 1) return skip(path);
    const area = matches[0].transparentAreas[0];
    return area && area.effect ? area.effect : skip(path);
}

/**
 * Builds character library records from the paper doll folders. Listing asks the path service for names only.
 * Both a single request and a full document use the same record reader. Only the full document folds equivalent
 * palettes together, since a single request must be able to name a file without loading the others.
 *
 * Modelled on: CjsLibrarySOF (runtime/src/sof/CjsLibrarySOF.js:30-56)
 */
export class CjsAvatarLibBuilder
{
    /** @type {import("#blue").BluePaths} The path service that lists the available sources. */
    paths = blue.paths;

    /**
     * Register the text formats when installing the library on a resource manager.
     * @param {import("#blue").BlueResMan} resMan The manager that will load the records.
     * @returns {void}
     */
    static registerObjectBuilders(resMan)
    {
        CjsCharacterObjectBuilder.registerObjectBuilders(resMan, path => path.slice(path.lastIndexOf(".") + 1), formats);
    }

    /**
     * List the available part names without reading their files.
     * @param {string} sex The sex.
     * @param {string} partType The category.
     * @returns {Promise<string[]>} The names in source order.
     */
    async ListParts(sex, partType)
    {
        return [ ...this._List(sex, partType).keys() ];
    }

    /**
     * Match a part name to a type file, or the carrier folder itself. Disambiguate both names of a colliding pair.
     * @param {string} sex The sex.
     * @param {string} partType The category.
     * @returns {Map<string,string>} Option names and their sources relative to the paper doll root.
     */
    _List(sex, partType)
    {
        const entries = new Map(), source = sources[partType];
        if (sex !== "female" || !Object.hasOwn(sources, partType)) return entries;
        const base = root(sex);
        if (source.pieces)
        {
            for (const folder of this.paths.GetDirectoryContents(base + partType))
            {
                const path = partType + "/" + folder;
                if (this.paths.IsDirectory(base + path) && model(path, [ ...this.paths.GetDirectoryContents(base + path) ]))
                {
                    entries.set(path, path);
                }
            }
        }
        if (source.versions)
        {
            const dir = base + source.versions;
            const folders = [ "", ...[ ...this.paths.GetDirectoryContents(dir) ].filter(name => /^v\d+$/u.test(name)) ];
            for (const version of folders)
            {
                const path = source.versions + (version ? "/" + version : "");
                if (model(path, [ ...this.paths.GetDirectoryContents(base + path) ])) entries.set(path, path);
            }
        }
        if (source.folder)
        {
            const prefix = base + source.folder + "/";
            const paths = this.paths.Filter(prefix, "**/types/*.type");
            const names = new Set(), repeated = new Set();
            for (const path of paths)
            {
                const name = leaf(path).slice(0, -5);
                if (names.has(name)) repeated.add(name);
                names.add(name);
            }
            for (const path of paths)
            {
                const stem = leaf(path).slice(0, -5);
                let name = repeated.has(stem) ? path.slice(prefix.length, -5).replace("/types/", "/") : stem;
                if (source.head)
                {
                    const folder = path.slice(0, path.lastIndexOf("/types/"));
                    const files = textures([ ...this.paths.GetDirectoryContents(folder) ]);
                    if (![ "head_d.png", "body_d.png" ].every(role => files.filter(f => f.endsWith(role)).length === 1)) continue;
                    name = leaf(folder);
                }
                entries.set(name, path.slice(base.length));
            }
        }
        if (source.carrier)
        {
            const path = partType + "/" + source.carrier;
            if (this.paths.IsDirectory(base + path)) entries.set(source.carrier, path);
        }
        return entries;
    }

    /**
     * Read a single listed part. A missing or unusable source is logged and omitted.
     * @param {string} sex The sex.
     * @param {string} partType The category.
     * @param {string} name The listed part name.
     * @returns {Promise<CjsAvatarLibDataPart|null>} The part or null.
     */
    async BuildPart(sex, partType, name)
    {
        const path = this._List(sex, partType).get(name);
        if (path === undefined) return skip(partType + "/" + name);
        const part = await this._ReadPart(sex, partType, name, path);
        if (part && this._Measures(part)) await measure(part, await this._Carriers(sex), new Map());
        return part;
    }

    /**
     * Resolve the type tuple before looking for geometry, maps or metadata. A carrier has no type tuple.
     * @param {string} sex The sex.
     * @param {string} category The part type.
     * @param {string} name The part name.
     * @param {string} path The relative source.
     * @param {Promise<object[]>} [heads] Bloodline metadata shared by a bulk request.
     * @returns {Promise<CjsAvatarLibDataPart|null>} The prepared part or null.
     */
    async _ReadPart(sex, category, name, path, heads)
    {
        const base = root(sex), source = sources[category], part = new CjsAvatarLibDataPart();
        part.name = name;
        part.category = category;
        part.partPath = path;
        if (source.versions)
        {
            part.partPath = source.versions;
            const suffix = path.slice(source.versions.length);
            part.version = suffix ? Number(suffix.slice(2)) : 0;
        }
        if (path.endsWith(".type"))
        {
            const record = await load(base + path);
            if (!record) return null;
            part.partPath = record.partPath.toLowerCase();
            part.variation = record.variation.toLowerCase();
            part.colorVariant = record.colorVariant.toLowerCase();
        }
        if (source.head)
        {
            if (!this._ReadHead(base, part, defaults[sex].genericHead, await (heads ?? this._LoadHeads(base)))) return null;
            const sleeves = await this._Sleeves(base);
            part.dependants.push(...sleeves);
        }
        else if (!await this._ReadFolder(base, part, source, path)) return null;
        if (part.geometryResFilePath)
        {
            part.model = await load(part.geometryResFilePath);
            if (!part.model) return null;
        }
        return part;
    }

    /**
     * Pick the first metadata file in variant-first order. A missing file is normal, a broken file is not.
     * @param {string} base Paper doll root.
     * @param {string[]} folders Relative folders.
     * @returns {Promise<object|null>} Metadata, an empty record when absent, or null on reader failure.
     */
    async _Metadata(base, folders)
    {
        for (const folder of folders)
        {
            if (this.paths.GetDirectoryContents(base + folder).has("metadata.yaml")) return load(base + folder + "/metadata.yaml");
        }
        return { occludesModifiers: [], dependantModifiers: [], numColorAreas: 0 };
    }

    /**
     * Standard arm pieces come from the torso metadata, independent of a worn garment's version.
     * @param {string} base Paper doll root.
     * @returns {Promise<string[]>} The named sleeve carriers.
     */
    async _Sleeves(base)
    {
        const torso = sources.topinner;
        const metadata = await this._Metadata(base, [ "topinner/" + torso.carrier ]);
        if (!metadata) return [];
        return pathsOf(metadata.dependantModifiers).filter(path =>
            torso.sleeves.some(folder => path.startsWith(folder + "/")) && this.paths.IsDirectory(base + path));
    }

    /**
     * Read the same carrier models for a single part request as a whole build has already read.
     * @param {string} sex The sex.
     * @returns {Promise<object[]>} The available carrier models and paths.
     */
    async _Carriers(sex)
    {
        const parts = [];
        for (const [ category, source ] of Object.entries(sources))
        {
            if (source.carrier && this.paths.IsDirectory(root(sex) + category + "/" + source.carrier))
            {
                parts.push(this._ReadPart(sex, category, source.carrier, category + "/" + source.carrier));
            }
        }
        for (const path of await this._Sleeves(root(sex)))
        {
            parts.push(this._ReadPart(sex, path.slice(0, path.lastIndexOf("/")), path, path));
        }
        return (await Promise.all(parts)).filter(item => item && item.model);
    }

    /**
     * A garment or a body piece can replace nude meshes. A head, brow, mesh dependant or nude model cannot.
     * @param {CjsAvatarLibDataPart} part A prepared part.
     * @returns {boolean} Whether to check for mesh copies.
     */
    _Measures(part)
    {
        const source = sources[part.category];
        return Boolean(part.model && !source.head && !source.versions && part.name !== source.carrier &&
            (!source.pieces || generic.bodyCarrierGarmentDependants.includes(part.category)));
    }

    /**
     * Resolve suppression from the selected metadata, but promote mesh occlusions and fitting weights
     * from dependant base folders only. A version can suppress a garment without hiding the same mesh.
     * @param {string} base Paper doll root.
     * @param {CjsAvatarLibDataPart} part The part to populate.
     * @param {object} source The source layout.
     * @param {string[]} folders Variation then base.
     * @returns {Promise<boolean>} Whether the authored records could be read.
     */
    async _Modifiers(base, part, source, folders)
    {
        const metadata = await this._Metadata(base, folders);
        if (!metadata) return false;
        part.numColorAreas = Math.max(0, metadata.numColorAreas);
        const own = source.occlusionSource === "base" ? await this._Metadata(base, [ part.partPath ]) : metadata;
        if (!own) return false;
        part.modifierDependants = pathsOf(metadata.dependantModifiers);
        const covers = new Set(pathsOf(own.occludesModifiers));
        const hides = new Set(covers);
        if (!source.versions)
        {
            addShapes(metadata.dependantModifiers, part.utilityRequests);
            addShapes(metadata.occludesModifiers, part.utilityOcclusions);
        }
        for (const path of part.modifierDependants)
        {
            const original = await this._Metadata(base, [ path ]);
            const selected = part.variation ? await this._Metadata(base, [ path + "/" + part.variation, path ]) : original;
            if (!original || !selected) return false;
            for (const item of pathsOf(selected.occludesModifiers)) covers.add(item);
            for (const item of pathsOf(original.occludesModifiers)) hides.add(item);
            addShapes(original.dependantModifiers, part.dependantUtilityRequests);
            addShapes(original.occludesModifiers, part.dependantUtilityOcclusions);
            if (source.masks && path.startsWith(source.masks)) this._Maps(base + path, part);
        }
        part.occludes = [ ...covers ];
        part.meshOccludes = [ ...hides ];
        return true;
    }

    /**
     * Read the available base maps and their own resolution suffixes.
     * @param {string} dir The selected directory.
     * @param {CjsAvatarLibDataPart} part The part receiving the maps.
     * @returns {void}
     */
    _Maps(dir, part)
    {
        const files = [ ...this.paths.GetDirectoryContents(dir) ].sort();
        for (const file of textures(files, dir)) addMap(part, role(file, part.partPath), dir + "/" + file, files);
    }

    /**
     * Look up maps, geometry and colours using the variation before the base folder.
     * A version of a mesh dependant must carry its own model on the same logical part path.
     * @param {string} base Paper doll root.
     * @param {CjsAvatarLibDataPart} part The part to populate.
     * @param {object} source The folder and map rules for its category.
     * @param {string} path The listed source.
     * @returns {Promise<CjsAvatarLibDataPart|null>} The populated part or null.
     */
    async _ReadFolder(base, part, source, path)
    {
        const folders = [ source.versions ? path : part.partPath ];
        if (part.variation) folders.unshift(part.partPath + "/" + part.variation);
        for (const folder of folders)
        {
            const dir = base + folder;
            if (!part.geometryResFilePath) part.geometryResFilePath = model(dir, [ ...this.paths.GetDirectoryContents(dir) ]);
            this._Maps(dir, part);
        }
        if (!part.geometryResFilePath && !part.maps.length) return skip(part.partPath);
        if (!await this._Modifiers(base, part, source, folders)) return null;
        const own = part.partPath + "/" + part.colorVariant;
        if (part.colorVariant && this.paths.GetDirectoryContents(base + part.partPath).has(part.colorVariant + ".color"))
        {
            part.colorSets.push(own);
        }
        else if (source.shared)
        {
            const paths = this.paths.Filter(base + source.shared, "*.color");
            part.colorSets = paths.map(p => p.slice(base.length, -6));
        }
        else if (part.colorVariant) return skip(own);
        return part;
    }

    /**
     * Read the links between bloodlines and archetypes once per request.
     * @param {string} base Paper doll root.
     * @returns {Promise<object[]>} Head metadata records.
     */
    _LoadHeads(base)
    {
        return Promise.all(this.paths.Filter(base + "head", "*/metadata.yaml").map(load));
    }

    /**
     * Resolve the bloodline link and the archetype's two skin regions. Only body normal and specular can fall
     * back to the generic head folder.
     * @param {string} base Paper doll root.
     * @param {CjsAvatarLibDataPart} part The archetype.
     * @param {string} head The generic head folder.
     * @param {object[]} heads Bloodline metadata records.
     * @returns {CjsAvatarLibDataPart|null} The matched archetype or null.
     */
    _ReadHead(base, part, head, heads)
    {
        const target = /^(.*)shape$/u.exec(part.name);
        if (!target || leaf(part.partPath) !== part.name) return skip(part.partPath);
        const matches = heads.filter(row => row && row.dependantModifiers.some(m => m.path.toLowerCase() === part.partPath));
        if (matches.length !== 1) return skip(part.partPath);
        const brows = pathsOf(matches[0].dependantModifiers).filter(path => path.startsWith(generic.browCarrier + "/"));
        if (brows.length !== 1 || !model(brows[0], [ ...this.paths.GetDirectoryContents(base + brows[0]) ])) return skip(part.partPath);
        const dir = base + head, files = [ ...this.paths.GetDirectoryContents(dir) ];
        part.geometryResFilePath = model(dir, files);
        if (!part.geometryResFilePath) return skip(head);
        part.morphTarget = target[1].toUpperCase() + "Shape";
        part.dependants = Object.values(sources).filter(row => row.carrier).map(row => row.carrier);
        part.dependants.push(brows[0]);
        const skin = [ ...this.paths.GetDirectoryContents(base + part.partPath) ].sort();
        for (const file of textures(skin, base + part.partPath))
        {
            const match = /(head_[dns]|body_[dns])\.png$/u.exec(file);
            if (match) addMap(part, match[1], base + part.partPath + "/" + file, skin);
        }
        for (const file of textures(files, dir))
        {
            const match = /(body_[ns])\.png$/u.exec(file);
            if (match) addMap(part, match[1], dir + "/" + file, files);
            const support = /(head_[dnsm])\.png$/u.exec(file);
            if (support) addMap(part, "support_" + support[1], dir + "/" + file, files);
        }
        const lash = base + lashFolder, options = [ ...this.paths.GetDirectoryContents(lash) ];
        for (const file of textures(options, lash))
        {
            const name = lashes[file.slice(0, -4)];
            if (name) addMap(part, name, lash + "/" + file, options);
        }
        return part;
    }

    /**
     * Read a named palette. The source name is relative to the female paper doll root without the .color suffix.
     * @param {string} name The colour set name.
     * @returns {Promise<CjsAvatarLibDataColorSet|null>} The palette or null.
     */
    async BuildColorSet(name)
    {
        const path = root("female") + name + ".color";
        const record = await load(path);
        if (!record) return null;
        const areas = key => [ "1", "2", "3" ].map(area => ({ name: area, value: Array.from(record[key + area]) }));
        return CjsAvatarLibDataColorSet.from({ name, colors: areas("color"), specularColors: areas("specularColor") },
            { source: "json", skipInitialize: true });
    }

    /**
     * Copy the single default document for each build. Both sexes carry their body and eye reference
     * facts. Female sources also supply the first slice of parts and palettes.
     * @param {string} sex The requested sex.
     * @returns {Promise<CjsAvatarLibData>} A serializable library.
     */
    async Build(sex)
    {
        const data = CjsAvatarLibData.from(structuredClone(defaults), { source: "json", skipInitialize: true });
        if (!Object.hasOwn(bodyModels, sex)) return data;
        const row = data[sex], base = root(sex);
        const body = await load(base + bodyModels[sex]);
        if (body)
        {
            row.skeletonName = body.skeletonName;
            row.skinScale.set(body.skinScale);
        }
        const head = await load(base + row.genericHead + "/" + leaf(row.genericHead) + ".black");
        if (head) row.eyeWetEffect = await eyeWet(row, head);
        if (sex !== "female") return data;
        const heads = this._LoadHeads(base);
        for (const category of row.partTypes)
        {
            const pending = [];
            for (const [ name, path ] of this._List(sex, category.name))
            {
                pending.push(this._ReadPart(sex, category.name, name, path, heads));
            }
            for (const part of await Promise.all(pending)) if (part) row.parts.push(part);
        }

        const sleeves = await this._Sleeves(base);
        const carriers = row.parts.filter(part => part.model && (sources[part.category].carrier === part.name || sleeves.includes(part.name)));
        const positionsByMesh = new Map();
        for (const part of row.parts)
        {
            if (this._Measures(part)) await measure(part, carriers, positionsByMesh);
        }
        const names = new Set();
        for (const part of row.parts) for (const name of part.colorSets) names.add(name);
        const palettes = await Promise.all([ ...names ].sort().map(name => this.BuildColorSet(name)));
        const canonical = new Map();
        for (const palette of palettes)
        {
            if (!palette) continue;
            const previous = data.colorSets.find(item => sameColors(item, palette));
            if (!previous) data.colorSets.push(palette);
            canonical.set(palette.name, previous ? previous.name : palette.name);
        }
        for (const part of row.parts)
        {
            const used = part.colorSets.filter(name => canonical.has(name)).map(name => canonical.get(name));
            part.colorSets = [ ...new Set(used) ];
        }
        return data;
    }
}
