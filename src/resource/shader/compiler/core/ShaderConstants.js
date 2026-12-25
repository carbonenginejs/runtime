// Source: trinity/shadercompiler/ShaderConstants.h
// Source: trinity/shadercompiler/ShaderConstants.cpp
// Lines cited in this file are at trinity 5ac31b3db.

import { HLSLParserTokens } from "./hlslParserTokens.js";
import { ParserState } from "./ParserState/ParserState.js";
import { EvaluateInitializer } from "./FXAnalyzer/fxAnalyzer.js";

const T = HLSLParserTokens;

// Constant buffer contents taken from the syntax tree, independent of the target API and of the compiler that
// compiles the generated code; the constant buffer layout is left to the caller.

/**
 * Carbon's shadercompiler ShaderConstants (ShaderConstants.h, ShaderConstants.cpp): the constant buffer contents
 * taken from the syntax tree, as statics.
 */
export class ShaderConstants
{
    /**
     * Carbon's `GetUsedMemberDeclarations` (ShaderConstants.cpp:13-38): the declarations of the constants in a struct that
     * the current stage uses (see MarkUsedSymbols), in declaration order.
     *
     * @param {import("./ASTNode/ASTNode.js").ASTNode} structNode An `NT_STRUCT` of `NT_STRUCT_MEMBER`s of `NT_NAME_DECLARATION`s.
     * @returns {import("./ASTNode/ASTNode.js").ASTNode[]} The used declarations.
     */
    static GetUsedMemberDeclarations(structNode)
    {
        const result = [];
        for (const memberNode of structNode.GetChildren())
        {
            for (const childNode of memberNode.GetChildren())
            {
                if (!childNode.GetSymbol().used)
                {
                    continue;
                }

                result.push(childNode);
            }
        }
        return result;
    }

    /**
     * Carbon's file-local `WriteInitializerValue` (ShaderConstants.cpp:40-83): writes one initializer into the default
     * value bytes, as 32-bit floats or ints.
     *
     * Quirk (ShaderConstants.cpp:40-83; Carbon known defect CE-110): only
     * `float` and `int` initializers are written; a matrix or any other type
     * with an initializer fails the compile with "unsupported type". A used
     * `uint` or `bool` global with an initializer fails one step earlier, in
     * `EvaluateInitializer`, whose casts convert only between int and float
     * (FXAnalyzer.cpp:358-384 at trinity a0d47196): "type mismatch".
     *
     * @param {ParserState} state Reports an unsupported type.
     * @param {import("./ASTNode/ASTNode.js").ASTNode} node The initializer.
     * @param {DataView} outDefaultValues The default value bytes, starting where this value goes.
     * @param {import("./Type.js").Type} type The constant's type.
     * @returns {boolean} False after an error.
     */
    static WriteInitializerValue(state, node, outDefaultValues, type)
    {
        const expectedType = type.Copy();
        const value = [];

        if (type.IsMatrix())
        {
            state.ShowMessage__Location(node.GetLocation(), ParserState.ErrorCode.EC_UNSUPPORTED_TYPE, type.ToString());
            return false;
        }

        if (EvaluateInitializer(state, node, expectedType, value, null))
        {
            const count = type.width * type.height;

            if (type.builtInType === T.OP_FLOAT)
            {
                for (let i = 0; i < count; ++i)
                {
                    const element = value[i];
                    if (element === undefined || element.floatValue === undefined)
                    {
                        throw new RangeError("WriteInitializerValue: reads a default value Carbon's evaluator did not produce (undefined in Carbon)");
                    }
                    outDefaultValues.setFloat32(i * 4, element.floatValue, true);
                }
            }
            else if (type.builtInType === T.OP_INT)
            {
                for (let i = 0; i < count; ++i)
                {
                    const element = value[i];
                    if (element === undefined || element.intValue === undefined)
                    {
                        throw new RangeError("WriteInitializerValue: reads a default value Carbon's evaluator did not produce (undefined in Carbon)");
                    }
                    outDefaultValues.setInt32(i * 4, element.intValue | 0, true);
                }
            }
            else
            {
                // Type not supported.
                state.ShowMessage__Location(node.GetLocation(), ParserState.ErrorCode.EC_UNSUPPORTED_TYPE, type.ToString());
                return false;
            }

            return true;
        }

        return false;
    }

    /**
     * Carbon's `WriteConstantInitializer` (ShaderConstants.cpp:85-111): writes a constant's initializer laid out as in the
     * constant buffer, with array elements `elementStride` bytes apart. Float and int scalars, vectors and one-dimensional
     * arrays; anything else is reported. An array initializer needs exactly one child per element, since the default
     * values only have room for the array's elements.
     *
     * @param {ParserState} state Reports an unsupported type.
     * @param {import("./ASTNode/ASTNode.js").ASTNode} initializer The constant's initializer.
     * @param {import("./Type.js").Type} type The constant's type.
     * @param {DataView} outDefaultValues The default value bytes, starting at the constant.
     * @param {number} elementStride The bytes from one array element to the next.
     * @returns {boolean} False after an error.
     */
    static WriteConstantInitializer(state, initializer, type, outDefaultValues, elementStride)
    {
        if (type.arrayDimensions === 0)
        {
            return ShaderConstants.WriteInitializerValue(state, initializer, outDefaultValues, type);
        }
        if (type.arrayDimensions === 1)
        {
            // One initializer per element: the default values only have room for the array's elements.
            const elementCount = type.arraySizes[0];
            if (initializer.GetChildrenCount() !== elementCount)
            {
                state.ShowMessage__Location(initializer.GetLocation(), ParserState.ErrorCode.EC_CUSTOM_ERROR,
                    "array initializer has %zu elements, but the array has %zu", initializer.GetChildrenCount(), elementCount);
                return false;
            }
            for (let i = 0; i < elementCount; ++i)
            {
                const element = new DataView(outDefaultValues.buffer, outDefaultValues.byteOffset + i * elementStride); // alloc: one view per array element, at compile time
                if (!ShaderConstants.WriteInitializerValue(state, initializer.GetChild(i), element, type))
                {
                    return false;
                }
            }
            return true;
        }
        state.ShowMessage__Location(initializer.GetLocation(), ParserState.ErrorCode.EC_UNSUPPORTED_TYPE, type.ToString());
        return false;
    }
}
