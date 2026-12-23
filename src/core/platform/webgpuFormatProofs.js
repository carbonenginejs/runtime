import { TEXTURE_FORMATS } from "../../trinityal/webgpu/core/textureLayout.js";
import { CreateProofBatch, CompareProofBatch, PROOF_SIZE } from "./formatProofs.js";

const VERTEX = `@vertex fn vertexMain(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
    let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
    return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** WGSL observation transform matches the documented byte metric, not a renderer tone curve. */
function DisplayExpression(format)
{
    if (format === "bc6h-rgb-ufloat") return "vec4f(log2(1.0 + abs(v.rgb)) / 16.0, v.a)";
    if (format === "bc6h-rgb-float") return "vec4f(0.5 + sign(v.rgb) * log2(1.0 + abs(v.rgb)) / 32.0, v.a)";
    if (format === "bc4-r-snorm") return "vec4f(v.r * 0.5 + 0.5, v.gba)";
    if (format === "bc5-rg-snorm") return "vec4f(v.rg * 0.5 + 0.5, v.ba)";
    return format.endsWith("float") ? "vec4f(v.rgb * 0.125 + 0.5, v.a)" : "v";
}

/**
 * Proves 2D usages into one RGBA8 atlas and maps one padded readback buffer.
 *
 * Each case runs inside a validation error scope, so a failing case records its error and the rest continue. Every
 * texture and buffer it creates is destroyed.
 *
 * @param {GPUDevice} device The probe's own device.
 * @param {Object<string, Object<string, boolean>>} claims Claimed support by canonical format name and usage.
 * @param {object} [options={}] Proof options.
 * @param {Object<string, Object<string, number>>} [options.tolerances] Byte tolerances by format and usage.
 * @returns {Promise<{formatProofs: object, readbacks: number}>} The usage records by format and usage, and the number
 *   of readbacks (0 or 1).
 */
export async function ProveWebGPUFormats(device, claims, options = {})
{
    const batch = CreateProofBatch(claims, options.tolerances);
    if (!batch.cases.length) return { formatProofs: batch.results, readbacks: 0 };
    const textures = [], buffers = [];
    const texture = descriptor => { const value = device.createTexture(descriptor); textures.push(value); return value; };
    const shader = code => device.createShaderModule({ code });
    const pipeline = (module, format, layout = "auto") => device.createRenderPipeline({
        layout, vertex: { module, entryPoint: "vertexMain" },
        fragment: { module, entryPoint: "fragmentMain", targets: [ { format } ] }
    });
    const draw = (encoder, target, renderPipeline, bindGroup, y = 0, clear = false) =>
    {
        const pass = encoder.beginRenderPass({ colorAttachments: [ {
            view: target.createView(), loadOp: clear ? "clear" : "load", storeOp: "store", clearValue: [ 0, 0, 0, 0 ]
        } ] });
        pass.setViewport(0, y, PROOF_SIZE, PROOF_SIZE, 0, 1);
        pass.setPipeline(renderPipeline);
        if (bindGroup) pass.setBindGroup(0, bindGroup);
        pass.draw(3); pass.end();
    };
    try
    {
        // Numeric flags are the WebGPU specification's texture/buffer usage bits.
        const output = texture({ size: [ 32, batch.cases.length * 32 ], format: "rgba8unorm", usage: 16 | 1 });
        const linearSampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
        for (const entry of batch.cases)
        {
            device.pushErrorScope("validation");
            try
            {
                const layout = TEXTURE_FORMATS.get(entry.format);
                const source = texture({ size: [ 32, 32 ], format: entry.format, usage: 4 | (entry.usage === "render" ? 16 : 2) });
                const encoder = device.createCommandEncoder();
                if (entry.usage === "render")
                {
                    const floating = entry.format.endsWith("float");
                    const module = shader(`${VERTEX}
@fragment fn fragmentMain(@builtin(position) p: vec4f) -> @location(0) vec4f {
    let q = vec2u(p.xy);
    let v = vec3f(f32(q.x % 8u), f32(q.y % 8u), f32((q.x + q.y) % 8u));
    return vec4f(${floating ? "(v - 4.0) / 2.0" : "v / 7.0"}, 1.0);
}`);
                    draw(encoder, source, pipeline(module, entry.format), null, 0, true);
                }
                else
                {
                    device.queue.writeTexture({ texture: source }, entry.fixture.data,
                        { bytesPerRow: 32 / layout.blockWidth * layout.blockBytes, rowsPerImage: 32 / layout.blockHeight }, [ 32, 32 ]);
                }
                const filtering = entry.usage === "filter";
                const module = shader(`${VERTEX}
@group(0) @binding(0) var source: texture_2d<f32>;
${filtering ? "@group(0) @binding(1) var linearSampler: sampler;" : ""}
@fragment fn fragmentMain(@builtin(position) position: vec4f) -> @location(0) vec4f {
    let p = vec2i(position.xy) - vec2i(0, ${entry.index * 32});
    let v = ${filtering ? "textureSampleLevel(source, linearSampler, (vec2f(p) + 0.75) / 32.0, 0.0)" : "textureLoad(source, p, 0)"};
    return ${DisplayExpression(entry.format)};
}`);
                const entries = [ { binding: 0, visibility: 2, texture: { sampleType: filtering ? "float" : "unfilterable-float" } } ];
                if (filtering) entries.push({ binding: 1, visibility: 2, sampler: { type: "filtering" } });
                const groupLayout = device.createBindGroupLayout({ entries });
                const renderPipeline = pipeline(module, "rgba8unorm", device.createPipelineLayout({ bindGroupLayouts: [ groupLayout ] }));
                const bindings = [ { binding: 0, resource: source.createView() } ];
                if (filtering) bindings.push({ binding: 1, resource: linearSampler });
                const group = device.createBindGroup({ layout: groupLayout, entries: bindings });
                draw(encoder, output, renderPipeline, group, entry.index * 32);
                device.queue.submit([ encoder.finish() ]);
            }
            catch (error)
            {
                entry.error = String(error.message ?? error);
            }
            finally
            {
                const error = await device.popErrorScope();
                if (error) entry.error = error.message;
            }
        }
        const bytesPerRow = 256;
        const readback = device.createBuffer({ size: bytesPerRow * batch.cases.length * 32, usage: 1 | 8 });
        buffers.push(readback);
        const encoder = device.createCommandEncoder();
        encoder.copyTextureToBuffer({ texture: output }, { buffer: readback, bytesPerRow }, [ 32, batch.cases.length * 32 ]);
        device.queue.submit([ encoder.finish() ]);
        await readback.mapAsync(1);
        const mapped = new Uint8Array(readback.getMappedRange()); // alloc: view of the mapped read-back
        const pixels = new Uint8Array(batch.cases.length * 32 * 32 * 4); // alloc: the read-back pixels, once per proof
        for (let row = 0; row < batch.cases.length * 32; row++) pixels.set(mapped.subarray(row * bytesPerRow, row * bytesPerRow + 128), row * 128);
        readback.unmap();
        return { formatProofs: CompareProofBatch(batch, pixels), readbacks: 1 };
    }
    finally
    {
        for (const value of buffers) value.destroy();
        for (const value of textures) value.destroy();
    }
}
