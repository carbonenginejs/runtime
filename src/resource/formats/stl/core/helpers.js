/**
 * Internal pipeline glue for CjsStlFormat.
 */

import { toJsonWithArrayValues as toJsonValue } from "../../../format/jsonPolicies.js";
import { buildJson } from "./json.js";
import { buildCmfFromShared } from "./targets.js";
import { hydrateCmf } from "../../cmf/core/utils/hydration.js";
import {
    inspectTriangles,
    isBinaryStl,
    isStl,
    jsonToTriangles,
    parseStl,
    toText,
    trianglesFromInput,
    trianglesToJson,
    writeAsciiStl,
    writeBinaryStl
} from "./stl.js";

export { isBinaryStl, isStl, toText };

export const OUTPUT_JSON = "json";
export const OUTPUT_STL_JSON = "stlJson";
export const OUTPUT_SHARED = "shared";
export const OUTPUT_GR2 = "gr2";
export const OUTPUT_CMF = "cmf";

export const DEFAULT_VALUES = {
    emit: OUTPUT_STL_JSON,
    source: "memory",
    binary: true,
    solidName: "carbonenginejs",
    scale: 1,
    recalculateNormals: true,
    weldVertices: false,
    weldTolerance: 1e-5,
    skipDegenerate: true,
    requireWatertight: false
};

const OPTION_KEYS = new Set([
    "emit",
    "source",
    "binary",
    "solidName",
    "scale",
    "recalculateNormals",
    "weldVertices",
    "weldTolerance",
    "skipDegenerate",
    "requireWatertight"
]);

function validateBoolean(name, value, readerName)
{
    if (typeof value === "boolean") return value;
    throw new TypeError(`${readerName}: ${name} must be true or false`);
}

function validateNumber(name, value, readerName, { minExclusive = null, minInclusive = null } = {})
{
    if (typeof value !== "number" || !Number.isFinite(value))
    {
        throw new TypeError(`${readerName}: ${name} must be a finite number`);
    }
    if (minExclusive !== null && value <= minExclusive)
    {
        throw new TypeError(`${readerName}: ${name} must be greater than ${minExclusive}`);
    }
    if (minInclusive !== null && value < minInclusive)
    {
        throw new TypeError(`${readerName}: ${name} must be at least ${minInclusive}`);
    }
    return value;
}

function sanitizeName(value)
{
    if (typeof value !== "string" || !value.trim()) return DEFAULT_VALUES.solidName;
    return value.trim();
}

/**
 * Merge format values over a base set and validate them.
 *
 * @param {object} base Current values.
 * @param {object} [options] Values to merge in.
 * @param {string} [readerName] Format name used in error messages.
 * @returns {object} A validated copy of the merged values.
 */
export function normalizeValues(base, options = {}, readerName = "CjsStlFormat")
{
    if (!options || typeof options !== "object")
    {
        throw new TypeError(`${readerName}: options must be an object`);
    }
    for (const key of Object.keys(options))
    {
        if (!OPTION_KEYS.has(key))
        {
            throw new TypeError(`${readerName}: unknown option ${JSON.stringify(key)}`);
        }
    }

    const values = { ...base, ...options };
    const emit = normalizeEmit(values.emit, readerName);
    if (typeof values.source !== "string" || !values.source)
    {
        values.source = DEFAULT_VALUES.source;
    }

    return {
        emit,
        source: values.source,
        binary: validateBoolean("binary", values.binary, readerName),
        solidName: sanitizeName(values.solidName),
        scale: validateNumber("scale", values.scale, readerName, { minExclusive: 0 }),
        recalculateNormals: validateBoolean("recalculateNormals", values.recalculateNormals, readerName),
        weldVertices: validateBoolean("weldVertices", values.weldVertices, readerName),
        weldTolerance: validateNumber("weldTolerance", values.weldTolerance, readerName, { minInclusive: 0 }),
        skipDegenerate: validateBoolean("skipDegenerate", values.skipDegenerate, readerName),
        requireWatertight: validateBoolean("requireWatertight", values.requireWatertight, readerName)
    };
}

function normalizeEmit(emit, readerName)
{
    if (emit === undefined || emit === null || emit === OUTPUT_JSON || emit === OUTPUT_STL_JSON || emit === OUTPUT_SHARED)
    {
        return OUTPUT_STL_JSON;
    }
    if (emit === OUTPUT_GR2 || emit === OUTPUT_CMF) return emit;
    throw new TypeError(`${readerName}: emit must be "${OUTPUT_SHARED}", "${OUTPUT_STL_JSON}", "${OUTPUT_GR2}", or "${OUTPUT_CMF}", got ${JSON.stringify(emit)}`);
}

/**
 * Read STL text/bytes and return the shared JSON schema.
 *
 * @param {object|Function} format Format instance or constructor.
 * @param {string|Uint8Array|ArrayBuffer|DataView} input STL text or bytes.
 * @param {object} values Normalized format values.
 * @returns {object} Shared JSON graph.
 */
export function readWithValues(format, input, values)
{
    void format;
    const parsed = parseStl(input);
    const json = trianglesToJson(parsed.triangles, values, parsed);
    if (values.emit === OUTPUT_CMF)
    {
        // hydrateCmf with no classes only shapes the plain graph.
        return hydrateCmf(buildCmfFromShared(json), {}, {}, "CjsStlFormat CMF");
    }
    return buildJson(json);
}

/**
 * Write the shared JSON geometry schema to STL.
 * The input is read-only. Meshes and index groups are flattened by
 * {@link jsonToTriangles}; optional topology enforcement runs against that
 * exact scaled triangle stream before encoding begins.
 *
 * @param {object} input Shared JSON root or mesh.
 * @param {object} values Normalized format values.
 * @returns {string|Uint8Array} ASCII STL text or binary STL bytes.
 * @throws {TypeError|RangeError|Error} If geometry, numeric values, indices, topology, or binary range are invalid.
 */
export function writeWithValues(input, values)
{
    const triangles = jsonToTriangles(input, values);
    if (!triangles.length)
    {
        throw new Error("CjsStlFormat: write input did not produce any triangles");
    }

    if (values.requireWatertight)
    {
        const report = inspectTriangles(triangles, values, { format: "json", source: input.grannyFileSource || values.source });
        if (!report.printable)
        {
            throw new Error(`CjsStlFormat: requireWatertight failed (${report.issues.map(issue => issue.key).join(", ")})`);
        }
    }

    return values.binary
        ? writeBinaryStl(triangles, values.solidName)
        : writeAsciiStl(triangles, values.solidName);
}

/**
 * Inspect STL or shared JSON geometry.
 *
 * @param {any} input STL text/bytes or shared JSON.
 * @param {object} values Normalized format values.
 * @returns {object} Plain printability report.
 */
export function inspectWithValues(input, values)
{
    const source = trianglesFromInput(input, values);
    return inspectTriangles(source.triangles, values, source);
}

/**
 * Convert format output to plain JSON-compatible data.
 *
 * @param {any} value Format output.
 * @returns {any} JSON-compatible value.
 */
/** The shared JSON policy for this reader, under the name its callers use. */
export { toJsonValue };

