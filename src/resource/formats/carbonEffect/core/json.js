import { emitLibrary } from "./metadata.js";
/**
 * Tr2 effect JSON emitter.
 *
 * Converts shared effect descriptions into the format's
 * plain JSON contract. Source/header context is supplied explicitly because
 * the canonical description does not own container metadata.
 *
 * `emitEffectJson(effect, description, options)` returns a plain object whose key
 * order mirrors the reader schema below.
 */

import { shaderStageName } from "../../../format/effect/shaderStageNames.js";
import { effectHeader } from "../../../format/effect/effectHeader.js";
import {
    effectiveConstantDefaults, projectAnnotation, projectSampler,
    projectPipelineInput, projectRegister, projectProgram
} from "../../../format/effect/effectProjection.js";

/**
 * Emit one Tr2ShaderPermutation node.
 *
 * @param {object} permutation Decoded permutation axis.
 * @returns {object} Emitted permutation record.
 */
function emitPermutation(permutation)
{
    return {
        name: permutation.name,
        options: permutation.options.slice(),
        defaultOption: permutation.defaultOption,
        description: permutation.description,
        type: permutation.type
    };
}

/**
 * Emit one source-program node. Bytes are included as a plain number
 * array (opaque payload; this package does not decode DXBC/HLSL bytecode).
 *
 * @param {object|null} bytecode Captured shader bytecode, or null.
 * @returns {object|null} Emitted bytecode record, or null.
 */
function emitShaderBytecode(bytecode)
{
    if (!bytecode) return null;
    return {
        stageType: bytecode.stageType,
        stageName: bytecode.stageName,
        shaderSize: bytecode.shaderSize,
        stringTableOffset: bytecode.stringTableOffset,
        effectName: bytecode.effectName,
        bytes: Array.from(bytecode.bytes)
    };
}

/**
 * Emit one Tr2EffectConstant node.
 *
 * @param {object} constant Decoded constant-buffer field metadata.
 * @returns {object} Emitted constant record.
 */
function emitConstant(constant)
{
    return {
        name: constant.name,
        offset: constant.offset,
        size: constant.size,
        type: constant.type,
        dimension: constant.dimension,
        elements: constant.elements,
        isSRGB: constant.isSRGB,
        isAutoregister: constant.isAutoregister
    };
}

/**
 * Emit one Tr2EffectResource (SRV or UAV) node.
 *
 * @param {number} registerIndex Shader register index.
 * @param {object} resource Decoded resource metadata.
 * @returns {object} Emitted resource record.
 */
function emitResource(registerIndex, resource)
{
    return {
        registerIndex,
        name: resource.name,
        type: resource.type,
        arrayElements: resource.arrayElements,
        isSRGB: resource.isSRGB,
        isAutoregister: resource.isAutoregister
    };
}

/**
 * Emit one Tr2SamplerSetup node.
 *
 * @param {number} registerIndex Shader register index.
 * @param {object} samplerSetup Decoded sampler setup (name + descriptor).
 * @returns {object} Emitted sampler record.
 */
function emitSampler(registerIndex, samplerSetup)
{
    const { name, sampler } = projectSampler(samplerSetup);
    return {
        registerIndex,
        name,
        isDynamic: !!sampler.isDynamic,
        comparison: !!sampler.comparison,
        minFilter: sampler.minFilter,
        magFilter: sampler.magFilter,
        mipFilter: sampler.mipFilter,
        addressU: sampler.addressU,
        addressV: sampler.addressV,
        addressW: sampler.addressW,
        mipLODBias: sampler.mipLODBias,
        maxAnisotropy: sampler.maxAnisotropy,
        comparisonFunc: sampler.comparisonFunc,
        borderColor: (sampler.borderColor || []).slice(),
        minLOD: sampler.minLOD,
        maxLOD: sampler.maxLOD
    };
}

/**
 * Emit one Tr2EffectStageInput node, or null for stages absent from a pass.
 *
 * @param {object|undefined} stageInput Decoded stage input, if present.
 * @param {number} stageType Trinity shader stage enum value.
 * @returns {object|null} Emitted stage-input record, or null.
 */
function emitStageInput(stageInput, stageType, context)
{
    if (!stageInput || !stageInput.exists) return null;

    const signature = stageInput.signature || {};

    return {
        stageType,
        stageName: shaderStageName(stageType),
        constants: (stageInput.constants || []).map((constant) => emitConstant(constant)),
        resources: Array.from(
            stageInput.resources || [],
            ([ registerIndex, resource ]) => emitResource(registerIndex, resource)
        ),
        samplers: Array.from(
            stageInput.samplers || [],
            ([ registerIndex, sampler ]) => emitSampler(registerIndex, sampler)
        ),
        uavs: Array.from(
            stageInput.uavs || [],
            ([ registerIndex, resource ]) => emitResource(registerIndex, resource)
        ),
        bytecode: emitShaderBytecode(stageInput.sourceProgram ? { ...projectProgram(stageInput.sourceProgram, stageType, context), bytes: stageInput.sourceProgram.bytes } : null),
        signature: {
            pipelineInputs: (signature.pipelineInputs || []).map(projectPipelineInput),
            registers: (signature.registers || []).map(entry => projectRegister(entry, stageType)),
            threadGroupSize: signature.threadGroupSize ? { ...signature.threadGroupSize } : null
        }
    };
}

/**
 * Emit one Tr2Pass node.
 *
 * @param {object} pass Decoded technique pass.
 * @returns {object} Emitted pass record.
 */
function emitPass(pass, context)
{
    return {
        shaderTypeMask: pass.shaderTypeMask,
        stageInputs: pass.stageInputs.map((stageInput, stageType) => emitStageInput(stageInput, stageType, context)),
        renderStates: pass.renderStateValues.map(({ state, value }) => ({ key: state, value }))
    };
}

/**
 * Emit one Tr2EffectTechnique node.
 *
 * @param {object} technique Decoded technique.
 * @returns {object} Emitted technique record.
 */
function emitTechnique(technique, context)
{
    return {
        name: technique.name,
        shaderTypeMask: technique.shaderTypeMask,
        passes: technique.passes.map((pass) => emitPass(pass, context)),
        // Shader-library (v14+ ray tracing) metadata has no dedicated class
        // key yet; emitted as plain, JSON-compatible data.
        libraries: technique.libraries.map(library =>
        {
            const metadata = emitLibrary(library);
            return {
                ...metadata,
                globalInput: {
                    ...metadata.globalInput,
                    constantValues: Array.from(effectiveConstantDefaults(library.globalInput).constantValues)
                },
                localInput: {
                    ...metadata.localInput,
                    constantValues: Array.from(effectiveConstantDefaults(library.localInput).constantValues)
                },
                libraryHandle: library.libraryHandle,
                sourceProgram: library.sourceProgram ? {
                    ...projectProgram(library.sourceProgram, 2, { ...context, stageName: "library" }),
                    bytes: Array.from(library.sourceProgram.bytes)
                } : null
            };
        })
    };
}

/**
 * Serializes a map of parameter names to annotation arrays as plain data.
 *
 * @param {Map<string, object[]>} annotations Annotation map.
 * @returns {object[]} JSON-safe annotation groups.
 */
function emitAnnotations(annotations)
{
    return Array.from(annotations.entries(), ([ name, entries ]) => ({
        name,
        annotations: entries.map(projectAnnotation)
    }));
}

/**
 * Emit one Tr2EffectDescription node: one resolved permutation's decoded
 * techniques, passes, and stage metadata.
 *
 * @param {object} description Decoded effect description (`Tr2Shader.GetEffectDescription()`).
 * @returns {object} Emitted effect-description record.
 */
function emitEffectDescription(description, context)
{
    return {
        version: context.version,
        effectName: context.effectName,
        techniques: description.techniques.map((technique) => emitTechnique(technique, context)),
        annotations: emitAnnotations(description.annotations),
        readError: null
    };
}

/**
 * The `emit: "json"` effect graph:
 *
 * ```text
 * Root: version, compilerVersion, sourcePath, bodyCount, loadError,
 *       permutations: Permutation[], effect: EffectDescription | null
 * Permutation: name, options, defaultOption, description, type
 * EffectDescription: version, effectName, techniques: Technique[],
 *       annotations: { name, annotations[] }[], readError
 * Technique: name, shaderTypeMask, passes: Pass[], libraries (plain data)
 * Pass: shaderTypeMask, stageInputs: (StageInput | null)[],
 *       renderStates: { key, value }[]
 * StageInput: stageType, stageName, constants: Constant[],
 *       resources: Resource[], samplers: Sampler[], uavs: Resource[],
 *       bytecode: ShaderBytecode | null,
 *       signature: { pipelineInputs, registers, threadGroupSize }
 * Constant: name, offset, size, type, dimension, elements, isSRGB, isAutoregister
 * Resource: registerIndex, name, type, arrayElements, isSRGB, isAutoregister
 * Sampler: registerIndex, name, isDynamic, comparison, min/mag/mipFilter,
 *       addressU/V/W, mipLODBias, maxAnisotropy, comparisonFunc,
 *       borderColor, minLOD, maxLOD
 * ShaderBytecode: stageType, stageName, shaderSize, stringTableOffset,
 *       effectName, bytes (number[])
 * ```
 *
 * `effect` is the body selected by the `permutation` option (an array of
 * `{ name, value }` or a `Map`) over the container's default option set;
 * canonical global effect options take precedence over both.
 * `stageInputs` is indexed by stage type; an absent stage is `null`. Bytecode
 * bytes are opaque; the `dxbc` format decodes them. `loadError` and
 * `readError` are `{ name, message }` when the container or the selected body
 * failed to decode, otherwise `null`.
 *
 * @typedef {object} HlslEffectJson
 */

/**
 * Convert a container reader and its selected description into the documented plain JSON shape.
 *
 * @param {object} effect Container reader.
 * @param {object|null} description Decoded effect description, or null.
 * @returns {object} Plain JSON-compatible effect graph.
 */
export function emitEffectJson(effect, description)
{
    const header = effectHeader(effect);
    const context = { version: header.version, effectName: effect.source };

    return {
        version: header.version,
        compilerVersion: header.compilerVersion,
        sourcePath: effect.source,
        bodyCount: header.records.length,
        permutations: header.permutations.map((permutation) => emitPermutation(permutation)),
        effect: description ? emitEffectDescription(description, context) : null,
        loadError: null
    };
}
