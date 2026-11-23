// Not in Carbon: the tree pass the strict targets (WebGPU, and WebGL2, which
// extends it) run after parsing, so their printers convert from the types HLSL
// gives an expression rather than those Carbon's parser records.
//
// Carbon's parser differs from HLSL in four places:
// - every integer literal is typed int (HLSLParser.y:156-171), though the
//   scanner accepts the INT_SUFFIX `[uUlL]*` (HLSLScanner.re:29, :122), so
//   `3u` and `0xFF` are ints (Carbon known defect CE-249). HLSL types a
//   literal uint when its suffix holds a `u` or `U`, int when it holds only
//   `l` or `L`, and otherwise uint for a hexadecimal or octal literal and
//   int for a decimal one;
// - a shift takes the common type of its operands (HLSLParser.y:549-584,
//   GetCommonType), so `int >> uint` is a uint (Carbon known defect CE-250).
//   HLSL, as C, gives a shift its left operand's type, a literal included:
//   `1 << u` and `6 >> u` are int shifts;
// - an intrinsic whose result is `CommonArgDim` keeps a scalar argument 0's
//   shape (IntrinsicTypes.h:236-248), so `lerp(float, float3, float)` and
//   `step(0.5, float3)` are floats (Carbon known defect CE-251). HLSL
//   splats the scalar: both are float3. The parser itself still refuses a
//   swizzle past the scalar, as Carbon's does (`lerp(s, v, t).y` is an
//   invalid subscript);
// - a matrix row `m[i]` is as wide as the matrix's row count
//   (Type.cpp:675-685), so a `float3x4` row is a float3
//   (Carbon known defect CE-252). HLSL gives it the column count: a
//   float4. The parser still refuses `A[2].w`.
// Carbon's output never shows these differences: its DX11 and DX12
// compilers hand the printed text to fxc and dxc, which type it as HLSL
// does, and its Metal output is C++, which types a `u` suffix and a shift as
// HLSL does. WGSL and GLSL convert nothing implicitly, so the WebGPU and
// WebGL2 printers write every conversion from the tree's types
// (CjsFxOutputWGSL `_coerced`, `_convert`), and the tree must carry HLSL's
// typing.
//
// The pass changes types and call symbols only. A literal HLSL types uint
// becomes uint; each shift takes its left operand's type; a `CommonArgDim`
// intrinsic takes its smallest non-scalar argument's shape; a matrix row
// takes the column count; every expression above a changed node is typed
// again by the parser's own rules (Type.getCommonType, ComputeMemberType,
// Type.GetIndexedType, Type.GetMethodType); and a call whose argument types
// changed is resolved again through the symbol table's LookupFunction, so
// `F(3u)` picks `F(uint)` and an intrinsic's result type follows its
// arguments. The lookup sees what the parser saw at the call
// (HLSLParser.y:191-222): every scope, global and local, as it stood then,
// holding only the declarations before the call.

import { HLSLParserTokens } from "../hlslParserTokens.js";
import { ASTNode } from "../ASTNode/ASTNode.js";
import { Type } from "../Type.js";
import { ComputeMemberType } from "../ParserUtils/parserUtils.js";
import { CommonArgDim } from "../intrinsicTypes.js";

const T = HLSLParserTokens;
const N = ASTNode.ASTNodeType;

/** The binary operators typed by GetCommonType alone (HLSLParser.y:467-541, :717-787). */
const COMMON_TYPE_OPERATORS = new Set([
    T.OP_STAR, T.OP_SLASH, T.OP_PERCENT, T.OP_PLUS, T.OP_DASH, T.OP_AMPERSAND, T.OP_CARET, T.OP_VERTICAL_BAR
]);

/** The binary operators typed by GetCommonType with a bool component (HLSLParser.y:591-707, :789-833). */
const BOOLEAN_OPERATORS = new Set([
    T.OP_LESS, T.OP_MORE, T.OP_LE_OP, T.OP_GE_OP, T.OP_EQ_OP, T.OP_NE_OP, T.OP_AND_OP, T.OP_OR_OP
]);

/**
 * Types the parsed tree as HLSL does for a strict target: see the module
 * comment. Run it once, straight after parsing, while the program's nodes are
 * still in source order (before SortProgramNodes).
 *
 * The parser declares each symbol as it reaches it, so at a call every scope
 * held a prefix of its final symbols. The walk replays that at every level:
 * - the global scope is given the prefix up to each top-level node's own
 *   function header, as a function's symbol is declared at its prototype,
 *   before its body;
 * - each scope below it in a top-level node (parameters and blocks) starts
 *   empty, and gets each of its symbols back when the walk passes the node
 *   that declared it (Reveal), which comes after that node's initializer, as
 *   in the parser (HLSLParser.js `name_declaration`).
 * Every scope gets its full list back at the end.
 *
 * @param {import("../ParserState/ParserState.js").ParserState} state The parse.
 */
export function TypeConversionStrict(state)
{
    const program = state.GetTree().GetChildren();
    const global = GlobalScope(program);
    if (global === null)
    {
        return;
    }

    // ScopeSymbolTable keeps its symbols in declaration order
    // (ScopeSymbolTable.AddSymbol pushes), so each prefix is its array's start.
    // The scopes below the global one, by scope, with their full lists.
    /** @type {Map<import("../SymbolTable/ScopeSymbolTable.js").ScopeSymbolTable, import("../SymbolTable/Symbol.js").Symbol[]>} */
    const declared = new Map();
    const globalDeclared = global._symbols;
    let visible = 0;
    try
    {
        for (const node of program)
        {
            if (node === null)
            {
                continue;
            }
            const header = FunctionHeader(node);
            if (header !== null)
            {
                visible = Math.max(visible, globalDeclared.indexOf(header.GetSymbol()) + 1);
            }
            global._symbols = globalDeclared.slice(0, visible);
            HideLocalScopes(node, global, declared);
            Retype(node, declared);
        }
    }
    finally
    {
        global._symbols = globalDeclared;
        for (const [scope, symbols] of declared)
        {
            scope._symbols = symbols;
        }
    }
}

/**
 * Gives every `CommonArgDim` intrinsic call HLSL's shape again
 * (CommonArgDimType), for the calls a pass creates after TypeConversionStrict.
 * ReplaceFloatModulo turns `s % v` into `fmod( s, v )` and types the call
 * through `CommonArgDim` (Carbon known defect CE-251), so `float % float3`
 * came out a float. The `%` it replaces was already typed by GetCommonType with the same shape
 * HLSL gives `fmod`, so the expressions above the call keep their types.
 * Calls the strict pass typed are unchanged.
 *
 * @param {import("../ParserState/ParserState.js").ParserState} state The parse.
 */
export function TypeCommonArgDimCalls(state)
{
    TypeCommonArgDimCallsIn(state.GetTree());
}

/**
 * TypeCommonArgDimCalls for a subtree, its arguments before each call, so a
 * call nested in another's argument is typed first.
 *
 * @param {import("../ASTNode/ASTNode.js").ASTNode} node The subtree.
 */
function TypeCommonArgDimCallsIn(node)
{
    for (const child of node.GetChildren())
    {
        if (child !== null)
        {
            TypeCommonArgDimCallsIn(child);
        }
    }

    if (node.GetNodeType() === N.NT_FUNCTION_CALL)
    {
        const type = CommonArgDimType(node, null);
        if (type !== null)
        {
            node.SetType(type);
        }
    }
}

/**
 * Empties every scope below the global one that a top-level node's nodes are
 * in, or that encloses one of them, keeping its full list in `declared`.
 *
 * @param {import("../ASTNode/ASTNode.js").ASTNode} node A top-level node.
 * @param {import("../SymbolTable/ScopeSymbolTable.js").ScopeSymbolTable} global The global scope.
 * @param {Map<object, object[]>} declared Receives each emptied scope's symbols.
 */
function HideLocalScopes(node, global, declared)
{
    for (let scope = node.GetScope(); scope !== null && scope !== global && scope.GetParent() !== null; scope = scope.GetParent())
    {
        if (!declared.has(scope))
        {
            declared.set(scope, scope._symbols);
            scope._symbols = [];
        }
    }
    for (const child of node.GetChildren())
    {
        if (child !== null)
        {
            HideLocalScopes(child, global, declared);
        }
    }
}

/**
 * Gives a hidden scope back the symbol a node declares, with every symbol
 * declared before it there.
 *
 * @param {import("../ASTNode/ASTNode.js").ASTNode} node A node, after its children.
 * @param {Map<object, object[]>} declared The hidden scopes' full lists.
 */
function Reveal(node, declared)
{
    const symbol = node.GetSymbol();
    if (symbol === null || symbol.definition !== node)
    {
        return;
    }
    const scope = node.GetScope();
    const symbols = declared.get(scope);
    if (symbols === undefined)
    {
        return;
    }
    const count = symbols.indexOf(symbol) + 1;
    if (count > scope._symbols.length)
    {
        scope._symbols = symbols.slice(0, count);
    }
}

/**
 * The program's global scope: the scope below the intrinsics' root scope, on
 * the way up from a top-level node's scope.
 *
 * @param {import("../ASTNode/ASTNode.js").ASTNode[]} program The program's top-level nodes.
 * @returns {import("../SymbolTable/ScopeSymbolTable.js").ScopeSymbolTable|null} The scope, or null for an empty program.
 */
function GlobalScope(program)
{
    for (const node of program)
    {
        if (node === null)
        {
            continue;
        }
        let scope = node.GetScope();
        while (scope.GetParent() !== null && scope.GetParent().GetParent() !== null)
        {
            scope = scope.GetParent();
        }
        return scope.GetParent() === null ? null : scope;
    }
    return null;
}

/**
 * The function header a top-level node declares, or null.
 *
 * @param {import("../ASTNode/ASTNode.js").ASTNode} node A top-level node.
 * @returns {import("../ASTNode/ASTNode.js").ASTNode|null} The `NT_FUNCTION_HEADER`.
 */
function FunctionHeader(node)
{
    switch (node.GetNodeType())
    {
        case N.NT_FUNCTION_DEFINITION:
            return node.GetChild(0);
        case N.NT_FUNCTION_HEADER:
            return node;
        default:
            return null;
    }
}

/**
 * Types a node's children, then the node: a literal HLSL types uint as uint,
 * a shift by its left operand, and any other expression again only when a
 * child's type changed. A node that declares a symbol gives it back to its
 * scope (Reveal).
 *
 * @param {import("../ASTNode/ASTNode.js").ASTNode} node The node.
 * @param {Map<object, object[]>} declared The hidden scopes' full lists.
 * @returns {boolean} Whether the node's type changed.
 */
function Retype(node, declared)
{
    let childChanged = false;
    for (const child of node.GetChildren())
    {
        if (child !== null && Retype(child, declared))
        {
            childChanged = true;
        }
    }
    Reveal(node, declared);

    const type = ExpressionType(node, childChanged);
    if (type === null || type.Equals(node.GetType()))
    {
        return false;
    }
    node.SetType(type);
    return true;
}

/**
 * The type HLSL gives a node, or null to keep the recorded one.
 *
 * @param {import("../ASTNode/ASTNode.js").ASTNode} node The node, its children already typed.
 * @param {boolean} childChanged Whether a child's type changed.
 * @returns {Type|null} The type.
 */
function ExpressionType(node, childChanged)
{
    switch (node.GetNodeType())
    {
        case N.NT_CONSTANT:
            return node.GetType().builtInType === T.OP_INT && IsUnsignedLiteral(node) ? Type.typeFromTokenType(T.OP_UINT) : null;
        case N.NT_EXPRESSION:
        {
            const token = node.GetToken().type;
            if (token === T.OP_LEFT_PAREN)
            {
                // HLSLParser.y:178-183: the parenthesised expression's type.
                return childChanged ? node.GetChild(0).GetType().Copy() : null;
            }
            if (token === T.OP_LEFT_OP || token === T.OP_RIGHT_OP)
            {
                return ShiftType(node);
            }
            if (!childChanged || (!COMMON_TYPE_OPERATORS.has(token) && !BOOLEAN_OPERATORS.has(token)))
            {
                return null;
            }
            const type = new Type();
            if (!Type.getCommonType(node.GetChild(0).GetType(), node.GetChild(1).GetType(), type))
            {
                return null;
            }
            if (BOOLEAN_OPERATORS.has(token))
            {
                type.builtInType = T.OP_BOOL;
            }
            return type;
        }
        case N.NT_PREFIX_EXPRESSION:
            // HLSLParser.y:392-432: the operand's type.
            return childChanged ? node.GetChild(0).GetType().Copy() : null;
        case N.NT_CONDITIONAL_EXPRESSION:
        {
            // HLSLParser.y:839-851: the common type of the two branches.
            if (!childChanged)
            {
                return null;
            }
            const type = new Type();
            return Type.getCommonType(node.GetChild(1).GetType(), node.GetChild(2).GetType(), type) ? type : null;
        }
        case N.NT_POSTFIX_EXPRESSION:
            if (IsMatrixRow(node))
            {
                return MatrixRowType(node);
            }
            return childChanged ? PostfixType(node) : null;
        case N.NT_FUNCTION_CALL:
            return CommonArgDimType(node, childChanged ? CallType(node) : null);
        default:
            return null;
    }
}

/**
 * Whether a constant is an integer literal HLSL types uint: any with `u` or
 * `U` in its suffix, or, with no suffix at all, a hexadecimal literal (`0x`,
 * HLSLScanner.re:122) or an octal one with a digit other than zero (`07`,
 * `010`; `00` is zero, an int as a decimal `0` is). An `l` or `L` suffix
 * without a `u` leaves even a hexadecimal or octal literal int. The token
 * text is the literal's own, a macro's expansion or a `##` paste;
 * hexadecimal digits hold no `u` or `l`, so either is in the suffix.
 *
 * @param {import("../ASTNode/ASTNode.js").ASTNode} node The `NT_CONSTANT`.
 * @returns {boolean} True for `3u`, `3ul`, `0x3`, `0x3lu`, `0xFFFFFFFF`, `010`; false for `3`, `3l`, `0x3l`, `010L`, `0`, `00`, `4294967295`.
 */
function IsUnsignedLiteral(node)
{
    const token = node.GetToken();
    return token.type === T.OP_INT_CONST && /[uU]|^0[xX][0-9a-fA-F]+$|^0[0-7]*[1-7][0-7]*$/u.test(token.stringValue.ToString());
}

/**
 * HLSL's type of a shift: the left operand's component, with GetCommonType's
 * dimensions.
 *
 * @param {import("../ASTNode/ASTNode.js").ASTNode} node The `<<` or `>>` `NT_EXPRESSION`.
 * @returns {Type|null} The type, or null when the operands have no common type.
 */
function ShiftType(node)
{
    const leftType = node.GetChild(0).GetType();
    const type = new Type();
    if (!Type.getCommonType(leftType, node.GetChild(1).GetType(), type))
    {
        return null;
    }
    type.builtInType = leftType.builtInType;
    return type;
}

/**
 * A postfix expression's type after its object's changed, by the parser's
 * rules: a member or swizzle (HLSLParser.y:238-251, ComputeMemberType), an
 * index (HLSLParser.y:224-236, Type::GetIndexedType), a method call
 * (HLSLParser.y:253-268, Type::GetMethodType), an increment (HLSLParser.y:270-283).
 *
 * @param {import("../ASTNode/ASTNode.js").ASTNode} node The `NT_POSTFIX_EXPRESSION`.
 * @returns {Type|null} The type, or null to keep the recorded one.
 */
function PostfixType(node)
{
    const object = node.GetChild(0).GetType();
    const type = new Type();
    switch (node.GetToken().type)
    {
        case T.OP_ID:
            return ComputeMemberType(object, node.GetToken().stringValue, type, { symbol: null }) ? type : null;
        case T.OP_LEFT_BRACKET:
            return object.GetIndexedType(type) ? type : null;
        case T.OP_DOT:
            return object.GetMethodType(node.GetChild(1), type) ? type : null;
        case T.OP_INC_OP:
        case T.OP_DEC_OP:
            return object.Copy();
        default:
            return null;
    }
}

/**
 * Whether a postfix expression reads a row of a matrix, `m[i]`, rather than
 * an element of an array of matrices.
 *
 * @param {import("../ASTNode/ASTNode.js").ASTNode} node The `NT_POSTFIX_EXPRESSION`.
 * @returns {boolean} True for `m[i]` with `m` a matrix.
 */
function IsMatrixRow(node)
{
    if (node.GetToken().type !== T.OP_LEFT_BRACKET)
    {
        return false;
    }
    const object = node.GetChild(0).GetType();
    return object.IsMatrix() && object.arrayDimensions === 0;
}

/**
 * HLSL's type of a matrix row, `m[i]`: a vector as wide as the matrix has
 * columns. Carbon's Type holds a matrix's rows in `width` and its columns in
 * `height` (HLSLScanner.re:830-834), and `Type::GetIndexedType` keeps
 * `width` (Type.cpp:675-685; Carbon known defect CE-252), so a `float3x4`
 * row is typed `float3`; HLSL makes it `float4`. Square matrices agree.
 * Applied to every row read, as the parser's type is wrong whether or not
 * the matrix's type changed.
 *
 * @param {import("../ASTNode/ASTNode.js").ASTNode} node The `m[i]` `NT_POSTFIX_EXPRESSION`.
 * @returns {Type} The type.
 */
function MatrixRowType(node)
{
    const type = node.GetChild(0).GetType().Copy();
    type.width = type.height;
    type.height = 1;
    return type;
}

/**
 * HLSL's shape for a call to an intrinsic whose result Carbon types by
 * `CommonArgDim` (`lerp`, `clamp`, `min`, `max`, `pow`, `step`,
 * `smoothstep` and the rest of ParserState.cpp's table): the smallest
 * non-scalar argument shape, each scalar argument splatted to it. Carbon's
 * `CommonArgDim` keeps a scalar argument 0 (IntrinsicTypes.h:236-248;
 * Carbon known defect CE-251), so `lerp(float, float3, float)` is typed
 * float there; fxc types it float3. Applied to every such call, as the
 * parser's type is wrong whether or not an argument's type changed.
 *
 * @param {import("../ASTNode/ASTNode.js").ASTNode} node The `NT_FUNCTION_CALL`.
 * @param {Type|null} type The type CallType gave it, or null for the recorded one.
 * @returns {Type|null} The type, or null to keep the recorded one.
 */
function CommonArgDimType(node, type)
{
    const symbol = node.GetSymbol();
    if (symbol === null || symbol.intrinsicType === null || symbol.intrinsicType.resultDim !== CommonArgDim)
    {
        return type;
    }

    let width = 0;
    let height = 0;
    for (const arg of node.GetChildren())
    {
        const argType = arg.GetType();
        if (argType.width > 1 || argType.height > 1)
        {
            width = width === 0 ? argType.width : Math.min(width, argType.width);
            height = height === 0 ? argType.height : Math.min(height, argType.height);
        }
    }

    const result = type === null ? node.GetType() : type;
    if (width === 0 || (result.width === width && result.height === height))
    {
        return type;
    }
    const splatted = result.Copy();
    splatted.width = width;
    splatted.height = height;
    return splatted;
}

/**
 * A call's type after its arguments' changed: the call is resolved again as
 * the parser resolves it (HLSLParser.y:191-222, LookupFunction), and takes the
 * chosen function's type or the intrinsic's result type. A type constructor
 * keeps its type, and a method's call (never looked up, so with no symbol)
 * is typed by its postfix expression. Where the lookup finds no single
 * overload (a tie), the parser's choice stands.
 *
 * @param {import("../ASTNode/ASTNode.js").ASTNode} node The `NT_FUNCTION_CALL`.
 * @returns {Type|null} The type, or null to keep the recorded one.
 */
function CallType(node)
{
    if (node.GetToken().type !== T.OP_ID || node.GetSymbol() === null)
    {
        return null;
    }
    // The parser looks the call up in the scope it is parsed in, which the
    // node keeps; TypeConversionStrict has given the global scope the
    // declarations the parser had seen.
    const symbol = node.GetScope().LookupFunction(node.GetToken().stringValue, node, { value: "" });
    if (symbol === null)
    {
        return null;
    }
    node.SetSymbol(symbol);
    return symbol.intrinsicType ? symbol.intrinsicType(node, -1) : symbol.type.Copy();
}
