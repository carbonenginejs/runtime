// Compute in the WebGPU target: read-write storage buffers, the group-sync
// barriers and the numthreads entry, each printed and checked by Dawn, and a
// kernel compiled as the library build compiles effects, dispatched through
// the binding layout its pass block declares.

import { test, after } from "node:test";
import assert from "node:assert/strict";
import { CompileEffectFile } from "../../src/resource/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../src/resource/shader/compiler/core/platforms.js";
import { Macro } from "../../src/resource/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../src/resource/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { CjsFxEffectCompilerWebGL2 } from "../../src/resource/shader/compiler/core/EffectCompilerWebGL2/index.js";
import { readBackendBlock } from "../../src/resource/format/index.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";
import { getDevice, releaseDevice, wgslErrors } from "./support/dawn.js";

after(releaseDevice);

/**
 * Compiles an effect for one target as the library build does: opened under
 * `/custom`, read by the library's reader otherwise, with PLATFORM defined.
 *
 * @param {string} source The effect's HLSL, technique included.
 * @param {Platform} platform The target.
 * @returns {{ bytes: Uint8Array|null, messages: string[], pass: object|undefined }} The container, messages and first pass.
 */
function compileFor(source, platform)
{
    const Compiler = platform === Platform.PLATFORM_WEBGPU ? CjsFxEffectCompilerWebGPU : CjsFxEffectCompilerWebGL2;
    const results = [];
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
    const read = path => (path === "/custom/kernel.fx" ? source : readLibraryFile(path));
    const result = CompileEffectFile("/custom/kernel.fx", {
        read,
        compilers: new Map([[platform, factory]]),
        defines: [new Macro("PLATFORM", GetPlatformIdString(platform))]
    });
    const technique = results.length === 0 ? undefined : results[0].techniques[0];
    return { ...result, pass: technique === undefined ? undefined : technique.passes[0] };
}

/**
 * Compiles a compute kernel `cs` for WebGPU.
 *
 * @param {string} source The declarations and `cs`.
 * @returns {{ bytes: Uint8Array|null, messages: string[], pass: object|undefined }} The compile.
 */
function compile(source)
{
    return compileFor(`${source}\ntechnique Main { pass P { ComputeShader = compile cs_5_0 cs(); } }`, Platform.PLATFORM_WEBGPU);
}

/**
 * The WGSL of a kernel that compiled, after Dawn accepts it.
 *
 * @param {string} source The declarations and `cs`.
 * @returns {Promise<{ wgsl: string, bindings: object[] }>} The stage's WGSL and its pass block's bindings.
 */
async function kernel(source)
{
    const result = compile(source);
    assert.deepEqual(result.messages, []);
    const wgsl = result.pass.stages[0].shaderData;
    assert.deepEqual(await wgslErrors(wgsl), [], wgsl);
    return { wgsl, bindings: readBackendBlock(result.pass.backendBlock).bindGroups[0].bindings };
}

test("a RWStructuredBuffer is a read-write storage buffer bound at its UAV register", async () =>
{
    const { wgsl, bindings } = await kernel(`
RWStructuredBuffer<float4> Output : register(u2);
[numthreads(8, 4, 2)]
void cs(uint3 id : SV_DispatchThreadID) { Output[id.x] = float4(id, 1); }
`);
    assert.match(wgsl, /var<storage, read_write> Output : array<vec4<f32>>;/u);
    assert.match(wgsl, /@compute @workgroup_size\(8, 4, 2\)/u);
    const output = bindings.find(binding => binding.generatedSymbol === "Output");
    assert.equal(output.resourceKind, "storage-resource");
    assert.equal(output.registerIndex, 2);
    assert.equal(output.structureStride, 16);
    assert.deepEqual(output.visibility, ["compute"]);
    assert.equal(output.buffer.type, "storage");
});

test("a RWStructuredBuffer without a register takes the one Metal's register pass gives it", async () =>
{
    const { wgsl, bindings } = await kernel(`
struct Particle { float3 position; float mass; };
RWStructuredBuffer<Particle> Particles;
[numthreads(64, 1, 1)]
void cs(uint3 id : SV_DispatchThreadID) { Particles[id.x].position += float3(0, -1, 0) * Particles[id.x].mass; }
`);
    assert.match(wgsl, /var<storage, read_write> Particles : array<Particle>;/u);
    const particles = bindings.find(binding => binding.generatedSymbol === "Particles");
    assert.equal(particles.resourceKind, "storage-resource");
    assert.equal(particles.structureStride, 16);
});

test("a RWBuffer is a read-write storage buffer of its element", async () =>
{
    const { wgsl } = await kernel(`
RWBuffer<uint> Counts : register(u0);
[numthreads(32, 1, 1)]
void cs(uint3 id : SV_DispatchThreadID) { Counts[id.x] = Counts[id.x] + 1; }
`);
    assert.match(wgsl, /var<storage, read_write> Counts : array<u32>;/u);
});

test("RWByteAddressBuffer and RW textures are refused by name", () =>
{
    // Metal's CollectGlobals does not list a byte-address buffer among the
    // resources (EffectCompilerMetal.cpp:820-845), so it joins the globals' constants.
    assert.throws(() => compile(`RWByteAddressBuffer Raw : register(u0);
[numthreads(1, 1, 1)]
void cs(uint3 id : SV_DispatchThreadID) { Raw.Store(id.x * 4, id.x); }`), /RWByteAddressBuffer has no constant-buffer layout/u);

    assert.throws(() => compile(`RWTexture2D<float4> Raw : register(u0);
[numthreads(1, 1, 1)]
void cs(uint3 id : SV_DispatchThreadID) { Raw[id.xy] = 0; }`), /Raw is a RWTexture2D.*; the read-write bindings are RWStructuredBuffer and RWBuffer/u);
});

test("the group-sync barriers print as WGSL's barriers", async () =>
{
    const declarations = `
RWStructuredBuffer<float> Values : register(u0);
[numthreads(64, 1, 1)]
void cs(uint3 id : SV_DispatchThreadID)
{
    Values[id.x] = 1;
    BARRIER();
    Values[id.x] += Values[(id.x + 1) % 64];
}
`;
    const group = await kernel(declarations.replace("BARRIER", "GroupMemoryBarrierWithGroupSync"));
    assert.match(group.wgsl, /^\s+workgroupBarrier\(\);$/mu);

    const device = await kernel(declarations.replace("BARRIER", "DeviceMemoryBarrierWithGroupSync"));
    assert.match(device.wgsl, /^\s+storageBarrier\(\);$/mu);
    assert.doesNotMatch(device.wgsl, /workgroupBarrier/u);

    const all = await kernel(declarations.replace("BARRIER", "AllMemoryBarrierWithGroupSync"));
    assert.match(all.wgsl, /fn cjs_AllMemoryBarrierWithGroupSync\(\)\n\{\n    workgroupBarrier\(\);\n    storageBarrier\(\);\n\}/u);
    assert.match(all.wgsl, /^\s+cjs_AllMemoryBarrierWithGroupSync\(\);$/mu);
});

test("the memory-only barriers are refused: every WGSL barrier synchronises the workgroup", () =>
{
    for (const barrier of ["GroupMemoryBarrier", "DeviceMemoryBarrier", "AllMemoryBarrier"])
    {
        assert.throws(() => compile(`
RWStructuredBuffer<float> Values : register(u0);
[numthreads(64, 1, 1)]
void cs(uint3 id : SV_DispatchThreadID) { Values[id.x] = 1; ${barrier}(); }
`), new RegExp(`${barrier} has no WGSL form: every WGSL barrier also synchronises the workgroup`, "u"));
    }
});

test("WebGL2 refuses a compute pass: it has no compute stage", () =>
{
    assert.throws(() => compileFor(`
RWStructuredBuffer<float> Values : register(u0);
[numthreads(1, 1, 1)]
void cs(uint3 id : SV_DispatchThreadID) { Values[id.x] = 1; }
technique Main { pass P { ComputeShader = compile cs_5_0 cs(); } }
`, Platform.PLATFORM_WEBGL2), /WebGL2 has no compute stage/u);
});

test("a kernel compiled as the library compiles effects runs on WebGPU through its pass block's layout", async () =>
{
    // Metal's register pass numbers SRV and UAV buffers in one space
    // (EffectCompilerMetal.cpp:1853-1864), so t and u numbers do not repeat.
    const { wgsl, bindings } = await kernel(`
StructuredBuffer<float> Input : register(t0);
RWStructuredBuffer<float> Scratch : register(u1);
RWStructuredBuffer<float> Output : register(u2);
[numthreads(64, 1, 1)]
void cs(uint3 id : SV_DispatchThreadID)
{
    Scratch[id.x] = Input[id.x] * 2;
    DeviceMemoryBarrierWithGroupSync();
    Output[id.x] = Scratch[(id.x + 1) % 64] + 1;
}
`);
    const count = 64;
    const input = Float32Array.from({ length: count }, (_, i) => i * 0.5 - 3);
    const device = await getDevice();
    const usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    const buffers = {
        "sampled-resource:0": device.createBuffer({ size: input.byteLength, usage }),
        "storage-resource:1": device.createBuffer({ size: input.byteLength, usage }),
        "storage-resource:2": device.createBuffer({ size: input.byteLength, usage })
    };
    device.queue.writeBuffer(buffers["sampled-resource:0"], 0, input);
    const readback = device.createBuffer({ size: input.byteLength, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });

    device.pushErrorScope("validation");
    const layout = device.createBindGroupLayout({
        entries: bindings.map(binding => ({ binding: binding.binding, visibility: GPUShaderStage.COMPUTE, buffer: binding.buffer }))
    });
    const pipeline = device.createComputePipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
        compute: { module: device.createShaderModule({ code: wgsl }), entryPoint: "main" }
    });
    const group = device.createBindGroup({
        layout,
        entries: bindings.map(binding => ({ binding: binding.binding, resource: { buffer: buffers[`${binding.resourceKind}:${binding.registerIndex}`] } }))
    });
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(1);
    pass.end();
    encoder.copyBufferToBuffer(buffers["storage-resource:2"], 0, readback, 0, input.byteLength);
    device.queue.submit([encoder.finish()]);
    assert.equal(await device.popErrorScope(), null);

    await readback.mapAsync(GPUMapMode.READ);
    const output = new Float32Array(readback.getMappedRange().slice(0));
    readback.unmap();
    for (let i = 0; i < count; ++i)
    {
        assert.equal(output[i], input[(i + 1) % count] * 2 + 1, `invocation ${i}`);
    }
});
