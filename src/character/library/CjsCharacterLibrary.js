import { CjsCharacterLibraryConfiguration } from "../avatar/data/CjsCharacterLibraryConfiguration.js";
import { CjsCharacterGeneric } from "../avatar/data/CjsCharacterGeneric.js";
import { meta, type } from "#schema";
import { carbonTypeOfEntry } from "../../blue/schema/types/index.js";
import { ClassInfo } from "../../global/blueexposure/ClassInfo.js";
import { getRegisteredConstructor } from "../../global/blueexposure/registry.js";
import { CjsGraph } from "../../global/graph/CjsGraph.js";
// The record classes the kinds name (by class name) register themselves on import.
import "../model/index.js";

/**
 * The character library's items, by kind: each kind a list of its records (`CjsCharacterLibraryConfiguration.kinds`),
 * each identified by its library ID (`_pdpID`, the name it was stored under). Its data (`GetData`, `SetData`) is the items collected by
 * kind, and that is the library's whole format: a prebuilt or cached library reads into the
 * same record classes the readers make, through Blue's dict reader and writer.
 */
@meta.define({
  name: "CjsCharacterLibrary",
  members: [
    [ meta.ATTR, "generic", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "parts", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "avatarPartMetaData", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "colorVariations", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "baseColors", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "types", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "projectedDecals", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "cameras", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "cameraSequences", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "positions", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "poses", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "lights", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "backgrounds", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "posts", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "scalarPosts", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "characters", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "scenes", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "curveSetMetadata", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "curveCacheLists", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "materialSets", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "clips", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "rigs", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "gstates", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "textures", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "blackResources", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "geometryResources", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "staticResources", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "schema", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "schemaVersion", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterLibrary
{

    /** Runtime indexes of each kind's records by library ID, rebuilt from the kind lists. */
    _kindIndexes = new Map();

    /** Shared original source documents. */
    @type.object.ref("CjsCharacterGeneric")
    generic = new CjsCharacterGeneric();

    /** Flat parts holdings. */
    @type.list("CjsCharacterPart")
    parts = [];

    /** Flat avatarPartMetaData holdings. */
    @type.list("paperDoll.AvatarPartMetaData")
    avatarPartMetaData = [];

    /** Flat colorVariations holdings. */
    @type.list("CjsCharacterColorVariation")
    colorVariations = [];

    /** Flat baseColors holdings. */
    @type.list("CjsCharacterBaseColor")
    baseColors = [];

    /** Flat types holdings. */
    @type.list("CjsCharacterType")
    types = [];

    /** Flat projectedDecals holdings. */
    @type.list("paperDoll.ProjectedDecal")
    projectedDecals = [];

    /** Flat cameras holdings. */
    @type.list("CjsCharacterCamera")
    cameras = [];

    /** Flat cameraSequences holdings: cameras read from the positional layout. */
    @type.list("CjsCharacterCamera")
    cameraSequences = [];

    /** Flat positions holdings. */
    @type.list("CjsCharacterPosition")
    positions = [];

    /** Flat poses holdings. */
    @type.list("CjsCharacterPose")
    poses = [];

    /** Flat lights holdings. */
    @type.list("CjsCharacterLightRig")
    lights = [];

    /** Flat backgrounds holdings. */
    @type.list("CjsCharacterBackground")
    backgrounds = [];

    /** Flat posts holdings. */
    @type.list("CjsCharacterPost")
    posts = [];

    /** Flat scalarPosts holdings. */
    @type.list("CjsCharacterPost")
    scalarPosts = [];

    /** Flat characters holdings. */
    @type.list("CjsCharacterPreset")
    characters = [];

    /** Flat scenes holdings. */
    @type.list("CjsCharacterScene")
    scenes = [];

    /** Flat curveSetMetadata holdings. */
    @type.list("CjsCharacterCurveSetMetadata")
    curveSetMetadata = [];

    /** Flat curveCacheLists holdings. */
    @type.list("CjsCharacterCurveCacheList")
    curveCacheLists = [];

    /** Flat materialSets holdings. */
    @type.list("CjsCharacterMaterialSet")
    materialSets = [];

    /** Flat clips holdings. */
    @type.list("CjsCharacterClip")
    clips = [];

    /** Flat rigs holdings. */
    @type.list("CjsCharacterRig")
    rigs = [];

    /** Flat gstates holdings. */
    @type.list("CjsCharacterGState")
    gstates = [];

    /** Flat textures holdings. */
    @type.list("CjsCharacterTexture")
    textures = [];

    /** Flat blackResources holdings. */
    @type.list("CjsCharacterNamedValue")
    blackResources = [];

    /** Flat geometryResources holdings. */
    @type.list("CjsCharacterNamedValue")
    geometryResources = [];

    /** Flat staticResources holdings. */
    @type.list("CjsCharacterNamedValue")
    staticResources = [];

    @type.string
    schema = "carbonenginejs.characterLibrary";

    /**
     * The data format's version: 2 since 2026-11-16, when keyed collections became lists of named records (values hold
     * no maps); 1 from 2026-11-10. Earlier versions are not read, nor migrated: `validateData` refuses them.
     */
    @type.uint32
    schemaVersion = 2;

    /**
     * The library's data: every item's, by kind, written as graph values (all persisted members, with type tags).
     * The document a cache stores and `SetData` reads.
     * @returns {object} The data.
     */
    GetData()
    {
        return CjsGraph.get(this, { persistOnly: true, typeTags: true, full: true });
    }

    /**
     * Reads the library's data (`GetData`'s document, checked by `validateData`) into this library through the
     * graph's set. Every item carries its library ID (`validateData`).
     * @param {object} data The library's data.
     * @returns {CjsCharacterLibrary} This library.
     * @throws {TypeError} For data `validateData` refuses.
     */
    SetData(data)
    {
        CjsGraph.set(this, CjsCharacterLibrary.validateData(data));
        this._kindIndexes.clear();
        return this;
    }

    /**
     * Checks complete library data: this format and version, each kind's records with nonempty, unique library IDs,
     * and every record's fields against its class.
     * @param {object} value The data.
     * @returns {object} The data.
     * @throws {TypeError} For anything else; earlier formats are not read.
     */
    static validateData(value)
    {
        RequirePlainObject(value, "Character library");
        if (value.schema !== "carbonenginejs.characterLibrary" || value.schemaVersion !== 2)
            throw new TypeError("Character library must use carbonenginejs.characterLibrary schema version 2");
        RequirePlainObject(value.generic, "Character generic holdings");
        for (const [ kind, declaration ] of Object.entries(CjsCharacterLibraryConfiguration.kinds))
        {
            const records = (declaration.generic ? value.generic[kind] : value[kind]) ?? [];
            if (!Array.isArray(records)) throw new TypeError(`Character ${kind} records must be a list.`);
            ValidateKindIDs(kind, records.map(record => IsPlainObject(record) ? record._pdpID : undefined));
        }
        ValidateModelValue(value, CjsCharacterLibrary, "Character library");
        return value;
    }

    /**
     * Returns a kind's stored list.
     * @param {string} kind Configured kind.
     * @returns {Array<object>} Stored records.
     */
    GetKind(kind)
    {
        if (!Object.hasOwn(CjsCharacterLibraryConfiguration.kinds, kind)) throw new TypeError(`Unknown character kind ${kind}`);
        return CjsCharacterLibraryConfiguration.kinds[kind].generic ? this.generic[kind] : this[kind];
    }

    /**
     * Stores a typed record under its canonical source identity, which becomes its library ID (`_pdpID`; opaque to
     * every reader of it).
     * @param {string} kind Configured kind.
     * @param {string} name Library identity.
     * @param {object} record Registered typed record, without a library ID or with this one.
     * @returns {object} The stored record.
     * @throws {TypeError} For a record of another class, an empty or stored name, or a record another ID names.
     */
    AddKind(kind, name, record)
    {
        const records = this.GetKind(kind);
        const declaration = CjsCharacterLibraryConfiguration.kinds[kind];
        const Constructor = getRegisteredConstructor(declaration.className);
        if (!CjsGraph.cast(record, Constructor)) throw new TypeError(`Invalid record for ${kind}`);
        if (typeof name !== "string" || !name.trim()) throw new TypeError("Character source name must be nonempty.");
        if (this.GetKindRecord(kind, name)) throw new TypeError(`Duplicate ${kind} name ${name}`);
        if (record._pdpID !== "" && record._pdpID !== name) throw new TypeError(`A ${kind} record with library ID ${record._pdpID} cannot be stored as ${name}`);
        record._pdpID = name;
        records.push(record);
        this._kindIndexes.get(kind).set(name, record);
        return record;
    }

    /**
     * Removes a flat record by its library ID, leaving its referenced data untouched.
     * @param {string} kind Configured kind.
     * @param {string} name Stored identity.
     * @returns {boolean} Whether a record was removed.
     */
    RemoveKind(kind, name)
    {
        const records = this.GetKind(kind);
        const index = records.findIndex(record => record._pdpID === name);
        if (index < 0) return false;
        records.splice(index, 1);
        this._kindIndexes.delete(kind);
        return true;
    }

    /**
     * Looks up a loaded flat record by the explicit source identity.
     * @param {string} kind Configured kind.
     * @param {string} name Stored identity.
     * @returns {object|null} Stored record, or null.
     */
    GetKindRecord(kind, name)
    {
        const records = this.GetKind(kind);
        if (!this._kindIndexes.has(kind))
        {
            const ids = records.map(record => record._pdpID);
            ValidateKindIDs(kind, ids);
            this._kindIndexes.set(kind, new Map(ids.map((id, index) => [ id, records[index] ])));
        }
        return this._kindIndexes.get(kind).get(name) ?? null;
    }

    /**
     * Lists stored flat identities without returning the mutable index array.
     * @param {string} kind Configured kind.
     * @returns {Array<string>} Names in stored order.
     */
    ListKindNames(kind)
    {
        const ids = this.GetKind(kind).map(record => record._pdpID);
        ValidateKindIDs(kind, ids);
        return ids;
    }

}

/**
 * Validates a serialized record against the schema's exposed declarations.
 * Attribute aliases retain authored document keys when JavaScript fields are renamed.
 *
 * @param {object} value Serialized record or graph reference.
 * @param {Function} Constructor The record's registered constructor.
 * @param {string} label Document path used in validation errors.
 * @returns {void}
 */
function ValidateModelValue(value, Constructor, label)
{
    RequirePlainObject(value, label);

    if (Object.hasOwn(value, "_ref"))
    {
        if (Object.keys(value).length !== 1)
        {
            throw new TypeError(`${label} reference must contain only _ref`);
        }

        return;
    }

    // Incoming records use exposed document names, not JavaScript storage keys: the class's rows, the nearest of a
    // name first, its live properties included.
    const info = ClassInfo.exposeToBlue(Constructor), fields = new Map();
    for (const row of info.compiled.members) if (!fields.has(row.name)) fields.set(row.name, row);
    for (let level = info; level !== null; level = level.parentClassInfo) for (const row of level.memberTable) if (!fields.has(row.name)) fields.set(row.name, row);

    for (const key of Object.keys(value))
    {
        if (key === "_id" || key === "_type")
        {
            continue;
        }

        const field = fields.get(key);

        if (!field)
        {
            throw new TypeError(`${label} contains unsupported field ${JSON.stringify(key)}`);
        }

        ValidateFieldValue(value[key], carbonTypeOfEntry(field), `${label}.${key}`);
    }
}

function ValidateFieldValue(value, fieldType, label)
{
    if (value === null || value === undefined || !fieldType)
    {
        return;
    }

    if (fieldType.kind === "rootRef")
    {
        if ((typeof value === "string" && value.trim()) || Number.isSafeInteger(value))
        {
            return;
        }

        const Constructor = getRegisteredConstructor(fieldType.className);

        if (!Constructor)
        {
            throw new TypeError(`${label} uses unregistered model ${fieldType.className}`);
        }

        ValidateModelValue(value, Constructor, label);
        return;
    }

    if (fieldType.kind === "list" || fieldType.kind === "array")
    {
        if (!Array.isArray(value))
        {
            throw new TypeError(`${label} must be an array`);
        }

        const Constructor = getRegisteredConstructor(fieldType.itemType);

        if (Constructor)
        {
            for (let index = 0; index < value.length; index++)
            {
                ValidateModelValue(value[index], Constructor, `${label}[${index}]`);
            }
        }
    }
}

function RequirePlainObject(value, label)
{
    if (value === null || typeof value !== "object" || Array.isArray(value))
    {
        throw new TypeError(`${label} must be a plain object`);
    }

    const prototype = Object.getPrototypeOf(value);

    if (prototype !== Object.prototype && prototype !== null)
    {
        throw new TypeError(`${label} must be a plain object`);
    }
}

function IsPlainObject(value)
{
    if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

/**
 * Checks a kind's library IDs: each record's, nonempty and unique.
 * @param {string} kind Configured kind.
 * @param {Array<*>} ids The records' library IDs, in order.
 * @returns {void}
 * @throws {TypeError} For a missing, empty or repeated ID.
 */
function ValidateKindIDs(kind, ids)
{
    if (ids.some(id => typeof id !== "string" || !id.trim()) || new Set(ids).size !== ids.length)
        throw new TypeError(`Character ${kind} records must carry nonempty, unique library IDs.`);
}
