import { normalizeResourceTransformPlan } from "./buildResourceTransformPlan.js";
import { TYPED_VIEW_FORMATS } from "./wgslTypedViews.js";
import { CARBON_VIEW_FORMATS } from "../../../hlsl/core/carbonTypedViews.js";
import { IsDepthTextureRead } from "./depthTextureReads.js";
import { ADDRESS_MODES_SYMBOL } from "./emulatedAddressing.js";
import { IMMEDIATE_CONSTANTS_LAYOUT } from "./immediateConstantBuffer.js";
import { CARBON_BACKEND_IMMEDIATE_CONSTANTS_SYMBOL } from "../../../../format/carbonEffect/carbonEffectBackendBlock.js";
import { requireWgslFeature } from "../../../../format/carbonEffect/wgslDeviceFeatures.js";

const KIND_ORDER = Object.freeze({
    "uniform-buffer": 0,
    "sampled-resource": 1,
    sampler: 2,
    "storage-resource": 3
});

const KIND_PREFIX = Object.freeze({
    "uniform-buffer": "cb",
    "sampled-resource": "t",
    sampler: "s",
    "storage-resource": "u"
});

/** The symbols of the bindings the translator adds and the backend fills itself. */
const SYNTHETIC_SYMBOL = Object.freeze({
    "emulated-addressing": ADDRESS_MODES_SYMBOL,
    "immediate-constants": CARBON_BACKEND_IMMEDIATE_CONSTANTS_SYMBOL
});

const STAGE_VISIBILITY = Object.freeze({ vertex: "vertex", pixel: "fragment", compute: "compute" });
const STAGES = [ "vertex", "fragment", "compute" ];
const LEGACY_SHARED_STAGES = [ "vertex", "fragment" ];
const IDENTITY_PATTERN = /^(uniform-buffer|sampled-resource|sampler|storage-resource):\d+:\d+$/u;

/** A declared binding holds its register in its range; a lowered one holds it itself. */
function bindingRegister(binding)
{
    return binding.range ? binding.range.lowerBound : binding.registerIndex;
}

function bindingSpace(binding)
{
    return binding.range ? binding.range.registerSpace : binding.registerSpace;
}

/** A typed resource's four component types; a raw or structured buffer has none. */
function returnTypeNames(binding)
{
    return binding.returnType ? binding.returnType.returnTypeNames : [];
}

function bindingIdentity(binding)
{
    return `${binding.resourceKind}:${bindingSpace(binding)}:${bindingRegister(binding)}`;
}

function validateScopeIdentity(identity, scopeIdentity, stages)
{
    if (scopeIdentity === identity) return;
    if (stages.length !== 1 || scopeIdentity !== `${identity}@${stages[0]}`)
    {
        throw new Error(`WGSL binding plan contains invalid scope identity ${scopeIdentity || "<empty>"}`);
    }
}

function bindingFingerprint(binding)
{
    return JSON.stringify({
        resourceKind: binding.resourceKind,
        generatedSymbol: binding.generatedSymbol,
        registerSpace: binding.registerSpace,
        registerIndex: binding.registerIndex,
        type: binding.type,
        transformId: binding.transformId ?? null,
        arrayLayerCount: binding.arrayLayerCount ?? null,
        structureStride: binding.structureStride ?? null,
        typedView: binding.typedView ?? null,
        buffer: binding.buffer || null,
        texture: binding.texture || null,
        sampler: binding.sampler || null
    });
}

function declarationFor(program, binding)
{
    return program.declarations.find((entry) => entry.dxbcOffset === binding.declarationOffset) || null;
}

function uniformLayout(program, binding)
{
    // The emulated-addressing modes buffer has no DXBC declaration; its size
    // is the program's (withEmulatedAddressing).
    const sizeInVec4 = binding.synthetic === "emulated-addressing"
        ? program.emulatedAddressing.sizeInVec4
        : declarationFor(program, binding).data.sizeInVec4;
    if (!Number.isInteger(sizeInVec4) || sizeInVec4 < 1)
    {
        throw new Error(`WGSL uniform ${binding.id} has no positive vec4 size`);
    }
    if (binding.accessPattern !== "immediate_indexed" && binding.accessPattern !== "dynamic_indexed")
    {
        throw new Error(`WGSL uniform ${binding.id} requires unsupported ${binding.accessPattern || "unknown"} indexing`);
    }
    return {
        declaration: `var<uniform>`,
        type: `array<vec4<f32>, ${sizeInVec4}>`,
        buffer: {
            type: "uniform",
            hasDynamicOffset: false,
            minBindingSize: sizeInVec4 * 16
        }
    };
}

const TEXTURE_DIMENSIONS = {
    texture2d: { type: "texture_2d<f32>", viewDimension: "2d" },
    texturecube: { type: "texture_cube<f32>", viewDimension: "cube" },
    texture3d: { type: "texture_3d<f32>", viewDimension: "3d" },
    texture2darray: { type: "texture_2d_array<f32>", viewDimension: "2d-array" }
};

/** Instructions that read a texture without filtering: a texel load and a size query. */
const UNFILTERED_TEXTURE_OPCODES = new Set([ "ld", "ld_ms", "resinfo" ]);

/** Instructions that read a texture through a comparison sampler. */
const COMPARE_TEXTURE_OPCODES = new Set([ "sample_c", "sample_c_lz" ]);

/** The depth texture type per view dimension, for a texture only ever depth-compared. */
const DEPTH_TEXTURE_TYPES = {
    "2d": "texture_depth_2d",
    "2d-array": "texture_depth_2d_array",
    cube: "texture_depth_cube"
};

/**
 * Whether any atomic instruction addresses this UAV register. WGSL applies
 * atomic builtins only to `atomic<T>` elements, so a typed buffer an atomic
 * touches must be laid out atomic, whatever its view format would otherwise
 * choose.
 */
function isAtomicallyAccessed(program, registerIndex)
{
    return program.instructions.some((instruction) =>
        !instruction.isDeclaration
        && /^(imm_)?atomic_/u.test(instruction.opcodeName)
        && instruction.operands[0].typeName === "uav"
        && instruction.operands[0].registerIndex === registerIndex);
}

/**
 * Prove non-filtering from the effect's immutable sampler state, not from a
 * float DXBC return type. Carbon preserves POINT min/mag and POINT/NONE mip
 * filtering (Tr2SamplerStateALDx11.cpp:35-39); WebGPU needs that distinction
 * in its binding layout to accept R32_FLOAT without float32-filterable.
 * Dynamic or incomplete metadata stays conservative because an override may
 * turn filtering on. The sampler descriptor itself is not changed here.
 */
function nonFilteringSamplers(semanticBindings)
{
    const result = new Set();
    for (const binding of semanticBindings)
    {
        const state = binding.kind === "sampler" && binding.carbon ? binding.carbon.sampler : null;
        if (!state || state.isDynamic !== false || state.comparison !== false
            || state.minFilter !== 1 || state.magFilter !== 1
            || (state.mipFilter !== 0 && state.mipFilter !== 1)) continue;
        result.add(`sampler:${binding.registerSpace ?? 0}:${binding.registerIndex}`);
    }
    return result;
}

/** Resolve SM5.1 range IDs before comparing canonical space/register identities. */
function operandBinding(program, resourceKind, operand)
{
    const reference = operand.resourceReference;
    const ranged = !!reference && Number.isInteger(reference.rangeId);
    const matches = program.bindings.filter((entry) => entry.resourceKind === resourceKind
        && (ranged ? entry.range.rangeId === reference.rangeId
            : bindingRegister(entry) === operand.registerIndex));
    if (matches.length !== 1) return null;
    const binding = matches[0];
    if (operand.indices.some((index) => index.relative)
        || (reference && (reference.absoluteIndex.relative
            || reference.absoluteIndex.values.length !== 1
            || reference.absoluteIndex.values[0] !== bindingRegister(binding)))) return null;
    return binding;
}

/**
 * Every executable use must be a load/query or a sample through proven nearest state. A depth texture's reads are
 * loads once written (depthTextureReads.js).
 */
function isUnfiltered(program, binding, nearest)
{
    if (IsDepthTextureRead(program, bindingRegister(binding))) return true;

    let used = false;
    for (const instruction of program.instructions)
    {
        if (instruction.isDeclaration) continue;
        const resources = (instruction.operands ?? []).filter((operand) => operand.typeName === "resource")
            .map((operand) => operandBinding(program, "sampled-resource", operand));
        if (resources.some((resource) => resource === null)) return false;
        if (!resources.some((resource) => bindingIdentity(resource) === bindingIdentity(binding))) continue;
        used = true;
        if (UNFILTERED_TEXTURE_OPCODES.has(instruction.opcodeName)) continue;
        if (![ "sample", "sample_l", "sample_b", "sample_d", "gather4", "gather4_po" ].includes(instruction.opcodeName)) return false;
        const operand = instruction.operands.find((entry) => entry.typeName === "sampler");
        if (!operand || operand.indices.some((index) => index.relative)) return false;
        const sampler = operandBinding(program, "sampler", operand);
        if (!sampler || !nearest.has(bindingIdentity(sampler))) return false;
    }
    return used;
}

/**
 * The opcodes of every executable instruction that reads this texture, or null
 * when some resource operand cannot be resolved to a binding.
 */
function textureUseOpcodes(program, binding)
{
    const opcodes = new Set();
    for (const instruction of program.instructions)
    {
        if (instruction.isDeclaration) continue;
        const resources = (instruction.operands ?? []).filter((operand) => operand.typeName === "resource")
            .map((operand) => operandBinding(program, "sampled-resource", operand));
        if (resources.some((resource) => resource === null)) return null;
        if (resources.some((resource) => bindingIdentity(resource) === bindingIdentity(binding))) opcodes.add(instruction.opcodeName);
    }
    return opcodes;
}

function textureLayout(program, binding, nearest)
{
    const dimension = TEXTURE_DIMENSIONS[binding.resourceDimension];
    if (!dimension)
    {
        throw new Error(`WGSL sampled resource ${binding.id} has unsupported dimension ${binding.resourceDimension}`);
    }
    const returns = returnTypeNames(binding);
    const uses = textureUseOpcodes(program, binding);

    // An integer texture (Frontier's EveSpaceSceneDynamicShadowMap is R16_UINT,
    // read with ld) is a WGSL integer texture. WGSL cannot sample one, so every
    // use must be a load or a size query.
    const integer = returns.length === 4 && (returns.every((entry) => entry === "uint") || returns.every((entry) => entry === "sint"))
        ? returns[0]
        : null;
    if (integer)
    {
        const sampled = uses === null ? null : [ ...uses ].find((opcode) => !UNFILTERED_TEXTURE_OPCODES.has(opcode));
        if (uses === null || sampled)
        {
            throw new Error(`WGSL sampled resource ${binding.id} is a ${integer} texture, which WGSL can only load; ${sampled ?? "an unresolved instruction"} samples it`);
        }
        return {
            declaration: "var",
            type: dimension.type.replace("<f32>", integer === "uint" ? "<u32>" : "<i32>"),
            texture: { sampleType: integer, viewDimension: dimension.viewDimension, multisampled: false }
        };
    }

    if (returns.length !== 4 || returns.some((entry) => entry !== "float"))
    {
        throw new Error(`WGSL sampled resource ${binding.id} requires a float4 return type`);
    }

    // A texture read only through a comparison sampler is a depth texture in
    // WGSL (textureSampleCompare* takes nothing else). Frontier's ShadowMapAtlas
    // is one. A texture both compared and read plainly needs two views, which
    // nothing here provides yet.
    const compared = uses === null ? [] : [ ...uses ].filter((opcode) => COMPARE_TEXTURE_OPCODES.has(opcode));
    if (compared.length)
    {
        const depthType = DEPTH_TEXTURE_TYPES[dimension.viewDimension];
        if (uses.size !== compared.length || !depthType)
        {
            throw new Error(`WGSL sampled resource ${binding.id} is depth-compared and also read otherwise (${[ ...uses ].join(", ")}); one binding cannot be both`);
        }
        return {
            declaration: "var",
            type: depthType,
            texture: { sampleType: "depth", viewDimension: dimension.viewDimension, multisampled: false }
        };
    }

    return {
        declaration: "var",
        type: dimension.type,
        texture: {
            sampleType: isUnfiltered(program, binding, nearest) ? "unfilterable-float" : "float",
            viewDimension: dimension.viewDimension,
            multisampled: false
        }
    };
}

function structuredBufferLayout(binding)
{
    const stride = binding.structureStride;
    if (!Number.isInteger(stride) || stride < 4 || stride % 4 !== 0)
    {
        throw new Error(`WGSL structured resource ${binding.id} requires a positive DWORD-aligned stride`);
    }
    if (binding.resourceDimension !== null || binding.returnType !== null)
    {
        throw new Error(`WGSL structured resource ${binding.id} has unexpected typed-resource metadata`);
    }
    return {
        declaration: "var<storage, read>",
        type: "array<u32>",
        structureStride: stride,
        buffer: {
            type: "read-only-storage",
            hasDynamicOffset: false,
            minBindingSize: stride
        }
    };
}

/**
 * A typed buffer whose bound view format the policy names
 * (`hlsl/core/carbonTypedViews.js`, mapped by `wgslTypedViews.js`): a storage array of that format's element,
 * which `ld` expands to D3D's four components. The declaration must agree
 * with the format's component class, so a reused parameter name cannot read
 * a buffer with the wrong element type.
 */
function typedBufferViewLayout(binding, format, access)
{
    const view = TYPED_VIEW_FORMATS[format];
    const returns = returnTypeNames(binding);
    if (!view || returns.length !== 4 || returns.some((entry) => entry !== view.returnType))
    {
        throw new Error(`WGSL typed buffer ${binding.id} is declared ${returns.join(",") || "untyped"}, which does not match its bound ${format} view`);
    }
    if (view.writeOnly)
    {
        throw new Error(`WGSL typed buffer ${binding.id} names ${format}, which is a storage-texture format only`);
    }
    return {
        declaration: access === "read_write" ? "var<storage, read_write>" : "var<storage, read>",
        type: `array<${view.element}>`,
        typedView: format,
        buffer: {
            type: access === "read_write" ? "storage" : "read-only-storage",
            hasDynamicOffset: false,
            minBindingSize: CARBON_VIEW_FORMATS[format].bytesPerElement
        }
    };
}

/** The policy's view format for an identity, if it applies to this stage. */
function viewFormatFor(program, policy, identity)
{
    const format = policy.typedViews.get(identity);
    if (!format) return null;
    return TYPED_VIEW_FORMATS[format].renderStagesOnly && program.stage === "compute" ? null : format;
}

/**
 * Typed `Buffer` SRVs. A DXBC `dcl_resource` of dimension `buffer` declares
 * the component class `ld` returns but not the bound DXGI view's width or
 * conversion: one uniform-uint declaration may be bound as R32_UINT or
 * R32G32B32A32_UINT, and one WGSL element type would index one of them wrong.
 * The view format therefore comes from the binding policy (Carbon's own
 * buffer creation, recorded in the binding plan); without it a render stage
 * fails closed. Compute otherwise admits only the bounded profiles'
 * separately validated scalar-word view (`array<i32|u32>`, 4-byte minimum).
 */
function typedBufferLayout(program, binding, policy)
{
    if (binding.structureStride !== null && binding.structureStride !== undefined)
    {
        throw new Error(`WGSL typed buffer resource ${binding.id} has unexpected structured-resource metadata`);
    }
    const format = viewFormatFor(program, policy, `sampled-resource:${bindingSpace(binding)}:${bindingRegister(binding)}`);
    if (format) return typedBufferViewLayout(binding, format, "read");
    const returns = returnTypeNames(binding);
    if (program.stage === "compute")
    {
        const component = returns.length === 4 && returns.every((entry) => entry === returns[0])
            ? { sint: "i32", uint: "u32" }[returns[0]]
            : null;
        if (!component)
        {
            throw new Error(`WGSL compute typed buffer resource ${binding.id} return type is not supported; bounded scalar-word profiles require uniform sint or uint components`);
        }
        return {
            declaration: "var<storage, read>",
            type: `array<${component}>`,
            buffer: {
                type: "read-only-storage",
                hasDynamicOffset: false,
                minBindingSize: 4
            }
        };
    }
    throw new Error(`WGSL typed buffer resource ${binding.id} is not supported in the ${program.stage} stage without explicit bound-view format metadata`);
}

function sampledResourceLayout(program, binding, policy, nearest)
{
    if (binding.synthetic === "immediate-constants") return IMMEDIATE_CONSTANTS_LAYOUT;
    if (binding.resourceDimension === "buffer") return typedBufferLayout(program, binding, policy);
    return binding.structureStride === null || binding.structureStride === undefined
        ? textureLayout(program, binding, nearest)
        : structuredBufferLayout(binding);
}

function uavBufferLayout(program, binding, policy)
{
    // Writable storage is admitted for fragment and compute shaders. Vertex
    // storage writes remain outside the current portability contract.
    if (program.stage !== "pixel" && program.stage !== "compute")
    {
        throw new Error(`WGSL storage resource ${binding.id} is not supported in the ${program.stage} stage`);
    }
    if (binding.structureStride !== null && binding.structureStride !== undefined)
    {
        const stride = binding.structureStride;
        if (program.stage !== "compute")
        {
            throw new Error(`WGSL structured storage resource ${binding.id} is not supported in the ${program.stage} stage`);
        }
        if (!Number.isInteger(stride) || stride < 4 || stride % 4 !== 0)
        {
            throw new Error(`WGSL structured storage resource ${binding.id} requires a positive DWORD-aligned stride`);
        }
        if (binding.resourceDimension !== null || binding.returnType !== null)
        {
            throw new Error(`WGSL structured storage resource ${binding.id} has unexpected typed-resource metadata`);
        }
        return {
            declaration: "var<storage, read_write>",
            type: "array<u32>",
            structureStride: stride,
            buffer: {
                type: "storage",
                hasDynamicOffset: false,
                minBindingSize: stride
            }
        };
    }
    const returns = returnTypeNames(binding);
    const storageTexture = STORAGE_TEXTURE_DIMENSIONS[binding.resourceDimension];
    if (storageTexture)
    {
        return storageTextureLayout(program, binding, storageTexture, returns,
            policy.typedViews.get(`storage-resource:${bindingSpace(binding)}:${bindingRegister(binding)}`));
    }
    // Typed buffer UAVs become `array<atomic<u32>>`, or `array<atomic<i32>>`
    // for a signed counter (an R32_SINT typed view or a policy identity): WGSL
    // requires atomic builtins for every access to an atomic element, so plain
    // stores become atomicStore.
    // The engine binds raw 4-byte words; no DXGI view conversion is reproduced.
    const identity = `storage-resource:${bindingSpace(binding)}:${bindingRegister(binding)}`;
    const viewFormat = viewFormatFor(program, policy, identity);
    // An R32_UINT view that an atomic touches is the same 4-byte words laid
    // out atomic (the lensflare occluder's pixel stage counts into
    // FlareOcclusionBuffer with atomic_iadd); loads and stores then go through
    // atomicLoad/atomicStore.
    const atomicView = (viewFormat === "R32_UINT" || viewFormat === "R32_SINT") && isAtomicallyAccessed(program, bindingRegister(binding));
    if (viewFormat && binding.resourceDimension === "buffer" && !atomicView)
    {
        return typedBufferViewLayout(binding, viewFormat, "read_write");
    }
    // A buffer Carbon creates R32_SINT (the typed-view table) is the signed
    // atomic words, in every stage: the render-stage view is only for loads.
    const signedAtomic = policy.signedAtomicI32Identities.has(identity) || policy.typedViews.get(identity) === "R32_SINT";
    const scalar = signedAtomic ? "sint" : "uint";
    if (binding.resourceDimension !== "buffer"
        || returns.length !== 4 || returns.some((entry) => entry !== scalar))
    {
        throw new Error(
            `WGSL storage resource ${binding.id} shape is not supported; `
            + (signedAtomic
                ? "a signed counter requires a uniform sint typed buffer UAV"
                : "only typed uint buffer UAVs are supported")
            + ` (dimension ${binding.resourceDimension}, returns ${JSON.stringify(returns)}, view ${viewFormat ?? "none"})`
        );
    }
    return {
        declaration: "var<storage, read_write>",
        type: `array<atomic<${signedAtomic ? "i32" : "u32"}>>`,
        buffer: {
            type: "storage",
            hasDynamicOffset: false,
            minBindingSize: 4
        }
    };
}

/**
 * Typed texture UAVs as WGSL storage textures, write-only, for compute.
 *
 * WGSL names a storage texture's format where DXBC names only the component
 * type, so a float4 UAV takes `rgba16float`: a WebGPU storage format, and the
 * format Carbon's DX12 path chooses when its R11G11B10 target is not
 * UAV-compatible (Tr2ReflectionProbe.cpp:235-236). A render target bound here
 * must be created in it.
 */
const STORAGE_TEXTURE_DIMENSIONS = {
    texture3d: { type: "texture_storage_3d", viewDimension: "3d" },
    texture2d: { type: "texture_storage_2d", viewDimension: "2d" },
    texture2darray: { type: "texture_storage_2d_array", viewDimension: "2d-array" }
};

const STORAGE_TEXTURE_FORMAT = "rgba16float";

/**
 * A typed UAV texture whose Carbon format the policy names: that exact
 * storage format, in the pixel or compute stage, read-write when the program
 * loads it (WebGPU allows read-write access on single-channel 32-bit formats).
 * The declaration must agree with the format's component class.
 */
function namedStorageTextureLayout(program, binding, dimension, returns, format)
{
    const view = TYPED_VIEW_FORMATS[format];
    if (program.stage !== "compute" && program.stage !== "pixel")
    {
        throw new Error(`WGSL storage texture ${binding.id} is not supported in the ${program.stage} stage`);
    }
    if (returns.length !== 4 || returns.some((entry) => entry !== view.returnType))
    {
        throw new Error(`WGSL storage texture ${binding.id} is declared ${returns.join(",") || "untyped"}, which does not match its bound ${format} view`);
    }
    const loaded = isLoadedUav(program, binding);
    if (loaded && view.writeOnly)
    {
        throw new Error(`WGSL storage texture ${binding.id} is loaded, and its bound ${format} view is write-only in WebGPU`);
    }
    const access = loaded ? "read-write" : "write-only";
    return {
        declaration: "var",
        type: `${dimension.type}<${view.storageTextureFormat}, ${loaded ? "read_write" : "write"}>`,
        typedView: format,
        storageTexture: {
            access,
            format: view.storageTextureFormat,
            viewDimension: dimension.viewDimension
        }
    };
}

/** Whether the program reads this UAV back with `ld_uav_typed`. */
function isLoadedUav(program, binding)
{
    const register = bindingRegister(binding);
    return program.instructions.some((instruction) => !instruction.isDeclaration
        && instruction.opcodeName === "ld_uav_typed"
        && instruction.operands.some((operand) => operand.typeName === "uav" && operand.registerIndex === register));
}

function storageTextureLayout(program, binding, dimension, returns, format)
{
    if (format) return namedStorageTextureLayout(program, binding, dimension, returns, format);
    if (program.stage !== "compute")
    {
        throw new Error(`WGSL storage texture ${binding.id} is supported only in the compute stage`);
    }
    if (returns.length !== 4 || returns.some((entry) => entry !== "float"))
    {
        throw new Error(`WGSL storage texture ${binding.id} requires a float4 return type`);
    }
    // Core WebGPU reads back only single-channel 32-bit storage formats.
    const loaded = isLoadedUav(program, binding);
    if (loaded) requireWgslFeature("texture-formats-tier2", `WGSL storage texture ${binding.id}, read back as ${STORAGE_TEXTURE_FORMAT},`);
    return {
        declaration: "var",
        type: `${dimension.type}<${STORAGE_TEXTURE_FORMAT}, ${loaded ? "read_write" : "write"}>`,
        storageTexture: {
            access: loaded ? "read-write" : "write-only",
            format: STORAGE_TEXTURE_FORMAT,
            viewDimension: dimension.viewDimension
        }
    };
}

function samplerLayout(program, binding, nearest)
{
    const declaration = declarationFor(program, binding);
    const mode = declaration.data.samplerModeName;
    // SamplerComparisonState. Its compare function is the effect's sampler
    // state, applied by the backend's sampler descriptor.
    if (mode === "comparison")
    {
        return { declaration: "var", type: "sampler_comparison", sampler: { type: "comparison" } };
    }
    if (mode && mode !== "default")
    {
        throw new Error(`WGSL sampler ${binding.id} has unsupported mode ${mode}`);
    }
    return {
        declaration: "var",
        type: "sampler",
        sampler: { type: nearest.has(bindingIdentity(binding)) ? "non-filtering" : "filtering" }
    };
}

function lowerOne(program, binding, bindingIndex, policy, nearest)
{
    const registerIndex = bindingRegister(binding);
    const registerSpace = bindingSpace(binding);
    if (!Number.isInteger(registerIndex) || registerIndex < 0
        || !Number.isInteger(registerSpace) || registerSpace < 0)
    {
        throw new Error(`WGSL binding ${binding.id} has an unresolved register identity`);
    }
    if (binding.range.unbounded || binding.range.registerCount !== 1)
    {
        throw new Error(`WGSL binding ${binding.id} requires an unsupported array or unbounded range`);
    }
    let layout;
    if (binding.resourceKind === "uniform-buffer") layout = uniformLayout(program, binding);
    else if (binding.resourceKind === "sampled-resource") layout = sampledResourceLayout(program, binding, policy, nearest);
    else if (binding.resourceKind === "sampler") layout = samplerLayout(program, binding, nearest);
    else if (binding.resourceKind === "storage-resource")
    {
        layout = uavBufferLayout(program, binding, policy);
    }
    else throw new Error(`WGSL binding ${binding.id} has unsupported kind ${binding.resourceKind}`);
    const identity = `${binding.resourceKind}:${registerSpace}:${registerIndex}`;
    const visibility = STAGE_VISIBILITY[program.stage];
    if (!visibility) throw new Error(`WGSL binding ${binding.id} has unsupported stage ${program.stage || "unknown"}`);
    return {
        kind: "wgsl-binding",
        id: binding.id,
        identity,
        scopeIdentity: `${identity}@${visibility}`,
        resourceKind: binding.resourceKind,
        generatedSymbol: binding.synthetic
            ? SYNTHETIC_SYMBOL[binding.synthetic]
            : `${KIND_PREFIX[binding.resourceKind]}${registerIndex}${registerSpace ? `_space${registerSpace}` : ""}`,
        registerSpace,
        registerIndex,
        rangeId: binding.range.rangeId ?? null,
        group: 0,
        binding: bindingIndex,
        visibility,
        declarationOffset: binding.declarationOffset,
        ...(typeof binding.transformId === "string"
            ? {
                transformId: binding.transformId,
                arrayLayerCount: binding.arrayLayerCount
            }
            : {}),
        ...layout
    };
}

function normalizeBindingPlan(plan, stage)
{
    if (plan === null || plan === undefined) return null;
    if (plan.format !== "CJS_WGSL_BINDING_PLAN"
        || ![ 1, 2, 3 ].includes(plan.formatVersion)
        || !Array.isArray(plan.bindings))
    {
        throw new TypeError("WGSL binding plan must be a CJS_WGSL_BINDING_PLAN version 1, 2, or 3 document");
    }
    const resourceTransformPlan = plan.resourceTransforms === undefined
        ? null
        : normalizeResourceTransformPlan({
            format: "CJS_WGSL_RESOURCE_TRANSFORM_PLAN",
            formatVersion: 1,
            resourceTransforms: plan.resourceTransforms
        });
    if ((plan.formatVersion === 3) !== Boolean(resourceTransformPlan))
    {
        throw new Error("WGSL binding plan version 3 requires resource transforms, and earlier versions cannot contain them");
    }
    const visibility = STAGE_VISIBILITY[stage];
    if (!visibility) throw new Error(`WGSL binding plan cannot target unsupported stage ${stage || "unknown"}`);
    const requestedShared = plan.sharedIdentities === undefined ? [] : plan.sharedIdentities;
    if (!Array.isArray(requestedShared)
        || requestedShared.some((entry) => typeof entry !== "string" || !IDENTITY_PATTERN.test(entry))
        || new Set(requestedShared).size !== requestedShared.length)
    {
        throw new Error("WGSL binding plan contains invalid shared identities");
    }
    const sharedIdentities = new Set(requestedShared);
    const confirmedShared = new Set();
    const identities = new Map(STAGES.map((name) => [ name, new Map() ]));
    const scopeIdentities = new Set();
    const slots = new Map();
    for (const entry of plan.bindings)
    {
        const identity = bindingIdentity(entry);
        const stages = plan.formatVersion === 1
            ? (sharedIdentities.has(identity) ? LEGACY_SHARED_STAGES : [ visibility ])
            : entry.stages;
        const scopeIdentity = plan.formatVersion === 1
            ? (sharedIdentities.has(identity) ? identity : `${identity}@${visibility}`)
            : entry.scopeIdentity;
        if (!IDENTITY_PATTERN.test(identity)
            || entry.identity !== identity
            || !Array.isArray(stages) || !stages.length
            || stages.some((name) => !STAGES.includes(name))
            || new Set(stages).size !== stages.length
            || !Number.isInteger(entry.group) || entry.group < 0
            || !Number.isInteger(entry.binding) || entry.binding < 0)
        {
            throw new Error(`WGSL binding plan contains an invalid entry ${entry.identity || identity}`);
        }
        validateScopeIdentity(identity, scopeIdentity, stages);
        if (stages.length > 1)
        {
            if (scopeIdentity !== identity || !sharedIdentities.has(identity))
            {
                throw new Error(`WGSL binding plan shares unconfirmed identity ${identity}`);
            }
            confirmedShared.add(identity);
        }
        else if (sharedIdentities.has(identity))
        {
            throw new Error(`WGSL shared identity ${identity} does not cover multiple stages`);
        }
        else if (plan.formatVersion >= 2 && scopeIdentity === identity)
        {
            throw new Error(`WGSL binding plan uses unshared base identity ${identity}`);
        }
        if (scopeIdentities.has(scopeIdentity))
        {
            throw new Error(`WGSL binding plan contains duplicate scope identity ${scopeIdentity}`);
        }
        scopeIdentities.add(scopeIdentity);
        const normalizedEntry = plan.formatVersion === 1
            ? { ...entry, identity, scopeIdentity }
            : entry;
        for (const name of stages)
        {
            if (identities.get(name).has(identity))
            {
                throw new Error(`WGSL binding plan contains overlapping ${name} identity ${identity}`);
            }
            identities.get(name).set(identity, normalizedEntry);
        }
        const slot = `${entry.group}:${entry.binding}`;
        if (slots.has(slot)) throw new Error(`WGSL binding plan assigns ${slot} to multiple scope identities`);
        slots.set(slot, scopeIdentity);
    }
    for (const identity of sharedIdentities)
    {
        if (!confirmedShared.has(identity)) throw new Error(`WGSL binding plan does not contain shared identity ${identity}`);
    }
    return {
        bindings: identities.get(visibility),
        exactStageCoverage: plan.formatVersion >= 2,
        resourceTransformPlan
    };
}

function transformBindings(bindings, plan, stage)
{
    if (!plan) return bindings;
    const transforms = plan.resourceTransforms.filter((transform) =>
        transform.stage === stage);
    if (!transforms.length) return bindings;
    const byIdentity = new Map(bindings.map((binding) => [ bindingIdentity(binding), binding ]));
    const inputs = new Map();
    for (const transform of transforms)
    {
        for (const input of transform.inputs)
        {
            if (inputs.has(input.identity))
            {
                throw new Error(`WGSL resource transforms overlap ${input.identity}`);
            }
            if (!byIdentity.has(input.identity))
            {
                throw new Error(`WGSL resource transform ${transform.id} references missing ${input.identity}`);
            }
            inputs.set(input.identity, { transform, input });
        }
    }
    const output = [];
    for (const binding of bindings)
    {
        const identity = bindingIdentity(binding);
        const mapped = inputs.get(identity);
        if (!mapped)
        {
            output.push(binding);
            continue;
        }
        if (mapped.input.layer !== 0) continue;
        const { transform } = mapped;
        if (transform.output.identity !== identity
            || binding.resourceKind !== "sampled-resource"
            || binding.resourceDimension !== "texture2d"
            || binding.structureStride !== null)
        {
            throw new Error(`WGSL resource transform ${transform.id} cannot replace ${identity}`);
        }
        output.push({
            ...binding,
            resourceDimension: "texture2darray",
            transformId: transform.id,
            arrayLayerCount: transform.output.layerCount
        });
    }
    return output;
}

/**
 * The layout policy: `signedAtomicI32Identities` (from particle emit's profile,
 * or a plan's `array<atomic<i32>>` entries) and `typedViews`, D3D identity to
 * bound view format. Either may be absent; nothing else is accepted.
 */
function normalizeLayoutPolicy(value)
{
    if (value === undefined || value === null)
    {
        return { signedAtomicI32Identities: new Set(), typedViews: new Map() };
    }
    const keys = value && typeof value === "object" && !Array.isArray(value) ? Object.keys(value) : null;
    const atomics = (keys && value.signedAtomicI32Identities) ?? [];
    if (!keys || keys.some((key) => key !== "signedAtomicI32Identities" && key !== "typedViews")
        || !Array.isArray(atomics)
        || atomics.some((identity) =>
            typeof identity !== "string"
            || !/^storage-resource:\d+:\d+$/u.test(identity))
        || new Set(atomics).size !== atomics.length)
    {
        throw new TypeError(
            "WGSL binding layout profile policy must contain unique signedAtomicI32Identities"
        );
    }
    return {
        signedAtomicI32Identities: new Set(atomics),
        typedViews: normalizeTypedBufferViews(value.typedViews)
    };
}

function normalizeTypedBufferViews(value)
{
    const views = new Map();
    if (value === undefined || value === null) return views;
    if (typeof value !== "object" || Array.isArray(value))
    {
        throw new TypeError("WGSL typedViews must map D3D identities to view formats");
    }
    for (const [ identity, format ] of Object.entries(value))
    {
        if (!/^(sampled-resource|storage-resource):\d+:\d+$/u.test(identity) || !TYPED_VIEW_FORMATS[format])
        {
            throw new TypeError(`WGSL typedViews has an unsupported entry ${identity}: ${format}`);
        }
        views.set(identity, format);
    }
    return views;
}

/**
 * Converts D3D register declarations to one deterministic WebGPU bind group.
 * Register spaces participate in ordering and identity; SM 5.1 range ids are
 * deliberately not treated as globally unique bindings.
 *
 * @param {object} program CJS shader IR.
 * @param {object|null} [bindingPlan] Optional pass-global canonical binding plan.
 * @param {object|null} [layoutPolicy] Exact-profile-only typed-layout policy.
 * @param {object|null} [resourceTransformPlan] Validated physical-resource overlay.
 * @param {object[]} [semanticBindings] Authored bindings for this shader stage.
 * @returns {object[]} WebGPU binding records.
 */
export function lowerBindingLayout(
    program,
    bindingPlan = null,
    layoutPolicy = null,
    resourceTransformPlan = null,
    semanticBindings = []
)
{
    if (program.format !== "CJS_SHADER_IR" || program.formatVersion !== 1)
    {
        throw new TypeError("WGSL binding lowering expects CJS_SHADER_IR version 1 input");
    }
    const policy = normalizeLayoutPolicy(layoutPolicy);
    const nearest = nonFilteringSamplers(semanticBindings);
    const planned = normalizeBindingPlan(bindingPlan, program.stage);
    const plannedTransforms = planned ? planned.resourceTransformPlan : null;
    // A plan carries the view formats it was built with, so emitting from it
    // reads each typed buffer the way the plan declared it.
    // Signed atomic words (a table R32_SINT buffer such as ParticleCounters)
    // carry their signedness in the planned type, which the backend block
    // already stores; the typed-view enum there has no R32_SINT.
    for (const [ identity, entry ] of planned ? planned.bindings : [])
    {
        // A stage-scoped plan preserves the authored sampler classification
        // when the emitter consumes it without the original effect metadata.
        if (entry.sampler && entry.sampler.type === "non-filtering") nearest.add(identity);
        if (entry.typedView) policy.typedViews.set(identity, entry.typedView);
        if (entry.type === "array<atomic<i32>>") policy.signedAtomicI32Identities.add(identity);
    }
    const explicitTransforms = normalizeResourceTransformPlan(resourceTransformPlan);
    if (plannedTransforms && explicitTransforms
        && JSON.stringify(plannedTransforms) !== JSON.stringify(explicitTransforms))
    {
        throw new Error("WGSL binding plan and explicit resource transform plan disagree");
    }
    const transforms = plannedTransforms || explicitTransforms;
    const sorted = transformBindings(Array.from(program.bindings).sort((left, right) =>
        bindingSpace(left) - bindingSpace(right)
        || (KIND_ORDER[left.resourceKind] ?? 99) - (KIND_ORDER[right.resourceKind] ?? 99)
        || bindingRegister(left) - bindingRegister(right)
        || left.declarationOffset - right.declarationOffset), transforms, STAGE_VISIBILITY[program.stage]);
    const identities = new Set();
    for (const binding of sorted)
    {
        const identity = `${binding.resourceKind}:${bindingSpace(binding)}:${bindingRegister(binding)}`;
        if (identities.has(identity)) throw new Error(`WGSL binding layout contains duplicate ${identity}`);
        identities.add(identity);
    }
    const lowered = sorted.map((binding, index) =>
        lowerOne(program, binding, index, policy, nearest));
    const symbols = new Map();
    for (const binding of lowered)
    {
        const identity = bindingIdentity(binding);
        if (symbols.has(binding.generatedSymbol) && symbols.get(binding.generatedSymbol) !== identity)
        {
            throw new Error(`WGSL binding layout uses ${binding.generatedSymbol} for multiple identities`);
        }
        symbols.set(binding.generatedSymbol, identity);
    }
    if (!planned) return lowered;
    if (planned.exactStageCoverage && planned.bindings.size !== lowered.length)
    {
        const declared = new Set(lowered.map(bindingIdentity));
        const unexpected = Array.from(planned.bindings.keys()).find((identity) => !declared.has(identity));
        throw new Error(`WGSL binding plan contains unexpected ${STAGE_VISIBILITY[program.stage]} identity ${unexpected || "unknown"}`);
    }
    return lowered.map((binding) =>
    {
        const identity = bindingIdentity(binding);
        const entry = planned.bindings.get(identity);
        if (!entry) throw new Error(`WGSL binding plan does not contain ${identity}`);
        if (bindingFingerprint(entry) !== bindingFingerprint(binding))
        {
            throw new Error(`WGSL binding plan layout for ${identity} does not match the shader declaration`);
        }
        return {
            ...binding,
            identity,
            scopeIdentity: entry.scopeIdentity || identity,
            group: entry.group,
            binding: entry.binding
        };
    });
}
