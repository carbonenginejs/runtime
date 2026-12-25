import { asUint8Array } from "../../format/bytes.js";
import { CjsFormat } from "../../format/CjsFormat.js";
/**
 * Exposed CarbonEngineJS-facing glTF/GLB format class.
 *
 * Keep this file small and reviewable: glTF parsing, accessor decoding,
 * mesh conversion, skin conversion, animation conversion, and geometry helper
 * glue live under src/core.
 */

import {
    DEFAULT_VALUES,
    OUTPUT_CMF,
    OUTPUT_GLTF_JSON,
    OUTPUT_GR2,
    OUTPUT_JSON,
    OUTPUT_SHARED,
    inspectWithValues,
    isGlb,
    normalizeValues,
    readWithValues,
    toJsonValue,
} from "./core/helpers.js";

const FORMAT_NAME = "CjsGltfFormat";

/**
 * glTF/GLB format class that parses documents, decodes accessors, and converts
 * meshes, skins, and animations into shared-mesh, GR2, or CMF output plus debug
 * JSON.
 *
 * The Cjs prefix marks this as a JavaScript format/construction boundary.
 * glTF is the import source; the default public read contract is the shared
 * CarbonEngineJS mesh, skeleton, and animation graph. JSON is an explicit
 * debug/output projection rather than an intermediate format contract.
 */
export class CjsGltfFormat extends CjsFormat
{
    /** The profile's emit value: "shared", "json", "gltfJson", "gr2" or "cmf". */
    _emit = DEFAULT_VALUES.emit;

    /** The profile's source value: source name recorded on the output. */
    _source = DEFAULT_VALUES.source;

    /** The profile's buffers value: external buffer bytes. */
    _buffers = DEFAULT_VALUES.buffers;

    /** The profile's packTangents value: rule for packing tangent frames. */
    _packTangents = DEFAULT_VALUES.packTangents;

    /** The profile's uvHandedness value: "right" or "left". */
    _uvHandedness = DEFAULT_VALUES.uvHandedness;

    /** The profile's rebuildMissingNormals value: rule for generating absent normals. */
    _rebuildMissingNormals = DEFAULT_VALUES.rebuildMissingNormals;

    /** The profile's rebuildMissingTangents value: rule for generating absent tangents. */
    _rebuildMissingTangents = DEFAULT_VALUES.rebuildMissingTangents;

    /** The profile's rebuildMissingBiNormals value: rule for generating absent binormals. */
    _rebuildMissingBiNormals = DEFAULT_VALUES.rebuildMissingBiNormals;

    /**
     * Create a reusable format profile.
     *
     * @param {object} [options={}] Default format values; the keys of CjsGltfValues.
     */
    constructor(options = {})
    {
        super();
        this.SetConfiguration(options);
    }

    /**
     * Set format values for this reusable profile.
     *
     * @param {object} [options={}] Values to merge into the profile; the keys of CjsGltfValues.
     * @returns {CjsGltfFormat} This format profile.
     */
    SetConfiguration(options = {})
    {
        const values = normalizeValues(this.GetConfiguration(), options, FORMAT_NAME);

        this._emit = values.emit;
        this._source = values.source;
        this._buffers = values.buffers;
        this._packTangents = values.packTangents;
        this._uvHandedness = values.uvHandedness;
        this._rebuildMissingNormals = values.rebuildMissingNormals;
        this._rebuildMissingTangents = values.rebuildMissingTangents;
        this._rebuildMissingBiNormals = values.rebuildMissingBiNormals;

        return this;
    }

    /**
     * Get this profile's current values, optionally with per-call overrides.
     *
     * @param {object} [options={}] Optional values to merge into a copy.
     * @returns {import("./core/helpers.js").CjsGltfValues} A copy of the effective values.
     */
    GetConfiguration(options = {})
    {
        return normalizeValues({
            emit: this._emit,
            source: this._source,
            buffers: this._buffers,
            packTangents: this._packTangents,
            uvHandedness: this._uvHandedness,
            rebuildMissingNormals: this._rebuildMissingNormals,
            rebuildMissingTangents: this._rebuildMissingTangents,
            rebuildMissingBiNormals: this._rebuildMissingBiNormals
        }, options, FORMAT_NAME);
    }

    /**
     * Read glTF/GLB data with this profile's values.
     *
     * @param {object|string|ArrayBuffer|ArrayBufferView} input glTF object, JSON text/bytes, or GLB bytes.
     * @param {object} [options={}] Per-call value overrides.
     * @returns {object} The shared CarbonEngineJS JSON geometry schema.
     */
    Read(input, options = {})
    {
        return readWithValues(this, input, this.GetConfiguration(options));
    }

    /**
     * Inspect glTF/GLB data.
     *
     * @param {object|string|ArrayBuffer|ArrayBufferView} input glTF object, JSON text/bytes, or GLB bytes.
     * @param {object} [options={}] Per-call value overrides.
     * @returns {import("./core/helpers.js").CjsGltfInspection} Plain summary data.
     */
    Inspect(input, options = {})
    {
        return inspectWithValues(input, this.GetConfiguration(options));
    }

    /**
     * Convert format output to JSON-compatible data.
     *
     * @param {any} value Format output to convert.
     * @returns {any} Plain JSON-compatible data.
     */
    ToJSON(value)
    {
        return toJsonValue(value);
    }

    /**
     * Static one-shot read. Static methods use camelCase by convention.
     *
     * @param {object|string|ArrayBuffer|ArrayBufferView} input glTF object, JSON text/bytes, or GLB bytes.
     * @param {object} [options={}] Format values; the keys of CjsGltfValues.
     * @returns {object} The shared CarbonEngineJS JSON geometry schema.
     */
    static read(input, options = {})
    {
        return readWithValues(CjsGltfFormat, input, normalizeValues(DEFAULT_VALUES, options, FORMAT_NAME));
    }

    /**
     * Static one-shot inspection.
     *
     * @param {object|string|ArrayBuffer|ArrayBufferView} input glTF object, JSON text/bytes, or GLB bytes.
     * @param {object} [options={}] Format values; the keys of CjsGltfValues.
     * @returns {import("./core/helpers.js").CjsGltfInspection} Plain summary data.
     */
    static inspect(input, options = {})
    {
        return inspectWithValues(input, normalizeValues(DEFAULT_VALUES, options, FORMAT_NAME));
    }

    /**
     * Static JSON-compatible conversion.
     *
     * @param {any} value Format output to convert.
     * @returns {any} Plain JSON-compatible data.
     */
    static toJSON(value)
    {
        return toJsonValue(value);
    }

    /**
     * Cheap payload sniff for GLB bytes.
     *
     * @param {ArrayBuffer|ArrayBufferView} input Candidate bytes.
     * @returns {boolean} True when the payload starts with GLB magic.
     */
    static isGlb(input)
    {
        return isGlb(input);
    }

    /**
     * Cheap object/text/bytes sniff for glTF-like assets.
     *
     * @param {object|string|ArrayBuffer|ArrayBufferView} input Candidate glTF data.
     * @returns {boolean} True when the input looks like glTF 2.x or GLB.
     */
    static isGltf(input)
    {
        try
        {
            if (isGlb(input)) return true;
            if (input && typeof input === "object" && !ArrayBuffer.isView(input) && !(input instanceof ArrayBuffer))
            {
                return !!(input.asset && String(input.asset.version || "").startsWith("2"));
            }
            const text = typeof input === "string" ? input : new TextDecoder().decode(asUint8Array(input, "CjsGltfFormat input"));
            const json = JSON.parse(text);
            return !!(json.asset && String(json.asset.version || "").startsWith("2"));
        }
        catch
        {
            return false;
        }
    }

    static
    {
      CjsFormat.register(this, "CjsGltfFormat");
    }

    static outputs = CjsFormat.defineOutputs({
        shared: { default: true, decoded: true },
        gr2: { decoded: true },
        cmf: { decoded: true },
        json: { role: "debug", decoded: true },
        gltfJson: { role: "debug", decoded: true }
    });

    static extensions = [ ".gltf", ".glb" ];

}


