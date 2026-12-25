const DOT_LANES = {
    dp2: [ "x", "y" ],
    dp3: [ "x", "y", "z" ],
    dp4: [ "x", "y", "z", "w" ]
};

const XY = [ "x", "y" ];
const XYZ = [ "x", "y", "z" ];

/**
 * The interface register a program-input value reads.
 *
 * @param {object} value Register value.
 * @returns {number|null} The register, or null for a builtin input.
 */
export function inputRegisterIndex(value)
{
    const match = /^input\[(\d+)\]$/.exec(value.register);
    return match ? Number(match[1]) : null;
}

/**
 * The dword of a scalar immediate operand.
 *
 * @param {object} operand Instruction operand.
 * @returns {number|null} The value, or null for any other operand.
 */
export function scalarImmediate(operand)
{
    return operand.typeName === "immediate32" && operand.immediateValues.length === 1
        ? operand.immediateValues[0].uint32
        : null;
}

/**
 * Finds the binding a resource or UAV operand addresses: by range id in shader
 * model 5.1, by register before it.
 *
 * @param {object} program Shader IR.
 * @param {string} resourceKind "sampled-resource" or "storage-resource".
 * @param {object} operand Resource operand.
 * @returns {object|undefined} The binding, or undefined when none is declared.
 */
export function bindingForOperand(program, resourceKind, operand)
{
    const reference = operand.resourceReference;
    const ranged = !!reference && reference.rangeId !== null;
    return program.bindings.find((entry) => entry.resourceKind === resourceKind
        && (ranged ? entry.range.rangeId === reference.rangeId : entry.registerIndex === operand.registerIndex));
}

function sampledResourceDimension(instruction, program)
{
    const binding = bindingForOperand(program, "sampled-resource", instruction.operands[2]);
    return binding ? binding.resourceDimension : null;
}

function sampleCoordinateLanes(instruction, program)
{
    return [ "texturecube", "texture3d", "texture2darray" ]
        .includes(sampledResourceDimension(instruction, program))
        ? XYZ
        : XY;
}

function sampleGradientLanes(instruction, program)
{
    return [ "texturecube", "texture3d" ].includes(sampledResourceDimension(instruction, program))
        ? XYZ
        : XY;
}

/**
 * A typed UAV store's address lanes follow the UAV's dimension: one for a
 * buffer, x/y for a 2D texture, x/y and the layer (or depth) for an array or
 * volume.
 */
function storeAddressLanes(instruction, program, uavOperandIndex = 0)
{
    const binding = bindingForOperand(program, "storage-resource", instruction.operands[uavOperandIndex]);
    const dimension = binding ? binding.resourceDimension : null;
    if (dimension === "texture2d") return XY;
    if (dimension === "texture2darray" || dimension === "texture3d") return XYZ;
    return [ "x" ];
}

/**
 * Whether an operand names group-shared memory declared structured.
 *
 * @param {object} operand Instruction operand.
 * @param {object} program Shader IR.
 * @returns {boolean} Whether it is a structured group-shared register.
 */
function isStructuredGroupShared(operand, program)
{
    return operand.typeName === "thread_group_shared_memory"
        && program.declarations.some((entry) => entry.opcodeName === "dcl_thread_group_shared_memory_structured"
            && entry.data.registerIndex === operand.registerIndex);
}

function loadAddressLanes(instruction, program)
{
    const dimension = sampledResourceDimension(instruction, program);
    if (dimension === "buffer") return [ "x" ];
    if (dimension === "texture2d") return [ "x", "y", "w" ];
    if (dimension === "texture2darray" || dimension === "texture3d") return [ "x", "y", "z", "w" ];
    return null;
}

/**
 * Returns intrinsic source-lane positions for instructions whose inputs are
 * independent of the destination write mask.
 *
 * @param {object} instruction Decoded/IR instruction.
 * @param {number} operandIndex Operand index within the instruction.
 * @param {object} program Shader IR, used to resolve a resource's dimension.
 * @returns {Array<string>|null} Fixed x/y/z/w positions, when applicable.
 */
export function fixedSourceLanes(instruction, operandIndex, program)
{
    const dot = DOT_LANES[instruction.opcodeName];
    if (dot && operandIndex > 0) return dot;
    if (instruction.opcodeName === "ld" && operandIndex === 1) return loadAddressLanes(instruction, program);
    if (instruction.opcodeName === "store_uav_typed" && operandIndex === 1) return storeAddressLanes(instruction, program);
    // A typed UAV load addresses the same texel lanes as a store to it.
    if (instruction.opcodeName === "ld_uav_typed" && operandIndex === 1) return storeAddressLanes(instruction, program, 2);
    if (instruction.opcodeName === "ld_structured" && operandIndex === 1) return [ "x" ];
    // A structured group-shared atomic addresses its word by structure index and byte offset, the address's x and y.
    if (operandIndex === 1 && instruction.opcodeName.startsWith("atomic_") && isStructuredGroupShared(instruction.operands[0], program)) return XY;
    if (instruction.opcodeName === "store_structured")
    {
        if ([ 1, 2 ].includes(operandIndex)) return [ "x" ];
        if (operandIndex === 3)
        {
            const mask = Array.from(instruction.operands[0].mask || "");
            return mask.length ? mask : null;
        }
    }
    if ([ "sample", "sample_b", "sample_c", "sample_c_lz", "sample_d", "sample_l", "gather4" ]
        .includes(instruction.opcodeName))
    {
        if (operandIndex === 1) return sampleCoordinateLanes(instruction, program);
        if (instruction.opcodeName === "sample_d" && [ 4, 5 ].includes(operandIndex))
        {
            return sampleGradientLanes(instruction, program);
        }
        if ([ "sample_b", "sample_c", "sample_c_lz", "sample_l" ].includes(instruction.opcodeName) && operandIndex === 4) return [ "x" ];
    }
    return null;
}
