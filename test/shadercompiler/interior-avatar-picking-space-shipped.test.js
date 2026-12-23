// The Picking pixel stage of the V5 space avatar entries (custom/interior/SkinPicking.fxh, which every entry's Picking
// technique uses) against the shipped res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth
// Picking pixel stage, translated to WGSL by the format reader, on Dawn. The shipped skinned_quadv5.sm_depth Picking
// pixel stage is byte-identical to it.
//
// Both sides draw the same objectId and areaId constants, one draw per pixel, into an rgba32float target (the values
// written) and a bgra8unorm one (the space scene's objectId pick target, PIXEL_FORMAT_B8G8R8A8_UNORM, whose bytes the
// pre-92483097 decode reads). Ours is the skin double's; every entry includes the same stage.
//
// Game files are never committed: the shipped container is read through tools-core's service and the file skips when
// it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { getDevice, releaseDevice } from "./support/dawn.js";
import { compileOurs } from "./support/skinSpaceDawn.js";
import { CjsWebgpuFormat } from "../../npm/dist/resource/formats/webgpu/index.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";
import { clientResources } from "../support/clientResources.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/space/spaceobject/v5/quad/quadv5.sm_depth";
const EFFECT = "/custom/interior/skinnedavatarbrdfsinglepassskin_double.fx";

// One case per pixel of a 64 by 1 target: a bgra8unorm row is then 256 bytes, the copy's row alignment.
const W = 64;

// The (objectId, areaId) pairs: each byte's ends and carries, and the largest pair the encoding holds.
const CASES = [ [ 0, 0 ], [ 1, 0 ], [ 0, 1 ], [ 2, 3 ], [ 254, 0 ], [ 255, 0 ], [ 256, 0 ], [ 0, 254 ], [ 0, 255 ], [ 0, 256 ],
    [ 511, 512 ], [ 4095, 777 ], [ 65533, 0 ], [ 65534, 65534 ], [ 12345, 54321 ], [ 300, 7 ] ];

// A triangle over the whole viewport, with the varyings our stage declares (location 0 a vec2, location 1 a vec4) at
// zero; the shipped stage reads none.
const VERTEX = `struct Out { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32>, @location(1) eye: vec4<f32> };
@vertex fn main(@builtin(vertex_index) i: u32) -> Out
{
    var o: Out;
    o.pos = vec4<f32>(select(-1.0, 3.0, i == 1u), select(-1.0, 3.0, i == 2u), 0.5, 1.0);
    o.uv = vec2<f32>(0.0);
    o.eye = vec4<f32>(0.0);
    return o;
}`;

const resources = await clientResources();
const skip = resources.skip ?? false;

/**
 * The shipped Picking pixel stage's WGSL.
 *
 * @returns {Promise<string>} The stage.
 */
async function shippedPixel()
{
    const bytes = await resources.Read(SHIPPED);
    const built = CjsWebgpuFormat.buildEffect(bytes, { source: SHIPPED, mode: "selected", selection: { techniqueName: "Picking", passIndex: 0, stageNames: [ "vertex", "pixel" ] } });
    return built.wgsl.shaders.find(shader => shader.stageName === "pixel").code;
}

/**
 * Draws every case through one pixel stage into a target of the format, one pixel each, and reads it back.
 *
 * @param {GPUDevice} device The device.
 * @param {string} pixel The pixel WGSL, whose cb0 holds objectId in x and areaId in y.
 * @param {string} format "rgba32float" or "bgra8unorm".
 * @returns {Promise<Float32Array|Uint8Array>} The target's texels.
 */
async function drawCases(device, pixel, format)
{
    const binding = +/@group\(0\)\s*@binding\((\d+)\)\s*var<uniform>\s+cb0\s*:/u.exec(pixel)[1];
    device.pushErrorScope("validation");
    const pipeline = device.createRenderPipeline({
        layout: "auto",
        vertex: { module: device.createShaderModule({ code: VERTEX }), entryPoint: "main" },
        fragment: { module: device.createShaderModule({ code: pixel }), entryPoint: "main", targets: [ { format } ] },
        primitive: { topology: "triangle-list" }
    });
    const target = device.createTexture({ size: [ W, 1 ], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({ colorAttachments: [ { view: target.createView(), loadOp: "clear", storeOp: "store", clearValue: [ 0, 0, 0, 0 ] } ] });
    pass.setPipeline(pipeline);
    CASES.forEach(([ objectId, areaId ], x) =>
    {
        const buffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(buffer, 0, new Float32Array([ objectId, areaId, 0, 0 ]));
        pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [ { binding, resource: { buffer } } ] }));
        pass.setViewport(x, 0, 1, 1, 0, 1);
        pass.draw(3);
    });
    pass.end();
    const texel = format === "rgba32float" ? 16 : 4;
    const read = device.createBuffer({ size: W * texel, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    encoder.copyTextureToBuffer({ texture: target }, { buffer: read, bytesPerRow: W * texel }, [ W, 1 ]);
    device.queue.submit([ encoder.finish() ]);
    const error = await device.popErrorScope();
    assert.equal(error, null, error === null ? "" : error.message);
    await read.mapAsync(GPUMapMode.READ);
    const data = read.getMappedRange().slice(0);
    read.destroy();
    target.destroy();
    return format === "rgba32float" ? new Float32Array(data) : new Uint8Array(data);
}

// Within 1 ULP, not bit for bit: the shipped stage multiplies each byte by 0.0039215689 (fl(1/255)) where ours divides
// by 255.0, and a correctly rounded divide differs from that multiply by 1 ULP for 126 of the 256 byte values. The two
// agree bit for bit only where the backend turns the divide into a reciprocal multiply. Every value is in [0, 1], so a
// float's bits order as the float does and 1 ULP is a difference of 1 in them.
test("our Picking pixel stage writes the shipped space V5 Picking's values, within 1 ULP, for the same constants", { skip }, async () =>
{
    const device = await getDevice();
    const ours = await drawCases(device, compileOurs(EFFECT, readLibraryFile(EFFECT)).get("Picking").pixel, "rgba32float");
    const shipped = await drawCases(device, await shippedPixel(), "rgba32float");
    const oursBits = new Uint32Array(ours.buffer, 0, CASES.length * 4), shippedBits = new Uint32Array(shipped.buffer, 0, CASES.length * 4);
    const apart = [];
    oursBits.forEach((bits, i) => { if (Math.abs(bits - shippedBits[i]) > 1) apart.push([ i, ours[i], shipped[i] ]); });
    assert.deepEqual(apart, [], "values more than 1 ULP apart: [index, ours, shipped]");
});

test("in the space scene's BGRA8 pick target, ours writes the shipped bytes, which decode to the constants drawn", { skip }, async () =>
{
    const device = await getDevice();
    const ours = await drawCases(device, compileOurs(EFFECT, readLibraryFile(EFFECT)).get("Picking").pixel, "bgra8unorm");
    const shipped = await drawCases(device, await shippedPixel(), "bgra8unorm");
    assert.deepEqual(Array.from(ours.subarray(0, CASES.length * 4)), Array.from(shipped.subarray(0, CASES.length * 4)));
    // The pre-92483097 decode (EveSpaceScene.cpp:3508-3521; EvePendingPickingReadback.DecodeResult__ObjectId): bytes in
    // B, G, R, A order, objectId from red and green, areaId from blue and alpha, each less one.
    const decoded = CASES.map((_, x) =>
    {
        const [ b, g, r, a ] = ours.subarray(x * 4, x * 4 + 4);
        return [ ((r << 8) | g) - 1, ((b << 8) | a) - 1 ];
    });
    assert.deepEqual(decoded, CASES);
});
