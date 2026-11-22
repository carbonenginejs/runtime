import { effectHeader } from "../../../format/effect/effectHeader.js";
import { asUint8Array } from "#utils/bytes";
import { CjsCarbonEffectFormat } from "../../carbonEffect/index.js";
import { resolveSelectedOptions } from "../../carbonEffect/core/metadata.js";
import { normalizeEffectPermutation, validateResolvedPermutation } from "../../../format/effect/effectPermutationSelection.js";
import { buildEffectBindingManifest } from "../../../format/effect/effectBindingManifest.js";
import { Tr2EffectResource } from "../../../shader/reflection/Tr2EffectResource.js";
import { ShaderType as RenderContext } from "#consts/render-context";
import { shaderStageName } from "../../../format/effect/shaderStageNames.js";
import { projectSampler, projectResource, projectConstant, projectPipelineInput, projectRegister } from "../../../format/effect/effectProjection.js";

import {
    buildEffectPermutationGraph,
    EFFECT_PERMUTATION_GRAPH_FORMAT,
    EFFECT_PERMUTATION_GRAPH_VERSION
} from "../../../format/effect/effectPermutationGraph.js";
import { emitGlslWithOptions } from "./helpers.js";
import { inspectGlslEffectContainer } from "./inspectGlslEffectContainer.js";
import { inspectRasterCompleteness } from "./glslEffectCompleteness.js";
import { recogniseTextureArrayFamilies } from "../../hlsl/core/textureArrayFamilies.js";
import { viewFormatForParameter } from "../../hlsl/core/carbonTypedViews.js";
import {
    recogniseLocalLightFamily,
    stripLocalLightBindings
} from "../../hlsl/core/localLightFamily.js";
import { buildGlslBackendBodySet } from "./glslBackendBodySet.js";
import { buildGlslEffectContainer } from "./buildGlslEffectContainer.js";
import { sha256Bytes } from "../../../format/effect/sha256.js";
import { resolveWriteVersion } from "../../../format/carbonEffect/carbonEffectRecords.js";

/**
 * INFO record version for the in-memory build result.
 *
 * This lived in effectPackageValidation.js, which validated a written chunk
 * package by reading it back. There is no chunk package to read back, so that
 * file is gone and its one surviving constant lives with its only user.
 */
const EFFECT_INFO_VERSION = 3;

const PACKAGE_VERSION = "0.11.1";

/**
 * Builds a complete Carbon WebGL package from compiled Tr2 effect bytes.
 *
 * This browser-safe path owns whole-effect selection, stage translation,
 * package assembly, and structural qualification. Filesystem and native-tool
 * concerns remain in Node callers.
 *
 * `info.completeness`: `sourceComplete` is true only for a version-15 source
 * effect; `backendComplete` and `runtimeComplete` are always false, because a
 * successful translation or link does not prove the engine's binding/layout
 * and transform handling, and live GPU objects are outside this format.
 * `qualification.ok` separately reports whether the selected programs
 * translated and formed complete raster passes; when it is false
 * the build throws unless `allowFailures` is set. The derived permutation
 * graph always covers every source permutation; only the backend programs
 * follow the selection.
 *
 * Named `permutation` requests and `mode: "selected"` translate only the
 * resolved body; `mode: "all"` or `allPermutations: true` retains strict whole-
 * effect translation. With no mode or permutation request the existing whole-
 * effect default remains. `allPermutations: false` selects the default body.
 * The shared Carbon writer retains every permutation row and its body aliases.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} input Compiled effect bytes.
 * @param {object} [options] Selection, provenance, and emitter policy.
 * @returns {object} Package bytes plus inspection and qualification records.
 */
export function buildEffectPackage(input, options = {})
{
    const values = normalizeOptions(input, options);
    // Resolved before any translation work, so an unwritable version is refused
    // up front. What lands in `info.containerVersion` is what was emitted.
    const containerVersion = resolveWriteVersion(options.version);
    const reader = CjsCarbonEffectFormat.read(values.sourceBytes, {
        emit: "raw",
        source: values.source
    });

    const sourceIdentity = normalizeSourceIdentity(values);
    // One INFO version means one contract, and that contract requires complete
    // source reflection, which only version-15 input can supply.
    if (effectHeader(reader).version !== 15)
    {
        throw new Error(
            "Effect package requires a version-15 compiled effect, got version "
            + (effectHeader(reader).version ?? "unknown")
        );
    }

    // Carbon owns mixed-radix resolution (Tr2EffectRes.cpp:51-136). Browser
    // translation additionally asserts that every requested option resolved.
    const selected = resolveSelectedOptions(reader, values.permutation);
    validateResolvedPermutation(values.permutation, selected.selectedOptions);
    const permutationGraph = buildEffectPermutationGraph(effectHeader(reader));
    const variants = buildExportVariants(reader, values.allPermutations, selected.bodyIndex);
    const bodyMap = new Map();
    const stageMap = new Map();
    const shaderMap = new Map();

    for (const variant of variants)
    {
        if (bodyMap.has(variant.bodyKey))
        {
            continue;
        }

        const effectDescription = CjsCarbonEffectFormat.readDescription(reader, variant.permutationIndex);

        if (!effectDescription)
        {
            bodyMap.set(variant.bodyKey, {
                key: variant.bodyKey,
                bodyOffset: variant.bodyOffset,
                bodySize: variant.bodySize,
                firstVariantKey: variant.key,
                error: "Effect description is unavailable",
                manifest: null,
                stages: []
            });
            continue;
        }

        const manifest = buildEffectBindingManifest(effectDescription, { version: effectHeader(reader).version, effectName: values.source });
        const collection = collectStages(effectDescription, values.selection);
        const body = {
            key: variant.bodyKey,
            bodyOffset: variant.bodyOffset,
            bodySize: variant.bodySize,
            firstVariantKey: variant.key,
            error: collection.errors.length ? collection.errors.join("; ") : null,
            // Dropping the light family removes its declarations from the
            // shader, so the manifest must stop advertising them too.
            manifest: values.localLights === "drop"
                ? stripLocalLightBindings(manifest.toJSON())
                : manifest.toJSON(),
            stages: []
        };

        for (const stage of collection.stages)
        {
            const stageKey = `${variant.bodyKey}.${stage.key}`;
            const shaderKey = `shader_${stageKey}`;
            const contract = buildStageContract(stage);
            const stageRecord = {
                key: stageKey,
                bodyKey: variant.bodyKey,
                localKey: stage.key,
                techniqueName: stage.techniqueName,
                passIndex: stage.passIndex,
                stageType: stage.stageType,
                stageName: stage.stageName,
                shaderHandle: stage.shaderHandle,
                shaderSize: stage.bytecode.shaderSize,
                stringTableOffset: stage.bytecode.stringTableOffset,
                shaderKey,
                contract
            };

            stageMap.set(stageKey, stageRecord);
            body.stages.push(stageKey);
            shaderMap.set(shaderKey, {
                key: shaderKey,
                firstStageKey: stageKey,
                firstBodyKey: variant.bodyKey,
                stageName: stage.stageName,
                shaderSize: stage.bytecode.shaderSize,
                stringTableOffset: stage.bytecode.stringTableOffset,
                bytes: stage.bytecode.bytes,
                textureArrays: stage.textureArrays,
                typedViewFormats: stage.typedViewFormats,
                emulatedAddressing: stage.emulatedAddressing,
                localLights: stage.localLights,
                contracts: [ {
                    stageKey,
                    techniqueName: stage.techniqueName,
                    passIndex: stage.passIndex,
                    stageName: stage.stageName,
                    contract
                } ]
            });
        }

        bodyMap.set(variant.bodyKey, body);
    }

    translateStages(shaderMap, stageMap, values);

    const bodies = Array.from(bodyMap.values());
    const stages = Array.from(stageMap.values());
    const translatedShaders = Array.from(shaderMap.values()).map((record) =>
    {
        const { bytes, emit, ...output } = record;

        output.primaryContract = mergeShaderContracts(output.contracts);
        return output;
    });
    const failedShaders = translatedShaders.filter((record) =>
        !record.hlsl2webgl?.ok && !record.excluded);
    const excludedShaders = translatedShaders.filter((record) => record.excluded);
    const failedBodies = bodies.filter((body) => body.error);
    // The same rule the validator applies to a finished file. This function used
    // to carry its own copy, and the two had already drifted: the local one had
    // dropped `hlsl2webgl.reason` from its reason chain, so the library and the
    // validator could describe one incomplete pass two different ways. If two
    // places must agree, one of them calls the other.
    const rasterCompleteness = inspectRasterCompleteness(stages, translatedShaders);
    const availableShaderCount = translatedShaders.filter((record) =>
        record.hlsl2webgl?.ok && record.source).length;
    const info = {
        format: "CARBON_WEBGL",
        formatVersion: EFFECT_INFO_VERSION,
        packageKind: values.allPermutations
            ? "tr2-effect-webgl-permutations"
            : "tr2-effect-webgl",
        // What these bytes ARE, next to `sourceEffectVersion` below, which is
        // what they were read FROM. The reader accepts 2..15; the writer emits
        // 15 only, so the two are not the same number and a consumer must not
        // infer one from the other.
        containerVersion,
        targetBackend: "webgl",
        // The producer identity names the current import surface. PACKAGE_VERSION
        // independently versions the translated artifact semantics.
        backendPackage: "@carbonenginejs/runtime/resource/formats/webgl",
        backendPackageVersion: PACKAGE_VERSION,
        generatedAt: values.generatedAt,
        sourcePath: values.source,
        outputPath: values.outputPath,
        sourceIdentity,
        translator: "dxbc-js-emitter",
        translatorVersion: PACKAGE_VERSION,
        language: "es300",
        flags: null,
        selection: values.selection,
        permutationMode: values.allPermutations ? "all" : "selected",
        defaultPermutationIndex: defaultPermutationIndex(effectHeader(reader).permutations),
        sourceEffectVersion: effectHeader(reader).version,
        sourceBodyCoverage: "all-unique",
        backendBodyCoverage: values.allPermutations ? "all" : "selected",
        backendProgramCoverage: selectionCoversWholeEffect(values.selection)
            ? "all-stages"
            : "filtered",
        permutationCount: variants.length,
        uniqueBodyCount: bodies.length,
        sourcePermutationCount: permutationGraph.variants.length,
        sourceUniqueBodyCount: permutationGraph.bodies.length,
        permutationGraph: {
            format: EFFECT_PERMUTATION_GRAPH_FORMAT,
            formatVersion: EFFECT_PERMUTATION_GRAPH_VERSION,
            permutationCount: permutationGraph.variants.length,
            uniqueBodyCount: permutationGraph.bodies.length
        },
        bodyStageCount: stages.length,
        uniqueShaderCount: translatedShaders.length,
        translatedShaderCount: translatedShaders.length - failedShaders.length - excludedShaders.length,
        excludedShaderCount: excludedShaders.length,
        failedShaderCount: failedShaders.length,
        failedBodyCount: failedBodies.length,
        expectedRasterPassCount: rasterCompleteness.expectedPassCount,
        completeRasterPassCount: rasterCompleteness.completePassCount,
        incompleteRasterPassCount: rasterCompleteness.incompletePasses.length,
        availableShaderCount,
        allowFailures: values.allowFailures,
        completeness: {
            packageValid: true,
            sourceComplete: effectHeader(reader).version === 15,
            backendComplete: false,
            runtimeComplete: false
        }
    };
    const metadata = {
        generatedAt: values.generatedAt,
        sourcePath: values.source,
        bodyIndex: selected.bodyIndex,
        selectedOptions: selected.selectedOptions,
        effectResource: {
            version: effectHeader(reader).version,
            compilerVersion: effectHeader(reader).compilerVersion,
            compilerVersionBytes: effectHeader(reader).compilerVersionBytes,
            sourcePath: values.source,
            stringTableSize: effectHeader(reader).stringTableSize,
            offsetCount: effectHeader(reader).records.length,
            permutations: effectHeader(reader).permutations,
            offsets: effectHeader(reader).records,
            loadError: null
        },
        permutations: effectHeader(reader).permutations,
        variants,
        bodies: bodies.map((body) => ({
            key: body.key,
            bodyOffset: body.bodyOffset,
            bodySize: body.bodySize,
            firstVariantKey: body.firstVariantKey,
            error: body.error,
            manifest: body.manifest
        }))
    };
    const glsl = {
        format: "CARBON_WEBGL_GLSL_SET",
        formatVersion: 1,
        language: "es300",
        permutationMode: info.permutationMode,
        selection: values.selection,
        variants: variants.map((variant) => ({
            key: variant.key,
            permutationIndex: variant.permutationIndex,
            bodyKey: variant.bodyKey
        })),
        bodies: bodies.map((body) => ({
            key: body.key,
            error: body.error,
            stages: body.stages
        })),
        stages,
        shaders: translatedShaders
    };
    const qualification = qualifyEffectPackage({
        info,
        metadata,
        glsl,
        failedShaders,
        excludedShaders,
        failedBodies,
        rasterCompleteness,
        availableShaderCount
    });
    if (!qualification.ok && !values.allowFailures)
    {
        throw new Error(
            `Carbon WebGL target is incomplete; output was not built. ${qualification.errors.join("; ")}`
        );
    }

    // The container is the effect. `bytes` is its bytes, and there is no second
    // artifact — the chunk package this function used to build alongside it is
    // gone, along with the chunk assembly that produced it.
    //
    // `info`, `metadata`, `glsl` and `permutationGraph` are still returned.
    // They are the in-memory build result, which is richer than
    // anything the wire carries: the reasons a translation failed live there and
    // nowhere else. What changed is that they are no longer *also* serialised
    // into tagged chunks beside the container.
    const backendBodySet = buildGlslBackendBodySet({
        bodies,
        stages,
        shaders: translatedShaders,
        variants,
        permutationGraph
    });
    const container = buildGlslEffectContainer(
        reader,
        permutationGraph,
        backendBodySet,
        { compilerVersion: effectHeader(reader).compilerVersionBytes, version: containerVersion }
    );

    const bytes = container.bytes;
    const inspection = inspectGlslEffectContainer(bytes, {
        source: values.source
    });

    return {
        bytes,
        permutationCount: container.permutationCount,
        bodyCount: container.bodyCount,
        backendBodySet,
        info: info,
        metadata: metadata,
        permutationGraph,
        glsl: glsl,
        inspection: inspection,
        qualification: qualification
    };
}

function normalizeOptions(input, options)
{
    if (!options || typeof options !== "object" || Array.isArray(options))
    {
        throw new TypeError("Carbon WebGL effect options must be an object");
    }

    const sourceBytes = asUint8Array(input, "CjsWebglFormat input");
    const source = String(options.source ?? "memory").trim() || "memory";
    const selection = {
        technique: options.technique === undefined || options.technique === null
            ? null
            : String(options.technique),
        pass: options.pass === undefined || options.pass === null ? null : Number(options.pass),
        stage: options.stage === undefined || options.stage === null
            ? null
            : String(options.stage).toLowerCase()
    };

    if (selection.pass !== null
        && (!Number.isSafeInteger(selection.pass) || selection.pass < 0))
    {
        throw new TypeError("Carbon WebGL effect pass must be a non-negative integer or null");
    }

    if (selection.stage !== null
        && ![ "vertex", "pixel", "compute" ].includes(selection.stage))
    {
        throw new TypeError(`Unsupported Carbon WebGL effect stage: ${selection.stage}`);
    }

    if (options.emitterOptions !== undefined
        && (!options.emitterOptions || typeof options.emitterOptions !== "object"
            || Array.isArray(options.emitterOptions)))
    {
        throw new TypeError("Carbon WebGL emitterOptions must be an object");
    }

    if (options.allPermutations !== undefined && typeof options.allPermutations !== "boolean")
    {
        throw new TypeError("Effect allPermutations compatibility option must be boolean");
    }
    // Tr2EffectRes sends either mode:"all" or permutation:[...]. Preserve the
    // format's pre-existing whole-effect default for callers that send neither.
    const mode = String(options.allPermutations === true ? "all" : options.mode
        ?? (options.permutation !== undefined || options.allPermutations === false ? "selected" : "all")).trim();
    if (mode !== "selected" && mode !== "all")
    {
        throw new Error(`Effect package mode ${mode || "<empty>"} is not supported; supported modes are selected and all`);
    }

    return {
        sourceBytes,
        source,
        outputPath: normalizeOptionalString(options.outputPath, "Carbon WebGL outputPath"),
        sourceIdentity: options.sourceIdentity ?? null,
        generatedAt: options.generatedAt === undefined || options.generatedAt === null
            ? null
            : new Date(options.generatedAt).toISOString(),
        allPermutations: mode === "all",
        permutation: normalizeEffectPermutation(options.permutation),
        allowFailures: options.allowFailures === true,
        selection,
        // How to lower a recognised local-light family. Defaults to leaving it
        // alone, so a caller that does not ask gets the shader's own resources
        // and the honest texture count.
        localLights: normalizeLocalLightMode(options.localLights),
        // Whether to keep `LightProfileArray`. "keep", the default, samples it,
        // because Tr2LightManager writes each light's biased profile slot into
        // flags bits 4-15 and the shader samples the array when it is non-zero.
        // It costs one sampler unit, so the budget walk drops it as its last
        // step, after every family merge, when a stage still does not fit.
        // "drop" always replaces its samples with 1.0, the no-profile value.
        lightProfile: normalizeLightProfileMode(options.lightProfile),
        // Texture units each translated stage may occupy: one number for every
        // stage, or the device's per-stage limits as `{ vertex, pixel }`
        // (MAX_VERTEX_TEXTURE_IMAGE_UNITS, MAX_TEXTURE_IMAGE_UNITS). Lowering is
        // ordered and stops at the first selection that fits, so this is what
        // decides how much lowering happens rather than the family table. 16,
        // WebGL2's guaranteed minimum, is the default when no device is known;
        // null merges every recognised family unconditionally.
        textureUnitBudget: normalizeTextureUnitBudget(options.textureUnitBudget),
        emitterOptions: { ...(options.emitterOptions ?? {}) }
    };
}

/** WebGL2's guaranteed texture units per stage, and ANGLE's D3D11 figure. */
const DEFAULT_TEXTURE_UNIT_BUDGET = 16;

/**
 * @typedef {object} TextureUnitBudget
 * @property {number} vertex Units the vertex stage may occupy.
 * @property {number} pixel Units the pixel stage may occupy; a compute stage,
 *   lowered to a fragment pass, takes this one too.
 */

/**
 * Normalizes the texture-unit budget to one per stage.
 *
 * @param {number|TextureUnitBudget|null|undefined} value Requested budget.
 * @returns {TextureUnitBudget|null} Per-stage budget, or null for no budget.
 */
function normalizeTextureUnitBudget(value)
{
    if (value === undefined) value = DEFAULT_TEXTURE_UNIT_BUDGET;
    if (value === null) return null;

    const budget = typeof value === "number" ? { vertex: value, pixel: value } : value;
    for (const stage of [ "vertex", "pixel" ])
    {
        if (!Number.isInteger(budget?.[stage]) || budget[stage] < 1)
        {
            throw new Error(`Carbon WebGL textureUnitBudget must be a positive integer, { vertex, pixel } of them, or null; got ${JSON.stringify(value)}`);
        }
    }

    return { vertex: budget.vertex, pixel: budget.pixel };
}

/** Counts the sampler uniforms a translated stage declares. */
function countTextureUnits(source)
{
    return (String(source ?? "").match(/^\s*uniform\s+(?:\w+\s+)?u?sampler\w+\s+\w+\s*;/gmu) ?? []).length;
}

/**
 * The family the `LightProfileArray` drop is tried before. The drop costs
 * profiled lights their shape on the stages that reach it (the heat-detail
 * quads at 16 units); the PMDG pack costs a rebuilt texture on every member
 * change, so it stays the last step.
 */
const LIGHT_PROFILE_DROP_BEFORE_FAMILY = "pmdg-channel-pack";

/**
 * @typedef {object} TextureBudgetLowering
 * @property {object} result The emitted stage.
 * @property {Array<object>} textureArrays The family plans the emit merged.
 * @property {boolean} profileDropped Whether the emit dropped `LightProfileArray`.
 */

/**
 * Emits a stage with as few texture-array merges as the budget allows.
 *
 * The families are tried in table order and the walk stops at the first
 * selection that fits, so a stage already under the budget merges nothing. Each
 * step costs one more emit, which is build-time work traded for one fewer array
 * texture to compose at runtime.
 *
 * Dropping `LightProfileArray` is one more step, taken just before the
 * `LIGHT_PROFILE_DROP_BEFORE_FAMILY` merge, or last when that family is absent.
 * A null budget merges every family and keeps the profile, since nothing has to
 * fit.
 *
 * When nothing fits, the fully lowered emit is returned rather than an error:
 * the caller's own unit audit reports the overflow with the whole program in
 * hand, and failing here would lose the best available result.
 *
 * @param {Function} emit Emits one stage for a selection of family plans and
 *   whether to drop the profile.
 * @param {Array<object>} plans Recognised family plans, in table order.
 * @param {number|null} budget Units the program may occupy, or null for all.
 * @param {boolean} canDropProfile Whether the profile drop is an available step.
 * @returns {TextureBudgetLowering} Emit, its selection, and the profile decision.
 */
function lowerToTextureBudget(emit, plans, budget, canDropProfile)
{
    if (budget === null) return { result: emit(plans, false), textureArrays: plans, profileDropped: false };

    // The steps are the plans in order, with the profile drop at `dropStep`.
    const before = plans.findIndex((plan) => plan.family === LIGHT_PROFILE_DROP_BEFORE_FAMILY);
    const dropStep = !canDropProfile ? -1 : before < 0 ? plans.length : before;
    const stepCount = plans.length + (canDropProfile ? 1 : 0);

    let selected = [];
    let profileDropped = false;
    let result = emit(selected, profileDropped);

    for (let step = 0; step < stepCount && countTextureUnits(result.source) > budget; step++)
    {
        if (step === dropStep) profileDropped = true;
        else selected = plans.slice(0, selected.length + 1);
        result = emit(selected, profileDropped);
    }

    return { result, textureArrays: selected, profileDropped };
}

function normalizeOptionalString(value, name)
{
    if (value === undefined || value === null)
    {
        return null;
    }

    const result = String(value).trim();

    if (!result)
    {
        throw new TypeError(`${name} must be a non-empty string or null`);
    }

    return result;
}

function selectionCoversWholeEffect(selection)
{
    return selection.technique === null
        && selection.pass === null
        && selection.stage === null;
}
function defaultPermutationIndex(permutations)
{
    let multiplier = 1;
    let index = 0;

    for (const permutation of permutations)
    {
        index += (permutation.defaultOption || 0) * multiplier;
        multiplier *= permutation.options.length || 1;
    }

    return index;
}

function bodyKey(record)
{
    return `body_${record.offset}_${record.size}`;
}

function decodePermutationOptions(permutations, permutationIndex)
{
    let remaining = permutationIndex;

    return permutations.map((permutation) =>
    {
        const optionCount = permutation.options.length || 1;
        const optionIndex = optionCount ? remaining % optionCount : 0;

        remaining = Math.floor(remaining / optionCount);
        return {
            name: permutation.name,
            value: permutation.options[optionIndex] || "",
            optionIndex,
            defaultOption: permutation.defaultOption
        };
    });
}

function buildExportVariants(reader, allPermutations, selectedPermutationIndex)
{
    if (allPermutations)
    {
        return effectHeader(reader).records.map((record, variantIndex) =>
        {
            const permutationIndex = Number.isInteger(record.index)
                ? record.index
                : variantIndex;

            return {
                key: `variant_${permutationIndex}`,
                variantIndex,
                permutationIndex,
                tableIndex: variantIndex,
                bodyKey: bodyKey(record),
                bodyOffset: record.offset,
                bodySize: record.size,
                options: decodePermutationOptions(
                    effectHeader(reader).permutations,
                    permutationIndex
                ),
                tableIndexMatchesPermutationIndex:
                    variantIndex === permutationIndex
            };
        });
    }

    const permutationIndex = selectedPermutationIndex;
    const record = effectHeader(reader).records[permutationIndex];

    if (!record)
    {
        throw new Error(`Selected permutation index ${permutationIndex} is not present`);
    }

    return [ {
        key: `variant_${permutationIndex}`,
        variantIndex: permutationIndex,
        permutationIndex,
        tableIndex: permutationIndex,
        bodyKey: bodyKey(record),
        bodyOffset: record.offset,
        bodySize: record.size,
        options: decodePermutationOptions(effectHeader(reader).permutations, permutationIndex),
        tableIndexMatchesPermutationIndex: Number.isInteger(record.index)
            ? record.index === permutationIndex
            : true
    } ];
}

function collectStages(effectDescription, selection)
{
    const stages = [];
    const errors = [];

    for (const technique of effectDescription.techniques ?? [])
    {
        if (selection.technique && technique.name !== selection.technique)
        {
            continue;
        }

        if (!selection.stage && !Number.isInteger(selection.pass)
            && technique.passes.length === 0)
        {
            errors.push(`${technique.name} declares no passes`);
        }

        for (let passIndex = 0; passIndex < technique.passes.length; passIndex++)
        {
            if (Number.isInteger(selection.pass) && passIndex !== selection.pass)
            {
                continue;
            }

            const pass = technique.passes[passIndex];
            let declaredStageCount = 0;

            for (let stageType = 0;
                stageType < RenderContext.SHADER_TYPE_COUNT;
                stageType++)
            {
                const stageInput = pass.stageInputs[stageType];

                if (!stageInput?.exists)
                {
                    continue;
                }

                declaredStageCount++;
                const stageName = shaderStageName(stageType);

                if (selection.stage && stageName !== selection.stage)
                {
                    continue;
                }

                if (!stageInput.sourceProgram)
                {
                    errors.push(
                        `${technique.name}.pass${passIndex}.${stageName} declares shader handle `
                        + `${stageInput.shader ?? "unknown"} but has no shader bytecode`
                    );
                    continue;
                }

                stages.push({
                    key: `${technique.name}.pass${passIndex}.${stageName}`,
                    techniqueName: technique.name,
                    passIndex,
                    stageType,
                    stageName,
                    shaderHandle: stageInput.shader,
                    bytecode: stageInput.sourceProgram,
                    pipelineInputs: (stageInput.signature?.pipelineInputs ?? []).map(projectPipelineInput),
                    registers: (stageInput.signature?.registers ?? []).map(entry => projectRegister(entry, stageType)),
                    resources: mapToJson(stageInput.resources, projectResource),
                    samplers: Array.from(stageInput.samplers, ([registerIndex, entry]) => ({ registerIndex, ...projectSampler(entry) })),
                    uavs: mapToJson(stageInput.uavs, projectResource),
                    constants: (stageInput.constants ?? []).map(projectConstant),
                    // Recognised from reflection here, applied by the emitter.
                    // The recogniser is shared with WebGPU so both backends
                    // merge exactly the same registers.
                    textureArrays: recogniseTextureArrayFamilies(mapToJson(stageInput.resources, projectResource)),
                    // Recognised from reflection here, mapped onto resources by
                    // the emitter, which is the only thing that knows from the
                    // DXBC which resource each sampler serves.
                    emulatedAddressing: recogniseEmulatedAddressing(Array.from(stageInput.samplers, ([registerIndex, entry]) => ({ registerIndex, ...projectSampler(entry) })), mapToJson(stageInput.resources, projectResource)),
                    localLights: recogniseLocalLightFamily(mapToJson(stageInput.resources, projectResource)),
                    // Buffer<> registers whose view format Carbon names, from the
                    // parameter's CjsViewFormat annotation or the shared table.
                    typedViewFormats: typedViewFormatsFor(mapToJson(stageInput.resources, projectResource), effectDescription)
                });
            }

            if (!selection.stage && declaredStageCount === 0)
            {
                errors.push(`${technique.name}.pass${passIndex} declares no shader stages`);
            }
        }
    }

    return { stages, errors };
}

/** Local-light lowering modes this packager accepts. */
const LOCAL_LIGHT_MODES = [ "none", "packed-texture", "constant-buffer", "drop" ];

/** How `LightProfileArray` is treated. */
const LIGHT_PROFILE_MODES = [ "drop", "keep" ];

/**
 * Normalizes the light-profile mode.
 *
 * @param {string|undefined|null} value Requested mode.
 * @returns {string} Normalized mode; "keep" when none is given.
 */
function normalizeLightProfileMode(value)
{
    const mode = value === undefined || value === null ? "keep" : String(value);
    if (!LIGHT_PROFILE_MODES.includes(mode))
    {
        throw new TypeError(
            `Carbon WebGL lightProfile must be one of ${LIGHT_PROFILE_MODES.join(", ")}; got "${mode}"`
        );
    }
    return mode;
}

/**
 * Emitter options that drop `LightProfileArray` and neutralise its samples.
 *
 * Only applies when the local-light family is left alone. `packed-texture` and
 * `constant-buffer` drop the profile through their own record (see
 * `localLightEmitterOptions`), and `drop` stubs it with the rest of the family.
 *
 * @param {object|null} plan Recognised local-light family, if any.
 * @param {string} localLightMode Normalized local-light mode.
 * @param {boolean} dropProfile Whether this emit drops the profile.
 * @returns {object|null} Emitter options, or null when nothing to do.
 */
function lightProfileEmitterOptions(plan, localLightMode, dropProfile)
{
    if (!dropProfile || localLightMode !== "none") return null;
    if (!Number.isInteger(plan?.profileRegister)) return null;
    return { neutralResourceRegisters: [ plan.profileRegister ] };
}

/**
 * Normalizes the local-light lowering mode.
 *
 * @param {string|undefined|null} value Requested mode.
 * @returns {string} Normalized mode.
 */
function normalizeLocalLightMode(value)
{
    if (value === undefined || value === null) return "none";

    const mode = String(value);
    if (!LOCAL_LIGHT_MODES.includes(mode))
    {
        throw new TypeError(
            `Carbon WebGL localLights must be one of ${LOCAL_LIGHT_MODES.join(", ")}; got "${mode}"`
        );
    }
    return mode;
}

/**
 * Builds the emitter profile that lowers a recognised local-light family.
 *
 * Carbon's local lights are two structured buffers plus an optional profile
 * texture. WebGL 2 has no structured buffers, so one of these lowerings is
 * required for the shader to bind its lights at all; WebGPU needs none of it and
 * binds them natively.
 *
 * The constants here match the CLI packager's resolvers exactly, so the two
 * pipelines produce identical output while they still both exist. They are not
 * endorsements: `dataTexelBase` and `capacity` are values that happened to work,
 * and the constant-buffer route is known to fail on light count.
 *
 * The packed and constant-buffer records claim the profile register only when
 * the profile is dropped: a claimed register's samples lower to 1.0. A kept
 * profile is left out of the record and declared as its own `sampler2DArray`.
 * `packedLightProfiles` is a different switch: it reads profiles from a region
 * of the packed light texture that only ccpwgl's binder fills, so with it on
 * the packed record always claims the register.
 *
 * @param {object} plan Recognised local-light family.
 * @param {string} mode Lowering mode.
 * @param {object} emitterOptions Caller layout options; source registers still come from reflection.
 * @param {boolean} dropProfile Whether this emit drops the profile.
 * @returns {object|null} Emitter options fragment, or null when not lowering.
 */
function localLightEmitterOptions(plan, mode, emitterOptions, dropProfile)
{
    if (!plan || mode === "none") return null;

    if (mode === "drop")
    {
        // No lighting at all: the declarations go and every read lowers to zero.
        // Kept because isolating a lighting problem is easier without lights,
        // not because the texture budget needs it any more.
        return { stubResourceRegisters: plan.registers };
    }

    if (mode === "packed-texture")
    {
        return {
            lightPackedTexture: {
                indexRegister: plan.indexRegister,
                dataRegister: plan.dataRegister,
                profileRegister: dropProfile || emitterOptions?.packedLightProfiles === true ? plan.profileRegister : null,
                registerIndex: plan.indexRegister,
                name: "cjsLocalLightTexture",
                // Preserve the caller layout; the native index buffer can occupy 32 MiB.
                dataTexelBase: emitterOptions?.lightPackedTexture?.dataTexelBase ?? 131072
            }
        };
    }

    if (mode === "constant-buffer")
    {
        // Slot 6 is `g_uiTransforms` in the constant-buffer slot contract. There
        // is no collision on space-object shaders, which carry no UI transforms,
        // but this is squatting on a reserved number and should move.
        return {
            lightConstantBuffer: {
                indexRegister: plan.indexRegister,
                dataRegister: plan.dataRegister,
                profileRegister: dropProfile ? plan.profileRegister : null,
                registerIndex: 6,
                name: "cb6",
                capacity: 40
            }
        };
    }

    throw new Error(`Unknown local-light lowering mode "${mode}"`);
}

function translateStages(shaderMap, stageMap, values)
{
    const emitInto = (record, pairVaryings) =>
    {
        try
        {
            // "drop" drops the profile on every emit; "keep" leaves it to the
            // budget walk, which drops it last. The packed transport keeps it
            // without a unit, and the "drop" lowering stubs it already.
            const alwaysDropProfile = values.lightProfile === "drop";
            const canDropProfile = !alwaysDropProfile
                && Number.isInteger(record.localLights?.profileRegister)
                && values.localLights !== "drop"
                && !(values.localLights === "packed-texture" && values.emitterOptions.packedLightProfiles === true);

            const emitWithFamilies = (selected, dropProfile) => emitGlslWithOptions(record.bytes, {
                ...values.emitterOptions,
                source: `${values.source}#${record.firstStageKey}`,
                ...(pairVaryings?.length ? { pairVaryings } : {}),
                ...(selected.length
                    ? {
                        textureArrayFamilies: selected.map((plan) => ({
                            kind: plan.kind,
                            family: plan.family,
                            outputName: plan.outputName,
                            registers: plan.registers
                        }))
                    }
                    : {}),
                ...(record.emulatedAddressing
                    ? { emulatedAddressing: record.emulatedAddressing }
                    : {}),
                ...(record.typedViewFormats?.length ? { typedViewFormats: record.typedViewFormats } : {}),
                ...(localLightEmitterOptions(record.localLights, values.localLights, values.emitterOptions, alwaysDropProfile || dropProfile) ?? {}),
                ...(lightProfileEmitterOptions(record.localLights, values.localLights, alwaysDropProfile || dropProfile) ?? {})
            });

            // The recognised set is kept apart from the selected one because a
            // record can be emitted twice - once plainly, once with paired
            // varyings - and the second pass must lower from everything the
            // reflection offered, not from what the first pass settled on.
            record.recognisedTextureArrays ??= record.textureArrays ?? [];

            const { result, textureArrays, profileDropped } = lowerToTextureBudget(
                emitWithFamilies,
                record.recognisedTextureArrays,
                values.textureUnitBudget === null ? null
                    : record.stageName === "vertex" ? values.textureUnitBudget.vertex : values.textureUnitBudget.pixel,
                canDropProfile
            );

            // The emitted set, not the recognised set: the container's resource
            // transforms must describe the arrays this program actually samples.
            record.textureArrays = textureArrays;

            // Remembered on the record so the body set can emit the resource
            // transform that accounts for a neutralised profile. The transform's
            // identity includes the pass key, which is not known here.
            if (lightProfileEmitterOptions(record.localLights, values.localLights, alwaysDropProfile || profileDropped))
                record.lightProfileNeutral = record.localLights;
            else
                delete record.lightProfileNeutral;

            const stageInterface = normalizeBitangentStageInterface(
                result,
                record
            );

            record.emit = {
                ...result,
                source: stageInterface.source,
                inputs: stageInterface.inputs
            };
            record.source = stageInterface.source;
            record.bindings = result.bindings;
            record.stageInputs = stageInterface.inputs;
            record.stageOutputs = result.outputs;
            record.emitWarnings = result.warnings;
            record.translator = "dxbc-js-emitter";
            record.hlsl2webgl = { ok: true, mode: "js-emitter" };

            if (result.stageName === "compute")
            {
                record.computeFragment = result.computeFragment;
            }

            const issue = validateStageSourceShape(record);

            if (issue)
            {
                record.hlsl2webgl = { ok: false, validationError: issue };
                record.source = null;
            }
        }
        catch (error)
        {
            const message = error?.message || String(error);

            record.hlsl2webgl = {
                ok: false,
                error: message,
                details: error?.details ?? null
            };

            if (/not supported|No GLSL lowering|unimplementable/iu.test(message))
            {
                record.excluded = {
                    reason: message,
                    ...(error?.details?.opcodeName
                        ? { opcodeName: error.details.opcodeName }
                        : {}),
                    ...(error?.details?.dimensionName
                        ? { dimensionName: error.details.dimensionName }
                        : {})
                };
            }
        }
    };

    for (const record of shaderMap.values())
    {
        if (record.stageName !== "vertex")
        {
            emitInto(record, null);
        }
    }

    const pixelVaryingsByPass = new Map();

    for (const stage of stageMap.values())
    {
        if (stage.stageName !== "pixel")
        {
            continue;
        }

        const record = shaderMap.get(stage.shaderKey);

        if (!record?.emit)
        {
            continue;
        }

        pixelVaryingsByPass.set(
            `${stage.bodyKey}|${stage.techniqueName}|${stage.passIndex}`,
            record.emit.inputs
                .filter((input) => typeof input.name === "string"
                    && input.name.startsWith("vs_r"))
                .map((input) => input.register)
                .sort((left, right) => left - right)
        );
    }

    for (const stage of stageMap.values())
    {
        if (stage.stageName !== "vertex")
        {
            continue;
        }

        const record = shaderMap.get(stage.shaderKey);
        const varyings = pixelVaryingsByPass.get(
            `${stage.bodyKey}|${stage.techniqueName}|${stage.passIndex}`
        ) ?? [];

        if (record)
        {
            record.pairVaryings = varyings;
            emitInto(record, varyings);
        }
    }
}

function cloneJson(value)
{
    if (value === undefined || value === null)
    {
        return value;
    }

    return JSON.parse(JSON.stringify(value));
}

/** Buffer<> resources with a known Carbon view format, as { registerIndex, format }. */
function typedViewFormatsFor(resources, effectDescription)
{
    return resources
        .filter((resource) => resource.type === Tr2EffectResource.Type.BUFFER)
        .map((resource) => ({
            registerIndex: resource.registerIndex,
            format: viewFormatForParameter(resource.name, effectDescription.annotations?.get(resource.name))
        }))
        .filter((entry) => entry.format);
}

/**
 * Emit register-indexed reflection through its terminal field projection.
 * @param {Map<number, object>} map Canonical register map.
 * @param {Function} [project] Metadata projection for each entry.
 * @returns {object[]} Register-indexed JSON records.
 */
function mapToJson(map, project = cloneJson)
{
    // The caller always passes a Map; an empty one is the ordinary case and
    // needs no guard. Anything else is a defect in the caller.
    if (!(map instanceof Map))
    {
        throw new TypeError("effectPackage.mapToJson expects a Map.");
    }

    return Array.from(map.entries()).map(([ registerIndex, value ]) => ({
        registerIndex,
        ...project(value)
    }));
}

function buildStageContract(stage)
{
    const pipelineInputs = cloneJson(stage.pipelineInputs ?? []);
    const inputSemantics = pipelineInputs.map((input) => ({
        semantic: `${input.usageName || `USAGE_${input.usage}`}${input.usageIndex || ""}`,
        usage: input.usage,
        usageName: input.usageName,
        usageIndex: input.usageIndex,
        registerIndex: input.registerIndex,
        usedMask: input.usedMask,
        type: input.type,
        dimension: input.dimension
    }));
    const inputNames = new Set(inputSemantics.map((input) => input.usageName));
    const hasNormal = inputNames.has("NORMAL");
    const hasTangent = inputNames.has("TANGENT");
    const hasBinormal = inputNames.has("BINORMAL") || inputNames.has("BITANGENT");
    const hasBlendIndices = inputNames.has("BLENDINDICES")
        || inputNames.has("BLENDINDICE");
    let tangentContract = "none";

    if (hasNormal && hasTangent && hasBinormal)
    {
        tangentContract = "split_tbn";
    }
    else if (!hasNormal && hasTangent)
    {
        tangentContract = "packed_tangent_or_tangent_only";
    }
    else if (hasNormal || hasTangent || hasBinormal)
    {
        tangentContract = "partial_tbn";
    }

    const resources = cloneJson(stage.resources ?? []);
    const samplers = cloneJson(stage.samplers ?? []);
    const uavs = cloneJson(stage.uavs ?? []);
    const constants = cloneJson(stage.constants ?? []);
    const resourceNames = resources.map((entry) => entry.name).filter(Boolean);

    return {
        stageName: stage.stageName,
        stageType: stage.stageType,
        vertex: stage.stageName === "vertex" ? {
            inputs: inputSemantics,
            tangentContract,
            requiresSplitTbn: tangentContract === "split_tbn",
            requiresPackedTangent: tangentContract === "packed_tangent_or_tangent_only",
            requiresSkinning: hasBlendIndices || resourceNames.includes("BoneTransforms"),
            hasBlendIndices
        } : null,
        texturePacking: classifyTexturePacking(resourceNames),
        constantBuffers: (stage.registers ?? [])
            .filter((entry) => entry.registerType === 0)
            .map((entry) => ({
                registerIndex: entry.registerIndex,
                registerSpace: entry.registerSpace,
                registerCount: entry.registerCount,
                arrayCount: entry.arrayCount,
                dynamic: Boolean(entry.dynamic)
            })),
        resources,
        samplers,
        uavs,
        constants
    };
}

/**
 * Samplers whose address mode is decided at bind time rather than in the
 * container, so a gate must exist for them even though the container declares
 * something WebGL2 can express natively.
 *
 * Carbon overrides exactly one family — a pattern layer's sampler, named
 * `<TextureName>Sampler` (`EveSOF.cpp:639`). In the shipped quad family those
 * are `PatternMask1MapSampler` and `PatternMask2MapSampler`; measured across
 * every body of `quadv5.sm_depth`, 120 stages bind them.
 */
const OVERRIDABLE_TEXTURE = /^PatternMask\d*Map$/iu;

/**
 * Recognises samplers whose address mode WebGL2 cannot express.
 *
 * WebGL2 does REPEAT, MIRRORED_REPEAT and CLAMP_TO_EDGE natively. It has no
 * CLAMP_TO_BORDER (mode 4) and no MIRROR_ONCE (mode 5), so those are honoured in
 * the shader and their mode is read at runtime from the address buffer.
 *
 * Returns the modes keyed by SAMPLER register. The emitter maps them onto
 * resources, because only it knows from the DXBC which resource each sampler
 * serves - and the two are not interchangeable: in `decalv5` five textures share
 * one bordered sampler, and each can resolve to a different mode at bind time.
 *
 * Returns null when nothing needs emulating, which is the common case - 492 of
 * 537 shipped effects - and keeps those shaders byte-identical to before.
 *
 * Coverage differs from WGSL by design: this gates authored modes plus the SOF
 * pattern-layer family matched by resource name (the second pass below), while
 * WGSL gates every DYNAMIC sampler (119a2d046). Aligning this to the dynamic
 * rule is optional; patterns are already covered.
 *
 * @param {object[]} samplers Container sampler descriptors, keyed by register.
 * @returns {{samplerModes:object}|null}
 */
function recogniseEmulatedAddressing(samplers, resources)
{
    const samplerModes = {};

    for (const entry of samplers ?? [])
    {
        const registerIndex = entry?.registerIndex;
        const sampler = entry?.value?.sampler ?? entry?.sampler;

        if (!Number.isInteger(registerIndex) || !sampler) continue;

        const u = sampler.addressU;
        const v = sampler.addressV;
        const w = sampler.addressW;
        // The container declares an emulated mode: decals, the specialfx clouds,
        // the compositing blits.
        if ([ u, v, w ].some((m) => m === 4 || m === 5))
        {
            samplerModes[registerIndex] = { u, v, w };
        }
    }

    // Textures whose mode is applied at BIND time, which the container cannot
    // know. Carbon overrides exactly one family (`EveSOF.cpp:639`): a pattern
    // layer's sampler, carrying per-layer user data that may be wrap, clamp or
    // border. The container declares those samplers as WRAP, so the loop above
    // never gates them - which is exactly why border on patterns rendered as
    // clamp-to-edge.
    //
    // Matched on the RESOURCE name rather than the sampler's, because the
    // container reflection leaves sampler names null; the manifest derives them
    // later from metadata, which is not available here. Resource names are
    // present, and the emitter gates by resource register anyway.
    const textures = [];

    for (const entry of resources ?? [])
    {
        const registerIndex = entry?.registerIndex;
        const name = entry?.name ?? entry?.value?.name ?? "";

        if (Number.isInteger(registerIndex) && OVERRIDABLE_TEXTURE.test(name))
        {
            textures.push({ registerIndex });
        }
    }

    if (!Object.keys(samplerModes).length && !textures.length) return null;

    return { samplerModes, ...(textures.length ? { textures } : {}) };
}

function classifyTexturePacking(names)
{
    const values = new Set(names);

    if ([ "NoMap", "PmdgMap", "ArMap" ].some((name) => values.has(name)))
    {
        return "packed_textures";
    }

    if ([ "NormalMap", "RoughnessMap", "MaterialMap", "AlbedoMap",
        "AoMap", "PaintMaskMap" ].some((name) => values.has(name)))
    {
        return "unpacked_textures";
    }

    return "unknown";
}

function mergeShaderContracts(contracts)
{
    const first = contracts?.[0]?.contract ?? null;

    if (!first)
    {
        return null;
    }

    return {
        stageName: first.stageName,
        stageType: first.stageType,
        vertex: first.vertex ? cloneJson(first.vertex) : null,
        texturePacking: first.texturePacking,
        constantBuffers: cloneJson(first.constantBuffers ?? []),
        resourceNames: (first.resources ?? []).map((entry) => entry.name).filter(Boolean),
        samplerNames: (first.samplers ?? []).map((entry) => entry.name).filter(Boolean),
        sharedByStageCount: contracts.length
    };
}

function normalizeBitangentStageInterface(result, shaderRecord)
{
    if (shaderRecord?.stageName !== "vertex")
    {
        return {
            source: result.source,
            inputs: result.inputs
        };
    }

    const bitangentRegisters = new Set((shaderRecord.contracts ?? [])
        .flatMap((entry) => entry.contract?.vertex?.inputs ?? [])
        .filter((input) => input.usageName === "BITANGENT")
        .map((input) => input.registerIndex));
    let source = result.source;
    const inputs = result.inputs.map((input) =>
    {
        if (!bitangentRegisters.has(input.register)
            || input.semanticName !== "BINORMAL")
        {
            return input;
        }
        const name = `in_BITANGENT${input.semanticIndex}`;
        source = source.replaceAll(input.name, name);
        return {
            ...input,
            name,
            semanticName: "BITANGENT"
        };
    });
    return { source, inputs };
}

function validateStageSourceShape(record)
{
    const source = record?.source ?? "";

    if (!source)
    {
        return null;
    }

    const hasVertexOutput = /\bgl_Position\b/u.test(source);
    const hasVertexInterface = /\bin\s+(?:lowp|mediump|highp)?\s*\w+\s+attr\d+\b/u.test(source)
        || /\bout\s+(?:lowp|mediump|highp)?\s*\w+\s+vs_TEXCOORD\d+\b/u.test(source)
        || /\bin_[A-Z]+[0-9]+\b/u.test(source);
    const hasFragmentOutput = /\bout\s+(?:lowp|mediump|highp)?\s*vec4\s+SV_Target\d+\b/u.test(source)
        || /\bgl_FragColor\b/u.test(source);

    if (record.stageName === "vertex" && !hasVertexOutput)
    {
        return "vertex stage source does not write gl_Position";
    }

    if (record.stageName === "pixel"
        && (hasVertexOutput || hasVertexInterface) && !hasFragmentOutput)
    {
        return "pixel stage source looks like vertex GLSL";
    }

    if (record.stageName === "compute" && !/\bcjsUav\d+(_s\d+)?\b/u.test(source))
    {
        return "compute stage source does not write any cjsUav output";
    }

    return null;
}

function normalizeSourceIdentity(values)
{
    const identity = values.sourceIdentity;

    if (identity !== null
        && (!identity || typeof identity !== "object" || Array.isArray(identity)))
    {
        throw new TypeError("Carbon WebGL sourceIdentity must be an object");
    }

    const sha256 = sha256Bytes(values.sourceBytes);
    if (identity?.sha256 !== undefined && identity?.sha256 !== null
        && identity.sha256 !== sha256)
    {
        throw new Error(
            "Carbon WebGL sourceIdentity.sha256 does not match the exact effect input bytes"
        );
    }

    return {
        filePath: identity?.filePath ?? values.source,
        logicalPath: identity?.logicalPath ?? values.source,
        game: identity?.game ?? null,
        client: identity?.client ?? null,
        build: identity?.build === undefined || identity?.build === null
            ? null
            : String(identity.build),
        byteLength: values.sourceBytes.byteLength,
        md5: identity?.md5 ?? null,
        sha256
    };
}

function qualifyEffectPackage({
    info,
    metadata,
    glsl,
    failedShaders,
    excludedShaders,
    failedBodies,
    rasterCompleteness,
    availableShaderCount
})
{
    const errors = [];

    if (info.format !== "CARBON_WEBGL" || glsl.format !== "CARBON_WEBGL_GLSL_SET")
    {
        errors.push("invalid Carbon WebGL package envelope");
    }

    if (!Array.isArray(metadata.variants) || !Array.isArray(glsl.shaders))
    {
        errors.push("missing Carbon WebGL graph arrays");
    }

    if (failedShaders.length)
    {
        errors.push(`${failedShaders.length} shader translation(s) failed`);
    }

    if (excludedShaders.length)
    {
        errors.push(`${excludedShaders.length} shader translation(s) are unsupported`);
    }

    if (failedBodies.length)
    {
        errors.push(`${failedBodies.length} effect body/bodies failed`);
    }

    if (rasterCompleteness.incompletePasses.length)
    {
        errors.push(`${rasterCompleteness.incompletePasses.length} raster pass(es) are incomplete`);
    }

    if (!availableShaderCount)
    {
        errors.push("no translated shaders are available");
    }

    return {
        ok: errors.length === 0,
        level: errors.length ? "diagnostic" : "structural",
        errors: errors,
        incompletePasses: rasterCompleteness.incompletePasses
    };
}
