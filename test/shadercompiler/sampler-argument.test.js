// A sampler passed to a function as an argument, as the shared avatar functions
// will take one: F( Texture2D t, SamplerState s, float2 uv ) with the texture
// passed too, and G( SamplerState s, float2 uv ) sampling a global texture.
// Each is called from two sites, once with the sampler paired with T by name
// (TSampler, point and wrap) and once with ClampSampler (point and clamp).
// T is two texels wide, 64 and 192 in red, and every site samples u = 1.25:
// wrap reads texel 0 and clamp texel 1, so each site's value names the sampler
// state it sampled with.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { CjsCarbonEffectReader } from "@carbonenginejs/resources/format";
import { readBackendBlock } from "@carbonenginejs/resources/format";
import { readGlslBackendBlock } from "@carbonenginejs/resources/format";
import { CompileEffectFile } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/platforms.js";
import { Macro } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { CjsFxEffectCompilerWebGL2 } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGL2/index.js";
import { CarbonSamplerDescriptor } from "../../src/trinityal/webgpu/core/samplerDescriptor.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";
import { getDevice, releaseDevice, wgslErrors } from "./support/dawn.js";

after(releaseDevice);

const DECLARATIONS = `Texture2D T;
    SamplerState TSampler { MinFilter = Point; MagFilter = Point; MipFilter = Point; AddressU = Wrap; AddressV = Wrap; };
    SamplerState ClampSampler { MinFilter = Point; MagFilter = Point; MipFilter = Point; AddressU = Clamp; AddressV = Clamp; };`;

const F_SOURCE = `${DECLARATIONS}
    float4 F( Texture2D t, SamplerState s, float2 uv ) { return t.Sample( s, uv ); }
    float4 ps() : SV_Target
    {
        float2 uv = float2( 1.25, 0.5 );
        return float4( F( T, TSampler, uv ).x, F( T, ClampSampler, uv ).x, 0, 1 );
    }`;

const G_SOURCE = `${DECLARATIONS}
    float4 G( SamplerState s, float2 uv ) { return T.Sample( s, uv ); }
    float4 ps() : SV_Target
    {
        float2 uv = float2( 1.25, 0.5 );
        return float4( G( TSampler, uv ).x, G( ClampSampler, uv ).x, 0, 1 );
    }`;

// G from one site, with a sampler not named for T: the form each avatar shader
// would take alone, one texture and one sampler state.
const G_ONE_SITE_SOURCE = `${DECLARATIONS}
    float4 G( SamplerState s, float2 uv ) { return T.Sample( s, uv ); }
    float4 ps() : SV_Target { return G( ClampSampler, float2( 1.25, 0.5 ) ); }`;

/** The red each site reads: texel 0 through wrap, texel 1 through clamp. */
const EXPECTED = [ 64 / 255, 192 / 255, 0, 1 ];

/**
 * Compiles a pixel shader for one target.
 *
 * @param {string} source The HLSL declarations, with a pixel shader `ps`.
 * @param {number} platform `Platform.PLATFORM_WEBGPU` or `Platform.PLATFORM_WEBGL2`.
 * @param {(fullPath: string) => (string|null)} [read] Reads an included file.
 * @returns {{ messages: string[], bytes: ArrayBuffer|null, stage: object }} The compile, and its pass's pixel stage.
 */
function compile(source, platform, read = () => null)
{
    const results = [];
    const Compiler = platform === Platform.PLATFORM_WEBGPU ? CjsFxEffectCompilerWebGPU : CjsFxEffectCompilerWebGL2;
    const factory = session =>
    {
        const compiler = new Compiler(session);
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
    const { bytes, messages } = CompileEffectFile("/custom/probe.fx", {
        read: path => path === "/custom/probe.fx" ? `${source}\ntechnique Main { pass P { PixelShader = compile ps_5_0 ps(); } }` : read(path),
        compilers: new Map([ [ platform, factory ] ]),
        defines: [ new Macro("PLATFORM", GetPlatformIdString(platform)) ]
    });
    return { messages, bytes, stage: results[0].techniques[0].passes[0].stages.find(stage => stage.type === 1) };
}

/**
 * Compiles for WebGPU and returns the pixel WGSL with the pass's bindings.
 *
 * @param {string} source The HLSL.
 * @param {(fullPath: string) => (string|null)} [read] Reads an included file.
 * @returns {{ wgsl: string, bindings: object[], samplers: object[] }} The WGSL, group 0's bindings and the stage's sampler records.
 */
function compileWgsl(source, read)
{
    const { messages, bytes, stage } = compile(source, Platform.PLATFORM_WEBGPU, read);
    assert.deepEqual(messages, []);
    assert.ok(bytes);
    const pass = new CjsCarbonEffectReader(new Uint8Array(bytes), { source: "/custom/probe.fx" }).readDescription(0).techniques[0].passes[0];
    return { wgsl: stage.shaderData, bindings: readBackendBlock(pass.backendBlock.bytes).bindGroups[0].bindings, samplers: [ ...stage.samplers.values() ] };
}

/**
 * Compiles for WebGL2 and returns the pixel GLSL, its block stage and the
 * sampler registers by name.
 *
 * @param {string} source The HLSL.
 * @param {(fullPath: string) => (string|null)} [read] Reads an included file.
 * @returns {{ glsl: string, block: object, registers: Map<string, number> }} What came out.
 */
function compileGlsl(source, read)
{
    const { messages, bytes, stage } = compile(source, Platform.PLATFORM_WEBGL2, read);
    assert.deepEqual(messages, []);
    assert.ok(bytes);
    const pass = new CjsCarbonEffectReader(new Uint8Array(bytes), { source: "/custom/probe.fx" }).readDescription(0).techniques[0].passes[0];
    return {
        glsl: new TextDecoder().decode(pass.stages.find(item => item.type === 1).shaderData.bytes),
        block: readGlslBackendBlock(pass.backendBlock.bytes).stages.pixel,
        registers: new Map([ ...stage.samplers ].map(([ register, record ]) => [ record.name, register ]))
    };
}

const VERTEX = `@vertex fn main(@builtin(vertex_index) id: u32) -> @builtin(position) vec4<f32> {
    let p = array<vec2<f32>, 3>(vec2<f32>(-1, -1), vec2<f32>(3, -1), vec2<f32>(-1, 3));
    return vec4<f32>(p[id], 0, 1);
}`;

/**
 * Draws one pixel of the WGSL with T and each sampler bound from its authored
 * state, as the AL binds them, and reads it back.
 *
 * @param {string} source The HLSL.
 * @returns {Promise<number[]>} The pixel's RGBA.
 */
async function drawOnDawn(source)
{
    const { wgsl, bindings, samplers } = compileWgsl(source);
    assert.deepEqual(await wgslErrors(wgsl), []);
    const device = await getDevice();
    const texture = device.createTexture({ size: [ 2, 1 ], format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    const target = device.createTexture({ size: [ 1, 1 ], format: "rgba32float", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const readback = device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    try
    {
        device.queue.writeTexture({ texture }, new Uint8Array([ 64, 0, 0, 255, 192, 0, 0, 255 ]), { bytesPerRow: 8 }, [ 2, 1 ]);
        const resource = binding => binding.generatedSymbol === "T"
            ? texture.createView()
            : device.createSampler(CarbonSamplerDescriptor(samplers.find(record => record.name === binding.generatedSymbol)));

        device.pushErrorScope("validation");
        const pipeline = device.createRenderPipeline({
            layout: "auto",
            vertex: { module: device.createShaderModule({ code: VERTEX }), entryPoint: "main" },
            fragment: { module: device.createShaderModule({ code: wgsl }), entryPoint: "main", targets: [ { format: "rgba32float" } ] }
        });
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginRenderPass({ colorAttachments: [ { view: target.createView(), loadOp: "clear", storeOp: "store" } ] });
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: bindings.map(binding => ({ binding: binding.binding, resource: resource(binding) }))
        }));
        pass.draw(3);
        pass.end();
        encoder.copyTextureToBuffer({ texture: target }, { buffer: readback, bytesPerRow: 256 }, [ 1, 1 ]);
        device.queue.submit([ encoder.finish() ]);
        assert.equal(await device.popErrorScope(), null);

        await readback.mapAsync(GPUMapMode.READ);
        const output = [ ...new Float32Array(readback.getMappedRange().slice(0)) ];
        readback.unmap();
        return output;
    }
    finally
    {
        texture.destroy();
        target.destroy();
        readback.destroy();
    }
}

/**
 * Asserts a pixel matches the expected values to rgba8unorm precision.
 *
 * @param {number[]} actual The pixel read back.
 * @param {number[]} expected The values each site should read.
 */
function assertPixel(actual, expected)
{
    for (let i = 0; i < 4; ++i)
    {
        assert.ok(Math.abs(actual[i] - expected[i]) < 1e-6, `channel ${i}: ${actual[i] * 255} against ${expected[i] * 255}`);
    }
}

test("WGSL: F keeps its texture and sampler parameters, and each call passes its own sampler", () =>
{
    const { wgsl } = compileWgsl(F_SOURCE);
    assert.ok(wgsl.includes("fn F(t : texture_2d<f32>, s : sampler, uv : vec2<f32>) -> vec4<f32>"));
    assert.ok(wgsl.includes("return textureSample(t, s, uv);"));
    assert.ok(wgsl.includes("F(T, TSampler, uv).x, F(T, ClampSampler, uv).x"));
});

test("WGSL: G keeps its sampler parameter, takes the global texture threaded before it, and each call passes its own sampler", () =>
{
    const { wgsl } = compileWgsl(G_SOURCE);
    // AddUsedGlobalsAsFunctionParams threads the global T as G's first parameter, under its own name.
    assert.ok(wgsl.includes("fn G(T : texture_2d<f32>, s : sampler, uv : vec2<f32>) -> vec4<f32>"));
    assert.ok(wgsl.includes("return textureSample(T, s, uv);"));
    assert.ok(wgsl.includes("G(T, TSampler, uv).x, G(T, ClampSampler, uv).x"));
});

test("Dawn: each call to F samples with its own sampler's state", async () =>
{
    assertPixel(await drawOnDawn(F_SOURCE), EXPECTED);
});

test("Dawn: each call to G samples the global texture with its own sampler's state", async () =>
{
    assertPixel(await drawOnDawn(G_SOURCE), EXPECTED);
});

// A GLSL uniform carries one sampler state, so T sampled through two samplers
// needs one texture unit per (texture, sampler) pair: two resource bindings for T's register, each paired with one
// of the two sampler registers, and the two sites reading different uniforms.
/**
 * Asserts the GLSL binds T once per sampler, each unit paired with one of them.
 *
 * @param {string} source The HLSL.
 */
function assertGlslPairsEachSite(source)
{
    const { glsl, block, registers } = compileGlsl(source);
    const units = block.bindings.filter(binding => binding.kind === "resource");
    assert.equal(units.length, 2);
    assert.equal(new Set(units.map(binding => binding.registerIndex)).size, 1);
    assert.deepEqual(units.map(binding => binding.pairedSamplerRegisters).sort(), [ [ registers.get("ClampSampler") ], [ registers.get("TSampler") ] ].sort());
    assert.ok(!/\bSampler\b|TSampler|ClampSampler/u.test(glsl));
}

test("GLSL: each call to F samples with its own sampler's state", { todo: "defect: the WebGL2 printer refuses a texture sampled through a function parameter; T through two samplers also needs a unit per pair" }, () =>
{
    assertGlslPairsEachSite(F_SOURCE);
});

test("GLSL: each call to G samples the global texture with its own sampler's state", { todo: "defect: the WebGL2 printer refuses a sampler passed as an argument (\"T is sampled through a parameter\"); T through two samplers also needs a unit per pair" }, () =>
{
    assertGlslPairsEachSite(G_SOURCE);
});

test("GLSL: G called from one site pairs the global texture with the sampler passed to it", { todo: "defect: the WebGL2 printer refuses a sampler passed as an argument (\"T is sampled through a parameter\")" }, () =>
{
    const { glsl, block, registers } = compileGlsl(G_ONE_SITE_SOURCE);
    const units = block.bindings.filter(binding => binding.kind === "resource");
    assert.deepEqual(units.map(binding => [ binding.name, binding.pairedSamplerRegisters ]), [ [ "T", [ registers.get("ClampSampler") ] ] ]);
    assert.ok(glsl.includes("texture(T, "));
});

// Carbon's SampleEnvironmentMap( TextureCube envMap, ... ) (EnvironmentMap.fxh)
// is included by the V5 entries but called by none of them, and neither printer
// prints a function nothing reaches: its texture parameter is never printed.
test("SampleEnvironmentMap compiles in an effect that includes it only because nothing calls it", () =>
{
    const source = `#include "../carbon/include/Carbon/SpaceScene/EnvironmentMap.fxh"
        float4 ps( float3 d : TEXCOORD0 ) : SV_Target { return float4( EveSpaceSceneEnvMap.SampleLevel( EveSpaceSceneEnvMapSampler, d, 0 ).rgb, 1 ); }`;
    assert.ok(!/SampleEnvironmentMap|RoughnessToMip/u.test(compileWgsl(source, readLibraryFile).wgsl));
    assert.ok(!/SampleEnvironmentMap|RoughnessToMip/u.test(compileGlsl(source, readLibraryFile).glsl));
});

const ENVIRONMENT_MAP_CALLED = `#include "../carbon/include/Carbon/SpaceScene/EnvironmentMap.fxh"
    float4 ps( float3 d : TEXCOORD0 ) : SV_Target { return float4( SampleEnvironmentMap( EveSpaceSceneEnvMap, d, 0.5 ), 1 ); }`;

test("SampleEnvironmentMap compiles when called, on WebGPU", () =>
{
    const { messages, bytes } = compile(ENVIRONMENT_MAP_CALLED, Platform.PLATFORM_WEBGPU, readLibraryFile);
    assert.deepEqual(messages, []);
    assert.ok(bytes);
});

test("SampleEnvironmentMap compiles when called, on WebGL2", { todo: "GLSL ES 3.00 cannot query a texture's level count for GetDimensions( mip, w, h, levels ), and the printer refuses envMap as a texture parameter" }, () =>
{
    const { messages, bytes } = compile(ENVIRONMENT_MAP_CALLED, Platform.PLATFORM_WEBGL2, readLibraryFile);
    assert.deepEqual(messages, []);
    assert.ok(bytes);
});
