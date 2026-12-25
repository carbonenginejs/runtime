import { CjsByteWriter } from "../CjsByteWriter.js";
import { CjsByteReader } from "../CjsByteReader.js";
import { CjsFormatReadError, CjsFormatWriteError } from "../CjsFormatError.js";
import {
    CARBON_BACKEND_ENGINE_ID,
    readBackendEngineId
} from "./backendEngineId.js";
import {
    CARBON_BACKEND_TRANSFORM_FAMILY,
    DETAIL_MAP_ARRAY_DEFAULTS,
    readInlineString,
    readTransformSection,
    writeInlineString,
    writeTransformSection
} from "./carbonEffectResourceTransform.js";
import { CARBON_VIEW_FORMATS } from "../../formats/hlsl/core/carbonTypedViews.js";

/**
 * The WebGPU pass block: bind-group layouts plus the shared resource-transform
 * section.
 *
 * Neither is derivable from Carbon reflection. Carbon's `registers[]` is the D3D
 * binding model, while `(group, binding, visibility, generatedSymbol)` comes from
 * the *lowered IR's* bindings. So this is the port's only genuine invention, and
 * it is built entirely from Carbon's own techniques: count-prefixed fixed-width
 * records inside a blob referenced by `{u32 size, u32 offset}`, exactly like
 * program source.
 *
 * Both sections share **one** block rather than occupying two, because the
 * invariant worth keeping is "the Carbon region is backend-invariant, with
 * exactly one optional trailing block". They are also mutually required — a
 * transform needs a carrier binding in the same pass's layout and a transformed
 * binding needs a recipe — so one unit is the honest shape.
 *
 * ## Why the block is self-contained
 *
 * The block lives in the arena so that identical layouts dedupe across bodies the
 * way program source does; measured sharing is 30.5:1 at `(body, pass)`
 * granularity, 22 distinct blocks across 672 pairs.
 *
 * That forces one design consequence: **the block cannot contain arena offsets.**
 * An offset is only known after the arena's content sort, and the sort depends on
 * every blob's bytes — including this one. A block referencing the arena would
 * have to be interned before its own contents could be computed. Carbon never
 * meets this because no Carbon arena blob refers to the arena.
 *
 * So strings are inline here, length-prefixed, not interned. The cost is real but
 * small: a repeated `"t11"` inside 22 distinct blocks rather than one shared copy.
 * The block itself is what dedupes, and it dedupes 30x.
 */

/**
 * The leading byte is the TARGET ENGINE IDENTIFIER, not a version.
 *
 * It was called CARBON_EFFECT_BACKEND_BLOCK_VERSION and emitted 1, while the
 * WebGL2 writer also emitted 1 meaning something unrelated - so the byte could
 * not do the one job it was there for. Renamed to what it is, and given a
 * distinct value per backend, it identifies the block.
 *
 * Carbon container version remains the only version. Nothing stores this block:
 * a consumer builds one and reads it back in the same process, so a block from
 * a different build is caught by the trailing-byte check at the end of the read.
 *
 * The identifier is shared with the WebGL2 block rather than duplicated, so the
 * two cannot drift into meaning the same number again.
 */

/**
 * Resource kinds, ordered so the wire value is stable
 * (`buildWgslSet.js:117-122`).
 */
export const CARBON_BACKEND_RESOURCE_KIND = {
    "uniform-buffer": 0,
    "sampled-resource": 1,
    "sampler": 2,
    "storage-resource": 3
};

/** The names of `CARBON_BACKEND_RESOURCE_KIND`, by value. */
const CARBON_BACKEND_RESOURCE_KIND_BY_VALUE = Object.keys(CARBON_BACKEND_RESOURCE_KIND);

/**
 * The bound view format of a typed buffer or typed UAV texture, ordered so the
 * wire value is stable; the first, Carbon's `PIXEL_FORMAT_UNKNOWN`
 * (imageio/include/PixelFormat.h:13), means none. The format comes from where
 * Carbon creates the resource (`formats/hlsl/core/carbonTypedViews.js`),
 * and it is stored because the WGSL type cannot carry it: `array<u32>` is
 * both an R32_UINT view and a compute raw-word buffer.
 */
export const CARBON_BACKEND_TYPED_VIEW = [ "UNKNOWN", "R32_FLOAT", "R32_UINT", "R8G8B8A8_SNORM", "R8G8_UNORM", "R32G32B32A32_UINT" ];

/**
 * The generated symbol of the emulated-addressing modes buffer, a uniform
 * binding the translator adds (webgpu/core/wgsl/emulatedAddressing.js) and the
 * backend fills itself from the bound sampler states. It travels as the
 * binding's symbol, so it lives here, beside the rest of the wire.
 */
export const CARBON_BACKEND_ADDRESS_MODES_SYMBOL = "cjsAddressModes";

/**
 * The generated symbol of a long immediate constant buffer, a read-only
 * storage binding the translator adds (webgpu/core/wgsl/immediateConstantBuffer.js)
 * and the backend fills itself, once. Its rows never change and belong to the
 * shader, so they travel in the WGSL, in a comment of this name at its end.
 */
export const CARBON_BACKEND_IMMEDIATE_CONSTANTS_SYMBOL = "cjsImmediateConstants";

/**
 * The WGSL comment that carries an immediate constant buffer's rows.
 *
 * @param {Uint32Array} words The rows' bits, four words each.
 * @returns {string} The comment line.
 */
export function writeImmediateConstants(words)
{
    const bytes = new Uint8Array(words.buffer, words.byteOffset, words.byteLength); // alloc: once per shader translated with a table
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return `// ${CARBON_BACKEND_IMMEDIATE_CONSTANTS_SYMBOL} ${btoa(binary)}`;
}

/**
 * The rows `writeImmediateConstants` wrote into a WGSL module.
 *
 * @param {string} source The module's WGSL.
 * @returns {Uint32Array|null} The rows' bits, or null when the module carries none.
 */
export function readImmediateConstants(source)
{
    const match = IMMEDIATE_CONSTANTS_COMMENT.exec(source);
    if (match === null) return null;

    const binary = atob(match[1]);
    const bytes = new Uint8Array(binary.length); // alloc: once per shader that carries a table
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return new Uint32Array(bytes.buffer); // alloc: the caller's view of them
}

const IMMEDIATE_CONSTANTS_COMMENT = new RegExp(`^// ${CARBON_BACKEND_IMMEDIATE_CONSTANTS_SYMBOL} ([A-Za-z0-9+/=]+)$`, "mu");

/**
 * The prefix of a pixel shader's per-target UNORM override, `cjsUnormTarget<N>`
 * for the output at location N. The backend sets it on a pipeline whose target
 * N is a float stand-in for a 16-bit UNORM format, and the output is then
 * stored as D3D stores to UNORM: clamped to [0, 1], NaN as 0. It travels in the
 * WGSL, so it lives here, beside the rest of the wire.
 */
export const CARBON_BACKEND_UNORM_TARGET_OVERRIDE = "cjsUnormTarget";

/**
 * A pixel shader's coverage-discard override, `cjsCoverageDiscard` (u32): 0 off
 * (the default: the shader is unchanged), 1 discards where target 0's alpha is
 * at most 0.001, 2 where its brightest colour channel is, 3 where that channel
 * times the clamped alpha is (an additive material blending SRCALPHA). Declared on every
 * pixel shader whose target 0 is a vec4<f32>. The depth-of-field layer pass
 * sets it so a transparent (1) or additive (2) material writes depth only
 * where it is visible. Not Carbon: the separated DoF layers follow ccpwgl
 * 89973207.
 */
export const CARBON_BACKEND_COVERAGE_DISCARD_OVERRIDE = "cjsCoverageDiscard";

/**
 * The statement that discards a fragment the coverage-discard override finds not visible, which both WGSL emitters
 * print before a pixel shader returns. Mode 3 weights the colour by alpha, for an additive material that blends
 * SRCALPHA (premultiplied, e.g. 2LayerMask), as ccpwgl's alpha-weighted variant does.
 *
 * @param {string} value A WGSL expression naming target 0's `vec4<f32>` as the shader is about to return it.
 * @returns {string} The `if` statement, unindented.
 */
export function coverageDiscardStatement(value)
{
    const colour = `max(max(abs(${value}.r), abs(${value}.g)), abs(${value}.b))`;
    const coverage = `select(select(${value}.a, ${colour}, ${CARBON_BACKEND_COVERAGE_DISCARD_OVERRIDE} == 2u), `
        + `${colour} * clamp(${value}.a, 0.0, 1.0), ${CARBON_BACKEND_COVERAGE_DISCARD_OVERRIDE} == 3u)`;
    return `if (${CARBON_BACKEND_COVERAGE_DISCARD_OVERRIDE} != 0u && !(${coverage} > 0.001)) { discard; }`;
}

/**
 * A texture binding's sample type, ordered so the wire value is stable. The
 * first is the default. Sampler records use the same byte for their filtering
 * type; other resource kinds write zero.
 */
export const CARBON_BACKEND_TEXTURE_SAMPLE_TYPE = {
    "float": 0,
    "unfilterable-float": 1,
    "depth": 2,
    "uint": 3,
    "sint": 4
};

/** The names of `CARBON_BACKEND_TEXTURE_SAMPLE_TYPE`, by value. */
const CARBON_BACKEND_TEXTURE_SAMPLE_TYPE_BY_VALUE = Object.keys(CARBON_BACKEND_TEXTURE_SAMPLE_TYPE);

/** Sampler filtering types in the kind-dependent sample-type byte. */
export const CARBON_BACKEND_SAMPLER_BINDING_TYPE = {
    "filtering": 0,
    "non-filtering": 1,
    "comparison": 2
};

/** The names of `CARBON_BACKEND_SAMPLER_BINDING_TYPE`, by value. */
const CARBON_BACKEND_SAMPLER_BINDING_TYPE_BY_VALUE = Object.keys(CARBON_BACKEND_SAMPLER_BINDING_TYPE);

/** Shader stages, as a bit position in the visibility mask. */
export const CARBON_BACKEND_VISIBILITY = {
    "vertex": 0,
    "fragment": 1,
    "compute": 2
};

/** The names of `CARBON_BACKEND_VISIBILITY`, by value. */
const CARBON_BACKEND_VISIBILITY_BY_VALUE = Object.keys(CARBON_BACKEND_VISIBILITY);

// The transform section is shared with the GLSL block; both re-export the
// family enum and defaults so a consumer of either codec sees them.
export { CARBON_BACKEND_TRANSFORM_FAMILY, DETAIL_MAP_ARRAY_DEFAULTS };

/** Marks an absent optional `u32`. Carbon's null-reference value. */
const ABSENT = 0xffffffff;

/**
 * Encodes a visibility list as a bit mask.
 *
 * @param {string[]} visibility Stage names.
 * @returns {number} Bit mask.
 */
function packVisibility(visibility)
{
    let mask = 0;
    for (const stage of visibility ?? [])
    {
        const bit = (typeof (stage) === "string" && Object.hasOwn(CARBON_BACKEND_VISIBILITY, stage) ? CARBON_BACKEND_VISIBILITY[stage] : -1);
        if (bit < 0)
        {
            throw new CjsFormatWriteError(`Unknown binding visibility "${stage}"`, { stage });
        }
        mask |= 1 << bit;
    }
    return mask;
}

/**
 * Decodes a visibility bit mask, in the canonical stage order.
 *
 * @param {number} mask Bit mask.
 * @returns {string[]} Stage names.
 */
function unpackVisibility(mask)
{
    const stages = [];
    for (let bit = 0; bit < CARBON_BACKEND_VISIBILITY_BY_VALUE.length; bit += 1)
    {
        if (mask & (1 << bit)) stages.push(CARBON_BACKEND_VISIBILITY_BY_VALUE[bit]);
    }
    return stages;
}

/**
 * Rebuilds a binding's WebGPU descriptor from what the block does store.
 *
 * The descriptor — `buffer`, `texture` or `sampler` — is not on the wire because
 * it is a pure function of the WGSL type, the resource kind and the structure
 * stride, all three of which are. `lowerBindingLayout.js` derives it from the
 * same three inputs on the way out; this derives it back on the way in.
 *
 * The pairs that could collide do not. `array<u32>` reaches both a structured
 * buffer and a compute typed buffer, and the structure stride separates them:
 * structured always carries one, typed never does. A buffer's minimum size is
 * one element: the stride for a structured buffer, its view format's element
 * size for a typed buffer with a view, else a word.
 *
 * One texture fact is not in the WGSL type and is stored: its sample type.
 * `texture_2d<f32>` is the same declaration whether the layout says `float` or
 * `unfilterable-float`, and only the lowering, which sees the instructions,
 * knows a texture uses only loads or immutable nearest samplers. The same
 * kind-dependent byte preserves sampler filtering: WGSL `sampler` alone
 * cannot distinguish filtering from non-filtering. This is the WebGPU layout
 * requirement; Carbon already stores the authored filter state.
 *
 * @param {object} binding Decoded binding record.
 * @returns {object} The descriptor fragment, as one `{buffer|texture|sampler}` key.
 */
function deriveBindingDescriptor(binding)
{
    const stride = binding.structureStride;
    const elementSize = stride !== undefined ? stride
        : binding.typedView !== undefined ? CARBON_VIEW_FORMATS[binding.typedView].bytesPerElement : 4;

    if (binding.resourceKind === "sampler")
    {
        return { sampler: { type: binding.samplerBindingType } };
    }

    if (binding.resourceKind === "uniform-buffer")
    {
        const match = /^array<vec4<f32>, (\d+)>$/u.exec(binding.type);
        if (match === null)
        {
            throw new CjsFormatReadError(
                `Backend block uniform binding has untranslatable type "${binding.type}"`,
                { type: binding.type }
            );
        }
        return {
            buffer: {
                type: "uniform",
                hasDynamicOffset: false,
                minBindingSize: Number(match[1]) * 16
            }
        };
    }

    if (binding.resourceKind === "sampled-resource")
    {
        const texture = TEXTURE_DESCRIPTORS[binding.type];
        if (texture) return { texture: { ...texture, sampleType: binding.textureSampleType } };

        // Anything else here is a typed or structured buffer (`array<...>`). A
        // texture type this table does not list is refused rather than read as
        // a storage buffer, which would decode the binding as the wrong kind.
        if (binding.type.startsWith("texture"))
        {
            throw new CjsFormatReadError(
                `Backend block sampled resource has untranslatable texture type "${binding.type}"`,
                { type: binding.type }
            );
        }

        return {
            buffer: {
                type: "read-only-storage",
                hasDynamicOffset: false,
                minBindingSize: elementSize
            }
        };
    }

    // A storage texture's WGSL type names its dimension, format and access in
    // full (`lowerBindingLayout.js` storageTextureLayout), so nothing more is
    // stored for it.
    const storage = STORAGE_TEXTURE_TYPE.exec(binding.type);
    if (storage)
    {
        return {
            storageTexture: {
                access: STORAGE_TEXTURE_ACCESS[storage[3]],
                format: storage[2],
                viewDimension: storage[1].replace("_", "-")
            }
        };
    }

    return {
        buffer: {
            type: "storage",
            hasDynamicOffset: false,
            minBindingSize: elementSize
        }
    };
}

/** `texture_storage_<dimension><<format>, <access>>`. */
const STORAGE_TEXTURE_TYPE = /^texture_storage_(2d|2d_array|3d)<(\w+), (write|read|read_write)>$/u;

/** WGSL storage-texture access to the WebGPU layout's `storageTexture.access`. */
const STORAGE_TEXTURE_ACCESS = Object.freeze({ write: "write-only", read: "read-only", read_write: "read-write" });

/** Texture descriptors by WGSL type (`lowerBindingLayout.js:90-95`). */
const TEXTURE_DESCRIPTORS = {
    "texture_depth_2d": { sampleType: "depth", viewDimension: "2d", multisampled: false },
    "texture_depth_2d_array": { sampleType: "depth", viewDimension: "2d-array", multisampled: false },
    "texture_depth_cube": { sampleType: "depth", viewDimension: "cube", multisampled: false },
    "texture_2d<u32>": { sampleType: "uint", viewDimension: "2d", multisampled: false },
    "texture_2d<i32>": { sampleType: "sint", viewDimension: "2d", multisampled: false },
    "texture_3d<u32>": { sampleType: "uint", viewDimension: "3d", multisampled: false },
    "texture_3d<i32>": { sampleType: "sint", viewDimension: "3d", multisampled: false },
    "texture_2d<f32>": { sampleType: "float", viewDimension: "2d", multisampled: false },
    "texture_cube<f32>": { sampleType: "float", viewDimension: "cube", multisampled: false },
    "texture_3d<f32>": { sampleType: "float", viewDimension: "3d", multisampled: false },
    "texture_2d_array<f32>": { sampleType: "float", viewDimension: "2d-array", multisampled: false }
};

/**
 * Serialises one pass's backend block.
 *
 * @param {object} block Block contents.
 * @param {object[]} [block.bindGroups] Bind groups with their bindings.
 * @param {object[]} [block.transforms] Resource transforms.
 * @returns {Uint8Array} Self-contained block bytes.
 */
/**
 * Refuses a binding whose derived fields disagree with what the reader rebuilds.
 *
 * `identity`, `scopeIdentity` and the per-binding `group` are not stored: the
 * reader recomputes them from the register triple, the visibility mask and the
 * enclosing group. A binding that carries a different value therefore does not
 * fail - it round-trips into a different binding, and the engine matches on
 * exactly these strings.
 *
 * `scopeIdentity` deserves the sharpest check, because the wire cannot preserve
 * what it is derived from. Visibility is stored as a **bitmask**, so it is a
 * set; `scopeIdentity` is built from `visibility[0]`, so it depends on an
 * order. A binding written as `[fragment, vertex]` reads back as
 * `[vertex, fragment]` and its scope silently moves from `@fragment` to
 * `@vertex`. Canonical order is the only order the format can represent, so a
 * producer must write it.
 *
 * @param {object} binding Binding record.
 * @param {object} group Enclosing bind group.
 */
function assertDerivedBindingFieldsAgree(binding, group)
{
    const identity = `${binding.resourceKind}:${binding.registerSpace}:${binding.registerIndex}`;
    const canonical = unpackVisibility(packVisibility(binding.visibility));
    const derived = [
        [ "identity", binding.identity, identity ],
        [ "scopeIdentity", binding.scopeIdentity, `${identity}@${canonical[0]}` ],
        [ "group", binding.group, group.group ]
    ];

    for (const [ field, actual, expected ] of derived)
    {
        if (actual === undefined || actual === null) continue;
        if (actual === expected) continue;

        throw new CjsFormatWriteError(
            `Binding ${identity} sets ${field} to ${JSON.stringify(actual)}, but the reader rebuilds`
            + ` ${JSON.stringify(expected)}. The value is not stored, so writing this would silently`
            + ` change the binding.`,
            { identity, field, actual, expected }
        );
    }
}

/**
 * Encode one canonical backend binding and transform block.
 * @param {object} block Backend block record.
 * @returns {Uint8Array} Encoded backend bytes.
 */
export function writeBackendBlock(block)
{
    const bindGroups = block.bindGroups ?? [];
    const transforms = block.transforms ?? [];
    const writer = new CjsByteWriter(256);

    writer.u8(CARBON_BACKEND_ENGINE_ID.webgpu);

    writer.u8(bindGroups.length);
    for (const group of bindGroups)
    {
        writer.u8(group.group);
        writer.u8(group.bindings.length);
        for (const binding of group.bindings)
        {
            const kind = (typeof (binding.resourceKind) === "string" && Object.hasOwn(CARBON_BACKEND_RESOURCE_KIND, binding.resourceKind) ? CARBON_BACKEND_RESOURCE_KIND[binding.resourceKind] : -1);
            if (kind < 0)
            {
                throw new CjsFormatWriteError(`Unknown resource kind "${binding.resourceKind}"`, {
                    resourceKind: binding.resourceKind
                });
            }
            assertDerivedBindingFieldsAgree(binding, group);
            writer.u8(kind);
            writer.u8(binding.registerSpace);
            writer.u8(binding.binding);
            writer.u8(packVisibility(binding.visibility));
            writer.u32(binding.registerIndex);
            writer.u32(binding.structureStride ?? ABSENT);
            writer.u8(binding.arrayLayerCount ?? 0);
            const isSampler = binding.resourceKind === "sampler";
            const types = isSampler ? CARBON_BACKEND_SAMPLER_BINDING_TYPE : CARBON_BACKEND_TEXTURE_SAMPLE_TYPE;
            const { sampler = {}, texture = {} } = binding;
            const value = isSampler ? sampler.type ?? "filtering" : texture.sampleType ?? "float";
            const sampleType = typeof value === "string" && Object.hasOwn(types, value) ? types[value] : -1;
            if (sampleType < 0)
            {
                throw new CjsFormatWriteError(`Unknown ${isSampler ? "sampler binding" : "texture sample"} type "${value}"`, {
                    sampleType: value
                });
            }
            writer.u8(sampleType);
            const typedView = CARBON_BACKEND_TYPED_VIEW.indexOf(binding.typedView ?? "UNKNOWN");
            if (typedView < 0)
            {
                throw new CjsFormatWriteError(`Unknown typed view "${binding.typedView}"`, { typedView: binding.typedView });
            }
            writer.u8(typedView);
            writeInlineString(writer, binding.type);
            writeInlineString(writer, binding.generatedSymbol);
            // A binding either carries a transform id or it does not; an empty
            // string is not a legal id, so length zero encodes absence.
            writeInlineString(writer, binding.transformId ?? "");
        }
    }

    writeTransformSection(writer, transforms);

    return writer.toBytes();
}

/**
 * Parses one pass's backend block, restoring every derived field.
 *
 * @param {ArrayBuffer|ArrayBufferView|Uint8Array} bytes Block bytes.
 * @param {object} [options] Read options.
 * @param {string} [options.layoutKey] Enclosing pass key, restored onto records.
 * @param {string} [options.source] Source name for error details.
 * @returns {object} Block contents with derived fields restored.
 */
export function readBackendBlock(bytes, options = {})
{
    const reader = new CjsByteReader(bytes, { source: options.source ?? "backend block" });
    const layoutKey = options.layoutKey ?? null;

    readBackendEngineId(reader, CARBON_BACKEND_ENGINE_ID.webgpu, options.source ?? "backend block");

    const bindGroups = [];
    const groupCount = reader.ReadUint8();
    for (let groupIndex = 0; groupIndex < groupCount; groupIndex += 1)
    {
        const group = reader.ReadUint8();
        const bindings = [];
        const bindingCount = reader.ReadUint8();
        for (let index = 0; index < bindingCount; index += 1)
        {
            const resourceKind = CARBON_BACKEND_RESOURCE_KIND_BY_VALUE[reader.ReadUint8()];
            const registerSpace = reader.ReadUint8();
            const binding = reader.ReadUint8();
            const visibility = unpackVisibility(reader.ReadUint8());
            const registerIndex = reader.ReadUint32();
            const structureStride = reader.ReadUint32();
            const arrayLayerCount = reader.ReadUint8();
            const sampleType = reader.ReadUint8();
            const textureSampleType = CARBON_BACKEND_TEXTURE_SAMPLE_TYPE_BY_VALUE[sampleType];
            const samplerBindingType = CARBON_BACKEND_SAMPLER_BINDING_TYPE_BY_VALUE[sampleType];
            const isSampler = resourceKind === "sampler";
            if (!(isSampler ? samplerBindingType : textureSampleType))
            {
                throw new CjsFormatReadError(`Backend block binding has an unknown ${isSampler ? "sampler binding" : "texture sample"} type`, {
                    source: options.source ?? "backend block"
                });
            }
            const typedView = CARBON_BACKEND_TYPED_VIEW[reader.ReadUint8()];
            if (typedView === undefined)
            {
                throw new CjsFormatReadError("Backend block binding has an unknown typed view", {
                    source: options.source ?? "backend block"
                });
            }
            const type = readInlineString(reader);
            const generatedSymbol = readInlineString(reader);
            const transformId = readInlineString(reader);

            const identity = `${resourceKind}:${registerSpace}:${registerIndex}`;
            const record = {
                group,
                binding,
                resourceKind,
                registerSpace,
                registerIndex,
                visibility,
                type,
                generatedSymbol,
                identity,
                scopeIdentity: `${identity}@${visibility[0]}`,
                ...(structureStride === ABSENT ? {} : { structureStride }),
                ...(arrayLayerCount === 0 ? {} : { arrayLayerCount }),
                ...(typedView === "UNKNOWN" ? {} : { typedView }),
                ...(transformId === "" ? {} : { transformId })
            };
            bindings.push({ ...record, ...deriveBindingDescriptor({ ...record, textureSampleType, samplerBindingType }) });
        }
        bindGroups.push({ group, bindings });
    }

    const transforms = readTransformSection(reader, layoutKey);

    // A sized record must land exactly on its declared end. Trailing bytes mean
    // the writer knew fields this reader does not, which with no version byte is
    // the ONLY signal that a block came from a different build - so this check is
    // load-bearing rather than defensive.
    // This is the only surviving form of a closed-schema check: under a record
    // layout a field either exists at its offset or the read fails, so there is
    // nothing per-field left to assert, but exhaustiveness is still checkable and
    // is exactly what a silently-discarded tail would violate.
    if (reader.remaining !== 0)
    {
        throw new CjsFormatReadError(
            `Backend block has ${reader.remaining} unparsed trailing byte(s); rebuild the effect package`,
            { source: options.source ?? "backend block", trailingBytes: reader.remaining }
        );
    }

    return {
        layoutKey,
        bindGroups,
        transforms,
        trailingBytes: 0
    };
}
