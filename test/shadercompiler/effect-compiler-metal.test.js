// Carbon's Metal effect compiler port (src/resource/shader/compiler/core/EffectCompilerMetal).
//
// The first group ports Carbon's own MetalConversionTest.cpp: each test
// compiles the same source and checks the same substrings of the stage's
// Metal source, or test 7's EffectData counts. The sources are read from the
// Carbon checkout (test/support/carbonTestShaders.js) and the group skips
// without it. Carbon's "compiles" assertions (Compiles<>, and the
// ASSERT_TRUE( compiled ) inside Compile<>) mean Apple's `metal` tool
// accepted the source; that cannot run here, so they are checked only as far
// as CompileEffect returning true with no error message. Test 4 is ray
// tracing, which is not ported.
//
// The rest reproduces the Carbon defects found while porting, and compiles
// the library's skinned selection mask.

import { test } from "node:test";
import assert from "node:assert/strict";
import { carbonTestShaders, carbonTestsSkipReason } from "./support/carbonTestShaders.js";
import { EffectCompilerMetal, MSL_INCLUDE } from "../../src/resource/shader/compiler/core/EffectCompilerMetal/index.js";
import { ShaderCompilerSession } from "../../src/resource/shader/compiler/core/ShaderCompiler/ShaderCompilerSession.js";
import { CompileEffectFile } from "../../src/resource/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { InlineString } from "../../src/resource/shader/compiler/core/InlineString.js";
import { EffectData } from "../../src/resource/shader/compiler/core/EffectData/EffectData.js";
import { Macro } from "../../src/resource/shader/compiler/core/Macro.js";
import { Platform } from "../../src/resource/shader/compiler/core/platforms.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";
import { StageInput } from "../../src/resource/shader/compiler/core/EffectData/StageInput.js";

/**
 * Carbon's `Compile<EffectCompilerMetal>` / `Compiles<>` (TesingUtils.h):
 * a fresh compiler, `Create()`, then `CompileEffect( src + 1, ... )` with no
 * defines. Carbon's length is `strlen( src )` from `src + 1`, one past the
 * text into its NUL; the range here ends at the text.
 *
 * @param {string} src The source as Carbon's raw string holds it, starting with a newline.
 * @returns {{ compiled: boolean, data: EffectData, messages: string[] }} The result and the printed messages.
 */
function compile(src)
{
    const session = new ShaderCompilerSession({ read: () => null, compilerFactories: new Map() });
    const compiler = new EffectCompilerMetal(session);
    assert.equal(compiler.Create(), true);
    const data = new EffectData();
    const compiled = compiler.CompileEffect(InlineString.makeInlineString__StartEnd({ text: src }, 1, src.length), [], data);
    session.messages.Flush();
    return { compiled, data, messages: session.messages.output };
}

/**
 * `Compile<>`'s assertion: the compile succeeded (with no error printed).
 *
 * @param {string} src The source, starting with a newline.
 * @returns {EffectData} The effect.
 */
function compileOk(src)
{
    const { compiled, data, messages } = compile(src);
    assert.deepEqual(messages, []);
    assert.equal(compiled, true);
    return data;
}

/**
 * A Carbon test's source by test name.
 *
 * @param {string} name `Suite.Test`.
 * @returns {string} The raw string's text.
 */
function carbonSource(name)
{
    const found = carbonTestShaders().filter(entry => entry.file === "MetalConversionTest.cpp" && entry.test === name);
    assert.equal(found.length, 1, name);
    return found[0].source;
}

const skip = carbonTestsSkipReason();

/**
 * A two-stage effect around a pixel shader body.
 *
 * @param {string} globals Declarations before the shaders.
 * @param {string} ps The pixel shader function, named `ps`.
 * @param {string} [vs] The vertex shader function, named `vs`.
 * @returns {string} The source, starting with a newline.
 */
function effect(globals, ps, vs = "float4 vs(): SV_Position { return float4( 0.0, 0.0, 0.0, 1.0 ); }")
{
    return `\n${globals}\n${vs}\n${ps}\ntechnique t0 { pass p0 { vertexshader = compile vs_3_0 vs(); pixelshader = compile ps_3_0 ps(); } }\n`;
}

// MetalConversionTest.cpp

test("Carbon MetalConversion.TextureIndexingWorks: tex[int2] reads through a uint2 cast", { skip }, () =>
{
    const data = compileOk(carbonSource("MetalConversion.TextureIndexingWorks"));
    assert.ok(data.techniques[0].passes[0].stages[1].source.includes("( ( tex ).read( (uint2)( int2( 0, 0 ) ) ) ).xyz"));
});

test("Carbon MetalConversion.AppliesPackedModifiersToCBuffers: a cbuffer's float3 is packed", { skip }, () =>
{
    const data = compileOk(carbonSource("MetalConversion.AppliesPackedModifiersToCBuffers"));
    assert.ok(data.techniques[0].passes[0].stages[1].source.includes("packed_float3 Color;"));
});

test("Carbon MetalConversion.AddsRowsToMatrixInitializers: a 3x3 initializer is regrouped into rows", { skip }, () =>
{
    const data = compileOk(carbonSource("MetalConversion.AddsRowsToMatrixInitializers"));
    assert.ok(data.techniques[0].passes[0].stages[1].source.includes("{ 1, 2, 3 }"));
});

test("Carbon MetalConversion.AppliesPackedModifiersToRtLocalBuffers: ray tracing is not ported", { skip }, () =>
{
    assert.throws(() => compile(carbonSource("MetalConversion.AppliesPackedModifiersToRtLocalBuffers")), /ray-tracing libraries are not ported/u);
});

for (const name of [
    "MetalConversion.AllowBindlessResources",
    "MetalConversion.AllowLocalBufferVars",
    "MetalShaderPatching.CanHaveNestedStructs",
    "MetalShaderPatching.CanHaveNestedStructsWithSystemSemanticsWithIAInputs1",
    "MetalShaderPatching.CanHaveNestedStructsWithSystemSemanticsWithIAInputs2"
])
{
    test(`Carbon ${name}: compiles (Apple's metal acceptance not reproducible)`, { skip }, () =>
    {
        compileOk(carbonSource(name));
    });
}

test("Carbon MetalConversion.AllowManySrvsUavs: 30 registers, 27 textures and 3 UAVs", { skip }, () =>
{
    const stage = compileOk(carbonSource("MetalConversion.AllowManySrvsUavs")).techniques[0].passes[0].stages[1];
    assert.equal(stage.registerInputs.length, 30);
    assert.equal(stage.textures.size, 27);
    assert.equal(stage.uavs.size, 3);
});

for (const [name, attributes] of [
    ["MetalShaderPatching.CanHaveVertexID", ["[[ vertex_id ]]", "[[ base_vertex ]]"]],
    ["MetalShaderPatching.CanHaveVertexIDWithIAInputs", ["[[ vertex_id ]]", "[[ base_vertex ]]"]],
    ["MetalShaderPatching.CanHaveInstanceID", ["[[ instance_id ]]", "[[ base_instance ]]"]],
    ["MetalShaderPatching.CanHaveInstanceIDWithIAInputs", ["[[ instance_id ]]", "[[ base_instance ]]"]],
    ["MetalShaderPatching.CanHaveSystemSemanticMixedParameterAndIAInputs", ["[[ vertex_id ]]", "[[ base_vertex ]]", "[[ instance_id ]]", "[[ base_instance ]]"]]
])
{
    test(`Carbon ${name}: the vertex stage has ${attributes.join(" and ")}`, { skip }, () =>
    {
        const source = compileOk(carbonSource(name)).techniques[0].passes[0].stages[0].source;
        for (const attribute of attributes)
        {
            assert.ok(source.includes(attribute), attribute);
        }
    });
}

// The port's own checks.

test("each stage is its Metal source, after the prelude, with Carbon's entry point names", () =>
{
    const data = compileOk(effect("", "float4 ps(): SV_Target { return 1; }"));
    const [vs, ps] = data.techniques[0].passes[0].stages;
    assert.equal(vs.type, StageInput.InputStageType.VERTEX_STAGE);
    assert.equal(ps.type, StageInput.InputStageType.PIXEL_STAGE);
    for (const stage of [vs, ps])
    {
        assert.equal(stage.shaderData, stage.source);
        assert.ok(stage.source.startsWith(MSL_INCLUDE));
        assert.ok(stage.source.includes("void InterlockedXor(device int& dest, int value)"));
        assert.deepEqual(stage.threadGroupSize, [1, 1, 1]);
    }
    // Each stage's patch numbers its names from zero (12c0cbbd1).
    assert.match(vs.source, / vertex __StageOutData_p0001 mainVS\( /u);
    assert.match(ps.source, / fragment __StageOutData_p0001 mainPS\( /u);
    assert.ok(MSL_INCLUDE.startsWith("\n#include <metal_stdlib>\nusing namespace metal;\n"));
});

test("globals become GlobalsData at CBUFFER(0), with offsets, defaults and annotations", () =>
{
    const data = compileOk(effect(
        "float4 Tint < string UIWidget = \"Color\"; > = { 1, 0.5, 0.25, 1 };\nfloat3 Fog;\nint Count = 3;",
        "float4 ps(): SV_Target { return Tint + float4( Fog, Count ); }"));
    const ps = data.techniques[0].passes[0].stages[1];
    assert.ok(ps.source.includes("constant GlobalsData& Globals [[ CBUFFER(0) ]]"));
    assert.ok(ps.source.includes("packed_float3 Fog;"));
    assert.deepEqual(ps.constants.map(c => [c.name, c.offset, c.size, c.dimension]), [["Tint", 0, 16, 4], ["Fog", 16, 12, 3], ["Count", 28, 4, 1]]);
    const view = new DataView(ps.defaultValues.buffer);
    assert.deepEqual([0, 4, 8, 12].map(offset => view.getFloat32(offset, true)), [1, 0.5, 0.25, 1]);
    assert.equal(view.getInt32(28, true), 3);
    assert.deepEqual(ps.registerInputs.map(r => [r.registerType, r.registerIndex]), [[0, 0]]);
    assert.equal(data.annotations.get("Tint").annotations.get("UIWidget").stringValue, "Color");
});

test("default values stop at the end of the last constant with an initializer (trinity 0b14795f5)", () =>
{
    const ps = compileOk(effect("float A = 2;\nfloat B;\nfloat C = 3;\nfloat D;",
        "float4 ps(): SV_Target { return float4( A, B, C, D ); }")).techniques[0].passes[0].stages[1];
    assert.deepEqual(ps.constants.map(c => [c.name, c.offset]), [["A", 0], ["B", 4], ["C", 8], ["D", 12]]);
    assert.equal(ps.defaultValues.length, 12, "D has no initializer, so nothing is stored for it");
    const view = new DataView(ps.defaultValues.buffer);
    assert.deepEqual([0, 4, 8].map(offset => view.getFloat32(offset, true)), [2, 0, 3]);

    const none = compileOk(effect("float E;", "float4 ps(): SV_Target { return E; }")).techniques[0].passes[0].stages[1];
    assert.equal(none.defaultValues.length, 0, "an effect without initializers stores none");
});

test("every matrix constant has dimension 16, as on DX (trinity 5ac31b3db)", () =>
{
    const ps = compileOk(effect("float3x3 M3;\nfloat2x2 M2;",
        "float4 ps(): SV_Target { return float4( M3[0], M2[0][0] ); }")).techniques[0].passes[0].stages[1];
    assert.deepEqual(ps.constants.map(c => [c.name, c.dimension]), [["M3", 16], ["M2", 16]]);
});

test("an array initializer needs one value per element (trinity ce0c5c28f)", () =>
{
    for (const [declaration, count, size] of [["float A[3] = { 1, 2 };", 2, 3], ["float A[2] = { 1, 2, 3 };", 3, 2]])
    {
        const { compiled, messages } = compile(effect(declaration, "float4 ps(): SV_Target { return A[0]; }"));
        assert.equal(compiled, false, declaration);
        assert.ok(messages.some(m => m.includes(`array initializer has ${count} elements, but the array has ${size}`)), messages.join("\n"));
    }
});

/** Upstream's Determinism sources for d51f106cc: one unused declaration of each kind, and the code that is used. */
const UNUSED_DECLARATIONS = String.raw`
struct UnusedStruct { float4 v; };
UnusedStruct unusedFunction( float4 v ) { UnusedStruct s; s.v = v; return s; }
float4 unusedPrototype( float4 v );
float4 unusedGlobal;
Texture2D unusedTexture;
SamplerState unusedSampler;
`;
const USED_DECLARATIONS = String.raw`
float4 usedGlobal;
struct VsIn { float4 pos: POSITION; float2 uv: TEXCOORD0; };
struct VsOut { float4 pos: SV_Position; float2 uv: TEXCOORD0; };
VsOut vs( VsIn input ) { VsOut o; o.pos = input.pos; o.uv = input.uv; return o; }
float4 ps( VsOut input ): SV_Target { return usedGlobal * input.uv.x; }

technique t0 { pass p0 { vertexshader = compile vs_3_0 vs(); pixelshader = compile ps_3_0 ps(); } }
`;

/**
 * Compiles a source with defines on the given compiler, as Carbon's Compile<>( source, defines ) does.
 *
 * @param {EffectCompilerMetal} compiler The compiler, whose stage cache persists across calls.
 * @param {string} text The source, starting with a newline.
 * @param {Macro[]} defines The defines.
 * @returns {EffectData} The effect.
 */
function compileOn(compiler, text, defines)
{
    const data = new EffectData();
    assert.equal(compiler.CompileEffect(InlineString.makeInlineString__StartEnd({ text }, 1, text.length), defines, data), true);
    return data;
}

test("Carbon Determinism.MetalUnusedDeclarationsLeaveNoTrace (d51f106cc): unused declarations leave nothing in a stage's code", () =>
{
    // The WITH_UNUSED permutation adds one unused declaration of each kind; the unused function comes first, as it is
    // the program's first declaration, and unusedGlobal becomes an unused member of the globals struct.
    const source = "\n#if WITH_UNUSED" + UNUSED_DECLARATIONS + "#endif\n" + USED_DECLARATIONS;
    const session = new ShaderCompilerSession({ read: () => null, compilerFactories: new Map() });
    const compiler = new EffectCompilerMetal(session);
    assert.equal(compiler.Create(), true);
    const a = compileOn(compiler, source, [new Macro("WITH_UNUSED", "1")]).techniques[0].passes[0].stages;
    const b = compileOn(compiler, source, [new Macro("WITH_UNUSED", "0")]).techniques[0].passes[0].stages;
    assert.equal(b.length, a.length);
    for (let i = 0; i < a.length; ++i)
    {
        assert.equal(b[i].source, a[i].source, `stage ${i}`);
    }
    // The stage cache keys on the patched source fed to the compiler, so the two permutations share both stages' compiles.
    assert.equal(compiler._compiled.size, 2);
});

test("Carbon Determinism.MetalLineDirectivesAreFollowedByCode (d51f106cc): no #line is left without code after it", () =>
{
    const data = compileOk("\n" + UNUSED_DECLARATIONS + USED_DECLARATIONS);
    for (const [i, stage] of data.techniques[0].passes[0].stages.entries())
    {
        const lines = stage.source.split("\n");
        for (let line = 0; line < lines.length; ++line)
        {
            if (lines[line].startsWith("#line "))
            {
                const next = lines[line + 1];
                assert.ok(next !== undefined && next !== "" && !next.startsWith("#line "), `stage ${i}: ${lines[line]} is not followed by code`);
            }
        }
    }
});

test("textures and samplers take the first free slots; static samplers stay constexpr", () =>
{
    const data = compileOk(effect(
        [
            "Texture2D A;",
            "Texture2D B;",
            "SamplerState Dynamic;",
            "SamplerState Fixed = sampler_state { AddressU = Wrap; AddressV = Wrap; };"
        ].join("\n"),
        "float4 ps( float2 uv : TEXCOORD0 ): SV_Target { return A.Sample( Dynamic, uv ) + B.Sample( Fixed, uv ); }"));
    const ps = data.techniques[0].passes[0].stages[1];
    assert.ok(ps.source.includes("texture2d<float> A [[ texture(0) ]]"));
    assert.ok(ps.source.includes("texture2d<float> B [[ texture(1) ]]"));
    assert.ok(ps.source.includes("sampler Dynamic [[ sampler(0) ]]"));
    assert.ok(ps.source.includes("constexpr sampler Fixed"));
    assert.deepEqual([...ps.textures.keys()], [0, 1]);
    assert.deepEqual([...ps.samplers].map(([register, sampler]) => [register, sampler.name]), [[0, "Dynamic"]]);
});

test("a vertex shader's inputs become numbered attributes and pipeline inputs", () =>
{
    const data = compileOk(effect("", "float4 ps(): SV_Target { return 1; }",
        "float4 vs( float3 p : POSITION, float2 uv : TEXCOORD3 ): SV_Position { return float4( p + uv.x, 1 ); }"));
    const vs = data.techniques[0].passes[0].stages[0];
    assert.deepEqual(vs.pipelineInputs.map(input => [input.name, input.index, input.registerIndex, input.dimension]), [[0, 0, 0, 3], [5, 3, 1, 2]]);
    assert.match(vs.source, /float3 __p_p\d{4}\[\[ attribute\(0\) \]\];float2 __uv_p\d{4}\[\[ attribute\(1\) \]\];/u);
});

test("a compute shader reads [numthreads] and becomes kernel mainCS", () =>
{
    const { compiled, data, messages } = compile([
        "",
        "RWBuffer<float> Output;",
        "[numthreads( 8, 4, 2 )]",
        "void cs( uint3 id : SV_DispatchThreadID ) { Output[id.x] = 1; }",
        "technique t0 { pass p0 { computeshader = compile cs_5_0 cs(); } }",
        ""
    ].join("\n"));
    assert.deepEqual(messages, []);
    assert.equal(compiled, true);
    const cs = data.techniques[0].passes[0].stages[0];
    assert.deepEqual(cs.threadGroupSize, [8, 4, 2]);
    assert.ok(cs.source.includes(" kernel void mainCS( "));
    assert.ok(cs.source.includes("[[ thread_position_in_grid ]]"));
    assert.deepEqual([...cs.uavs.keys()], [4]);
});

test("the permutation's defines reach the preprocessor", () =>
{
    const text = effect("", "float4 ps(): SV_Target { return BAR; }", "#if FOO == 2\nfloat4 vs(): SV_Position { return float4( 0.0, 0.0, 0.0, FOO ); }\n#endif");
    const session = new ShaderCompilerSession({ read: () => null, compilerFactories: new Map() });
    const data = new EffectData();
    const compiled = new EffectCompilerMetal(session).CompileEffect(InlineString.makeInlineString__StartEnd({ text }, 1, text.length), [new Macro("FOO", "2"), new Macro("BAR", "0.5")], data);
    session.messages.Flush();
    assert.deepEqual(session.messages.output, []);
    assert.equal(compiled, true);
    const [vs, ps] = data.techniques[0].passes[0].stages;
    assert.ok(vs.source.includes("return float4( 0.0, 0.0, 0.0, 2 );"));
    assert.ok(ps.source.includes("return 0.5;"));
});

test("uniform arguments become locals of the wrapper, globals read through Globals", () =>
{
    const { compiled, data, messages } = compile([
        "",
        "float Scale;",
        "float4 vs(): SV_Position { return float4( 0.0, 0.0, 0.0, 1.0 ); }",
        "float4 ps( uniform float s, float4 pos : VPOS ): SV_Target { return s * pos; }",
        "technique t0 { pass p0 { vertexshader = compile vs_3_0 vs(); pixelshader = compile ps_3_0 ps( Scale ); ZEnable = false; } }",
        ""
    ].join("\n"));
    assert.deepEqual(messages, []);
    assert.equal(compiled, true);
    const pass = data.techniques[0].passes[0];
    assert.deepEqual([...pass.states], [[7, 0]]);
    assert.ok(pass.stages[1].source.includes("{float s = ( Globals ).Scale;float4 pos;"));
    assert.ok(pass.stages[1].source.includes("constant GlobalsData& Globals [[ CBUFFER(0) ]]"));
});

test("matrix rows, constructors, truncation and float modulo are rewritten for Metal", () =>
{
    const vs = compileOk(effect("float4x4 W;", "float4 ps(): SV_Target { return 1; }", [
        "float4 vs( float3 p : POSITION ): SV_Position {",
        "float3x3 m = (float3x3)W; float4 r = W[1]; float4x4 k = W; k[0] = r; k[1][2] = 3;",
        "float2x2 q = float2x2( 1, 2, 3, 4 );",
        "return float4( mul( p, m ), 1 ) + r + k[0] + ( r % 2.0 ) + q[0].x; }"
    ].join("\n"))).techniques[0].passes[0].stages[0].source;
    for (const expected of [
        "float3x3 m = to_float3x3( ( Globals ).W );",
        "float4 r = matrixRow( ( Globals ).W, 1 );",
        "( MatrixRow4LH<4>( k, 0 ) ) = ( r );",
        "( ( ( k )[2] )[1] ) = ( 3 );",
        "float2x2 q = transpose( float2x2( 1, 2, 3, 4 ) );",
        "( fmod( r, 2.0 ) )",
        "( matrixRow( q, 0 ) ).x"
    ])
    {
        assert.ok(vs.includes(expected), expected);
    }
});

test("identical stages across permutations share one compile, as Carbon's m_compiled does", () =>
{
    const session = new ShaderCompilerSession({ read: () => null, compilerFactories: new Map() });
    const compiler = new EffectCompilerMetal(session);
    const text = effect("", "float4 ps(): SV_Target { return 1; }");
    const first = new EffectData();
    const second = new EffectData();
    assert.equal(compiler.CompileEffect(InlineString.makeInlineString__StartEnd({ text }, 1, text.length), [], first), true);
    assert.equal(compiler.CompileEffect(InlineString.makeInlineString__StartEnd({ text }, 1, text.length), [new Macro("UNUSED", "1")], second), true);
    assert.equal(compiler._compiled.size, 2);
    assert.equal(second.techniques[0].passes[0].stages[1].shaderData, first.techniques[0].passes[0].stages[1].shaderData);
});

// Carbon's DefaultValuesTest.cpp and DeterminismTest.cpp cases added upstream
// with 65a49ea35 and 12c0cbbd1, on sources of the same shape.

test("Carbon DefaultValues.MixedIntAndFloatInitializersAreEvaluatedAsFloat (65a49ea35): int and float operands evaluate in float", () =>
{
    const cases = [
        ["IntDivFloat", "1/5000.f", 1 / 5000],
        ["IntMulFloat", "2*3.5", 7],
        ["IntAddFloat", "1+0.5", 1.5],
        ["IntSubFloat", "10-0.25", 9.75],
        ["FloatDivInt", "1.f/5000", 1 / 5000],
        ["FloatMulInt", "3.5*2", 7],
        ["FloatAddInt", "0.5+1", 1.5],
        ["FloatSubInt", "10.25-1", 9.25],
        // Two ints evaluate in int.
        ["IntDivInt", "7/2", 3]
    ];
    const declarations = cases.map(([name, initializer]) => `float ${name} = ${initializer};`).join("\n");
    const sum = cases.map(([name]) => name).join(" + ");
    const ps = compileOk(effect(declarations, `float4 ps(): SV_Target { return ${sum}; }`)).techniques[0].passes[0].stages[1];
    const view = new DataView(ps.defaultValues.buffer);
    for (const [name, initializer, expected] of cases)
    {
        const constant = ps.constants.find(c => c.name === name);
        assert.equal(view.getFloat32(constant.offset, true), Math.fround(expected), `${name} = ${initializer}`);
    }
});

test("Carbon Determinism.MetalPatchedShaderDoesNotDependOnEarlierStrings (12c0cbbd1): token pasting does not change the patched stages", () =>
{
    // The two sources have the same lines, so the generated #line numbers match.
    const globals = [
        "#define CAT( a, b ) a ## b",
        "float4 p0;",
        "struct VsIn { float4 pos : POSITION; float2 uv : TEXCOORD0; };",
        "struct VsOut { float4 pos : SV_Position; float2 uv : TEXCOORD0; };"
    ].join("\n");
    const vs = "VsOut vs( VsIn input ) { VsOut o; o.pos = input.pos; o.uv = input.uv; return o; }";
    const a = compileOk(effect(globals, "float4 ps( VsOut input ): SV_Target { return ( p0 + p0 ) * input.uv.x; }", vs)).techniques[0].passes[0].stages;
    const b = compileOk(effect(globals, "float4 ps( VsOut input ): SV_Target { return ( CAT( p, 0 ) + CAT( p, 0 ) ) * input.uv.x; }", vs)).techniques[0].passes[0].stages;
    assert.equal(a.length, 2);
    assert.equal(b.length, a.length);
    for (let i = 0; i < a.length; ++i)
    {
        assert.ok(a[i].source.includes("_p0000"), `stage ${i}: patching generates locally numbered names`);
        assert.equal(b[i].source, a[i].source, `stage ${i}`);
    }
});

test("Carbon Determinism.MetalPatchedShaderDoesNotDependOnEarlierStages (12c0cbbd1): a stage's patch does not depend on the stages patched before it", () =>
{
    // t0's vertex shader has one input in the first source and three in the
    // second, on the same line; t1 is the same in both.
    const source = vsFirst => `
struct VsIn { float4 pos : POSITION; float2 uv : TEXCOORD0; };
struct VsOut { float4 pos : SV_Position; float2 uv : TEXCOORD0; };
${vsFirst}
VsOut vs( VsIn input ) { VsOut o; o.pos = input.pos; o.uv = input.uv; return o; }
float4 ps( VsOut input ): SV_Target { return float4( input.uv, 0.0, 1.0 ); }
technique t0 { pass p0 { vertexshader = compile vs_3_0 vsFirst(); pixelshader = compile ps_3_0 ps(); } }
technique t1 { pass p0 { vertexshader = compile vs_3_0 vs(); pixelshader = compile ps_3_0 ps(); } }
`;
    const a = compileOk(source("float4 vsFirst( float4 pos : POSITION ): SV_Position { return pos; }")).techniques;
    const b = compileOk(source("float4 vsFirst( float4 pos : POSITION, float4 c : COLOR0, float2 t : TEXCOORD1 ): SV_Position { return pos + c + t.xyxy; }")).techniques;
    assert.equal(a.length, 2);
    assert.equal(b.length, 2);
    const stagesA = a[1].passes[0].stages;
    const stagesB = b[1].passes[0].stages;
    assert.equal(stagesB.length, stagesA.length);
    for (let i = 0; i < stagesA.length; ++i)
    {
        assert.equal(stagesB[i].source, stagesA[i].source, `t1 stage ${i}`);
    }
});

// Carbon defects, reproduced.

test("a forward declaration takes the parameters its definition gained, without their bindings (EffectCompilerMetal.cpp:203-294 at a0d47196)", () =>
{
    const data = compileOk(`
float4 vs(): SV_Position { return float4( 0.0, 0.0, 0.0, 1.0 ); }
float ForwardDeclared( float a );
float WithoutGlobals( float a );
float ps(): SV_Target { return ForwardDeclared( WithoutGlobals( 1.0 ) ); }
cbuffer cb0 : register( b3 ) { float Value; };
float ForwardDeclared( float a ) { return a * Value; }
float WithoutGlobals( float a ) { return a; }
technique t0 { pass p0 { vertexshader = compile vs_3_0 vs(); pixelshader = compile ps_3_0 ps(); } }
`);
    const ps = data.techniques[0].passes[0].stages[1].source;
    const declaration = ps.search(/\nfloat ForwardDeclared\( constant cb0& __cbuffer_\d+, float a \);/u);
    assert.ok(declaration > ps.indexOf("struct  cb0{"), ps);
    assert.ok(ps.indexOf("\nfloat WithoutGlobals( float a );") < ps.indexOf("struct  cb0{"), ps);
    assert.match(ps, /float ForwardDeclared\( constant cb0& __cbuffer_\d+ \[\[ CBUFFER\(3\) \]\], float a \)\s*\{/u);
});

test("Carbon defect: only the first name of a global declaration is filed (EffectCompilerMetal.cpp:739-742)", () =>
{
    const ps = compileOk(effect("float a, b;", "float4 ps(): SV_Target { return float4( a, b, 0, 1 ); }")).techniques[0].passes[0].stages[1];
    // trinity d51f106cc gives GlobalsData a dummy location, so the members' own location is written inside it.
    assert.ok(ps.source.includes("#line 1 \"GlobalsData\"\nstruct  GlobalsData{\n#line 1 \"/memory\"\nfloat a;float b;};"), ps.source);
    // `a` is reached through Globals; `b` is left as an undeclared name.
    assert.ok(ps.source.includes("return float4( ( Globals ).a, b, 0, 1 );"));
});

test("Carbon defect: PatchVpos swizzles a float3 VPOS with .x (EffectCompilerMetal.cpp:2645)", () =>
{
    const ps = compileOk(effect("", "float4 ps( float4 p : POSITION, float3 v : VPOS ): SV_Target { return float4( v, p.x ); }")).techniques[0].passes[0].stages[1];
    assert.match(ps.source, /\( v \) = \( \( \( __stageIn_p\d{4} \)\.__p_p\d{4} \)\.x \);/u);
});

test("Carbon defect: a Metal stage never carries its entry point's annotations (EffectCompilerMetal.cpp:5145, :5262)", () =>
{
    const ps = compileOk(effect("", "float4 ps(): SV_Target < string Tag = \"x\"; > { return 1; }")).techniques[0].passes[0].stages[1];
    assert.equal(ps.annotations.annotations.size, 0);
});

test("Carbon quirk: SV_VERTEXID is a vertex_id without the base_vertex subtraction (EffectCompilerMetal.cpp:2495)", () =>
{
    const vs = compileOk(effect("", "float4 ps(): SV_Target { return 1; }",
        "float4 vs( uint id : SV_VERTEXID ): SV_Position { return float4( id, 0.0, 0.0, 1.0 ); }")).techniques[0].passes[0].stages[0];
    assert.ok(vs.source.includes("uint id[[ vertex_id ]]"));
    assert.ok(!vs.source.includes("base_vertex"));
});

test("Carbon defect: a used half global divides by a zero alignment (EffectCompilerMetal.cpp:3588-3596); the port throws", () =>
{
    assert.throws(() => compile(effect("half h;", "float4 ps(): SV_Target { return h; }")), /divides by its zero alignment/u);
});

test("Carbon quirk: a used uint or bool global with an initializer does not compile", () =>
{
    for (const global of ["uint u = 1u;", "bool u = true;"])
    {
        const { compiled, messages } = compile(effect(global, "float4 ps(): SV_Target { return u; }"));
        assert.equal(compiled, false, global);
        assert.deepEqual(messages, ["(1): error t1014: type mismatch"], global);
    }
});

test("Carbon quirk: a struct global that is not a known constant buffer takes buffer slot 3, a vertex stream", () =>
{
    const { compiled, messages } = compile(effect("struct S { float4 a; };\nS g;", "float4 ps(): SV_Target { return g.a; }"));
    assert.equal(compiled, false);
    assert.deepEqual(messages, ["mainPS(1): error t1046: Couldn't allocate a register for g. Reason: register 3 already assigned to ."]);
});

test("Carbon quirk: an unregistered cbuffer and the globals both take CBUFFER(0)", () =>
{
    const { compiled, messages } = compile(effect("cbuffer X { float c; }\nfloat d;", "float4 ps(): SV_Target { return c + d; }"));
    assert.equal(compiled, false);
    assert.match(messages[0], /Couldn't allocate a register for Globals\. Reason: register 4 already assigned to __cbuffer_\d+\./u);
});

test("Carbon quirk: an explicit texture register is not kept", () =>
{
    const ps = compileOk(effect("Texture2D t : register(t5);", "float4 ps(): SV_Target { return t.Load( int3( 0, 0, 0 ) ); }")).techniques[0].passes[0].stages[1];
    assert.ok(ps.source.includes("texture2d<float> t [[ texture(0) ]]"));
    assert.deepEqual([...ps.textures.keys()], [0]);
});

// The library's skinned selection mask: constant buffers, a bone buffer and
// vertex inputs through the Metal compiler, opened at /custom/ through the
// library build's reader.

test("selection/skinned_selectionmask.fx compiles for Metal", () =>
{
    const session = new ShaderCompilerSession({ read: readLibraryFile, compilerFactories: new Map() });
    const file = session.includeHandler.Open("/custom/selection/skinned_selectionmask.fx");
    const compiler = new EffectCompilerMetal(session);
    const data = new EffectData();
    const compiled = compiler.CompileEffect(InlineString.makeInlineString__StartEnd(file.data, 1, file.data.text.length), [new Macro("PLATFORM", "10")], data);
    session.messages.Flush();
    assert.deepEqual(session.messages.output, []);
    assert.equal(compiled, true);

    const [vs, ps] = data.techniques[0].passes[0].stages;
    assert.ok(vs.source.includes("constant EveSpaceObjectVSData& PerObjectVS"));
    assert.ok(vs.source.includes("constant EveSpaceScenePerFrameVSData& PerFrameVS"));
    assert.ok(vs.source.includes("device const BoneTransform* BoneTransforms"));
    // Carbon's AutoAssignRegisters gives the bone buffer a Metal SRV slot of its
    // own choosing (AddUsedGlobalsAsFunctionParams drops the declared t0):
    // SRV 4, then the per-object and per-frame buffers at b3 and b1.
    assert.deepEqual(vs.registerInputs.map(r => [r.registerType, r.registerIndex]), [[33, 4], [0, 3], [0, 1]]);
    // POSITION and BLENDINDICES, numbered in order.
    assert.deepEqual(vs.pipelineInputs.map(input => [input.name, input.registerIndex, input.dimension]), [[0, 0, 3], [6, 1, 4]]);
    assert.deepEqual(vs.constants, []);
    assert.deepEqual(ps.constants.map(c => [c.name, c.offset, c.size]), [["SelectionChannel", 0, 16]]);
    assert.ok(ps.source.includes("[[ color(0) ]]"));
});

test("the driver writes a Metal container for the selection mask", () =>
{
    const { bytes, messages } = CompileEffectFile("/custom/selection/skinned_selectionmask.fx", {
        read: readLibraryFile,
        compilers: new Map([[Platform.PLATFORM_METAL, session => new EffectCompilerMetal(session)]]),
        defines: [new Macro("PLATFORM", "10")]
    });
    assert.deepEqual(messages, []);
    assert.ok(bytes instanceof Uint8Array && bytes.length > 0);
});
