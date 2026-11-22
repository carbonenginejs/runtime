import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compileLibrary } from "../../scripts/shadercompiler/compile-library.mjs";
import { CjsCarbonEffectReader } from "../../src/resource/format/carbonEffect/CjsCarbonEffectReader.js";
import { readGlslBackendBlock } from "../../src/resource/formats/webgl/core/glslBackendBlock.js";
import { CompileEffectFile } from "../../src/resource/shader/compiler/ShaderCompiler/shaderCompiler.js";
import { Platform } from "../../src/resource/shader/compiler/platforms.js";
import { Macro } from "../../src/resource/shader/compiler/Macro.js";
import { CjsFxEffectCompilerWebGL2 } from "../../src/resource/shader/compiler/EffectCompilerWebGL2/index.js";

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
        defines: [ new Macro("PLATFORM", "webgl2") ]
    });
    assert.deepEqual(messages, []);
    assert.ok(bytes);
    const shaderData = results[0].techniques[0].passes[0].stages.find(stage => stage.type === 1).shaderData;
    return typeof shaderData === "string" ? shaderData : new TextDecoder().decode(shaderData);
}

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

    // Hexadecimal and octal literals are uints as HLSL types them, converted from the int text literal() writes.
    const hex = compilePixelGlsl(`float4 ps(float4 p : SV_Position) : SV_Target
        {
            int i = int(p.x);
            uint g = 0x3;
            return float4(i * 0x3, i < 010, g, i * 3);
        }`);
    assert.ok(hex.includes("uint g = uint(3);"));
    assert.ok(hex.includes("(uint(i) * uint(3))"));
    assert.ok(hex.includes("(uint(i) < uint(8))"));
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
