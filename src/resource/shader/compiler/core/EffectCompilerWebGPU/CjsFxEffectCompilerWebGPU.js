// Not in Carbon: the WebGPU target, the driver's PLATFORM_WEBGPU.
// Modelled on EffectCompilerMetal.cpp's CompileEffect, whose
// target-independent passes it runs unchanged; it replaces only what is
// Metal's own:
//
// - texture access stays DX10 methods, converted as the DX11 compiler does
//   (EffectCompilerDX11.cpp:1221-1223), not rewritten to Metal's;
// - samplers with static state are bound like any other, as DX11 binds
//   them, where Metal makes them `constexpr` (the runtime has no static
//   samplers);
// - constants are laid out by HLSL's cbuffer packing (CjsFxHlslPacking.js),
//   not CalculateSizeAndOffset's MSL rules, so the bytes the engine uploads
//   mean what they mean to D3D;
// - the stage program is WGSL from CjsFxOutputWGSL, and each pass carries
//   the runtime's binding block.
//
// The bindings are stage-scoped in group 0, numbered densely in the order
// the stages declare them, as the runtime's own translator does. Varyings
// take `@location`s by semantic, numbered for the pass in the order first
// seen, so the vertex outputs and pixel inputs agree.

import { writeBackendBlock } from "../../../../format/index.js";
import { InlineString } from "../InlineString.js";
import { HLSLParserTokens } from "../hlslParserTokens.js";
import { ParserState } from "../ParserState/ParserState.js";
import { PreprocessorDefine } from "../ParserState/PreprocessorDefine.js";
import { SortProgramNodes, MarkUsedSymbols } from "../ParserUtils/parserUtils.js";
import { TransferSRGBToTexturesDX11, ConvertTextureFunctionsDX11, MergeSamplers } from "../TextureFunctionConversionDX11/index.js";
import { TypeConversionStrict, TypeCommonArgDimCalls } from "./typeConversionStrict.js";
import { Constant } from "../EffectData/Constant.js";
import { Annotation } from "../EffectData/Annotation.js";
import { ParameterAnnotation } from "../EffectData/ParameterAnnotation.js";
import { StageInput } from "../EffectData/StageInput.js";
import { Pass } from "../EffectData/Pass.js";
import { Technique } from "../EffectData/Technique.js";
import {
    CollectFunctions, CollectGlobals, AssignDeviceSpaceToSymbols, AddUsedGlobalsAsFunctionParams,
    StripSemanticsInsideStucts, PatchMatrixRows, ParseShaderName, GetThreadGroupSize,
    RemapSystemSemanticsDXtoMetal, PatchShader, PrepareVertexFunction, PrepareFragmentFunction,
    PrepareKernelFunction, AutoAssignRegisters, GetStageDataForNode,
    MakeEffectAnnotationFromSymbolAnnotation, callsTraceRay, ReplaceFloatModulo, ReadPassState,
    CjsFxWithMessages
} from "../EffectCompilerMetal/EffectCompilerMetal.js";
import { ShaderConstants } from "../ShaderConstants.js";
import { CjsFxHlslPacking } from "./CjsFxHlslPacking.js";
import { CjsFxOutputWGSL } from "./CjsFxOutputWGSL.js";
import { ASTNode } from "../ASTNode/ASTNode.js";
import { Symbol } from "../SymbolTable/Symbol.js";
import { EffectCompilerMetal } from "../EffectCompilerMetal/EffectCompilerMetal.js";

const T = HLSLParserTokens;
const N = ASTNode.ASTNodeType;

/** The WGSL stage, and the backend block's visibility, of each stage type. */
const STAGE_KIND = new Map([
    [StageInput.InputStageType.VERTEX_STAGE, "vertex"],
    [StageInput.InputStageType.PIXEL_STAGE, "fragment"],
    [StageInput.InputStageType.COMPUTE_STAGE, "compute"]
]);

/**
 * The WebGPU target: compiles one permutation of an effect into
 * `EffectData`, each stage's program being WGSL, each pass carrying its
 * binding block. Implements the driver's compiler interface (`Create`,
 * `CompileEffect`), as `EffectCompilerMetal` does.
 *
 * Modelled on: EffectCompilerMetal (trinity/shadercompiler/EffectCompilerMetal.h:75)
 * Modelled on: EffectCompilerDX11 (trinity/shadercompiler/EffectCompilerDX11.h:9)
 */
export class CjsFxEffectCompilerWebGPU
{
    /** Stable name independent of minification; no registry is required. */
    static className = "CjsFxEffectCompilerWebGPU";

    /** The driver's globals. */
    _session = null;

    /**
     * @param {import("../ShaderCompiler/ShaderCompilerSession.js").ShaderCompilerSession} session The compile.
     */
    constructor(session)
    {
        this._session = session;
    }

    /**
     * Nothing to set up: the target runs no tool.
     *
     * @returns {boolean} True.
     */
    Create()
    {
        return true;
    }

    /**
     * Parses `source` with the permutation's defines, rewrites the tree as
     * EffectCompilerMetal does up to its Metal-only passes, and fills
     * `result` with every technique's passes, each stage's WGSL and its
     * bindings.
     *
     * @param {InlineString} source The effect source; its buffer holds Carbon's leading newline before `source.start`.
     * @param {import("../Macro.js").Macro[]} defines The permutation's defines.
     * @param {import("../EffectData/EffectData.js").EffectData} result Receives the techniques and parameter annotations.
     * @returns {boolean} False after an error, which is in the session's messages.
     */
    CompileEffect(source, defines, result)
    {
        return CjsFxWithMessages(this._session.messages, () => this._CompileEffect(source, defines, result));
    }

    /**
     * The body of `CompileEffect`.
     *
     * @param {InlineString} source The effect source.
     * @param {import("../Macro.js").Macro[]} defines The permutation's defines.
     * @param {import("../EffectData/EffectData.js").EffectData} result Receives the effect.
     * @returns {boolean} False after an error.
     */
    _CompileEffect(source, defines, result)
    {
        const state = new ParserState(source, { includeHandler: this._session.includeHandler, messages: this._session.messages });
        for (const it of defines)
        {
            const d = new PreprocessorDefine();
            d.location.fileName = InlineString.makeInlineString("");
            d.location.lineNumber = 0;
            d.value = InlineString.makeInlineString(it.value);
            state.defines.set(InlineString.makeInlineString(it.name).ToString(), d);
        }

        if (!state.Parse())
        {
            return false;
        }

        // WGSL and GLSL convert nothing implicitly: give the tree HLSL's
        // types before any pass or printer reads them, while its nodes are
        // still in source order.
        TypeConversionStrict(state);

        const root = state.GetTree();
        SortProgramNodes(root);

        ReplaceFloatModulo(state);
        // Its fmod calls are typed by Carbon's CommonArgDim
        // (Carbon known defect CE-251).
        TypeCommonArgDimCalls(state);

        TransferSRGBToTexturesDX11(state);
        ConvertTextureFunctionsDX11(state);
        MergeSamplers(state);

        /** @type {Map<object, import("../ASTNode/ASTNode.js").ASTNode>} */
        const functions = new Map();
        /** @type {import("../ASTNode/ASTNode.js").ASTNode[]} */
        const globals = [];

        // Each top-level declaration's position, to keep the globals in
        // declaration order when BindStaticSamplers adds to them.
        const declarationOrder = new Map();
        root.GetChildren().forEach((node, index) =>
        {
            if (node !== null)
            {
                for (const child of node.GetChildren())
                {
                    declarationOrder.set(child, index);
                }
            }
        });

        CollectFunctions(state, functions);
        CollectGlobals(state, functions, globals);
        BindStaticSamplers(state, globals, declarationOrder);

        if (callsTraceRay(state, functions))
        {
            throw new Error("CjsFxEffectCompilerWebGPU: TraceRay is not supported (ray tracing)");
        }

        AssignDeviceSpaceToSymbols(state.GetTree());

        if (globals.length !== 0)
        {
            AddUsedGlobalsAsFunctionParams(functions, globals);
            KeepDeclaredRegisters(functions, globals);
            for (const it of globals)
            {
                if (it.GetType().symbol)
                {
                    StripSemanticsInsideStucts(it.GetType().symbol.definition);
                }
            }
        }

        PatchMatrixRows(state, state.GetTree());
        TypeConstructorTransposes(state, state.GetTree());

        // CollectGlobals' struct, found as Carbon's CollectStageConstants finds it.
        const globalsStructs = new Set();
        for (const node of state.GetTree().GetChildren())
        {
            if (node && node.GetNodeType() === N.NT_STRUCT && node.GetSymbol() && node.GetSymbol().name.Equals__Chars("GlobalsData"))
            {
                globalsStructs.add(node.GetSymbol());
            }
        }

        const techniqueNodes = [];
        state.GetTree().FindNodes(N.NT_TECHNIQUE, techniqueNodes);
        if (techniqueNodes.length === 0)
        {
            this._session.messages.AddMessage("\\memory(0): error X0000: No technique found");
            return false;
        }

        for (const techniqueNode of techniqueNodes)
        {
            const technique = new Technique();
            technique.name = techniqueNode.GetToken().stringValue.ToString();

            for (let passIx = 0; passIx < techniqueNode.GetChildrenCount(); ++passIx)
            {
                const passNode = techniqueNode.GetChild(passIx);
                if (passNode.GetNodeType() === N.NT_LIBRARY)
                {
                    throw new Error("CjsFxEffectCompilerWebGPU: ray-tracing libraries are not supported");
                }
                if (passNode.GetNodeType() !== N.NT_PASS)
                {
                    continue;
                }
                const outPass = new Pass();
                const passData = this._CreatePassData();
                for (let stateIx = 0; stateIx < passNode.GetChildrenCount(); ++stateIx)
                {
                    const stateNode = passNode.GetChild(stateIx);
                    if (stateNode.GetNodeType() === N.NT_STATE_ASSIGNMENT)
                    {
                        ReadPassState(state, stateNode, outPass);
                        continue;
                    }
                    if (stateNode.GetNodeType() !== N.NT_SHADER_ASSIGNMENT)
                    {
                        continue;
                    }
                    const stage = this._CompileStage(state, stateNode, result, globalsStructs, passData);
                    if (stage === null)
                    {
                        return false;
                    }
                    outPass.stages.push(stage);
                }
                outPass.backendBlock = this._WritePassBlock(passData);
                technique.passes.push(outPass);
            }

            result.techniques.push(technique);
        }

        return true;
    }

    /**
     * One stage of a pass: PatchShader's wrapper, its registers, its WGSL
     * and its stage data. The wrapper is removed from the tree afterwards, as
     * EffectCompilerMetal does.
     *
     * @param {ParserState} state The parse.
     * @param {import("../ASTNode/ASTNode.js").ASTNode} shaderNode The pass's `NT_SHADER_ASSIGNMENT`.
     * @param {import("../EffectData/EffectData.js").EffectData} result Receives parameter annotations.
     * @param {Set<object>} globalsStructs The struct symbols laid out over used members.
     * @param {object} passData What the pass's stages accumulate, from `_CreatePassData`.
     * @returns {StageInput|null} The stage, or null after an error.
     */
    _CompileStage(state, shaderNode, result, globalsStructs, passData)
    {
        const stage = new StageInput();
        const stageType = { value: stage.type };
        if (!ParseShaderName(shaderNode.GetToken().stringValue, stageType))
        {
            state.ShowMessage__Location(shaderNode.GetToken().fileLocation, ParserState.ErrorCode.EC_INVALID_STATE, shaderNode.GetToken().stringValue.ToString());
            return null;
        }
        stage.type = stageType.value;

        const callNode = shaderNode.GetChild(1);
        if (callNode.GetSymbol() === null)
        {
            return null;
        }

        GetThreadGroupSize(stage, state, callNode);
        RemapSystemSemanticsDXtoMetal(callNode);

        const kind = STAGE_KIND.get(stage.type);
        let patchShaderType;
        switch (stage.type)
        {
            case StageInput.InputStageType.VERTEX_STAGE:
                patchShaderType = EffectCompilerMetal.PatchShaderType.VERTEX;
                break;
            case StageInput.InputStageType.PIXEL_STAGE:
                patchShaderType = EffectCompilerMetal.PatchShaderType.PIXEL;
                break;
            case StageInput.InputStageType.COMPUTE_STAGE:
                patchShaderType = EffectCompilerMetal.PatchShaderType.COMPUTE;
                break;
            default:
                state.ShowMessage__Location(shaderNode.GetLocation(), ParserState.ErrorCode.EC_CUSTOM_ERROR, "Shader type %i is not supported by WebGPU", stage.type);
                return null;
        }

        const patchedShader = PatchShader(patchShaderType, callNode, state);
        if (!patchedShader)
        {
            return null;
        }
        callNode.SetSymbol(patchedShader.GetChild(0).GetSymbol());

        switch (stage.type)
        {
            case StageInput.InputStageType.VERTEX_STAGE:
                PrepareVertexFunction(stage, callNode);
                break;
            case StageInput.InputStageType.PIXEL_STAGE:
                PrepareFragmentFunction(stage, callNode);
                break;
            default:
                PrepareKernelFunction(stage, callNode);
                break;
        }

        if (!AutoAssignRegisters(state, callNode))
        {
            return null;
        }

        state.GetSymbolTable().ResetUsedFlag();
        state.ResetPragmaUsage();
        MarkUsedSymbols(callNode, state);

        const text = this._PrintStage(state, stage, kind, patchedShader, globalsStructs, passData);
        stage.shaderData = text;
        stage.source = text;

        if (!CollectConstants(state, stage, result.annotations, globalsStructs))
        {
            return null;
        }
        if (!GetStageDataForNode(state, stage, patchedShader.GetChild(0), result.annotations))
        {
            return null;
        }

        // Bug (EffectCompilerMetal.cpp:5145, :5262; Carbon known defect
        // CE-107): Metal stages read the wrapper's annotations, of which it
        // has none. The WebGPU target follows Metal.
        stage.annotations.annotations.clear();
        const wrapper = callNode.GetSymbol();
        if (wrapper && wrapper.annotations)
        {
            for (const a of wrapper.annotations)
            {
                const annotation = new Annotation();
                if (MakeEffectAnnotationFromSymbolAnnotation(a, annotation, { value: false }, { value: false }))
                {
                    stage.annotations.annotations.set(a.name.ToString(), annotation);
                }
            }
        }

        const root = state.GetTree();
        for (let n = 0; n < root.GetChildrenCount(); ++n)
        {
            if (root.GetChild(n) === patchedShader)
            {
                root.RemoveChild(n);
                break;
            }
        }
        return stage;
    }

    /**
     * What a pass's stages accumulate while they print.
     *
     * @returns {{ bindings: object[], locations: Map<string, number> }} The pass's bindings and its varying locations by semantic.
     */
    _CreatePassData()
    {
        return { bindings: [], locations: new Map() };
    }

    /**
     * The pass's backend block.
     *
     * @param {{ bindings: object[] }} passData From `_CreatePassData`, after the stages.
     * @returns {Uint8Array|null} The block, or null with nothing to bind.
     */
    _WritePassBlock(passData)
    {
        const { bindings } = passData;
        return bindings.length === 0 ? null : writeBackendBlock({ bindGroups: [{ group: 0, bindings }], transforms: [] });
    }

    /**
     * One stage's program text.
     *
     * @param {ParserState} state The parse, with this stage's symbols marked used.
     * @param {StageInput} stage The stage.
     * @param {"vertex"|"fragment"|"compute"} kind Its kind.
     * @param {import("../ASTNode/ASTNode.js").ASTNode} entry PatchShader's wrapper.
     * @param {Set<object>} globalsStructs The struct symbols laid out over used members.
     * @param {{ bindings: object[], locations: Map<string, number> }} passData From `_CreatePassData`.
     * @returns {string} The program.
     */
    _PrintStage(state, stage, kind, entry, globalsStructs, passData)
    {
        const { bindings, locations } = passData;
        const printer = new CjsFxOutputWGSL({
            state,
            stage: kind,
            threadGroupSize: stage.threadGroupSize,
            entry,
            globalsStructs,
            bind: resource =>
            {
                const binding = bindings.length;
                bindings.push({
                    resourceKind: resource.kind,
                    registerSpace: 0,
                    binding,
                    visibility: [kind],
                    registerIndex: resource.registerIndex,
                    structureStride: resource.structureStride ?? undefined,
                    arrayLayerCount: 0,
                    type: resource.type,
                    // Integer texture loads require the matching sample type in the WebGPU layout.
                    ...(resource.type.startsWith("texture_depth_") ? { texture: { sampleType: "depth" } } : {}),
                    ...(resource.type.startsWith("texture_") && resource.type.endsWith("<u32>") ? { texture: { sampleType: "uint" } } : {}),
                    ...(resource.type.startsWith("texture_") && resource.type.endsWith("<i32>") ? { texture: { sampleType: "sint" } } : {}),
                    // WebGPU binds a WGSL sampler_comparison only through a
                    // "comparison" sampler layout entry; the block's default is "filtering".
                    ...(resource.type === "sampler_comparison" ? { sampler: { type: "comparison" } } : {}),
                    generatedSymbol: resource.name,
                    transformId: ""
                });
                return binding;
            },
            location: semantic =>
            {
                const key = /\d$/u.test(semantic) ? semantic : `${semantic}0`;
                if (!locations.has(key))
                {
                    locations.set(key, locations.size);
                }
                return locations.get(key);
            }
        });
        return printer.Write();
    }
}

/**
 * Moves the samplers CollectGlobals left at module scope as `constexpr`
 * (static state, EffectCompilerMetal.cpp CollectGlobals) into the globals,
 * so they are threaded and bound like dynamic samplers; their state is
 * recorded in the stage's samplers as DX11 records it. The globals stay in
 * declaration order, which AutoAssignRegisters' slot order depends on.
 *
 * @param {ParserState} state The parse.
 * @param {import("../ASTNode/ASTNode.js").ASTNode[]} globals CollectGlobals' globals; the samplers are added.
 * @param {Map<object, number>} declarationOrder Each top-level node's index before CollectGlobals.
 */
function BindStaticSamplers(state, globals, declarationOrder)
{
    const root = state.GetTree();
    for (let i = 0; i < root.GetChildrenCount(); ++i)
    {
        const node = root.GetChild(i);
        if (node === null || node.GetNodeType() !== N.NT_VAR_DECLARATION_LIST || node.GetChildrenCount() !== 1)
        {
            continue;
        }
        const nameNode = node.GetChild(0);
        const symbol = nameNode.GetSymbol();
        if (!symbol || symbol.addressSpace !== Symbol.AddressSpace.Constexpr || !symbol.type.IsSampler())
        {
            continue;
        }
        symbol.addressSpace = Symbol.AddressSpace.None;
        const position = declarationOrder.get(nameNode);
        const before = globals.findIndex(global => declarationOrder.has(global) && declarationOrder.get(global) > position);
        globals.splice(before < 0 ? globals.length : before, 0, nameNode);
        root.RemoveChild(i);
        --i;
    }
}

/**
 * Gives the parameters AddUsedGlobalsAsFunctionParams threads for a global
 * the `t`, `s` and `u` registers the global declares.
 *
 * Carbon's AddUsedGlobalsAsFunctionParams (EffectCompilerMetal.cpp:561)
 * makes each parameter a new symbol without the global's registers, so
 * AutoAssignRegisters gives every resource a Metal slot of its own choosing,
 * and the stage records that slot. The WebGPU runtime binds engine-supplied
 * resources (a skinned mesh's bone buffer) by their HLSL register, so the
 * declared register is kept; an undeclared one still takes the first free
 * slot, as D3D assigns it.
 *
 * @param {Map<object, import("../ASTNode/ASTNode.js").ASTNode>} functions CollectFunctions' functions.
 * @param {import("../ASTNode/ASTNode.js").ASTNode[]} globals The globals.
 */
function KeepDeclaredRegisters(functions, globals)
{
    const declared = new Map();
    for (const global of globals)
    {
        const symbol = global.GetSymbol();
        for (const [profile, reg] of symbol.registerSpecifier)
        {
            if (reg.registerType === "t" || reg.registerType === "s" || reg.registerType === "u")
            {
                declared.set(symbol.name.ToString(), [profile, reg]);
                break;
            }
        }
    }
    for (const definition of functions.values())
    {
        for (const param of definition.GetChild(0).GetChildren())
        {
            const symbol = param.GetSymbol();
            const found = declared.get(symbol.name.ToString());
            if (found && symbol.registerSpecifier.size === 0)
            {
                symbol.registerSpecifier.set(found[0], found[1].Copy());
            }
        }
    }
}

/**
 * Gives each `transpose` PatchMatrixRows wraps around a matrix constructor the
 * constructor's type, and the constructor the transposed type.
 *
 * Carbon's PatchMatrixRows (EffectCompilerMetal.cpp) types that `transpose`
 * as the transposed matrix, for the Metal printer, which swaps every matrix
 * type's dimensions. The WGSL and GLSL printers keep HLSL's rows by columns,
 * and their constructors take columns, so `float3x4( r0, r1, r2 )` is the
 * transpose of a matrix whose columns are the three rows: the constructor
 * takes the transposed type and the `transpose` the original. Without this a
 * non-square constructor printed as `mat4x3( r0, r1, r2 )`, four vec3 columns
 * given three vec4s, and its value took two truncating conversions. The
 * `transpose` is resolved again for its argument's new type, as
 * PatchMatrixRows resolves it. A square constructor's types do not change.
 *
 * @adapted WGSL and GLSL constructors take columns; Carbon's Metal printer swaps every matrix's dimensions.
 * @param {ParserState} state The parse.
 * @param {import("../ASTNode/ASTNode.js").ASTNode} node The subtree.
 */
function TypeConstructorTransposes(state, node)
{
    const symbol = node.GetNodeType() === N.NT_FUNCTION_CALL ? node.GetSymbol() : null;
    if (symbol && symbol.name.Equals__Chars("transpose") && node.GetChildrenCount() === 1)
    {
        const constructor = node.GetChild(0);
        if (constructor.GetNodeType() === N.NT_FUNCTION_CALL && constructor.GetSymbol() === null && constructor.GetType().IsMatrix())
        {
            constructor.SetType(node.GetType());
            const transpose = state.GetSymbolTable().LookupFunction(symbol.name, node, { value: "" });
            node.SetSymbol(transpose);
            node.SetType(transpose.intrinsicType ? transpose.intrinsicType(node, -1) : transpose.type);
        }
    }
    for (const child of node.GetChildren())
    {
        if (child)
        {
            TypeConstructorTransposes(state, child);
        }
    }
}

/**
 * The stage's constants: Carbon's CollectStageConstants and CollectStructConstants
 * (EffectCompilerMetal.cpp) with HLSL's cbuffer packing in place of
 * CalculateSizeAndOffset. A `Constant` per used member of the
 * globals struct, its default value bytes (array elements at their
 * register stride) and its parameter annotations.
 *
 * @param {ParserState} state The parse.
 * @param {StageInput} stage Receives the constants and default values.
 * @param {import("../CjsFxStdMap.js").CjsFxStdMap} annotations The effect's parameter annotations, by name.
 * @param {Set<object>} globalsStructs The globals struct symbols.
 * @returns {boolean} False after an error.
 */
function CollectConstants(state, stage, annotations, globalsStructs)
{
    for (const structSymbol of globalsStructs)
    {
        const layout = CjsFxHlslPacking.usedMembersLayout(structSymbol);
        const defaultValues = new Uint8Array(layout.size);
        for (const memberNode of structSymbol.definition.GetChildren())
        {
            for (const childNode of memberNode.GetChildren())
            {
                const symbol = childNode.GetSymbol();
                const placed = layout.members.get(symbol);
                if (!placed)
                {
                    continue;
                }
                const type = symbol.type;
                if (type.IsBindlessHandle())
                {
                    throw new Error(`CjsFxEffectCompilerWebGPU: bindless handle ${symbol.name.ToString()} is not supported`);
                }
                let elementCount = 1;
                for (let i = 0; i < type.arrayDimensions; ++i)
                {
                    elementCount *= type.arraySizes[i];
                }

                const constant = new Constant();
                constant.name = symbol.name.ToString();
                constant.offset = placed.offset >>> 0;
                constant.size = placed.size >>> 0;
                switch (type.builtInType)
                {
                    case T.OP_FLOAT:
                        constant.type = Constant.ConstantType.CONSTANT_TYPE_FLOAT;
                        break;
                    case T.OP_INT:
                        constant.type = Constant.ConstantType.CONSTANT_TYPE_INT;
                        break;
                    case T.OP_UINT:
                        constant.type = Constant.ConstantType.CONSTANT_TYPE_UINT;
                        break;
                    case T.OP_BOOL:
                        constant.type = Constant.ConstantType.CONSTANT_TYPE_BOOL;
                        break;
                    default:
                        constant.type = Constant.ConstantType.CONSTANT_TYPE_OTHER;
                        break;
                }
                // Every matrix is 16, as the Metal compiler stores it (trinity 5ac31b3db): the runtime tells matrices
                // from vectors by this alone.
                constant.dimension = (type.IsMatrix() ? 16 : type.width * type.height) & 0xff;
                constant.elements = elementCount >>> 0;
                constant.isSRGB = false;
                constant.isAutoregister = false;

                const defaultValueNode = childNode.GetChildOrNull(1);
                // Carbon's back-end-independent initializer writer (ShaderConstants, trinity 7809da632), with this
                // layout's own array stride.
                if (defaultValueNode)
                {
                    if (!ShaderConstants.WriteConstantInitializer(state, defaultValueNode, type, new DataView(defaultValues.buffer, constant.offset), placed.stride))
                    {
                        return false;
                    }
                }

                // Bug (EffectCompilerMetal.cpp:3753-3762; Carbon known defect CE-285): annotations, and with them isSRGB and
                // isAutoregister, are read only the first time a constant's name is seen, so its entry in a later stage keeps
                // both false.
                if (!annotations.has(constant.name))
                {
                    const paramAnnotations = new ParameterAnnotation();
                    if (symbol.annotations)
                    {
                        for (const a of symbol.annotations)
                        {
                            const annotation = new Annotation();
                            const isSRGB = { value: constant.isSRGB };
                            const isAutoregister = { value: constant.isAutoregister };
                            if (MakeEffectAnnotationFromSymbolAnnotation(a, annotation, isSRGB, isAutoregister))
                            {
                                paramAnnotations.annotations.set(a.name.ToString(), annotation);
                            }
                            constant.isSRGB = isSRGB.value;
                            constant.isAutoregister = isAutoregister.value;
                        }
                    }
                    if (paramAnnotations.annotations.size !== 0)
                    {
                        annotations.set(constant.name, paramAnnotations);
                    }
                }

                stage.constants.push(constant);
            }
        }
        if (layout.size > stage.defaultValues.length)
        {
            const bytes = new Uint8Array(layout.size);
            bytes.set(stage.defaultValues);
            stage.defaultValues = bytes;
        }
        stage.defaultValues.set(defaultValues.subarray(0, layout.size), 0);
    }
    return true;
}
