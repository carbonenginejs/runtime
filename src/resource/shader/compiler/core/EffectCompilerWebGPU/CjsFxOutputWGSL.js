// Not in Carbon: the WGSL printer of the WebGPU target, modelled on
// OutputHLSL.cpp's MSL printer (operator<<( CodeStream&, const MSL& ),
// O:1306 onward) and run on the same tree: after the target-independent
// passes of EffectCompilerMetal.cpp and PatchShader's entry wrapper.
//
// Where the MSL printer leans on C++ (implicit conversions, references,
// overloads, the MSL_INCLUDE prelude), WGSL has none of them, so this printer
// makes each explicit:
// - every implicit HLSL conversion is written out from the expression types
//   the parser recorded (Type.getCommonType rules), including scalar-to-
//   vector splats, vector truncation and conversions to and from bool;
// - an assignment to a multi-component swizzle is split per component;
// - `out`/`inout` parameters are `ptr<function, T>`;
// - intrinsics map to WGSL builtins, or to generated helper functions.
//
// Resources are module-scope bindings: the
// constant-buffer, storage-buffer and workgroup parameters Carbon threads
// through functions for Metal are left out of signatures and calls, and
// textures and samplers stay parameters, which WGSL allows. A constant
// buffer is `array<vec4<f32>, N>` (runtime contract), and a member read is a
// read of its HLSL-packed registers (CjsFxHlslPacking.js).

import { HLSLParserTokens } from "../hlslParserTokens.js";
import { Type } from "../Type.js";
import { CjsFxWgslTypes } from "./CjsFxWgslTypes.js";
import { CjsFxHlslPacking } from "./CjsFxHlslPacking.js";
import { MetalSystemSemanticsType } from "../EffectCompilerMetal/MetalSystemSemanticsType.js";
import { ASTNode } from "../ASTNode/ASTNode.js";
import { Symbol } from "../SymbolTable/Symbol.js";
import { CARBON_BACKEND_COVERAGE_DISCARD_OVERRIDE, coverageDiscardStatement } from "../../../../format/carbonEffect/carbonEffectBackendBlock.js";

/** @import { ParserState } from "../ParserState/ParserState.js" */

/**
 * A vector component passed to an `out` or `inout` parameter, copied
 * through a temporary.
 *
 * @typedef {object} ComponentCopy
 * @property {ASTNode} argument The argument.
 * @property {ASTNode} param The `NT_FUNCTION_PARAMETER` it is passed to.
 */

const T = HLSLParserTokens;
const N = ASTNode.ASTNodeType;

/** HLSL binary operators WGSL spells the same. */
export const BINARY = new Map([
    [T.OP_PLUS, "+"], [T.OP_DASH, "-"], [T.OP_STAR, "*"], [T.OP_SLASH, "/"], [T.OP_PERCENT, "%"],
    [T.OP_LESS, "<"], [T.OP_MORE, ">"], [T.OP_LE_OP, "<="], [T.OP_GE_OP, ">="], [T.OP_EQ_OP, "=="], [T.OP_NE_OP, "!="],
    [T.OP_AMPERSAND, "&"], [T.OP_VERTICAL_BAR, "|"], [T.OP_CARET, "^"], [T.OP_LEFT_OP, "<<"], [T.OP_RIGHT_OP, ">>"],
    [T.OP_AND_OP, "&&"], [T.OP_OR_OP, "||"]
]);

/** HLSL assignment operators and the binary operator each applies. */
export const ASSIGNMENT = new Map([
    [T.OP_EQUAL, ""], [T.OP_ADD_ASSIGN, "+"], [T.OP_SUB_ASSIGN, "-"], [T.OP_MUL_ASSIGN, "*"], [T.OP_DIV_ASSIGN, "/"],
    [T.OP_MOD_ASSIGN, "%"], [T.OP_AND_ASSIGN, "&"], [T.OP_OR_ASSIGN, "|"], [T.OP_XOR_ASSIGN, "^"],
    [T.OP_LEFT_ASSIGN, "<<"], [T.OP_RIGHT_ASSIGN, ">>"]
]);

export const COMPARISONS = new Set([T.OP_LESS, T.OP_MORE, T.OP_LE_OP, T.OP_GE_OP, T.OP_EQ_OP, T.OP_NE_OP]);

/**
 * HLSL intrinsics WGSL has under the same or another name, with the same
 * arguments.
 */
const INTRINSICS = new Map([
    ["abs", "abs"], ["asin", "asin"], ["atan", "atan"], ["atan2", "atan2"], ["ceil", "ceil"],
    ["clamp", "clamp"], ["cos", "cos"], ["cosh", "cosh"], ["cross", "cross"], ["ddx", "dpdx"], ["ddy", "dpdy"],
    ["ddx_coarse", "dpdxCoarse"], ["ddy_coarse", "dpdyCoarse"], ["ddx_fine", "dpdxFine"], ["ddy_fine", "dpdyFine"],
    ["degrees", "degrees"], ["determinant", "determinant"], ["distance", "distance"], ["dot", "dot"], ["exp", "exp"],
    ["exp2", "exp2"], ["faceforward", "faceForward"], ["floor", "floor"], ["frac", "fract"], ["fwidth", "fwidth"],
    ["ldexp", "ldexp"], ["length", "length"], ["lerp", "mix"], ["log", "log"], ["log2", "log2"], ["max", "max"],
    ["min", "min"], ["normalize", "normalize"], ["pow", "pow"], ["radians", "radians"], ["reflect", "reflect"],
    ["refract", "refract"], ["round", "round"], ["rsqrt", "inverseSqrt"], ["saturate", "saturate"], ["sign", "sign"],
    ["sin", "sin"], ["sinh", "sinh"], ["sqrt", "sqrt"], ["step", "step"], ["tan", "tan"],
    ["tanh", "tanh"], ["transpose", "transpose"], ["trunc", "trunc"], ["countbits", "countOneBits"],
    ["reversebits", "reverseBits"], ["firstbithigh", "firstLeadingBit"], ["firstbitlow", "firstTrailingBit"]
]);

/**
 * The WGSL text of one stage: its module-scope bindings, the structs and
 * functions its entry reaches, and the entry point `main`.
 */
export class CjsFxOutputWGSL
{
    /** Stable name independent of minification; no registry is required. */
    static className = "CjsFxOutputWGSL";

    /** The parse. @type {ParserState|null} */
    _state = null;

    /** The stage kind. @type {"vertex"|"fragment"|"compute"|null} */
    _stage = null;

    /** PatchShader's wrapper, printed as `main`. @type {ASTNode|null} */
    _entry = null;

    /** Allocates a pass-level binding. @type {Function|null} */
    _bind = null;

    /** The pass-level `@location` of a varying semantic. @type {Function|null} */
    _location = null;

    /** The struct symbols laid out over used members only. @type {Set<object>|null} */
    _globalsStructs = null;

    /** Constant buffers by struct symbol. @type {Map<object, { name: string, layout: { size: number, members: Map } }>} */
    _cbuffers = new Map();

    /** Generated helper functions by name. @type {Map<string, string>} */
    _helpers = new Map();

    /** Compute entry dimensions from numthreads. @type {number[]|null} */
    _threadGroupSize = null;

    /**
     * The name of the entry's output member that is target 0, a `vec4<f32>`, which the coverage-discard override
     * tests; null when the stage has none. @type {string|null}
     */
    _coverageTarget = null;

    /** Whether the statements being printed are the entry's, whose returns test coverage. @type {boolean} */
    _inEntry = false;

    /** Const symbols being expanded in a texture offset, or null outside it. @type {Set<object>|null} */
    _constantOffset = null;

    /** Whether emitted calls use screen-space derivatives, including implicit texture LOD. @type {boolean} */
    _usesDerivatives = false;

    /** Counter for temporaries. */
    _temps = 0;

    /** Indices printed as the temporary _targetOnce evaluated them into, by node. @type {Map<object, string>} */
    _evaluated = new Map();

    /** Vector components passed to out/inout parameters: the argument to the temporary it is copied through. @type {Map<ASTNode, string>} */
    _copied = new Map();

    /** The parameters this printer leaves out, as module-scope bindings stand for them. @type {Set<object>} */
    _moduleScopeParams = new Set();

    /** `out` and `inout` parameters, read through their pointer. @type {Set<object>} */
    _pointerParams = new Set();

    /** The return type of the function being printed, or null outside one. @type {Type|null} */
    _returnType = null;

    /** The WGSL names of the stage's used overloads, by function symbol; set by Write. @type {Map<object, string>} */
    _overloadNames = new Map();

    /**
     * @param {object} options The stage.
     * @param {ParserState} options.state The parse, after the WebGPU passes; used symbols are marked for this stage.
     * @param {"vertex"|"fragment"|"compute"} options.stage The stage kind.
     * @param {ASTNode} options.entry The `NT_FUNCTION_DEFINITION` PatchShader made.
     * @param {(resource: { symbol: object, kind: string, registerIndex: number, type: string, name: string, structureStride: number|null }) => number} options.bind
     *   Allocates the pass-level binding for a resource of this stage and returns its number.
     * @param {(semantic: string) => number} options.location The pass-level `@location` of a varying semantic.
     * @param {number[]|null} [options.threadGroupSize] Compute entry dimensions from numthreads.
     * @param {Set<object>} [options.globalsStructs] The struct symbols laid out over used members only (`GlobalsData`, `UITransforms`).
     */
    constructor({ state, stage, entry, bind, location, threadGroupSize = null, globalsStructs = new Set() })
    {
        this._state = state;

        this._stage = stage;

        this._threadGroupSize = threadGroupSize;

        this._entry = entry;

        this._bind = bind;

        this._location = location;

        this._globalsStructs = globalsStructs;
    }

    /**
     * Prints the stage.
     *
     * @returns {string} The WGSL module.
     */
    Write()
    {
        this._overloadNames = OverloadedFunctionNames(this._state.GetTree(), this._entry);
        const bindings = this._writeBindings();
        const body = [];
        const root = this._state.GetTree();
        for (const node of root.GetChildren())
        {
            if (node === null)
            {
                continue;
            }
            switch (node.GetNodeType())
            {
                case N.NT_STRUCT:
                    body.push(this._writeStruct(node));
                    break;
                case N.NT_VAR_DECLARATION_LIST:
                    body.push(this._writeModuleDeclarations(node));
                    break;
                case N.NT_FUNCTION_DEFINITION:
                    body.push(node === this._entry ? this._writeEntry(node) : this._writeFunction(node));
                    break;
                default:
                    break;
            }
        }
        // @adapted WGSL rejects derivative calls it cannot prove uniform; HLSL permits them.
        // A fragment stage that uses derivatives or implicit-LOD samples turns the
        // derivative_uniformity diagnostic off, so they stay where the HLSL has them;
        // a diverging quad can still give indeterminate derivatives.
        const diagnostics = this._stage === "fragment" && this._usesDerivatives
            ? ["diagnostic(off, derivative_uniformity);"] : [];
        return [...diagnostics, ...bindings, ...this._helpers.values(), ...body].filter(text => text !== "").join("\n") + "\n";
    }

    // ---------------------------------------------------------------------
    // Module scope
    // ---------------------------------------------------------------------

    /**
     * The module-scope bindings of the resources the entry receives, from the
     * wrapper's registered parameters.
     *
     * @returns {string[]} The declarations.
     */
    _writeBindings()
    {
        const lines = [];
        const header = this._entry.GetChild(0);
        for (const param of header.GetChildren())
        {
            const symbol = param.GetSymbol();
            const reg = registerOf(symbol);
            if (reg === null)
            {
                continue;
            }
            const type = symbol.type;
            switch (reg.registerType)
            {
                case "c":
                {
                    const layout = this._layoutOf(type.symbol);
                    const name = `cb${reg.registerNumber}`;
                    const registers = Math.max(1, Math.ceil(layout.size / CjsFxHlslPacking.registerBytes));
                    const wgsl = `array<vec4<f32>, ${registers}>`;
                    const binding = this._bind({ symbol, kind: "uniform-buffer", registerIndex: reg.registerNumber, type: wgsl, name, structureStride: null });
                    this._cbuffers.set(type.symbol, { name, layout });
                    this._moduleScopeParams.add(symbol);
                    lines.push(`@group(0) @binding(${binding}) var<uniform> ${name} : ${wgsl};`);
                    break;
                }
                case "t":
                {
                    const name = this._nameOf(symbol);
                    const wgsl = CjsFxWgslTypes.wgslType(type, s => this._nameOf(s));
                    if (!type.IsTexture())
                    {
                        // An SRV buffer with an HLSL `register(tN)`; the block's
                        // sampled-resource with a non-texture type is a
                        // read-only storage buffer.
                        const binding = this._bind({ symbol, kind: "sampled-resource", registerIndex: reg.registerNumber, type: wgsl, name, structureStride: structuredStride(type) });
                        this._moduleScopeParams.add(symbol);
                        lines.push(`@group(0) @binding(${binding}) var<storage, read> ${name} : ${wgsl};`);
                        break;
                    }
                    const binding = this._bind({ symbol, kind: "sampled-resource", registerIndex: reg.registerNumber, type: wgsl, name, structureStride: null });
                    lines.push(`@group(0) @binding(${binding}) var ${name} : ${wgsl};`);
                    break;
                }
                case "s":
                {
                    const name = this._nameOf(symbol);
                    const wgsl = CjsFxWgslTypes.wgslType(type, s => this._nameOf(s));
                    const binding = this._bind({ symbol, kind: "sampler", registerIndex: reg.registerNumber, type: wgsl, name, structureStride: null });
                    lines.push(`@group(0) @binding(${binding}) var ${name} : ${wgsl};`);
                    break;
                }
                case "b":
                {
                    // Metal's SRV buffer register: a read-only structured buffer.
                    const name = this._nameOf(symbol);
                    const wgsl = CjsFxWgslTypes.wgslType(type, s => this._nameOf(s));
                    const binding = this._bind({ symbol, kind: "sampled-resource", registerIndex: reg.registerNumber, type: wgsl, name, structureStride: structuredStride(type) });
                    this._moduleScopeParams.add(symbol);
                    lines.push(`@group(0) @binding(${binding}) var<storage, read> ${name} : ${wgsl};`);
                    break;
                }
                case "u":
                {
                    // A UAV: the RWStructuredBuffer or RWBuffer Metal's register pass
                    // gives one (EffectCompilerMetal.cpp:2155-2157), or one with an
                    // HLSL `register(uN)`; a read-write storage buffer.
                    const name = this._nameOf(symbol);
                    if (type.builtInType !== T.OP_RWSTRUCTUREDBUFFER && type.builtInType !== T.OP_RWBUFFER)
                    {
                        throw new Error(`CjsFxOutputWGSL: ${symbol.name.ToString()} is a ${type.ToString()}; the read-write bindings are RWStructuredBuffer and RWBuffer`);
                    }
                    const wgsl = CjsFxWgslTypes.wgslType(type, s => this._nameOf(s));
                    const binding = this._bind({ symbol, kind: "storage-resource", registerIndex: reg.registerNumber, type: wgsl, name, structureStride: structuredStride(type) });
                    this._moduleScopeParams.add(symbol);
                    lines.push(`@group(0) @binding(${binding}) var<storage, read_write> ${name} : ${wgsl};`);
                    break;
                }
                case "i":
                case "v":
                    break;
                default:
                    throw new Error(`CjsFxOutputWGSL: ${symbol.name.ToString()} has a register WGSL does not bind yet (${reg.registerType})`);
            }
        }
        return lines;
    }

    /**
     * The constant-buffer layout of a struct: every member for a declared
     * constant buffer, only the used members for the synthesised globals,
     * which is how the stage's constants are recorded.
     *
     * @param {object} structSymbol The struct's symbol.
     * @returns {{ size: number, members: Map<object, { offset: number, type: Type }> }} The layout.
     */
    _layoutOf(structSymbol)
    {
        return this._globalsStructs.has(structSymbol) ? CjsFxHlslPacking.usedMembersLayout(structSymbol) : CjsFxHlslPacking.structLayout(structSymbol);
    }

    /**
     * A struct definition, unless unused or only a constant buffer's layout.
     *
     * @param {ASTNode} node The `NT_STRUCT`.
     * @returns {string} The definition, or "".
     */
    _writeStruct(node)
    {
        const symbol = node.GetSymbol();
        if (!symbol.used || this._cbuffers.has(symbol) || this._globalsStructs.has(symbol))
        {
            return "";
        }
        const isOutput = this._entry.GetChild(0).GetSymbol().type.symbol === symbol;
        const members = [];
        for (const memberNode of node.GetChildren())
        {
            for (const nameNode of memberNode.GetChildren())
            {
                const member = nameNode.GetSymbol();
                const attributes = this._ioAttributes(member, isOutput);
                members.push(`    ${attributes}${this._nameOf(member)} : ${CjsFxWgslTypes.wgslType(member.type, s => this._nameOf(s))},`);
            }
        }
        const struct = `struct ${this._nameOf(symbol)}\n{\n${members.join("\n")}\n};\n`;
        if (!isOutput || this._stage !== "fragment") return struct;

        // Not Carbon: the coverage-discard override (CARBON_BACKEND_COVERAGE_DISCARD_OVERRIDE), declared as the DXBC
        // emitter declares it, on a pixel shader whose target 0 is a float4, off by default; the depth-of-field layer
        // pass sets it so a transparent or additive material writes depth only where it is visible.
        this._coverageTarget = this._targetZero(node);
        return this._coverageTarget === null ? struct : `${struct}\noverride ${CARBON_BACKEND_COVERAGE_DISCARD_OVERRIDE} : u32 = 0u;\n`;
    }

    /**
     * The name of an output struct's target 0 member, when it is a `vec4<f32>`.
     *
     * @param {ASTNode} node The entry's output struct.
     * @returns {string|null} The member's name, or null.
     */
    _targetZero(node)
    {
        for (const memberNode of node.GetChildren())
        {
            for (const nameNode of memberNode.GetChildren())
            {
                const member = nameNode.GetSymbol();
                const reg = registerOf(member);
                if (reg !== null && reg.registerType === "v" && reg.registerNumber === MetalSystemSemanticsType.Enum.color_0
                    && CjsFxWgslTypes.wgslType(member.type, s => this._nameOf(s)) === "vec4<f32>")
                {
                    return this._nameOf(member);
                }
            }
        }
        return null;
    }

    /**
     * The `@location`/`@builtin` attributes of a stage input or output
     * member, from the register PrepareVertexFunction or
     * PrepareFragmentFunction gave it.
     *
     * @param {object} member The member's symbol.
     * @param {boolean} isOutput Whether the struct is the entry's result.
     * @returns {string} The attributes with a trailing space, or "".
     */
    _ioAttributes(member, isOutput)
    {
        const reg = registerOf(member);
        if (reg === null)
        {
            return "";
        }
        switch (reg.registerType)
        {
            case "a":
                return `@location(${reg.registerNumber}) `;
            case "x":
            {
                if (this._stage === "fragment" && isOutput)
                {
                    break;
                }
                // These are inter-stage varyings, not vertex attributes or
                // builtins. HLSL's `linear` is perspective (WGSL's default).
                const interpolation = member.interpolationModifier === T.OP_NOPERSPECTIVE ? "@interpolate(linear) "
                    : member.interpolationModifier === T.OP_NOINTERPOLATION ? "@interpolate(flat) " : "";
                return `@location(${this._location(member.semantic.ToString().toUpperCase())}) ${interpolation}`;
            }
            case "v":
                return `${systemAttribute(reg.registerNumber)} `;
            default:
                break;
        }
        throw new Error(`CjsFxOutputWGSL: stage member ${member.name.ToString()} has register ${reg.registerType}`);
    }

    /**
     * Module-scope declarations: constants and private variables. Resource and
     * constant-buffer globals were moved by CollectGlobals.
     *
     * @param {ASTNode} node The `NT_VAR_DECLARATION_LIST`.
     * @returns {string} The declarations, or "".
     */
    _writeModuleDeclarations(node)
    {
        const lines = [];
        for (const nameNode of node.GetChildren())
        {
            const symbol = nameNode.GetSymbol();
            if (!symbol || !symbol.used)
            {
                continue;
            }
            const type = CjsFxWgslTypes.wgslType(symbol.type, s => this._nameOf(s));
            const init = nameNode.GetChildOrNull(1);
            if (symbol.addressSpace === Symbol.AddressSpace.Constant && init)
            {
                lines.push(`const ${this._nameOf(symbol)} : ${type} = ${this._initializer(init, symbol.type)};`);
            }
            else
            {
                lines.push(`var<private> ${this._nameOf(symbol)} : ${type}${init ? ` = ${this._initializer(init, symbol.type)}` : ""};`);
            }
        }
        return lines.join("\n");
    }

    // ---------------------------------------------------------------------
    // Functions
    // ---------------------------------------------------------------------

    /**
     * A user function, unless unused.
     *
     * @param {ASTNode} node The `NT_FUNCTION_DEFINITION`.
     * @returns {string} The function, or "".
     */
    _writeFunction(node)
    {
        const header = node.GetChild(0);
        const symbol = header.GetSymbol();
        if (!symbol.used)
        {
            return "";
        }
        const params = [];
        const copies = [];
        const assigned = assignedSymbols(node.GetChild(1), new Set());
        for (const param of header.GetChildren())
        {
            const p = param.GetSymbol();
            if (this._isModuleScope(p))
            {
                continue;
            }
            const type = CjsFxWgslTypes.wgslType(p.type, s => this._nameOf(s));
            if (isReferenceParam(param))
            {
                this._pointerParams.add(p);
                params.push(`${this._nameOf(p)} : ptr<function, ${type}>`);
                continue;
            }
            params.push(`${this._copiedParam(p, type, assigned, copies)} : ${type}`);
        }
        const returnType = header.GetType();
        const result = returnType.builtInType === T.OP_VOID ? "" : ` -> ${CjsFxWgslTypes.wgslType(returnType, s => this._nameOf(s))}`;
        this._returnType = returnType;
        const body = withLeadingLines(this._block(node.GetChild(1), 1), copies);
        return `fn ${this._nameOf(symbol)}(${params.join(", ")})${result}\n${body}\n`;
    }

    /**
     * The entry point, PatchShader's wrapper, as `fn main`.
     *
     * @param {ASTNode} node The wrapper's `NT_FUNCTION_DEFINITION`.
     * @returns {string} The entry point.
     */
    _writeEntry(node)
    {
        const header = node.GetChild(0);
        const params = [];
        const zeros = [];
        const assigned = assignedSymbols(node.GetChild(1), new Set());
        for (const param of header.GetChildren())
        {
            const p = param.GetSymbol();
            const reg = registerOf(p);
            if (reg !== null && reg.registerType === "v")
            {
                if (reg.registerNumber === BASE_VERTEX || reg.registerNumber === BASE_INSTANCE)
                {
                    // Divergence: WebGPU has no
                    // base vertex or instance builtin, so Carbon's subtraction
                    // (EffectCompilerMetal.cpp PatchShader) subtracts zero and
                    // SV_VertexID/SV_InstanceID include the draw's base.
                    zeros.push(`    let ${this._nameOf(p)} : ${CjsFxWgslTypes.wgslType(p.type, s => this._nameOf(s))} = 0u;`);
                    continue;
                }
                const type = CjsFxWgslTypes.wgslType(p.type, s => this._nameOf(s));
                params.push(`${systemAttribute(reg.registerNumber)} ${this._copiedParam(p, type, assigned, zeros)} : ${type}`);
                continue;
            }
            if (reg !== null && reg.registerType !== "i")
            {
                // Resources and constant buffers are module-scope bindings.
                this._moduleScopeParams.add(p);
                continue;
            }
            const type = CjsFxWgslTypes.wgslType(p.type, s => this._nameOf(s));
            params.push(`${this._copiedParam(p, type, assigned, zeros)} : ${type}`);
        }
        const returnType = header.GetType();
        let result = "";
        if (returnType.builtInType !== T.OP_VOID)
        {
            result = ` -> ${CjsFxWgslTypes.wgslType(returnType, s => this._nameOf(s))}`;
        }
        this._returnType = returnType;
        let attribute = this._stage === "vertex" ? "@vertex" : this._stage === "fragment" ? "@fragment" : "@compute";
        if (this._stage === "compute")
        {
            if (this._threadGroupSize === null || this._threadGroupSize.length !== 3 || this._threadGroupSize.some(size => !Number.isInteger(size) || size <= 0))
            {
                throw new Error("CjsFxOutputWGSL: compute shaders without positive numthreads dimensions are not supported yet");
            }
            attribute += ` @workgroup_size(${this._threadGroupSize.join(", ")})`;
        }
        this._inEntry = true;
        const body = withLeadingLines(this._block(node.GetChild(1), 1), zeros);
        this._inEntry = false;
        return `${attribute}\nfn main(${params.join(", ")})${result}\n${body}\n`;
    }

    /**
     * The name a value parameter is received under. WGSL parameters are
     * read-only, so one the body assigns (HLSL allows it; PatchShader's
     * `id -= base_vertex` does it) arrives as `cjs_in_<name>` and is copied
     * into a local of its own name.
     *
     * @param {object} symbol The parameter's symbol.
     * @param {string} type Its WGSL type.
     * @param {Set<object>} assigned The symbols the body assigns.
     * @param {string[]} copies Receives the copy, a line of the body.
     * @returns {string} The parameter's name in the signature.
     */
    _copiedParam(symbol, type, assigned, copies)
    {
        const name = this._nameOf(symbol);
        // By name, as WGSL resolves it: PatchShader's `id -= base_vertex`
        // targets the source function's parameter symbol, which the wrapper's
        // parameter only shares a name with.
        if (![...assigned].some(other => this._nameOf(other) === name))
        {
            return name;
        }
        copies.push(`    var ${name} : ${type} = cjs_in_${name};`);
        return `cjs_in_${name}`;
    }

    /**
     * Whether a parameter stands for a module-scope binding: a constant
     * buffer, storage buffer or workgroup value Carbon threads for Metal.
     *
     * @param {object} symbol The parameter's symbol.
     * @returns {boolean} True when it is left out.
     */
    _isModuleScope(symbol)
    {
        if (this._moduleScopeParams.has(symbol))
        {
            return true;
        }
        if (symbol.addressSpace === Symbol.AddressSpace.Constant || symbol.addressSpace === Symbol.AddressSpace.Device || symbol.addressSpace === Symbol.AddressSpace.Threadgroup)
        {
            return true;
        }
        return symbol.type.IsStruct() && this._cbuffers.has(symbol.type.symbol);
    }

    // ---------------------------------------------------------------------
    // Statements
    // ---------------------------------------------------------------------

    /**
     * A block's statements, indented.
     *
     * @param {ASTNode} node An `NT_BLOCK` or a single statement.
     * @param {number} depth Indent depth of the statements.
     * @returns {string} The block, braces included.
     */
    _block(node, depth)
    {
        const pad = "    ".repeat(depth - 1);
        const statements = node && node.GetNodeType() === N.NT_BLOCK ? node.GetChildren() : [node];
        const lines = [];
        for (const statement of statements)
        {
            if (statement !== null)
            {
                lines.push(this._statement(statement, depth));
            }
        }
        return `${pad}{\n${lines.filter(line => line !== "").join("\n")}\n${pad}}`;
    }

    /**
     * One statement.
     *
     * @param {ASTNode} node The statement.
     * @param {number} depth Indent depth.
     * @returns {string} Its lines.
     */
    _statement(node, depth)
    {
        const pad = "    ".repeat(depth);
        switch (node.GetNodeType())
        {
            case N.NT_BLOCK:
                return this._block(node, depth + 1);
            case N.NT_VAR_DECLARATION_LIST:
                return node.GetChildren().filter(Boolean).map(n => pad + this._localDeclaration(n)).join("\n");
            case N.NT_EXPRESSION_STATEMENT:
                if (node.GetChildrenCount() === 0 || node.GetChild(0) === null)
                {
                    return "";
                }
                return this._expressionStatement(node.GetChild(0), pad);
            case N.NT_IF:
            {
                let text = `${pad}if (${this._condition(node.GetChild(0))})\n${this._block(node.GetChild(1), depth + 1)}`;
                if (node.GetChildrenCount() > 2 && node.GetChild(2) !== null)
                {
                    text += `\n${pad}else\n${this._block(node.GetChild(2), depth + 1)}`;
                }
                return text;
            }
            case N.NT_WHILE:
                return `${pad}while (${this._condition(node.GetChild(0))})\n${this._block(node.GetChild(1), depth + 1)}`;
            case N.NT_DO:
            {
                const body = this._block(node.GetChild(1), depth + 1);
                return `${pad}loop\n${pad}{\n${body}\n${pad}    continuing\n${pad}    {\n${pad}        break if !(${this._condition(node.GetChild(0))});\n${pad}    }\n${pad}}`;
            }
            case N.NT_FOR:
            {
                const init = node.GetChild(0);
                const initText = init === null ? "" : init.GetNodeType() === N.NT_VAR_DECLARATION_LIST
                    ? node.GetChild(0).GetChildren().filter(Boolean).map(n => this._localDeclaration(n).replace(/;$/u, "")).join("")
                    : this._expressionStatement(init.GetNodeType() === N.NT_EXPRESSION_STATEMENT ? init.GetChild(0) : init, "").replace(/;$/u, "");
                const condition = node.GetChild(1) === null ? "" : this._condition(node.GetChild(1).GetNodeType() === N.NT_EXPRESSION_STATEMENT ? node.GetChild(1).GetChild(0) : node.GetChild(1));
                const update = node.GetChild(2) === null ? "" : this._expressionStatement(node.GetChild(2), "").replace(/;$/u, "");
                // A WGSL for header takes one simple statement per clause. The
                // statements this printer writes as a block (sincos, GetDimensions,
                // a multi-component swizzle assignment) cannot go there.
                if (initText.includes("\n") || update.includes("\n"))
                {
                    throw new Error("CjsFxOutputWGSL: a for initializer or update that WGSL prints as several statements (sincos, GetDimensions, a multi-component swizzle assignment) is not supported yet");
                }
                return `${pad}for (${initText}; ${condition}; ${update})\n${this._block(node.GetChild(3), depth + 1)}`;
            }
            case N.NT_JUMP:
                switch (node.GetToken().type)
                {
                    case T.OP_CONTINUE:
                        return `${pad}continue;`;
                    case T.OP_BREAK:
                        return `${pad}break;`;
                    case T.OP_DISCARD:
                        return `${pad}discard;`;
                    default:
                        if (node.GetChildrenCount() === 0)
                        {
                            return `${pad}return;`;
                        }
                        if (this._inEntry && this._coverageTarget !== null)
                        {
                            // The value goes out once coverage has been tested on its target 0.
                            return `${pad}{\n${pad}    let cjs__coverageOut = ${this._coerced(node.GetChild(0), this._returnType)};\n`
                                + `${pad}    ${coverageDiscardStatement(`cjs__coverageOut.${this._coverageTarget}`)}\n`
                                + `${pad}    return cjs__coverageOut;\n${pad}}`;
                        }
                        return `${pad}return ${this._coerced(node.GetChild(0), this._returnType)};`;
                }
            default:
                throw new Error(`CjsFxOutputWGSL: statement ${nodeName(node)} is not supported yet`);
        }
    }

    /**
     * A local declaration: `var name : T = init;`.
     *
     * @param {ASTNode} node The `NT_NAME_DECLARATION`.
     * @returns {string} The declaration.
     */
    _localDeclaration(node)
    {
        const symbol = node.GetSymbol();
        const type = CjsFxWgslTypes.wgslType(symbol.type, s => this._nameOf(s));
        const init = node.GetChildOrNull(1);
        return `var ${this._nameOf(symbol)} : ${type}${init ? ` = ${this._initializer(init, symbol.type)}` : ""};`;
    }

    /**
     * An initializer converted to its declaration's type; an inline
     * constructor `{ ... }` becomes the type's constructor. An array's
     * elements and a struct's members are each converted to their own type,
     * nested initializers included, one value per element or member.
     *
     * @param {ASTNode} node The initializer.
     * @param {Type} type The declared type.
     * @returns {string} The expression.
     */
    _initializer(node, type)
    {
        if (node.GetNodeType() === N.NT_INLINE_CONSTRUCTOR)
        {
            const target = CjsFxWgslTypes.wgslType(type, s => this._nameOf(s));
            const element = type.Copy();
            if (type.arrayDimensions > 0)
            {
                element.arrayDimensions = 0;
                return `${target}(${node.GetChildren().map(child => this._initializer(child, element)).join(", ")})`;
            }
            if (type.IsStruct())
            {
                const members = structMemberTypes(type);
                const values = node.GetChildren();
                if (values.length !== members.length)
                {
                    throw new Error("CjsFxOutputWGSL: a struct initializer that does not give each member one value is not supported yet");
                }
                return `${target}(${values.map((value, i) => this._initializer(value, members[i])).join(", ")})`;
            }
            const component = type.Copy();
            component.width = 1;
            component.height = 1;
            return `${target}(${node.GetChildren().map(child => this._coerced(child, component)).join(", ")})`;
        }
        return this._coerced(node, type);
    }

    /**
     * An expression in statement position: an assignment, an increment or a
     * call. A multi-component swizzle target is assigned per component, as
     * WGSL cannot assign to a swizzle.
     *
     * @param {ASTNode} node The expression.
     * @param {string} pad Indent.
     * @returns {string} The statement.
     */
    _expressionStatement(node, pad)
    {
        if (node.GetNodeType() === N.NT_EXPRESSION && node.GetToken() && ASSIGNMENT.has(node.GetToken().type))
        {
            return this._assignment(node, pad);
        }
        if (node.GetNodeType() === N.NT_EXPRESSION && node.GetToken() && node.GetToken().type === T.OP_LEFT_PAREN)
        {
            return this._expressionStatement(node.GetChild(0), pad);
        }
        if (node.GetNodeType() === N.NT_POSTFIX_EXPRESSION && node.GetToken().type === T.OP_DOT &&
            node.GetChild(1).GetToken().stringValue.ToString() === "GetDimensions")
        {
            return this._getDimensions(node.GetChild(0), node.GetChild(1).GetChildren(), pad);
        }
        if ((node.GetNodeType() === N.NT_POSTFIX_EXPRESSION || node.GetNodeType() === N.NT_PREFIX_EXPRESSION) &&
            (node.GetToken().type === T.OP_INC_OP || node.GetToken().type === T.OP_DEC_OP))
        {
            return `${pad}${this._lvalue(node.GetChild(0))}${node.GetToken().type === T.OP_INC_OP ? "++" : "--"};`;
        }
        if (node.GetNodeType() === N.NT_FUNCTION_CALL && intrinsicName(node) === "sincos")
        {
            return this._sincos(node.GetChildren(), pad);
        }
        if (node.GetNodeType() === N.NT_FUNCTION_CALL)
        {
            const copies = componentReferences(node);
            if (copies.length > 0)
            {
                return this._copyThrough(node, copies, pad);
            }
            const call = this._expression(node);
            return node.GetType().builtInType === T.OP_VOID || node.GetType().builtInType === 0 ? `${pad}${call};` : `${pad}_ = ${call};`;
        }
        throw new Error(`CjsFxOutputWGSL: expression statement ${nodeName(node)} is not supported yet`);
    }

    /**
     * HLSL's `texture.GetDimensions(out width, out height)` on a 2D or cube texture,
     * a statement in WGSL: each out argument is assigned its component of
     * `textureDimensions`, converted to the argument's type as HLSL does.
     * On a cube, `GetDimensions(mip, out width, out height, out levels)` as
     * Carbon's Metal overload (MSLInclude.h:335-341): the mip's size, and
     * `textureNumLevels` for the level count.
     *
     * @param {ASTNode} object The texture.
     * @param {ASTNode[]} args The arguments.
     * @param {string} pad Indent.
     * @returns {string} The statements.
     */
    _getDimensions(object, args, pad)
    {
        const objectType = typeOf(object);
        const withMip = args.length === 4 && objectType.builtInType === T.OP_TEXTURECUBE;
        // Carbon's two-argument overloads are 2D, cube and 2D multisample (MSLInclude.h:320-359).
        const twoArguments = args.length === 2 && [ T.OP_TEXTURE2D, T.OP_TEXTURECUBE, T.OP_TEXTURE2DMS ].includes(objectType.builtInType);
        if (!objectType.IsTexture() || objectType.IsTextureArray() || (!twoArguments && !withMip))
        {
            throw new Error("CjsFxOutputWGSL: GetDimensions with these arguments is not supported yet");
        }
        const temp = `cjs_t${this._temps++}`;
        const uint = new Type();
        uint.FromTokenType(T.OP_UINT);
        const texture = this._expression(object);
        const level = withMip ? `, ${this._coerced(args[0], uint)}` : "";
        const lines = [`${pad}{`, `${pad}    let ${temp} = textureDimensions(${texture}${level});`];
        const outputs = withMip ? args.slice(1) : args;
        const printOutputs = (index, indent) =>
        {
            if (index < outputs.length)
            {
                return this._targetOnce(outputs[index], indent, inner => printOutputs(index + 1, inner), true);
            }
            return outputs.map((arg, i) =>
            {
                const value = i === 2 ? `textureNumLevels(${texture})` : `${temp}.${"xy"[i]}`;
                return `${indent}${this._lvalue(arg)} = ${this._convert(value, uint, typeOf(arg))};`;
            }).join("\n");
        };
        lines.push(printOutputs(0, `${pad}    `));
        lines.push(`${pad}}`);
        return lines.join("\n");
    }

    /**
     * An assignment statement, with HLSL's implicit conversion of the value
     * (for a compound assignment, of the operands and the result) and
     * per-component assignment to a multi-component swizzle.
     *
     * @param {ASTNode} node The `NT_EXPRESSION` assignment.
     * @param {string} pad Indent.
     * @returns {string} The statement or statements.
     */
    _assignment(node, pad)
    {
        const target = node.GetChild(0);
        const targetType = typeOf(target);
        const operator = ASSIGNMENT.get(node.GetToken().type);
        if (operator === "*" && targetType.IsMatrix() && typeOf(node.GetChild(1)).IsMatrix())
        {
            throw new Error("CjsFxOutputWGSL: HLSL's component-wise matrix *= is not supported yet");
        }
        const swizzle = swizzleOf(target);
        const right = node.GetChild(1);
        const rightType = typeOf(right);
        // HLSL's `a op= b` is `a = a op b`: the operands take their common
        // type (Type.getCommonType, as `_binary`), and the result converts to
        // a's type. Where that type's component differs from the target's
        // (`i *= 0.5` multiplies in float, `i /= u` divides unsigned), it is
        // printed as that assignment. Shifts keep their compound form, as
        // `_operand` converts the amount to uint and the target keeps its type.
        // The target is printed twice, so its indices are evaluated once.
        const common = new Type();
        if (operator !== "" && operator !== "<<" && operator !== ">>" && Type.getCommonType(targetType, rightType, common) && common.builtInType !== targetType.builtInType)
        {
            return this._targetOnce(target, pad, inner =>
            {
                const leftText = targetType.IsScalar() && (rightType.IsVector() || rightType.IsMatrix()) ? this._coerced(target, scalarOf(common)) : this._coerced(target, common);
                const rightText = rightType.IsScalar() && (targetType.IsVector() || targetType.IsMatrix()) ? this._coerced(right, scalarOf(common)) : this._coerced(right, common);
                const result = this._convert(`(${leftText} ${operator} ${rightText})`, common, targetType);
                return swizzle !== null && swizzle.length > 1 ? this._swizzleStore(target, swizzle, result, "", false, inner) : `${inner}${this._lvalue(target)} = ${result};`;
            });
        }
        if (swizzle !== null && swizzle.length > 1)
        {
            const value = operator === "" ? this._coerced(node.GetChild(1), targetType) : this._operand(node.GetChild(1), targetType, operator);
            const scalar = operator !== "" && operator !== "<<" && operator !== ">>" && typeOf(node.GetChild(1)).IsScalar();
            return this._swizzleStore(target, swizzle, value, operator, scalar, pad);
        }
        const left = this._lvalue(target);
        if (operator === "")
        {
            return `${pad}${left} = ${this._coerced(node.GetChild(1), targetType)};`;
        }
        return `${pad}${left} ${operator}= ${this._operand(node.GetChild(1), targetType, operator)};`;
    }

    /**
     * An assignment to a multi-component swizzle, which WGSL cannot write:
     * the value is evaluated once into a temporary, then each component is
     * assigned. The swizzled object is printed once per component, so its
     * indices are evaluated once (_targetOnce).
     *
     * @param {ASTNode} target The swizzle expression.
     * @param {string} swizzle Its components.
     * @param {string} value The value, already converted.
     * @param {string} operator The binary operator of a compound assignment, or "".
     * @param {boolean} scalar Whether the value is a scalar applied to every component.
     * @param {string} pad Indent.
     * @returns {string} The statements.
     */
    _swizzleStore(target, swizzle, value, operator, scalar, pad)
    {
        return this._targetOnce(target.GetChild(0), pad, outer =>
        {
            const temp = `cjs_t${this._temps++}`;
            const base = this._lvalue(target.GetChild(0));
            const lines = [`${outer}{`, `${outer}    let ${temp} = ${value};`];
            const components = "xyzw";
            for (let i = 0; i < swizzle.length; ++i)
            {
                const field = normaliseComponent(swizzle[i]);
                lines.push(`${outer}    ${base}.${field} ${operator}= ${temp}${scalar ? "" : `.${components[i]}`};`);
            }
            lines.push(`${outer}}`);
            return lines.join("\n");
        });
    }

    /**
     * A call in statement position that passes a vector component to an
     * `out` or `inout` parameter. WGSL cannot point at a vector component,
     * so each such argument is copied into a temporary of the parameter's
     * type, the call takes the temporary, and the temporary is copied back,
     * which is HLSL's own copy-in/copy-out. An `out` temporary is not
     * copied in. Each argument's dynamic indices are captured before the call
     * (`_targetOnce`).
     *
     * @adapted WGSL cannot take the address of a vector component
     * @param {ASTNode} node The call.
     * @param {ComponentCopy[]} copies The arguments to copy.
     * @param {string} pad Indent.
     * @returns {string} The statements.
     */
    _copyThrough(node, copies, pad)
    {
        const print = (index, indent) =>
        {
            if (index < copies.length)
            {
                return this._targetOnce(copies[index].argument, indent, inner => print(index + 1, inner), true);
            }

            const inner = `${indent}    `;
            const lines = [ `${indent}{` ];
            const temps = copies.map(() => `cjs_t${this._temps++}`);

            copies.forEach(({ argument, param }, i) =>
            {
                const type = param.GetSymbol().type;
                const wgsl = CjsFxWgslTypes.wgslType(type, symbol => this._nameOf(symbol));
                const copyIn = param.GetToken().type === T.OP_INOUT ? ` = ${this._coerced(argument, type)}` : "";
                lines.push(`${inner}var ${temps[i]} : ${wgsl}${copyIn};`);
                this._copied.set(argument, temps[i]);
            });

            try
            {
                const call = this._expression(node);
                lines.push(node.GetType().builtInType === T.OP_VOID || node.GetType().builtInType === 0 ? `${inner}${call};` : `${inner}_ = ${call};`);
            }
            finally
            {
                copies.forEach(({ argument }) => this._copied.delete(argument));
            }

            copies.forEach(({ argument, param }, i) =>
            {
                lines.push(`${inner}${this._lvalue(argument)} = ${this._convert(temps[i], param.GetSymbol().type, typeOf(argument))};`);
            });

            lines.push(`${indent}}`);
            return lines.join("\n");
        };

        return print(0, pad);
    }

    /**
     * Captures target indices in temporaries before printing a lowered statement.
     * Repeated assignments capture side-effecting indices; copied calls and
     * output writes also capture pure dynamic selectors so later writes cannot
     * change the selected destination. A target without such indices prints as is.
     *
     * @adapted HLSL evaluates a compound assignment's target once; WGSL's longhand form names it twice
     * @param {ASTNode} target The assigned expression.
     * @param {string} pad Indent.
     * @param {(pad: string) => string} print Prints the statement at an indent.
     * @param {boolean} [captureDynamic] Capture dynamic selectors before a call or earlier output write.
     * @returns {string} The statement or statements.
     */
    _targetOnce(target, pad, print, captureDynamic = false)
    {
        const indices = sideEffectIndices(target, [], captureDynamic);
        if (indices === null)
        {
            throw new Error("CjsFxOutputWGSL: an assignment whose target has side effects outside an index is not supported");
        }
        const pending = indices.filter(index => !this._evaluated.has(index));
        if (pending.length === 0)
        {
            return print(pad);
        }

        const inner = `${pad}    `;
        const lines = [`${pad}{`];
        for (const index of pending)
        {
            const temp = `cjs_t${this._temps++}`;
            lines.push(`${inner}let ${temp} = ${this._expression(index)};`);
            this._evaluated.set(index, temp);
        }
        try
        {
            lines.push(print(inner));
        }
        finally
        {
            for (const index of pending)
            {
                this._evaluated.delete(index);
            }
        }
        lines.push(`${pad}}`);
        return lines.join("\n");
    }

    /**
     * The right operand of a compound assignment, converted so `left op right`
     * is valid WGSL: a scalar stays scalar beside a vector target.
     *
     * @param {ASTNode} node The operand.
     * @param {Type} targetType The target's type.
     * @param {string} operator The binary operator.
     * @returns {string} The expression.
     */
    _operand(node, targetType, operator)
    {
        const type = typeOf(node);
        if (operator === "<<" || operator === ">>")
        {
            return this._coerced(node, withComponent(targetType.width > 1 ? shapeOf(targetType) : scalarOf(targetType), T.OP_UINT));
        }
        if (type.IsScalar() && !targetType.IsScalar() && !targetType.IsMatrix())
        {
            return this._coerced(node, scalarOf(targetType));
        }
        return this._coerced(node, targetType);
    }

    /**
     * A condition as WGSL `bool`.
     *
     * @param {ASTNode} node The condition.
     * @returns {string} The expression.
     */
    _condition(node)
    {
        const bool = new Type();
        bool.FromTokenType(T.OP_BOOL);
        return this._coerced(node, bool);
    }

    // ---------------------------------------------------------------------
    // Expressions
    // ---------------------------------------------------------------------

    /**
     * An expression converted to `type` the way HLSL converts implicitly.
     *
     * @param {ASTNode} node The expression.
     * @param {Type} type The type wanted.
     * @returns {string} The expression.
     */
    _coerced(node, type)
    {
        return this._convert(this._expression(node), typeOf(node), type);
    }

    /**
     * Converts an expression of one HLSL type to another as HLSL does
     * implicitly: component conversion, scalar splat, vector truncation
     * and conversions to and from bool.
     *
     * @param {string} text The expression.
     * @param {Type} from Its type.
     * @param {Type} to The type wanted.
     * @returns {string} The converted expression.
     */
    _convert(text, from, to)
    {
        if (to.IsStruct() || from.IsStruct() || to.arrayDimensions > 0 || from.arrayDimensions > 0)
        {
            return text;
        }
        if (to.IsMatrix() || from.IsMatrix())
        {
            if (to.IsMatrix() && from.IsScalar())
            {
                throw new Error("CjsFxOutputWGSL: a scalar converted to a matrix is not supported yet");
            }
            if (to.IsMatrix() && from.IsMatrix() && (to.width !== from.width || to.height !== from.height))
            {
                return this._matrixTruncation(text, from, to);
            }
            return text;
        }
        if (!to.IsScalarOrVector() || !from.IsScalarOrVector())
        {
            return text;
        }
        const fromScalar = CjsFxWgslTypes.wgslScalar(from.builtInType);
        const toScalar = CjsFxWgslTypes.wgslScalar(to.builtInType);
        if (fromScalar === null || toScalar === null)
        {
            return text;
        }
        let result = text;
        let width = from.width;
        if (to.width < width)
        {
            result = width === 1 ? result : `(${result}).${"xyzw".slice(0, to.width)}`;
            width = to.width;
        }
        if (fromScalar !== toScalar)
        {
            result = width === 1 ? `${toScalar}(${result})` : `vec${width}<${toScalar}>(${result})`;
        }
        if (to.width > width)
        {
            if (width !== 1)
            {
                throw new Error(`CjsFxOutputWGSL: cannot widen a ${from.ToString()} to a ${to.ToString()}`);
            }
            result = `vec${to.width}<${toScalar}>(${result})`;
        }
        return result;
    }

    /**
     * HLSL's matrix truncation, `(float3x3)m`: the upper-left rows and
     * columns, as a generated helper.
     *
     * @param {string} text The matrix.
     * @param {Type} from Its type.
     * @param {Type} to The smaller type.
     * @returns {string} The call.
     */
    _matrixTruncation(text, from, to)
    {
        const scalar = CjsFxWgslTypes.wgslScalar(to.builtInType);
        const fromWgsl = `mat${from.height}x${from.width}<${scalar}>`;
        const toWgsl = `mat${to.height}x${to.width}<${scalar}>`;
        const name = `cjs_truncate_${from.height}x${from.width}_to_${to.height}x${to.width}`;
        if (!this._helpers.has(name))
        {
            const columns = [];
            for (let c = 0; c < to.height; ++c)
            {
                columns.push(`m[${c}].${"xyzw".slice(0, to.width)}`);
            }
            this._helpers.set(name, `fn ${name}(m : ${fromWgsl}) -> ${toWgsl}\n{\n    return ${toWgsl}(${columns.join(", ")});\n}\n`);
        }
        return `${name}(${text})`;
    }

    /**
     * An assignable expression. A matrix row, or part of one, written as an
     * `out` or `inout` argument or by `++` or `--` reaches here as
     * PatchMatrixRows' read of the row, and is refused (isMatrixRowRead), as
     * `_call` refuses a row assignment.
     *
     * @param {ASTNode} node The target.
     * @returns {string} The expression.
     */
    _lvalue(node)
    {
        if (isMatrixRowRead(node))
        {
            throw new Error("CjsFxOutputWGSL: a write to a matrix row as an out or inout argument or an increment (F(m[i]), m[i]++) is not supported yet");
        }
        return this._expression(node);
    }

    /**
     * An expression of its own HLSL type.
     *
     * @param {ASTNode} node The expression.
     * @returns {string} The expression.
     */
    _expression(node)
    {
        const evaluated = this._evaluated.get(node);
        if (evaluated !== undefined)
        {
            return evaluated;
        }

        // WGSL offsets must be const-expressions. Mutable locals and uniforms
        // with initializers are still runtime values; user calls and side
        // effects cannot become constants merely by printing their arguments.
        if (this._constantOffset !== null)
        {
            const kind = node.GetNodeType();
            const nodeToken = node.GetToken();
            const token = nodeToken ? nodeToken.type : undefined;
            if ((kind === N.NT_FUNCTION_CALL && node.GetSymbol() !== null)
                || (kind === N.NT_PREFIX_EXPRESSION && ![T.OP_PLUS, T.OP_DASH, T.OP_BANG, T.OP_TILDE].includes(token))
                || (kind === N.NT_POSTFIX_EXPRESSION && token !== T.OP_ID && token !== T.OP_LEFT_BRACKET))
            {
                throw new Error("CjsFxOutputWGSL: texture offset must be a constant expression; this expression is not supported yet");
            }
        }
        switch (node.GetNodeType())
        {
            case N.NT_VAR_IDENTIFIER:
            {
                const symbol = node.GetSymbol();
                if (this._constantOffset !== null)
                {
                    const initializer = symbol.definition ? symbol.definition.GetChildOrNull(1) : null;
                    if (symbol.type.modifier !== T.OP_CONST || !initializer || this._constantOffset.has(symbol))
                    {
                        throw new Error("CjsFxOutputWGSL: texture offset must be constant; runtime or recursive offsets are not supported yet");
                    }
                    this._constantOffset.add(symbol);
                    try
                    {
                        return this._coerced(initializer, symbol.type);
                    }
                    finally
                    {
                        this._constantOffset.delete(symbol);
                    }
                }
                const name = this._nameOf(symbol);
                return this._pointerParams.has(symbol) ? `(*${name})` : name;
            }
            case N.NT_CONSTANT:
                return literal(node);
            case N.NT_EXPRESSION:
                return this._binary(node);
            case N.NT_PREFIX_EXPRESSION:
                return this._prefix(node);
            case N.NT_POSTFIX_EXPRESSION:
                return this._postfix(node);
            case N.NT_CONDITIONAL_EXPRESSION:
            {
                const type = typeOf(node);
                const condition = this._coerced(node.GetChild(0), withComponent(type.width > 1 ? shapeOf(type) : scalarOf(type), T.OP_BOOL));
                return `select(${this._coerced(node.GetChild(2), type)}, ${this._coerced(node.GetChild(1), type)}, ${condition})`;
            }
            case N.NT_CAST_EXPRESSION:
                return this._convertExplicit(node.GetChild(0), node.GetType());
            case N.NT_FUNCTION_CALL:
                return this._call(node);
            default:
                throw new Error(`CjsFxOutputWGSL: expression ${nodeName(node)} is not supported yet`);
        }
    }

    /**
     * An explicit cast: like an implicit conversion.
     *
     * @param {ASTNode} node The operand.
     * @param {Type} type The cast type.
     * @returns {string} The expression.
     */
    _convertExplicit(node, type)
    {
        // fxc may fill every element; Carbon's Metal printer prints a cast
        // (OutputHLSL.cpp:1452), which MSL builds as a diagonal matrix. No
        // shipped shader shows which, so only zero, the same either way, is
        // printed (Carbon's (float4x4)0, EveTurretSet.fxh:76-77).
        if (type.IsMatrix() && typeOf(node).IsScalar())
        {
            if (!isLiteralZero(node))
            {
                throw new Error("CjsFxOutputWGSL: a scalar cast to a matrix is not supported yet");
            }
            return `${CjsFxWgslTypes.wgslType(type, s => this._nameOf(s))}()`;
        }
        return `(${this._coerced(node, type)})`;
    }

    /**
     * A binary expression, operands converted to their common type (HLSL's
     * usual arithmetic conversions, Carbon's GetCommonType, Type.cpp:704-759:
     * a float operand makes it float, otherwise int with uint is uint, bool
     * promotes); a scalar beside a vector stays scalar, which WGSL's
     * arithmetic allows.
     *
     * @param {ASTNode} node The `NT_EXPRESSION`.
     * @returns {string} The expression.
     */
    _binary(node)
    {
        const token = node.GetToken().type;
        if (token === T.OP_LEFT_PAREN || token === 0)
        {
            return `(${this._expression(node.GetChild(0))})`;
        }
        if (ASSIGNMENT.has(token))
        {
            throw new Error("CjsFxOutputWGSL: an assignment inside an expression is not supported");
        }
        if (token === T.OP_COMA)
        {
            throw new Error("CjsFxOutputWGSL: the comma operator is not supported");
        }
        const operator = BINARY.get(token);
        if (operator === undefined)
        {
            throw new Error(`CjsFxOutputWGSL: operator ${node.GetToken().stringValue.ToString()} is not supported yet`);
        }
        const left = node.GetChild(0);
        const right = node.GetChild(1);
        const leftType = typeOf(left);
        const rightType = typeOf(right);
        const common = new Type();
        if (!Type.getCommonType(leftType, rightType, common))
        {
            common.Assign(leftType);
        }
        if (token === T.OP_AND_OP || token === T.OP_OR_OP)
        {
            const bool = withComponent(common.width > 1 ? shapeOf(common) : scalarOf(common), T.OP_BOOL);
            const op = common.width > 1 ? (token === T.OP_AND_OP ? "&" : "|") : operator;
            return `(${this._coerced(left, bool)} ${op} ${this._coerced(right, bool)})`;
        }
        if (token === T.OP_LEFT_OP || token === T.OP_RIGHT_OP)
        {
            // A shift is typed by its left operand (TypeConversionStrict), and
            // WGSL shifts a vector by a vector of u32; HLSL splats a scalar amount.
            const shifted = typeOf(node);
            const amount = withComponent(shifted.width > 1 ? shapeOf(shifted) : scalarOf(shifted), T.OP_UINT);
            return `(${this._coerced(left, shifted)} ${operator} ${this._coerced(right, amount)})`;
        }
        if (token === T.OP_STAR && leftType.IsMatrix() && rightType.IsMatrix())
        {
            throw new Error("CjsFxOutputWGSL: HLSL's component-wise matrix * is not supported yet");
        }
        const leftScalar = leftType.IsScalar() && !COMPARISONS.has(token) && (rightType.IsVector() || rightType.IsMatrix());
        const rightScalar = rightType.IsScalar() && !COMPARISONS.has(token) && (leftType.IsVector() || leftType.IsMatrix());
        const leftText = leftScalar ? this._coerced(left, scalarOf(common)) : this._coerced(left, common);
        const rightText = rightScalar ? this._coerced(right, scalarOf(common)) : this._coerced(right, common);
        return `(${leftText} ${operator} ${rightText})`;
    }

    /**
     * A prefix expression.
     *
     * @param {ASTNode} node The `NT_PREFIX_EXPRESSION`.
     * @returns {string} The expression.
     */
    _prefix(node)
    {
        const operand = node.GetChild(0);
        const type = typeOf(node);
        switch (node.GetToken().type)
        {
            case T.OP_DASH:
            {
                if (type.builtInType !== T.OP_UINT)
                {
                    return `(-${this._coerced(operand, type)})`;
                }

                // WGSL has no unary minus on u32. HLSL's -u is 0 - u modulo
                // 2^32, the bits that negating u's bits as an i32 gives.
                const signed = withComponent(type, T.OP_INT);
                return this._convert(`(-${this._coerced(operand, signed)})`, signed, type);
            }
            case T.OP_PLUS:
                return this._coerced(operand, type);
            case T.OP_BANG:
                return `(!${this._coerced(operand, withComponent(type.width > 1 ? shapeOf(type) : scalarOf(type), T.OP_BOOL))})`;
            case T.OP_TILDE:
                return `(~${this._coerced(operand, type)})`;
            default:
                throw new Error("CjsFxOutputWGSL: increment or decrement inside an expression is not supported");
        }
    }

    /**
     * A postfix expression: member, swizzle, index or method call. A member
     * of a constant buffer is read from its registers.
     *
     * @param {ASTNode} node The `NT_POSTFIX_EXPRESSION`.
     * @returns {string} The expression.
     */
    _postfix(node)
    {
        const object = node.GetChild(0);
        const token = node.GetToken().type;
        const cbuffer = this._cbufferAccess(node);
        if (cbuffer !== null)
        {
            if (this._constantOffset !== null)
            {
                throw new Error("CjsFxOutputWGSL: texture offset must be constant; uniform reads are not supported yet");
            }
            return cbuffer;
        }
        switch (token)
        {
            case T.OP_ID:
            {
                const objectType = typeOf(object);
                const field = node.GetToken().stringValue.ToString();
                if (objectType.IsScalarOrVector() && !objectType.IsMatrix())
                {
                    const swizzle = field.split("").map(normaliseComponent).join("");
                    if (objectType.width === 1)
                    {
                        const scalar = this._expression(object);
                        return swizzle.length === 1 ? scalar : `vec${swizzle.length}<${CjsFxWgslTypes.wgslScalar(objectType.builtInType)}>(${scalar})`;
                    }
                    return `${this._expression(object)}.${swizzle}`;
                }
                if (objectType.IsMatrix())
                {
                    return scalarMatrixMember(this._expression(object), field);
                }
                return `${this._expression(object)}.${this._nameOf(node.GetSymbol())}`;
            }
            case T.OP_LEFT_BRACKET:
            {
                const index = node.GetChild(1);
                const indexType = typeOf(index);
                const integer = indexType.builtInType === T.OP_INT || indexType.builtInType === T.OP_UINT ? indexType : withComponent(indexType, T.OP_INT);
                return `${this._expression(object)}[${this._coerced(index, integer)}]`;
            }
            case T.OP_DOT:
                return this._method(object, node.GetChild(1), node);
            case T.OP_INC_OP:
            case T.OP_DEC_OP:
                throw new Error("CjsFxOutputWGSL: increment or decrement inside an expression is not supported");
            default:
                throw new Error(`CjsFxOutputWGSL: postfix ${node.GetToken().stringValue.ToString()} is not supported yet`);
        }
    }

    /**
     * A read of a constant-buffer member, `PerObjectVS.worldTransform` or
     * CollectGlobals' `Globals.x`, as its packed registers, or null when
     * `node` is not one.
     *
     * @adapted packed aggregate reconstruction refuses effectful indices until single-evaluation lowering exists
     * @param {ASTNode} node A postfix expression.
     * @returns {string|null} The expression.
     */
    _cbufferAccess(node)
    {
        const path = [];
        let current = node;
        while (current.GetNodeType() === N.NT_POSTFIX_EXPRESSION && (current.GetToken().type === T.OP_ID || current.GetToken().type === T.OP_DOT || current.GetToken().type === T.OP_LEFT_BRACKET))
        {
            path.unshift(current);
            current = current.GetChild(0);
        }
        if (current.GetNodeType() !== N.NT_VAR_IDENTIFIER)
        {
            return null;
        }
        const root = current.GetSymbol();
        const rootType = root.type;
        if (!rootType.IsStruct() || !this._cbuffers.has(rootType.symbol))
        {
            return null;
        }
        const cbuffer = this._cbuffers.get(rootType.symbol);
        let layout = cbuffer.layout;
        let offset = 0;
        let type = null;
        let dynamicIndex = null;
        let consumed = 0;
        for (const step of path)
        {
            const token = step.GetToken().type;
            if (token === T.OP_LEFT_BRACKET)
            {
                if (type === null || type.arrayDimensions === 0)
                {
                    break;
                }
                const element = type.Copy();
                element.arrayDimensions = 0;
                // A multi-dimensional array packs flat, its last index fastest
                // (float4 a[2][3]: a[i][j] at register i * 3 + j), so an index
                // steps over the whole sub-array it selects. The parser's
                // element type keeps its array's sizes
                // (Carbon known defect CE-253), so subArrayOf shifts them.
                const stride = CjsFxHlslPacking.place(element, 0).stride * subArrayCount(type);
                const index = step.GetChild(1);
                const intType = withComponent(scalarOf(typeOf(index)), T.OP_INT);
                const indexText = this._coerced(index, intType);
                dynamicIndex = dynamicIndex === null ? `(${indexText}) * ${stride / CjsFxHlslPacking.registerBytes}` : `${dynamicIndex} + (${indexText}) * ${stride / CjsFxHlslPacking.registerBytes}`;
                type = subArrayOf(type);
                // An element of a struct array: its members follow from its own layout.
                layout = type.arrayDimensions === 0 && type.IsStruct() ? CjsFxHlslPacking.structLayout(type.symbol) : null;
                consumed++;
                continue;
            }
            const memberSymbol = token === T.OP_DOT ? step.GetChild(1).GetSymbol() : step.GetSymbol();
            if (layout === null || !memberSymbol || !layout.members.has(memberSymbol))
            {
                break;
            }
            const member = layout.members.get(memberSymbol);
            offset += member.offset;
            type = member.type;
            layout = type.IsStruct() && type.arrayDimensions === 0 ? CjsFxHlslPacking.structLayout(type.symbol) : null;
            consumed++;
        }
        if (type === null)
        {
            throw new Error(`CjsFxOutputWGSL: constant buffer ${root.name.ToString()} is used whole, which WGSL registers cannot express`);
        }
        if (type.IsStruct() || type.arrayDimensions > 0)
        {
            if (consumed < path.length)
            {
                throw new Error(`CjsFxOutputWGSL: unsupported access after constant-buffer member in ${root.name.ToString()}`);
            }
            if (path.some(step => step.GetToken().type === T.OP_LEFT_BRACKET && mayHaveSideEffects(step.GetChild(1))))
            {
                throw new Error("CjsFxOutputWGSL: side effects in a constant-buffer aggregate index are not supported");
            }
            return this._readValue(cbuffer.name, offset, type, dynamicIndex);
        }
        let text = this._readRegisters(cbuffer.name, offset, type, dynamicIndex);
        // Anything after the member (a swizzle or an index into a vector) applies to the value.
        for (let i = consumed; i < path.length; ++i)
        {
            const step = path[i];
            if (step.GetToken().type === T.OP_ID && type.IsMatrix())
            {
                text = scalarMatrixMember(text, step.GetToken().stringValue.ToString());
                type = typeOf(step);
                continue;
            }
            if (step.GetToken().type === T.OP_ID && type.IsScalarOrVector())
            {
                const swizzle = step.GetToken().stringValue.ToString().split("").map(normaliseComponent).join("");
                text = type.width === 1 ? (swizzle.length === 1 ? text : `vec${swizzle.length}<${CjsFxWgslTypes.wgslScalar(type.builtInType)}>(${text})`) : `${text}.${swizzle}`;
                type = typeOf(step);
                continue;
            }
            if (step.GetToken().type === T.OP_LEFT_BRACKET)
            {
                const index = step.GetChild(1);
                text = `${text}[${this._coerced(index, withComponent(scalarOf(typeOf(index)), T.OP_INT))}]`;
                type = typeOf(step);
                continue;
            }
            throw new Error(`CjsFxOutputWGSL: unsupported access after constant-buffer member in ${root.name.ToString()}`);
        }
        return text;
    }

    /**
     * Reads a whole array at a byte offset of a constant buffer as an array
     * constructor, one element per register stride. HLSL passes an array
     * argument by value, so this copy is the value a call receives.
     *
     * @param {string} name The buffer variable.
     * @param {number} offset The array's byte offset.
     * @param {Type} type The array type.
     * @param {string|null} dynamicIndex A register offset computed at run time, or null.
     * @returns {string} The expression.
     */
    _readArray(name, offset, type, dynamicIndex)
    {
        const element = type.Copy();
        element.arrayDimensions = 0;
        const stride = CjsFxHlslPacking.place(element, 0).stride * subArrayCount(type);
        const sub = subArrayOf(type);
        const elements = [];
        for (let i = 0; i < type.arraySizes[0]; ++i)
        {
            elements.push(this._readValue(name, offset + i * stride, sub, dynamicIndex));
        }
        return `${CjsFxWgslTypes.wgslType(type, s => this._nameOf(s))}(${elements.join(", ")})`;
    }

    /**
     * Reads a whole struct at a byte offset of a constant buffer as a struct
     * constructor, each member read at its packed offset. HLSL copies a
     * struct read from a constant buffer (`Light l = PerObjectPS.lights[i];`),
     * so this copy is the value.
     *
     * @param {string} name The buffer variable.
     * @param {number} offset The struct's byte offset.
     * @param {Type} type The struct type, not an array.
     * @param {string|null} dynamicIndex A register offset computed at run time, or null.
     * @returns {string} The expression.
     */
    _readStruct(name, offset, type, dynamicIndex)
    {
        const members = [];
        for (const member of CjsFxHlslPacking.structLayout(type.symbol).members.values())
        {
            members.push(this._readValue(name, offset + member.offset, member.type, dynamicIndex));
        }
        return `${CjsFxWgslTypes.wgslType(type, s => this._nameOf(s))}(${members.join(", ")})`;
    }

    /**
     * Reads a value of any type at a byte offset of a constant buffer: an
     * array, a struct or registers.
     *
     * @param {string} name The buffer variable.
     * @param {number} offset The value's byte offset.
     * @param {Type} type Its type.
     * @param {string|null} dynamicIndex A register offset computed at run time, or null.
     * @returns {string} The expression.
     */
    _readValue(name, offset, type, dynamicIndex)
    {
        if (type.arrayDimensions > 0)
        {
            return this._readArray(name, offset, type, dynamicIndex);
        }
        if (type.IsStruct())
        {
            return this._readStruct(name, offset, type, dynamicIndex);
        }
        return this._readRegisters(name, offset, type, dynamicIndex);
    }

    /**
     * Reads a value of `type` at a byte offset of a constant buffer
     * declared `array<vec4<f32>, N>`: vectors from register lanes,
     * matrices from consecutive registers, integers by bit cast.
     *
     * @param {string} name The buffer variable.
     * @param {number} offset The value's byte offset.
     * @param {Type} type Its type, not an array.
     * @param {string|null} dynamicIndex A register offset computed at run time, or null.
     * @returns {string} The expression.
     */
    _readRegisters(name, offset, type, dynamicIndex)
    {
        const register = Math.floor(offset / CjsFxHlslPacking.registerBytes);
        const lane = (offset % CjsFxHlslPacking.registerBytes) / 4;
        const at = r => (dynamicIndex === null ? `${name}[${register + r}]` : `${name}[${register + r} + ${dynamicIndex}]`);
        const scalar = CjsFxWgslTypes.wgslScalar(type.builtInType);
        const cast = (text, width) =>
        {
            if (scalar === "f32")
            {
                return text;
            }
            if (scalar === "bool")
            {
                return width === 1 ? `(bitcast<u32>(${text}) != 0u)` : `(bitcast<vec${width}<u32>>(${text}) != vec${width}<u32>(0u))`;
            }
            return width === 1 ? `bitcast<${scalar}>(${text})` : `bitcast<vec${width}<${scalar}>>(${text})`;
        };
        if (type.IsMatrix())
        {
            const columns = CjsFxHlslPacking.isRowMajor(type) ? type.width : type.height;
            const lanes = CjsFxHlslPacking.isRowMajor(type) ? type.height : type.width;
            const vectors = [];
            for (let c = 0; c < columns; ++c)
            {
                vectors.push(lanes === 4 ? at(c) : `${at(c)}.${"xyzw".slice(0, lanes)}`);
            }
            const stored = CjsFxHlslPacking.isRowMajor(type) ? `mat${type.width}x${type.height}<f32>` : `mat${type.height}x${type.width}<f32>`;
            const matrix = `${stored}(${vectors.join(", ")})`;
            return CjsFxHlslPacking.isRowMajor(type) ? `transpose(${matrix})` : matrix;
        }
        const components = "xyzw".slice(lane, lane + type.width);
        const vector = type.width === 4 ? at(0) : `${at(0)}.${components}`;
        return cast(vector, type.width);
    }

    /**
     * A method call on an object: texture sampling and loads, structured
     * buffer loads.
     *
     * @param {ASTNode} object The object.
     * @param {ASTNode} call The method's `NT_FUNCTION_CALL`.
     * @param {ASTNode} node The postfix expression, typed with the result.
     * @returns {string} The expression.
     */
    _method(object, call, node)
    {
        const method = call.GetToken().stringValue.ToString();
        const objectType = typeOf(object);
        const target = this._expression(object);
        const args = call.GetChildren();
        if (objectType.IsTexture())
        {
            // Only Load and SampleCmpLevelZero are lowered for native depth
            // textures. SampleLevel needs an integer LOD and Bias/Grad have no
            // depth overload in WGSL; do not emit colour-texture calls for them.
            if (objectType.isDepthTexture && method !== "Load" && method !== "SampleCmpLevelZero")
            {
                throw new Error(`CjsFxOutputWGSL: depth texture method ${method} is not supported yet`);
            }
            const float = new Type();
            float.FromTokenType(T.OP_FLOAT);
            const coordinate = arg => this._coerced(arg, withComponent(typeOf(arg), T.OP_FLOAT));
            const isArray = objectType.IsTextureArray();
            const coords = arg =>
            {
                const text = coordinate(arg);
                if (!isArray)
                {
                    return text;
                }
                const width = typeOf(arg).width;
                return `(${text}).${"xyzw".slice(0, width - 1)}, i32((${text}).${"xyzw"[width - 1]})`;
            };
            let sampled;
            const argumentCount = { Sample: 2, SampleLevel: 3, SampleBias: 3, SampleGrad: 4, SampleCmpLevelZero: 3 }[method];
            const offset = argumentCount === undefined ? "" : this._sampleOffset(objectType, method, args, argumentCount);
            switch (method)
            {
                case "Sample":
                    this._usesDerivatives = true;
                    sampled = `textureSample(${target}, ${this._expression(args[0])}, ${coords(args[1])}${offset})`;
                    break;
                case "SampleLevel":
                    sampled = `textureSampleLevel(${target}, ${this._expression(args[0])}, ${coords(args[1])}, ${this._coerced(args[2], float)}${offset})`;
                    break;
                case "SampleBias":
                    this._usesDerivatives = true;
                    sampled = `textureSampleBias(${target}, ${this._expression(args[0])}, ${coords(args[1])}, ${this._coerced(args[2], float)}${offset})`;
                    break;
                case "SampleGrad":
                    sampled = `textureSampleGrad(${target}, ${this._expression(args[0])}, ${coords(args[1])}, ${coordinate(args[2])}, ${coordinate(args[3])}${offset})`;
                    break;
                case "SampleCmpLevelZero":
                {
                    // HLSL t.SampleCmpLevelZero(s, location, compareValue [, offset])
                    // compares compareValue against mip 0 through a comparison
                    // sampler; WGSL textureSampleCompareLevel reads mip 0 the same
                    // way. Carbon's Metal form is t.sample_compare(s, coord, cmp,
                    // level(0)[, offset]) (TextureFunctionConversionDX11.cpp:968-977).
                    if (!objectType.isDepthTexture)
                    {
                        throw new Error(`CjsFxOutputWGSL: texture method ${method} needs a DepthTexture2D; WGSL compare-samples only texture_depth_* textures`);
                    }
                    // No array layer: DepthTexture2DArray scans as DepthTexture2D (Carbon known defect CE-62).
                    sampled = `textureSampleCompareLevel(${target}, ${this._expression(args[0])}, ${coordinate(args[1])}, ${this._coerced(args[2], float)}${offset})`;
                    break;
                }
                case "Load":
                {
                    // HLSL's Load(int3(x, y, mip)) on a 2D texture; the offset
                    // overload has no textureLoad equivalent.
                    if (args.length !== 1 || isArray || objectType.builtInType === T.OP_TEXTURECUBE)
                    {
                        throw new Error(`CjsFxOutputWGSL: ${method} with these arguments is not supported yet`);
                    }
                    const location = this._coerced(args[0], withComponent(typeOf(args[0]), T.OP_INT));
                    sampled = `textureLoad(${target}, (${location}).xy, (${location}).z)`;
                    break;
                }
                default:
                    throw new Error(`CjsFxOutputWGSL: texture method ${method} is not supported yet`);
            }
            const resultType = typeOf(node);
            return objectType.isDepthTexture || resultType.width === 4 || resultType.width === 0 ? sampled : `${sampled}.${"xyzw".slice(0, resultType.width)}`;
        }
        throw new Error(`CjsFxOutputWGSL: method ${method} on ${objectType.ToString()} is not supported yet`);
    }

    /**
     * The optional Sample* offset, expanded as a WGSL const-expression.
     * WGSL separates an array layer from its spatial coordinates and has no
     * cube offset or HLSL clamp/status overloads.
     *
     * @param {Type} texture The sampled texture.
     * @param {string} method The HLSL method.
     * @param {ASTNode[]} args Its arguments.
     * @param {number} count The argument count without an offset.
     * @returns {string} A comma and the offset, or an empty string.
     */
    _sampleOffset(texture, method, args, count)
    {
        if (args.length !== count && args.length !== count + 1)
        {
            throw new Error(`CjsFxOutputWGSL: ${method} with these arguments is not supported yet`);
        }
        if (args.length === count)
        {
            return "";
        }
        const width = texture.builtInType === T.OP_TEXTURE2D || texture.builtInType === T.OP_TEXTURE2DARRAY ? 2
            : texture.builtInType === T.OP_TEXTURE3D ? 3 : 0;
        const type = typeOf(args[count]);
        if (width === 0 || !type.IsVector() || type.width !== width)
        {
            throw new Error(`CjsFxOutputWGSL: ${method} offset for this texture or offset shape is not supported yet`);
        }
        this._constantOffset = new Set();
        try
        {
            return `, ${this._coerced(args[count], withComponent(type, T.OP_INT))}`;
        }
        finally
        {
            this._constantOffset = null;
        }
    }

    /**
     * A function call: a type constructor, an intrinsic, or a user function
     * with its arguments converted to the parameter types. PatchMatrixRows'
     * calls have no symbol either: a row read, `matrixRow(m, x)`, prints as
     * a column of the matrix's transpose, and a row write,
     * `MatrixRow<height>LH<<width>>(m, x)`, is refused (MSLInclude.h:193-307).
     *
     * @param {ASTNode} node The `NT_FUNCTION_CALL`.
     * @returns {string} The expression.
     */
    _call(node)
    {
        const symbol = node.GetSymbol();
        const args = node.GetChildren();
        if (symbol === null)
        {
            // PatchMatrixRows' read of a row, m[x] as matrixRow(m, x), which
            // Carbon's Metal prelude defines (MSLInclude.h:193-211): the printed
            // matrix holds HLSL's columns as its columns, so a row is a column of
            // its transpose. The strict typing pass types the row by the
            // matrix's column count, as HLSL does.
            if (isMatrixRowCall(node))
            {
                return `transpose(${this._expression(args[0])})[${this._coerced(args[1], withComponent(scalarOf(typeOf(args[1])), T.OP_INT))}]`;
            }
            // PatchMatrixRows' write to a row, m[x] = v as MatrixRow<height>LH<<width>>(m, x),
            // the prelude's reference to a row (MSLInclude.h:214-307): the row is
            // spread across the printed matrix's columns, which one lvalue cannot name.
            if (isMatrixRowWriteCall(node))
            {
                throw new Error("CjsFxOutputWGSL: a write to a matrix row (m[i] = v) is not supported yet");
            }
            // A type constructor: float4(a, b), float3x3(...).
            const type = typeOf(node);
            const component = scalarOf(type);
            const converted = args.map(arg =>
            {
                const argType = typeOf(arg);
                return this._coerced(arg, argType.IsScalarOrVector() ? withComponent(argType, type.builtInType) : argType);
            });
            if (type.IsScalar())
            {
                return this._coerced(args[0], component);
            }
            return `${CjsFxWgslTypes.wgslType(type, s => this._nameOf(s))}(${converted.join(", ")})`;
        }
        const intrinsic = intrinsicName(node);
        if (intrinsic !== null)
        {
            return this._intrinsic(intrinsic, node, args);
        }
        const header = symbol.definition.GetNodeType() === N.NT_FUNCTION_DEFINITION ? symbol.definition.GetChild(0) : symbol.definition;
        const parts = [];
        for (let i = 0; i < args.length; ++i)
        {
            const param = header.GetChildOrNull(i);
            if (param && this._isModuleScope(param.GetSymbol()))
            {
                continue;
            }
            if (param && isReferenceParam(param))
            {
                const copied = this._copied.get(args[i]);
                if (copied === undefined && isVectorComponent(args[i]))
                {
                    throw new Error("CjsFxOutputWGSL: a vector component passed to an out or inout parameter of a call inside an expression is not supported yet");
                }
                parts.push(`&${copied ?? this._lvalue(args[i])}`);
                continue;
            }
            parts.push(param ? this._coerced(args[i], param.GetSymbol().type) : this._expression(args[i]));
        }
        return `${this._nameOf(symbol)}(${parts.join(", ")})`;
    }

    /**
     * An HLSL intrinsic call.
     *
     * @param {string} name The intrinsic.
     * @param {ASTNode} node The call, typed with the result.
     * @param {ASTNode[]} args The arguments.
     * @returns {string} The expression.
     */
    _intrinsic(name, node, args)
    {
        if (["ddx", "ddy", "ddx_coarse", "ddy_coarse", "ddx_fine", "ddy_fine", "fwidth"].includes(name))
        {
            this._usesDerivatives = true;
        }
        const type = typeOf(node);
        const sameAs = arg => this._coerced(arg, type);
        switch (name)
        {
            case "mul":
            {
                const left = typeOf(args[0]);
                const right = typeOf(args[1]);
                // HLSL's vector/vector overload is a dot product. Other
                // shapes retain WGSL multiplication with HLSL conversions.
                const component = type.builtInType;
                const a = this._coerced(args[0], withComponent(left, component));
                const rightShape = left.IsVector() && right.IsVector() ? left : right;
                const b = this._coerced(args[1], withComponent(rightShape, component));
                return left.IsVector() && right.IsVector() ? `dot(${a}, ${b})` : `(${a} * ${b})`;
            }
            case "mad":
                return `(${sameAs(args[0])} * ${sameAs(args[1])} + ${sameAs(args[2])})`;
            case "rcp":
                return `(1.0 / ${sameAs(args[0])})`;
            case "fmod":
                return `(${sameAs(args[0])} % ${sameAs(args[1])})`;
            case "log10":
                return `(log(${sameAs(args[0])}) * 0.43429448190325176)`;
            case "any":
            case "all":
            {
                const argType = typeOf(args[0]);
                const bools = withComponent(argType, T.OP_BOOL);
                return `${name}(${this._coerced(args[0], bools)})`;
            }
            case "asfloat":
            case "asint":
            case "asuint":
            {
                const target = name === "asfloat" ? "f32" : name === "asint" ? "i32" : "u32";
                const width = typeOf(args[0]).width;
                return `bitcast<${width === 1 ? target : `vec${width}<${target}>`}>(${this._expression(args[0])})`;
            }
            case "distance":
            case "dot":
            {
                const shape = commonArgDimShape(args);
                const converted = args.map(arg => this._coerced(arg, shape));
                if (name === "dot" && shape.width === 1)
                {
                    // WGSL's dot takes vectors only; fxc multiplies two scalars.
                    return `(${converted[0]} * ${converted[1]})`;
                }
                return `${INTRINSICS.get(name)}(${converted.join(", ")})`;
            }
            case "length":
            case "cross":
            case "normalize":
            {
                // Arguments take the argument shape, not the (scalar) result's.
                const shape = withComponent(typeOf(args[0]), T.OP_FLOAT);
                return `${INTRINSICS.get(name)}(${args.map(arg => this._coerced(arg, shape)).join(", ")})`;
            }
            case "reflect":
            case "refract":
            case "faceforward":
            {
                // The result's shape, CommonArgDim's as the strict typing pass
                // corrects it (Carbon known defect CE-251): fxc splats a
                // scalar argument, so reflect(s, v) reflects (s, s, s).
                // refract's index stays scalar. WGSL's take vectors only, as
                // Metal's do, so an all-scalar call is refused.
                if (type.IsScalar())
                {
                    throw new Error(`CjsFxOutputWGSL: ${name} of scalars is not supported`);
                }
                const shape = withComponent(type, T.OP_FLOAT);
                const converted = args.map((arg, i) => this._coerced(arg, name === "refract" && i === 2 ? scalarOf(shape) : shape));
                return `${INTRINSICS.get(name)}(${converted.join(", ")})`;
            }
            case "transpose":
                // The argument keeps its own type: a non-square matrix's is the result's transposed.
                return `${INTRINSICS.get(name)}(${this._expression(args[0])})`;
            case "sign":
            {
                // HLSL's sign returns int; WGSL's returns the argument's type.
                const argType = typeOf(args[0]);
                return this._convert(`sign(${this._expression(args[0])})`, argType, type);
            }
            case "f16tof32":
                return this._f16tof32(args[0]);
            // @adapted WGSL's storageBarrier orders storage memory within the workgroup; D3D's device barrier, all groups.
            case "GroupMemoryBarrierWithGroupSync":
                return "workgroupBarrier()";
            case "DeviceMemoryBarrierWithGroupSync":
                return "storageBarrier()";
            case "AllMemoryBarrierWithGroupSync":
                return this._allMemoryBarrierWithGroupSync();
            case "GroupMemoryBarrier":
            case "DeviceMemoryBarrier":
            case "AllMemoryBarrier":
                // Refused, as the DXBC translator refuses a sync without threads_in_group.
                throw new Error(`CjsFxOutputWGSL: ${name} has no WGSL form: every WGSL barrier also synchronises the workgroup`);
            case "smoothstep":
                return this._smoothstep(args.map(sameAs), type);
            case "acos":
                return this._acos(sameAs(args[0]), type);
            case "pow":
                if (expandedPower(args[1]) !== null)
                {
                    return this._smallPower(sameAs(args[0]), type, expandedPower(args[1]));
                }
                return `pow(${sameAs(args[0])}, ${sameAs(args[1])})`;
            default:
                break;
        }
        const wgsl = INTRINSICS.get(name);
        if (wgsl === undefined)
        {
            throw new Error(`CjsFxOutputWGSL: intrinsic ${name} is not supported yet`);
        }
        return `${wgsl}(${args.map(sameAs).join(", ")})`;
    }

    /**
     * HLSL's `AllMemoryBarrierWithGroupSync`: group-shared and storage memory,
     * the two barriers the DXBC translator gives the same sync.
     *
     * @returns {string} The call.
     */
    _allMemoryBarrierWithGroupSync()
    {
        const name = "cjs_AllMemoryBarrierWithGroupSync";
        this._helpers.set(name, `fn ${name}()\n{\n    workgroupBarrier();\n    storageBarrier();\n}\n`);
        return `${name}()`;
    }

    /**
     * HLSL's `smoothstep(a, b, x)` as D3D computes it, `t = saturate((x - a) /
     * (b - a)); t * t * (3 - 2 * t)`, as a generated helper, one a width.
     * Native `smoothstep` in WGSL, GLSL ES and MSL is undefined unless
     * `a < b`; Carbon's Metal prints the native call
     * (Carbon known defect CE-254). Reversed edges follow from the formula.
     * Equal edges divide by zero, which D3D computes as an infinity (NaN at
     * `x == a`) that saturates to 1 where `x > a` and to 0 elsewhere; WGSL
     * leaves that division indeterminate, so the helper selects the step for
     * them.
     * Cost: every call pays the equal-edge step, two compares and up to two selects, even where native would agree.
     * Plausible, unverified: with a NaN or infinite operand it may differ from D3D, whose saturate makes NaN 0.
     *
     * @adapted D3D's result for every edge order; native smoothstep leaves reversed and equal edges undefined
     * @param {string[]} args a, b and x, converted to the result's type.
     * @param {Type} type The result's type, a float scalar or vector.
     * @returns {string} The call.
     */
    _smoothstep(args, type)
    {
        if (type.IsMatrix())
        {
            throw new Error("CjsFxOutputWGSL: smoothstep of a matrix is not supported yet");
        }
        const width = type.width;
        const name = `cjs_smoothstep_${width}`;
        if (!this._helpers.has(name))
        {
            const wgsl = width === 1 ? "f32" : `vec${width}<f32>`;
            const zero = width === 1 ? "0.0" : `${wgsl}(0.0)`;
            const one = width === 1 ? "1.0" : `${wgsl}(1.0)`;
            this._helpers.set(name, [
                `fn ${name}(a : ${wgsl}, b : ${wgsl}, x : ${wgsl}) -> ${wgsl}`,
                "{",
                `    let t = select(saturate((x - a) / (b - a)), select(${zero}, ${one}, x > a), a == b);`,
                "    return t * t * (3.0 - 2.0 * t);",
                "}",
                ""
            ].join("\n"));
        }
        return `${name}(${args.join(", ")})`;
    }

    /**
     * HLSL's `pow(x, 2)` and `pow(x, 4)` as fxc compiles them, as a
     * generated helper that reads x once: `x * x`, and `t = x * x; t * t`
     * (res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5,
     * res:/graphics/effect.dx11/managed/space/system/denoise1d). Native `pow`
     * is undefined for a negative base, which the squares are not; Carbon's
     * Metal prints the native call (EffectCompilerMetal.cpp:73-89; Carbon
     * known defect CE-295).
     *
     * @adapted fxc's multiplies; native pow is undefined for a negative base
     * @param {string} x The base, converted to the result's type.
     * @param {Type} type The result's type, a float scalar or vector.
     * @param {number} power 2 or 4.
     * @returns {string} The call.
     */
    _smallPower(x, type, power)
    {
        const width = type.width;
        const name = `cjs_pow${power}_${width}`;
        if (!this._helpers.has(name))
        {
            const wgsl = width === 1 ? "f32" : `vec${width}<f32>`;
            const body = power === 2 ? "    return x * x;" : "    let t = x * x;\n    return t * t;";
            this._helpers.set(name, `fn ${name}(x : ${wgsl}) -> ${wgsl}\n{\n${body}\n}\n`);
        }
        return `${name}(${x})`;
    }

    /**
     * HLSL's `acos(x)` as fxc expands it, as a generated helper, one a width:
     * `sqrt(1 - |x|)` times a cubic in `|x|` (Abramowitz and Stegun 4.4.45),
     * and `pi` minus that where `x < -x`, with fxc's float32 constants in its
     * order of operations, as the shipped
     * res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double
     * computes it. Native `acos` rounds differently; Carbon's Metal prints the
     * native call (EffectCompilerMetal.cpp:73-89; Carbon known defect CE-294).
     *
     * @adapted fxc's polynomial; native acos gives different float32 results
     * @param {string} x The argument, converted to the result's type.
     * @param {Type} type The result's type, a float scalar or vector.
     * @returns {string} The call.
     */
    _acos(x, type)
    {
        const width = type.width;
        const name = `cjs_acos_${width}`;
        if (!this._helpers.has(name))
        {
            const wgsl = width === 1 ? "f32" : `vec${width}<f32>`;
            const zero = width === 1 ? "0.0" : `${wgsl}(0.0)`;
            this._helpers.set(name, [
                `fn ${name}(x : ${wgsl}) -> ${wgsl}`,
                "{",
                "    let a = abs(x);",
                "    let s = sqrt(1.0 - a);",
                "    let p = ((a * -0.018729299306869507 + 0.07426100224256516) * a - 0.2121143937110901) * a + 1.5707287788391113;",
                `    return p * s + select(${zero}, s * p * -2.0 + 3.1415927410125732, x < -x);`,
                "}",
                ""
            ].join("\n"));
        }
        return `${name}(${x})`;
    }

    /**
     * HLSL's `f16tof32(uint[N] x)` (ParserState.cpp:83: float of x's
     * dimension): each component's low 16 bits read as an IEEE half, the high
     * 16 bits ignored. WGSL's `unpack2x16float(u32)` returns the low half in
     * `.x` and the high half in `.y`, so `.x` of each component is the HLSL
     * value. Carbon's Metal prelude defines `f16tof32` as a function for a
     * scalar and for a vector (MSLInclude.h:171-180); WGSL has no overloads,
     * so this generates one helper per width.
     *
     * @param {ASTNode} arg The argument.
     * @returns {string} The call.
     */
    _f16tof32(arg)
    {
        const argType = withComponent(typeOf(arg), T.OP_UINT);
        const width = argType.width;
        const name = `cjs_f16tof32_${width}`;
        if (!this._helpers.has(name))
        {
            if (width === 1)
            {
                this._helpers.set(name, `fn ${name}(x : u32) -> f32\n{\n    return unpack2x16float(x).x;\n}\n`);
            }
            else
            {
                const components = [];
                for (let i = 0; i < width; ++i)
                {
                    components.push(`unpack2x16float(x.${"xyzw"[i]}).x`);
                }
                this._helpers.set(name, `fn ${name}(x : vec${width}<u32>) -> vec${width}<f32>\n{\n    return vec${width}<f32>(${components.join(", ")});\n}\n`);
            }
        }
        return `${name}(${this._coerced(arg, argType)})`;
    }

    /**
     * HLSL's `sincos(x, out s, out c)` (ParserState.cpp:148: void, all three
     * float of x's dimension), a statement in WGSL as in Carbon's Metal
     * prelude, whose macro evaluates x once and assigns `s` and `c`
     * (MSLInclude.h:11). WGSL has `sin` and `cos` but no combined builtin. A
     * multi-component swizzle out is stored per component, as an assignment's.
     *
     * @param {ASTNode[]} args x, s and c.
     * @param {string} pad Indent.
     * @returns {string} The statements.
     */
    _sincos(args, pad)
    {
        const shape = withComponent(typeOf(args[0]), T.OP_FLOAT);
        const temp = `cjs_t${this._temps++}`;
        const inner = `${pad}    `;
        const store = (target, value) =>
        {
            const converted = this._convert(value, shape, typeOf(target));
            const swizzle = swizzleOf(target);
            if (swizzle !== null && swizzle.length > 1)
            {
                return this._swizzleStore(target, swizzle, converted, "", false, inner);
            }
            return `${inner}${this._lvalue(target)} = ${converted};`;
        };
        return [
            `${pad}{`,
            `${inner}let ${temp} = ${this._coerced(args[0], shape)};`,
            store(args[1], `sin(${temp})`),
            store(args[2], `cos(${temp})`),
            `${pad}}`
        ].join("\n");
    }

    // ---------------------------------------------------------------------
    // Names
    // ---------------------------------------------------------------------

    /**
     * The WGSL name of a symbol.
     *
     * @param {object} symbol The symbol.
     * @returns {string} The name.
     */
    _nameOf(symbol)
    {
        // The runtime finds a pixel stage's colour targets in a struct named
        // FragmentOutput (CjsWebgpuShaderAL GetFragmentOutputs).
        if (this._stage === "fragment" && symbol === this._entry.GetChild(0).GetSymbol().type.symbol && symbol !== null)
        {
            return "FragmentOutput";
        }
        const overload = this._overloadNames.get(symbol);
        if (overload !== undefined)
        {
            return overload;
        }
        return CjsFxWgslTypes.wgslName(symbol.name.ToString());
    }
}

// -------------------------------------------------------------------------
// Helpers
// -------------------------------------------------------------------------

/**
 * The WGSL names of the functions HLSL overloads. WGSL has no function
 * overloading (a module-scope name is declared once), so where a stage uses
 * more than one overload of a name, each is `Name__` plus its parameter types
 * joined with `_` in declaration order: the overload naming convention
 * `CarbonName__Discriminator`. Every other function
 * keeps its HLSL name. Only the functions the stage uses are grouped, as only
 * they are printed (`_writeFunction`); PatchShader's wrapper is left out, as
 * it prints as `main` (its name, from GetEntryPointName, is never printed).
 *
 * Each type is spelt by `Type.ToString` (Carbon's `Type::ToString`,
 * Type.cpp:452); `out` and `inout` are not part of the type, and a struct
 * array spells as its struct. The parameters that count are those whose
 * symbol's definition is the parameter node: every one the parser declared,
 * and the texture TextureFunctionConversionDX11's PatchFunctionHeaders pairs
 * with a `sampler2D` parameter; the resources EffectCompilerMetal's passes
 * add have none. A call needs no resolving here: the parser gave it the
 * overload's own symbol (Carbon's `LookupFunction`, SymbolTable.cpp:206, set
 * on the call at HLSLParser.y:198-213), so the call prints that overload's
 * name.
 *
 * @param {ASTNode} root The program.
 * @param {ASTNode} entry PatchShader's wrapper.
 * @returns {Map<object, string>} The name of each used overload's symbol.
 * @throws {Error} When a used overload's types cannot form a WGSL name (an array spells `float[2]`), or two used overloads take the same name.
 */
function OverloadedFunctionNames(root, entry)
{
    /** @type {Map<string, Map<object, ASTNode>>} */
    const byName = new Map();
    for (const node of root.GetChildren())
    {
        if (node === null || node === entry)
        {
            continue;
        }
        const header = node.GetNodeType() === N.NT_FUNCTION_DEFINITION ? node.GetChild(0) : node;
        if (header.GetNodeType() !== N.NT_FUNCTION_HEADER || !header.GetSymbol().used)
        {
            continue;
        }
        const name = header.GetSymbol().name.ToString();
        if (!byName.has(name))
        {
            byName.set(name, new Map());
        }
        byName.get(name).set(header.GetSymbol(), header);
    }
    const names = new Map();
    for (const [name, overloads] of byName)
    {
        if (overloads.size < 2)
        {
            continue;
        }
        const taken = new Set();
        for (const [symbol, header] of overloads)
        {
            const types = [];
            for (const param of header.GetChildren())
            {
                if (param.GetSymbol().definition !== param)
                {
                    continue;
                }
                const spelling = param.GetType().ToString();
                if (!/^[A-Za-z_][A-Za-z0-9_]*$/u.test(spelling))
                {
                    throw new Error(`CjsFxOutputWGSL: overloaded function ${name} has a parameter of type ${spelling}, which cannot form a WGSL name`);
                }
                types.push(spelling);
            }
            const wgsl = CjsFxWgslTypes.wgslName(`${name}__${types.join("_")}`);
            if (taken.has(wgsl))
            {
                throw new Error(`CjsFxOutputWGSL: two overloads of ${name} have the same WGSL name ${wgsl}`);
            }
            taken.add(wgsl);
            names.set(symbol, wgsl);
        }
    }
    return names;
}

/**
 * The symbols a statement tree assigns: assignment targets, increments and
 * decrements, and arguments passed to `out`/`inout` parameters, each by the
 * variable at the root of the target (`v.x = 1` assigns `v`).
 *
 * @param {ASTNode|null} node The tree.
 * @param {Set<object>} out Receives the symbols.
 * @returns {Set<object>} The symbols.
 */
function assignedSymbols(node, out)
{
    if (node === null)
    {
        return out;
    }
    const root = target =>
    {
        let current = target;
        while (current !== null && (current.GetNodeType() === N.NT_POSTFIX_EXPRESSION || (current.GetNodeType() === N.NT_EXPRESSION && current.GetToken() && current.GetToken().type === T.OP_LEFT_PAREN)))
        {
            current = current.GetChild(0);
        }
        if (current !== null && current.GetNodeType() === N.NT_VAR_IDENTIFIER && current.GetSymbol())
        {
            out.add(current.GetSymbol());
        }
    };
    const type = node.GetNodeType();
    const token = node.GetToken();
    if (type === N.NT_EXPRESSION && token && ASSIGNMENT.has(token.type))
    {
        root(node.GetChild(0));
    }
    if ((type === N.NT_POSTFIX_EXPRESSION || type === N.NT_PREFIX_EXPRESSION) && token && (token.type === T.OP_INC_OP || token.type === T.OP_DEC_OP))
    {
        root(node.GetChild(0));
    }
    if (type === N.NT_FUNCTION_CALL && node.GetSymbol() && node.GetSymbol().definition)
    {
        const definition = node.GetSymbol().definition;
        const header = definition.GetNodeType() === N.NT_FUNCTION_DEFINITION ? definition.GetChild(0) : definition;
        node.GetChildren().forEach((argument, i) =>
        {
            const param = header.GetChildOrNull(i);
            if (param && isReferenceParam(param))
            {
                root(argument);
            }
        });
    }
    if (type === N.NT_FUNCTION_CALL && intrinsicName(node) === "sincos")
    {
        root(node.GetChild(1));
        root(node.GetChild(2));
    }
    for (const child of node.GetChildren())
    {
        assignedSymbols(child, out);
    }
    return out;
}

/**
 * The name of the intrinsic a call invokes: a symbol with no definition, or
 * one the intrinsic table made. Null for a user function or a type constructor.
 *
 * @param {ASTNode} node The `NT_FUNCTION_CALL`.
 * @returns {string|null} The intrinsic's name.
 */
function intrinsicName(node)
{
    const symbol = node.GetSymbol();
    if (symbol === null || (symbol.definition !== null && !symbol.intrinsicType))
    {
        return null;
    }
    return symbol.name.ToString();
}

/**
 * A block with lines inserted after its opening brace.
 *
 * @param {string} block The block, braces included.
 * @param {string[]} lines The lines, indented.
 * @returns {string} The block.
 */
function withLeadingLines(block, lines)
{
    return lines.length === 0 ? block : block.replace(/^\{\n/u, `{\n${lines.map(line => `${line}\n`).join("")}`);
}

/**
 * The register of a symbol, or null.
 *
 * @param {object} symbol The symbol.
 * @returns {{ registerType: string, registerNumber: number }|null} The first register specifier.
 */
export function registerOf(symbol)
{
    for (const [, reg] of symbol.registerSpecifier)
    {
        return reg;
    }
    return null;
}

/**
 * The storage element stride of a buffer, or null without an element type.
 * HLSL packs structured-buffer elements tightly (4-byte members, no register
 * padding); WGSL's storage layout aligns `vec3` and `vec4` to 16 bytes, so
 * an element is accepted only where both layouts put every member at the
 * same offset.
 *
 * @param {Type} type A buffer type.
 * @returns {number|null} The stride in bytes.
 */
function structuredStride(type)
{
    const element = type.templateParameter;
    if (!element)
    {
        return null;
    }
    const tight = tightLayout(element);
    const wgsl = storageLayout(element);
    const stride = Math.ceil(wgsl.size / wgsl.align) * wgsl.align;
    if (tight.size !== stride || tight.offsets.some((offset, i) => offset !== wgsl.offsets[i]))
    {
        throw new Error(`CjsFxOutputWGSL: structured buffer element ${element.ToString()} lays out differently in HLSL and WGSL storage (offsets ${tight.offsets} against ${wgsl.offsets}), which is not supported yet`);
    }
    return tight.size;
}

/**
 * HLSL's tight structured-buffer layout of a type.
 *
 * @param {Type} type The type.
 * @returns {{ size: number, offsets: number[] }} Its size and, for a struct, each member's offset.
 */
function tightLayout(type)
{
    let size;
    const offsets = [];
    if (type.IsStruct())
    {
        size = 0;
        for (const memberNode of type.symbol.definition.GetChildren())
        {
            for (const nameNode of memberNode.GetChildren())
            {
                offsets.push(size);
                size += tightLayout(nameNode.GetSymbol().type).size;
            }
        }
    }
    else
    {
        size = type.width * Math.max(1, type.height) * 4;
    }
    for (let i = 0; i < type.arrayDimensions; ++i)
    {
        size *= type.arraySizes[i];
    }
    return { size, offsets };
}

/**
 * WGSL's storage-buffer layout of a type (WGSL spec, memory layout).
 *
 * @param {Type} type The type.
 * @returns {{ size: number, align: number, offsets: number[] }} Its size, alignment and member offsets.
 */
function storageLayout(type)
{
    const roundUp = (value, align) => Math.ceil(value / align) * align;
    let size;
    let align;
    const offsets = [];
    if (type.IsStruct())
    {
        size = 0;
        align = 4;
        for (const memberNode of type.symbol.definition.GetChildren())
        {
            for (const nameNode of memberNode.GetChildren())
            {
                const member = storageLayout(nameNode.GetSymbol().type);
                size = roundUp(size, member.align);
                offsets.push(size);
                size += member.size;
                align = Math.max(align, member.align);
            }
        }
        size = roundUp(size, align);
    }
    else if (type.IsMatrix())
    {
        // matCxR: C columns of vecR, R = `width` rows.
        const columnAlign = type.width === 2 ? 8 : 16;
        align = columnAlign;
        size = type.height * roundUp(type.width * 4, columnAlign);
    }
    else
    {
        align = type.width === 1 ? 4 : type.width === 2 ? 8 : 16;
        size = type.width * 4;
    }
    for (let i = 0; i < type.arrayDimensions; ++i)
    {
        size = roundUp(size, align) * type.arraySizes[i];
    }
    return { size, align, offsets };
}

/**
 * Whether an argument is one component of a vector (`v.y`, `v[i]`, a
 * matrix element `m[1][2]` or `m._m12`), which WGSL cannot take the
 * address of. An element of an array of vectors is not one. A swizzle of
 * more components is refused: it would be copied back per component.
 *
 * @param {ASTNode} node The argument.
 * @returns {boolean} True for one vector component.
 * @throws {Error} For a swizzle of more than one component.
 */
function isVectorComponent(node)
{
    if (node.GetNodeType() !== N.NT_POSTFIX_EXPRESSION)
    {
        return false;
    }
    const object = typeOf(node.GetChild(0));
    const swizzle = swizzleOf(node);
    const matrixMember = node.GetToken().type === T.OP_ID && object.IsMatrix() && object.arrayDimensions === 0;
    if ((swizzle !== null && swizzle.length > 1) || (matrixMember && !typeOf(node).IsScalar()))
    {
        throw new Error("CjsFxOutputWGSL: a swizzle of several components passed to an out or inout parameter is not supported yet");
    }
    return swizzle !== null || matrixMember || (node.GetToken().type === T.OP_LEFT_BRACKET && object.IsVector() && object.arrayDimensions === 0);
}

/**
 * The arguments of a user call that pass a vector component to an `out`
 * or `inout` parameter.
 *
 * @param {ASTNode} node The call.
 * @returns {ComponentCopy[]} The arguments to copy.
 */
function componentReferences(node)
{
    const symbol = node.GetSymbol();
    if (symbol === null || intrinsicName(node) !== null)
    {
        return [];
    }
    const header = symbol.definition.GetNodeType() === N.NT_FUNCTION_DEFINITION ? symbol.definition.GetChild(0) : symbol.definition;
    const copies = [];
    node.GetChildren().forEach((argument, i) =>
    {
        const param = header.GetChildOrNull(i);
        if (param && isReferenceParam(param) && isVectorComponent(argument))
        {
            copies.push({ argument, param });
        }
    });
    return copies;
}

/**
 * Whether a parameter is `out` or `inout`, passed in WGSL as a pointer.
 *
 * @param {ASTNode} param The `NT_FUNCTION_PARAMETER`.
 * @returns {boolean} True for `out` and `inout`.
 */
export function isReferenceParam(param)
{
    const token = param.GetToken();
    return token !== null && (token.type === T.OP_OUT || token.type === T.OP_INOUT);
}

const BASE_VERTEX = MetalSystemSemanticsType.Enum.base_vertex;
const BASE_INSTANCE = MetalSystemSemanticsType.Enum.base_instance;

/**
 * The WGSL attribute of a Metal system register (MetalSystemSemanticsType):
 * a builtin, or for a render target `@location(N)`.
 *
 * Divergence: `vertex_index` and
 * `instance_index` include the draw's base vertex and instance, where HLSL's
 * SV_VertexID and SV_InstanceID start at 0; WebGPU has no builtin to
 * subtract.
 *
 * @param {number} registerNumber The system semantic.
 * @returns {string} The attribute.
 */
function systemAttribute(registerNumber)
{
    const E = MetalSystemSemanticsType.Enum;
    if (registerNumber >= E.color_0 && registerNumber <= E.color_7)
    {
        return `@location(${registerNumber - E.color_0})`;
    }
    switch (registerNumber)
    {
        case E.position:
            return "@builtin(position)";
        case E.position_invariant:
            return "@builtin(position) @invariant";
        case E.front_facing:
            return "@builtin(front_facing)";
        case E.vertex_id:
            return "@builtin(vertex_index)";
        case E.instance_id:
            return "@builtin(instance_index)";
        case E.depth:
            return "@builtin(frag_depth)";
        case E.sample_id:
            return "@builtin(sample_index)";
        case E.thread_position_in_grid:
            return "@builtin(global_invocation_id)";
        case E.thread_position_in_threadgroup:
            return "@builtin(local_invocation_id)";
        case E.thread_index_in_threadgroup:
            return "@builtin(local_invocation_index)";
        case E.threadgroup_position_in_grid:
            return "@builtin(workgroup_id)";
        case E.threads_per_grid:
            // WGSL has only the workgroup count, not the thread count.
            break;
        default:
            break;
    }
    throw new Error(`CjsFxOutputWGSL: system semantic ${MetalSystemSemanticsType.getString(registerNumber)} has no WGSL attribute`);
}

/**
 * The type a node evaluates to; a threaded parameter's node carries none,
 * so its symbol's is used.
 *
 * @param {ASTNode} node The expression.
 * @returns {Type} The type.
 */
export function typeOf(node)
{
    const type = node.GetType();
    if (type.builtInType === 0 && type.symbol === null && node.GetSymbol())
    {
        return node.GetSymbol().type;
    }
    return type;
}

/**
 * A type's scalar.
 *
 * @param {Type} type The type.
 * @returns {Type} A scalar of its component type.
 */
export function scalarOf(type)
{
    const scalar = new Type();
    scalar.FromTokenType(type.builtInType);
    return scalar;
}

/**
 * A type's vector shape, without array or matrix.
 *
 * @param {Type} type The type.
 * @returns {Type} A vector of its width and component type.
 */
export function shapeOf(type)
{
    const shape = scalarOf(type);
    shape.width = type.width;
    return shape;
}

/**
 * The float shape HLSL gives the arguments of `dot` and `distance`: the
 * smallest non-scalar argument's width, each scalar splatted to it. fxc
 * compiles `dot(s, v)` with a float3 `v` to `dp3` of `s.xxx` and `v`,
 * and `dot(float4, float3)` to a `dp3`. Carbon types both arguments
 * `CommonArgDim` (ParserState.cpp:75-76), which keeps a scalar argument 0
 * (IntrinsicTypes.h:236-248, Carbon known defect CE-251), and records only
 * the scalar result (`DimIs<1, 1>`), so the strict typing pass cannot give
 * the printers this shape.
 *
 * @param {ASTNode[]} args The arguments.
 * @returns {Type} A float scalar or vector.
 */
export function commonArgDimShape(args)
{
    let width = 1;
    for (const arg of args)
    {
        const argWidth = typeOf(arg).width;
        if (argWidth > 1)
        {
            width = width === 1 ? argWidth : Math.min(width, argWidth);
        }
    }

    const shape = new Type();
    shape.FromTokenType(T.OP_FLOAT);
    shape.width = width;
    return shape;
}

/**
 * A type with another component type.
 *
 * @param {Type} type The type.
 * @param {number} builtInType The component token.
 * @returns {Type} The changed copy.
 */
export function withComponent(type, builtInType)
{
    const copy = type.Copy();
    copy.builtInType = builtInType;
    return copy;
}

/**
 * The number of elements one index of an array steps over: the product of
 * its sizes after the first (3 for `float4 a[2][3]`, 1 for one dimension).
 *
 * @param {Type} type An array type.
 * @returns {number} The element count.
 */
export function subArrayCount(type)
{
    let count = 1;
    for (let i = 1; i < type.arrayDimensions; ++i)
    {
        count *= type.arraySizes[i];
    }
    return count;
}

/**
 * The type of one index into an array: its first dimension dropped. Carbon's
 * `Type::GetIndexedType` lowers `arrayDimensions` but leaves `arraySizes` in
 * place (Type.cpp:619-626; Carbon known defect CE-253), so its
 * `float4 a[2][3]` element keeps the size 2; this shifts the sizes, as a
 * packing offset needs them.
 *
 * @param {Type} type An array type.
 * @returns {Type} The sub-array, or the element type for the last dimension.
 */
export function subArrayOf(type)
{
    const sub = type.Copy();
    sub.arrayDimensions--;
    sub.arraySizes.copyWithin(0, 1);
    return sub;
}

/**
 * Whether an assignable expression is a matrix row read, `matrixRow(m, i)`,
 * or a member, swizzle or element of one. PatchMatrixRows makes a row
 * `MatrixRow<height>LH<<width>>( m, x )` only as an assignment's target and
 * reads it everywhere else (its `rvalue`, EffectCompilerMetal.cpp:4506-4604), so an `out`
 * or `inout` argument `F(m[i])`, `F(m[i].x)` or an increment `m[i]++`
 * reaches the printers as a read: a column of a transpose, which no WGSL or
 * GLSL lvalue can name.
 *
 * @param {ASTNode} node The target.
 * @returns {boolean} Whether it writes into a matrix row.
 */
export function isMatrixRowRead(node)
{
    let object = node;
    while (object.GetNodeType() === N.NT_POSTFIX_EXPRESSION)
    {
        object = object.GetChild(0);
    }
    return isMatrixRowCall(object);
}

/**
 * Whether a node is PatchMatrixRows' read of a matrix row, the symbol-less
 * call `matrixRow(m, x)` it puts in place of `m[x]`
 * (EffectCompilerMetal.cpp:4506-4604).
 *
 * @param {ASTNode} node The node.
 * @returns {boolean} Whether it is that call.
 */
export function isMatrixRowCall(node)
{
    return node.GetNodeType() === N.NT_FUNCTION_CALL && node.GetSymbol() === null
        && node.GetToken().stringValue.ToString() === "matrixRow";
}

/**
 * Whether a node is PatchMatrixRows' write to a matrix row, the symbol-less
 * call `MatrixRow<height>LH<<width>>(m, x)` it puts in place of an assigned
 * `m[x]` (EffectCompilerMetal.cpp:4506-4604).
 *
 * @param {ASTNode} node The node.
 * @returns {boolean} Whether it is that call.
 */
export function isMatrixRowWriteCall(node)
{
    return node.GetNodeType() === N.NT_FUNCTION_CALL && node.GetSymbol() === null
        && node.GetToken().stringValue.ToString().startsWith("MatrixRow");
}

/**
 * Whether evaluating an expression may change state, so that printing it
 * twice could differ from HLSL's one evaluation. It may when it holds an
 * assignment, an increment or decrement, a method call (the counter, Append,
 * Consume and store methods; texture reads count too, as the printers do not
 * tell them apart), a call to a user function, or an intrinsic that is not
 * pure. An intrinsic is pure when its entry in Carbon's table returns a value
 * and declares no `out` parameter (ParserState.cpp:40-245): the void ones,
 * such as clip, sincos, the barriers and the Interlocked family, exist for
 * their effect, and modf declares its out (:122). A type constructor or cast
 * and PatchMatrixRows' row calls are pure.
 *
 * @param {ASTNode} node The expression.
 * @returns {boolean} Whether evaluating it twice could differ from once.
 */
export function mayHaveSideEffects(node)
{
    const type = node.GetNodeType();
    const token = node.GetToken() ? node.GetToken().type : 0;
    if (token === T.OP_INC_OP || token === T.OP_DEC_OP
        || (type === N.NT_EXPRESSION && ASSIGNMENT.has(token))
        || (type === N.NT_POSTFIX_EXPRESSION && token === T.OP_DOT && node.GetChild(1).GetNodeType() === N.NT_FUNCTION_CALL)
        || (type === N.NT_FUNCTION_CALL && !isPureCall(node)))
    {
        return true;
    }
    for (const child of node.GetChildren())
    {
        if (child !== null && mayHaveSideEffects(child))
        {
            return true;
        }
    }
    return false;
}

/**
 * Whether a call is a type constructor, PatchMatrixRows' row call or a pure
 * intrinsic (mayHaveSideEffects), leaving its arguments aside.
 *
 * @param {ASTNode} node The `NT_FUNCTION_CALL`.
 * @returns {boolean} Whether the call itself changes no state.
 */
function isPureCall(node)
{
    const symbol = node.GetSymbol();
    if (symbol === null)
    {
        return true;
    }
    if (!symbol.intrinsicType || symbol.intrinsicType(node, -1).builtInType === T.OP_VOID)
    {
        return false;
    }
    for (let i = 0; i < node.GetChildren().length; ++i)
    {
        if (symbol.intrinsicType(node, i).modifier === T.OP_OUT)
        {
            return false;
        }
    }
    return true;
}

/**
 * Collects target indices in evaluation order for capture into temporaries:
 * side-effecting indices for repeated assignments, or all dynamic selectors
 * when a call or earlier output write could change their values. Matrix row
 * selectors include the calls produced by PatchMatrixRows.
 *
 * @param {ASTNode} node The target.
 * @param {ASTNode[]} [out] Receives the indices.
 * @param {boolean} [captureDynamic] Include pure dynamic selectors that could read a changed value later.
 * @returns {ASTNode[]|null} The indices, or null when something other than an index may have side effects.
 */
export function sideEffectIndices(node, out = [], captureDynamic = false)
{
    const type = node.GetNodeType();
    const token = node.GetToken() ? node.GetToken().type : 0;
    if ((type === N.NT_POSTFIX_EXPRESSION && token === T.OP_LEFT_BRACKET) || isMatrixRowCall(node) || isMatrixRowWriteCall(node))
    {
        if (sideEffectIndices(node.GetChild(0), out, captureDynamic) === null)
        {
            return null;
        }
        const index = node.GetChild(1);
        if (captureDynamic ? index.GetNodeType() !== N.NT_CONSTANT : mayHaveSideEffects(index))
        {
            out.push(index);
        }
        return out;
    }
    if ((type === N.NT_POSTFIX_EXPRESSION && token === T.OP_ID) || (type === N.NT_EXPRESSION && (token === T.OP_LEFT_PAREN || token === 0)))
    {
        return sideEffectIndices(node.GetChild(0), out, captureDynamic);
    }
    return mayHaveSideEffects(node) ? null : out;
}

/**
 * The swizzle a target writes, or null when it is not a swizzle.
 *
 * @param {ASTNode} node The target.
 * @returns {string|null} The components.
 */
function swizzleOf(node)
{
    if (node.GetNodeType() !== N.NT_POSTFIX_EXPRESSION || node.GetToken().type !== T.OP_ID)
    {
        return null;
    }
    const objectType = typeOf(node.GetChild(0));
    if (!objectType.IsScalarOrVector() || objectType.IsMatrix() || objectType.width === 1)
    {
        return null;
    }
    return node.GetToken().stringValue.ToString();
}

/**
 * An HLSL swizzle letter as WGSL's `xyzw`; WGSL allows `rgba` too, but not
 * mixed sets, so one set is used throughout.
 *
 * @param {string} letter The letter.
 * @returns {string} Its `xyzw` letter.
 */
export function normaliseComponent(letter)
{
    const at = "rgba".indexOf(letter);
    return at >= 0 ? "xyzw"[at] : letter;
}

/**
 * Whether an expression is the literal zero: the one scalar a matrix cast
 * gives the same matrix whether it fills or makes a diagonal.
 *
 * @param {ASTNode} node The expression.
 * @returns {boolean} True for a literal 0.
 */
export function isLiteralZero(node)
{
    if (node.GetNodeType() !== N.NT_CONSTANT || ![ T.OP_FLOAT_CONST, T.OP_INT_CONST ].includes(node.GetToken().type))
    {
        return false;
    }
    const value = node.GetToken().type === T.OP_INT_CONST
        ? integerLiteralBits(integerLiteralDigits(node))
        : Number(node.GetToken().stringValue.ToString().replace(/[fFhHlL]$/u, ""));
    return value === 0;
}

/**
 * The literal exponents expanded into multiplies to match fxc's lowering are 2 and 4. Other
 * exponents, and any that is not a literal, stay a native `pow`.
 *
 * @param {ASTNode} node The exponent argument.
 * @returns {number|null} 2 or 4, or null.
 */
export function expandedPower(node)
{
    if (node.GetNodeType() !== N.NT_CONSTANT || ![ T.OP_FLOAT_CONST, T.OP_INT_CONST ].includes(node.GetToken().type))
    {
        return null;
    }
    const value = node.GetToken().type === T.OP_INT_CONST
        ? integerLiteralBits(integerLiteralDigits(node))
        : Number(node.GetToken().stringValue.ToString().replace(/[fFhHlL]$/u, ""));
    return value === 2 || value === 4 ? value : null;
}

/**
 * A literal in WGSL form: no `h`/`l` suffixes, no octal.
 *
 * @param {ASTNode} node The `NT_CONSTANT`.
 * @returns {string} The literal.
 */
export function literal(node)
{
    const token = node.GetToken();
    const text = token.stringValue.ToString();
    switch (token.type)
    {
        case T.OP_FLOAT_CONST:
        {
            const plain = text.replace(/[fFhHlL]$/u, "");
            return /[.eE]/u.test(plain) ? plain : `${plain}.0`;
        }
        case T.OP_INT_CONST:
            return integerLiteral(node);
        case T.OP_BOOL_CONST:
            return text;
        default:
            throw new Error(`CjsFxOutputWGSL: literal ${text} is not supported`);
    }
}

/**
 * An integer literal in WGSL, of the type the tree gives it
 * (TypeConversionStrict): `u` for a uint and `i` for an int, so that a
 * constant expression is evaluated in 32 bits, never as an abstract int.
 * A hexadecimal literal stays hexadecimal; an octal one, which WGSL lacks, is
 * written in decimal. An int whose bits set the sign (an unsuffixed decimal
 * above 2147483647) is written as its negative value, as HLSL reads it;
 * WGSL has no literal for -2147483648, so that one is a subtraction. A
 * constant a pass made without a type is written without a suffix.
 *
 * @param {ASTNode} node The `NT_CONSTANT`.
 * @returns {string} The literal.
 */
function integerLiteral(node)
{
    const digits = integerLiteralDigits(node);
    const bits = integerLiteralBits(digits);
    const hex = /^0[xX]/u.test(digits);
    switch (typeOf(node).builtInType)
    {
        case T.OP_UINT:
            return hex ? `${digits}u` : `${bits}u`;
        case T.OP_INT:
        {
            const value = bits | 0;
            if (value === -2147483648)
            {
                return "(-2147483647i - 1i)";
            }
            if (value < 0)
            {
                return `(-${-value}i)`;
            }
            return hex ? `${digits}i` : `${value}i`;
        }
        default:
            return String(bits);
    }
}

/**
 * An integer literal's digits: its token text without the `u`/`l` suffix.
 * Carbon's printers write the token text as it is (OutputHLSL.cpp:786-787,
 * 1319-1320) and leave the value to the next compiler.
 *
 * @param {ASTNode} node The `NT_CONSTANT`.
 * @returns {string} The digits, with any `0x` prefix.
 */
export function integerLiteralDigits(node)
{
    return node.GetToken().stringValue.ToString().replace(/[uUlL]+$/u, "");
}

/**
 * An integer literal's 32 bits, read from its token text as HLSL reads it:
 * `0x` hexadecimal, a leading `0` octal, otherwise decimal. Carbon's
 * ParseNumber is not used: it clamps to a 32-bit signed long, so
 * `0xFFFFFFFF` would read as 2147483647. HLSL refuses a literal wider than
 * 32 bits, and a leading-zero literal with an 8 or 9 in it, so this throws
 * for both.
 *
 * A value above 2^53 reads inexactly, but still above 0xFFFFFFFF.
 *
 * @param {string} digits The literal's digits (integerLiteralDigits).
 * @returns {number} The bits, 0 to 0xFFFFFFFF.
 */
export function integerLiteralBits(digits)
{
    let value;
    if (/^0[xX][0-9a-fA-F]+$/u.test(digits) || /^[1-9][0-9]*$/u.test(digits))
    {
        value = Number(digits);
    }
    else if (/^0[0-7]*$/u.test(digits))
    {
        value = parseInt(digits, 8);
    }
    else
    {
        throw new Error(`CjsFxOutputWGSL: ${digits} is not an HLSL integer literal`);
    }

    if (value > 0xFFFFFFFF)
    {
        throw new Error(`CjsFxOutputWGSL: the integer literal ${digits} does not fit in 32 bits`);
    }
    return value;
}

/**
 * The types of a struct's members, in declaration order, as `_writeStruct`
 * writes them.
 *
 * @param {Type} type The struct type.
 * @returns {Type[]} Each member's type.
 */
export function structMemberTypes(type)
{
    const members = [];
    for (const memberNode of type.symbol.definition.GetChildren())
    {
        for (const nameNode of memberNode.GetChildren())
        {
            members.push(nameNode.GetSymbol().type);
        }
    }
    return members;
}

/**
 * A node's type name, for messages.
 *
 * @param {ASTNode} node The node.
 * @returns {string} The name.
 */
export function nodeName(node)
{
    for (const [name, value] of Object.entries(N))
    {
        if (value === node.GetNodeType())
        {
            return name;
        }
    }
    return String(node.GetNodeType());
}

/**
 * A single HLSL matrix selector as column-then-row target indices. Carbon's
 * ComputeMemberType accepts zero-based _mRC and one-based _RC selectors
 * (shadercompiler/ParserUtils.cpp:353-436); both targets store logical columns.
 * Multi-component matrix swizzles remain unsupported.
 *
 * @param {string} text The matrix expression, evaluated once.
 * @param {string} field The HLSL member.
 * @returns {string} Its scalar element.
 */
export function scalarMatrixMember(text, field)
{
    const zeroBased = /^_m([0-3])([0-3])$/u.exec(field);
    const oneBased = /^_([1-4])([1-4])$/u.exec(field);
    const indices = zeroBased || oneBased;
    if (indices === null)
    {
        throw new Error(`matrix member ${field} is not supported yet`);
    }
    const base = zeroBased ? 0 : 1;
    return `${text}[${Number(indices[2]) - base}][${Number(indices[1]) - base}]`;
}
