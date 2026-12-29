// Carbon's pixel-shader override keeps each batch's vertex stage and swaps its pixel stage
// (Tr2EffectStateManager::RegisterShaderProgramOverride, Tr2EffectStateManager.cpp:581-627), so a pass drawn again
// through an override, with the depth test EQUAL against the first pass's depth, must cover exactly the first pass's
// pixels. That holds only when the vertex position comes out identical in both pipelines, which our compiler's
// invariant position (`@builtin(position) @invariant`) guarantees. This draws a folded, skinning-like mesh through our
// compiled vertex stage twice on Dawn: once with a lit pixel stage and depth LESS, once with a flat pixel stage and
// depth EQUAL, and compares the two coverages pixel for pixel.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { CompileEffectFile } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/platforms.js";
import { Macro } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { getDevice, releaseDevice } from "./support/dawn.js";

after(releaseDevice);

const W = 128, H = 128;

const SOURCE = `
struct VSIn
{
    float3 position : POSITION;
    float4 weights : BLENDWEIGHT;
    float2 uv : TEXCOORD0;
};

struct VSOut
{
    float4 position : SV_Position;
    float3 normal : TEXCOORD0;
    float2 uv : TEXCOORD1;
};

float3 Bone( float3 p, float angle, float scale )
{
    float s = sin( angle ), c = cos( angle );
    return float3( c * p.x + s * p.z, p.y, -s * p.x + c * p.z ) * scale;
}

VSOut MainVS( VSIn input )
{
    VSOut output;
    float3 p = input.weights.x * Bone( input.position, 0.31 + input.uv.x, 1.00 )
             + input.weights.y * Bone( input.position, 0.67 + input.uv.y, 1.07 )
             + input.weights.z * Bone( input.position, 1.13 - input.uv.x, 0.93 )
             + input.weights.w * Bone( input.position, 1.71 * input.uv.y, 1.11 );
    output.position = float4( p.x * 0.8, p.y * 0.8, 0.5 + 0.35 * sin( p.z * 3.1 + p.x * 1.7 ), 1.0 );
    output.normal = normalize( p + float3( 0.001, 0.002, 0.003 ) );
    output.uv = input.uv;
    return output;
}

float4 LitPS( VSOut input ) : SV_Target
{
    float3 n = normalize( input.normal );
    return float4( saturate( n * 0.5 + 0.5 ) * frac( input.uv.x * 7.3 + input.uv.y * 3.1 ), 1.0 );
}

float4 FlatPS() : SV_Target
{
    return float4( 1.0, 1.0, 1.0, 1.0 );
}

technique Main { pass p0 { VertexShader = compile vs_5_0 MainVS(); PixelShader = compile ps_5_0 LitPS(); } }
technique Flat { pass p0 { VertexShader = compile vs_5_0 MainVS(); PixelShader = compile ps_5_0 FlatPS(); } }
`;

/** Compiles SOURCE for WebGPU and returns each technique's pass-0 stages as WGSL. */
function compile()
{
    const path = "/test/override-equal-depth.fx";
    const results = [];
    const factory = session =>
    {
        const compiler = new CjsFxEffectCompilerWebGPU(session);
        return { Create: () => compiler.Create(), CompileEffect: (text, defines, result) => { const ok = compiler.CompileEffect(text, defines, result); results.push(result); return ok; } };
    };
    const defines = [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGPU)), new Macro("SHADERMODEL", "5") ];
    const { messages } = CompileEffectFile(path, { read: file => (file === path ? SOURCE : ""), compilers: new Map([ [ Platform.PLATFORM_WEBGPU, factory ] ]), defines });
    assert.deepEqual(messages, []);
    const text = stage => (typeof stage.shaderData === "string" ? stage.shaderData : new TextDecoder().decode(stage.shaderData));
    const stages = {};
    for (const technique of results[0].techniques)
    {
        const pass = technique.passes[0].stages;
        stages[technique.name] = { vertex: text(pass.find(stage => stage.type === 0)), pixel: text(pass.find(stage => stage.type === 1)) };
    }
    return stages;
}

/** Two overlapping folded sheets of triangles, so the depth test decides most pixels. */
function mesh()
{
    const N = 48, floats = [];
    for (let sheet = 0; sheet < 2; sheet++)
    {
        const vertex = (i, j) =>
        {
            const u = i / N, v = j / N;
            const z = (sheet ? 0.3 : -0.3) + 0.5 * Math.sin(u * 7.1 + v * 3.3);
            const w = [ 0.4 + 0.3 * Math.sin(u * 5), 0.3 + 0.2 * Math.cos(v * 4), 0.2 + 0.1 * Math.sin(u * v * 9), 0.1 ];
            const sum = w[0] + w[1] + w[2] + w[3];
            floats.push(u * 2 - 1, v * 2 - 1, z, w[0] / sum, w[1] / sum, w[2] / sum, w[3] / sum, u, v);
        };
        for (let i = 0; i < N; i++) for (let j = 0; j < N; j++)
        {
            vertex(i, j); vertex(i + 1, j); vertex(i, j + 1);
            vertex(i + 1, j); vertex(i + 1, j + 1); vertex(i, j + 1);
        }
    }
    return new Float32Array(floats);
}

/** The vertex stage's input locations by semantic order: position, weights, uv. */
function vertexLayout(vertex)
{
    const locations = [ ...vertex.matchAll(/@location\((\d+)\)\s+(\w+)\s*:\s*vec(\d)<f32>/gu) ].map(m => ({ location: Number(m[1]), size: Number(m[3]) }));
    const inputs = locations.slice(0, 3);
    assert.deepEqual(inputs.map(i => i.size), [ 3, 4, 2 ], "position, weights and uv, in order: " + JSON.stringify(locations));
    const offsets = [ 0, 12, 28 ];
    return [ { arrayStride: 36, attributes: inputs.map((input, k) => ({ shaderLocation: input.location, offset: offsets[k], format: `float32x${input.size}` })) } ];
}

async function readTarget(device, texture)
{
    const bytesPerRow = W * 4, buffer = device.createBuffer({ size: bytesPerRow * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow }, [ W, H ]);
    device.queue.submit([ encoder.finish() ]);
    await buffer.mapAsync(GPUMapMode.READ);
    const pixels = new Uint8Array(buffer.getMappedRange().slice(0));
    buffer.unmap();
    return pixels;
}

test("an EQUAL redraw through a pixel-shader override covers exactly the first draw's pixels", async () =>
{
    const stages = compile();
    assert.match(stages.Main.vertex, /@builtin\(position\) @invariant/u, "the compiled vertex position is invariant");
    const device = await getDevice();
    device.pushErrorScope("validation");

    const vertexModule = device.createShaderModule({ code: stages.Main.vertex });
    const buffers = vertexLayout(stages.Main.vertex);
    const make = (pixel, depthCompare, depthWriteEnabled) => device.createRenderPipeline({
        layout: "auto",
        vertex: { module: vertexModule, entryPoint: "main", buffers },
        fragment: { module: device.createShaderModule({ code: pixel }), entryPoint: "main", targets: [ { format: "rgba8unorm" } ] },
        primitive: { topology: "triangle-list", cullMode: "none" },
        depthStencil: { format: "depth32float", depthCompare, depthWriteEnabled }
    });
    // The override's program: the batch's vertex stage (Main's) with the override's pixel stage (Flat's).
    const lit = make(stages.Main.pixel, "less", true);
    const flat = make(stages.Flat.pixel, "equal", false);

    const data = mesh();
    const vertexBuffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(vertexBuffer, 0, data);
    const target = () => device.createTexture({ size: [ W, H ], format: "rgba8unorm", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const first = target(), second = target();
    const depth = device.createTexture({ size: [ W, H ], format: "depth32float", usage: GPUTextureUsage.RENDER_ATTACHMENT });

    const encoder = device.createCommandEncoder();
    const pass = (view, pipeline, depthLoadOp) =>
    {
        const p = encoder.beginRenderPass({
            colorAttachments: [ { view: view.createView(), loadOp: "clear", storeOp: "store", clearValue: [ 0, 0, 0, 0 ] } ],
            depthStencilAttachment: { view: depth.createView(), depthLoadOp, depthStoreOp: "store", depthClearValue: 1 }
        });
        p.setPipeline(pipeline);
        p.setVertexBuffer(0, vertexBuffer);
        p.draw(data.length / 9);
        p.end();
    };
    pass(first, lit, "clear");
    pass(second, flat, "load");
    device.queue.submit([ encoder.finish() ]);
    assert.equal(await device.popErrorScope(), null, "no validation error");

    const a = await readTarget(device, first), b = await readTarget(device, second);
    let covered = 0, mismatched = 0;
    for (let i = 3; i < a.length; i += 4)
    {
        const inFirst = a[i] > 0, inSecond = b[i] > 0;
        if (inFirst) covered++;
        if (inFirst !== inSecond) mismatched++;
    }
    assert.ok(covered > W * H / 4, `the mesh covers a good part of the target (${covered} pixels)`);
    assert.equal(mismatched, 0, `the EQUAL redraw covers the first draw's ${covered} pixels exactly`);
});
