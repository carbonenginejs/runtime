import { CjsFormat } from "../../format/CjsFormat.js";
/*
 * Exposed CarbonEngineJS-facing CMF format class.
 *
 * CMF is expected to become the common CarbonEngineJS geometry container, so
 * this public wrapper keeps parsing details under core/ and exposes CMF-native
 * data by default.
 */

import {
    blendAdditivePose,
    blendPoses,
    decodeAnimationCurve,
    restPose,
    sampleAnimationCurve,
    sampleQuaternionCurve,
    sampleScalarCurve
} from "./core/animation.js";
import { AnimationChannelTargetType, ElementType, Interpolation, MeshTopology, Usage } from "./core/constants.js";
import { packGraphBuffers, packIndexBuffer, packVertexBuffer } from "./core/pack.js";
import { buildCmfFromShared } from "./core/shared.js";
import { writeCmf, writeCmfAsync } from "./core/writer.js";
import {
    DEFAULT_VALUES,
    OUTPUT_CMF,
    OUTPUT_CMF_JSON,
    OUTPUT_GR2,
    OUTPUT_JSON,
    OUTPUT_NATIVE,
    OUTPUT_RAW,
    OUTPUT_SHARED,
    inspectRawCmfResult,
    loadNativeWithValues,
    loadSharedWithValues,
    normalizeValues,
    readRawInput,
    readRawInputAsync,
    readWithValues,
    readWithValuesAsync,
    toJsonValue,
} from "./core/helpers.js";

/**
 * CarbonEngineJS-facing CMF reader.
 *
 * The Cjs prefix marks this as a JavaScript format/construction boundary. It
 * can load CMF files, load CMF-native JSON, construct CMF-native data from
 * shared geometry, or emit shared or GR2-shaped geometry when requested, all
 * as plain data. The caller builds any objects from that data.
 */
export class CjsCmfFormat extends CjsFormat
{
    /** The profile's emit value: output to emit. */
    _emit = DEFAULT_VALUES.emit;

    /** The profile's validateCrc value: whether to check the file checksum. */
    _validateCrc = DEFAULT_VALUES.validateCrc;

    /** The profile's decodeBuffers value: whether to decode GPU buffers. */
    _decodeBuffers = DEFAULT_VALUES.decodeBuffers;

    /** Mesh a read keeps, or null for all. */
    _meshIndex = DEFAULT_VALUES.meshIndex;

    /** LOD a read keeps in each mesh, or null for all. */
    _lodIndex = DEFAULT_VALUES.lodIndex;

    /**
     * Create a reusable format profile.
     *
     * @param {object} [options] Default format/build values.
     */
    constructor(options = {})
    {
        super();
        this.SetConfiguration(options);
    }

    /**
     * Set format values for this reusable profile.
     *
     * @param {object} [options] Values to merge into the profile.
     * @returns {CjsCmfFormat} This format profile.
     */
    SetConfiguration(options = {})
    {
        const values = normalizeValues(this.GetConfiguration(), options);

        this._emit = values.emit;
        this._validateCrc = values.validateCrc;
        this._decodeBuffers = values.decodeBuffers;
        this._meshIndex = values.meshIndex;
        this._lodIndex = values.lodIndex;

        return this;
    }

    /**
     * Get this profile's current values, optionally with per-call overrides.
     *
     * @param {object} [options] Optional values to merge into a copy.
     * @returns {object} A copy of the effective values.
     */
    GetConfiguration(options = {})
    {
        return normalizeValues({
            emit: this._emit,
            validateCrc: this._validateCrc,
            decodeBuffers: this._decodeBuffers,
            meshIndex: this._meshIndex,
            lodIndex: this._lodIndex
        }, options);
    }

    /**
     * Parse a .cmf buffer and return CMF-native JSON by default, shared
     * geometry when `emit` is "shared", or raw parsed data when `emit` is
     * "raw".
     *
     * @param {Uint8Array|Buffer|ArrayBuffer|object} input Raw .cmf bytes or an existing raw read result.
     * @param {object} [options] Per-call values.
     * @returns {object}
     */
    Read(input, options = {})
    {
        return readWithValues(this, input, this.GetConfiguration(options));
    }

    /**
     * Load CMF-native JSON. Shared geometry uses LoadShared.
     *
     * @param {object} input CMF-native JSON root.
     * @param {object} [options] Per-call values.
     * @returns {object}
     */
    Load(input, options = {})
    {
        return loadNativeWithValues(input, this.GetConfiguration(options));
    }

    /**
     * Build CMF-native JSON from shared CarbonEngineJS geometry.
     *
     * @param {object} input Shared geometry root or mesh.
     * @param {object} [options] Per-call values.
     * @returns {object}
     */
    LoadShared(input, options = {})
    {
        return loadSharedWithValues(input, this.GetConfiguration(options));
    }

    /**
     * Parse a .cmf buffer and emit the shared deinterleaved mesh graph.
     *
     * @param {Uint8Array|Buffer|ArrayBuffer|object} input Raw .cmf bytes or an existing raw read result.
     * @param {object} [options] Per-call values.
     * @returns {object}
     */
    ReadShared(input, options = {})
    {
        return this.Read(input, { ...options, emit: OUTPUT_SHARED });
    }

    /**
     * Parse a .cmf buffer with async meshoptimizer initialization support.
     *
     * @param {Uint8Array|Buffer|ArrayBuffer|object} input Raw .cmf bytes or an existing raw read result.
     * @param {object} [options] Per-call values.
     * @returns {Promise<object>}
     */
    async ReadAsync(input, options = {})
    {
        return readWithValuesAsync(this, input, this.GetConfiguration(options));
    }

    /**
     * Parse a .cmf buffer asynchronously and emit the shared deinterleaved mesh graph.
     *
     * @param {Uint8Array|Buffer|ArrayBuffer|object} input Raw .cmf bytes or an existing raw read result.
     * @param {object} [options] Per-call values.
     * @returns {Promise<object>}
     */
    async ReadSharedAsync(input, options = {})
    {
        return this.ReadAsync(input, { ...options, emit: OUTPUT_SHARED });
    }

    /**
     * Parse a .cmf buffer into the raw parsed CMF graph.
     *
     * @param {Uint8Array|Buffer|ArrayBuffer|object} input Raw .cmf bytes or an existing raw read result.
     * @param {object} [options] Per-call values.
     * @returns {import("./core/helpers.js").CmfGraph} The validated raw graph.
     */
    ReadRaw(input, options = {})
    {
        return readRawInput(input, this.GetConfiguration(options));
    }

    /**
     * Parse a .cmf buffer into the raw parsed CMF graph with async
     * meshoptimizer initialization support.
     *
     * @param {Uint8Array|Buffer|ArrayBuffer|object} input Raw .cmf bytes or an existing raw read result.
     * @param {object} [options] Per-call values.
     * @returns {Promise<import("./core/helpers.js").CmfGraph>} The validated raw graph.
     */
    async ReadRawAsync(input, options = {})
    {
        return readRawInputAsync(input, this.GetConfiguration(options));
    }

    /**
     * Return a stable, lightweight summary for a CMF buffer or raw result.
     *
     * @param {Uint8Array|Buffer|ArrayBuffer|object} input Raw .cmf bytes or an existing raw read result.
     * @param {object} [options] Per-call values.
     * @returns {object}
     */
    Inspect(input, options = {})
    {
        return inspectRawCmfResult(input, this.GetConfiguration(options));
    }

    /**
     * Convert format output to plain JSON-compatible data.
     *
     * @param {object} value Format output to convert.
     * @returns {any} Plain JSON-compatible data.
     */
    ToJSON(value)
    {
        return toJsonValue(value);
    }

    /**
     * Serialize a CMF-native graph to binary .cmf bytes without compression.
     *
     * Use WriteAsync for meshoptimizer-compressed GPU sections. The graph
     * shape matches Read output: meshes/skeletons/animations plus optional
     * metadata and a `buffers` list supplying uncompressed bytes per
     * BufferView index.
     *
     * @param {import("./core/helpers.js").CmfGraph} graph CMF-native graph.
     * @param {object} [options] Writer options (`compress`).
     * @returns {Uint8Array} Complete .cmf file bytes.
     */
    Write(graph, options = {})
    {
        return writeCmf(graph, options);
    }

    /**
     * Serialize a CMF-native graph to binary .cmf bytes with meshoptimizer
     * compression enabled by default.
     *
     * @param {import("./core/helpers.js").CmfGraph} graph CMF-native graph.
     * @param {object} [options] Writer options (`compress`, default true).
     * @returns {Promise<Uint8Array>} Complete .cmf file bytes.
     */
    async WriteAsync(graph, options = {})
    {
        return writeCmfAsync(graph, options);
    }

    /**
     * Serialize shared CarbonEngineJS geometry (e.g. from the GR2/OBJ/glTF
     * readers) straight to binary .cmf bytes without compression.
     *
     * Channels are interleaved into GPU buffers per the generated
     * declaration. Skeletons/animations must already be CMF-native shaped.
     *
     * @param {object} input Shared geometry root or mesh.
     * @param {object} [options] Writer options (`compress`).
     * @returns {Uint8Array} Complete .cmf file bytes.
     */
    WriteShared(input, options = {})
    {
        return CjsCmfFormat.writeShared(input, options);
    }

    /**
     * Serialize shared CarbonEngineJS geometry to compressed .cmf bytes.
     *
     * @param {object} input Shared geometry root or mesh.
     * @param {object} [options] Writer options (`compress`, default true).
     * @returns {Promise<Uint8Array>} Complete .cmf file bytes.
     */
    async WriteSharedAsync(input, options = {})
    {
        return CjsCmfFormat.writeSharedAsync(input, options);
    }

    /**
     * Static one-shot read. Static methods use camelCase by convention.
     *
     * @param {Uint8Array|Buffer|ArrayBuffer|object} input Raw .cmf bytes or an existing raw read result.
     * @param {object} [options] Reader values.
     * @returns {object}
     */
    static read(input, options = {})
    {
        return readWithValues(CjsCmfFormat, input, normalizeValues(DEFAULT_VALUES, options));
    }

    /**
     * Static one-shot CMF-native JSON load.
     *
     * @param {object} input CMF-native JSON root.
     * @param {object} [options] Reader values.
     * @returns {object}
     */
    static load(input, options = {})
    {
        return loadNativeWithValues(input, normalizeValues(DEFAULT_VALUES, options));
    }

    /**
     * Static one-shot shared geometry to CMF-native JSON construction.
     *
     * @param {object} input Shared geometry root or mesh.
     * @param {object} [options] Reader values.
     * @returns {object}
     */
    static loadShared(input, options = {})
    {
        return loadSharedWithValues(input, normalizeValues(DEFAULT_VALUES, options));
    }

    /**
     * Decodes an animation curve's tagged byte arrays to Float32 knots and
     * values, once, for sampleAnimationCurve and sampleQuaternionCurve.
     *
     * @param {import("./core/helpers.js").CmfAnimationCurve} curve A CMF AnimationCurve.
     * @returns {import("./core/helpers.js").CmfDecodedCurve} The decoded knots and values.
     */
    static decodeAnimationCurve(curve)
    {
        return decodeAnimationCurve(curve);
    }

    /**
     * Samples a decoded curve as Carbon's cmf SampleCurve does: Step or Linear
     * (mesh/src/cmf/animation.cpp:140-158).
     *
     * @param {ArrayLike<number>} out Receives the value's components.
     * @param {import("./core/helpers.js").CmfDecodedCurve} curve A decoded curve.
     * @param {number} time The sample time.
     * @returns {ArrayLike<number>} out.
     */
    static sampleAnimationCurve(out, curve, time)
    {
        return sampleAnimationCurve(out, curve, time);
    }

    /**
     * Samples a decoded rotation curve as Carbon's cmf SampleQuaternionCurve
     * does: Linear interpolates with Carbon's Slerp (animation.cpp:203-226).
     *
     * @param {ArrayLike<number>} out Receives x, y, z, w.
     * @param {import("./core/helpers.js").CmfDecodedCurve} curve A decoded 4-component curve.
     * @param {number} time The sample time.
     * @returns {ArrayLike<number>} out.
     */
    static sampleQuaternionCurve(out, curve, time)
    {
        return sampleQuaternionCurve(out, curve, time);
    }

    /**
     * Samples a decoded one-component curve: cmf::SampleScalarCurve (mesh/src/cmf/animation.cpp:308-311).
     *
     * @param {import("./core/helpers.js").CmfDecodedCurve} curve A decoded one-component curve.
     * @param {number} time The sample time.
     * @returns {number} The value.
     */
    static sampleScalarCurve(curve, time)
    {
        return sampleScalarCurve(curve, time);
    }

    /**
     * Copies a skeleton's rest transforms into a pose: cmf::RestPose (mesh/src/cmf/animation.cpp:451-456).
     *
     * @param {Array<{position: vec3, orientation: quat, scaleShear: mat3}>} outPose The pose to rest.
     * @param {Array<object>} skeleton Bones carrying restPosition, restOrientation and restScaleShear.
     * @returns {Array<object>} outPose.
     */
    static restPose(outPose, skeleton)
    {
        return restPose(outPose, skeleton);
    }

    /**
     * Blends two poses by a bone mask and a weight: cmf::BlendPoses (mesh/src/cmf/animation.cpp:486-494).
     *
     * @param {Array<object>} outPose Receives the blend; may be poseA.
     * @param {Array<object>} poseA The pose blended from.
     * @param {Array<object>} poseB The pose blended toward.
     * @param {ArrayLike<number>} boneWeights One weight per bone.
     * @param {number} alpha The layer weight.
     * @returns {Array<object>} outPose.
     */
    static blendPoses(outPose, poseA, poseB, boneWeights, alpha)
    {
        return blendPoses(outPose, poseA, poseB, boneWeights, alpha);
    }

    /**
     * Applies an additive clip's difference from its base pose: cmf::BlendAdditivePose (mesh/src/cmf/animation.cpp:511-525).
     *
     * @param {Array<object>} outPose Receives the result; may be poseA.
     * @param {Array<object>} poseA The pose the difference is applied to.
     * @param {Array<object>} basePose The additive clip's base pose.
     * @param {Array<object>} additivePose The additive clip's sampled pose.
     * @param {ArrayLike<number>} boneWeights One weight per bone.
     * @param {number} alpha The layer weight.
     * @returns {Array<object>} outPose.
     */
    static blendAdditivePose(outPose, poseA, basePose, additivePose, boneWeights, alpha)
    {
        return blendAdditivePose(outPose, poseA, basePose, additivePose, boneWeights, alpha);
    }

    /**
     * Interleaves vertex channels into vertex-buffer bytes.
     *
     * @param {Array<import("./core/helpers.js").CmfVertexElement>} decl Vertex declaration.
     * @param {import("./core/helpers.js").CmfVertexChannels} vertex Flat arrays by channel name.
     * @returns {{ bytes: Uint8Array, stride: number, count: number }} The bytes, stride and vertex count.
     */
    static packVertexBuffer(decl, vertex)
    {
        return packVertexBuffer(decl, vertex);
    }

    /**
     * Packs face groups, or a complete index stream, into index-buffer bytes.
     *
     * @param {Array<object>} groups Face groups.
     * @param {ArrayLike<number>|null} [indexBuffer=null] Complete authored index stream.
     * @returns {{ bytes: Uint8Array, stride: number, count: number }} The bytes, stride and index count.
     */
    static packIndexBuffer(groups, indexBuffer = null)
    {
        return packIndexBuffer(groups, indexBuffer);
    }

    /**
     * Packs a channel-carrying graph's vertex and index data into fresh buffers, so a graph from `read`
     * or `loadShared` can be passed to `write` as `{ ...graph, buffers }`.
     *
     * @param {import("./core/helpers.js").CmfGraph} graph CMF-native graph carrying `vertex`/`indices` channel data.
     * @returns {{ graph: import("./core/helpers.js").CmfGraph, buffers: Array<import("./core/helpers.js").CmfBufferRecord|null> }} The repacked graph and its buffers.
     */
    static packGraphBuffers(graph)
    {
        return packGraphBuffers(graph);
    }

    /**
     * Static one-shot read to shared geometry.
     *
     * @param {Uint8Array|Buffer|ArrayBuffer|object} input Raw .cmf bytes or an existing raw read result.
     * @param {object} [options] Reader values.
     * @returns {object}
     */
    static readShared(input, options = {})
    {
        return CjsCmfFormat.read(input, { ...options, emit: OUTPUT_SHARED });
    }

    /**
     * Static one-shot async read.
     *
     * @param {Uint8Array|Buffer|ArrayBuffer|object} input Raw .cmf bytes or an existing raw read result.
     * @param {object} [options] Reader values.
     * @returns {Promise<object>}
     */
    static async readAsync(input, options = {})
    {
        return readWithValuesAsync(CjsCmfFormat, input, normalizeValues(DEFAULT_VALUES, options));
    }

    /**
     * Static one-shot async read to shared geometry.
     *
     * @param {Uint8Array|Buffer|ArrayBuffer|object} input Raw .cmf bytes or an existing raw read result.
     * @param {object} [options] Reader values.
     * @returns {Promise<object>}
     */
    static async readSharedAsync(input, options = {})
    {
        return CjsCmfFormat.readAsync(input, { ...options, emit: OUTPUT_SHARED });
    }

    /**
     * Static one-shot raw read.
     *
     * @param {Uint8Array|Buffer|ArrayBuffer|object} input Raw .cmf bytes or an existing raw read result.
     * @param {object} [options] Reader values.
     * @returns {import("./core/helpers.js").CmfGraph} The validated raw graph.
     */
    static readRaw(input, options = {})
    {
        return readRawInput(input, normalizeValues(DEFAULT_VALUES, options));
    }

    /**
     * Static one-shot async raw read.
     *
     * @param {Uint8Array|Buffer|ArrayBuffer|object} input Raw .cmf bytes or an existing raw read result.
     * @param {object} [options] Reader values.
     * @returns {Promise<import("./core/helpers.js").CmfGraph>} The validated raw graph.
     */
    static async readRawAsync(input, options = {})
    {
        return readRawInputAsync(input, normalizeValues(DEFAULT_VALUES, options));
    }

    /**
     * Static one-shot inspection.
     *
     * @param {Uint8Array|Buffer|ArrayBuffer|object} input Raw .cmf bytes or an existing raw read result.
     * @param {object} [options] Reader values.
     * @returns {object}
     */
    static inspect(input, options = {})
    {
        return inspectRawCmfResult(input, normalizeValues(DEFAULT_VALUES, options));
    }

    /**
     * Static JSON-compatible conversion.
     *
     * @param {object} value Format output to convert.
     * @returns {any} Plain JSON-compatible data.
     */
    static toJSON(value)
    {
        return toJsonValue(value);
    }

    /**
     * Static one-shot binary write without compression.
     *
     * @param {import("./core/helpers.js").CmfGraph} graph CMF-native graph.
     * @param {object} [options] Writer options (`compress`).
     * @returns {Uint8Array} Complete .cmf file bytes.
     */
    static write(graph, options = {})
    {
        return writeCmf(graph, options);
    }

    /**
     * Static one-shot binary write with meshoptimizer compression enabled by
     * default.
     *
     * @param {import("./core/helpers.js").CmfGraph} graph CMF-native graph.
     * @param {object} [options] Writer options (`compress`, default true).
     * @returns {Promise<Uint8Array>} Complete .cmf file bytes.
     */
    static async writeAsync(graph, options = {})
    {
        return writeCmfAsync(graph, options);
    }

    /**
     * Static one-shot shared-geometry write without compression.
     *
     * Equivalent to `loadShared` + buffer packing + `write`; this is the
     * GR2/OBJ/glTF → CMF conversion entry point.
     *
     * @param {object} input Shared geometry root or mesh.
     * @param {object} [options] Writer options (`compress`).
     * @returns {Uint8Array} Complete .cmf file bytes.
     */
    static writeShared(input, options = {})
    {
        const packed = packGraphBuffers(buildCmfFromShared(input, options));
        return writeCmf({ ...packed.graph, buffers: packed.buffers }, options);
    }

    /**
     * Static one-shot shared-geometry write with meshoptimizer compression
     * enabled by default.
     *
     * @param {object} input Shared geometry root or mesh.
     * @param {object} [options] Writer options (`compress`, default true).
     * @returns {Promise<Uint8Array>} Complete .cmf file bytes.
     */
    static async writeSharedAsync(input, options = {})
    {
        const packed = packGraphBuffers(buildCmfFromShared(input, options));
        return writeCmfAsync({ ...packed.graph, buffers: packed.buffers }, options);
    }

    static
    {
      CjsFormat.register(this, "CjsCmfFormat");
    }

    // The writer's own graph is the default: `write` takes a CMF-native graph,
    // while `writeShared` converts a shared geometry root through it first.
    // Both are lossless - CMF is the container this package writes for keeps.
    /** What a vertex element holds; a graph names it. Carbon: cmf::Usage. */
    static Usage = Usage;

    /** How a vertex element, knot or curve value is stored; a graph names it. Carbon: cmf::ElementType. */
    static ElementType = ElementType;

    /** A mesh's topology; a graph names it. Carbon: cmf::MeshTopology. */
    static MeshTopology = MeshTopology;

    /** What an animation channel drives; a graph names it. Carbon: cmf::AnimationChannelTargetType. */
    static AnimationChannelTargetType = AnimationChannelTargetType;

    /** How a curve interpolates; a graph names it. Carbon: cmf::Interpolation. */
    static Interpolation = Interpolation;

    static inputs = CjsFormat.defineInputs({
        cmf: { default: true, options: [ "compress" ] },
        shared: { options: [ "compress" ] }
    });

    static outputs = CjsFormat.defineOutputs({
        cmf: { default: true, decoded: true },
        gr2: { decoded: true },
        shared: { decoded: true },
        json: { role: "debug", decoded: true },
        cmfJson: { role: "debug", decoded: true },
        raw: { role: "debug", decoded: true }
    });

    static extensions = [ ".cmf" ];
}


