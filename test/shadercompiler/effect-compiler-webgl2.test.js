import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compileLibrary } from "../../scripts/shadercompiler/compile-library.mjs";
import { CjsCarbonEffectReader } from "../../src/resource/format/carbonEffect/CjsCarbonEffectReader.js";
import { readGlslBackendBlock } from "../../src/resource/format/carbonEffect/glslBackendBlock.js";
import { CompileEffectFile } from "../../src/resource/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../src/resource/shader/compiler/core/platforms.js";
import { Macro } from "../../src/resource/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGL2 } from "../../src/resource/shader/compiler/core/EffectCompilerWebGL2/index.js";

const EFFECT = "specialfx/backgroundimage.fx";

/**
 * Compiles one effect for every target and reads its WebGL2 body back.
 *
 * @param {string} effect The library path.
 * @returns {{ written: string[], pass: object, vertex: string, pixel: string, block: object }} What came out.
 */
function compileWebgl2(effect)
{
    const out = mkdtempSync(join(tmpdir(), "cjs-webgl2-"));
    try
    {
        const written = compileLibrary(out, [ effect ]).map(file => file.path);
        const base = effect.replace(/\.fx$/u, "");
        const bytes = new Uint8Array(readFileSync(join(out, `graphics/effect.webgl/cjs/${base}.sm_hi`)));
        const pass = new CjsCarbonEffectReader(bytes, { source: effect }).readDescription(0).techniques[0].passes[0];
        const text = type => new TextDecoder().decode(pass.stages.find(stage => stage.type === type).shaderData.bytes);
        return { written, pass, vertex: text(0), pixel: text(1), block: readGlslBackendBlock(pass.backendBlock.bytes) };
    }
    finally
    {
        rmSync(out, { recursive: true, force: true });
    }
}

test("one effect is written to both trees at every shader model", () =>
{
    const { written } = compileWebgl2(EFFECT);
    for (const tree of [ "effect.webgpu", "effect.webgl" ])
    {
        for (const model of [ "sm_hi", "sm_lo", "sm_depth" ])
        {
            assert.ok(written.includes(`graphics/${tree}/cjs/specialfx/backgroundimage.${model}`));
        }
    }
});

test("an effect standing in for shipped compute is written for WebGL2 alone", () =>
{
    const { written } = compileWebgl2("specialfx/gpuparticles/update.fx");
    assert.ok(written.includes("graphics/effect.webgl/cjs/specialfx/gpuparticles/update.sm_hi"));
    assert.ok(!written.some(path => path.includes("effect.webgpu")));
});

test("the whole library compiles for WebGL2", () =>
{
    const out = mkdtempSync(join(tmpdir(), "cjs-webgl2-"));
    try
    {
        const skipped = [];
        compileLibrary(out, undefined, (tree, name, reason) => skipped.push([ tree, name, reason ]));

        // Every effect compiles: the V5 skin double's Main pixel stage binds WebGL2's 16 texture units at every tier, as
        // the ray-traced shadow mask is left out of the WebGL2 compile (Carbon/SpaceScene/DynamicLighting.fxh).
        assert.deepEqual(skipped, []);
    }
    finally
    {
        rmSync(out, { recursive: true, force: true });
    }
});

test("a vertex-stage structured buffer is the bone block the AL fills", () =>
{
    const { block, vertex } = compileWebgl2("selection/skinned_selectionmask.fx");
    const binding = block.stages.vertex.bindings.find(item => item.kind === "structuredUbo");
    assert.deepEqual([ binding.registerIndex, binding.name, binding.strideBytes, binding.capacityElements ], [ 0, "CjsSb0", 48, 69 ]);
    assert.ok(vertex.includes("uniform CjsSb0Block"));
    assert.ok(vertex.includes("vec4 data[207];"));
    assert.ok(vertex.indexOf("struct BoneTransform") < vertex.indexOf("cjs_read_CjsSb0"));
});

test("the WebGL2 pass carries the GLSL block the AL binds from", () =>
{
    const { block } = compileWebgl2(EFFECT);
    const { vertex, pixel } = block.stages;

    assert.deepEqual(vertex.bindings.map(binding => [ binding.kind, binding.registerIndex, binding.name, binding.style ]),
        [ [ "constantBuffer", 1, "vs_cb1", "array" ] ]);
    assert.deepEqual(vertex.stageInputs.map(input => [ input.register, input.name, input.semanticName, input.semanticIndex, input.componentTypeName ]),
        [ [ 0, "in_POSITION0", "POSITION", 0, "float32" ], [ 1, "in_TEXCOORD0", "TEXCOORD", 0, "float32" ] ]);

    assert.deepEqual(pixel.stageOutputs.map(output => [ output.name, output.semanticName, output.semanticIndex ]),
        [ [ "out_SV_Target0", "SV_Target", 0 ] ]);
    const texture = pixel.bindings.find(binding => binding.kind === "resource");
    assert.equal(texture.name, "BackgroundMap");
    assert.equal(texture.samplerType, "sampler2D");
    assert.deepEqual(texture.pairedSamplerRegisters, [ 0 ]);
    assert.deepEqual(pixel.bindings.filter(binding => binding.kind === "constantBuffer").map(binding => [ binding.name, binding.registerIndex, binding.sizeInVec4 ]),
        [ [ "ps_cb2", 2, 118 ], [ "ps_cb0", 0, 4 ] ]);
});

test("the WebGL2 stages are GLSL ES 3.00 that keeps WebGL2's clip convention", () =>
{
    const { vertex, pixel } = compileWebgl2(EFFECT);

    assert.ok(vertex.startsWith("#version 300 es\n"));
    assert.ok(pixel.startsWith("#version 300 es\n"));
    assert.ok(vertex.includes("uniform vec3 ssyf;"));
    assert.ok(vertex.includes("gl_Position.z = 2.0 * gl_Position.z - gl_Position.w;"));

    // Stages link varyings by name.
    assert.ok(vertex.includes("out vec2 v_TEXCOORD0;"));
    assert.ok(pixel.includes("in vec2 v_TEXCOORD0;"));

    // Vector comparisons are functions; a sampler is not a value.
    assert.ok(pixel.includes("lessThan(uv, vec2(0.0))"));
    assert.ok(!/\bSampler\b|BackgroundMapSampler/u.test(pixel));
    assert.ok(!/__/u.test(vertex + pixel));
});

/**
 * Compiles a pixel shader for WebGL2 alone and returns its GLSL.
 *
 * @param {string} source The HLSL declarations, with a pixel shader `ps`.
 * @returns {string} The pixel stage's GLSL.
 */
function compilePixelGlsl(source)
{
    const results = [];
    const factory = session =>
    {
        const compiler = new CjsFxEffectCompilerWebGL2(session);
        return {
            Create: () => compiler.Create(),
            CompileEffect: (text, defines, result) =>
            {
                const ok = compiler.CompileEffect(text, defines, result);
                results.push(result);
                return ok;
            }
        };
    };
    const { bytes, messages } = CompileEffectFile("/probe.fx", {
        read: () => `${source}\ntechnique Main { pass P { PixelShader = compile ps_5_0 ps(); } }`,
        compilers: new Map([ [ Platform.PLATFORM_WEBGL2, factory ] ]),
        defines: [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGL2)) ]
    });
    assert.deepEqual(messages, []);
    assert.ok(bytes);
    const shaderData = results[0].techniques[0].passes[0].stages.find(stage => stage.type === 1).shaderData;
    return typeof shaderData === "string" ? shaderData : new TextDecoder().decode(shaderData);
}

test("a vertex function two passes compile keeps its explicit register in both (CE-484)", () =>
{
    // Carbon's PatchShader swapped the entry parameter's registers onto the wrapper's, so the second pass found none,
    // auto-assigned a slot and GLSL refused the structured buffer as a b register.
    const results = [];
    const factory = session =>
    {
        const compiler = new CjsFxEffectCompilerWebGL2(session);
        return {
            Create: () => compiler.Create(),
            CompileEffect: (text, defines, result) =>
            {
                const ok = compiler.CompileEffect(text, defines, result);
                results.push(result);
                return ok;
            }
        };
    };
    const { bytes, messages } = CompileEffectFile("/probe.fx", {
        read: () => `struct Bone { float4 r0; float4 r1; float4 r2; };
            StructuredBuffer<Bone> Bones : register(t0);
            float4 VS(float4 p : POSITION, uint i : BLENDINDICES) : SV_Position { return p + Bones[i].r0; }
            float4 PS() : SV_Target { return 1; }
            technique Main {
                pass A { VertexShader = compile vs_5_0 VS(); PixelShader = compile ps_5_0 PS(); }
                pass B { VertexShader = compile vs_5_0 VS(); PixelShader = compile ps_5_0 PS(); } }`,
        compilers: new Map([ [ Platform.PLATFORM_WEBGL2, factory ] ]),
        defines: [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGL2)) ]
    });
    assert.deepEqual(messages, []);
    assert.ok(bytes);
    const [ a, b ] = results[0].techniques[0].passes.map(pass => pass.stages.find(stage => stage.type === 0));
    assert.deepEqual(b.shaderData, a.shaderData);
    assert.deepEqual(b.textures, a.textures);
});

test("a non-square matrix constructor is the transpose of its rows as columns", () =>
{
    const pixel = compilePixelGlsl(`float4 A; float4 B; float4 C;
        float4x3 Joint(float4 r0, float4 r1, float4 r2) { return transpose(float3x4(r0, r1, r2)); }
        float4 ps(float4 p : SV_Position) : SV_Target { float3x4 m = float3x4(A, B, C); return m[1] + float4(mul(float4(p.xyz, 1), Joint(A, B, C)), 1); }`);
    assert.match(pixel, /mat4x3 m = transpose\(mat3x4\(/u);
    assert.match(pixel, /return transpose\(transpose\(mat3x4\(r0, r1, r2\)\)\);/u);
});

test("a u literal is a uint in GLSL, and a shift keeps its left operand's type", () =>
{
    const pixel = compilePixelGlsl(`float F(int x) { return 1.0; } float F(uint x) { return 2.0; }
        float4 ps(float4 p : SV_Position) : SV_Target
        {
            int i = int(p.x) - 3;
            uint u = uint(p.y);
            uint product = (i * 3u) % 9u;
            int shifted = i >> u;
            return float4(product, shifted, F(3u), max(i, 3u));
        }`);

    // GLSL ES 3.00 converts nothing implicitly: the int operand is converted to uint, as HLSL does.
    assert.ok(pixel.includes("(uint(i) * 3u)"));
    assert.ok(pixel.includes("(i >> u)"));
    assert.ok(pixel.includes("max(uint(i), 3u)"));
    // F(3u) resolves to the uint overload, whose body returns 2.0.
    assert.ok(pixel.includes("float F(uint x)"));

    // Hexadecimal and octal literals are uints as HLSL types them, and keep their form with a u suffix.
    const hex = compilePixelGlsl(`float4 ps(float4 p : SV_Position) : SV_Target
        {
            int i = int(p.x);
            uint g = 0x3;
            return float4(i * 0x3, i < 010, g, i * 3);
        }`);
    assert.ok(hex.includes("uint g = 0x3u;"));
    assert.ok(hex.includes("(uint(i) * 0x3u)"));
    assert.ok(hex.includes("(uint(i) < 010u)"));
    assert.ok(hex.includes("(i * 3)"));
    assert.ok(pixel.includes("F(3u)"));
    assert.ok(!pixel.includes("float F(int x)"));
});

test("a compound assignment in GLSL applies the operator in the operands' common type", () =>
{
    const pixel = compilePixelGlsl(`float4 ps(float4 p : SV_Position) : SV_Target
        {
            int i = int(p.x) + 3;
            i *= 0.5;
            int j = int(p.x) - 6;
            uint u = uint(p.y) + 4;
            j /= u;
            float f = p.x;
            f *= i;
            return float4(i, j, f, 1);
        }`);

    assert.ok(pixel.includes("i = int((float(i) * 0.5));"));
    assert.ok(pixel.includes("j = int((uint(j) / u));"));
    assert.ok(!pixel.includes("int(0.5)"));
    // A float target with an int operand already computes in float.
    assert.ok(pixel.includes("f *= float(i);"));
});

// An integer literal prints from its token text, with the type TypeConversionStrict gives it. The values are
// fxc's: 2147483647 is an int; the hexadecimal and octal literals are uints; 4294967295 is the int -1 and
// 2147483648 the int -2147483648; -3u is the uint 4294967293, which GLSL's unary minus on a uint gives.
test("integer literals at and above 2147483647 keep their 32 bits and their HLSL type in GLSL", () =>
{
    const pixel = compilePixelGlsl(`float4 ps(float4 p : SV_Position) : SV_Target
        {
            uint s = uint(p.x) + 28u;
            float4 a = float4(2147483647 >> s, 0x7FFFFFFF >> s, 0x80000000u >> s, 0xFFFFFFFFu >> s);
            float4 b = float4(4294967295 >> s, 2147483648 >> s, 020000000000 >> s, 017777777777 >> s);
            float4 c = float4(-3u >> s, 0xFFFF3C00u & 0xFFFF, 00 + s, 0);
            return a + b + c;
        }`);

    assert.ok(pixel.includes("(2147483647 >> s)"));
    assert.ok(pixel.includes("(0x7FFFFFFFu >> s)"));
    assert.ok(pixel.includes("(0x80000000u >> s)"));
    assert.ok(pixel.includes("(0xFFFFFFFFu >> s)"));
    assert.ok(pixel.includes("((-1) >> s)"));
    assert.ok(pixel.includes("((-2147483647 - 1) >> s)"));
    assert.ok(pixel.includes("(020000000000u >> s)"));
    assert.ok(pixel.includes("(017777777777u >> s)"));
    assert.ok(pixel.includes("((-3u) >> s)"));
    assert.ok(pixel.includes("(0xFFFF3C00u & 0xFFFFu)"));
    // An octal zero is an int, converted where it meets a uint.
    assert.ok(pixel.includes("(uint(00) + s)"));
    assert.ok(!pixel.includes("2147483647u"));
});

test("a struct initializer converts each value to its member's type in GLSL, through nested structs and arrays", () =>
{
    const pixel = compilePixelGlsl(`struct S { float a; uint b; int c; float d; };
        struct Pair { float x; uint y; };
        struct Q { Pair p; float z; };
        static const Pair T[2] = { { 1, 2 }, { 3.0, 4 } };
        float4 ps(float4 p : SV_Position) : SV_Target
        {
            uint s28 = uint(p.x) + 28u;
            uint k = uint(p.x);
            S s = { 1, 0xFFFFFFFF, 4294967295, -1 };
            Q q = { { 5, -1 }, 7 };
            Pair list[2] = { { 0x1l, 0xFFFFFFFFl }, T[k] };
            return float4(s.a + T[k + 1].x, s.b >> s28, s.c, s.d * T[k].y)
                + float4(q.p.x + q.z, q.p.y >> s28, list[0].x, list[0].y >> s28) * 16;
        }`);

    // GLSL ES 3.00 converts nothing implicitly, so each member's value is converted to its type.
    assert.ok(pixel.includes("Pair[2](Pair(float(1), uint(2)), Pair(3.0, uint(4)))"));
    assert.ok(pixel.includes("S(float(1), 0xFFFFFFFFu, (-1), float((-1)))"));
    assert.ok(pixel.includes("Q(Pair(float(5), uint((-1))), float(7))"));
    assert.ok(pixel.includes("Pair(float(0x1), uint((-1))), T[k]"));
});

test("l, L, ul, lu and UL suffixes are dropped in GLSL, and an l keeps a hexadecimal or octal literal int", () =>
{
    const pixel = compilePixelGlsl(`float4 ps(float4 p : SV_Position) : SV_Target
        {
            uint s = uint(p.x) + 28u;
            int i = int(p.x);
            return float4(0xFFFFFFFFl >> s, (010l - 9 + i) >> s, (0x1ul - 2 + i) >> s, 3lu + 3L + 3UL + 3l + 0x1lu + 0x1L);
        }`);

    assert.ok(pixel.includes("((-1) >> s)"));
    assert.ok(pixel.includes("(010 - 9)"));
    assert.ok(pixel.includes("(0x1u - uint(2))"));
    assert.ok(pixel.includes("(((((3u + uint(3)) + 3u) + uint(3)) + 0x1u) + uint(0x1))"));
    assert.ok(!/\d[lL]/u.test(pixel));
});

test("an integer literal wider than 32 bits, or a leading-zero literal with an 8 or 9, is refused in GLSL", () =>
{
    assert.throws(() => compilePixelGlsl(`float4 ps() : SV_Target { return float4(4294967296 >> 28, 0, 0, 1); }`), /does not fit in 32 bits/u);
    assert.throws(() => compilePixelGlsl(`float4 ps() : SV_Target { return float4(08, 0, 0, 1); }`), /is not an HLSL integer literal/u);
});

test("sincos is a block that evaluates x once and assigns both outs, as Carbon's Metal prelude does", () =>
{
    const pixel = compilePixelGlsl(`float4 ps(float4 p : SV_Position) : SV_Target
        {
            float s;
            float c;
            sincos(p.x * 2.0, s, c);
            float4 v = 0;
            sincos(p.yz, v.xy, v.zw);
            return float4(s, c, v.x, v.w);
        }`);

    assert.ok(pixel.includes("    {\n        float cjs_t0 = (p.x * 2.0);\n        s = sin(cjs_t0);\n        c = cos(cjs_t0);\n    }"));
    // GLSL assigns a multi-component swizzle directly.
    assert.ok(pixel.includes("    {\n        vec2 cjs_t1 = p.yz;\n        v.xy = sin(cjs_t1);\n        v.zw = cos(cjs_t1);\n    }"));
});

test("f16tof32 reads the low half of each component with unpackHalf2x16, one helper a width", () =>
{
    const pixel = compilePixelGlsl(`float4 ps(float4 p : SV_Position) : SV_Target
        {
            uint u = uint(p.x);
            uint2 w = uint2(p.yz);
            return float4(f16tof32(u), f16tof32(w), f16tof32(u >> 16));
        }`);

    assert.ok(pixel.includes("float cjs_f16tof32_1(uint x)\n{\n    return unpackHalf2x16(x).x;\n}"));
    assert.ok(pixel.includes("vec2 cjs_f16tof32_2(uvec2 x)\n{\n    return vec2(unpackHalf2x16(x.x).x, unpackHalf2x16(x.y).x);\n}"));
    assert.ok(pixel.includes("vec4(cjs_f16tof32_1(u), cjs_f16tof32_2(w), cjs_f16tof32_1((u >> uint(16))))"));
});

/**
 * Compiles a pixel shader for WebGL2 alone and returns its GLSL and the pass's block.
 *
 * @param {string} source The HLSL declarations, with a pixel shader `ps`.
 * @returns {{ pixel: string, block: object }} The pixel stage's GLSL and the GLSL backend block.
 */
function compilePixelPass(source)
{
    const { bytes, messages } = CompileEffectFile("/probe.fx", {
        read: () => `${source}\ntechnique Main { pass P { PixelShader = compile ps_5_0 ps(); } }`,
        compilers: new Map([ [ Platform.PLATFORM_WEBGL2, session => new CjsFxEffectCompilerWebGL2(session) ] ]),
        defines: [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGL2)) ]
    });
    assert.ok(bytes, messages.join("\n"));
    const pass = new CjsCarbonEffectReader(new Uint8Array(bytes), { source: "/probe.fx" }).readDescription(0).techniques[0].passes[0];
    return {
        pixel: new TextDecoder().decode(pass.stages.find(stage => stage.type === 1).shaderData.bytes),
        block: readGlslBackendBlock(pass.backendBlock.bytes)
    };
}

const COMPARISON_SOURCE = `DepthTexture2D<float> ShadowMap : register(t1);
    Texture2D Colour : register(t0);
    SamplerState LinearSampler : register(s0);
    SamplerComparisonState ShadowSampler : register(s1)
    {
        ComparisonFunc = Greater;
    };
    float4 ps(float4 p : SV_Position) : SV_Target
    {
        float lit = ShadowMap.SampleCmpLevelZero(ShadowSampler, p.xy, p.z);
        float offset = ShadowMap.SampleCmpLevelZero(ShadowSampler, p.xy, p.z, int2(1, -1));
        return Colour.Sample(LinearSampler, p.xy) * (lit + offset);
    }`;

test("SampleCmpLevelZero samples mip 0 of a shadow sampler, and the block records the comparison as the DXBC emitter does", () =>
{
    const { pixel, block } = compilePixelPass(COMPARISON_SOURCE);

    // GLSL ES 3.00 gives sampler2DShadow no default precision; the reference is the coordinate's last component.
    assert.ok(pixel.includes("uniform highp sampler2DShadow ShadowMap;"));
    assert.ok(pixel.includes("uniform sampler2D Colour;"));
    assert.ok(pixel.includes("float lit = textureLod(ShadowMap, vec3(p.xy, p.z), 0.0);"));
    assert.ok(pixel.includes("float offset = textureLodOffset(ShadowMap, vec3(p.xy, p.z), 0.0, ivec2(1, (-1)));"));

    // The AL takes the unit's sampler from pairedSamplerRegisters; the block reader derives the shadow type from comparison.
    const shadow = block.stages.pixel.bindings.find(binding => binding.name === "ShadowMap");
    assert.deepEqual(shadow, { kind: "resource", registerIndex: 1, name: "ShadowMap", samplerType: "sampler2DShadow", dimensionName: "texture2d", pairedSamplerRegisters: [ 1 ], comparison: true, samplerRegisterIndices: [ 1 ] });
    const colour = block.stages.pixel.bindings.find(binding => binding.name === "Colour");
    assert.equal(colour.comparison, undefined);
});

test("a texture read both with and without a comparison is refused, as one GLSL uniform cannot be both", () =>
{
    const mixed = COMPARISON_SOURCE.replace("return Colour.Sample(LinearSampler, p.xy)", "return ShadowMap.Load(int3(p.xy, 0)).x");
    assert.throws(() => compilePixelPass(mixed), /ShadowMap is read both with and without a comparison/u);
    const first = COMPARISON_SOURCE.replace("float lit = ShadowMap.SampleCmpLevelZero(ShadowSampler, p.xy, p.z);", "float lit = ShadowMap.Load(int3(p.xy, 0)).x;");
    assert.throws(() => compilePixelPass(first), /ShadowMap is read both with and without a comparison/u);
});

// Carbon's CommonArgDim keeps a scalar argument 0's shape (IntrinsicTypes.h:236-248); HLSL splats the scalar instead.
test("an intrinsic with a scalar first argument and a vector after it splats the scalar in GLSL, as HLSL does", () =>
{
    const pixel = compilePixelGlsl(`float4 ps(float4 p : SV_Position) : SV_Target
        {
            float s = p.x;
            float3 v = p.yzw;
            float3 a = lerp(s, v, 0.5);
            float3 b = step(0.5, v) + max(0, v);
            float3 c = s % v;
            return float4(a + b + c, 1);
        }`);

    assert.ok(pixel.includes("vec3 a = mix(vec3(s), v, vec3(0.5));"));
    assert.ok(pixel.includes("(step(vec3(0.5), v) + max(vec3(float(0)), v))"));
    assert.ok(pixel.includes("vec3 c = cjs_fmod_vec3(vec3(s), v);"));
    assert.ok(!pixel.includes("(v).x"));
});

// fxc splats a scalar argument of reflect, refract and faceforward as it does for lerp.
test("reflect, refract and faceforward with a scalar argument splat it in GLSL", () =>
{
    const pixel = compilePixelGlsl(`float4 ps(float4 p : SV_Position) : SV_Target
        {
            float s = p.x;
            float3 v = p.yzw;
            float3 r = reflect(s, v) + refract(s, v, 0.5) + faceforward(v, s, v);
            return float4(r, 1);
        }`);

    assert.ok(pixel.includes("reflect(vec3(s), v)"));
    assert.ok(pixel.includes("refract(vec3(s), v, 0.5)"));
    assert.ok(pixel.includes("faceforward(v, vec3(s), v)"));
});

// GLSL ES 3.00 takes % on integers only, and ReplaceFloatModulo rewrites a float % but not %=.
test("a float %= prints as an fmod assignment in GLSL", () =>
{
    const pixel = compilePixelGlsl(`float4 ps(float4 p : SV_Position) : SV_Target
        {
            float x = p.x;
            float3 y = p.xyz;
            float3 v = p.yzw;
            int i = int(p.y);
            int k = int(p.z);
            x %= v;
            y %= x;
            y.xz %= v.xy;
            i %= 2.5;
            k %= 3;
            return float4(x, y.x, i, k);
        }`);

    assert.ok(pixel.includes("x = (cjs_fmod_vec3(vec3(x), v)).x;"));
    assert.ok(pixel.includes("y = cjs_fmod_vec3(y, vec3(x));"));
    assert.ok(pixel.includes("y.xz = cjs_fmod_vec2(y.xz, v.xy);"));
    assert.ok(pixel.includes("i = int(cjs_fmod_float(float(i), 2.5));"));
    assert.ok(pixel.includes("k %= 3;"));
    assert.ok(!/\s%= [^3]/u.test(pixel));
});

test("cube GetDimensions captures its output index before storing dimensions in GLSL", () =>
{
    const declarations = "TextureCube T; void SetAndMove(out float value, inout int index) { value = 7; index = 1; }";
    const source = compilePixelGlsl(`${declarations}
        float4 ps():SV_Target { uint i = 0u; uint2 sizes = uint2(7u, 9u); T.GetDimensions(i, sizes[i]);
            float2 values = float2(1, 2); int index = 0; SetAndMove(values[index], index);
            return float4(float2(sizes), values.x, float(index)); }`);
    assert.match(source, /uint (cjs_t\d+) = i;\s*i = uint\(cjs_t\d+\.x\);\s*sizes\[\1\] = uint\(cjs_t\d+\.y\);/u);
    assert.match(source, /SetAndMove\(values\[index\], index\);/u);
    assert.throws(() => compilePixelGlsl(`TextureCube T;
        float4 ps():SV_Target { uint i = 0u, levels = 0u; uint2 sizes = uint2(7u, 9u);
            T.GetDimensions(2u, i, sizes[i], levels); return float4(float2(sizes), float(i), float(levels)); }`),
        /level count, which GLSL ES 3\.00 cannot query/u);
});

// HLSL evaluates an assignment's target once. The longhand forms GLSL needs (a type-changing a op= b, a float %=, a
// matrix *=) name the target twice, so an index that may have side effects is evaluated once into a temporary first.
// Casts and pure intrinsics are not side effects, and their targets print as they are.
test("an index with side effects in a target printed twice is evaluated once in GLSL", () =>
{
    const pixel = compilePixelGlsl(`int F(inout int c, int i) { c = c + 1; return i; }
        float4 ps(float4 p : SV_Position) : SV_Target
        {
            int c = 0;
            int n = int(p.x);
            int b[3] = { 4, 6, 9 };
            float a[2] = { p.x, p.y };
            float2x2 m[2] = { float2x2(p), float2x2(p) };
            b[F(c, n)] *= 0.5;
            a[F(c, int(p.z))] %= 2.0;
            m[F(c, 1)] *= float2x2(p.wzyx);
            b[F(c, F(c, 0))] %= 2.5;
            b[int(p.w)] %= 2.5;
            b[min(n, 1)] %= 2.5;
            b[F(c, 2)] += 1;
            return float4(c, b[1], a[0], m[1][0][0]);
        }`);

    assert.match(pixel, /\{\s+int (cjs_t\d+) = F\(c, n\);\s+b\[\1\] = int\(\(float\(b\[\1\]\) \* 0\.5\)\);\s+\}/u);
    assert.match(pixel, /int (cjs_t\d+) = F\(c, int\(p\.z\)\);\s+a\[\1\] = cjs_fmod_float\(a\[\1\], 2\.0\);/u);
    assert.match(pixel, /int (cjs_t\d+) = F\(c, 1\);\s+m\[\1\] = matrixCompMult\(m\[\1\], /u);
    assert.match(pixel, /int (cjs_t\d+) = F\(c, F\(c, 0\)\);\s+b\[\1\] = int\(cjs_fmod_float\(float\(b\[\1\]\), 2\.5\)\);/u);
    assert.ok(pixel.includes("b[int(p.w)] = int(cjs_fmod_float(float(b[int(p.w)]), 2.5));"));
    assert.ok(pixel.includes("b[min(n, 1)] = int(cjs_fmod_float(float(b[min(n, 1)]), 2.5));"));
    // A target printed once keeps its index in place.
    assert.ok(pixel.includes("b[F(c, 2)] += 1;"));
    assert.equal(pixel.match(/\[F\(/gu).length, 1);
});

// fxc gives the arguments of dot and distance the smallest non-scalar argument's shape: dot(s, v) is a dp3 of s.xxx
// and v, and dot(float4, float3) a dp3.
test("dot and distance splat a scalar argument and truncate to the smallest vector in GLSL", () =>
{
    const pixel = compilePixelGlsl(`float4 ps(float4 p : SV_Position) : SV_Target
        {
            float s = p.x;
            float3 v = p.yzw;
            return float4(dot(s, v), distance(s, v), dot(p, v), distance(v, s));
        }`);

    assert.ok(pixel.includes("dot(vec3(s), v)"));
    assert.ok(pixel.includes("distance(vec3(s), v)"));
    assert.ok(pixel.includes("dot((p).xyz, v)"));
    assert.ok(pixel.includes("distance(v, vec3(s))"));
    assert.ok(!pixel.includes("(v).x"));
});

// GLSL ES 3.00 leaves native smoothstep undefined unless a < b; D3D computes the formula for any edges.
test("smoothstep prints D3D's formula in GLSL, with equal edges selecting the step", () =>
{
    const pixel = compilePixelGlsl(`float4 ps(float4 p : SV_Position) : SV_Target
        {
            float2 v = smoothstep(p.xy, p.zw, p.yx);
            return float4(smoothstep(p.y, p.x, p.z), v, 1);
        }`);

    assert.ok(pixel.includes("float cjs_smoothstep_float(float a, float b, float x)\n{\n    float t = clamp((x - a) / (b - a), 0.0, 1.0);\n    t = (a == b ? (x > a ? 1.0 : 0.0) : t);\n    return t * t * (3.0 - 2.0 * t);\n}"));
    assert.ok(pixel.includes("    t = mix(t, vec2(greaterThan(x, a)), equal(a, b));"));
    assert.ok(pixel.includes("cjs_smoothstep_vec2(p.xy, p.zw, p.yx)"));
    assert.ok(!/[^_]smoothstep\(/u.test(pixel));
});

// fxc expands acos to a polynomial rather than calling a native acos, which rounds differently.
test("acos prints fxc's polynomial in GLSL", () =>
{
    const pixel = compilePixelGlsl(`float4 ps(float4 p : SV_Position) : SV_Target
        {
            return float4(acos(p.x), acos(p.yz), 1);
        }`);

    assert.ok(pixel.includes(`float cjs_acos_float(float x)
{
    float a = abs(x);
    float s = sqrt(1.0 - a);
    float p = ((a * -0.018729299306869507 + 0.07426100224256516) * a - 0.2121143937110901) * a + 1.5707287788391113;
    return p * s + (x < -x ? s * p * -2.0 + 3.1415927410125732 : 0.0);
}`));
    assert.ok(pixel.includes("    return p * s + mix(vec2(0.0), s * p * -2.0 + 3.1415927410125732, lessThan(x, -x));"));
    assert.ok(pixel.includes("cjs_acos_vec2(p.yz)"));
    assert.ok(!/[^_]acos\(/u.test(pixel));
});

test("a non-square matrix row is as wide as the matrix has columns in GLSL, and a row write is refused", () =>
{
    const pixel = compilePixelGlsl(`float3x4 A; float4x3 B;
        float4 ps(float4 p : SV_Position) : SV_Target
        {
            float4 a = A[2];
            return a + dot(B[1], p.xyz);
        }`);

    // HLSL float3x4 is stored as GLSL mat4x3 holding HLSL's columns; a row is a column of its transpose.
    assert.ok(pixel.includes("vec4 a = transpose(mat4x3(ps_cb0[0].xyz, ps_cb0[1].xyz, ps_cb0[2].xyz, ps_cb0[3].xyz))[2];"));
    assert.ok(pixel.includes("dot(transpose(mat3x4(ps_cb0[4], ps_cb0[5], ps_cb0[6]))[1], p.xyz)"));
    assert.throws(() => compilePixelGlsl(`float3x4 A; float4 ps(float4 p : SV_Position) : SV_Target { float3x4 m = A; m[1] = p; return m[1]; }`),
        /write to a matrix row .* not supported yet/u);
});

test("GLSL prints pow with a literal 2 or 4 as fxc's multiplies, and a zero matrix cast", () =>
{
    const pixel = compilePixelGlsl(`float4 ps(float4 p : SV_Position) : SV_Target { float4x4 m = (float4x4)0;
        return float4(pow(p.x, 2), pow(p.y, 4.0), pow(p.z, 10.0), 1) + m[0]; }`);
    assert.match(pixel, /cjs_pow2_float\(/u);
    assert.match(pixel, /cjs_pow4_float\(/u);
    assert.match(pixel, /pow\(.*, 10\.0\)/u);
    assert.match(pixel, /mat4x4\(0\.0\)/u);
});

test("a whole struct read from a constant buffer is built from its members' registers in GLSL", () =>
{
    const pixel = compilePixelGlsl(`struct Light { float4 position; float3 color; float radius; int kind; }; cbuffer C : register(b0) { float4 head; Light lights[2]; };
        float4 ps(float4 p : SV_Position) : SV_Target { Light l = lights[int(p.x)]; return float4(l.position.y, l.color.z, l.radius, l.kind); }`);
    assert.match(pixel, /Light l = Light\(ps_cb0\[1 \+ /u);
});

// PatchMatrixRows reads a row everywhere but an assignment's target, so a row passed to an out or inout parameter
// reaches the printer as a read, which is not a GLSL lvalue.
test("a matrix row, or part of one, passed to an out or inout parameter or incremented is refused in GLSL; an element is not", () =>
{
    const functions = "void F(out float4 o) { o = float4(1, 2, 3, 4); } void G(inout float x) { x += 1; }";
    assert.throws(() => compilePixelGlsl(`float3x4 A; ${functions} float4 ps(float4 p : SV_Position) : SV_Target { float3x4 m = A; F(m[1]); return m[1]; }`),
        /write to a matrix row as an out or inout argument or an increment .* not supported yet/u);
    assert.throws(() => compilePixelGlsl(`float4x4 M; ${functions} float4 ps(float4 p : SV_Position) : SV_Target { float4x4 m = M; G(m[1].x); return m[1]; }`),
        /write to a matrix row as an out or inout argument or an increment .* not supported yet/u);
    assert.throws(() => compilePixelGlsl(`float4x4 M; float4 ps(float4 p : SV_Position) : SV_Target { float4x4 m = M; m[1]++; return m[1]; }`),
        /write to a matrix row as an out or inout argument or an increment .* not supported yet/u);

    // m[1][2] is m[2][1] in the printed matrix, a GLSL lvalue.
    const pixel = compilePixelGlsl(`float4x4 M; ${functions} float4 ps(float4 p : SV_Position) : SV_Target { float4x4 m = M; G(m[1][2]); return m[1]; }`);
    assert.ok(pixel.includes("G(m[2][1]);"));
});

test("a constant-buffer aggregate index with side effects is refused in GLSL", () =>
{
    const declarations = `struct Light { float intensity; float radius; };
        int Next(inout int index) { int old = index; index += 1; return old; }`;
    const cbuffer = "cbuffer C : register(b0) { Light lights[2]; };";
    const aggregate = (index, buffers) => `${declarations} ${buffers}
        float4 ps():SV_Target { int index = 0; Light l = lights[${index}];
            return float4(l.intensity, l.radius, float(index), 1); }`;
    assert.throws(() => compilePixelGlsl(aggregate("Next(index)", cbuffer)),
        /side effects in a constant-buffer aggregate index/u);

    const member = aggregate("selector", "cbuffer C : register(b0) { int selector; Light lights[2]; };");
    const global = aggregate("selector", "int selector; cbuffer C : register(b1) { Light lights[2]; };");
    for (const source of [ member, global ])
    {
        assert.match(compilePixelGlsl(source), /Light\([^\n]*floatBitsToInt\(ps_cb0\[0\]\.x\)[^\n]*floatBitsToInt\(ps_cb0\[0\]\.x\)/u);
    }

    const scalar = compilePixelGlsl(`${declarations} ${cbuffer}
        float4 ps():SV_Target { int index = 0; float intensity = lights[Next(index)].intensity;
            return float4(intensity, 0, float(index), 1); }`);
    assert.equal([...scalar.matchAll(/Next\(index\)/gu)].length, 1);
});

test("constant arrays at a dynamic index in GLSL: two dimensions, a struct member at a nonzero lane, nested struct arrays", () =>
{
    const pixel = compilePixelGlsl(`struct L { float3 a; float b; };
        struct N { L inner[2]; float4 c; };
        cbuffer C : register(b0) { float4 head; float4 arr[2][3]; float s[2][2]; L lights[3]; N nested[2]; };
        float4 ps(float4 p : SV_Position) : SV_Target
        {
            int i = int(p.x) + 1;
            int j = int(p.y) + 2;
            return float4(arr[i][j].y, s[i][1], lights[i].b, nested[i].inner[1].b + nested[1].c.z);
        }`);

    // Registers: head 0, arr 1-6 (a[i][j] at 1 + 3i + j), s 7-10, lights 11-13, nested 14-19 (three registers each).
    assert.ok(pixel.includes("ps_cb0[1 + (i) * 3 + (j) * 1].y"));
    assert.ok(pixel.includes("ps_cb0[7 + (i) * 2 + (1) * 1].x"));
    assert.ok(pixel.includes("ps_cb0[11 + (i) * 1].w"));
    assert.ok(pixel.includes("ps_cb0[14 + (i) * 3 + (1) * 1].w"));
    assert.ok(pixel.includes("ps_cb0[16 + (1) * 3].z"));
});

test("scalar matrix selectors lower both nested buffers and local matrices to GLSL column-row indices", () =>
{
    for (const majorness of ["column_major", "row_major"])
    {
        const pixel = compilePixelGlsl(`struct Frame { ${majorness} float3x4 transform; };
            cbuffer C:register(b0) { Frame frame; };
            float4 ps(float4 p:SV_Position):SV_Target {
                float3x4 m = frame.transform;
                m._m03 = p.x;
                m._24 += 2;
                return float4(frame.transform._m03, frame.transform._24, m._m21, m._11);
            }`);
        assert.ok(!/\._(?:m[0-3][0-3]|[1-4][1-4])/u.test(pixel));
        assert.ok(pixel.includes("m[3][0] = p.x;"));
        assert.match(pixel, /m\[3\]\[1\] \+= /u);
        assert.ok(pixel.includes("m[1][2]"));
        assert.ok(pixel.includes("m[0][0]"));
    }
});

test("a constant-buffer array passed whole is an array constructor of its registers in GLSL, as HLSL passes an array argument by value", () =>
{
    const pixel = compilePixelGlsl(`struct Data { float4 Head; float2 Pairs[2]; float4 Rows[2][2]; };
        Data PerObjectPS;
        float4 Sum(float4 values[2]) { float4 total = 0; for (int i = 0; i < 2; ++i) { total += values[i]; } return total; }
        float2 Last(float2 values[2]) { return values[1]; }
        float4 ps():SV_Target { int i = int(PerObjectPS.Head.x); return Sum(PerObjectPS.Rows[i]) + float4(Last(PerObjectPS.Pairs), 0, 0); }`);

    // Registers: Head 0, Pairs 1-2 (one register an element), Rows 3-6 (Rows[i][j] at 3 + 2i + j).
    assert.ok(pixel.includes("vec4 Sum(vec4[2] values)"));
    assert.ok(pixel.includes("vec2[2](ps_cb4[1].xy, ps_cb4[2].xy)"));
    assert.ok(pixel.includes("vec4[2](ps_cb4[3 + (i) * 2], ps_cb4[4 + (i) * 2])"));
});

test("a whole float3 or float4x3 constant-buffer array passed as an argument is copied element by element in GLSL", () =>
{
    const pixel = compilePixelGlsl(`struct Data { float3 Dirs[2]; float4x3 Ms[2]; };
        Data PerObjectPS;
        float3 Last(float3 d[2]) { return d[1]; }
        float3 Row(float4x3 m[2]) { return m[1][3]; }
        float4 ps():SV_Target { return float4(Last(PerObjectPS.Dirs) + Row(PerObjectPS.Ms), 0); }`);

    // Registers: Dirs 0-1 (.xyz), Ms 2-4 and 5-7 (three columns an element).
    assert.ok(pixel.includes("vec3[2](ps_cb4[0].xyz, ps_cb4[1].xyz)"));
    assert.ok(pixel.includes("mat3x4[2](mat3x4(ps_cb4[2], ps_cb4[3], ps_cb4[4]), mat3x4(ps_cb4[5], ps_cb4[6], ps_cb4[7]))"));
});


test("hex integer digits are not floating suffixes in GLSL pow or scalar matrix casts", () =>
{
    const fragment = compilePixelGlsl(`float4 ps(float4 p:SV_Position):SV_Target {
        float x = 1.0 + 0.02 * p.x;
        return float4(pow(x, 0x2F), pow(x, 0x4f), pow(x, 0x2u), pow(x, 04));
    }`);
    assert.match(fragment, /pow\(x, float\(0x2Fu\)\)/u);
    assert.match(fragment, /pow\(x, float\(0x4fu\)\)/u);
    assert.match(fragment, /cjs_pow2_/u);
    assert.match(fragment, /cjs_pow4_/u);
    for (const literal of ["0x0F", "0x0f", "0x0Fu", "15"])
    {
        assert.throws(() => compilePixelGlsl(`float4 ps():SV_Target { float4x4 m = (float4x4)${literal}; return m[0]; }`), /conversion .*float4x4/u);
    }
    for (const literal of ["0x0u", "00", "0.0f"])
    {
        assert.match(compilePixelGlsl(`float4 ps():SV_Target { float4x4 m = (float4x4)${literal}; return m[0]; }`), /mat4x4\(0\.0\)/u);
    }
});
