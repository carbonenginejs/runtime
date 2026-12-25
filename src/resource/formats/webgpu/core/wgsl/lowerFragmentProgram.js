import { DEPTH_SAMPLE, DEPTH_SAMPLE_LEVEL, IsDepthTextureRead } from "./depthTextureReads.js";
import { immediateConstantBufferName } from "./immediateConstantBuffer.js";
import {
    ADDRESS_BORDER_2,
    ADDRESS_BORDER_3,
    ADDRESS_COORD_2,
    ADDRESS_COORD_3,
    BorderColorLiteral,
    ModesExpression,
    NeedsEmulation,
    ShouldEmulate
} from "./emulatedAddressing.js";
import { fixedSourceLanes, inputRegisterIndex, scalarImmediate } from "../ir/sourceLanes.js";
import {
    indexableTempSelect,
    validateIndexableTempOperand,
    validateIndexableTempRead,
    validateIndexableTempWrite
} from "../ir/indexableTemps.js";
import { hoistEscapingValues } from "./hoistEscapingValues.js";
import { lowerBindingLayout } from "./lowerBindingLayout.js";
import { normalizeResourceTransformPlan } from "./buildResourceTransformPlan.js";
import { requireRefactoringAllowed, validatePreciseInstruction } from "./precisionControls.js";
import { AddBias, BiasLiteral, SamplerBias, ScaleGradient } from "./samplerBias.js";
import { buildSelectionPlans, cloneWritten, endsInReturn, terminatesAllPaths } from "./selectionPlans.js";
import { computeVaryingValues, conditionIsUniform } from "./uniformity.js";
import { validateFixedHandleBinding, validateFixedHandleOperand } from "./validateHandleOperand.js";
import { TYPED_VIEW_FORMATS, typedBufferLoad, typedViewZero } from "./wgslTypedViews.js";

const COMPONENTS = [ "x", "y", "z", "w" ];
const SUPPORTED_OPCODES = new Set([
    "add", "and", "atomic_iadd", "atomic_umax", "atomic_umin", "bfi", "deriv_rtx", "deriv_rty", "deriv_rtx_coarse",
    "deriv_rty_coarse", "deriv_rtx_fine", "deriv_rty_fine", "discard", "div",
    "dp2", "dp3", "dp4", "eq", "exp", "f16tof32", "f32tof16", "frc", "ftoi", "gather4",
    "ftou", "ge", "iadd", "ieq", "ige", "ilt", "imad", "imax", "imin", "imm_atomic_exch", "imm_atomic_iadd", "imul",
    "ine", "ineg", "ishl", "ishr", "if", "itof", "ld", "ld_raw", "ld_structured", "ld_uav_typed", "log", "lt",
    "mad", "max", "min", "mov", "movc", "mul", "ne", "not", "or", "rcp", "resinfo",
    "round_ne", "round_ni", "round_pi", "round_z", "rsq", "sample", "sample_b", "sample_c_lz", "sample_d",
    "sample_l", "sincos", "sqrt", "store_raw", "store_structured", "sync", "udiv", "uge", "ubfe", "ibfe", "countbits", "ult", "umax", "umin", "ushr",
    "utof", "xor", "endif", "ret", "store_uav_typed"
]);
const METADATA_OPCODE_EXTENSIONS = new Set([ "resource_dimension", "resource_return_type" ]);

/**
 * The compute thread-ID registers as WGSL entry-point builtins, for compute
 * programs lowered here (see `lowerGeneralComputeProgram`). Names match the
 * signatures `computeEntryPointParameters` accepts.
 */
const COMPUTE_BUILTINS = {
    "input_thread_id[]": { builtin: "global_invocation_id", name: "dispatch_thread_id", type: "vec3<u32>" },
    "input_thread_id_in_group[]": { builtin: "local_invocation_id", name: "local_invocation_id", type: "vec3<u32>" },
    "input_thread_group_id[]": { builtin: "workgroup_id", name: "workgroup_id", type: "vec3<u32>" },
    // SV_GroupIndex, a scalar: read without a component suffix.
    "input_thread_id_in_group_flattened[]": { builtin: "local_invocation_index", name: "local_invocation_index", type: "u32" }
};
const SAMPLE_OFFSET_OPCODES = new Set([ "sample", "sample_b", "sample_d", "sample_l", "gather4" ]);
const NUMERIC_CONVERSIONS = {
    itof: [ "int32", "float32" ],
    utof: [ "uint32", "float32" ],
    ftoi: [ "float32", "int32" ],
    ftou: [ "float32", "uint32" ]
};

const INPUT_BUILTINS = {
    SV_POSITION: { name: "position" },
    SV_ISFRONTFACE: { name: "front_facing", scalarType: "bool" }
};
const DERIVATIVES = Object.freeze({
    deriv_rtx: "dpdx", deriv_rty: "dpdy",
    deriv_rtx_coarse: "dpdxCoarse", deriv_rty_coarse: "dpdyCoarse",
    deriv_rtx_fine: "dpdxFine", deriv_rty_fine: "dpdyFine"
});
// Operations that compute screen-space derivatives (the dpdx*/dpdy* family) or
// derive them internally (implicit-LOD textureSample / textureSampleBias). WGSL
// forbids these inside non-uniform control flow; see uniformity.js.
const REQUIRES_UNIFORM_CONTROL_FLOW = new Set([
    ...Object.keys(DERIVATIVES), "sample", "sample_b"
]);

function componentsFromMask(mask)
{
    return COMPONENTS.filter((_, index) => (mask & (1 << index)) !== 0);
}

function sampleOffsetArgument(instruction, viewDimension)
{
    const controls = (instruction.extensions ?? []).filter((extension) => extension.typeName === "sample_controls");
    if (!controls.length) return "";
    if (controls.length !== 1)
    {
        throw new Error(`WGSL fragment instruction ${instruction.index} has duplicate sample_controls extensions`);
    }
    if (viewDimension !== "2d" && viewDimension !== "2d-array" && viewDimension !== "3d")
    {
        throw new Error(`WGSL fragment instruction ${instruction.index} immediate sample offsets support only 2d, 2d-array and 3d textures`);
    }
    const offsets = controls[0].sampleOffsets;
    if (![ offsets.u, offsets.v, offsets.w ].every((value) =>
        Number.isInteger(value) && value >= -8 && value <= 7))
    {
        throw new Error(`WGSL fragment instruction ${instruction.index} has invalid immediate sample offsets`);
    }
    // WGSL takes the same signed, texel-space constants as the final sampling
    // argument: u, v, w for a Texture3D; D3D ignores w for 2D and 2D arrays,
    // whose array index is a coordinate, not an offset.
    if (viewDimension === "3d") return `, vec3<i32>(${offsets.u}, ${offsets.v}, ${offsets.w})`;
    return `, vec2<i32>(${offsets.u}, ${offsets.v})`;
}

function scalarTypeName(type)
{
    return ({ float32: "f32", int32: "i32", uint32: "u32", bool: "bool", bitpattern32: "u32" })[type] || null;
}

/**
 * A compiler-emitted dead store to a local temp whose value nothing reads, and
 * whose type is therefore unresolvable, is skipped rather than failing the
 * module.
 */
function isDeadUntypedWrite(program, write, readValueIds, localSsaDestination)
{
    if (!localSsaDestination || readValueIds.has(write.valueId)) return false;
    const value = program.values.find((entry) => entry.id === write.valueId);
    return Array.from(write.mask).some((component) => !scalarTypeName(value.componentTypes[component]));
}

function mixedImmediateTypes(program, write)
{
    const value = program.values.find((entry) => entry.id === write.valueId);
    if (!value || write.mask.length < 2) return null;
    const types = Array.from(write.mask).map((component) => value.componentTypes[component]);
    if (types.some((type) => !scalarTypeName(type)) || new Set(types).size === 1) return null;
    return types;
}


function valueType(program, write)
{
    const value = program.values.find((entry) => entry.id === write.valueId);
    const types = Array.from(write.mask).map((component) => value.componentTypes[component]);
    if (!types.length || types.some((type) => !scalarTypeName(type)) || new Set(types).size !== 1)
    {
        throw new Error(`WGSL fragment value ${write.valueId} has an unresolved or mixed result type that is not supported`);
    }
    const scalarType = types[0];
    return {
        scalarType,
        wgslType: types.length === 1 ? scalarTypeName(scalarType) : `vec${types.length}<${scalarTypeName(scalarType)}>`
    };
}

function fieldType(scalarType, count)
{
    const scalar = scalarTypeName(scalarType);
    if (!scalar) throw new Error(`WGSL fragment interface cannot use ${scalarType}`);
    return count === 1 ? scalar : `vec${count}<${scalar}>`;
}

function packedComponent(mask, component)
{
    const index = Array.from(mask).indexOf(component);
    if (index < 0) throw new Error(`WGSL value mask ${mask} does not contain component ${component}`);
    return COMPONENTS[index];
}

function interfaceField(rows, direction)
{
    const registerIndex = rows[0].registerIndex;
    const mask = rows.reduce((accumulator, signature) => accumulator | signature.mask, 0);
    const components = componentsFromMask(mask);
    if (!components.length || !components.every((component, index) => component === COMPONENTS[index]))
    {
        throw new Error(`WGSL fragment ${direction} register ${registerIndex} requires a prefix signature mask`);
    }
    const semantic = String(rows[0].semanticName || "").toUpperCase();
    if (direction === "output" && semantic !== "SV_TARGET")
    {
        throw new Error(`WGSL fragment output semantic ${semantic} is not supported`);
    }
    const builtin = direction === "input" ? INPUT_BUILTINS[semantic] || null : null;
    if (direction === "input" && rows.some((signature) => String(signature.semanticName || "").toUpperCase().startsWith("SV_")) && !builtin)
    {
        throw new Error(`WGSL fragment live system input ${semantic} is not supported`);
    }
    const componentTypeName = rows[0].componentTypeName;
    if (rows.some((signature) => signature.componentTypeName !== componentTypeName))
    {
        throw new Error(`WGSL fragment ${direction} register ${registerIndex} packs mixed component types`);
    }
    const builtinType = builtin ? builtin.scalarType : undefined;
    const scalarType = builtinType || componentTypeName;
    return {
        kind: "interface-field",
        id: `${direction}:r${registerIndex}`,
        direction,
        registerIndex,
        semanticName: rows[0].semanticName,
        semanticIndex: rows[0].semanticIndex,
        components,
        scalarType,
        type: builtinType || fieldType(componentTypeName, components.length),
        name: builtin ? builtin.name : `${direction}${registerIndex}`,
        attribute: builtin
            ? { kind: "builtin", name: builtin.name }
            : { kind: "location", index: direction === "output" ? rows[0].semanticIndex : registerIndex }
    };
}

/**
 * Groups signature rows by register. DXBC can emit several rows for one
 * interpolant register when semantics occupy different lanes (three TEXCOORDs
 * packed into x/y/z); each row alone has a non-prefix mask. Grouping unions
 * the masks so `interfaceField` emits one field per register with the
 * register's true lane occupancy (prefix mask, one component type).
 */
function groupSignaturesByRegister(signatures)
{
    const groups = new Map();
    for (const signature of signatures)
    {
        if (!groups.has(signature.registerIndex)) groups.set(signature.registerIndex, []);
        groups.get(signature.registerIndex).push(signature);
    }
    return Array.from(groups.values());
}

function liveInputRegisters(program)
{
    const values = new Map(program.values.map((value) => [ value.id, value ]));
    const registers = new Set();
    for (const instruction of program.instructions)
    {
        for (const ref of instruction.dataflow.reads.flatMap((read) => read.refs))
        {
            const value = values.get(ref.valueId);
            if (value.origin === "undefined-register")
            {
                throw new Error(`WGSL fragment instruction ${instruction.index} reads undefined ${value.register}.${ref.component}`);
            }
            const register = value.origin === "program-input" ? inputRegisterIndex(value) : null;
            if (register !== null) registers.add(register);
        }
    }
    return registers;
}

function validateInterpolation(program, input)
{
    if (input.attribute.kind === "builtin") return;
    // A merged location field may pack several signature rows onto one register
    // (component-packed varyings). WGSL interpolation is per-location, not per-
    // component, so EVERY dcl_input_ps covering this register must agree on one
    // supported mode — checking only the first row would let a differing lane
    // render with the wrong interpolation, which the browser gate cannot detect.
    // DXBC "linear" is perspective-correct (the WGSL default); DXBC
    // "linear_noperspective" maps exactly to `@interpolate(linear)` (center
    // sampling on both sides). Everything else fails closed.
    const declarations = program.declarations.filter((entry) =>
        entry.opcodeName === "dcl_input_ps" && entry.data.registerIndex === input.registerIndex);
    const modes = new Set(declarations.map((entry) => entry.data.interpolationModeName).filter(Boolean));
    if (modes.size > 1)
    {
        throw new Error(`WGSL fragment input r${input.registerIndex} packs mixed interpolation modes`);
    }
    const mode = modes.values().next().value;
    if (!mode || mode === "linear") return;
    if (mode === "linear_noperspective")
    {
        input.interpolation = "linear";
        return;
    }
    throw new Error(`WGSL fragment input r${input.registerIndex} has unsupported interpolation ${mode}`);
}

function sourceRead(instruction, operandIndex)
{
    return instruction.dataflow.reads.find((entry) =>
        entry.kind === "register-read" && entry.operandIndex === operandIndex) || null;
}

function vectorCode(parts, scalarType)
{
    if (parts.length === 1) return parts[0];
    return `vec${parts.length}<${scalarTypeName(scalarType)}>(${parts.join(", ")})`;
}

function reinterpretCode(code, fromType, toType, count, context)
{
    const from = scalarTypeName(fromType);
    const to = scalarTypeName(toType);
    if (!from || !to) throw new Error(`WGSL fragment cannot resolve ${context} type ${fromType} to ${toType}`);
    if (from === to) return code;
    if (![ "f32", "i32", "u32" ].includes(from) || ![ "f32", "i32", "u32" ].includes(to))
    {
        throw new Error(`WGSL fragment cannot reinterpret ${context} from ${fromType} to ${toType}`);
    }
    return `bitcast<${fieldType(toType, count)}>(${code})`;
}

function valueReference(program, ref, inputs)
{
    const value = program.values.find((entry) => entry.id === ref.valueId);
    if (!value) throw new Error(`WGSL fragment references missing value ${ref.valueId}`);
    if (value.origin === "undefined-register") throw new Error(`WGSL fragment reads undefined ${value.register}.${ref.component}`);
    if (value.origin === "program-input" && COMPUTE_BUILTINS[value.register])
    {
        const builtin = COMPUTE_BUILTINS[value.register];
        const target = value.componentTypes[ref.component];
        const code = builtin.type === "u32" ? builtin.name : `${builtin.name}.${ref.component}`;
        return reinterpretCode(code, "uint32", target, 1, `${value.register}.${ref.component}`);
    }
    if (value.origin === "program-input")
    {
        const registerIndex = inputRegisterIndex(value);
        const field = inputs.find((entry) => entry.registerIndex === registerIndex);
        if (!field) throw new Error(`WGSL fragment has no live input field for ${value.register}`);
        const packed = packedComponent(field.components.join(""), ref.component);
        let code = field.components.length === 1 ? `input.${field.name}` : `input.${field.name}.${packed}`;
        if (field.attribute.kind === "builtin" && field.attribute.name === "position" && ref.component === "w")
        {
            // D3D11.3 section 16.3: pixel SV_Position.w is 1 / interpolated(1 / clipW).
            // WGSL position builtin: fragment w is interpolated(1 / clipW).
            // WebGL emits the same unguarded reciprocal in
            // webgl/core/glsl/DxbcGlslEmitter.js::_declarePixelInput; neither
            // backend adds an epsilon or a special case for zero W.
            // Convert after rasterization and before any integer reinterpretation;
            // operand swizzles/modifiers then consume the D3D component value.
            code = `(1.0 / ${code})`;
        }
        const target = value.componentTypes[ref.component];
        if (field.scalarType === "bool")
        {
            // SV_IsFrontFace: DXBC reads a 0xFFFFFFFF/0 mask, WGSL's
            // front_facing is bool.
            if (target === "bool") return code;
            if (target === "uint32" || target === "bitpattern32") return `select(0u, 0xffffffffu, ${code})`;
            if (target === "int32") return `select(0i, -1i, ${code})`;
            throw new Error(`WGSL fragment cannot consume boolean ${value.register}.${ref.component} as ${target}`);
        }
        return reinterpretCode(code, field.scalarType, target, 1, `${value.register}.${ref.component}`);
    }
    if (value.origin === "instruction-write" && value.writeMask.length > 1)
    {
        const componentTypes = Array.from(value.writeMask).map((component) => value.componentTypes[component]);
        if (new Set(componentTypes).size > 1) return `${value.id}_${ref.component}`;
    }
    const packed = packedComponent(value.writeMask, ref.component);
    return value.writeMask.length === 1 ? value.id : `${value.id}.${packed}`;
}

function rawSelectedComponents(operand, destinationMask, count, activeComponents = null)
{
    const selected = operand.selected || "";
    if (selected) return Array.from({ length: count }, () => selected);
    const swizzle = operand.swizzle || "xyzw";
    const mask = activeComponents || Array.from(destinationMask);
    return mask.slice(0, count).map((component) => swizzle[COMPONENTS.indexOf(component)] || swizzle[0]);
}

function immediateRawBits(operand, destinationMask, count, activeComponents = null)
{
    const values = operand.immediateValues || [];
    const components = rawSelectedComponents(operand, destinationMask, count, activeComponents);
    return components.map((component, index) =>
    {
        const sourceIndex = values.length === 1 ? 0 : COMPONENTS.indexOf(component);
        const bits = (values[sourceIndex] ?? values[index]).uint32;
        if (!Number.isInteger(bits)) throw new Error("WGSL fragment immediate has no raw uint32 bits");
        return bits >>> 0;
    });
}

function immediateParts(operand, destinationMask, count, expectedType, activeComponents = null)
{
    return immediateRawBits(operand, destinationMask, count, activeComponents).map((bits) =>
    {
        const hex = `0x${(bits >>> 0).toString(16).padStart(8, "0")}u`;
        if (expectedType === "float32") return `bitcast<f32>(${hex})`;
        if (expectedType === "int32") return `bitcast<i32>(${hex})`;
        return hex;
    });
}

function validateRcpImmediate(program, instruction, write)
{
    const operand = instruction.operands[1];
    if (operand.typeName !== "immediate32") return;
    const activeComponents = fixedSourceLanes(instruction, 1, program);
    const bits = immediateRawBits(operand, write.mask, write.mask.length, activeComponents);
    if (bits.some((value) =>
    {
        const exponent = (value >>> 23) & 0xff;
        return exponent === 0 || exponent === 0xff;
    }))
    {
        throw new Error(`WGSL fragment rcp instruction ${instruction.index} requires finite normal immediate source lanes`);
    }
}

/** A texture binding's view dimension; a buffer bound as a resource has none. */
function viewDimensionOf(binding)
{
    return binding.texture ? binding.texture.viewDimension : null;
}

function bindingForOperand(bindings, resourceKind, operand)
{
    const rangeId = operand.resourceReference ? operand.resourceReference.rangeId : null;
    if (Number.isInteger(rangeId))
    {
        const matches = bindings.filter((entry) => entry.resourceKind === resourceKind && entry.rangeId === rangeId);
        if (matches.length > 1)
        {
            throw new Error(`WGSL fragment ${resourceKind} range ${rangeId} is ambiguous`);
        }
        const binding = matches[0] || null;
        return resourceKind === "uniform-buffer"
            ? binding
            : validateFixedHandleBinding(operand, binding, "fragment");
    }
    const binding = bindings.find((entry) =>
        entry.resourceKind === resourceKind && entry.registerIndex === operand.registerIndex) || null;
    return resourceKind === "uniform-buffer"
        ? binding
        : validateFixedHandleBinding(operand, binding, "fragment");
}

function originalBindingForOperand(program, resourceKind, operand)
{
    const reference = operand.resourceReference;
    const candidates = program.bindings.filter((entry) =>
        entry.resourceKind === resourceKind);
    const matches = reference && Number.isInteger(reference.rangeId)
        ? candidates.filter((entry) => entry.range.rangeId === reference.rangeId)
        : candidates.filter((entry) => entry.range.lowerBound === operand.registerIndex);
    if (matches.length > 1)
    {
        throw new Error(`WGSL fragment ${resourceKind} source identity is ambiguous`);
    }
    const binding = matches[0] || null;
    if (!binding) return null;
    const { lowerBound: registerIndex, registerSpace } = binding.range;
    if (reference
        && (reference.absoluteIndex.relative
            || reference.absoluteIndex.values.length !== 1
            || reference.absoluteIndex.values[0] !== registerIndex))
    {
        throw new Error(`WGSL fragment ${resourceKind} source identity is out of range`);
    }
    return {
        binding,
        identity: `${resourceKind}:${registerSpace}:${registerIndex}`
    };
}

function transformedSampleForOperand(program, operand, bindings, context)
{
    if (!context.transformedInputs.size) return null;
    const original = originalBindingForOperand(program, "sampled-resource", operand);
    const input = original ? context.transformedInputs.get(original.identity) : null;
    if (!input) return null;
    const textureBinding = bindings.find((binding) =>
        binding.resourceKind === "sampled-resource"
        && binding.identity === input.transform.output.identity
        && binding.transformId === input.transform.id) || null;
    if (!textureBinding)
    {
        throw new Error(`WGSL fragment resource transform ${input.transform.id} has no physical binding`);
    }
    return { textureBinding, layer: input.layer };
}

function cbufferVectorIndex(program, instruction, operandIndex, operand, inputs)
{
    const indices = operand.indices || [];
    for (let dimension = 0; dimension < indices.length - 1; dimension += 1)
    {
        if (indices[dimension].relative) throw new Error("WGSL fragment does not support dynamic cbuffer register selection");
    }
    const last = indices.at(-1);
    const base = last.values.length ? last.values[0] : (last.relative ? 0 : undefined);
    if (!Number.isInteger(base) || base < 0) throw new Error("WGSL fragment cbuffer operand has no immediate vector index");
    if (!last.relative) return `${base}`;
    const read = instruction.dataflow.reads.find((entry) => entry.kind === "index-read"
        && entry.operandIndex === operandIndex && entry.dimension === indices.length - 1);
    if (!read || read.refs.length !== 1) throw new Error("WGSL fragment dynamic cbuffer index has no resolved register");
    if (last.relative.typeName === "indexable_temp")
    {
        validateIndexableTempRead(program, last.relative, read, rawSelectedComponents(last.relative, "x", 1));
    }
    const ref = read.refs[0];
    const storage = valueStorageType(program, ref);
    let indexCode = valueReference(program, ref, inputs);
    if (storage === "uint32" || storage === "bitpattern32") indexCode = `i32(${indexCode})`;
    else if (storage !== "int32") throw new Error(`WGSL fragment dynamic cbuffer index has unsupported type ${storage}`);
    return base === 0 ? indexCode : `${base} + ${indexCode}`;
}

function cbufferParts(program, instruction, operandIndex, operand, destinationMask, count, bindings, expectedType, inputs, activeComponents = null)
{
    const binding = bindingForOperand(bindings, "uniform-buffer", operand);
    if (!binding) throw new Error(`WGSL fragment cannot resolve cb${operand.registerIndex}`);
    const vectorIndex = cbufferVectorIndex(program, instruction, operandIndex, operand, inputs);
    const parts = rawSelectedComponents(operand, destinationMask, count, activeComponents)
        .map((component) => `${binding.generatedSymbol}[${vectorIndex}].${component}`);
    if (expectedType === "float32") return parts;
    if (![ "int32", "uint32", "bitpattern32" ].includes(expectedType))
    {
        throw new Error(`WGSL fragment cannot reinterpret cbuffer lanes as ${expectedType}`);
    }
    const target = scalarTypeName(expectedType);
    return parts.map((part) => `bitcast<${target}>(${part})`);
}

function icbParts(program, instruction, operandIndex, operand, destinationMask, count, expectedType, inputs, activeComponents = null)
{
    if (!program.immediateConstantBuffer)
    {
        throw new Error(`WGSL fragment instruction ${instruction.index} has no immediate constant buffer`);
    }
    const vectorIndex = cbufferVectorIndex(program, instruction, operandIndex, operand, inputs);
    const parts = rawSelectedComponents(operand, destinationMask, count, activeComponents)
        .map((component) => `${immediateConstantBufferName(program.immediateConstantBuffer.length)}[${vectorIndex}].${component}`);
    if (expectedType === "float32") return parts;
    if (![ "int32", "uint32", "bitpattern32" ].includes(expectedType))
    {
        throw new Error(`WGSL fragment cannot reinterpret icb lanes as ${expectedType}`);
    }
    const target = scalarTypeName(expectedType);
    return parts.map((part) => `bitcast<${target}>(${part})`);
}

function constTableParts(program, instruction, operandIndex, operand, destinationMask, count, expectedType, inputs, activeComponents = null)
{
    if (validateIndexableTempOperand(program, operand, "source") !== null)
    {
        throw new Error(`WGSL fragment instruction ${instruction.index} fixed indexable temp has no resolved SSA read`);
    }
    const registerIndex = operand.indices[0].values[0];
    const table = (program.constTables || []).find((entry) => entry.registerIndex === registerIndex);
    if (!table)
    {
        throw new Error(`WGSL fragment instruction ${instruction.index} indexable temp x${registerIndex} is not a supported constant table`);
    }
    const vectorIndex = cbufferVectorIndex(program, instruction, operandIndex, operand, inputs);
    const parts = rawSelectedComponents(operand, destinationMask, count, activeComponents)
        .map((component) => `${table.symbol}[${vectorIndex}].${component}`);
    if (expectedType === "float32") return parts;
    if (![ "int32", "uint32", "bitpattern32" ].includes(expectedType))
    {
        throw new Error(`WGSL fragment cannot reinterpret constant-table lanes as ${expectedType}`);
    }
    const target = scalarTypeName(expectedType);
    return parts.map((part) => `bitcast<${target}>(${part})`);
}

/**
 * A relative read of a slot-select indexable temp: per lane, a `select` chain
 * over every slot's current value, each reinterpreted to the expected type.
 * An index outside the declared slots reads slot 0, which D3D allows: the
 * D3D11.3 functional spec, section 7.3, leaves out-of-bounds x# access undefined.
 */
function indexableSelectParts(program, instruction, operandIndex, count, expectedType, inputs)
{
    const vectorIndex = cbufferVectorIndex(program, instruction, operandIndex, instruction.operands[operandIndex], inputs);
    const reads = instruction.dataflow.reads.filter((entry) =>
        entry.kind === "indexable-slot-read" && entry.operandIndex === operandIndex);
    if (reads[0].refs.length < count) throw new Error(`WGSL fragment instruction ${instruction.index} has too few source lanes`);
    const parts = [];
    for (let componentIndex = 0; componentIndex < count; componentIndex += 1)
    {
        let code = null;
        for (let index = 0; index < reads.length; index += 1)
        {
            const ref = reads[index].refs[componentIndex];
            const slotCode = reinterpretCode(valueReference(program, ref, inputs), valueStorageType(program, ref), expectedType, 1,
                `instruction ${instruction.index} slot read`);
            code = code === null ? slotCode : `select(${code}, ${slotCode}, ${vectorIndex} == ${reads[index].slot})`;
        }
        parts.push(code);
    }
    return parts;
}

// DXBC float source modifiers are selected by the consuming opcode. Integer
// consumers admit two's-complement negation only. Bit-preserving movers
// (unknown expected type) apply the FLOAT semantics to raw lane bits
// ("modifiers assume float data"), represented as sign-bit arithmetic.
function modifierOnStorage(part, storage, modifier)
{
    if (storage === "float32")
    {
        if (modifier === "neg") return `-(${part})`;
        if (modifier === "abs") return `abs(${part})`;
        return `-(abs(${part}))`;
    }
    const bit = modifier === "neg" ? "^ 0x80000000u" : modifier === "abs" ? "& 0x7fffffffu" : "| 0x80000000u";
    const raw = storage === "int32" ? `bitcast<u32>(${part})` : part;
    const masked = `(${raw} ${bit})`;
    return storage === "int32" ? `bitcast<i32>(${masked})` : masked;
}

const MODIFIER_STORAGE_TYPES = new Set([ "float32", "int32", "uint32", "bitpattern32" ]);

/**
 * Applies a DXBC source modifier according to the consuming instruction's
 * type: float consumers get IEEE negate/abs; `int32` `neg` is `-(x)` and
 * `uint32` `neg` the wrapping `(0u - x)` (WGSL has no unary minus on u32);
 * integer `abs`/`absneg` fail closed because the absolute modifier is
 * defined only for float instructions. Bit-preserving movers apply float
 * semantics to the raw lane bits through `modifierOnStorage`. Float operators
 * match D3D for finite non-zero inputs; signed-zero and non-finite cases keep
 * WGSL's latitude.
 */
function applyModifier(parts, operand, expected, storageTypes, instruction, operandIndex)
{
    const modifier = operand.modifierName || "none";
    if (modifier === "none") return parts;
    if (![ "neg", "abs", "absneg" ].includes(modifier))
    {
        throw new Error(`WGSL fragment operand modifier ${modifier} is not supported`);
    }
    if (expected === "float32")
    {
        if (modifier === "neg") return parts.map((part) => `-(${part})`);
        if (modifier === "abs") return parts.map((part) => `abs(${part})`);
        return parts.map((part) => `-(abs(${part}))`);
    }
    if (expected === "int32" && modifier === "neg")
    {
        return parts.map((part) => `-(${part})`);
    }
    if (expected === "uint32" && modifier === "neg")
    {
        return parts.map((part) => `(0u - ${part})`);
    }
    if (expected === "bitpattern32")
    {
        return parts.map((part) => modifierOnStorage(part, "bitpattern32", modifier));
    }
    if (expected === "unknown" && storageTypes && storageTypes.length === parts.length
        && storageTypes.every((storage) => MODIFIER_STORAGE_TYPES.has(storage)))
    {
        return parts.map((part, index) => modifierOnStorage(part, storageTypes[index], modifier));
    }
    throw new Error(`WGSL fragment instruction ${instruction.index} operand ${operandIndex} uses an unsupported ${modifier} modifier for ${expected}`);
}


function applyLaneModifier(code, operand, targetType, instruction, operandIndex)
{
    const modifier = operand.modifierName || "none";
    if (modifier === "none") return code;
    if (![ "neg", "abs", "absneg" ].includes(modifier) || !MODIFIER_STORAGE_TYPES.has(targetType))
    {
        throw new Error(`WGSL fragment instruction ${instruction.index} lane operand ${operandIndex} uses an unsupported ${modifier} modifier for ${targetType}`);
    }
    // The per-lane path is reached only from bit-preserving movc lanes, where
    // DXBC applies the float modifier semantics to the raw lane bits; the lane
    // code is already reinterpreted to targetType.
    return modifierOnStorage(code, targetType, modifier);
}

function unsupportedMinPrecision(operand)
{
    // D3D minimum precision is a floor, not a format: computing float_16
    // operands at full 32-bit is a conforming implementation, so they promote
    // to ordinary f32 lanes (registers are 32-bit either way). Other kinds
    // stay fail-closed until a shader needs them.
    const name = operand.minPrecisionName || "default";
    return name !== "default" && name !== "float_16";
}

function operandLaneExpression(program, instruction, operandIndex, destinationMask, laneIndex, targetType, inputs, bindings,
    moverData = false)
{
    const operand = instruction.operands[operandIndex];
    if (!operand) throw new Error(`WGSL fragment instruction ${instruction.index} has no operand ${operandIndex}`);
    if (unsupportedMinPrecision(operand))
    {
        throw new Error(`WGSL fragment instruction ${instruction.index} minimum-precision kind ${operand.minPrecisionName} is not supported`);
    }
    const read = sourceRead(instruction, operandIndex);
    const activeComponents = fixedSourceLanes(instruction, operandIndex, program);
    if (read && operand.typeName === "indexable_temp")
    {
        validateIndexableTempRead(
            program, operand, read,
            rawSelectedComponents(operand, destinationMask, read.refs.length, activeComponents));
    }
    if (read)
    {
        const replicated = read.refs.length === 1 && Boolean(operand.selected);
        if (!replicated && laneIndex >= read.refs.length)
        {
            throw new Error(`WGSL fragment instruction ${instruction.index} has too few source lanes`);
        }
        const ref = replicated ? read.refs[0] : read.refs[laneIndex];
        const storage = valueStorageType(program, ref);
        const code = reinterpretCode(valueReference(program, ref, inputs), storage, targetType, 1,
            `instruction ${instruction.index} lane read`);
        return moverData
            ? applyLaneModifier(code, operand, targetType, instruction, operandIndex)
            : applyModifier([ code ], operand, targetType, null, instruction, operandIndex)[0];
    }
    const component = destinationMask[laneIndex];
    if (operand.typeName === "immediate32")
    {
        const code = immediateParts(operand, component, 1, targetType)[0];
        return moverData
            ? applyLaneModifier(code, operand, targetType, instruction, operandIndex)
            : applyModifier([ code ], operand, targetType, null, instruction, operandIndex)[0];
    }
    if (operand.typeName === "constant_buffer")
    {
        const code = cbufferParts(program, instruction, operandIndex, operand, component, 1, bindings, targetType, inputs)[0];
        return moverData
            ? applyLaneModifier(code, operand, targetType, instruction, operandIndex)
            : applyModifier([ code ], operand, targetType, null, instruction, operandIndex)[0];
    }
    throw new Error(`WGSL fragment instruction ${instruction.index} cannot lower ${operand.typeName} lane operand ${operandIndex}`);
}

function operandExpression(program, instruction, operandIndex, destinationMask, count, expectedType, inputs, bindings)
{
    const operand = instruction.operands[operandIndex];
    if (!operand) throw new Error(`WGSL fragment instruction ${instruction.index} has no operand ${operandIndex}`);
    if (unsupportedMinPrecision(operand))
    {
        throw new Error(`WGSL fragment instruction ${instruction.index} minimum-precision kind ${operand.minPrecisionName} is not supported`);
    }
    const read = sourceRead(instruction, operandIndex);
    const activeComponents = fixedSourceLanes(instruction, operandIndex, program);
    if (read && operand.typeName === "indexable_temp")
    {
        validateIndexableTempRead(
            program, operand, read,
            rawSelectedComponents(operand, destinationMask, read.refs.length, activeComponents));
    }
    let parts;
    if (read)
    {
        if (read.refs.length < count) throw new Error(`WGSL fragment instruction ${instruction.index} has too few source lanes`);
        parts = read.refs.slice(0, count).map((ref, componentIndex) =>
        {
            let part = valueReference(program, ref, inputs);
            const bitcast = instruction.typeInfo.bitcasts.find((entry) => entry.kind === "read-bitcast"
                && entry.operandIndex === operandIndex && entry.componentIndex === componentIndex
                && entry.valueId === ref.valueId && entry.component === ref.component);
            if (bitcast)
            {
                part = reinterpretCode(part, bitcast.from, bitcast.to, 1, `instruction ${instruction.index} read`);
            }
            return part;
        });
    }
    else if (operand.typeName === "immediate32")
    {
        parts = immediateParts(operand, destinationMask, count, expectedType, activeComponents);
    }
    else if (operand.typeName === "constant_buffer")
    {
        parts = cbufferParts(program, instruction, operandIndex, operand, destinationMask, count, bindings, expectedType, inputs, activeComponents);
    }
    else if (operand.typeName === "indexable_temp")
    {
        parts = indexableTempSelect(program, operand) !== null
            ? indexableSelectParts(program, instruction, operandIndex, count, expectedType, inputs)
            : constTableParts(program, instruction, operandIndex, operand, destinationMask, count, expectedType, inputs, activeComponents);
    }
    else if (operand.typeName === "immediate_constant_buffer")
    {
        parts = icbParts(program, instruction, operandIndex, operand, destinationMask, count, expectedType, inputs, activeComponents);
    }
    else
    {
        throw new Error(`WGSL fragment instruction ${instruction.index} cannot lower ${operand.typeName} operand ${operandIndex}`);
    }
    const storageTypes = (operand.modifierName || "none") !== "none" && expectedType === "unknown" && read
        ? read.refs.slice(0, count).map((ref) => valueStorageType(program, ref))
        : null;
    return vectorCode(applyModifier(parts, operand, expectedType, storageTypes, instruction, operandIndex), expectedType);
}

function expectedType(instruction, operandIndex)
{
    return instruction.typeInfo.operandTypes[operandIndex].expectedType;
}

function valueStorageType(program, ref)
{
    const value = program.values.find((entry) => entry.id === ref.valueId);
    return value.componentTypes[ref.component] || "unknown";
}

function bitcastKey(entry)
{
    if (entry.kind === "read-bitcast")
    {
        return [ entry.kind, entry.operandIndex, entry.componentIndex, entry.valueId, entry.component,
            entry.from, entry.to ].join(":");
    }
    return [ entry.kind, entry.operandIndex, entry.valueId, entry.component, entry.from, entry.to ].join(":");
}

function validateRegisterBitcasts(program, instruction)
{
    const required = [];
    for (const read of instruction.dataflow.reads)
    {
        if (read.kind !== "register-read") continue;
        const expected = expectedType(instruction, read.operandIndex);
        if (expected === "unknown") continue;
        read.refs.forEach((ref, componentIndex) =>
        {
            const storage = valueStorageType(program, ref);
            if (storage !== "unknown" && storage !== expected)
            {
                required.push({
                    kind: "read-bitcast",
                    operandIndex: read.operandIndex,
                    componentIndex,
                    valueId: ref.valueId,
                    component: ref.component,
                    from: storage,
                    to: expected
                });
            }
        });
    }
    const intrinsicResult = instruction.typeInfo.resultType;
    if (intrinsicResult !== "unknown")
    {
        for (const write of instruction.dataflow.writes)
        {
            for (const component of write.mask)
            {
                const storage = valueStorageType(program, { valueId: write.valueId, component });
                if (storage !== "unknown" && storage !== intrinsicResult)
                {
                    required.push({
                        kind: "result-bitcast",
                        operandIndex: write.operandIndex,
                        valueId: write.valueId,
                        component,
                        from: intrinsicResult,
                        to: storage
                    });
                }
            }
        }
    }
    const actual = instruction.typeInfo.bitcasts.filter((entry) =>
        entry.kind === "read-bitcast" || entry.kind === "result-bitcast");
    const requiredKeys = required.map(bitcastKey).sort();
    const actualKeys = actual.map(bitcastKey).sort();
    if (new Set(actualKeys).size !== actualKeys.length
        || requiredKeys.length !== actualKeys.length
        || requiredKeys.some((entry, index) => entry !== actualKeys[index]))
    {
        throw new Error(`WGSL fragment instruction ${instruction.index} has inconsistent register bitcast metadata`);
    }
}

function zeroMask(count)
{
    return count === 1 ? "0u" : `vec${count}<u32>(0u)`;
}

function fullMask(count)
{
    return count === 1 ? "0xffffffffu" : `vec${count}<u32>(0xffffffffu)`;
}

function oneMask(count)
{
    return count === 1 ? "1u" : `vec${count}<u32>(1u)`;
}

function floatBound(count, value)
{
    return count === 1 ? value : `vec${count}<f32>(${value})`;
}

function splatScalar(code, count)
{
    return count === 1 ? code : `vec${count}<f32>(${code})`;
}

/**
 * `ld_structured` with one unmodified scalar address, a DWORD byte offset
 * (an immediate or one register lane) and a fixed resource. Every word fetch
 * is clamped into the storage array and selected to zero when the structure
 * index is outside `arrayLength / stride`, reproducing D3D's zero result
 * without an invalid access. An immediate offset plus swizzle beyond the
 * declared stride fails closed; a register offset addresses linearly,
 * `stride * index + offset`.
 */
function structuredLoadExpression(program, instruction, write, type, inputs, bindings)
{
    const count = write.mask.length;
    if (instruction.operands.length !== 4)
    {
        throw new Error(`WGSL fragment structured load ${instruction.index} requires four operands`);
    }
    const addressOperand = instruction.operands[1];
    // A literal structure index (`ld_structured r0.y, l(1), l(0), g0.x`) is as
    // scalar as a selected register component; occludermanagement's
    // CopyCounters reads its four group-shared words that way.
    const immediateAddress = scalarImmediate(addressOperand) !== null;
    if ((!immediateAddress && !COMPONENTS.includes(addressOperand.selected)) || (addressOperand.modifierName || "none") !== "none")
    {
        throw new Error(`WGSL fragment structured load ${instruction.index} requires one unmodified scalar address`);
    }
    const address = operandExpression(program, instruction, 1, write.mask, 1, "uint32", inputs, bindings);
    // D3D requires a DWORD-aligned offset and leaves a misaligned read
    // undefined (D3D11.3 functional spec, section 7.13).
    const offset = rawWordBase(program, instruction, 2, inputs, bindings);
    let resource;
    let strideBytes;
    let symbol;
    let wordCount;
    let atomic = false;
    if (instruction.operands[3].typeName === "thread_group_shared_memory")
    {
        // Group-shared memory: a fixed-size workgroup array, so its length is
        // a constant rather than arrayLength; read with atomicLoad when an
        // atomic targets it.
        resource = instruction.operands[3];
        const shared = groupSharedMemory(program, resource.registerIndex, instruction);
        strideBytes = shared.strideBytes;
        symbol = shared.name;
        wordCount = `${shared.elementCount}u`;
        atomic = shared.atomic;
    }
    else
    {
        // A structured SRV, or a structured UAV read back in place (the
        // particle update reads and rewrites its particle buffer); both bind
        // as u32 words with the stride recorded.
        const uav = instruction.operands[3].typeName === "uav";
        resource = validateFixedHandleOperand(instruction, 3, uav ? "uav" : "resource", "fragment");
        const binding = bindingForOperand(bindings, uav ? "storage-resource" : "sampled-resource", resource);
        if (!binding || !binding.buffer || !Number.isInteger(binding.structureStride))
        {
            throw new Error(`WGSL fragment structured load ${instruction.index} has no structured buffer binding`);
        }
        strideBytes = binding.structureStride;
        symbol = binding.generatedSymbol;
        wordCount = `arrayLength(&${symbol})`;
    }
    const strideWords = strideBytes / 4;
    const firstWord = offset.word === undefined ? 0 : offset.word;
    const addressInRange = `${address} < (${wordCount} / ${strideWords}u)`;
    const swizzle = rawSelectedComponents(resource, write.mask, count);
    const selected = swizzle.map((component) =>
    {
        const index = COMPONENTS.indexOf(component);
        const word = firstWord + index;
        if (index < 0 || word >= strideWords)
        {
            throw new Error(`WGSL fragment structured load ${instruction.index} exceeds its ${strideBytes}-byte stride`);
        }
        const wordAddress = offset.word === undefined
            ? `((${address}) * ${strideWords}u) + ${offset.code} + ${word}u`
            : `((${address}) * ${strideWords}u) + ${word}u`;
        const safeWordAddress = `min(${wordAddress}, ${wordCount} - 1u)`;
        const element = `${symbol}[${safeWordAddress}]`;
        return `select(0u, ${atomic ? `atomicLoad(&${element})` : element}, ${addressInRange})`;
    });
    if (type === null) return selected;
    const parts = selected.map((part) => reinterpretCode(part, "uint32", type.scalarType, 1,
        `structured load ${instruction.index}`));
    return vectorCode(parts, type.scalarType);
}

/**
 * Lowers one result-writing instruction to a WGSL expression. The vertex
 * lowerer's `expressionFor` follows the same rules for the opcodes it admits.
 *
 * Mappings and deliberate adaptations (ordinary WGSL float operations keep
 * WGSL's rounding, denormal, zero-sign and finite-math latitude, so D3D's
 * NaN/infinity tables are not portable on edge inputs):
 * - comparisons produce D3D's 0xFFFFFFFF/0 masks as
 *   `select(0u, 0xffffffffu, a OP b)`, keeping mask arithmetic bit-faithful;
 * - `rcp` is `1.0 / x`. WGSL's 2.5 ULP division meets DXBC's 2^-21 relative
 *   error for finite normal `abs(x)` in [2^-126, 2^126]; signed-zero,
 *   subnormal and non-finite results are not portable, so immediate lanes
 *   with exponent 0 or 255 are rejected (`validateRcpImmediate`). `div`
 *   shares the dynamic caveats;
 * - `udiv` keeps direct `/`/`%` for all-non-zero immediate divisors, else
 *   `select(0xffffffffu, a / max(b, 1u), b != 0u)`: D3D defines x/0 as
 *   UINT_MAX and WGSL evaluates both `select` arms eagerly. Two destinations
 *   need matching masks (also for `sincos`);
 * - `imul`/`umul`: only the low-half destination; WGSL has no 32x32->64;
 * - `ishl`/`ishr` cast the count to `u32`; `round_ne` is `round` (ties to
 *   even), `round_pi` `ceil`, `round_ni` `floor`, `round_z` `trunc`;
 * - `ftoi`/`ftou` are `i32(x)`/`u32(x)`: exact for in-range finite input; NaN
 *   is indeterminate and positive overflow clamps to 2147483520/4294967040
 *   where D3D gives 0 and the integer maximum;
 * - `f16tof32`/`f32tof16` use `unpack2x16float`/`pack2x16float` per lane,
 *   exact for finite normal binary16 values; subnormals may flush, zero sign
 *   may be lost, and D3D's round-toward-zero and signed-max overflow are not
 *   reproduced;
 * - `resinfo`: 2D/3D textures, immediate mip; a non-zero mip queries a
 *   clamped level and selects zero dimensions when out of range (D3D's
 *   defined result). `_rcpFloat` reciprocates dimensions only; saturation is
 *   unsupported. D3D's zero result for an unbound resource is out of scope:
 *   WebGPU requires every declared binding;
 * - `ld` on a 2D texture clamps coordinates and mip for the eager
 *   `textureLoad`, then selects zero unless the original address was in
 *   range. The zero vector is exact only for four-component views; a
 *   one- or two-component view would need D3D's missing-channel defaults;
 * - 2D-array sampling passes the layer as `i32(round(layer))`: D3D rounds
 *   ties to even and clamps, as WGSL `round` and sampling do. `sample_d`
 *   gradients use xy for 2d/2d-array and xyz otherwise.
 */
function expressionFor(program, instruction, write, inputs, bindings, context)
{
    const mask = write.mask;
    const count = mask.length;
    const source = (index, forcedCount = count) => operandExpression(
        program, instruction, index, mask, forcedCount, expectedType(instruction, index), inputs, bindings);
    const op = instruction.opcodeName;
    if ([ "add", "div", "iadd", "mul" ].includes(op))
    {
        const operator = { add: "+", div: "/", iadd: "+", mul: "*" }[op];
        return `(${source(1)} ${operator} ${source(2)})`;
    }
    if (op === "mad" || op === "imad" || op === "umad") return `((${source(1)} * ${source(2)}) + ${source(3)})`;
    if (op === "f16tof32" || op === "f32tof16")
    {
        const src = source(1);
        const lane = (index) => (count === 1 ? `(${src})` : `(${src})[${index}]`);
        const parts = Array.from({ length: count }, (_, index) => (op === "f16tof32"
            ? `unpack2x16float(${lane(index)}).x`
            : `(pack2x16float(vec2<f32>(${lane(index)}, 0.0)) & 0xffffu)`));
        return vectorCode(parts, op === "f16tof32" ? "float32" : "uint32");
    }
    if (op === "bfi")
    {
        // D3D11 masks width and offset to five bits and truncates the
        // insertion mask at bit 32; insertBits clamps count to 32 - offset,
        // which is the same truncation. WGSL takes a scalar offset and count,
        // so each lane is lowered on its own.
        const lanes = [ source(1), source(2), source(3), source(4) ].map((code) =>
            (index) => (count === 1 ? `(${code})` : `(${code})[${index}]`));
        const [ width, offset, insert, base ] = lanes;
        const parts = Array.from({ length: count }, (_, index) =>
            `insertBits(${base(index)}, ${insert(index)}, ${offset(index)} & 31u, ${width(index)} & 31u)`);
        return vectorCode(parts, "uint32");
    }
    if (op === "ubfe")
    {
        // D3D11 masks width and offset to five bits, yields 0 for width 0 and
        // stops at bit 31; extractBits clamps count to 32 - offset and yields
        // 0 for count 0, which is the same field. Scalar offset and count, so
        // lowered per lane.
        const lanes = [ source(1), source(2), source(3) ].map((code) =>
            (index) => (count === 1 ? `(${code})` : `(${code})[${index}]`));
        const [ width, offset, value ] = lanes;
        const parts = Array.from({ length: count }, (_, index) =>
            `extractBits(${value(index)}, ${offset(index)} & 31u, ${width(index)} & 31u)`);
        return vectorCode(parts, "uint32");
    }
    // D3D countbits is WGSL countOneBits, component-wise on u32.
    if (op === "countbits") return `countOneBits(${source(1)})`;
    if (op === "ibfe")
    {
        // ubfe's signed twin. D3D11 masks width and offset to five bits, yields
        // 0 for width 0, sign-extends the field from its top bit, and when the
        // field runs past bit 31 is an arithmetic shift right by offset. WGSL's
        // i32 extractBits clamps count to 32 - offset and sign-extends from
        // the last extracted bit: the same field.
        // All three sources are signed here (inferValueTypes' INT_OPS); width
        // and offset become the u32 counts extractBits takes.
        const lanes = [ source(1), source(2), source(3) ].map((code) =>
            (index) => (count === 1 ? `(${code})` : `(${code})[${index}]`));
        const [ width, offset, value ] = lanes;
        const parts = Array.from({ length: count }, (_, index) =>
            `extractBits(${value(index)}, u32(${offset(index)}) & 31u, u32(${width(index)}) & 31u)`);
        return vectorCode(parts, "int32");
    }
    if (op === "imul" || op === "umul")
    {
        if (write.operandIndex !== 1)
        {
            throw new Error(`WGSL fragment instruction ${instruction.index} does not support the ${op} high result`);
        }
        return `(${source(2)} * ${source(3)})`;
    }
    if (op === "udiv")
    {
        const divisor = instruction.operands[3];
        const lanes = (divisor.immediateValues || []).map((value) => value.uint32);
        const operator = write.operandIndex === 0 ? "/" : write.operandIndex === 1 ? "%" : null;
        if (!operator) throw new Error(`WGSL fragment udiv instruction ${instruction.index} has an unexpected destination operand`);
        if (divisor.typeName === "immediate32" && (divisor.modifierName ?? "none") === "none" && lanes.length
            && lanes.every((value) => Number.isInteger(value) && value !== 0))
        {
            return `(${source(2)} ${operator} ${source(3)})`;
        }
        const dividendCode = source(2);
        const divisorCode = source(3);
        return `select(${fullMask(count)}, (${dividendCode} ${operator} max(${divisorCode}, ${oneMask(count)})), ${divisorCode} != ${zeroMask(count)})`;
    }
    if ([ "max", "imax", "umax" ].includes(op)) return `max(${source(1)}, ${source(2)})`;
    if ([ "min", "imin", "umin" ].includes(op)) return `min(${source(1)}, ${source(2)})`;
    // A WGSL shift amount is u32 per lane: a vector shift takes vecN<u32>.
    const shiftAmountType = count === 1 ? "u32" : `vec${count}<u32>`;
    if (op === "ishl") return `(${source(1)} << ${shiftAmountType}(${source(2)}))`;
    if (op === "ishr") return `(${source(1)} >> ${shiftAmountType}(${source(2)}))`;
    if (op === "and") return `(${source(1)} & ${source(2)})`;
    if (op === "or") return `(${source(1)} | ${source(2)})`;
    if (op === "xor") return `(${source(1)} ^ ${source(2)})`;
    if (op === "not") return `(~${source(1)})`;
    if (op === "ushr") return `(${source(1)} >> ${source(2)})`;
    if ([ "lt", "ge", "eq", "ne", "ilt", "ige", "ieq", "ine", "ult", "uge" ].includes(op))
    {
        const operator = { lt: "<", ge: ">=", eq: "==", ne: "!=", ilt: "<", ige: ">=", ieq: "==", ine: "!=", ult: "<", uge: ">=" }[op];
        return `select(${zeroMask(count)}, ${fullMask(count)}, ${source(1)} ${operator} ${source(2)})`;
    }
    if (op === "mov") return source(1);
    if (op === "movc") return `select(${source(3)}, ${source(2)}, ${source(1)} != ${zeroMask(count)})`;
    if (op === "ineg") return `(-${source(1)})`;
    if (op === "exp") return `exp2(${source(1)})`;
    if (op === "frc") return `fract(${source(1)})`;
    if (op === "log") return `log2(${source(1)})`;
    if (op === "round_ne") return `round(${source(1)})`;
    if (op === "round_ni") return `floor(${source(1)})`;
    if (op === "round_pi") return `ceil(${source(1)})`;
    if (op === "round_z") return `trunc(${source(1)})`;
    if (DERIVATIVES[op]) return `${DERIVATIVES[op]}(${source(1)})`;
    if (op === "rcp")
    {
        validateRcpImmediate(program, instruction, write);
        return `(${floatBound(count, "1.0")} / ${source(1)})`;
    }
    if (op === "rsq") return `inverseSqrt(${source(1)})`;
    if (op === "sqrt") return `sqrt(${source(1)})`;
    if (NUMERIC_CONVERSIONS[op])
    {
        const conversion = instruction.typeInfo.conversion;
        const [ from, to ] = NUMERIC_CONVERSIONS[op];
        if (!conversion || conversion.from !== from || conversion.to !== to)
        {
            throw new Error(`WGSL fragment instruction ${instruction.index} has invalid ${op} conversion metadata`);
        }
        return `${fieldType(to, count)}(${source(1)})`;
    }
    if (op === "dp2") return splatScalar(`dot(${source(1, 2)}, ${source(2, 2)})`, count);
    if (op === "dp3") return splatScalar(`dot(${source(1, 3)}, ${source(2, 3)})`, count);
    if (op === "dp4") return splatScalar(`dot(${source(1, 4)}, ${source(2, 4)})`, count);
    if (op === "sincos")
    {
        const fn = write.operandIndex === 0 ? "sin" : write.operandIndex === 1 ? "cos" : null;
        if (!fn) throw new Error(`WGSL fragment sincos instruction ${instruction.index} has an unexpected destination operand`);
        return `${fn}(${source(2)})`;
    }
    if (op === "resinfo")
    {
        if (instruction.saturate)
        {
            throw new Error(`WGSL fragment resinfo instruction ${instruction.index} cannot saturate`);
        }
        const resource = validateFixedHandleOperand(instruction, 2, "resource", "fragment");
        const textureBinding = bindingForOperand(bindings, "sampled-resource", resource);
        if (!textureBinding) throw new Error(`WGSL fragment instruction ${instruction.index} has an unresolved resinfo resource`);
        const viewDimension = viewDimensionOf(textureBinding);
        if (viewDimension !== "2d" && viewDimension !== "3d")
        {
            throw new Error(`WGSL fragment resinfo instruction ${instruction.index} supports only 2d and 3d textures`);
        }
        const mipOperand = instruction.operands[1];
        const mipBits = scalarImmediate(mipOperand);
        if ((mipOperand.modifierName || "none") !== "none"
            || (mipOperand.minPrecisionName || "default") !== "default"
            || !Number.isInteger(mipBits))
        {
            throw new Error(`WGSL fragment resinfo instruction ${instruction.index} requires an immediate mip level`);
        }
        const modifier = instruction.resinfoReturnTypeName || "float";
        if (![ "float", "rcpfloat", "uint" ].includes(modifier))
        {
            throw new Error(`WGSL fragment resinfo instruction ${instruction.index} has unsupported return type ${modifier}`);
        }
        const symbol = textureBinding.generatedSymbol;
        const mipCount = `textureNumLevels(${symbol})`;
        // Every WebGPU sampled texture has at least one mip. Query a valid level
        // and select zero for a non-zero immediate beyond the bound view so D3D's
        // defined out-of-range resinfo dimensions do not inherit WGSL's
        // indeterminate textureDimensions result. Mip zero is always valid.
        const level = mipBits === 0 ? "0" : `min(${mipBits}u, ${mipCount} - 1u)`;
        const levelInRange = mipBits === 0 ? null : `${mipBits}u < ${mipCount}`;
        const dims = `textureDimensions(${symbol}, ${level})`;
        const parts = rawSelectedComponents(resource, mask, count).map((component) =>
        {
            let value;
            let dimension = true;
            if (component === "x") value = `${dims}.x`;
            else if (component === "y") value = `${dims}.y`;
            else if (component === "z" && viewDimension === "3d") value = `${dims}.z`;
            else if (component === "w")
            {
                value = mipCount;
                dimension = false;
            }
            else throw new Error(`WGSL fragment resinfo instruction ${instruction.index} cannot report component ${component} for a ${viewDimension} texture`);
            if (dimension && levelInRange) value = `select(0u, ${value}, ${levelInRange})`;
            if (modifier === "uint") return value;
            return modifier === "rcpfloat" && dimension ? `(1.0 / f32(${value}))` : `f32(${value})`;
        });
        return vectorCode(parts, modifier === "uint" ? "uint32" : "float32");
    }
    if (op === "ld_uav_typed")
    {
        // A read-write storage texture load. D3D returns zero for an
        // out-of-bounds typed UAV read; the address is clamped before the load
        // so WGSL never forms an invalid access, then zero is selected.
        const uav = validateFixedHandleOperand(instruction, 2, "uav", "fragment");
        const binding = bindingForOperand(bindings, "storage-resource", uav);
        const bufferView = binding && binding.buffer ? TYPED_VIEW_FORMATS[binding.typedView] : null;
        if (bufferView)
        {
            // A typed buffer of a known view: the element expanded to D3D's four
            // components, zero out of bounds.
            const address = source(1, 1);
            const symbol = binding.generatedSymbol;
            const length = `arrayLength(&${symbol})`;
            const element = bufferView.expand(`${symbol}[min(${address}, ${length} - 1u)]`);
            const loaded = `select(${typedViewZero(bufferView)}, ${element}, ${address} < ${length})`;
            const components = rawSelectedComponents(uav, mask, count);
            return count === 4 && components.join("") === "xyzw" ? loaded : `${loaded}.${components.join("")}`;
        }
        if (binding && binding.type === "array<atomic<u32>>")
        {
            // A raw-word typed buffer UAV (lowerBindingLayout's atomic layout,
            // e.g. the lensflare FlareOcclusionBuffer in compute). WGSL reads an
            // atomic element only through atomicLoad; the word is D3D's single
            // R32_UINT component, (x, 0, 0, 1), zero out of bounds.
            const address = source(1, 1);
            const symbol = binding.generatedSymbol;
            const length = `arrayLength(&${symbol})`;
            const loaded = `select(vec4<u32>(), vec4<u32>(atomicLoad(&${symbol}[min(${address}, ${length} - 1u)]), 0u, 0u, 1u), ${address} < ${length})`;
            const components = rawSelectedComponents(uav, mask, count);
            return count === 4 && components.join("") === "xyzw" ? loaded : `${loaded}.${components.join("")}`;
        }
        const storage = binding ? binding.storageTexture : undefined;
        const dimension = storage ? storage.viewDimension : null;
        if (!storage || storage.access !== "read-write" || (dimension !== "2d" && dimension !== "3d"))
        {
            throw new Error(`WGSL ld_uav_typed instruction ${instruction.index} requires a read-write 2d or 3d storage texture`);
        }
        // A storage texture with no named Carbon view is float (lowerBindingLayout).
        const element = binding.typedView ? TYPED_VIEW_FORMATS[binding.typedView].element : "f32";
        const size = dimension === "3d" ? 3 : 2;
        const address = source(1, size);
        const symbol = binding.generatedSymbol;
        const dimensions = `textureDimensions(${symbol})`;
        const loaded = `select(vec4<${element}>(), textureLoad(${symbol}, min(${address}, ${dimensions} - vec${size}<u32>(1u))), all(${address} < ${dimensions}))`;
        const components = rawSelectedComponents(uav, mask, count);
        return count === 4 && components.join("") === "xyzw" ? loaded : `${loaded}.${components.join("")}`;
    }
    if (op === "ld_structured") return structuredLoadExpression(program, instruction, write, valueType(program, write), inputs, bindings);

    if (op === "ld_raw") return rawLoadExpression(program, instruction, write, valueType(program, write), inputs, bindings);
    if (op === "imm_atomic_exch")
    {
        // D3D11 `imm_atomic_exch dst, g#, byteAddress, value`: swaps and
        // returns the word's prior value. Group-shared memory only; a computed
        // address out of range swaps the clamped word (D3D leaves it
        // undefined) and returns 0.
        if (count !== 1 || instruction.saturate)
        {
            throw new Error(`WGSL imm_atomic_exch instruction ${instruction.index} requires a scalar result`);
        }
        const { shared } = rawGroupSharedOperand(program, instruction, 1);
        const access = rawWordAccess(shared, rawWordBase(program, instruction, 2, inputs, bindings), 0, instruction);
        const exchange = `atomicExchange(&${shared.name}[${access.index}], ${source(3, 1)})`;
        return access.inRange ? `select(0u, ${exchange}, ${access.inRange})` : exchange;
    }
    if (op === "imm_atomic_iadd")
    {
        // D3D11 `imm_atomic_iadd dst, u#, address, value`: adds and returns
        // the element's prior value. Out of bounds the UAV is left unchanged
        // and dst is 0, as an out-of-bounds UAV read is 0 (the same rule the
        // typed-UAV load above keeps). WGSL has no lazy conditional in an
        // expression, so an out-of-bounds address adds 0 to a clamped element,
        // which changes nothing, and the result is selected to 0.
        const uav = validateFixedHandleOperand(instruction, 1, "uav", "fragment");
        const binding = bindingForOperand(bindings, "storage-resource", uav);
        const element = binding && { "array<atomic<i32>>": "i32", "array<atomic<u32>>": "u32" }[binding.type];
        if (!element || count !== 1 || instruction.saturate)
        {
            throw new Error(`WGSL fragment atomic instruction ${instruction.index} requires a scalar result on an atomic typed-buffer UAV`);
        }
        const address = source(2, 1);
        const value = source(3, 1);
        const symbol = binding.generatedSymbol;
        const length = `arrayLength(&${symbol})`;
        const inRange = `(${address} < ${length})`;
        return `select(${element}(0), atomicAdd(&${symbol}[min(${address}, ${length} - 1u)], select(${element}(0), ${value}, ${inRange})), ${inRange})`;
    }
    if (op === "ld")
    {
        const resource = validateFixedHandleOperand(instruction, 2, "resource", "fragment");
        const textureBinding = bindingForOperand(bindings, "sampled-resource", resource);
        if (!textureBinding) throw new Error(`WGSL fragment instruction ${instruction.index} has an unresolved load resource`);
        let loaded;
        const view = TYPED_VIEW_FORMATS[textureBinding.typedView];
        if (view)
        {
            // A typed buffer of a known view format: D3D returns the format's
            // four components in bounds (missing channels 0, alpha 1) and all
            // zeros out of bounds.
            const address = source(1, 1);
            const symbol = textureBinding.generatedSymbol;
            const length = `arrayLength(&${symbol})`;
            loaded = `select(${typedViewZero(view)}, ${view.expand(`${symbol}[min(${address}, ${length} - 1u)]`)}, ${address} < ${length})`;
        }
        else if (textureBinding.buffer && !Number.isInteger(textureBinding.structureStride))
        {
            // Typed Buffer SRV: storage-array element fetch. D3D ld returns
            // zero out of bounds. Clamp the eagerly evaluated WGSL load itself
            // before selecting zero so no invalid memory reference is formed.
            const element = textureBinding.type.slice("array<".length, -1);
            const address = source(1, 1);
            const symbol = textureBinding.generatedSymbol;
            const length = `arrayLength(&${symbol})`;
            loaded = typedBufferLoad(element, symbol, address, length);
        }
        else if (viewDimensionOf(textureBinding) === "2d")
        {
            const address = source(1, 3);
            const symbol = textureBinding.generatedSymbol;
            const mipCount = `textureNumLevels(${symbol})`;
            const safeLevel = `min(${address}.z, ${mipCount} - 1u)`;
            const dimensions = `textureDimensions(${symbol}, ${safeLevel})`;
            const safeCoordinates = `min(${address}.xy, ${dimensions} - vec2<u32>(1u))`;
            const inBounds = `${address}.z < ${mipCount} && all(${address}.xy < ${dimensions})`;
            loaded = `select(vec4<${TextureElement(textureBinding)}>(), textureLoad(${symbol}, ${safeCoordinates}, ${safeLevel}), ${inBounds})`;
        }
        else if (viewDimensionOf(textureBinding) === "3d")
        {
            // D3D11 ld on a Texture3D: the address is (x, y, z, mip), and an
            // out-of-bounds texel or mip reads 0, as for 2D. The clamped load is
            // formed first, then selected to 0.
            const address = source(1, 4);
            const symbol = textureBinding.generatedSymbol;
            const mipCount = `textureNumLevels(${symbol})`;
            const safeLevel = `min(${address}.w, ${mipCount} - 1u)`;
            const dimensions = `textureDimensions(${symbol}, ${safeLevel})`;
            const safeCoordinates = `min(${address}.xyz, ${dimensions} - vec3<u32>(1u))`;
            const inBounds = `${address}.w < ${mipCount} && all(${address}.xyz < ${dimensions})`;
            loaded = `select(vec4<${TextureElement(textureBinding)}>(), textureLoad(${symbol}, ${safeCoordinates}, ${safeLevel}), ${inBounds})`;
        }
        else if (viewDimensionOf(textureBinding) === "2d-array")
        {
            // D3D11 ld on a Texture2DArray: the address is (x, y, slice, mip).
            // A texel, slice or mip out of range is out of bounds and reads 0
            // (D3D11.3 functional spec, section 22.4.6). The clamped load is
            // formed first, then selected to 0.
            const address = source(1, 4);
            const symbol = textureBinding.generatedSymbol;
            const mipCount = `textureNumLevels(${symbol})`;
            const layerCount = `textureNumLayers(${symbol})`;
            const safeLevel = `min(${address}.w, ${mipCount} - 1u)`;
            const dimensions = `textureDimensions(${symbol}, ${safeLevel})`;
            const safeCoordinates = `min(${address}.xy, ${dimensions} - vec2<u32>(1u))`;
            const safeLayer = `min(${address}.z, ${layerCount} - 1u)`;
            const inBounds = `${address}.w < ${mipCount} && ${address}.z < ${layerCount} && all(${address}.xy < ${dimensions})`;
            loaded = `select(vec4<${TextureElement(textureBinding)}>(), textureLoad(${symbol}, ${safeCoordinates}, ${safeLayer}, ${safeLevel}), ${inBounds})`;
        }
        else
        {
            throw new Error(`WGSL fragment load instruction ${instruction.index} resource shape is not supported; only 2d, 2d array and 3d textures and typed buffers are supported`);
        }
        const components = rawSelectedComponents(resource, mask, count);
        return count === 4 && components.join("") === "xyzw" ? loaded : `${loaded}.${components.join("")}`;
    }
    if (op === "gather4")
    {
        // D3D11 gathers the channel the sampler operand selects (s0.y gathers
        // green) from the four texels in (umin,vmax), (umax,vmax),
        // (umax,vmin), (umin,vmin) order, which is textureGather's order; the
        // resource swizzle then applies to that vec4. No derivatives are
        // involved, so compute may gather. 2D and 2D array textures are
        // admitted, not under emulated addressing; a 2D array's slice is its
        // third coordinate rounded to nearest even (D3D11.3 functional spec,
        // section 5.3.6.1), as the array samples round it.
        const resource = validateFixedHandleOperand(instruction, 2, "resource", "fragment");
        const sampler = validateFixedHandleOperand(instruction, 3, "sampler", "fragment");
        const textureBinding = bindingForOperand(bindings, "sampled-resource", resource);
        const samplerBinding = bindingForOperand(bindings, "sampler", sampler);
        if (!textureBinding || !samplerBinding) throw new Error(`WGSL fragment instruction ${instruction.index} has unresolved gather bindings`);
        const viewDimension = viewDimensionOf(textureBinding);
        if (viewDimension !== "2d" && viewDimension !== "2d-array")
        {
            throw new Error(`WGSL gather4 instruction ${instruction.index} supports only 2d and 2d array textures`);
        }
        if (authoredEmulation(program, sampler.registerIndex))
        {
            throw new Error(`WGSL gather4 instruction ${instruction.index} cannot gather under emulated sampler addressing`);
        }
        const channel = COMPONENTS.indexOf(sampler.selected || "x");
        if (channel < 0) throw new Error(`WGSL gather4 instruction ${instruction.index} has no gather channel`);
        const coordinates = viewDimension === "2d-array" ? source(1, 3) : source(1, 2);
        const coordinateArgs = viewDimension === "2d-array"
            ? `${coordinates}.xy, i32(round(${coordinates}.z))`
            : coordinates;
        const offsetArg = sampleOffsetArgument(instruction, viewDimension);
        const gathered = `textureGather(${channel}, ${textureBinding.generatedSymbol}, ${samplerBinding.generatedSymbol}, ${coordinateArgs}${offsetArg})`;
        const components = rawSelectedComponents(resource, mask, count);
        return count === 4 && components.join("") === "xyzw" ? gathered : `${gathered}.${components.join("")}`;
    }
    if (op === "sample" || op === "sample_b" || op === "sample_l" || op === "sample_d")
    {
        const resource = validateFixedHandleOperand(instruction, 2, "resource", "fragment");
        const sampler = validateFixedHandleOperand(instruction, 3, "sampler", "fragment");
        const transformed = transformedSampleForOperand(
            program,
            resource,
            bindings,
            context
        );
        const textureBinding = transformed
            ? transformed.textureBinding
            : bindingForOperand(bindings, "sampled-resource", resource);
        const samplerBinding = bindingForOperand(bindings, "sampler", sampler);
        if (!textureBinding || !samplerBinding) throw new Error(`WGSL fragment instruction ${instruction.index} has unresolved sample bindings`);
        const viewDimension = viewDimensionOf(textureBinding);
        const coordComponents = viewDimension === "2d" ? 2 : 3;
        const gradientComponents = [ "2d", "2d-array" ].includes(viewDimension) ? 2 : 3;
        let coord;
        let arrayArg = "";
        if (transformed)
        {
            if (viewDimension !== "2d-array")
            {
                throw new Error(`WGSL fragment resource transform ${textureBinding.transformId} is not a 2d-array binding`);
            }
            coord = source(1, 2);
            arrayArg = `, ${transformed.layer}i`;
        }
        else if (viewDimension === "2d-array")
        {
            const coord3 = source(1, 3);
            coord = `${coord3}.xy`;
            arrayArg = `, i32(round(${coord3}.z))`;
        }
        else
        {
            coord = source(1, coordComponents);
        }
        const tex = `${textureBinding.generatedSymbol}, ${samplerBinding.generatedSymbol}`;
        const offsetArg = sampleOffsetArgument(instruction, viewDimension);
        // The sampler's MipLODBias, which the WebGPU sampler cannot hold (samplerBias.js).
        const bias = SamplerBias(program, sampler.registerIndex);

        // A depth texture is loaded and filtered by the shader (depthTextureReads.js).
        if (IsDepthTextureRead(program, resource.registerIndex))
        {
            if (viewDimension !== "2d" || offsetArg || bias !== 0)
            {
                throw new Error(`WGSL fragment instruction ${instruction.index} samples a depth texture with an offset, a sampler bias or as ${viewDimension}`);
            }
            const read = op === "sample"
                ? `${DEPTH_SAMPLE}(${textureBinding.generatedSymbol}, ${coord})`
                : `${DEPTH_SAMPLE_LEVEL}(${textureBinding.generatedSymbol}, ${coord}, ${source(4, 1)})`;
            return `${read}.${rawSelectedComponents(resource, mask, count).join("")}`;
        }

        // WebGPU has no border and no mirror-once address mode, and no feature
        // adds them, so a sampler declaring either is honoured here instead.
        // The mapping from resource to sampler exists only in the DXBC, which
        // is why this must happen in the emitter: the caller knows the modes
        // and not the mapping, and DXBC carries no sampler state.
        const profile = program.emulatedAddressing ?? null;
        const declared = profile ? profile.samplerModes[sampler.registerIndex] ?? null : null;
        // A dynamic sampler is gated because an override can give it border
        // (withEmulatedAddressing), so its entry counts as forced.
        // Not a cube: its coordinate is a direction, where a [0, 1] border test
        // is meaningless (decalholev5 samples its interior cube through the
        // decals' bordered sampler). The WebGL2 emitter refuses it the same way.
        const emulated = declared !== null && !transformed && viewDimension !== "cube"
            && ShouldEmulate([ declared.u, declared.v, declared.w ], declared.overridable);
        let modes = null;

        if (emulated)
        {
            const modesBuffer = bindings.find((entry) => entry.resourceKind === "uniform-buffer"
                && entry.registerIndex === (profile.bufferRegister ?? 8)) ?? null;

            if (!modesBuffer)
            {
                throw new Error(
                    `WGSL fragment instruction ${instruction.index} needs emulated addressing but the `
                    + `modes buffer at register ${profile.bufferRegister ?? 8} is not bound`
                );
            }

            // By sampler register, as withEmulatedAddressing lays the buffer out.
            modes = ModesExpression(modesBuffer.generatedSymbol, sampler.registerIndex, coordComponents);
            coord = `${coordComponents === 2 ? ADDRESS_COORD_2 : ADDRESS_COORD_3}(${coord}, ${modes})`;
        }

        const sampled = op === "sample_b"
            ? `textureSampleBias(${tex}, ${coord}${arrayArg}, ${AddBias(source(4, 1), bias)}${offsetArg})`
            : op === "sample_l"
                ? `textureSampleLevel(${tex}, ${coord}${arrayArg}, ${AddBias(source(4, 1), bias)}${offsetArg})`
                : op === "sample_d"
                    ? `textureSampleGrad(${tex}, ${coord}${arrayArg}, ${ScaleGradient(source(4, gradientComponents), bias)}, ${ScaleGradient(source(5, gradientComponents), bias)}${offsetArg})`
                    : bias !== 0
                        ? `textureSampleBias(${tex}, ${coord}${arrayArg}, ${BiasLiteral(bias)}${offsetArg})`
                        : `textureSample(${tex}, ${coord}${arrayArg}${offsetArg})`;
        // Applied to the already sampled value so it composes with every sample
        // form above rather than needing a variant of each.
        const bordered = emulated
            ? `${coordComponents === 2 ? ADDRESS_BORDER_2 : ADDRESS_BORDER_3}(${sampled}, ${coord}, `
                + `${modes}, ${BorderColorLiteral(declared.borderColor)})`
            : sampled;
        const components = rawSelectedComponents(resource, mask, count);
        return count === 4 && components.join("") === "xyzw" ? bordered : `${bordered}.${components.join("")}`;
    }
    if (op === "sample_c_lz")
    {
        // D3D sample_c_lz: compare the reference against the texel at mip 0
        // through a comparison sampler. WGSL's textureSampleCompareLevel samples
        // level 0 and needs no uniform control flow. The result is one float,
        // replicated to the selected components.
        const resource = validateFixedHandleOperand(instruction, 2, "resource", "fragment");
        const sampler = validateFixedHandleOperand(instruction, 3, "sampler", "fragment");
        const textureBinding = bindingForOperand(bindings, "sampled-resource", resource);
        const samplerBinding = bindingForOperand(bindings, "sampler", sampler);
        if (!textureBinding || !samplerBinding) throw new Error(`WGSL fragment instruction ${instruction.index} has unresolved sample bindings`);
        if (!textureBinding.texture || textureBinding.texture.sampleType !== "depth"
            || samplerBinding.sampler.type !== "comparison")
        {
            throw new Error(`WGSL fragment instruction ${instruction.index} compares through a non-depth texture or a non-comparison sampler`);
        }
        if (authoredEmulation(program, sampler.registerIndex))
        {
            throw new Error(`WGSL fragment instruction ${instruction.index} needs emulated addressing on a comparison sampler, which is not supported`);
        }
        // textureSampleCompareLevel takes level 0 only, so a sampler bias cannot move it (samplerBias.js).
        if (SamplerBias(program, sampler.registerIndex) !== 0)
        {
            throw new Error(`WGSL fragment instruction ${instruction.index} compares through a sampler with a MipLODBias, which is not supported`);
        }
        const viewDimension = textureBinding.texture.viewDimension;
        let coord;
        let arrayArg = "";
        if (viewDimension === "2d-array")
        {
            const coord3 = source(1, 3);
            coord = `${coord3}.xy`;
            arrayArg = `, i32(round(${coord3}.z))`;
        }
        else
        {
            coord = source(1, viewDimension === "2d" ? 2 : 3);
        }
        const offsetArg = viewDimension === "cube" ? "" : sampleOffsetArgument(instruction, viewDimension);
        const compared = `vec4<f32>(textureSampleCompareLevel(${textureBinding.generatedSymbol}, ${samplerBinding.generatedSymbol}, ${coord}${arrayArg}, ${source(4, 1)}${offsetArg}))`;
        const components = rawSelectedComponents(resource, mask, count);
        return count === 4 && components.join("") === "xyzw" ? compared : `${compared}.${components.join("")}`;
    }
    throw new Error(`WGSL fragment opcode ${op} at instruction ${instruction.index} is not supported`);
}

/** The WGSL element type of a sampled texture binding: f32 unless declared integer. */
function TextureElement(binding)
{
    const match = /<(u32|i32)>/u.exec(binding.type);
    return match ? match[1] : "f32";
}

function applyResultBitcast(instruction, write, expression, type)
{
    const bitcasts = instruction.typeInfo.bitcasts.filter((entry) => entry.kind === "result-bitcast"
        && entry.operandIndex === write.operandIndex && entry.valueId === write.valueId);
    if (!bitcasts.length) return expression;
    const components = Array.from(write.mask);
    const intrinsicType = instruction.typeInfo.resultType;
    if (bitcasts.length !== components.length || bitcasts.some((entry) =>
        entry.from !== intrinsicType || entry.to !== type.scalarType)
        || components.some((component) => !bitcasts.some((entry) => entry.component === component)))
    {
        throw new Error(`WGSL fragment instruction ${instruction.index} has unsupported partial result bitcasts`);
    }
    return reinterpretCode(expression, intrinsicType, type.scalarType, components.length,
        `instruction ${instruction.index} result`);
}

/** Non-returning group-shared atomics, by DXBC opcode, as WGSL atomic builtins. */
const GROUP_SHARED_ATOMICS = { atomic_iadd: "atomicAdd", atomic_umin: "atomicMin", atomic_umax: "atomicMax" };

/**
 * The group-shared registers an atomic instruction targets. WGSL atomics need
 * an atomic type, so those words lower as `atomic<u32>` and every plain read
 * or write of them becomes atomicLoad or atomicStore.
 *
 * @param {object} program CJS shader IR.
 * @returns {Set<number>} Register indices.
 */
function groupSharedAtomicRegisters(program)
{
    const registers = new Set();
    for (const instruction of program.instructions)
    {
        const operandIndex = Object.hasOwn(GROUP_SHARED_ATOMICS, instruction.opcodeName) ? 0
            : instruction.opcodeName === "imm_atomic_exch" ? 1 : -1;
        if (operandIndex < 0) continue;
        const operand = instruction.operands[operandIndex];
        if (operand.typeName === "thread_group_shared_memory") registers.add(operand.registerIndex);
    }
    return registers;
}

/**
 * A group-shared memory declaration as the workgroup array it lowers to:
 * `g<register>`, one u32 per DWORD. A structured declaration
 * (`dcl_thread_group_shared_memory_structured`) records its stride; a raw one
 * (`dcl_thread_group_shared_memory_raw`) is byte-addressed. Either is atomic
 * when an atomic instruction targets it.
 */
function groupSharedMemory(program, registerIndex, instruction)
{
    const raw = program.declarations.find((entry) =>
        entry.opcodeName === "dcl_thread_group_shared_memory_raw"
        && entry.data.registerIndex === registerIndex);
    if (raw)
    {
        const byteCount = raw.data.byteCount;
        if (!Number.isInteger(byteCount) || byteCount < 4 || byteCount % 4 !== 0)
        {
            throw new Error(`WGSL instruction ${instruction.index} uses raw group-shared memory g${registerIndex} with an invalid byte count`);
        }
        return {
            name: `g${registerIndex}`,
            raw: true,
            elementCount: byteCount / 4,
            atomic: groupSharedAtomicRegisters(program).has(registerIndex)
        };
    }
    const declaration = program.declarations.find((entry) =>
        entry.opcodeName === "dcl_thread_group_shared_memory_structured"
        && entry.data.registerIndex === registerIndex);
    const { structureStride: stride, structureCount: count } = declaration ? declaration.data : {};
    if (!Number.isInteger(stride) || stride < 4 || stride % 4 !== 0 || !Number.isInteger(count) || count < 1)
    {
        throw new Error(`WGSL instruction ${instruction.index} uses group-shared memory g${registerIndex} with no structured declaration`);
    }
    return {
        name: `g${registerIndex}`,
        strideBytes: stride,
        elementCount: (stride / 4) * count,
        atomic: groupSharedAtomicRegisters(program).has(registerIndex)
    };
}

/**
 * A structured UAV as a store target: its binding's u32 words, stride and
 * run-time length. Compute only, as the binding layout admits it.
 */
function structuredUavTarget(instruction, bindings)
{
    const uav = validateFixedHandleOperand(instruction, 0, "uav", "fragment");
    const binding = bindingForOperand(bindings, "storage-resource", uav);
    if (!binding || binding.type !== "array<u32>" || !Number.isInteger(binding.structureStride))
    {
        throw new Error(`WGSL store_structured instruction ${instruction.index} has no structured UAV binding`);
    }
    return {
        name: binding.generatedSymbol,
        strideBytes: binding.structureStride,
        wordCount: `arrayLength(&${binding.generatedSymbol})`
    };
}

/** The workgroup arrays a compute program's group-shared declarations need. */
function computeWorkgroupVariables(program)
{
    const variables = program.declarations
        .filter((entry) => entry.opcodeName === "dcl_thread_group_shared_memory_structured"
            || entry.opcodeName === "dcl_thread_group_shared_memory_raw")
        .map((entry) =>
        {
            const shared = groupSharedMemory(program, entry.data.registerIndex, entry);
            return { name: shared.name, elementType: shared.atomic ? "atomic<u32>" : "u32", elementCount: shared.elementCount };
        });
    return variables.length ? { workgroupVariables: variables } : {};
}

/**
 * The word a raw group-shared access starts at: `{ word }` for an immediate
 * byte address, `{ code }` (the byte address over four) otherwise. D3D leaves
 * an out-of-range group-shared access undefined; an immediate one fails closed
 * here, and a computed one is clamped and its result selected to 0.
 *
 * @param {object} program CJS shader IR.
 * @param {object} instruction The accessing instruction.
 * @param {number} operandIndex Its byte-address operand.
 * @param {Array} inputs Interface inputs.
 * @param {Array} bindings Resource bindings.
 * @returns {{word: number}|{code: string}} The first word.
 */
function rawWordBase(program, instruction, operandIndex, inputs, bindings)
{
    const operand = instruction.operands[operandIndex];
    if ((operand.modifierName || "none") !== "none")
    {
        throw new Error(`WGSL instruction ${instruction.index} requires an unmodified byte address`);
    }
    if (operand.typeName === "immediate32")
    {
        const bytes = scalarImmediate(operand);
        if (!Number.isInteger(bytes) || bytes % 4 !== 0)
        {
            throw new Error(`WGSL instruction ${instruction.index} requires a DWORD-aligned byte address`);
        }
        return { word: bytes / 4 };
    }
    if (!COMPONENTS.includes(operand.selected))
    {
        throw new Error(`WGSL instruction ${instruction.index} requires one scalar byte address`);
    }
    return { code: `((${operandExpression(program, instruction, operandIndex, "x", 1, "uint32", inputs, bindings)}) >> 2u)` };
}

/**
 * One word of raw group-shared memory: the index to use and, for a computed
 * address, its range test.
 *
 * @param {object} shared The raw group-shared memory.
 * @param {{word: number}|{code: string}} base The first word.
 * @param {number} lane Words past the first.
 * @param {object} instruction The accessing instruction.
 * @returns {{index: string, inRange: string|null}} The word access.
 */
function rawWordAccess(shared, base, lane, instruction)
{
    if (base.word !== undefined)
    {
        const word = base.word + lane;
        if (word >= shared.elementCount)
        {
            throw new Error(`WGSL raw group-shared instruction ${instruction.index} addresses past ${shared.name}'s ${shared.elementCount * 4} bytes`);
        }
        return { index: `${word}u`, inRange: null };
    }
    const word = lane ? `(${base.code} + ${lane}u)` : base.code;
    return { index: `min(${word}, ${shared.elementCount - 1}u)`, inRange: `${word} < ${shared.elementCount}u` };
}

/**
 * The raw group-shared memory an instruction operand names.
 *
 * @param {object} program CJS shader IR.
 * @param {object} instruction The accessing instruction.
 * @param {number} operandIndex The group-shared operand.
 * @returns {{operand: object, shared: object}} The operand and its memory.
 */
function rawGroupSharedOperand(program, instruction, operandIndex)
{
    const operand = instruction.operands[operandIndex];
    if (operand.typeName !== "thread_group_shared_memory")
    {
        throw new Error(`WGSL ${instruction.opcodeName} instruction ${instruction.index} supports only group-shared memory`);
    }
    const shared = groupSharedMemory(program, operand.registerIndex, instruction);
    if (!shared.raw)
    {
        throw new Error(`WGSL ${instruction.opcodeName} instruction ${instruction.index} requires raw group-shared memory`);
    }
    return { operand, shared };
}

/**
 * `ld_raw dst, byteAddress, g#`: one u32 word per selected component, read
 * plainly, or with atomicLoad when the memory is atomic.
 *
 * @param {object} program CJS shader IR.
 * @param {object} instruction The load.
 * @param {object} write Its result write.
 * @param {object|null} type The result type, or null for the raw words.
 * @param {Array} inputs Interface inputs.
 * @param {Array} bindings Resource bindings.
 * @returns {string|Array<string>} The loaded value, or its words.
 */
function rawLoadExpression(program, instruction, write, type, inputs, bindings)
{
    if (instruction.operands.length !== 3)
    {
        throw new Error(`WGSL ld_raw instruction ${instruction.index} requires three operands`);
    }
    const { operand, shared } = rawGroupSharedOperand(program, instruction, 2);
    const base = rawWordBase(program, instruction, 1, inputs, bindings);
    const words = rawSelectedComponents(operand, write.mask, write.mask.length).map((component) =>
    {
        const access = rawWordAccess(shared, base, COMPONENTS.indexOf(component), instruction);
        const element = `${shared.name}[${access.index}]`;
        const read = shared.atomic ? `atomicLoad(&${element})` : element;
        return access.inRange ? `select(0u, ${read}, ${access.inRange})` : read;
    });
    if (type === null) return words;
    const parts = words.map((word) => reinterpretCode(word, "uint32", type.scalarType, 1, `raw load ${instruction.index}`));
    return vectorCode(parts, type.scalarType);
}

/**
 * `store_raw g#.mask, byteAddress, value`: each written lane to the next word,
 * its bits unchanged; atomicStore when the memory is atomic.
 *
 * @param {object} program CJS shader IR.
 * @param {object} instruction The store.
 * @param {Array} inputs Interface inputs.
 * @param {Array} bindings Resource bindings.
 * @returns {Array<object>} The statements.
 */
function lowerRawStore(program, instruction, inputs, bindings)
{
    if (instruction.operands.length !== 3)
    {
        throw new Error(`WGSL store_raw instruction ${instruction.index} requires three operands`);
    }
    const { operand, shared } = rawGroupSharedOperand(program, instruction, 0);
    const mask = operand.mask || "x";
    if (!"xyzw".startsWith(mask))
    {
        throw new Error(`WGSL store_raw instruction ${instruction.index} requires a contiguous .x/.xy/.xyz/.xyzw mask`);
    }
    const base = rawWordBase(program, instruction, 1, inputs, bindings);
    const located = { instructionIndex: instruction.index, dxbcOffset: instruction.dxbcOffset };
    return Array.from(mask).map((component, laneIndex) =>
    {
        const access = rawWordAccess(shared, base, laneIndex, instruction);
        const value = operandLaneExpression(program, instruction, 2, mask, laneIndex, "uint32", inputs, bindings, true);
        const element = `${shared.name}[${access.index}]`;
        const write = shared.atomic
            ? { kind: "call", ...located, expression: { code: `atomicStore(&${element}, ${value})`, type: "void" } }
            : { kind: "value-assignment", ...located, name: element, expression: { code: value, type: "u32" } };
        return access.inRange
            ? { kind: "if", ...located, condition: { code: access.inRange, type: "bool" }, statements: [ write ] }
            : write;
    });
}

/**
 * The word a structured group-shared atomic targets: the address's first two
 * lanes are the structure index and the byte offset (createhistograms'
 * `atomic_iadd g[0], r[0].xyxx, l(1)`), the word `index * stride + offset / 4`,
 * clamped into the array with its range test, as a computed raw word is.
 *
 * @param {object} program CJS shader IR.
 * @param {object} instruction The atomic.
 * @param {object} shared The structured group-shared memory.
 * @param {Array} inputs Interface inputs.
 * @param {Array} bindings Resource bindings.
 * @returns {{index: string, inRange: string}} The word access.
 */
function structuredWordAccess(program, instruction, shared, inputs, bindings)
{
    if ((instruction.operands[1].modifierName || "none") !== "none")
    {
        throw new Error(`WGSL group-shared atomic instruction ${instruction.index} requires an unmodified address`);
    }
    const index = operandLaneExpression(program, instruction, 1, "xy", 0, "uint32", inputs, bindings);
    const offset = operandLaneExpression(program, instruction, 1, "xy", 1, "uint32", inputs, bindings);
    const word = `((${index}) * ${shared.strideBytes / 4}u) + ((${offset}) >> 2u)`;
    return { index: `min(${word}, ${shared.elementCount - 1}u)`, inRange: `${word} < ${shared.elementCount}u` };
}

/**
 * `atomic_iadd/atomic_umin/atomic_umax g#, address, value`: the WGSL atomic
 * on one word of group-shared memory, raw (a byte address) or structured (an
 * index and a byte offset, `structuredWordAccess`).
 *
 * @param {object} program CJS shader IR.
 * @param {object} instruction The atomic.
 * @param {Array} inputs Interface inputs.
 * @param {Array} bindings Resource bindings.
 * @returns {object} The statement.
 */
function lowerGroupSharedAtomic(program, instruction, inputs, bindings)
{
    if (instruction.operands.length !== 3 || instruction.saturate)
    {
        throw new Error(`WGSL group-shared atomic instruction ${instruction.index} has an unsupported operand shape`);
    }
    const target = instruction.operands[0];
    if (target.typeName !== "thread_group_shared_memory")
    {
        throw new Error(`WGSL ${instruction.opcodeName} instruction ${instruction.index} supports only group-shared memory`);
    }
    const shared = groupSharedMemory(program, target.registerIndex, instruction);
    const access = shared.raw
        ? rawWordAccess(shared, rawWordBase(program, instruction, 1, inputs, bindings), 0, instruction)
        : structuredWordAccess(program, instruction, shared, inputs, bindings);
    const value = operandExpression(program, instruction, 2, "x", 1, "uint32", inputs, bindings);
    const located = { instructionIndex: instruction.index, dxbcOffset: instruction.dxbcOffset };
    const call = {
        kind: "call",
        ...located,
        expression: { code: `${GROUP_SHARED_ATOMICS[instruction.opcodeName]}(&${shared.name}[${access.index}], ${value})`, type: "void" }
    };
    return access.inRange
        ? { kind: "if", ...located, condition: { code: access.inRange, type: "bool" }, statements: [ call ] }
        : call;
}

/**
 * One word a structured store writes: an assignment, or atomicStore into
 * group-shared memory an atomic targets.
 *
 * @param {object} shared The target: group-shared memory or a structured UAV.
 * @param {string} element The word, `g0[...]`.
 * @param {string} code The value's u32 bits.
 * @param {object} located The instruction index and DXBC offset.
 * @returns {object} The statement.
 */
function structuredWordWrite(shared, element, code, located)
{
    return shared.atomic
        ? { kind: "call", ...located, expression: { code: `atomicStore(&${element}, ${code})`, type: "void" } }
        : { kind: "value-assignment", ...located, name: element, expression: { code, type: "u32" } };
}

/**
 * `store_structured` into group-shared memory or a structured UAV: one u32
 * word per written lane, the value's bits unchanged. The whole store is skipped
 * when the structure index is out of range: D3D drops an out-of-bounds UAV
 * write, and leaves an out-of-range group-shared one undefined. An immediate
 * offset plus lane beyond the stride fails closed; with a register offset each
 * lane is written while its linear word lies inside the whole target.
 */
function lowerStructuredStore(program, instruction, inputs, bindings)
{
    const target = instruction.operands[0];
    if (instruction.operands.length !== 4
        || (target.typeName !== "thread_group_shared_memory" && target.typeName !== "uav"))
    {
        throw new Error(`WGSL store_structured instruction ${instruction.index} supports only group-shared memory and structured UAVs`);
    }
    const shared = target.typeName === "uav"
        ? structuredUavTarget(instruction, bindings)
        : groupSharedMemory(program, target.registerIndex, instruction);
    const offset = rawWordBase(program, instruction, 2, inputs, bindings);
    const strideWords = shared.strideBytes / 4;
    const mask = target.mask || "x";
    const name = `store_index${instruction.index}`;
    const offsetName = `store_offset${instruction.index}`;
    const located = { instructionIndex: instruction.index, dxbcOffset: instruction.dxbcOffset };
    const writes = Array.from(mask).map((component, laneIndex) =>
    {
        const code = operandLaneExpression(program, instruction, 3, mask, laneIndex, "uint32", inputs, bindings, true);
        if (offset.word === undefined)
        {
            // A register byte offset addresses linearly, stride * index +
            // offset, and a lane is written while that word lies inside the
            // whole target, as D3D bounds a g# access (D3D11.3 functional spec,
            // sections 22.4.12 and 22.4.13); past a UAV's end the write drops.
            const word = `(${name} * ${strideWords}u) + ${offsetName} + ${COMPONENTS.indexOf(component)}u`;
            const targetWords = shared.wordCount === undefined ? `${shared.elementCount}u` : shared.wordCount;
            return {
                kind: "if",
                ...located,
                condition: { code: `${word} < ${targetWords}`, type: "bool" },
                statements: [ structuredWordWrite(shared, `${shared.name}[${word}]`, code, located) ]
            };
        }
        const word = offset.word + COMPONENTS.indexOf(component);
        if (word >= strideWords)
        {
            throw new Error(`WGSL store_structured instruction ${instruction.index} exceeds its ${shared.strideBytes}-byte stride`);
        }
        return structuredWordWrite(shared, `${shared.name}[(${name} * ${strideWords}u) + ${word}u]`, code, located);
    });
    const offsetStatement = offset.word === undefined
        ? [ {
            // D3D requires a DWORD-aligned offset; a misaligned write leaves
            // the target undefined (D3D11.3 functional spec, section 7.13).
            kind: "let",
            name: offsetName,
            type: "u32",
            ...located,
            expression: { code: offset.code, type: "u32" }
        } ]
        : [];
    return [
        ...offsetStatement,
        {
            kind: "let",
            name,
            type: "u32",
            instructionIndex: instruction.index,
            dxbcOffset: instruction.dxbcOffset,
            expression: { code: operandExpression(program, instruction, 1, "x", 1, "uint32", inputs, bindings), type: "u32" }
        },
        {
            kind: "if",
            instructionIndex: instruction.index,
            dxbcOffset: instruction.dxbcOffset,
            condition: {
                code: shared.wordCount === undefined
                    ? `${name} < ${shared.elementCount / strideWords}u`
                    : `${name} < (${shared.wordCount} / ${strideWords}u)`,
                type: "bool"
            },
            statements: writes
        }
    ];
}

/**
 * `store_uav_typed` into a storage texture: `textureStore` at the address's
 * texel (and layer), guarded, because D3D drops an out-of-bounds typed-UAV
 * write and WGSL does not promise to.
 */
function lowerStorageTextureStore(program, instruction, inputs, bindings)
{
    const uav = validateFixedHandleOperand(instruction, 0, "uav", "fragment");
    if (instruction.operands.length !== 3 || instruction.saturate)
    {
        throw new Error(`WGSL store_uav_typed instruction ${instruction.index} has an unsupported operand shape`);
    }
    // A UAV Carbon never binds (withoutUnboundUavs): D3D11 drops the write.
    if (!uav.resourceReference && (program.unboundUavRegisters ?? []).includes(uav.registerIndex))
    {
        return [];
    }
    const binding = bindingForOperand(bindings, "storage-resource", uav);
    const bufferView = binding && binding.buffer ? TYPED_VIEW_FORMATS[binding.typedView] : null;
    if (bufferView)
    {
        // A typed buffer of a known view: D3D writes the components the view
        // holds, converted to it (the first for a single-channel view, all four
        // for R32G32B32A32_UINT), and drops an out-of-bounds write, which WGSL
        // does not promise to.
        const name = `store_address${instruction.index}`;
        const symbol = binding.generatedSymbol;
        const valueType = bufferView.returnType === "uint" ? "uint32" : "float32";
        const lane = (laneIndex) => operandLaneExpression(program, instruction, 2, "xyzw", laneIndex, valueType, inputs, bindings, true);
        const value = bufferView.element === "vec4<u32>" ? `vec4<u32>(${lane(0)}, ${lane(1)}, ${lane(2)}, ${lane(3)})` : lane(0);
        return [
            {
                kind: "let",
                name,
                type: "u32",
                instructionIndex: instruction.index,
                dxbcOffset: instruction.dxbcOffset,
                expression: { code: operandExpression(program, instruction, 1, "x", 1, "uint32", inputs, bindings), type: "u32" }
            },
            {
                kind: "if",
                instructionIndex: instruction.index,
                dxbcOffset: instruction.dxbcOffset,
                condition: { code: `${name} < arrayLength(&${symbol})`, type: "bool" },
                statements: [ {
                    kind: "value-assignment",
                    instructionIndex: instruction.index,
                    dxbcOffset: instruction.dxbcOffset,
                    name: `${symbol}[${name}]`,
                    expression: {
                        code: value,
                        type: bufferView.element
                    }
                } ]
            }
        ];
    }
    if (binding && (binding.type === "array<atomic<u32>>" || binding.type === "array<atomic<i32>>"))
    {
        // A signed one (an R32_SINT table buffer: particle update's
        // ClearCounters zeroes ParticleCounters) stores the same way as i32.
        // A raw-word typed buffer UAV: the first component's 32 bits stored
        // with atomicStore (the only write WGSL allows on an atomic element),
        // dropped out of bounds as D3D drops it. The bits are stored as they
        // are: Carbon writes float 1.0 and integer counters into the same
        // R32_UINT buffer (occludermanagement Clear/CopyCounters).
        const name = `store_address${instruction.index}`;
        const symbol = binding.generatedSymbol;
        return [
            {
                kind: "let",
                name,
                type: "u32",
                instructionIndex: instruction.index,
                dxbcOffset: instruction.dxbcOffset,
                expression: { code: operandExpression(program, instruction, 1, "x", 1, "uint32", inputs, bindings), type: "u32" }
            },
            {
                kind: "if",
                instructionIndex: instruction.index,
                dxbcOffset: instruction.dxbcOffset,
                condition: { code: `${name} < arrayLength(&${symbol})`, type: "bool" },
                statements: [ {
                    kind: "call",
                    instructionIndex: instruction.index,
                    dxbcOffset: instruction.dxbcOffset,
                    expression: {
                        code: `atomicStore(&${symbol}[${name}], ${operandLaneExpression(program, instruction, 2, "xyzw", 0, binding.type === "array<atomic<i32>>" ? "int32" : "uint32", inputs, bindings, true)})`,
                        type: "void"
                    }
                } ]
            }
        ];
    }
    if (!binding || !binding.storageTexture)
    {
        throw new Error(`WGSL store_uav_typed instruction ${instruction.index} requires a storage-texture UAV`);
    }
    const arrayed = binding.storageTexture.viewDimension === "2d-array";
    const volume = binding.storageTexture.viewDimension === "3d";
    const lanes = arrayed || volume ? 3 : 2;
    const address = operandExpression(program, instruction, 1, lanes === 3 ? "xyz" : "xy", lanes, "uint32", inputs, bindings);
    // A Carbon-named format stores its own component type (r32uint takes
    // vec4<u32>); an unnamed storage texture is rgba16float.
    // 3D storage takes its scalar class from the physical binding format.
    // Keep the established 2D/array emission byte-identical.
    const storageView = binding.typedView ? TYPED_VIEW_FORMATS[binding.typedView] : null;
    const valueType = volume
        ? (binding.storageTexture.format.endsWith("uint") ? "uint32"
            : binding.storageTexture.format.endsWith("sint") ? "int32" : "float32")
        : (storageView && storageView.returnType === "uint" ? "uint32" : "float32");
    const sourceValue = operandExpression(program, instruction, 2, "xyzw", 4, valueType, inputs, bindings);
    // The bound view determines missing channels, independently of effect name
    // or dimensionality. RG8 uses physical rgba8unorm storage on core WebGPU;
    // writes must supply the zeros/one D3D sampling would synthesize.
    const value = binding.typedView === "R8G8_UNORM"
        ? TYPED_VIEW_FORMATS[binding.typedView].expand(sourceValue) : sourceValue;
    const name = `store_address${instruction.index}`;
    const symbol = binding.generatedSymbol;
    const inBounds = arrayed
        ? `all(${name}.xy < textureDimensions(${symbol})) && ${name}.z < textureNumLayers(${symbol})`
        : `all(${name} < textureDimensions(${symbol}))`;
    const call = arrayed
        ? `textureStore(${symbol}, ${name}.xy, ${name}.z, ${value})`
        : `textureStore(${symbol}, ${name}, ${value})`;
    return [
        {
            kind: "let",
            name,
            type: `vec${lanes}<u32>`,
            instructionIndex: instruction.index,
            dxbcOffset: instruction.dxbcOffset,
            expression: { code: address, type: `vec${lanes}<u32>` }
        },
        {
            kind: "if",
            instructionIndex: instruction.index,
            dxbcOffset: instruction.dxbcOffset,
            condition: { code: inBounds, type: "bool" },
            statements: [ {
                kind: "call",
                instructionIndex: instruction.index,
                dxbcOffset: instruction.dxbcOffset,
                expression: { code: call, type: "void" }
            } ]
        }
    ];
}

function lowerInstruction(program, instruction, inputs, outputs, bindings, written, readValueIds, nonUniform, context)
{
    if (!SUPPORTED_OPCODES.has(instruction.opcodeName))
    {
        throw new Error(`WGSL fragment opcode ${instruction.opcodeName} at instruction ${instruction.index} is not supported`);
    }
    const unsupportedExtension = (instruction.extensions ?? []).find((extension) =>
        !METADATA_OPCODE_EXTENSIONS.has(extension.typeName)
        && !(extension.typeName === "sample_controls"
            && SAMPLE_OFFSET_OPCODES.has(instruction.opcodeName)));
    if (unsupportedExtension)
    {
        throw new Error(`WGSL fragment instruction ${instruction.index} opcode extension ${unsupportedExtension.typeName} is not supported`);
    }
    if (context.compute && REQUIRES_UNIFORM_CONTROL_FLOW.has(instruction.opcodeName))
    {
        // WGSL has no derivatives in compute; D3D's compute has none either.
        throw new Error(`WGSL compute instruction ${instruction.index} (${instruction.opcodeName}) needs screen-space derivatives`);
    }
    if (nonUniform && REQUIRES_UNIFORM_CONTROL_FLOW.has(instruction.opcodeName))
    {
        // Screen-space derivative / implicit-LOD sample under non-uniform control
        // flow. Rather than reject, record that the module needs the WGSL
        // derivative-uniformity opt-out (emitted at module top); this reproduces
        // D3D11's permissive behavior. See uniformity.js and the directive
        // comment in emitWgsl.js.
        context.requiresDerivativeUniformityOptOut = true;
    }
    validatePreciseInstruction(instruction, "fragment");
    const imprecise = instruction.operands.find(unsupportedMinPrecision);
    if (imprecise)
    {
        throw new Error(`WGSL fragment instruction ${instruction.index} minimum-precision kind ${imprecise.minPrecisionName} is not supported`);
    }
    validateRegisterBitcasts(program, instruction);
    if (instruction.opcodeName === "ret")
    {
        for (const field of outputs)
        {
            // Unlike the vertex stage, an unwritten SV_Target lane fails
            // closed: an undefined render-target lane feeds blending and is
            // not a safe zero.
            const missing = field.components.filter((component) => !written.get(field.id).has(component));
            if (missing.length) throw new Error(`WGSL fragment output ${field.semanticName}${field.semanticIndex} leaves ${missing.join("")} unwritten before return`);
        }
        return { kind: "return", instructionIndex: instruction.index, dxbcOffset: instruction.dxbcOffset };
    }
    if (instruction.opcodeName === "discard")
    {
        const projection = instruction.testBoolean;
        const operand = instruction.operands[0];
        const read = sourceRead(instruction, 0);
        if (![ "zero", "nonzero" ].includes(projection))
        {
            throw new Error(`WGSL fragment discard instruction ${instruction.index} has no supported condition projection`);
        }
        const scalarShape = operand.typeName === "immediate32"
            ? operand.immediateValues.length === 1
            : COMPONENTS.includes(operand.selected);
        if (instruction.operands.length !== 1 || !scalarShape || (read && read.refs.length !== 1))
        {
            throw new Error(`WGSL fragment discard instruction ${instruction.index} requires one scalar condition`);
        }
        if ((operand.modifierName || "none") !== "none")
        {
            throw new Error(`WGSL fragment discard instruction ${instruction.index} cannot modify its condition`);
        }
        if (instruction.saturate)
        {
            throw new Error(`WGSL fragment discard instruction ${instruction.index} cannot saturate its condition`);
        }
        const condition = operandExpression(program, instruction, 0, "x", 1, "uint32", inputs, bindings);
        return {
            kind: "if",
            instructionIndex: instruction.index,
            dxbcOffset: instruction.dxbcOffset,
            condition: { code: `${condition} ${projection === "zero" ? "==" : "!="} 0u`, type: "bool" },
            statements: [ { kind: "discard" } ]
        };
    }
    if (instruction.opcodeName === "sync")
    {
        // D3D's sync flags to WGSL's barriers, compute only. Every WGSL barrier
        // also synchronizes the workgroup's invocations, so a memory-only
        // fence (no threads_in_group) has no equivalent and is refused rather
        // than turned into a barrier the shader did not ask for.
        // workgroupBarrier covers group-shared memory, storageBarrier UAV
        // memory; D3D's device-wide UAV scope is wider than WGSL can express
        // within one dispatch.
        const flags = instruction.syncFlagNames ?? [];
        if (program.stage !== "compute" || !flags.includes("threads_in_group"))
        {
            throw new Error(`WGSL sync instruction ${instruction.index} (${flags.join("|") || "no flags"}) has no WGSL barrier equivalent in the ${program.stage} stage`);
        }
        const uav = flags.includes("thread_group_uav_memory") || flags.includes("global_uav_memory");
        const shared = flags.includes("thread_group_shared_memory") || !uav;
        return [
            ...(shared ? [ "workgroupBarrier()" ] : []),
            ...(uav ? [ "storageBarrier()" ] : [])
        ].map(code => ({
            kind: "call",
            instructionIndex: instruction.index,
            dxbcOffset: instruction.dxbcOffset,
            expression: { code, type: "void" }
        }));
    }
    if (Object.hasOwn(GROUP_SHARED_ATOMICS, instruction.opcodeName)
        && instruction.operands[0].typeName === "thread_group_shared_memory")
    {
        return lowerGroupSharedAtomic(program, instruction, inputs, bindings);
    }
    if (instruction.opcodeName === "atomic_umin" || instruction.opcodeName === "atomic_umax")
    {
        throw new Error(`WGSL ${instruction.opcodeName} instruction ${instruction.index} is supported only on group-shared memory`);
    }
    if (instruction.opcodeName === "store_raw")
    {
        return lowerRawStore(program, instruction, inputs, bindings);
    }
    if (instruction.opcodeName === "atomic_iadd")
    {
        const uav = validateFixedHandleOperand(instruction, 0, "uav", "fragment");
        if (instruction.operands.length !== 3 || instruction.saturate)
        {
            throw new Error(`WGSL fragment atomic instruction ${instruction.index} has an unsupported operand shape`);
        }
        const binding = bindingForOperand(bindings, "storage-resource", uav);
        if (!binding) throw new Error(`WGSL fragment atomic instruction ${instruction.index} has an unresolved UAV binding`);
        if (binding.type !== "array<atomic<u32>>")
        {
            throw new Error(`WGSL fragment atomic instruction ${instruction.index} UAV layout ${binding.type} is not supported`);
        }
        const address = operandExpression(program, instruction, 1, "x", 1, "uint32", inputs, bindings);
        const value = operandExpression(program, instruction, 2, "x", 1, "uint32", inputs, bindings);
        // D3D defines out-of-bounds typed-UAV atomics as dropped writes; the
        // bounds guard reproduces that (WGSL could redirect to a live element).
        // Only the non-returning form exists here; a result-returning
        // imm_atomic_iadd would also need a synthesized zero old value.
        return {
            kind: "if",
            instructionIndex: instruction.index,
            dxbcOffset: instruction.dxbcOffset,
            condition: { code: `${address} < arrayLength(&${binding.generatedSymbol})`, type: "bool" },
            statements: [ {
                kind: "call",
                instructionIndex: instruction.index,
                dxbcOffset: instruction.dxbcOffset,
                expression: { code: `atomicAdd(&${binding.generatedSymbol}[${address}], ${value})`, type: "void" }
            } ]
        };
    }
    if (instruction.opcodeName === "store_uav_typed")
    {
        return lowerStorageTextureStore(program, instruction, inputs, bindings);
    }
    if (instruction.opcodeName === "store_structured")
    {
        return lowerStructuredStore(program, instruction, inputs, bindings);
    }
    const writes = instruction.dataflow.writes;
    if (!writes.length) throw new Error(`WGSL fragment instruction ${instruction.index} has no result write`);
    if (instruction.opcodeName === "sincos" || instruction.opcodeName === "udiv")
    {
        const destinationOperands = writes.map((write) => write.operandIndex);
        if (writes.length > 2 || new Set(destinationOperands).size !== writes.length
            || destinationOperands.some((operandIndex) => ![ 0, 1 ].includes(operandIndex)))
        {
            throw new Error(`WGSL fragment ${instruction.opcodeName} instruction ${instruction.index} has unsupported result writes`);
        }
        if (writes.length === 2 && writes[0].mask !== writes[1].mask)
        {
            throw new Error(`WGSL fragment ${instruction.opcodeName} instruction ${instruction.index} requires matching destination masks`);
        }
    }
    else if (writes.length !== 1)
    {
        throw new Error(`WGSL fragment instruction ${instruction.index} has unsupported multiple result writes`);
    }
    const lowerWrite = (write) =>
    {
        const destination = instruction.operands[write.operandIndex];
        const indexableAddress = destination.typeName === "indexable_temp"
            ? validateIndexableTempWrite(program, destination, write)
            : null;
        const localSsaDestination = destination.typeName === "temp" || Boolean(indexableAddress);
        if (isDeadUntypedWrite(program, write, readValueIds, localSsaDestination)) return [];
        const mixedTypes = mixedImmediateTypes(program, write);
        if (mixedTypes)
        {
            // One instruction writing lanes of different resolved storage
            // types cannot be one WGSL vector: split into per-lane lets
            // (valueN_x, ...) for structured loads, packed intrinsic results,
            // immediate movs and per-lane movc selects. The movc path is
            // bounded to unsaturated temps with register, immediate or cbuffer
            // lane sources; its condition follows u32 modifier rules and its
            // value operands the raw float-data mover rules.
            if ((instruction.opcodeName === "ld_structured" || instruction.opcodeName === "ld_raw") && localSsaDestination && !instruction.saturate)
            {
                const words = instruction.opcodeName === "ld_raw"
                    ? rawLoadExpression(program, instruction, write, null, inputs, bindings)
                    : structuredLoadExpression(program, instruction, write, null, inputs, bindings);
                return Array.from(write.mask).map((component, laneIndex) => ({
                    kind: "let",
                    instructionIndex: instruction.index,
                    dxbcOffset: instruction.dxbcOffset,
                    name: `${write.valueId}_${component}`,
                    type: scalarTypeName(mixedTypes[laneIndex]),
                    expression: {
                        code: reinterpretCode(words[laneIndex], "uint32", mixedTypes[laneIndex], 1, `structured load ${instruction.index}`),
                        type: scalarTypeName(mixedTypes[laneIndex])
                    }
                }));
            }
            const intrinsic = instruction.typeInfo.resultType;
            if (localSsaDestination && scalarTypeName(intrinsic) && instruction.opcodeName !== "mov")
            {
                let packedCode = expressionFor(program, instruction, write, inputs, bindings, context);
                if (instruction.saturate)
                {
                    if (intrinsic !== "float32")
                    {
                        throw new Error(`WGSL fragment instruction ${instruction.index} saturates a non-float result`);
                    }
                    packedCode = `clamp(${packedCode}, ${floatBound(write.mask.length, "0.0")}, ${floatBound(write.mask.length, "1.0")})`;
                }
                const packedName = `${write.valueId}_p`;
                const packedType = fieldType(intrinsic, write.mask.length);
                const statements = [ {
                    kind: "let",
                    instructionIndex: instruction.index,
                    dxbcOffset: instruction.dxbcOffset,
                    name: packedName,
                    type: packedType,
                    expression: { code: packedCode, type: packedType }
                } ];
                Array.from(write.mask).forEach((component, laneIndex) =>
                {
                    const laneType = mixedTypes[laneIndex];
                    const access = write.mask.length === 1 ? packedName : `${packedName}.${COMPONENTS[laneIndex]}`;
                    statements.push({
                        kind: "let",
                        name: `${write.valueId}_${component}`,
                        type: scalarTypeName(laneType),
                        expression: {
                            code: reinterpretCode(access, intrinsic, laneType, 1, `mixed write ${instruction.index}`),
                            type: scalarTypeName(laneType)
                        }
                    });
                });
                return statements;
            }
            if (instruction.opcodeName === "movc" && localSsaDestination && !instruction.saturate)
            {
                return Array.from(write.mask).map((component, laneIndex) =>
                {
                    const laneType = mixedTypes[laneIndex];
                    const condition = operandLaneExpression(program, instruction, 1, write.mask, laneIndex, "uint32", inputs, bindings);
                    const whenTrue = operandLaneExpression(program, instruction, 2, write.mask, laneIndex, laneType, inputs, bindings, true);
                    const whenFalse = operandLaneExpression(program, instruction, 3, write.mask, laneIndex, laneType, inputs, bindings, true);
                    return {
                        kind: "let",
                        instructionIndex: instruction.index,
                        dxbcOffset: instruction.dxbcOffset,
                        name: `${write.valueId}_${component}`,
                        type: scalarTypeName(laneType),
                        expression: {
                            code: `select(${whenFalse}, ${whenTrue}, ${condition} != 0u)`,
                            type: scalarTypeName(laneType)
                        }
                    };
                });
            }
            const immediateSource = instruction.operands[1];
            if (instruction.opcodeName === "mov" && localSsaDestination && !instruction.saturate
                && immediateSource.typeName !== "immediate32")
            {
                // A register mov moves bits, so each lane reads its source
                // component as its own resolved type (a float bit pattern
                // beside uint lanes in FidelityFX CAS, for one).
                return Array.from(write.mask).map((component, laneIndex) => ({
                    kind: "let",
                    instructionIndex: instruction.index,
                    dxbcOffset: instruction.dxbcOffset,
                    name: `${write.valueId}_${component}`,
                    type: scalarTypeName(mixedTypes[laneIndex]),
                    expression: {
                        code: operandLaneExpression(program, instruction, 1, write.mask, laneIndex, mixedTypes[laneIndex], inputs, bindings, true),
                        type: scalarTypeName(mixedTypes[laneIndex])
                    }
                }));
            }
            if (instruction.opcodeName === "mov" && !instruction.saturate && destination.typeName === "output")
            {
                // The same bit-moving mov into a pixel output: each lane reads
                // its source component as its own resolved type into a lane let
                // (valueN_x, as the temp path names them, so later reads find
                // them), then lands in the output field reinterpreted to the
                // field's scalar type, as a single-type output write is.
                const field = outputs.find((entry) => entry.registerIndex === destination.registerIndex);
                if (!field) throw new Error(`WGSL fragment instruction ${instruction.index} references undeclared output r${destination.registerIndex}`);
                const statements = [];
                Array.from(write.mask).forEach((component, laneIndex) =>
                {
                    const laneType = mixedTypes[laneIndex];
                    const laneName = `${write.valueId}_${component}`;
                    const laneCode = immediateSource.typeName === "immediate32"
                        ? immediateParts(immediateSource, component, 1, laneType)[0]
                        : operandLaneExpression(program, instruction, 1, write.mask, laneIndex, laneType, inputs, bindings, true);
                    statements.push({
                        kind: "let",
                        instructionIndex: laneIndex === 0 ? instruction.index : undefined,
                        dxbcOffset: laneIndex === 0 ? instruction.dxbcOffset : undefined,
                        name: laneName,
                        type: scalarTypeName(laneType),
                        expression: { code: laneCode, type: scalarTypeName(laneType) }
                    });
                    written.get(field.id).add(component);
                    const outputType = fieldType(field.scalarType, 1);
                    statements.push({
                        kind: "assignment",
                        target: { fieldId: field.id, components: [ packedComponent(field.components.join(""), component) ], type: outputType },
                        expression: {
                            code: reinterpretCode(laneName, laneType, field.scalarType, 1, `output ${field.semanticName}${field.semanticIndex}`),
                            type: outputType
                        }
                    });
                });
                return statements;
            }
            if (instruction.opcodeName !== "mov" || instruction.saturate
                || !localSsaDestination || immediateSource.typeName !== "immediate32")
            {
                throw new Error(`WGSL fragment value ${write.valueId} has an unresolved or mixed result type that is not supported`);
            }
            return Array.from(write.mask).map((component, laneIndex) => ({
                kind: "let",
                instructionIndex: instruction.index,
                dxbcOffset: instruction.dxbcOffset,
                name: `${write.valueId}_${component}`,
                type: scalarTypeName(mixedTypes[laneIndex]),
                expression: {
                    code: immediateParts(immediateSource, component, 1, mixedTypes[laneIndex])[0],
                    type: scalarTypeName(mixedTypes[laneIndex])
                }
            }));
        }
    const type = valueType(program, write);
    let expression = expressionFor(program, instruction, write, inputs, bindings, context);
    if (instruction.saturate)
    {
        const clampBounds = `${floatBound(write.mask.length, "0.0")}, ${floatBound(write.mask.length, "1.0")}`;
        if (instruction.typeInfo.resultType === "float32")
        {
            expression = `clamp(${expression}, ${clampBounds})`;
        }
        else if ([ "mov", "movc" ].includes(instruction.opcodeName)
            && [ "int32", "uint32", "bitpattern32" ].includes(type.scalarType))
        {
            // D3D saturate assumes float data (like source modifiers); on a
            // bit-preserving mover whose lanes resolved to integer storage,
            // clamp the float interpretation of the bits and keep the storage.
            const floatType = fieldType("float32", write.mask.length);
            expression = `bitcast<${type.wgslType}>(clamp(bitcast<${floatType}>(${expression}), ${clampBounds}))`;
        }
        else
        {
            throw new Error(`WGSL fragment instruction ${instruction.index} saturates a non-float result`);
        }
    }
    expression = applyResultBitcast(instruction, write, expression, type);
    if (destination.typeName === "output")
    {
        const field = outputs.find((entry) => entry.registerIndex === destination.registerIndex);
        if (!field) throw new Error(`WGSL fragment instruction ${instruction.index} references undeclared output r${destination.registerIndex}`);
        const components = Array.from(write.mask).map((component) => packedComponent(field.components.join(""), component));
        Array.from(write.mask).forEach((component) => written.get(field.id).add(component));
        const outputType = fieldType(field.scalarType, write.mask.length);
        const assignmentExpression = reinterpretCode(
            expression,
            type.scalarType,
            field.scalarType,
            write.mask.length,
            `output ${field.semanticName}${field.semanticIndex}`
        );
        const assignment = {
            kind: "assignment",
            instructionIndex: instruction.index,
            dxbcOffset: instruction.dxbcOffset,
            target: { fieldId: field.id, components, type: outputType },
            expression: { code: assignmentExpression, type: outputType }
        };
        if (!readValueIds.has(write.valueId)) return assignment;
        return [
            {
                kind: "let",
                instructionIndex: instruction.index,
                dxbcOffset: instruction.dxbcOffset,
                name: write.valueId,
                type: type.wgslType,
                expression: { code: expression, type: type.wgslType }
            },
            {
                ...assignment,
                instructionIndex: undefined,
                dxbcOffset: undefined,
                expression: {
                    code: reinterpretCode(write.valueId, type.scalarType, field.scalarType, write.mask.length,
                        `output ${field.semanticName}${field.semanticIndex}`),
                    type: outputType
                }
            }
        ];
    }
    if (!localSsaDestination)
    {
        throw new Error(`WGSL fragment instruction ${instruction.index} writes unsupported ${destination.typeName}`);
    }
    return {
        kind: "let",
        instructionIndex: instruction.index,
        dxbcOffset: instruction.dxbcOffset,
        name: write.valueId,
        type: type.wgslType,
        expression: { code: expression, type: type.wgslType }
    };
    };
    const statements = writes.flatMap((write) =>
    {
        const lowered = lowerWrite(write);
        return Array.isArray(lowered) ? lowered : [ lowered ];
    });
    return statements.length === 1 ? statements[0] : statements;
}

function containsOutputAssignment(statements)
{
    return statements.some((statement) => statement.kind === "assignment"
        || (statement.kind === "if" && (containsOutputAssignment(statement.statements)
            || (statement.elseStatements ? containsOutputAssignment(statement.elseStatements) : false)))
        || (statement.kind === "switch" && statement.clauses.some((clause) => containsOutputAssignment(clause.statements)))
        || (statement.kind === "loop" && containsOutputAssignment(statement.statements)));
}

/**
 * Whether a loop can be exited through NON-UNIFORM control flow: a `breakc`/
 * `continuec` with a varying condition, or an unconditional `break`/`continue`
 * lexically guarded by a varying `if`/`switch`. Per the WGSL uniformity rules a
 * `break` reached from non-uniform control flow taints the loop body AND the code
 * after the loop (the break edges carry non-uniformity to the merge). Nested
 * loops are skipped — their breaks belong to the inner loop, not this one.
 *
 * @param {object} program CJS shader IR.
 * @param {object} region Loop control-flow region.
 * @param {Set<string>} varying Varying value ids from computeVaryingValues.
 * @returns {boolean} True when at least one exit is non-uniform.
 */
function loopHasNonUniformExit(program, region, varying)
{
    const regions = program.controlFlow.regions;
    const insideNestedLoop = (index) => regions.some((candidate) =>
        candidate.kind === "loop" && candidate !== region
        && candidate.startInstruction > region.startInstruction
        && candidate.endInstruction < region.endInstruction
        && index >= candidate.startInstruction && index <= candidate.endInstruction);
    for (let index = region.startInstruction; index <= region.endInstruction; index += 1)
    {
        const instruction = program.instructions[index];
        if (!instruction || insideNestedLoop(index)) continue;
        const op = instruction.opcodeName;
        if ((op === "breakc" || op === "continuec") && !conditionIsUniform(instruction, varying)) return true;
        if (op === "break" || op === "continue")
        {
            const varyingGuard = regions.some((candidate) =>
                (candidate.kind === "selection" || candidate.kind === "switch")
                && candidate.startInstruction >= region.startInstruction
                && candidate.endInstruction <= region.endInstruction
                && candidate.startInstruction < index && index <= candidate.endInstruction
                && !conditionIsUniform(program.instructions[candidate.startInstruction], varying));
            if (varyingGuard) return true;
        }
    }
    return false;
}

/**
 * Lowers the bounded copyblit-style fragment slice with structured no-else
 * selections and scalar component merges.
 *
 * @param {object} program CJS shader IR.
 * @param {object} [options] Binding-plan and lowering options.
 * @returns {object} Typed fragment program.
 */
export function lowerFragmentProgram(program, options = {})
{
    if (program.format !== "CJS_SHADER_IR") throw new TypeError("WGSL fragment lowering expects CJS_SHADER_IR input");
    if (program.stage !== "pixel") throw new Error(`WGSL fragment lowering cannot lower ${program.stage}`);
    return lowerProgramBody(program, options, false);
}

/**
 * A compute program no hand-matched profile claims, lowered with the fragment
 * lowering's general instruction set: no interface, the thread-ID registers
 * as entry-point builtins, typed texture UAVs as storage textures.
 *
 * @param {object} program CJS_SHADER_IR compute program.
 * @param {object} [options] Lowering options.
 * @returns {object} Typed compute program.
 */
export function lowerGeneralComputeProgram(program, options = {})
{
    if (program.format !== "CJS_SHADER_IR") throw new TypeError("WGSL compute lowering expects CJS_SHADER_IR input");
    if (program.stage !== "compute") throw new Error(`WGSL general compute lowering cannot lower ${program.stage}`);
    return lowerProgramBody(program, options, true);
}

/** `dcl_thread_group` as a three-component workgroup size. */
function computeThreadGroupSize(program)
{
    const declaration = program.declarations.find((entry) => entry.opcodeName === "dcl_thread_group");
    const { threadGroupX, threadGroupY, threadGroupZ } = declaration ? declaration.data : {};
    const size = [ threadGroupX, threadGroupY, threadGroupZ ];
    if (size.some((value) => !Number.isSafeInteger(value) || value < 1))
    {
        throw new Error("WGSL compute lowering requires a dcl_thread_group declaration");
    }
    return size;
}

/** The entry-point builtins this program reads, in `computeEntryPointParameters` order. */
function computeBuiltinInputs(program)
{
    const used = new Set(program.values
        .filter((value) => value.origin === "program-input" && COMPUTE_BUILTINS[value.register])
        .map((value) => value.register));
    const order = [ "input_thread_group_id[]", "input_thread_id_in_group[]", "input_thread_id[]", "input_thread_id_in_group_flattened[]" ];
    const builtinInputs = order.filter((register) => used.has(register))
        .map((register) => ({ ...COMPUTE_BUILTINS[register] }));
    return builtinInputs.length ? { builtinInputs } : {};
}

function lowerProgramBody(program, options, compute)
{
    if (program.shaderModel.major !== 5 || ![ 0, 1 ].includes(program.shaderModel.minor))
    {
        throw new Error("WGSL fragment body slice currently supports only SM5.0/SM5.1");
    }
    requireRefactoringAllowed(program, "fragment");
    const liveRegisters = compute ? new Set() : liveInputRegisters(program);
    const inputs = compute ? [] : groupSignaturesByRegister(
        program.signatures.input.filter((entry) => liveRegisters.has(entry.registerIndex)))
        .map((rows) => interfaceField(rows, "input"));
    const outputs = compute ? [] : program.signatures.output.map((entry) => interfaceField([ entry ], "output"));
    if (!compute && !outputs.length) throw new Error("WGSL fragment body slice requires output signatures");
    inputs.forEach((input) => validateInterpolation(program, input));
    const planFromBinding = !options.bindingPlan || options.bindingPlan.resourceTransforms === undefined
        ? null
        : normalizeResourceTransformPlan({
            format: "CJS_WGSL_RESOURCE_TRANSFORM_PLAN",
            formatVersion: 1,
            resourceTransforms: options.bindingPlan.resourceTransforms
        });
    const explicitPlan = normalizeResourceTransformPlan(options.resourceTransformPlan);
    if (planFromBinding && explicitPlan
        && JSON.stringify(planFromBinding) !== JSON.stringify(explicitPlan))
    {
        throw new Error("WGSL fragment binding and resource transform plans disagree");
    }
    const resourceTransformPlan = planFromBinding || explicitPlan;
    const bindings = lowerBindingLayout(
        program,
        options.bindingPlan,
        null,
        resourceTransformPlan
    );
    const plans = buildSelectionPlans(program, "fragment");
    const varying = computeVaryingValues(program);
    const transformedInputs = new Map();
    for (const transform of resourceTransformPlan ? resourceTransformPlan.resourceTransforms : [])
    {
        if (transform.stage !== "fragment") continue;
        for (const input of transform.inputs)
        {
            transformedInputs.set(input.identity, {
                transform,
                layer: input.layer
            });
        }
    }
    const context = {
        requiresDerivativeUniformityOptOut: false,
        transformedInputs,
        compute
    };
    const written = new Map(outputs.map((field) => [ field.id, new Set() ]));
    const readValueIds = new Set([
        ...program.instructions.flatMap((instruction) =>
            instruction.dataflow.reads.flatMap((read) => read.refs.map((ref) => ref.valueId))),
        ...program.values.flatMap((value) => (value.incoming || []).map((incoming) => incoming.valueId))
    ]);

    function exitMergeAssignments(loopExit, breakIndex)
    {
        return ((loopExit && loopExit.get(breakIndex)) || []).map((assign) => ({
            kind: "value-assignment", name: assign.id, type: assign.type,
            expression: { code: valueReference(program, assign.ref, inputs), type: assign.type }
        }));
    }

    // Returns lowered under non-uniform control flow, across every nesting level. A
    // selection whose arms raised this count let some pixels of a quad leave early,
    // so whatever follows it runs non-uniformly in every enclosing range too.
    let nonUniformReturns = 0;

    function lowerRange(start, end, rangeWritten, inLoop = false, nonUniform = false, loopExit = null)
    {
        const statements = [];
        // Non-uniformity accumulates within a range: once a loop with a non-uniform
        // exit, or a selection holding a non-uniform return, is lowered, every
        // subsequent statement in this range is non-uniform (WGSL propagates the
        // break-edge or return-edge non-uniformity past the merge).
        let flowNonUniform = nonUniform;
        for (let index = start; index < end; index += 1)
        {
            const plan = plans.get(index);
            if (!plan)
            {
                const marker = program.instructions[index].opcodeName;
                if (marker === "break" || marker === "breakc")
                {
                    if (!inLoop) throw new Error(`WGSL fragment has an unmatched ${marker} at instruction ${index}`);
                    const breakInstruction = program.instructions[index];
                    if (marker === "break")
                    {
                        statements.push(...exitMergeAssignments(loopExit, breakInstruction.index));
                        statements.push({ kind: "break", instructionIndex: breakInstruction.index, dxbcOffset: breakInstruction.dxbcOffset });
                        continue;
                    }
                    validatePreciseInstruction(breakInstruction, "fragment");
                    validateRegisterBitcasts(program, breakInstruction);
                    const conditionOperand = breakInstruction.operands[0];
                    const conditionRead = sourceRead(breakInstruction, 0);
                    if (breakInstruction.saturate || (conditionOperand.modifierName || "none") !== "none"
                        || !COMPONENTS.includes(conditionOperand.selected) || !conditionRead || conditionRead.refs.length !== 1
                        || ![ "zero", "nonzero" ].includes(breakInstruction.testBoolean))
                    {
                        throw new Error(`WGSL fragment breakc instruction ${breakInstruction.index} requires one unmodified scalar condition`);
                    }
                    const condition = operandExpression(program, breakInstruction, 0, "x", 1, "uint32", inputs, bindings);
                    statements.push({
                        kind: "if",
                        instructionIndex: breakInstruction.index,
                        dxbcOffset: breakInstruction.dxbcOffset,
                        condition: { code: `${condition} ${breakInstruction.testBoolean === "zero" ? "==" : "!="} 0u`, type: "bool" },
                        statements: [ ...exitMergeAssignments(loopExit, breakInstruction.index), { kind: "break" } ]
                    });
                    continue;
                }
                if (marker === "continue" || marker === "continuec")
                {
                    if (!inLoop) throw new Error(`WGSL fragment has an unmatched ${marker} at instruction ${index}`);
                    const continueInstruction = program.instructions[index];
                    if (marker === "continue")
                    {
                        statements.push(...exitMergeAssignments(loopExit, continueInstruction.index));
                        statements.push({ kind: "continue", instructionIndex: continueInstruction.index, dxbcOffset: continueInstruction.dxbcOffset });
                        continue;
                    }
                    validatePreciseInstruction(continueInstruction, "fragment");
                    validateRegisterBitcasts(program, continueInstruction);
                    const conditionOperand = continueInstruction.operands[0];
                    const conditionRead = sourceRead(continueInstruction, 0);
                    if (continueInstruction.saturate || (conditionOperand.modifierName || "none") !== "none"
                        || !COMPONENTS.includes(conditionOperand.selected) || !conditionRead || conditionRead.refs.length !== 1
                        || ![ "zero", "nonzero" ].includes(continueInstruction.testBoolean))
                    {
                        throw new Error(`WGSL fragment continuec instruction ${continueInstruction.index} requires one unmodified scalar condition`);
                    }
                    const condition = operandExpression(program, continueInstruction, 0, "x", 1, "uint32", inputs, bindings);
                    statements.push({
                        kind: "if",
                        instructionIndex: continueInstruction.index,
                        dxbcOffset: continueInstruction.dxbcOffset,
                        condition: { code: `${condition} ${continueInstruction.testBoolean === "zero" ? "==" : "!="} 0u`, type: "bool" },
                        statements: [ ...exitMergeAssignments(loopExit, continueInstruction.index), { kind: "continue" } ]
                    });
                    continue;
                }
                if ([ "endif", "else", "case", "default", "endswitch", "endloop" ].includes(marker))
                {
                    throw new Error(`WGSL fragment has an unmatched ${marker} at instruction ${index}`);
                }
                const lowered = lowerInstruction(
                    program, program.instructions[index], inputs, outputs, bindings, rangeWritten, readValueIds, flowNonUniform, context);
                const loweredStatements = Array.isArray(lowered) ? lowered : [ lowered ];
                if (flowNonUniform && loweredStatements.some((statement) => statement.kind === "return")) nonUniformReturns += 1;
                statements.push(...loweredStatements);
                continue;
            }
            if (plan.kind === "loop")
            {
                const loopInstruction = program.instructions[index];
                if (loopInstruction.opcodeName !== "loop"
                    || program.instructions[plan.region.endInstruction].opcodeName !== "endloop")
                {
                    throw new Error("WGSL fragment loop boundaries are malformed");
                }
                for (const merge of plan.merges)
                {
                    statements.push({ kind: "var", name: merge.id, type: merge.type,
                        expression: { code: merge.entryCode || valueReference(program, merge.entryIncoming, inputs), type: merge.type } });
                }
                for (const merge of [ ...(plan.exitMerges || []), ...(plan.latchMerges || []) ])
                {
                    statements.push({ kind: "var", name: merge.id, type: merge.type,
                        expression: { code: merge.zeroCode, type: merge.type } });
                }
                // Break edges and continue edges are distinct instructions, so one
                // map carries both edges' merge assignments into the body.
                const edgeAssignments = new Map([ ...(plan.exitEdges || []), ...(plan.latchEdges || []) ]);
                const bodyWritten = cloneWritten(rangeWritten);
                // A non-uniform loop exit makes both the body and everything after
                // the loop non-uniform. Fold that into the running flow flag so a
                // requires-uniform op (sample/derivative) below picks up the
                // derivative-uniformity opt-out (D3D11-permissive; see emitWgsl.js).
                const loopNonUniform = loopHasNonUniformExit(program, plan.region, varying);
                const body = lowerRange(index + 1, plan.region.endInstruction, bodyWritten, true,
                    flowNonUniform || loopNonUniform, edgeAssignments);
                if (endsInReturn(body))
                {
                    throw new Error(`WGSL fragment loop at ${index} terminates before latch assignments`);
                }
                // The fall-through edge into endloop assigns the latch phis last in the body.
                body.push(...exitMergeAssignments(edgeAssignments, "fallthrough"));
                if (loopNonUniform) flowNonUniform = true;
                // Latch phi updates go in a `continuing` block so they run on both
                // fall-through and `continue` paths (a body `continue` would skip
                // updates appended to the body).
                const latch = plan.merges.map((merge) => ({ kind: "value-assignment", name: merge.id, type: merge.type,
                    expression: { code: valueReference(program, merge.backedgeIncoming, inputs), type: merge.type } }));
                statements.push({ kind: "loop", instructionIndex: loopInstruction.index, dxbcOffset: loopInstruction.dxbcOffset,
                    statements: body, continuing: latch });
                index = plan.region.endInstruction;
                continue;
            }
            if (plan.kind === "switch")
            {
                const switchInstruction = program.instructions[index];
                if (switchInstruction.opcodeName !== "switch"
                    || program.instructions[plan.region.endInstruction].opcodeName !== "endswitch")
                {
                    throw new Error("WGSL fragment switch boundaries are malformed");
                }
                validatePreciseInstruction(switchInstruction, "fragment");
                validateRegisterBitcasts(program, switchInstruction);
                const selectorOperand = switchInstruction.operands[0];
                const selectorRead = sourceRead(switchInstruction, 0);
                if (switchInstruction.saturate || (selectorOperand.modifierName || "none") !== "none"
                    || !COMPONENTS.includes(selectorOperand.selected) || !selectorRead || selectorRead.refs.length !== 1)
                {
                    throw new Error(`WGSL fragment switch instruction ${switchInstruction.index} requires one unmodified scalar selector`);
                }
                for (const merge of plan.merges)
                {
                    statements.push({ kind: "var", name: merge.id, type: merge.type, expression: {
                        code: merge.noMatch !== null ? valueReference(program, merge.noMatch, inputs) : merge.zeroCode, type: merge.type } });
                }
                const selector = operandExpression(program, switchInstruction, 0, "x", 1, "uint32", inputs, bindings);
                const clauseNonUniform = flowNonUniform || !conditionIsUniform(switchInstruction, varying);
                const returnsBefore = nonUniformReturns;
                const clauses = [];
                const clauseResults = [];
                for (let clauseIndex = 0; clauseIndex < plan.clauses.length; clauseIndex += 1)
                {
                    const clause = plan.clauses[clauseIndex];
                    const clauseWritten = cloneWritten(rangeWritten);
                    const body = lowerRange(clause.bodyStart, clause.bodyEnd, clauseWritten, false, clauseNonUniform, loopExit);
                    if ((plan.merges.length || plan.outerMerges.length) && containsOutputAssignment(body))
                    {
                        throw new Error(`WGSL fragment switch at ${index} writes output before a live merge`);
                    }
                    if (endsInReturn(body) && (plan.merges.length || plan.outerMerges.length))
                    {
                        throw new Error(`WGSL fragment switch at ${index} terminates before merge assignments`);
                    }
                    for (const merge of [ ...plan.merges, ...(plan.outerMerges || []) ])
                    {
                        body.push({
                            kind: "value-assignment",
                            name: merge.id,
                            type: merge.type,
                            expression: { code: valueReference(program, merge.perClause[clauseIndex], inputs), type: merge.type }
                        });
                    }
                    clauses.push({ selectors: clause.selectors, isDefault: clause.isDefault, statements: body });
                    clauseResults.push({ clauseWritten, returns: endsInReturn(body) });
                }
                statements.push({
                    kind: "switch",
                    instructionIndex: switchInstruction.index,
                    dxbcOffset: switchInstruction.dxbcOffset,
                    selector: { code: selector, type: "u32" },
                    clauses
                });
                if (nonUniformReturns > returnsBefore) flowNonUniform = true;
                if (plan.region.defaultInstruction !== null)
                {
                    const continuing = clauseResults.filter((entry) => !entry.returns);
                    for (const [ fieldId, target ] of rangeWritten)
                    {
                        if (!continuing.length) break;
                        const sets = continuing.map((entry) => entry.clauseWritten.get(fieldId) || new Set());
                        for (const component of sets[0])
                        {
                            if (sets.every((set) => set.has(component))) target.add(component);
                        }
                    }
                }
                if (terminatesAllPaths(statements))
                {
                    return statements;
                }
                index = plan.region.endInstruction;
                continue;
            }
            const ifInstruction = program.instructions[index];
            const endInstruction = program.instructions[plan.region.endInstruction];
            if (ifInstruction.opcodeName !== "if" || endInstruction.opcodeName !== "endif"
                || (plan.hasElse && program.instructions[plan.region.elseInstruction].opcodeName !== "else"))
            {
                throw new Error("WGSL fragment selection boundaries are malformed");
            }
            validatePreciseInstruction(ifInstruction, "fragment");
            validateRegisterBitcasts(program, ifInstruction);
            const conditionOperand = ifInstruction.operands[0];
            const conditionRead = sourceRead(ifInstruction, 0);
            if (ifInstruction.saturate || (conditionOperand.modifierName || "none") !== "none"
                || !COMPONENTS.includes(conditionOperand.selected) || !conditionRead || conditionRead.refs.length !== 1)
            {
                throw new Error(`WGSL fragment if instruction ${ifInstruction.index} requires one unmodified scalar condition`);
            }
            // Arms may write shader outputs alongside live merges: merge vars
            // are declared here and assigned at each arm's end, while output
            // completeness comes from the post-branch intersection below and
            // the reachable-return check. Only an arm that returns ahead of
            // its merge assignment is rejected.
            for (const merge of plan.merges)
            {
                const expression = plan.hasElse
                    ? merge.zeroCode
                    : (merge.falseCode || valueReference(program, merge.falseIncoming, inputs));
                statements.push({ kind: "var", name: merge.id, type: merge.type, expression: { code: expression, type: merge.type } });
            }
            const condition = operandExpression(program, ifInstruction, 0, "x", 1, "uint32", inputs, bindings);
            const comparison = ifInstruction.testBoolean === "zero" ? "==" : "!=";
            const branchNonUniform = flowNonUniform || !conditionIsUniform(ifInstruction, varying);
            const returnsBefore = nonUniformReturns;
            const trueBodyEnd = plan.hasElse ? plan.region.elseInstruction : plan.region.endInstruction;
            const trueWritten = cloneWritten(rangeWritten);
            const trueStatements = lowerRange(index + 1, trueBodyEnd, trueWritten, inLoop, branchNonUniform, loopExit);
            if (endsInReturn(trueStatements) && plan.merges.length)
            {
                throw new Error(`WGSL fragment selection at ${index} terminates before merge assignments`);
            }
            for (const merge of plan.merges)
            {
                if (merge.viaSwitch) continue;
                trueStatements.push({
                    kind: "value-assignment",
                    name: merge.id,
                    type: merge.type,
                    expression: { code: valueReference(program, merge.trueIncoming, inputs), type: merge.type }
                });
            }
            let falseStatements = null;
            let falseWritten = null;
            if (plan.hasElse)
            {
                falseWritten = cloneWritten(rangeWritten);
                falseStatements = lowerRange(plan.region.elseInstruction + 1, plan.region.endInstruction, falseWritten, inLoop, branchNonUniform, loopExit);
                if (endsInReturn(falseStatements) && plan.merges.length)
                {
                    throw new Error(`WGSL fragment selection at ${index} terminates before merge assignments`);
                }
                for (const merge of plan.merges)
                {
                    falseStatements.push({
                        kind: "value-assignment",
                        name: merge.id,
                        type: merge.type,
                        expression: { code: merge.falseCode || valueReference(program, merge.falseIncoming, inputs), type: merge.type }
                    });
                }
            }
            statements.push({
                kind: "if",
                instructionIndex: ifInstruction.index,
                dxbcOffset: ifInstruction.dxbcOffset,
                condition: { code: `${condition} ${comparison} 0u`, type: "bool" },
                statements: trueStatements,
                ...(falseStatements ? { elseStatements: falseStatements } : {})
            });
            // An arm that returned under non-uniform flow (here or nested) leaves the rest non-uniform.
            if (nonUniformReturns > returnsBefore) flowNonUniform = true;
            if (plan.hasElse)
            {
                const trueReturns = endsInReturn(trueStatements);
                const falseReturns = endsInReturn(falseStatements);
                for (const [ fieldId, target ] of rangeWritten)
                {
                    const fromTrue = trueWritten.get(fieldId) || new Set();
                    const fromFalse = falseWritten.get(fieldId) || new Set();
                    if (trueReturns && !falseReturns) for (const component of fromFalse) target.add(component);
                    else if (falseReturns && !trueReturns) for (const component of fromTrue) target.add(component);
                    else if (!trueReturns && !falseReturns)
                    {
                        for (const component of fromTrue) if (fromFalse.has(component)) target.add(component);
                    }
                }
            }
            if (terminatesAllPaths(statements))
            {
                return statements;
            }
            index = plan.region.endInstruction;
        }
        return statements;
    }

    const lowered = lowerRange(0, program.instructions.length, written);
    if (!terminatesAllPaths(lowered)) throw new Error("WGSL fragment path must end in return");
    const statements = hoistEscapingValues(lowered);
    if (compute)
    {
        if (context.requiresDerivativeUniformityOptOut)
        {
            throw new Error("WGSL compute cannot take screen-space derivatives or implicit-LOD samples");
        }
        return {
            kind: "typed-shader-program",
            format: "CJS_TYPED_SHADER",
            formatVersion: 1,
            source: program.source,
            stage: "compute",
            entryPoint: "main",
            threadGroupSize: computeThreadGroupSize(program),
            ...computeBuiltinInputs(program),
            ...computeWorkgroupVariables(program),
            bindings,
            immediateConstantBuffer: program.immediateConstantBuffer || null,
            constTables: program.constTables || null,
            statements
        };
    }
    return {
        kind: "typed-shader-program",
        format: "CJS_TYPED_SHADER",
        formatVersion: 1,
        source: program.source,
        stage: "fragment",
        entryPoint: "main",
        interface: { inputs, outputs },
        bindings,
        ...(resourceTransformPlan
            ? { resourceTransforms: resourceTransformPlan.resourceTransforms }
            : {}),
        immediateConstantBuffer: program.immediateConstantBuffer || null,
        constTables: program.constTables || null,
        requiresDerivativeUniformityOptOut: context.requiresDerivativeUniformityOptOut,
        statements
    };
}

/**
 * Whether the sampler at a register is AUTHORED with a mode that has to be
 * emulated. A register gated only because it is dynamic (withEmulatedAddressing)
 * does not count: gather and compare samples have no emulated form, and a
 * sampler authored without border cannot be refused for a mode an override
 * might add.
 *
 * @param {object} program CJS shader IR.
 * @param {number} registerIndex Sampler register.
 * @returns {boolean} True when the authored modes need emulation.
 */
function authoredEmulation(program, registerIndex)
{
    const entry = program.emulatedAddressing ? program.emulatedAddressing.samplerModes[registerIndex] : undefined;

    return entry !== undefined && NeedsEmulation([ entry.u, entry.v, entry.w ]);
}
