import { test, after } from "node:test";
import assert from "node:assert/strict";
import { CompileEffectFile } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { Platform } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/platforms.js";
import { CjsFxEffectCompilerWebGPU, CjsFxHlslPacking } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { readBackendBlock } from "@carbonenginejs/resources/format";
import { CarbonSamplerDescriptor } from "../../src/trinityal/webgpu/core/samplerDescriptor.js";
import { NormalizeSamplerDescription } from "../../src/trinityal/Tr2HalHelperStructures/Tr2SamplerDescription.js";
import { parse } from "./support/parse.js";
import { getDevice, releaseDevice, wgslErrors } from "./support/dawn.js";

after(releaseDevice);

/**
 * Compile a synthetic effect and retain its reflected stages.
 * @param {string} source The HLSL declarations.
 * @param {string} stages The pass's shader assignments.
 * @returns {object} Compiler output and its first pass.
 */
function compile(source, stages = "PixelShader = compile ps_5_0 ps();")
{
    const results = [];
    const factory = session =>
    {
        const compiler = new CjsFxEffectCompilerWebGPU(session);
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
    const result = CompileEffectFile("/probe.fx", {
        read: () => `${source}\ntechnique Main { pass P { ${stages} } }`,
        compilers: new Map([[Platform.PLATFORM_WEBGPU, factory]])
    });
    const technique = results.length === 0 ? undefined : results[0].techniques[0];
    return { ...result, pass: technique === undefined ? undefined : technique.passes[0] };
}

/**
 * Assert successful compilation and return the pixel stage.
 * @param {object} result Compiler output.
 * @returns {string} Fragment WGSL.
 */
function pixel(result)
{
    assert.deepEqual(result.messages, []);
    assert.ok(result.bytes);
    return result.pass.stages.find(stage => stage.type === 1).shaderData;
}

const VERTEX = `@vertex fn main(@builtin(vertex_index) id: u32) -> @builtin(position) vec4<f32> {
    let p = array<vec2<f32>, 3>(vec2<f32>(-1, -1), vec2<f32>(3, -1), vec2<f32>(-1, 3));
    return vec4<f32>(p[id], 0, 1);
}`;

/**
 * Draw one row of pixels, one by default, preserving float results for arithmetic checks.
 * @param {string} fragment Fragment WGSL.
 * @param {object[]} entries Resources for group zero.
 * @param {string} vertex Vertex WGSL.
 * @param {object[]|null} layout Group zero's layout entries, or null for layout "auto".
 * @param {number} width The row's width in pixels.
 * @returns {Promise<number[]>} The RGBA pixels, in order.
 */
async function draw(fragment, entries = [], vertex = VERTEX, layout = null, width = 1)
{
    assert.deepEqual(await wgslErrors(fragment), []);
    assert.deepEqual(await wgslErrors(vertex), []);
    const device = await getDevice();
    device.pushErrorScope("validation");
    const bytesPerRow = Math.ceil(width / 16) * 256;
    const target = device.createTexture({ size: [width, 1], format: "rgba32float", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const readback = device.createBuffer({ size: bytesPerRow, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    try
    {
        const groupLayout = layout === null ? null : device.createBindGroupLayout({ entries: layout });
        const pipeline = device.createRenderPipeline({
            layout: groupLayout === null ? "auto" : device.createPipelineLayout({ bindGroupLayouts: [groupLayout] }),
            vertex: { module: device.createShaderModule({ code: vertex }), entryPoint: "main" },
            fragment: { module: device.createShaderModule({ code: fragment }), entryPoint: "main", targets: [{ format: "rgba32float" }] }
        });
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginRenderPass({ colorAttachments: [{ view: target.createView(), loadOp: "clear", storeOp: "store" }] });
        pass.setPipeline(pipeline);
        if (entries.length)
        {
            pass.setBindGroup(0, device.createBindGroup({ layout: groupLayout === null ? pipeline.getBindGroupLayout(0) : groupLayout, entries }));
        }
        pass.draw(3);
        pass.end();
        encoder.copyTextureToBuffer({ texture: target }, { buffer: readback, bytesPerRow }, [width, 1]);
        device.queue.submit([encoder.finish()]);
        assert.equal(await device.popErrorScope(), null);
        await readback.mapAsync(GPUMapMode.READ);
        const output = new Float32Array(readback.getMappedRange().slice(0, width * 16));
        readback.unmap();
        return [...output];
    }
    finally
    {
        target.destroy();
        readback.destroy();
    }
}

for (const [method, extra] of [["Sample", ""], ["SampleLevel", ", 0"], ["SampleBias", ", 0"], ["SampleGrad", ", float2(0,0), float2(0,0)"]])
{
    test(`${method} preserves a constant texel offset in GPU readback`, async () =>
    {
        const result = compile(`Texture2D T; SamplerState S;
            float4 ps():SV_Target { return T.${method}(S, float2(0.125,0.125)${extra}, int2(1,2)); }`);
        const source = pixel(result);
        const device = await getDevice();
        const texture = device.createTexture({ size: [4, 4], format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
        try
        {
            const data = new Uint8Array(64);
            for (let i = 0; i < 16; ++i)
            {
                data[i * 4] = i;
            }
            device.queue.writeTexture({ texture }, data, { bytesPerRow: 16 }, [4, 4]);
            const bindings = readBackendBlock(result.pass.backendBlock).bindGroups[0].bindings;
            const entries = bindings.map(binding => ({ binding: binding.binding, resource: binding.generatedSymbol === "T" ? texture.createView() : device.createSampler() }));
            const output = await draw(source, entries);
            assert.ok(Math.abs(output[0] - 9 / 255) < 1e-6, `offset texel 9, received ${output[0] * 255}`);
        }
        finally
        {
            texture.destroy();
        }
    });

    test(`${method} rejects runtime texel offsets`, () =>
    {
        assert.throws(() => compile(`Texture2D T; SamplerState S;
            float4 ps(float2 uv:TEXCOORD0):SV_Target { return T.${method}(S, uv${extra}, int2(uv)); }`), /offset.*constant.*not supported yet/u);
    });
}

test("packoffset reads the declared register and component", async () =>
{
    const result = compile(`cbuffer C:register(b0) { float a:packoffset(c3.y); };
        float4 ps():SV_Target { return float4(a,0,0,1); }`);
    const source = pixel(result);
    // Upload distinguishable data at byte 0 and the declared byte 52.
    const device = await getDevice();
    const buffer = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    try
    {
        const data = new Float32Array(16);
        data[0] = 3;
        data[13] = 17;
        device.queue.writeBuffer(buffer, 0, data);
        assert.deepEqual(await draw(source, [{ binding: 0, resource: { buffer } }]), [17, 0, 0, 1]);
    }
    finally
    {
        buffer.destroy();
    }
});

test("packoffset layout preserves backward declarations and used-member placements", () =>
{
    const { state, ok, messages } = parse("cbuffer C { float high:packoffset(c3.y); float low:packoffset(c0.z); };");
    assert.equal(ok, true, messages.join("\n"));
    const declaration = state.GetTree().GetChild(0);
    const struct = declaration.GetSymbol();
    struct.definition = declaration;
    const layout = CjsFxHlslPacking.structLayout(struct);
    for (const member of layout.members.keys())
    {
        member.used = true;
    }
    const offsets = value => [...value.members.values()].map(member => member.offset);
    assert.deepEqual(offsets(layout), [52, 8]);
    assert.equal(layout.size, 56);
    assert.deepEqual(offsets(CjsFxHlslPacking.usedMembersLayout(struct)), [52, 8]);
});

test("StructuredBuffer<float3> preserves tight element stride or explicitly rejects it", async () =>
{
    let result;
    try
    {
        result = compile("StructuredBuffer<float3> Data; float4 ps():SV_Target { return float4(Data[1],1); }");
    }
    catch (error)
    {
        assert.match(error.message, /structured buffer.*not supported yet/u);
        return;
    }
    const source = pixel(result);
    const device = await getDevice();
    const buffer = device.createBuffer({ size: 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    try
    {
        device.queue.writeBuffer(buffer, 0, new Float32Array([1,2,3,4,5,6,7,8]));
        assert.deepEqual(await draw(source, [{ binding: 0, resource: { buffer } }]), [4,5,6,1]);
    }
    finally
    {
        buffer.destroy();
    }
});

test("matrix compound multiplication is componentwise or explicitly rejected", async () =>
{
    let result;
    try
    {
        result = compile(`float4 ps():SV_Target { float2x2 m=float2x2(1,2,3,4);
            m*=float2x2(5,6,7,8); return float4(mul(m,float2(1,0)),0,1); }`);
    }
    catch (error)
    {
        assert.match(error.message, /component-wise matrix.*not supported yet/u);
        return;
    }
    assert.deepEqual(await draw(pixel(result)), [5,21,0,1]);
});

for (const [modifier, expected] of [["noperspective", 0.25], ["nointerpolation", 0]])
{
    test(`${modifier} matches across vertex and fragment stages in GPU readback`, async () =>
    {
        const result = compile(`struct V { float4 p:SV_Position; ${modifier} float uv:TEXCOORD0; };
            V vs(uint id:SV_VertexID) {
                V o; float w=id==0?1:(id==1?2:4);
                o.p=float4((id==1?3:-1)*w,(id==2?3:-1)*w,0,w);
                o.uv=id==1?1:0; return o;
            }
            float4 ps(V v):SV_Target { return float4(v.uv,0,0,1); }`,
        "VertexShader = compile vs_5_0 vs(); PixelShader = compile ps_5_0 ps();");
        const output = await draw(pixel(result), [], result.pass.stages.find(stage => stage.type === 0).shaderData);
        assert.ok(Math.abs(output[0] - expected) < 1e-6, `${modifier}: expected ${expected}, received ${output[0]}`);
    });
}

test("scalar compound swizzle assignment validates and keeps HLSL values", async () =>
{
    const result = compile("float4 ps():SV_Target { float2 uv=float2(3,4); uv.xy*=2; return float4(uv,0,1); }");
    assert.deepEqual(await draw(pixel(result)), [6,8,0,1]);
});

for (const [expression, expected] of [
    ["float4(mul(float2(2,3),float2(5,7)),0,0,1)", [31,0,0,1]],
    ["float4(mul(float2(2,3),float3(5,7,11)),0,0,1)", [31,0,0,1]],
    ["float4(mul(int2(2,3),int2(5,7)),0,0,1)", [31,0,0,1]],
    ["float4(mul(2.0,3.0),mul(2.0,float2(3,4)),1)", [6,6,8,1]],
    ["float4(mul(float2(3,4),2.0),0,1)", [6,8,0,1]],
    ["float4(mul(mul(2.0,float2x2(1,2,3,4)),float2(1,0)),0,1)", [2,6,0,1]],
    ["float4(mul(mul(float2x2(1,2,3,4),2.0),float2(1,0)),0,1)", [2,6,0,1]],
    ["float4(mul(float2x2(1,2,3,4),float2(5,7)),0,1)", [19,43,0,1]],
    ["float4(mul(float2(5,7),float2x2(1,2,3,4)),0,1)", [26,38,0,1]],
    ["float4(mul(mul(float2x2(1,2,3,4),float2x2(5,6,7,8)),float2(1,0)),0,1)", [19,43,0,1]]
])
{
    test(`mul overload readback: ${expression}`, async () =>
    {
        assert.deepEqual(await draw(pixel(compile(`float4 ps():SV_Target { return ${expression}; }`))), expected);
    });
}

test("compute numthreads becomes a valid WGSL workgroup size", async () =>
{
    const result = compile("[numthreads(8,4,1)] void cs(uint3 id:SV_DispatchThreadID) { uint x=id.x; }",
        "ComputeShader = compile cs_5_0 cs();");
    assert.deepEqual(result.messages, []);
    assert.ok(result.bytes);
    const stage = result.pass.stages[0];
    assert.deepEqual(await wgslErrors(stage.shaderData), []);
    assert.match(stage.shaderData, /@workgroup_size\(8, 4, 1\)/u);
    assert.deepEqual(stage.threadGroupSize, [8,4,1]);
});

test("Sample offsets expand local const arithmetic into WGSL const expressions", async () =>
{
    const result = compile(`Texture2D T; SamplerState S;
        float4 ps():SV_Target { const int2 offset=int2((1+1),-2); return T.Sample(S,float2(0,0),offset); }`);
    assert.deepEqual(await wgslErrors(pixel(result)), []);
});

test("Sample offsets expand constant swizzles but reject uniform components", async () =>
{
    const result = compile(`Texture2D T; SamplerState S;
        float4 ps():SV_Target { const int3 offset=int3(1,2,3); return T.Sample(S,float2(0,0),offset.xy); }`);
    assert.deepEqual(await wgslErrors(pixel(result)), []);
    assert.throws(() => compile(`Texture2D T; SamplerState S; int4 Offset;
        float4 ps():SV_Target { return T.Sample(S,float2(0,0),Offset.xy); }`), /offset.*constant.*not supported yet/u);
});

test("Sample rejects mutable initialized offsets and extra overload arguments", () =>
{
    assert.throws(() => compile(`Texture2D T; SamplerState S;
        float4 ps():SV_Target { int2 offset=int2(1,2); return T.Sample(S,float2(0,0),offset); }`), /offset.*constant.*not supported yet/u);
    assert.throws(() => compile(`Texture2D T; SamplerState S;
        float4 ps():SV_Target { return T.Sample(S,float2(0,0),int2(1,2),0); }`), /Sample.*not supported yet/u);
});

for (const [texture, coordinate, offset] of [["Texture2DArray", "float3(0,0,1)", "int2(1,2)"], ["Texture3D", "float3(0,0,0)", "int3(1,2,3)"]])
{
    test(`${texture} SampleLevel offsets validate with spatial coordinates`, async () =>
    {
        const result = compile(`${texture} T; SamplerState S;
            float4 ps():SV_Target { return T.SampleLevel(S,${coordinate},0,${offset}); }`);
        assert.deepEqual(await wgslErrors(pixel(result)), []);
    });
}

test("global packoffset agrees with reflection and default bytes", () =>
{
    const result = compile("float4 Tint:packoffset(c3)=float4(1,2,3,4); float4 ps():SV_Target { return Tint; }");
    pixel(result);
    const stage = result.pass.stages[0];
    assert.deepEqual(stage.constants.map(c => [c.name,c.offset,c.size]), [["Tint",48,16]]);
    const defaults = new DataView(stage.defaultValues.buffer, stage.defaultValues.byteOffset, stage.defaultValues.byteLength);
    assert.deepEqual([0,1,2,3].map(i => defaults.getFloat32(48 + i * 4, true)), [1,2,3,4]);
});

for (const type of ["float", "float2", "float4"])
{
    test(`StructuredBuffer<${type}> records its compatible stride`, async () =>
    {
        const result = compile(`StructuredBuffer<${type}> Data; float4 ps():SV_Target { return Data[1].xxxx; }`);
        assert.deepEqual(await wgslErrors(pixel(result)), []);
        const binding = readBackendBlock(result.pass.backendBlock).bindGroups[0].bindings[0];
        assert.equal(binding.structureStride, type === "float" ? 4 : type === "float2" ? 8 : 16);
    });
}

test("packoffset places automatic globals after manual declarations regardless of source order", () =>
{
    const result = compile(`float automatic=7; float4 manual:packoffset(c3)=float4(1,2,3,4);
        float unused; float4 ps():SV_Target { return manual+automatic; }`);
    pixel(result);
    assert.deepEqual(result.pass.stages[0].constants.map(c => [c.name,c.offset]), [["automatic",64],["manual",48]]);
});

for (const declarations of [
    "float3 v:packoffset(c2.z);",
    "float v:packoffset(c2.xy);",
    "float4 v:packoffset(c0); float4 w:packoffset(c0);",
    "float v[2]:packoffset(c0.y);"
])
{
    test(`invalid packoffset is rejected: ${declarations}`, () =>
    {
        const { state, ok, messages } = parse(`cbuffer C { ${declarations} };`);
        assert.equal(ok, true, messages.join("\n"));
        const declaration = state.GetTree().GetChild(0);
        const symbol = declaration.GetSymbol();
        symbol.definition = declaration;
        assert.throws(() => CjsFxHlslPacking.structLayout(symbol), /packoffset.*not supported yet/u);
    });
}

test("packoffset preserves matrix and array register strides", () =>
{
    const { state, ok, messages } = parse("cbuffer C { float values[2]:packoffset(c4); float2x2 m:packoffset(c1); };");
    assert.equal(ok, true, messages.join("\n"));
    const declaration = state.GetTree().GetChild(0);
    const symbol = declaration.GetSymbol();
    symbol.definition = declaration;
    const layout = CjsFxHlslPacking.structLayout(symbol);
    assert.deepEqual([...layout.members.values()].map(member => [member.offset,member.size,member.stride]), [[64,20,16],[16,24,32]]);
    assert.equal(layout.size, 84);
});

test("SampleCmp remains explicitly unsupported", () =>
{
    assert.throws(() => compile(`Texture2D T; SamplerComparisonState S;
        float4 ps():SV_Target { return T.SampleCmp(S,float2(0,0),0.5,int2(1,2)); }`), /texture method.*not supported yet/u);
});

test("SampleCmpLevelZero on a non-depth texture is refused, as WGSL compare-samples only depth textures", () =>
{
    assert.throws(() => compile(`Texture2D T; SamplerComparisonState S;
        float4 ps():SV_Target { return T.SampleCmpLevelZero(S,float2(0,0),0.5,int2(1,2)); }`), /SampleCmpLevelZero needs a DepthTexture2D/u);
});

test("depth textures reject non-scalar elements and unsupported sampling instead of emitting invalid WGSL", () =>
{
    for (const declaration of ["DepthTexture2D<float4> T;", "DepthTexture2D<uint> T;"])
    {
        assert.throws(() => compile(`${declaration} float4 ps():SV_Target { return T.Load(int3(0,0,0)); }`),
            /depth textures require a scalar float element/u);
    }
    assert.throws(() => compile("DepthTexture2D T; SamplerState S; float4 ps():SV_Target { return T.SampleLevel(S, float2(0,0), 0); }"),
        /depth texture method SampleLevel is not supported/u);
});

test("f16tof32 reads each component's low 16 bits as a half and ignores the high bits", async () =>
{
    const vector = compile("float4 ps():SV_Target { return f16tof32(uint4(0x3C00u, 0x7FFF4000u, 0x3800u, 0x1234C000u)); }");
    assert.deepEqual(await draw(pixel(vector)), [1, 2, 0.5, -2]);
    const mixed = compile(`float4 ps():SV_Target { float3 a = f16tof32(uint3(0x3C00u, 0x4200u, 0x7BFFu));
        float b = f16tof32(0x2BCD3555u); return float4(a.yz, b, f16tof32(uint2(0x4400u, 0u)).x); }`);
    assert.deepEqual(await draw(pixel(mixed)), [3, 65504, 0.333251953125, 4]);
});

test("f16tof32 ignores bit 31 set at run time and converts an int argument to uint", async () =>
{
    // The single pixel's centre is x = 0.5, so `high` is 0x80000000, computed by the GPU rather than written as a literal.
    const result = compile(`float4 ps(float4 pos:SV_Position):SV_Target { uint high = uint(pos.x + 0.5) << 31;
        int i = int(pos.x) + 0x3C00; float2 v = f16tof32(int2(0x4000, 0x3800));
        return float4(f16tof32(high | 0x4400u), f16tof32(i), v.y, float(high >> 31)); }`);
    assert.deepEqual(await draw(pixel(result)), [4, 1, 0.5, 1]);
});

test("sincos evaluates its argument once and assigns sin and cos to its out arguments", async () =>
{
    // G overwrites its argument with the sine before the cosine is taken: evaluated once, c is cos(1.5),
    // while re-reading a would give cos(sin(1.5)), larger by about 0.47.
    const result = compile(`float G(float a) { float c; sincos(a, a, c); return a + c; }
        void F(float a, out float s, out float c) { sincos(a, s, c); }
        float4 ps():SV_Target { float4 sc; sincos(0.5, sc.x, sc.y); float s, c; F(1.0, s, c);
            float2 s2, c2; sincos(float2(2.0, 3.0), s2, c2); return float4(sc.x + sc.y, c + s, s2.y + c2.x, G(1.5)); }`);
    const output = await draw(pixel(result));
    const expected = [Math.sin(0.5) + Math.cos(0.5), Math.cos(1) + Math.sin(1), Math.sin(3) + Math.cos(2), Math.sin(1.5) + Math.cos(1.5)];
    output.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-4, `component ${i}: expected ${expected[i]}, received ${value}`));
});

test("a vector component passed to an out or inout parameter is copied through a temporary", async () =>
{
    // HLSL's out and inout are copy-in/copy-out; WGSL cannot point at a
    // vector component, so the printer copies through a temporary.
    const result = compile(`void Set(out float a) { a = 2; } void Add(inout float a) { a += 3; }
        float4 ps():SV_Target { float4 v = 1; int i = 3; float3 c = 1; float3x3 m = float3x3(c, c, c);
            Set(v.y); Add(v[i]); Add(m[1][2]); return float4(v.x, v.y, v.w, m[1][2]); }`);
    const fragment = pixel(result);
    assert.doesNotMatch(fragment, /&v\.y|&v\[|&m\[/u);
    const output = await draw(fragment);
    [ 1, 2, 4, 4 ].forEach((expected, i) => assert.ok(Math.abs(output[i] - expected) < 1e-6, `component ${i}: expected ${expected}, received ${output[i]}`));

    // m._m12 is a matrix element too; an element of an array of vectors is
    // addressable and passes as it is.
    const members = pixel(compile(`void Add(inout float a) { a += 3; } void Set(out float4 o) { o = 5; }
        float4 ps():SV_Target { float3 c = 1; float3x3 m = float3x3(c, c, c); float4 a[2] = { c.xxxx, c.xxxx }; Add(m._m12); Set(a[1]); return float4(m._m12, a[1].x, 0, 1); }`));
    assert.match(members, /Set\(&a\[1i\]\)/u);
    assert.deepEqual(await draw(members), [ 4, 5, 0, 1 ]);

    // Inside an expression there is no statement to copy back in.
    assert.throws(() => compile(`float Add(inout float a) { a += 3; return a; } float4 ps():SV_Target { float4 v = 1; return Add(v.x) + v; }`),
        /vector component passed to an out or inout parameter of a call inside an expression/u);
});

test("a copied output keeps its selected component when the call changes the index", async () =>
{
    for (const [qualifier, operation, value] of [ [ "out", "=", 7 ], [ "inout", "+=", 8 ] ])
    {
        const fragment = pixel(compile(`void SetAndMove(${qualifier} float value, inout int index) { value ${operation} 7; index = 1; }
            float4 ps():SV_Target { float2 values = float2(1, 2); int index = 0;
                SetAndMove(values[index], index); return float4(values, float(index), 1); }`));
        assert.deepEqual(await draw(fragment), [ value, 2, 1, 1 ]);
    }
});

test("a scalar cast to a matrix prints only zero, which fill and diagonal agree on", async () =>
{
    // Carbon's own (float4x4)0 (EveTurretSet.fxh:76-77); any other scalar is
    // refused: no shipped shader shows whether fxc fills or makes a diagonal.
    const zero = pixel(compile(`float4 ps():SV_Target { float4x4 m = (float4x4)0; float3x4 n = (float3x4)0.0; return m[1] + n[2] + float4(0, 0, 0, 1); }`));
    assert.deepEqual(await draw(zero), [ 0, 0, 0, 1 ]);
    assert.throws(() => pixel(compile(`float4 ps():SV_Target { float3x4 m = (float3x4)2; return m[0]; }`)), /scalar cast to a matrix/u);
    assert.throws(() => pixel(compile(`float4 ps():SV_Target { float3x4 m = 2; return m[0]; }`)), /scalar converted to a matrix/u);
});

test("a non-square matrix constructor builds the matrix from its rows, and transposes back", async () =>
{
    // HLSL fills a matrix by rows; a WGSL constructor takes columns, so float3x4( r0, r1, r2 ) is the transpose of a
    // three-column mat3x4. It printed as mat4x3( r0, r1, r2 ), three vec4s where four vec3s are taken.
    const fragment = pixel(compile(`float4 ps():SV_Target {
        float3x4 m = float3x4(float4(1, 2, 3, 4), float4(5, 6, 7, 8), float4(9, 10, 11, 12));
        float4x3 t = transpose(float3x4(float4(1, 2, 3, 4), float4(5, 6, 7, 8), float4(9, 10, 11, 12)));
        return float4(dot(m[1], float4(1, 0, 0, 0)), dot(m[2], float4(0, 0, 0, 1)), t[3].y, t[0].z + m[2][0]); }`));
    assert.match(fragment, /transpose\(mat3x4<f32>\(/u);
    assert.doesNotMatch(fragment, /cjs_truncate/u);
    assert.deepEqual(await draw(fragment), [ 5, 12, 8, 18 ]);
});

test("pow with a literal 2 or 4 is fxc's multiplies, defined for a negative base", async () =>
{
    // The shipped quadv5 and denoise1d bytes: pow(x, 2) is x * x and
    // pow(x, 4) is t = x * x; t * t. pow(x, 10) stays native.
    const fragment = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target { float x = -4.0 * p.x;
        return float4(pow(x, 2), pow(x, 4.0), pow(float2(x, 1), 2).x, pow(abs(x), 10.0)); }`));
    assert.doesNotMatch(fragment, /pow\(x, /u);
    assert.match(fragment, /pow\(abs\(x\), 10\.0\)/u);
    const output = await draw(fragment);
    [ 4, 16, 4, 1024 ].forEach((expected, i) => assert.ok(Math.abs(output[i] - expected) < 1e-3, `component ${i}: expected ${expected}, received ${output[i]}`));
});

test("an all-scalar reflect is refused: WGSL's, like Metal's, takes vectors", () =>
{
    assert.throws(() => pixel(compile(`float4 ps():SV_Target { float a = 0.3; float b = 0.7; return float4(reflect(a, b), 0, 0, 1); }`)), /reflect of scalars/u);
});

test("sincos stores a multi-component swizzle out per component", async () =>
{
    const result = compile("float4 ps():SV_Target { float4 v; sincos(float2(0.5, 2.0), v.xy, v.zw); return v; }");
    const output = await draw(pixel(result));
    const expected = [Math.sin(0.5), Math.sin(2), Math.cos(0.5), Math.cos(2)];
    output.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 1e-4, `component ${i}: expected ${expected[i]}, received ${value}`));
});

test("a cube's GetDimensions( mip, w, h, levels ) reads the mip's size and the level count", async () =>
{
    // Carbon's Metal overload (MSLInclude.h:335-341): get_width( mip ),
    // get_height( mip ), get_num_mip_levels().
    const fragment = pixel(compile(`TextureCube T; float4 ps():SV_Target { float w, h, levels; T.GetDimensions(2, w, h, levels); return float4(w, h, levels, 1); }`));
    assert.match(fragment, /textureDimensions\(T, u32\(2i\)\)/u);
    assert.match(fragment, /textureNumLevels\(T\)/u);
    assert.deepEqual(await wgslErrors(fragment), []);

    // Carbon has the mip overload on a cube only.
    assert.throws(() => pixel(compile(`Texture2D T; float4 ps():SV_Target { float w, h, levels; T.GetDimensions(2, w, h, levels); return float4(w, h, levels, 1); }`)),
        /GetDimensions with these arguments/u);
    // Nor has Carbon a two-argument overload on a 3D or 1D texture.
    for (const texture of [ "Texture3D", "Texture1D" ])
    {
        assert.throws(() => pixel(compile(`${texture} T; float4 ps():SV_Target { float w, h; T.GetDimensions(w, h); return float4(w, h, 0, 1); }`)),
            /GetDimensions with these arguments/u);
    }
});

test("cube GetDimensions selects every output before writing an aliased index", async () =>
{
    const result = compile(`TextureCube T; float4 ps():SV_Target {
        uint i = 0u; uint4 sizes = uint4(7u, 9u, 5u, 6u);
        T.GetDimensions(2u, i, sizes[i], sizes[i + 2u]);
        return float4(float(sizes.x), float(sizes.y), float(sizes.z), float(i)); }`);
    const fragment = pixel(result);
    const device = await getDevice();
    const texture = device.createTexture({
        size: [4, 4, 6], mipLevelCount: 3, format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING
    });
    try
    {
        const bindings = readBackendBlock(result.pass.backendBlock).bindGroups[0].bindings;
        assert.deepEqual(bindings.map(binding => binding.generatedSymbol), [ "T" ]);
        const entries = [ { binding: bindings[0].binding, resource: texture.createView({ dimension: "cube" }) } ];
        assert.deepEqual(await draw(fragment, entries), [ 1, 9, 3, 1 ]);
    }
    finally
    {
        texture.destroy();
    }
});

test("statements printed as a block are refused in a for header", () =>
{
    assert.throws(() => compile(`float4 ps():SV_Target { float s, c; for (int i = 0; i < 2; sincos(1.0, s, c)) { i++; } return float4(s, c, 0, 1); }`),
        /for initializer or update .* not supported yet/u);
    assert.throws(() => compile(`Texture2D T; float4 ps():SV_Target { uint w, h; for (int i = 0; i < 2; T.GetDimensions(w, h)) { i++; } return float4(w, h, 0, 1); }`),
        /for initializer or update .* not supported yet/u);
});

test("SampleCmpLevelZero reads mip 0 through the effect's own comparison sampler and binding layout", async () =>
{
    // uv grows 64 per pixel, so a read with an implicit LOD would take mip 1. Mip 0 holds about 0.5 and mip 1
    // holds 1.0: with Less (reference < texel) mip 0 gives [1, 0] and mip 1 would give [1, 1].
    const result = compile(`DepthTexture2D<float> T;
        SamplerComparisonState S { Filter = COMPARISON_MIN_MAG_MIP_POINT; ComparisonFunc = Less; AddressU = Clamp; AddressV = Clamp; };
        float4 ps(float4 pos:SV_Position):SV_Target { float2 uv = pos.xy * 64.0;
            return float4(T.SampleCmpLevelZero(S, uv, 0.25), T.SampleCmpLevelZero(S, uv, 0.75), 0, 1); }`);
    const source = pixel(result);
    assert.match(source, /textureSampleCompareLevel\(/u);
    const record = [...result.pass.stages.find(stage => stage.type === 1).samplers.values()].find(sampler => sampler.name === "S");
    assert.equal(record.comparison, 1);
    const bindings = readBackendBlock(result.pass.backendBlock).bindGroups[0].bindings;
    assert.deepEqual(bindings.map(binding => [binding.generatedSymbol, binding.type, (binding.texture ? binding.texture.sampleType : undefined) ?? (binding.sampler ? binding.sampler.type : undefined)]),
        [["S", "sampler_comparison", "comparison"], ["T", "texture_depth_2d", "depth"]]);
    const layout = bindings.map(binding => ({ binding: binding.binding, visibility: GPUShaderStage.FRAGMENT, ...(binding.texture ? { texture: binding.texture } : { sampler: binding.sampler }) }));
    const device = await getDevice();
    const texture = device.createTexture({ size: [2, 2], mipLevelCount: 2, format: "depth16unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    try
    {
        device.queue.writeTexture({ texture, mipLevel: 0 }, new Uint16Array([0x8000, 0x8000, 0x8000, 0x8000]), { bytesPerRow: 4 }, [2, 2]);
        device.queue.writeTexture({ texture, mipLevel: 1 }, new Uint16Array([0xFFFF]), { bytesPerRow: 2 }, [1, 1]);
        const sampler = device.createSampler(CarbonSamplerDescriptor(NormalizeSamplerDescription(record)));
        const entries = bindings.map(binding => ({ binding: binding.binding, resource: binding.generatedSymbol === "T" ? texture.createView() : sampler }));
        assert.deepEqual(await draw(source, entries, VERTEX, layout), [1, 0, 0, 1]);
    }
    finally
    {
        texture.destroy();
    }
});

test("SampleCmpLevelZero keeps a constant texel offset", async () =>
{
    const result = compile(`DepthTexture2D<float> T; SamplerComparisonState S;
        float4 ps():SV_Target { return T.SampleCmpLevelZero(S, float2(0.5, 0.5), 0.5, int2(1, -1)).xxxx; }`);
    const source = pixel(result);
    assert.deepEqual(await wgslErrors(source), []);
    assert.match(source, /textureSampleCompareLevel\(.*vec2<i32>\(1i, \(-1i\)\)\)/u);
});

// WGSL has no overloading: each overload prints as Name__ plus its parameter types, and each call as the
// overload the parser resolved it to. The readbacks prove every call reached its own overload.
test("overloads differing by parameter type print as Name__Types and each call prints its own", async () =>
{
    const result = compile(`float F(float a) { return a * 2.0; } float F(int a) { return float(a) + 10.0; }
        void S(out float x) { x = 3.0; } void S(out float2 x) { x = float2(4.0, 5.0); }
        float4 ps():SV_Target { float s; float2 s2; S(s); S(s2); return float4(F(1.5), F(int(2)), s, s2.y); }`);
    const source = pixel(result);
    assert.match(source, /^fn F__float\(a : f32\)/mu);
    assert.match(source, /^fn F__int\(a : i32\)/mu);
    // `out` is not part of the type.
    assert.match(source, /^fn S__float\(x : ptr<function, f32>\)/mu);
    assert.match(source, /^fn S__float2\(x : ptr<function, vec2<f32>>\)/mu);
    assert.match(source, /F__float\(1\.5\), F__int\(2i\)/u);
    assert.match(source, /S__float\(&s\);\s+S__float2\(&s2\);/u);
    assert.deepEqual(await draw(source), [3, 12, 3, 5]);
});

test("overloads differing by parameter count print as Name__Types and each call prints its own", async () =>
{
    const result = compile(`float G() { return 1.0; } float G(float a) { return a + 2.0; } float G(float a, float b) { return a * b; }
        float4 ps():SV_Target { return float4(G(), G(1.0), G(2.0, 3.0), 0); }`);
    const source = pixel(result);
    assert.match(source, /^fn G__\(\)/mu);
    assert.match(source, /^fn G__float\(a : f32\)/mu);
    assert.match(source, /^fn G__float_float\(a : f32, b : f32\)/mu);
    assert.match(source, /G__\(\), G__float\(1\.0\), G__float_float\(2\.0, 3\.0\)/u);
    assert.deepEqual(await draw(source), [1, 3, 6, 0]);
});

test("a function declared once keeps its HLSL name, a forward declaration included", async () =>
{
    const result = compile(`float H(float a);
        float4 ps():SV_Target { return float4(H(1.0), 0, 0, 1); }
        float H(float a) { return a + 1.0; }`);
    const source = pixel(result);
    assert.match(source, /^fn H\(a : f32\)/mu);
    assert.doesNotMatch(source, /H__/u);
    assert.deepEqual(await draw(source), [2, 0, 0, 1]);
});

test("overloads are named only where the stage uses more than one of them", async () =>
{
    // Type::ToString spells an array `float[2]`; an unused array overload is not printed, so nothing is renamed.
    const unused = compile(`float A(float a[2]) { return a[0]; } float A(float a, float b) { return a; }
        float4 ps():SV_Target { return float4(A(3.0, 1.0), 0, 0, 1); }`);
    const source = pixel(unused);
    assert.match(source, /^fn A\(a : f32, b : f32\)/mu);
    assert.doesNotMatch(source, /A__/u);
    assert.deepEqual(await draw(source), [3, 0, 0, 1]);
});

test("a used overload whose types cannot form a WGSL name is refused", () =>
{
    assert.throws(() => compile(`float A(float a[2]) { return a[0]; } float A(float a, float b) { return a; }
        float4 ps():SV_Target { float v[2] = { 1.0, 2.0 }; return float4(A(v), A(1.0, 2.0), 0, 1); }`),
    /overloaded function A has a parameter of type float\[2\], which cannot form a WGSL name/u);
});

test("an entry point named as PatchShader names its wrapper prints as it did", async () =>
{
    // PatchShader's wrapper is named mainPS (GetEntryPointName) and prints as main; it is not an overload.
    const bare = pixel(compile("float4 mainPS():SV_Target { return float4(1, 0, 0, 1); }", "PixelShader = compile ps_5_0 mainPS();"));
    assert.match(bare, /^fn mainPS\(\) -> vec4<f32>/mu);
    assert.doesNotMatch(bare, /mainPS__/u);
    assert.deepEqual(await draw(bare), [1, 0, 0, 1]);
    const withParameter = pixel(compile("float4 mainPS(float4 p:SV_Position):SV_Target { return float4(0, 1, 0, 1); }",
        "PixelShader = compile ps_5_0 mainPS();"));
    assert.match(withParameter, /^fn mainPS\(p : vec4<f32>\) -> vec4<f32>/mu);
    assert.doesNotMatch(withParameter, /mainPS__/u);
    assert.deepEqual(await draw(withParameter), [0, 1, 0, 1]);
});

test("overloads that would share a WGSL name compile while one is used and are refused when both are", async () =>
{
    // Type::ToString spells every sampler type `sampler`.
    const declarations = `SamplerState S; SamplerComparisonState C;
        float4 F(SamplerState s, float2 uv) { return float4(uv, 0, 1); } float4 F(SamplerComparisonState s, float2 uv) { return float4(uv, 1, 1); }`;
    const one = pixel(compile(`${declarations} float4 ps():SV_Target { return F(S, float2(0.5, 0.25)); }`));
    assert.match(one, /^fn F\(/mu);
    assert.deepEqual(await wgslErrors(one), []);
    assert.throws(() => compile(`${declarations} float4 ps():SV_Target { return F(S, float2(0.5, 0.25)) + F(C, float2(0.5, 0.25)); }`),
        /two overloads of F have the same WGSL name F__sampler_float2/u);
});

test("overloads called through prototypes before their definitions print as their own overloads", async () =>
{
    const result = compile(`float F(float a); float F(int a);
        float4 ps():SV_Target { return float4(F(1.5), F(int(2)), 0, 1); }
        float F(float a) { return a * 2.0; } float F(int a) { return float(a) + 10.0; }`);
    const source = pixel(result);
    assert.match(source, /^fn F__float\(a : f32\)/mu);
    assert.match(source, /^fn F__int\(a : i32\)/mu);
    assert.deepEqual(await draw(source), [3, 12, 0, 1]);
});

test("an overload calling another overload prints the callee's own name", async () =>
{
    const result = compile(`float K(float a) { return a + 1.0; } float K(float a, float b) { return K(a) * b; }
        float4 ps():SV_Target { return float4(K(1.0), K(2.0, 3.0), 0, 1); }`);
    const source = pixel(result);
    assert.match(source, /^fn K__float_float\(a : f32, b : f32\)/mu);
    assert.match(source, /K__float\(a\)/u);
    assert.deepEqual(await draw(source), [2, 9, 0, 1]);
});

// HLSL converts the operands of a binary operator to a common type (the usual arithmetic conversions: a float
// operand makes it float, otherwise int with uint is uint, bool promotes, a scalar splats); WGSL converts nothing.
// Each shader below reads its values from SV_Position (0.5, 0.5 in the one pixel drawn) so nothing folds, and the
// expected values are HLSL's: a negative int beside a uint is read as a uint.
test("an int with a u literal or a uint is converted to uint, as Carbon's _PCFTransform needs", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            int i = int(p.x) - 3;
            uint u = uint(p.y) + 7;
            uint literal = (i * 3u) % 9u;
            uint variable = (i * u) % 9u;
            return float4(literal, variable, 0, 1);
        }`));
    assert.match(source, /\(u32\(i\) \* 3u\)/u);
    // uint(-3) * 3 is 4294967287, whose remainder by 9 is 4; uint(-3) * 7 leaves 1. Signed arithmetic gives 0 and -3.
    assert.deepEqual(await draw(source), [4, 1, 0, 1]);
});

test("a uint vector with an int scalar, and an int vector with a u literal, compute in uint", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            uint2 v = uint2(p.xy) + uint2(1, 2);
            int s = int(p.x) - 1;
            int2 w = int2(p.xy) - int2(1, 2);
            return float4((v * s) % 5u, (w * 2u) % 5u);
        }`));
    assert.match(source, /\(v \* u32\(s\)\)/u);
    assert.match(source, /\(vec2<u32>\(w\) \* 2u\)/u);
    // (1, 2) * uint(-1) is (4294967295, 4294967294); (-1, -2) * 2u is (4294967294, 4294967292).
    assert.deepEqual(await draw(source), [0, 4, 4, 2]);
});

test("a float with an int computes in float", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            float f = p.x + 1.0;
            int i = int(p.x) + 3;
            return float4(f * i, i / 2.0, i + 0.25, 1);
        }`));
    assert.match(source, /\(f \* f32\(i\)\)/u);
    assert.deepEqual(await draw(source), [4.5, 1.5, 3.25, 1]);
});

test("a comparison of an int with a u literal or a uint compares unsigned", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            int i = int(p.x) - 1;
            uint u = uint(p.y) + 3;
            return float4(i < 3u, i < u, i < 3, 1);
        }`));
    assert.match(source, /\(u32\(i\) < 3u\)/u);
    // uint(-1) is 4294967295, which is not below 3; as an int, -1 is.
    assert.deepEqual(await draw(source), [0, 0, 1, 1]);
});

test("a conditional converts both branches to their common type", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            bool b = p.x > 0;
            int i = int(p.x) - 1;
            uint wide = (b ? i : 3u) >> 28u;
            float f = b ? i : 0.5;
            uint2 v = (b ? int2(i, i) : 3u) >> 30u;
            return float4(wide, f, v);
        }`));
    assert.match(source, /select\(3u, u32\(i\), b\)/u);
    // The int branch is read as uint(-1), 4294967295, before the shift; the float branch makes -1.0.
    assert.deepEqual(await draw(source), [15, -1, 3, 3]);
});

test("operands whose types already match are printed without a conversion", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            int a = int(p.x) + 2;
            int c = int(p.y) + 3;
            uint u = uint(p.x) + 4u;
            uint w = uint(p.y) + 5u;
            return float4(a * c, u * w, a < c, 1);
        }`));
    assert.match(source, /\(a \* c\)/u);
    assert.match(source, /\(u \* w\)/u);
    assert.match(source, /\(a < c\)/u);
    assert.doesNotMatch(source, /i32\((a|c)\)|u32\((u|w)\)|u32\(4u\)|u32\(5u\)/u);
    assert.deepEqual(await draw(source), [6, 20, 1, 1]);
});

test("a compound assignment applies the operator in the operands' common type and converts the result", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            int i = int(p.x) + 3;
            i *= 0.5;
            int j = int(p.x) - 6;
            uint u = uint(p.y) + 4;
            j /= u;
            int k = int(p.x) - 6;
            k >>= 1u;
            return float4(i, j, k, 1);
        }`));
    assert.match(source, /i = i32\(\(f32\(i\) \* 0\.5\)\);/u);
    assert.match(source, /j = i32\(\(u32\(j\) \/ u\)\);/u);
    assert.match(source, /k >>= 1u;/u);
    // int(3 * 0.5) is 1; uint(-6) / 4 is 1073741822 (1073741824 as a float); a shift keeps the int's sign.
    assert.deepEqual(await draw(source), [1, Math.fround(1073741822), -3, 1]);
});

// TypeConversionStrict types a `u` literal uint (Carbon types it int, HLSLParser.y:156-171), and resolves a call
// again when its argument types change, so overload resolution and intrinsic typing see a uint argument, as HLSL does.
test("a u literal picks the uint overload and makes an intrinsic compute in uint", async () =>
{
    const source = pixel(compile(`float F(int x) { return 1; } float F(uint x) { return 2; }
        float4 ps(float4 p:SV_Position):SV_Target
        {
            int i = int(p.x) - 1;
            return float4(F(3u), F(3), max(i, 3u) >> 28u, min(i, 3u));
        }`));
    assert.match(source, /F__uint\(3u\), F__int\(3i\)/u);
    assert.match(source, /max\(u32\(i\), 3u\)/u);
    // max(uint(-1), 3u) is 4294967295; min(uint(-1), 3u) is 3. Signed, they would be 3 and -1.
    assert.deepEqual(await draw(source), [2, 1, 15, 3]);
});

// TypeConversionStrict types a shift by its left operand, as HLSL does (Carbon takes the common type,
// HLSLParser.y:549-584), so an int shifted by a u literal or a uint stays a signed, arithmetic shift.
test("an int shifted right by a u literal or a uint keeps its sign", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            int i = int(p.x) - 6;
            uint u = uint(p.y) + 1;
            int2 v = int2(p.xy) - int2(6, 8);
            int literal = i >> 1u;
            int variable = i >> u;
            int2 halved = v >> 1u;
            return float4(literal, variable, halved);
        }`));
    assert.match(source, /\(i >> 1u\)/u);
    assert.match(source, /\(i >> u\)/u);
    assert.match(source, /\(v >> vec2<u32>\(1u\)\)/u);
    // -6 >> 1 is -3 and (-6, -8) >> 1 is (-3, -4); as uints they would be 2147483645 and more.
    assert.deepEqual(await draw(source), [-3, -3, -3, -4]);
});

test("a shift takes its left operand's type when that operand is an int literal", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            uint s = uint(p.x) + 31u;
            uint one = uint(p.y) + 1u;
            return float4(float(1 << s), 6 >> one, 0, 1);
        }`));
    assert.match(source, /\(1i << s\)/u);
    assert.doesNotMatch(source, /u32\(1i?\)|u32\(6i?\)/u);
    // 1 << 31 as an int is -2147483648; as a uint it would be 2147483648.
    assert.deepEqual(await draw(source), [-2147483648, 3, 0, 1]);
});

// TypeConversionStrict resolves a call again among the declarations the parser had seen at the call.
test("a call resolves among the functions declared before it, as the parser saw them", async () =>
{
    const source = pixel(compile(`float F(int x) { return 1.0; }
        float G() { return F(3u); }
        float F(uint x) { return 2.0; }
        float4 ps():SV_Target { return float4(G(), 0, 0, 1); }`));
    assert.match(source, /return F\(i32\(3u\)\);/u);
    assert.doesNotMatch(source, /F__/u);
    assert.deepEqual(await draw(source), [1, 0, 0, 1]);
});

for (const [name, declaration] of [
    ["a uint max", "uint max(uint a, uint b) { return 77u; }"],
    ["a three-parameter max", "float max(float a, float b, float c) { return 77.0; }"]
])
{
    test(`${name} declared after an intrinsic max call does not replace the intrinsic`, async () =>
    {
        const source = pixel(compile(`uint G(int i) { return max(i, 3u) >> 28u; }
            ${declaration}
            float4 ps(float4 p:SV_Position):SV_Target { return float4(G(int(p.x) - 1), 0, 0, 1); }`));
        assert.match(source, /max\(u32\(i\), 3u\)/u);
        // max(uint(-1), 3u) is 4294967295, and >> 28 leaves 15.
        assert.deepEqual(await draw(source), [15, 0, 0, 1]);
    });
}

test("a hexadecimal or octal literal is a uint, and a decimal one or an octal zero an int", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            int i = int(p.x) - 1;
            uint one = uint(p.y) + 1u;
            return float4((i * 0x3) >> 28u, i < 010, 0x6 >> one, ((i * 3) >> 28u) + ((00 + i) >> 28u));
        }`));
    assert.match(source, /\(u32\(i\) \* 0x3u\)/u);
    assert.match(source, /\(u32\(i\) < 8u\)/u);
    assert.match(source, /\(0x6u >> one\)/u);
    assert.match(source, /\(i \* 3i\)\) >> 28u\)/u);
    assert.match(source, /\(\(0i \+ i\)\) >> 28u\)/u);
    // uint(-1) * 3 is 4294967293 (>> 28: 15), and uint(-1) is not below 8. -1 * 3 stays -3 and 00 + -1 stays -1,
    // each -1 after >> 28; were 00 a uint, its sum would be 4294967295 and the total 14.
    assert.deepEqual(await draw(source), [15, 0, 3, -2]);
});

// A local declared after a call is not visible to the call, as in the parser, at any block depth.
test("a local declared after an intrinsic call does not take part in the call's lookup", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            int i = int(p.x) - 1;
            float r = max(i, 3u) >> 28u;
            float max = r;
            return float4(r, max, 0, 1);
        }`));
    assert.match(source, /max\(u32\(i\), 3u\)/u);
    assert.deepEqual(await draw(source), [15, 15, 0, 1]);
});

test("a local declared after an intrinsic call in a nested block does not take part in the call's lookup", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            int i = int(p.x) - 1;
            float r = 0;
            {
                r = max(i, 3u) >> 28u;
                {
                    float max = r;
                    r += max;
                }
            }
            return float4(r, 0, 0, 1);
        }`));
    assert.match(source, /max\(u32\(i\), 3u\)/u);
    assert.deepEqual(await draw(source), [30, 0, 0, 1]);
});

// An integer literal prints from its token text, with the type TypeConversionStrict gives it, so values of
// 0x80000000 and above keep their bits. Each value here is fxc's for the same expression.
test("integer literals at and above 2147483647 keep their 32 bits and their HLSL type", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            uint s = uint(p.x) + 28u;
            return float4(2147483647 >> s, 0x7FFFFFFF >> s, 0x80000000u >> s, 0xFFFFFFFFu >> s);
        }`));
    assert.match(source, /\(2147483647i >> s\)/u);
    assert.match(source, /\(0x7FFFFFFFu >> s\)/u);
    assert.match(source, /\(0x80000000u >> s\)/u);
    assert.match(source, /\(0xFFFFFFFFu >> s\)/u);
    // 2147483647 is an int, the hexadecimal literals uints: 7, 7, 8 and 15 after >> 28.
    assert.deepEqual(await draw(source), [7, 7, 8, 15]);
});

test("an unsuffixed decimal above 2147483647 is an int with its bits wrapped, and an octal literal a uint", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            uint s = uint(p.x) + 28u;
            return float4(4294967295 >> s, 2147483648 >> s, 020000000000 >> s, 017777777777 >> s);
        }`));
    assert.match(source, /\(\(-1i\) >> s\)/u);
    assert.match(source, /\(\(-2147483647i - 1i\) >> s\)/u);
    assert.match(source, /\(2147483648u >> s\)/u);
    assert.match(source, /\(2147483647u >> s\)/u);
    // 4294967295 is the int -1 and 2147483648 the int -2147483648, shifted arithmetically; the octal literals
    // are 0x80000000 and 0x7FFFFFFF as uints.
    assert.deepEqual(await draw(source), [-1, -8, 8, 7]);
});

test("a negated uint prints in valid WGSL with HLSL's value, and f16tof32 reads the literal's low half", async () =>
{
    const literals = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            uint s = uint(p.x) + 28u;
            int i = int(p.x) + 2;
            return float4(-3u >> s, f16tof32(0xFFFF3C00u), float(-3u), i * 4294967295);
        }`));
    assert.match(literals, /u32\(\(-i32\(3u\)\)\)/u);
    assert.match(literals, /cjs_f16tof32_1\(0xFFFF3C00u\)/u);
    assert.match(literals, /\(i \* \(-1i\)\)/u);
    assert.doesNotMatch(literals, /\(-3u\)/u);
    // -3u is 4294967293 (>> 28: 15; as a float 4294967296), the low half of 0xFFFF3C00 is the half 1.0, and
    // 2 * 4294967295 is 2 * -1.
    assert.deepEqual(await draw(literals), [15, 1, Math.fround(4294967293), -2]);

    const negated = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            uint s = uint(p.x) + 28u;
            int i = int(p.x) + 2;
            uint u = uint(p.y) + 3u;
            return float4(-u >> s, -(0x80000000u) >> s, -2147483648 >> s, 00 + i);
        }`));
    assert.match(negated, /u32\(\(-i32\(u\)\)\)/u);
    assert.match(negated, /\(-\(-2147483647i - 1i\)\)/u);
    assert.doesNotMatch(negated, /\(-u\)/u);
    // -3 as a uint >> 28 is 15, -0x80000000u is 0x80000000 (8), -(-2147483648) wraps to -2147483648 (-8), and
    // the octal zero is an int.
    assert.deepEqual(await draw(negated), [15, 8, -8, 2]);
});

// A brace initializer converts each value to its own member's or element's type, nested initializers included.
test("a struct initializer converts each value to its member's type, through nested structs and arrays", async () =>
{
    const source = pixel(compile(`struct S { float a; uint b; int c; float d; };
        struct Pair { float x; uint y; };
        struct Q { Pair p; float z; };
        static const Pair T[2] = { { 1, 2 }, { 3.0, 4 } };
        float4 ps(float4 p:SV_Position):SV_Target
        {
            uint s28 = uint(p.x) + 28u;
            uint k = uint(p.x);
            S s = { 1, 0xFFFFFFFF, 4294967295, -1 };
            Q q = { { 5, -1 }, 7 };
            Pair list[2] = { { 0x1l, 0xFFFFFFFFl }, T[k] };
            return float4(s.a + T[k + 1].x, s.b >> s28, s.c, s.d * T[k].y)
                + float4(q.p.x + q.z, q.p.y >> s28, list[0].x, list[0].y >> s28) * 16;
        }`));
    assert.match(source, /array<Pair, 2>\(Pair\(f32\(1i\), u32\(2i\)\), Pair\(3\.0, u32\(4i\)\)\)/u);
    assert.match(source, /S\(f32\(1i\), 0xFFFFFFFFu, \(-1i\), f32\(\(-1i\)\)\)/u);
    assert.match(source, /Q\(Pair\(f32\(5i\), u32\(\(-1i\)\)\), f32\(7i\)\)/u);
    assert.match(source, /Pair\(f32\(0x1i\), u32\(\(-1i\)\)\), T\[k\]/u);
    // (1 + 3, 0xFFFFFFFF >> 28, -1, -1 * 2) + (5 + 7, uint(-1) >> 28, 1, uint(-1) >> 28) * 16, as fxc computes it.
    assert.deepEqual(await draw(source), [196, 255, 15, 238]);
});

// An l or L suffix without a u leaves a hexadecimal or octal literal int; a u makes any literal uint.
test("l, L, ul, lu and UL suffixes are dropped, and an l keeps a hexadecimal or octal literal int", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            uint s = uint(p.x) + 28u;
            int i = int(p.x);
            return float4(0xFFFFFFFFl >> s, (010l - 9 + i) >> s, (0x1ul - 2 + i) >> s, 3lu + 3L + 3UL + 3l + 0x1lu + 0x1L);
        }`));
    assert.match(source, /\(\(-1i\) >> s\)/u);
    assert.match(source, /\(8i - 9i\)/u);
    assert.match(source, /\(0x1u - u32\(2i\)\)/u);
    assert.match(source, /\(\(\(\(\(3u \+ u32\(3i\)\) \+ 3u\) \+ u32\(3i\)\) \+ 0x1u\) \+ u32\(0x1i\)\)/u);
    assert.doesNotMatch(source, /\d[lL]/u);
    // 0xFFFFFFFFl is the int -1, and 010l - 9 the int -1; 0x1ul - 2 is a uint; the sum is the uint 14.
    assert.deepEqual(await draw(source), [-1, -1, 15, 14]);
});

test("an integer literal wider than 32 bits, or a leading-zero literal with an 8 or 9, is refused", () =>
{
    assert.throws(() => compile(`float4 ps():SV_Target { return float4(4294967296 >> 28, 0, 0, 1); }`), /does not fit in 32 bits/u);
    assert.throws(() => compile(`float4 ps():SV_Target { return float4(0x100000000 >> 28, 0, 0, 1); }`), /does not fit in 32 bits/u);
    assert.throws(() => compile(`float4 ps():SV_Target { return float4(08, 0, 0, 1); }`), /is not an HLSL integer literal/u);
});

// Carbon's CommonArgDim keeps a scalar argument 0's shape (IntrinsicTypes.h:236-248); HLSL splats the scalar instead.
test("an intrinsic with a scalar first argument and a vector after it splats the scalar, as HLSL does", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            float s = p.x + 1.5;
            float3 v = float3(p.y + 0.5, p.y + 1.5, p.y + 2.5);
            float3 d = float3(p.y + 0.5, p.y - 0.5, p.y - 0.5);
            float3 a = lerp(s, v, 0.5);
            float3 b = step(1.0, v) + max(1, v) + clamp(1.0, v, 2.0) + pow(2.0, v) + min(s, v) + s % v;
            b += dot(s, v) + distance(s, d);
            return float4(a.yz, b.yz);
        }`));
    assert.match(source, /mix\(vec3<f32>\(s\), v, vec3<f32>\(0\.5\)\)/u);
    // dot and distance return a scalar; their arguments take the smallest non-scalar argument's shape.
    assert.match(source, /dot\(vec3<f32>\(s\), v\)/u);
    assert.match(source, /distance\(vec3<f32>\(s\), d\)/u);
    // ReplaceFloatModulo makes s % v an fmod call after the strict typing pass, which types it again.
    assert.match(source, /\(vec3<f32>\(s\) % v\)/u);
    assert.doesNotMatch(source, /\(v\)\.x/u);
    // s is 2, v (1, 2, 3) and d (1, 0, 0): lerp gives (1.5, 2, 2.5); s % v is (0, 0, 2); dot(s, v) is 12 and
    // distance(s, d) is |(1, 2, 2)|, 3. So b.y is 1 + 2 + 2 + 4 + 2 + 0 + 15 and b.z 1 + 3 + 2 + 8 + 2 + 2 + 15.
    assert.deepEqual(await draw(source), [2, 2.5, 26, 33]);
});

// ReplaceFloatModulo rewrites a float % but not %=; WGSL's float %= is HLSL's fmod, the result taking the dividend's sign.
test("a float %= keeps HLSL's fmod values, the dividend's sign included", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            float x = p.x - 6.0;
            float3 y = float3(p.x + 6.5, p.y - 7.5, 4.5);
            float z = p.x + 4.5;
            float3 v = float3(p.y + 2.5, 1.0, 1.0);
            x %= 2.0;
            y %= 4.0;
            z %= v;
            return float4(x, y.yz, z);
        }`));
    assert.match(source, /z %= \(v\)\.x;/u);
    // -5.5 % 2 is -1.5; (7, -7, 4.5) % 4 is (3, -3, 0.5); fxc truncates v to v.x, so 5 % 3 is 2.
    assert.deepEqual(await draw(source), [-1.5, -3, 0.5, 2]);
});

// HLSL evaluates an assignment's target once. The longhand forms (a type-changing a op= b, a %= b, a swizzle store)
// name the target more than once, so an index that may have side effects is evaluated once into a temporary first.
test("an index with side effects in a target printed twice is evaluated once", async () =>
{
    const source = pixel(compile(`int F(inout int c, int n) { c = c + 1; return n; }
        float4 ps(float4 p:SV_Position):SV_Target
        {
            int c = 0;
            int b[3] = { 4, 6, 9 };
            float4 a[2] = { p, p };
            b[F(c, int(p.x + 0.5))] *= 0.5;
            b[F(c, 2)] %= 2.5;
            a[F(c, 0)].xy *= 2.0;
            a[F(c, 1)].zw = p.xy;
            b[int(p.y)] *= 1.5;
            return float4(c, b[1], b[2], a[0].x + a[1].z + b[0]);
        }`));
    assert.match(source, /let (cjs_t\d+) = F\(&c, i32\(\(p\.x \+ 0\.5\)\)\);\s+b\[\1\] = i32\(\(f32\(b\[\1\]\) \* 0\.5\)\);/u);
    assert.doesNotMatch(source, /\[F\(/u);
    // A pure index is printed as it is.
    assert.match(source, /b\[i32\(p\.y\)\] = i32\(\(f32\(b\[i32\(p\.y\)\]\) \* 1\.5\)\);/u);
    // F runs four times, not eight. 6 * 0.5 is 3 and fmod(9, 2.5) is 1.5, both truncated; a[0].x is 0.5 * 2,
    // a[1].z is p.x, 0.5, and b[0] is 4 * 1.5.
    assert.deepEqual(await draw(source), [4, 3, 1, 7.5]);
});

// fxc splats a scalar argument of reflect, refract and faceforward as it does for lerp: reflect(s, v) is
// reflect((s, s, s), v).
test("reflect, refract and faceforward with a scalar argument splat it to the vectors' shape", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            float s = p.x + 1.5;
            float3 n = float3(p.y - 0.25, p.y, p.y + 0.25);
            float3 m = float3(p.y - 0.5, p.y - 0.25, p.y - 0.25);
            float3 r = reflect(s, n);
            float3 q = refract(s, m, 0.5);
            float3 f = faceforward(s, n, n);
            return float4(r.yz, q.y, f.x);
        }`));
    assert.match(source, /reflect\(vec3<f32>\(s\), n\)/u);
    assert.match(source, /refract\(vec3<f32>\(s\), m, 0\.5\)/u);
    assert.match(source, /faceForward\(vec3<f32>\(s\), n, n\)/u);
    // s is 2, n (0.25, 0.5, 0.75) and m (0, 0.25, 0.25). reflect: (2, 2, 2) - 2 * 3 * n = (0.5, -1, -2.5).
    // refract: dot is 1, so k = 1 - 0.25 * (1 - 1) = 1 and q = 0.5 * (2, 2, 2) - (0.5 + 1) * m = (1, 0.625, 0.625).
    // faceforward: dot(n, n) > 0, so -(2, 2, 2).
    assert.deepEqual(await draw(source), [-1, -2.5, 0.625, -2]);
});

// D3D computes smoothstep as t = saturate((x - a) / (b - a)); t * t * (3 - 2t). Native WGSL smoothstep is undefined
// unless a < b. With equal edges the D3D division gives an infinity, or NaN at x == a, which saturates to 1 where
// x > a and to 0 elsewhere (Dawn's D3D12 backend returns the same for the native call).
test("smoothstep gives D3D's result for reversed and equal edges", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            float a = p.x;
            float reversed = smoothstep(a + 0.4, a - 0.4, a - 0.2);
            float2 v = smoothstep(float2(a, a), float2(a, 0.0), float2(a + 0.25, a - 0.25));
            return float4(reversed, smoothstep(a, a, a + 0.25), smoothstep(a, a, a - 0.25) + smoothstep(a, a, p.y) * 2.0, v.x * 10.0 + v.y);
        }`));
    assert.doesNotMatch(source, /[^_]smoothstep\(/u);
    // reversed: t = (-0.6) / (-0.8) = 0.75, so 0.5625 * 1.5; v.y: t = (-0.25) / (-0.5) = 0.5.
    assert.deepEqual(await draw(source), [0.84375, 1, 0, 10.5]);
});

/**
 * acos as fxc expands it, in float32, one operation at a time: a cubic in |x| times sqrt(1 - |x|), mirrored for
 * x < -x, with the constants and order of the shipped
 * res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double. The square root is the
 * device's, as D3D lets sqrt differ from the correctly rounded result.
 *
 * @param {number} x A float32.
 * @param {number} s The device's sqrt(1 - |x|).
 * @returns {number} fxc's acos of x.
 */
function fxcAcos(x, s)
{
    const f = Math.fround;
    const a = Math.abs(x);
    let p = f(f(a * f(-0.018729299306869507)) + f(0.07426100224256516));
    p = f(f(p * a) + f(-0.2121143937110901));
    p = f(f(p * a) + f(1.5707287788391113));
    const mirror = x < -x ? f(f(f(s * p) * -2) + f(3.1415927410125732)) : 0;
    return f(f(p * s) + mirror);
}

// fxc expands acos to a polynomial rather than calling a native acos, which rounds differently.
test("acos gives fxc's polynomial over [-1, 1]", async () =>
{
    const source = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target
        {
            float x = (p.x - 0.5) / 512.0 - 1.0;
            float2 v = acos(float2(x, -x));
            return float4(acos(x), sqrt(1.0 - abs(x)), v);
        }`));
    assert.doesNotMatch(source, /[^_]acos\(/u);
    assert.ok(source.includes(`fn cjs_acos_1(x : f32) -> f32
{
    let a = abs(x);
    let s = sqrt(1.0 - a);
    let p = ((a * -0.018729299306869507 + 0.07426100224256516) * a - 0.2121143937110901) * a + 1.5707287788391113;
    return p * s + select(0.0, s * p * -2.0 + 3.1415927410125732, x < -x);
}`));
    assert.ok(source.includes("    return p * s + select(vec2<f32>(0.0), s * p * -2.0 + 3.1415927410125732, x < -x);"));

    const output = await draw(source, [], VERTEX, null, 1025);
    const wrong = [];
    for (let i = 0; i <= 1024; ++i)
    {
        const x = i / 512 - 1;
        const [ scalar, s, vx, vy ] = output.slice(i * 4, i * 4 + 4);
        for (const [ got, want ] of [ [ scalar, fxcAcos(x, s) ], [ vx, fxcAcos(x, s) ], [ vy, fxcAcos(-x, s) ] ])
        {
            if (got !== want) wrong.push([ x, got, want ]);
        }
    }
    assert.deepEqual(wrong, []);
});

/**
 * Packs an HLSL matrix into constant registers by its majorness: a column_major matrix fills one register per column,
 * a row_major one one register per row.
 *
 * @param {Float32Array} data The buffer's floats.
 * @param {number} register The first register.
 * @param {number} rows The HLSL row count.
 * @param {number} columns The HLSL column count.
 * @param {boolean} rowMajor Whether the matrix is row_major.
 * @param {(row: number, column: number) => number} value Element `[row][column]`.
 * @returns {number} The register after the matrix.
 */
function packMatrix(data, register, rows, columns, rowMajor, value)
{
    for (let row = 0; row < rows; ++row)
    {
        for (let column = 0; column < columns; ++column)
        {
            data[(register + (rowMajor ? row : column)) * 4 + (rowMajor ? column : row)] = value(row, column);
        }
    }
    return register + (rowMajor ? rows : columns);
}

/**
 * Draws a pixel shader reading constant buffer b0.
 *
 * @param {string} source The pixel WGSL.
 * @param {Float32Array} data The buffer's contents.
 * @returns {Promise<number[]>} The pixel.
 */
async function drawWithConstants(source, data)
{
    const device = await getDevice();
    const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    try
    {
        device.queue.writeBuffer(buffer, 0, data);
        return await draw(source, [{ binding: 0, resource: { buffer } }]);
    }
    finally
    {
        buffer.destroy();
    }
}

test("a whole struct read from a constant buffer is each member at its packed offset", async () =>
{
    // InteriorObjectLightData light = PerObjectPS.lights[i]: HLSL copies the struct.
    const source = pixel(compile(`struct Light { float4 position; float3 color; float radius; int kind; }; cbuffer C:register(b0) { float4 head; Light lights[2]; };
        float4 ps(float4 p:SV_Position):SV_Target { Light l = lights[int(p.x) + 1]; return float4(l.position.y, l.color.z, l.radius, l.kind); }`));
    // head is register 0; each Light takes three: position, color and radius, kind. lights[1] is registers 4 to 6.
    const data = new Float32Array(28);
    data.set([ 10, 11, 12, 13, 20, 21, 22, 23 ], 16);
    new Int32Array(data.buffer)[24] = 7;
    assert.deepEqual(await drawWithConstants(source, data), [ 11, 22, 23, 7 ]);
});

for (const majorness of ["column_major", "row_major"])
{
    test(`a ${majorness} float4x4 constant is read by HLSL rows`, async () =>
    {
        const source = pixel(compile(`cbuffer C:register(b0) { ${majorness} float4x4 M; };
            float4 ps(float4 p:SV_Position):SV_Target { int i = int(p.x) + 1; return float4(M[i].x, M[1].w, M[2].w, M[3][i]); }`));
        const data = new Float32Array(16);
        packMatrix(data, 0, 4, 4, majorness === "row_major", (row, column) => row * 4 + column + 1);
        // M[r][c] is 4r + c + 1: M[1] is (5, 6, 7, 8), M[2].w 12 and M[3][1] 14.
        assert.deepEqual(await drawWithConstants(source, data), [5, 8, 12, 14]);
    });

    test(`a ${majorness} non-square matrix row is as wide as the matrix has columns`, async () =>
    {
        const source = pixel(compile(`cbuffer C:register(b0) { ${majorness} float3x4 A; ${majorness} float4x3 B; };
            float4 ps(float4 p:SV_Position):SV_Target { float4 a = A[2]; float3 b = B[1]; return float4(a.x, a.w, b.z, dot(B[1], float3(1, 1, 1))); }`));
        const data = new Float32Array(32);
        const rowMajor = majorness === "row_major";
        const next = packMatrix(data, 0, 3, 4, rowMajor, (row, column) => 10 * row + column);
        packMatrix(data, next, 4, 3, rowMajor, (row, column) => 100 + 10 * row + column);
        // A[2] is (20, 21, 22, 23); B[1] is (110, 111, 112). The parser still refuses A[2].w, typing the row by
        // Carbon's GetIndexedType before the strict pass runs.
        assert.deepEqual(await drawWithConstants(source, data), [20, 23, 112, 333]);
    });
}

test("a write to a matrix row is refused rather than printed as a constructor", () =>
{
    assert.throws(() => compile(`float3x4 A; float4 ps(float4 p:SV_Position):SV_Target { float3x4 m = A; m[1] = p; return m[1]; }`),
        /write to a matrix row .* not supported yet/u);
});

// PatchMatrixRows reads a row everywhere but an assignment's target, so a row passed to an out or inout parameter
// reaches the printer as a read, which no WGSL lvalue can name.
test("a matrix row, or part of one, passed to an out or inout parameter or incremented is refused", () =>
{
    const functions = "void F(out float4 o) { o = float4(1, 2, 3, 4); } void G(inout float x) { x += 1; }";
    assert.throws(() => compile(`float3x4 A; ${functions} float4 ps(float4 p:SV_Position):SV_Target { float3x4 m = A; F(m[1]); return m[1]; }`),
        /write to a matrix row as an out or inout argument or an increment .* not supported yet/u);
    assert.throws(() => compile(`float4x4 M; ${functions} float4 ps(float4 p:SV_Position):SV_Target { float4x4 m = M; G(m[1].x); return m[1]; }`),
        /write to a matrix row as an out or inout argument or an increment .* not supported yet/u);
    assert.throws(() => compile(`float4x4 M; float4 ps(float4 p:SV_Position):SV_Target { float4x4 m = M; m[1]++; return m[1]; }`),
        /write to a matrix row as an out or inout argument or an increment .* not supported yet/u);
});

test("a constant-buffer aggregate index with side effects is refused in WGSL", () =>
{
    const declarations = `struct Light { float intensity; float radius; };
        int Next(inout int index) { int old = index; index += 1; return old; }`;
    const cbuffer = "cbuffer C : register(b0) { Light lights[2]; };";
    const aggregate = (index, buffers) => `${declarations} ${buffers}
        float4 ps():SV_Target { int index = 0; Light l = lights[${index}];
            return float4(l.intensity, l.radius, float(index), 1); }`;
    assert.throws(() => pixel(compile(aggregate("Next(index)", cbuffer))),
        /side effects in a constant-buffer aggregate index/u);

    const member = aggregate("selector", "cbuffer C : register(b0) { int selector; Light lights[2]; };");
    const global = aggregate("selector", "int selector; cbuffer C : register(b1) { Light lights[2]; };");
    for (const source of [ member, global ])
    {
        assert.match(pixel(compile(source)), /Light\([^\n]*bitcast<i32>\(cb0\[0\]\.x\)[^\n]*bitcast<i32>\(cb0\[0\]\.x\)/u);
    }

    const scalar = pixel(compile(`${declarations} ${cbuffer}
        float4 ps():SV_Target { int index = 0; float intensity = lights[Next(index)].intensity;
            return float4(intensity, 0, float(index), 1); }`));
    assert.equal([...scalar.matchAll(/Next\(&index\)/gu)].length, 1);
});

test("constant arrays at a dynamic index: two dimensions, a struct member at a nonzero lane, nested struct arrays", async () =>
{
    const source = pixel(compile(`struct L { float3 a; float b; };
        struct N { L inner[2]; float4 c; };
        cbuffer C:register(b0) { float4 head; float4 arr[2][3]; float s[2][2]; L lights[3]; N nested[2]; };
        float4 ps(float4 p:SV_Position):SV_Target
        {
            int i = int(p.x) + 1;
            int j = int(p.y) + 2;
            return float4(arr[i][j].y, s[i][1], lights[i].b, nested[i].inner[1].b + nested[1].c.z * 1000.0);
        }`));
    // Registers: head 0, arr 1-6 (a[i][j] at 1 + 3i + j), s 7-10, lights 11-13, nested 14-19 (three registers each).
    assert.match(source, /cb0\[1 \+ \(i\) \* 3 \+ \(j\) \* 1\]/u);
    const data = new Float32Array(20 * 4);
    data.forEach((_, k) => { data[k] = k; });
    // Each float is its own index: arr[1][2].y is register 6 lane 1, s[1][1] register 10, lights[1].b register 12
    // lane 3, nested[1].inner[1].b register 18 lane 3 and nested[1].c.z register 19 lane 2.
    assert.deepEqual(await drawWithConstants(source, data), [25, 40, 51, 75 + 78 * 1000]);
});

test("implicit samples after a varying return retain HLSL control flow and sampling", async () =>
{
    // Sculpting overlays return early by surface position before their implicit samples.
    // The quad here takes one path; this does not assert defined derivatives across a divergent quad.
    const result = compile(`Texture2D T; SamplerState S;
        float4 ps(float4 position:SV_Position):SV_Target {
            if(position.x < 0.0) return 0;
            return T.Sample(S,position.xy);
        }`);
    const source = pixel(result);
    assert.match(source, /^diagnostic\(off, derivative_uniformity\);/u);
    assert.match(source, /textureSample\(/u);
    assert.doesNotMatch(source, /textureSample(?:Level|Grad)\(/u);
    assert.ok((await wgslErrors(source.replace("diagnostic(off, derivative_uniformity);\n", ""))).some(error => error.includes("uniform control flow")));
    const bindings = readBackendBlock(result.pass.backendBlock).bindGroups[0].bindings;
    const device = await getDevice();
    const texture = device.createTexture({ size: [1, 1], format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    try
    {
        device.queue.writeTexture({ texture }, new Uint8Array([64, 128, 192, 255]), { bytesPerRow: 4 }, [1, 1]);
        const sampler = device.createSampler();
        const entries = bindings.map(binding => ({ binding: binding.binding, resource: binding.generatedSymbol === "T" ? texture.createView() : sampler }));
        const values = await draw(source, entries);
        for (let i = 0; i < 4; ++i) assert.ok(Math.abs(values[i] - [64 / 255, 128 / 255, 192 / 255, 1][i]) < 1e-6);
    }
    finally
    {
        texture.destroy();
    }
});

test("derivative adaptation covers explicit derivatives and leaves explicit-LOD modules alone", async () =>
{
    const derivative = pixel(compile(`float4 ps(float4 position:SV_Position):SV_Target {
        if(position.x < 0.0) return 0;
        return float4(ddx_coarse(position.x),ddy_coarse(position.y),0,1);
    }`));
    assert.deepEqual(await draw(derivative), [1, 1, 0, 1]);
    const explicit = pixel(compile(`Texture2D T; SamplerState S;
        float4 ps(float4 position:SV_Position):SV_Target {
            if(position.x < 0.0) return 0;
            return T.SampleLevel(S,position.xy,0);
        }`));
    assert.doesNotMatch(explicit, /derivative_uniformity/u);
    assert.deepEqual(await wgslErrors(explicit), []);
});

for (const majorness of ["column_major", "row_major"])
{
    test(`scalar matrix selectors read nested ${majorness} buffers by row and column`, async () =>
    {
        const source = pixel(compile(`struct Frame { ${majorness} float3x4 transform; };
            cbuffer C:register(b0) { Frame frame; };
            float4 ps():SV_Target { return float4(frame.transform._m03, frame.transform._24, frame.transform._m21, frame.transform._11); }`));
        const data = new Float32Array(16);
        packMatrix(data, 0, 3, 4, majorness === "row_major", (row, column) => 10 * row + column + 1);
        assert.deepEqual(await drawWithConstants(source, data), [4, 14, 22, 1]);
    });
}

test("scalar matrix selectors read and write local matrices", async () =>
{
    const source = pixel(compile(`cbuffer C:register(b0) { float4x4 M; };
    float4 ps(float4 p:SV_Position):SV_Target {
        float4x4 m = M;
        m._m03 = p.x + 30;
        m._24 += 2;
        return float4(m._14, m._m13, m._m21, m._11);
    }`));
    const data = new Float32Array(16);
    packMatrix(data, 0, 4, 4, false, (row, column) => 10 * row + column + 1);
    assert.deepEqual(await drawWithConstants(source, data), [30.5, 16, 22, 1]);
});

test("a constant-buffer array passed whole is copied from its registers, as HLSL passes an array argument by value", async () =>
{
    const source = pixel(compile(`struct Data { float4 Head; float2 Pairs[2]; float4 Rows[2][2]; };
        Data PerObjectPS;
        float4 Sum(float4 values[2]) { float4 total = 0; for (int i = 0; i < 2; ++i) { total += values[i]; } return total; }
        float2 Last(float2 values[2]) { return values[1]; }
        float4 ps():SV_Target { int i = int(PerObjectPS.Head.x); return Sum(PerObjectPS.Rows[i]) + float4(Last(PerObjectPS.Pairs), 0, 0); }`));

    // Registers: Head 0, Pairs 1-2 (one register an element), Rows 3-6 (Rows[i][j] at 3 + 2i + j).
    assert.ok(source.includes("array<vec2<f32>, 2>(cb4[1].xy, cb4[2].xy)"));
    assert.ok(source.includes("array<vec4<f32>, 2>(cb4[3 + (i) * 2], cb4[4 + (i) * 2])"));

    // Each float is its own index, but Head.x is 1, so Sum reads Rows[1]: registers 5 and 6, and Last register 2.
    const data = new Float32Array(28).map((_, n) => n);
    data[0] = 1;
    assert.deepEqual(await drawWithConstants(source, data), [20 + 24 + 8, 21 + 25 + 9, 22 + 26, 23 + 27]);
});

test("a whole 2-D, float3 or float4x3 constant-buffer array passed as an argument is copied element by element", async () =>
{
    const source = pixel(compile(`struct Data { float4 Grid[2][2]; float3 Dirs[2]; float4x3 Ms[2]; };
        Data PerObjectPS;
        float4 Corner(float4 g[2][2]) { return g[1][0]; }
        float3 Last(float3 d[2]) { return d[1]; }
        float3 Row(float4x3 m[2]) { return m[1][3]; }
        float4 ps():SV_Target { return Corner(PerObjectPS.Grid) + float4(Last(PerObjectPS.Dirs) + Row(PerObjectPS.Ms), 0); }`));

    // Registers: Grid 0-3 (Grid[i][j] at 2i + j), Dirs 4-5 (.xyz), Ms 6-8 and 9-11 (three columns an element).
    assert.ok(source.includes("array<array<vec4<f32>, 2>, 2>(array<vec4<f32>, 2>(cb4[0], cb4[1]), array<vec4<f32>, 2>(cb4[2], cb4[3]))"));
    assert.ok(source.includes("array<vec3<f32>, 2>(cb4[4].xyz, cb4[5].xyz)"));
    assert.ok(source.includes("array<mat3x4<f32>, 2>(mat3x4<f32>(cb4[6], cb4[7], cb4[8]), mat3x4<f32>(cb4[9], cb4[10], cb4[11]))"));

    // Each float is its own index: Grid[1][0] is register 2, Dirs[1] register 5, and row 3 of Ms[1] the w of 9-11.
    const data = new Float32Array(48).map((_, n) => n);
    assert.deepEqual(await drawWithConstants(source, data), [8 + 20 + 39, 9 + 21 + 43, 10 + 22 + 47, 11]);
});


test("hex integer digits are not floating suffixes in pow or scalar matrix casts", async () =>
{
    const fragment = pixel(compile(`float4 ps(float4 p:SV_Position):SV_Target {
        float x = 1.0 + 0.02 * p.x;
        return float4(pow(x, 0x2F), pow(x, 0x4f), pow(x, 0x2u), pow(x, 04));
    }`));
    assert.match(fragment, /pow\(x, f32\(0x2Fu\)\)/u);
    assert.match(fragment, /pow\(x, f32\(0x4fu\)\)/u);
    assert.match(fragment, /cjs_pow2_/u);
    assert.match(fragment, /cjs_pow4_/u);
    const output = await draw(fragment);
    [47, 79, 2, 4].forEach((power, i) => {
        const expected = Math.pow(1.01, power);
        assert.ok(Math.abs(output[i] - expected) < 1e-4, `power ${power}: ${output[i]} versus ${expected}`);
    });
    for (const literal of ["0x0F", "0x0f", "0x0Fu", "15"])
    {
        assert.throws(() => pixel(compile(`float4 ps():SV_Target { float4x4 m = (float4x4)${literal}; return m[0]; }`)), /scalar cast to a matrix/u);
    }
    for (const literal of ["0x0u", "00", "0.0f"])
    {
        assert.match(pixel(compile(`float4 ps():SV_Target { float4x4 m = (float4x4)${literal}; return m[0]; }`)), /mat4x4<f32>\(\)/u);
    }
});

test("output selectors are captured before copied calls and dimension writes in WGSL text", () =>
{
    for (const qualifier of ["out", "inout"])
    {
        const source = pixel(compile(`void SetAndMove(${qualifier} float value, inout int index) { value = 7; index = 1; }
            float4 ps():SV_Target { float2 values = float2(1, 2); int index = 0;
                SetAndMove(values[index], index); return float4(values, float(index), 1); }`));
        const capture = /let (cjs_t\d+) = index;/u.exec(source);
        assert.ok(capture, source);
        assert.ok(source.indexOf(capture[0]) < source.indexOf("SetAndMove(&"));
        assert.match(source, new RegExp(`values\\[${capture[1]}\\] = cjs_t\\d+;`, "u"));
        if (qualifier === "inout") assert.match(source, new RegExp(`var cjs_t\\d+ : f32 = values\\[${capture[1]}\\];`, "u"));
    }
    for (const call of ["T.GetDimensions(i, sizes[i])", "T.GetDimensions(2u, i, sizes[i], sizes[i + 2u])"])
    {
        const source = pixel(compile(`TextureCube T; float4 ps():SV_Target { uint i = 0u;
            uint4 sizes = uint4(7u, 9u, 5u, 6u); ${call}; return float4(sizes); }`));
        const capture = /let (cjs_t\d+) = i;/u.exec(source);
        assert.ok(capture, source);
        const firstWrite = source.indexOf("i = cjs_t");
        assert.ok(source.indexOf(capture[0]) < firstWrite);
        assert.match(source, new RegExp(`sizes\\[${capture[1]}\\] = cjs_t\\d+\\.y;`, "u"));
        if (call.includes("2u,"))
        {
            const levels = /let (cjs_t\d+) = \(i \+ 2u\);/u.exec(source);
            assert.ok(levels, source);
            assert.ok(source.indexOf(levels[0]) < firstWrite);
            assert.ok(source.includes(`sizes[${levels[1]}] = textureNumLevels(T);`));
        }
    }
});
