import assert from "node:assert/strict";
import { test } from "node:test";

import { Tr2RenderContextALWebgl2, Tr2ShaderALWebgl2 } from "../../../npm/dist/trinityal/webgl2/index.js";
import { Tr2TextureAL, Tr2BufferAL, ALResult, Tr2BitmapDimensions, Tr2BufferDescriptionAL, Tr2ShaderAL } from "../../../npm/dist/trinityal/index.js";
import { PixelFormat, ShaderType, TextureType, Tr2CpuUsage, Tr2GpuUsage } from "../../../npm/dist/trinityal/consts/index.js";
import { BlueClasses } from "../../../npm/dist/blue/index.js";
import { writeGlslBackendBlock } from "@carbonenginejs/resources/format";
import { FakeWebgl2 } from "./fakeWebgl2.js";

// ClearUav casts its resource through the class registry, which the library starts.
BlueClasses.initialize();

// WebGL2 has no compute: a map-style compute stage runs as a fragment pass, and RunComputeShader draws it once per
// UAV layer into the UAV textures as render targets.

/** A context with a device and a 64x32 back buffer. */
function device()
{
    const { gl, calls } = FakeWebgl2();
    const context = new Tr2RenderContextALWebgl2({ gl });
    assert.equal(context.CreateDevice({ mode: { width: 64, height: 32 } }), ALResult.S_OK);
    return { gl, calls, context };
}

/** A 3D UAV texture of the given size. */
function volume(context, width, height, depth)
{
    const created = new Tr2TextureAL();
    const dimensions = Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_3D, PixelFormat.PIXEL_FORMAT_R16G16B16A16_FLOAT, width, height, depth, 1, 1);
    assert.equal(created.Create__GpuUsage(dimensions, Tr2GpuUsage.UNORDERED_ACCESS | Tr2GpuUsage.SHADER_RESOURCE, context), ALResult.S_OK);
    return created;
}

/**
 * A compute-only program as the WebGL2 translator lowers it: one UAV output at location 0, the dispatch origin, and
 * optionally the per-layer target uniform and a read-back of the same UAV.
 */
function computeProgram(context, { threadGroup, targetLayer = false, readBack = false, dispatchSize = false })
{
    const bindings = [
        { kind: "dispatchUniform", name: "cjsDispatchOrigin" },
        { kind: "uavTexture", registerIndex: 0, name: "cjsUav0", slice: null, location: 0, returnTypes: null }
    ];
    if (targetLayer) bindings.push({ kind: "targetLayerUniform", name: "cjsTargetLayer" });
    if (dispatchSize) bindings.push({ kind: "dispatchSizeUniform", name: "cjsDispatchSize" });
    if (readBack) bindings.push({ kind: "uavRead", registerIndex: 0, name: "cjsUavRead0", samplerType: "sampler3D", dimensionName: "texture3d" });
    const source = [
        "#version 300 es",
        "precision highp float;",
        "layout(location = 0) out highp vec4 cjsUav0;",
        "uniform ivec3 cjsDispatchOrigin;",
        targetLayer ? "uniform int cjsTargetLayer;" : "",
        dispatchSize ? "uniform ivec3 cjsDispatchSize;" : "",
        readBack ? "uniform highp sampler3D cjsUavRead0;" : "",
        "void main() { cjsUav0 = vec4(1.0); }"
    ].join("\n");
    const backendBlock = { bytes: writeGlslBackendBlock({ stages: { compute: {
        bindings,
        stageInputs: [],
        computeFragment: {
            threadGroup,
            dispatchOriginUniform: "cjsDispatchOrigin",
            uavOutputs: [ { register: 0, slice: null, location: 0, glslName: "cjsUav0" } ]
        }
    } } }) };
    const shader = new Tr2ShaderALWebgl2();
    const signature = { backendBlock, registers: [ { registerType: 64, registerIndex: 0 } ], pipelineInputs: [] };
    assert.equal(shader.Create(ShaderType.COMPUTE_SHADER, source, signature, "compute fixture", context), ALResult.S_OK);
    return context.CreateShaderProgram([ Tr2ShaderAL.create__Shader(shader) ]);
}

const calledWith = (calls, name) => calls.filter(call => call[0] === name).map(call => call.slice(1));

test("a UAV texture is created as a render target, which the dispatch draws into", () =>
{
    const { context } = device();
    const uav = volume(context, 8, 4, 3);
    assert.ok((uav.GetGpuUsage() & Tr2GpuUsage.RENDER_TARGET) !== 0);
});

test("a dispatch draws one layer per thread-z, at the thread's origin, over the threads clipped to the UAV", () =>
{
    const { gl, calls, context } = device();
    const uav = volume(context, 8, 4, 3);
    const program = computeProgram(context, { threadGroup: [ 4, 4, 4 ] });
    context.SetShaderProgram(program);
    assert.equal(context.SetUav__TextureAL(ShaderType.COMPUTE_SHADER, 0, uav), ALResult.S_OK);
    calls.length = 0;

    // Two groups of 4 along x cover the 8 columns; one group of 4 along y and z, clipped to 4 rows and 3 layers.
    assert.equal(context.RunComputeShader(2, 1, 1), ALResult.S_OK);

    assert.equal(calledWith(calls, "drawArrays").length, 3);
    assert.deepEqual(calledWith(calls, "uniform3i").map(([ , x, y, z ]) => [ x, y, z ]), [ [ 0, 0, 0 ], [ 0, 0, 1 ], [ 0, 0, 2 ] ]);
    const native = uav.TrinityALImpl_GetObject().GetGpuResource();
    const layers = calledWith(calls, "framebufferTextureLayer").filter(([ , point, texture ]) => point === gl.COLOR_ATTACHMENT0 && texture === native);
    assert.deepEqual(layers.map(([ , , , , layer ]) => layer), [ 0, 1, 2 ]);
    assert.ok(calledWith(calls, "viewport").some(([ x, y, width, height ]) => x === 0 && y === 0 && width === 8 && height === 4));
    assert.ok(calledWith(calls, "disable").some(([ cap ]) => cap === gl.BLEND));

    // The caller's target, depth and viewport come back.
    assert.equal(context.GetRenderTarget(0).Equals(context.GetDefaultBackBuffer()), true);
    assert.deepEqual(context.GetViewport(), { x: 0, y: 0, width: 64, height: 32, minZ: 0, maxZ: 1 });
});

test("a stage whose stores offset the thread id draws over the whole UAV and is told the dispatch size", () =>
{
    const { calls, context } = device();
    const uav = volume(context, 16, 8, 2);
    // EveChildCloud2's GenerateLightmap: 1x8x8 groups, a band of 3 slices stored from lightmapDirtyOffset on.
    const program = computeProgram(context, { threadGroup: [ 1, 8, 8 ], dispatchSize: true });
    context.SetShaderProgram(program);
    context.SetUav__TextureAL(ShaderType.COMPUTE_SHADER, 0, uav);
    calls.length = 0;

    assert.equal(context.RunComputeShader(3, 1, 1), ALResult.S_OK);

    assert.ok(calledWith(calls, "viewport").some(([ x, y, width, height ]) => x === 0 && y === 0 && width === 16 && height === 8));
    const sizes = calledWith(calls, "uniform3i").filter(([ location ]) => location.name === "cjsDispatchSize");
    assert.equal(sizes.length, 2, "one per layer");
    assert.ok(sizes.every(([ , x, y, z ]) => x === 3 && y === 8 && z === 8));
});

test("a store one layer per loop iteration draws every layer of its UAV with that layer as the target", () =>
{
    const { calls, context } = device();
    const uav = volume(context, 8, 4, 5);
    const program = computeProgram(context, { threadGroup: [ 8, 8, 1 ], targetLayer: true });
    context.SetShaderProgram(program);
    context.SetUav__TextureAL(ShaderType.COMPUTE_SHADER, 0, uav);
    calls.length = 0;

    assert.equal(context.RunComputeShader(1, 1, 1), ALResult.S_OK);

    assert.equal(calledWith(calls, "drawArrays").length, 5);
    assert.deepEqual(calledWith(calls, "uniform1i").filter(([ name ]) => name === "cjsTargetLayer").map(([ , layer ]) => layer), [ 0, 1, 2, 3, 4 ]);
    assert.ok(calledWith(calls, "uniform3i").every(([ , x, y, z ]) => x === 0 && y === 0 && z === 0), "every draw runs the column's one thread");
});

test("a UAV the stage reads back is copied layer by layer before the first draw, and read through the copy", () =>
{
    const { gl, calls, context } = device();
    const uav = volume(context, 8, 4, 2);
    const program = computeProgram(context, { threadGroup: [ 8, 8, 1 ], targetLayer: true, readBack: true });
    context.SetShaderProgram(program);
    context.SetUav__TextureAL(ShaderType.COMPUTE_SHADER, 0, uav);
    calls.length = 0;

    assert.equal(context.RunComputeShader(1, 1, 1), ALResult.S_OK);

    const blits = calls.flatMap((call, index) => call[0] === "blitFramebuffer" ? [ index ] : []);
    assert.equal(blits.length, 2, "one blit per layer");
    assert.ok(blits.at(-1) < calls.findIndex(call => call[0] === "drawArrays"), "copied before drawing");
    const copy = uav.TrinityALImpl_GetObject().GetUavReadCopy();
    assert.notEqual(copy, null);
    const afterCopy = calls.slice(blits.at(-1));
    assert.equal(calledWith(afterCopy, "bindTexture").filter(([ target, texture ]) => target === gl.TEXTURE_3D && texture === copy).length, 2,
        "each draw binds the copy");
});

test("ClearUav clears every layer of a UAV texture to the value, and refuses a buffer", () =>
{
    const { gl, calls, context } = device();
    const uav = volume(context, 8, 4, 3);
    calls.length = 0;

    assert.equal(context.ClearUav(uav, [ 0, 0, 0, 1 ], true), ALResult.S_OK);
    const clears = calledWith(calls, "clearBufferfv").filter(([ buffer ]) => buffer === gl.COLOR);
    assert.equal(clears.length, 3);
    assert.ok(clears.every(([ , , value ]) => Array.from(value).join() === "0,0,0,1"));

    const buffer = new Tr2BufferAL();
    buffer.Create(Tr2BufferDescriptionAL.create__Stride(16, 1, Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.NONE), null, context);
    assert.equal(context.ClearUav(buffer, [ 0, 0, 0, 0 ]), ALResult.E_FAIL);
});

test("TAA clears the R32UI cooldown as unsigned and restores the normalized accumulation target", () =>
{
    const { gl, calls, context } = device();
    gl.extensions = { EXT_texture_norm16: { RGBA16_EXT: 0x805b } };
    const target = new Tr2TextureAL();
    const cooldown = new Tr2TextureAL();
    const dims = format => Tr2BitmapDimensions.create__WidthHeightMipCountFormat(64, 32, 1, format);
    const sampled = Tr2GpuUsage.SHADER_RESOURCE;
    assert.equal(target.Create__GpuUsage(dims(PixelFormat.PIXEL_FORMAT_R16G16B16A16_UNORM),
        sampled | Tr2GpuUsage.RENDER_TARGET, context), ALResult.S_OK);
    assert.equal(cooldown.Create__GpuUsage(dims(PixelFormat.PIXEL_FORMAT_R32_UINT),
        sampled | Tr2GpuUsage.UNORDERED_ACCESS, context), ALResult.S_OK);
    assert.equal(calledWith(calls, "texStorage2D").at(-1)[2], gl.R32UI);

    // Tr2PostProcessRenderer.cpp:1486-1516 initializes both histories with Clear and the cooldown with uint zeroes.
    context.SetRenderTarget(0, target);
    calls.length = 0;
    assert.equal(context.Clear({ clearColor: true, color: 0 }), ALResult.S_OK);
    assert.equal(context.ClearUav(cooldown, new Uint32Array(4)), ALResult.S_OK);
    assert.deepEqual(calledWith(calls, "clearBufferuiv"), [ [ gl.COLOR, 0, [ 0, 0, 0, 0 ] ] ]);
    assert.deepEqual(calledWith(calls, "clearBufferfv"), [ [ gl.COLOR, 0, [ 0, 0, 0, 0 ] ] ]);
    assert.ok(context.GetRenderTarget(0).Equals(target));
});

test("integer clears retain the low bits in each lane and respect the bound colour slot", () =>
{
    const { gl, calls, context } = device();
    const words = new Uint32Array([ 0xffffffff, 0x8000, 0x180, 0x107 ]);
    for (const [ format, call, expected ] of [
        [ PixelFormat.PIXEL_FORMAT_R8G8B8A8_UINT, "clearBufferuiv", [ 255, 0, 128, 7 ] ],
        [ PixelFormat.PIXEL_FORMAT_R16G16B16A16_SINT, "clearBufferiv", [ -1, -32768, 384, 263 ] ],
        [ PixelFormat.PIXEL_FORMAT_R32G32_UINT, "clearBufferuiv", [ 0xffffffff, 32768, 384, 263 ] ]
    ])
    {
        const target = new Tr2TextureAL();
        const dims = Tr2BitmapDimensions.create__WidthHeightMipCountFormat(8, 4, 1, format);
        assert.equal(target.Create__GpuUsage(dims, Tr2GpuUsage.UNORDERED_ACCESS, context), ALResult.S_OK);
        calls.length = 0;
        assert.equal(context.ClearUav(target, words), ALResult.S_OK);
        assert.deepEqual(calledWith(calls, call), [ [ gl.COLOR, 0, expected ] ]);
        assert.equal(context.SetRenderTarget(1, target), ALResult.S_OK);
        assert.equal(context.Clear({ slot: 1, clearColor: true, color: 0 }), ALResult.S_OK);
        assert.deepEqual(calledWith(calls, call).at(-1), [ gl.COLOR, 1, [ 0, 0, 0, 0 ] ]);
        assert.equal(calledWith(calls, "clearBufferfv").length, 0);
        context.SetRenderTarget(1, null);
    }
});

test("a non-UAV or a mismatched clear leaves the current attachment untouched", () =>
{
    const { calls, context } = device();
    const floats = volume(context, 8, 4, 3);
    const integers = new Tr2TextureAL();
    const dims = Tr2BitmapDimensions.create__WidthHeightMipCountFormat(8, 4, 1, PixelFormat.PIXEL_FORMAT_R32_UINT);
    assert.equal(integers.Create__GpuUsage(dims, Tr2GpuUsage.UNORDERED_ACCESS, context), ALResult.S_OK);
    const sampled = new Tr2TextureAL();
    assert.equal(sampled.Create__GpuUsage(dims, Tr2GpuUsage.SHADER_RESOURCE, context), ALResult.S_OK);
    calls.length = 0;
    assert.equal(context.ClearUav(sampled, new Uint32Array(4)), ALResult.E_INVALIDARG);
    assert.equal(context.ClearUav(floats, new Uint32Array(4)), ALResult.E_FAIL);
    assert.equal(context.ClearUav(integers, new Float32Array(4), true), ALResult.E_FAIL);
    assert.equal(calls.length, 0);
});
