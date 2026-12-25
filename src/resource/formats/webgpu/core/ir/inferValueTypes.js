import { compareUtf8 } from "../../../../format/compareUtf8.js";
import { bindingForOperand } from "./sourceLanes.js";

const COMPONENTS = [ "x", "y", "z", "w" ];
const COMPONENT_INDEX = new Map(COMPONENTS.map((component, index) => [ component, index ]));

export const SCALAR_TYPES = [
    "unknown", "float32", "int32", "uint32", "bool", "bitpattern32"
];

const FLOAT_OPS = new Set([
    "add", "deriv_rtx", "deriv_rty", "deriv_rtx_coarse", "deriv_rtx_fine",
    "deriv_rty_coarse", "deriv_rty_fine", "div", "dp2", "dp3", "dp4",
    "exp", "frc", "log", "mad", "max", "min", "mul", "rcp", "round_ne",
    "round_ni", "round_pi", "round_z", "rsq", "sqrt", "sincos"
]);
const FLOAT_COMPARE = new Set([ "eq", "ge", "lt", "ne" ]);
const INT_OPS = new Set([ "iadd", "ibfe", "imad", "imax", "imin", "imul", "ineg", "ishl", "ishr" ]);
const INT_COMPARE = new Set([ "ieq", "ige", "ilt", "ine" ]);
const UINT_OPS = new Set([
    "bfi", "countbits", "firstbit_hi", "firstbit_lo", "firstbit_shi", "uaddc",
    "ubfe", "udiv", "umad", "umax", "umin", "umul", "ushr", "usubb"
]);
const UINT_COMPARE = new Set([ "uge", "ult" ]);
const BITWISE_OPS = new Set([ "and", "not", "or", "xor" ]);
const CONTROL_MASK_OPS = new Set([ "breakc", "continuec", "discard", "if", "retc", "switch" ]);
const SAMPLE_OPS = new Set([
    "sample", "sample_b", "sample_c", "sample_c_lz", "sample_d", "sample_l"
]);

function bindingResultType(program, instruction, operandTypeName, resourceKind)
{
    const resource = instruction.operands.find((operand) => operand.typeName === operandTypeName);
    const binding = bindingForOperand(program, resourceKind, resource);
    // A raw or structured buffer has no return type.
    if (!binding || !binding.returnType) return null;
    const mapped = binding.returnType.returnTypeNames.map((type) => ({
        unorm: "float32",
        snorm: "float32",
        float: "float32",
        sint: "int32",
        uint: "uint32"
    })[type] || "unknown");
    const concrete = mapped.filter((type) => type !== "unknown");
    if (!concrete.length) return null;
    return new Set(concrete).size === 1 ? concrete[0] : "bitpattern32";
}

/** The type a rule gives one operand by its position, or null. */
function operandRuleType(rule, operandIndex)
{
    return rule.sourceByOperand ? rule.sourceByOperand[operandIndex] ?? null : null;
}

function sampleResultType(program, instruction)
{
    return bindingResultType(program, instruction, "resource", "sampled-resource");
}

function ruleFor(opcodeName, program, instruction)
{
    if (FLOAT_OPS.has(opcodeName)) return { name: "float-arithmetic", destination: "float32", sources: "float32" };
    if (FLOAT_COMPARE.has(opcodeName)) return { name: "float-comparison-mask", destination: "uint32", sources: "float32" };
    if (INT_OPS.has(opcodeName)) return { name: "signed-integer", destination: "int32", sources: "int32" };
    if (INT_COMPARE.has(opcodeName)) return { name: "signed-comparison-mask", destination: "uint32", sources: "int32" };
    if (UINT_OPS.has(opcodeName)) return { name: "unsigned-integer", destination: "uint32", sources: "uint32" };
    if (UINT_COMPARE.has(opcodeName)) return { name: "unsigned-comparison-mask", destination: "uint32", sources: "uint32" };
    if (BITWISE_OPS.has(opcodeName)) return { name: "bitwise", destination: "uint32", sources: "uint32" };
    if (CONTROL_MASK_OPS.has(opcodeName)) return { name: "control-mask", destination: null, sourceByOperand: { 0: "uint32" }, conditionProjection: "nonzero" };
    if (SAMPLE_OPS.has(opcodeName))
    {
        const sourceByOperand = { 1: "float32" };
        if ([ "sample_b", "sample_c", "sample_c_lz", "sample_l" ].includes(opcodeName)) sourceByOperand[4] = "float32";
        if (opcodeName === "sample_d") Object.assign(sourceByOperand, { 4: "float32", 5: "float32" });
        return { name: "sample-resource", destination: sampleResultType(program, instruction), sourceByOperand };
    }
    if (opcodeName === "gather4")
    {
        return { name: "gather-resource", destination: sampleResultType(program, instruction), sourceByOperand: { 1: "float32" } };
    }
    if (opcodeName === "resinfo")
    {
        return {
            name: "resource-info",
            destination: instruction.resinfoReturnTypeName === "uint" ? "uint32" : "float32"
        };
    }
    if (opcodeName === "f16tof32") return { name: "half-unpack", destination: "float32", sourceByOperand: { 1: "uint32" } };
    if (opcodeName === "f32tof16") return { name: "half-pack", destination: "uint32", sourceByOperand: { 1: "float32" } };
    if (opcodeName === "ld")
    {
        return {
            name: "texture-load",
            destination: sampleResultType(program, instruction),
            sourceByOperand: { 1: "uint32" }
        };
    }
    if (opcodeName === "ld_uav_typed")
    {
        return {
            name: "typed-uav-load",
            destination: bindingResultType(program, instruction, "uav", "storage-resource"),
            sourceByOperand: { 1: "uint32" }
        };
    }
    if (opcodeName === "atomic_iadd")
    {
        return {
            name: "atomic-add",
            destination: null,
            sourceByOperand: { 1: "uint32", 2: "uint32" }
        };
    }
    if (opcodeName === "imm_atomic_iadd")
    {
        // The returned old value and the addend are the UAV's element type
        // (sint for a signed counter such as ParticleCounters).
        const element = bindingResultType(program, instruction, "uav", "storage-resource");
        return {
            name: "atomic-add-returning",
            destination: element,
            sourceByOperand: { 2: "uint32", 3: element }
        };
    }
    if (opcodeName === "store_uav_typed")
    {
        return {
            name: "typed-uav-store",
            destination: null,
            sourceByOperand: {
                1: "uint32",
                2: bindingResultType(program, instruction, "uav", "storage-resource")
            }
        };
    }
    if (opcodeName === "ld_structured")
    {
        return {
            name: "structured-load",
            destination: null,
            sourceByOperand: { 1: "uint32", 2: "uint32" }
        };
    }
    if (opcodeName === "store_structured")
    {
        return {
            name: "structured-store",
            destination: null,
            sourceByOperand: { 1: "uint32", 2: "uint32" }
        };
    }
    // Raw (byte-addressed) group-shared memory: the address is a byte offset,
    // the words are untyped bits, as structured access keeps them.
    if (opcodeName === "ld_raw")
    {
        return {
            name: "raw-load",
            destination: null,
            sourceByOperand: { 1: "uint32" }
        };
    }
    if (opcodeName === "store_raw")
    {
        return {
            name: "raw-store",
            destination: null,
            sourceByOperand: { 1: "uint32" }
        };
    }
    if (opcodeName === "atomic_umin" || opcodeName === "atomic_umax")
    {
        return {
            name: "atomic-unsigned-min-max",
            destination: null,
            sourceByOperand: { 1: "uint32", 2: "uint32" }
        };
    }
    if (opcodeName === "imm_atomic_exch")
    {
        // On group-shared memory, which lowers as u32 words.
        return {
            name: "atomic-exchange-returning",
            destination: "uint32",
            sourceByOperand: { 2: "uint32", 3: "uint32" }
        };
    }
    const conversions = {
        ftoi: [ "int32", "float32" ],
        ftou: [ "uint32", "float32" ],
        itof: [ "float32", "int32" ],
        utof: [ "float32", "uint32" ]
    };
    if (conversions[opcodeName])
    {
        const [ destination, source ] = conversions[opcodeName];
        return { name: "numeric-conversion", destination, sourceByOperand: { 1: source }, conversion: { from: source, to: destination } };
    }
    if (opcodeName === "mov") return { name: "move", destination: null, equalitySources: [ 1 ] };
    if (opcodeName === "movc") return { name: "conditional-move", destination: null, sourceByOperand: { 1: "uint32" }, equalitySources: [ 2, 3 ] };
    return { name: "untyped", destination: null };
}

function nodeKey(ref)
{
    return `${ref.valueId}.${ref.component}`;
}

function valueComponents(value)
{
    return Array.from(value.writeMask || "");
}

function signatureType(program, register, component)
{
    if ([ "output_depth", "output_depth_greater_equal", "output_depth_less_equal" ].includes(register)) return "float32";
    const match = /^(input|output)\[(\d+)/.exec(register);
    if (!match) return null;
    const elements = program.signatures[match[1]];
    const componentBit = 1 << COMPONENT_INDEX.get(component);
    const element = elements.find((entry) => entry.registerIndex === Number(match[2]) && (entry.mask & componentBit));
    return element && SCALAR_TYPES.includes(element.componentTypeName) ? element.componentTypeName : null;
}

function correspondingRef(refs, index)
{
    if (!refs.length) return null;
    return refs.length === 1 ? refs[0] : refs[index % refs.length];
}

/**
 * Infers component storage types from opcode domains, signatures, moves, and
 * SSA merges. Conflicting typeless-register uses become `bitpattern32` and
 * receive explicit per-use reinterpret records.
 *
 * @param {object} program Mutable shader IR under construction.
 * @returns {object} The same program.
 */
export function inferValueTypes(program)
{
    const parent = new Map();
    const constraints = new Map();

    const ensure = (ref) =>
    {
        const key = nodeKey(ref);
        if (!parent.has(key))
        {
            parent.set(key, key);
            constraints.set(key, new Set());
        }
        return key;
    };
    const find = (key) =>
    {
        let current = key;
        while (parent.get(current) !== current) current = parent.get(current);
        while (parent.get(key) !== key)
        {
            const next = parent.get(key);
            parent.set(key, current);
            key = next;
        }
        return current;
    };
    const union = (leftRef, rightRef) =>
    {
        const left = find(ensure(leftRef));
        const right = find(ensure(rightRef));
        if (left === right) return;
        const [ root, child ] = compareUtf8(left, right) <= 0 ? [ left, right ] : [ right, left ];
        parent.set(child, root);
        for (const type of constraints.get(child)) constraints.get(root).add(type);
    };
    const constrain = (ref, type) =>
    {
        if (!type) return;
        constraints.get(find(ensure(ref))).add(type);
    };

    for (const value of program.values)
    {
        for (const component of valueComponents(value)) ensure({ valueId: value.id, component });
        if (value.origin === "control-flow-merge")
        {
            const mergeRef = { valueId: value.id, component: value.writeMask };
            for (const incoming of value.incoming) union(mergeRef, incoming);
        }
    }

    for (const instruction of program.instructions)
    {
        const rule = ruleFor(instruction.opcodeName, program, instruction);
        const writes = instruction.dataflow.writes;
        for (const sourceOperandIndex of rule.equalitySources || [])
        {
            const read = instruction.dataflow.reads.find((entry) => entry.operandIndex === sourceOperandIndex && entry.kind === "register-read");
            if (!read) continue;
            for (const write of writes)
            {
                Array.from(write.mask).forEach((component, index) =>
                {
                    const sourceRef = correspondingRef(read.refs, index);
                    if (sourceRef) union({ valueId: write.valueId, component }, sourceRef);
                });
            }
        }
    }

    for (const value of program.values)
    {
        for (const component of valueComponents(value))
        {
            const type = signatureType(program, value.register, component);
            if (type) constrain({ valueId: value.id, component }, type);
        }
    }
    for (const instruction of program.instructions)
    {
        const rule = ruleFor(instruction.opcodeName, program, instruction);
        if (rule.destination)
        {
            for (const write of instruction.dataflow.writes)
            {
                for (const component of write.mask) constrain({ valueId: write.valueId, component }, rule.destination);
            }
        }
        for (const read of instruction.dataflow.reads)
        {
            // A slot-select read is typed by its slots' writes; its lowering
            // reinterprets each slot to the operand's expected type.
            if (read.kind !== "register-read") continue;
            const expected = operandRuleType(rule, read.operandIndex) ?? rule.sources ?? null;
            for (const ref of read.refs) constrain(ref, expected);
        }
    }

    // A live value (read by an instruction or feeding a phi) whose type is
    // otherwise unconstrained — e.g. an immediate `0` that only ever flows
    // through moves and never reaches a typed use — defaults to raw bitpattern32
    // bits so it can be emitted. This covers EVERY lane of a live value, not
    // just the read lane: an emitted multi-lane value needs a type for its dead
    // lanes too (the vector constructor references all of them). Because moves
    // union source and destination, the default propagates consistently across
    // the whole move chain and any phi it feeds. Genuinely dead writes are never
    // read, keep no constraint (stay `unknown`), and are dropped by the lowerers.
    const liveValueIds = new Set();
    for (const instruction of program.instructions)
    {
        for (const read of instruction.dataflow.reads)
        {
            if (read.kind === "index-read") continue;
            for (const ref of read.refs) liveValueIds.add(ref.valueId);
        }
    }
    for (const value of program.values)
    {
        for (const incoming of value.incoming || []) liveValueIds.add(incoming.valueId);
    }
    for (const value of program.values)
    {
        if (!liveValueIds.has(value.id)) continue;
        for (const component of valueComponents(value))
        {
            const ref = { valueId: value.id, component };
            if (!constraints.get(find(ensure(ref))).size) constrain(ref, "bitpattern32");
        }
    }

    const typeForRef = (ref) =>
    {
        const types = Array.from(constraints.get(find(ensure(ref))));
        if (types.length === 0) return "unknown";
        return types.length === 1 ? types[0] : "bitpattern32";
    };

    for (const value of program.values)
    {
        value.componentTypes = {};
        for (const component of valueComponents(value))
        {
            value.componentTypes[component] = typeForRef({ valueId: value.id, component });
        }
    }

    for (const instruction of program.instructions)
    {
        const rule = ruleFor(instruction.opcodeName, program, instruction);
        const writes = instruction.dataflow.writes;
        const destinationTypes = writes.flatMap((write) => Array.from(write.mask)
            .map((component) => program.values.find((value) => value.id === write.valueId).componentTypes[component]))
            .filter(Boolean);
        const moveType = destinationTypes.length && new Set(destinationTypes).size === 1 ? destinationTypes[0] : null;
        const operandTypes = instruction.operands.map((operand, operandIndex) =>
        {
            let expectedType = operandRuleType(rule, operandIndex);
            if (!expectedType && rule.sources && operandIndex > 0) expectedType = rule.sources;
            if (!expectedType && (rule.equalitySources || []).includes(operandIndex)) expectedType = moveType;
            if (instruction.dataflow.writes.some((write) => write.operandIndex === operandIndex)) expectedType = rule.destination ?? moveType;
            return {
                operandIndex,
                role: instruction.dataflow.writes.some((write) => write.operandIndex === operandIndex) ? "destination" : "source",
                expectedType: expectedType || "unknown",
                modifier: operand.modifierName || "none",
                minPrecision: operand.minPrecisionName || "default",
                immediate: operand.typeName === "immediate32"
                    ? operand.immediateValues.map((value, component) => ({ component: COMPONENTS[component], uint32: value.uint32, float32: value.float32 }))
                    : null
            };
        });
        const bitcasts = [];
        for (const read of instruction.dataflow.reads)
        {
            if (read.kind !== "register-read") continue;
            let expected = operandRuleType(rule, read.operandIndex) ?? rule.sources ?? null;
            if (!expected && (rule.equalitySources || []).includes(read.operandIndex)) expected = moveType;
            if (!expected || expected === "unknown") continue;
            read.refs.forEach((ref, componentIndex) =>
            {
                const storage = typeForRef(ref);
                if (storage !== expected && storage !== "unknown")
                {
                    bitcasts.push({ kind: "read-bitcast", operandIndex: read.operandIndex, componentIndex, valueId: ref.valueId, component: ref.component, from: storage, to: expected });
                }
            });
        }
        for (const write of writes)
        {
            if (!rule.destination) continue;
            Array.from(write.mask).forEach((component) =>
            {
                const storage = typeForRef({ valueId: write.valueId, component });
                if (storage !== rule.destination && storage !== "unknown")
                {
                    bitcasts.push({ kind: "result-bitcast", operandIndex: write.operandIndex, valueId: write.valueId, component, from: rule.destination, to: storage });
                }
            });
        }
        for (const operand of operandTypes)
        {
            if (!operand.immediate || ![ "float32", "int32" ].includes(operand.expectedType)) continue;
            for (const immediate of operand.immediate)
            {
                bitcasts.push({ kind: "immediate-bitcast", operandIndex: operand.operandIndex, component: immediate.component, from: "uint32", to: operand.expectedType, uint32: immediate.uint32 });
            }
        }
        instruction.typeInfo = {
            kind: "instruction-types",
            rule: rule.name,
            resultType: rule.destination ?? moveType ?? "unknown",
            conversion: rule.conversion || null,
            conditionProjection: rule.conditionProjection || null,
            operandTypes,
            bitcasts
        };
    }

    program.typeSystem = {
        kind: "scalar-type-system",
        scalarTypes: SCALAR_TYPES.slice(),
        comparisonResult: "uint32-mask",
        conditionProjection: "nonzero",
        registerStorage: "component-granular"
    };
    return program;
}
