import assert from "node:assert/strict";
import test from "node:test";
import { Tr2RenderContextALWebgl2, Tr2ShaderALWebgl2 } from "../../../npm/dist/trinityal/webgl2/index.js";
import { ALResult, Tr2BufferDescriptionAL, Tr2ShaderAL } from "../../../npm/dist/trinityal/index.js";
import { g_statistics } from "../../../npm/dist/blue/index.js";
import { PixelFormat, ShaderType, Topology, Tr2CpuUsage, Tr2GpuUsage } from "../../../npm/dist/trinityal/consts/index.js";
import { writeGlslBackendBlock } from "@carbonenginejs/resources/format";
import { FakeWebgl2 } from "./fakeWebgl2.js";

// Tr2MemoryCounterAL.cpp:8: the texture total, as a frame's capture gives it.
const textureMemory = g_statistics.Find("Trinity/AL/gpuMemoryEst/textures");
const textureBytes = () =>
{
    g_statistics.Update();
    return textureMemory.value;
};

/**
 * A fake device with exact snapshots of integer subimage uploads and unpack
 * state. Unpack state starts at WebGL's defaults, where every AL upload leaves it.
 */
function device(t)
{
    const { gl, calls } = FakeWebgl2();
    const state = new Map([
        [ gl.MAX_TEXTURE_SIZE, 16384 ], [ gl.UNPACK_ALIGNMENT, 4 ], [ gl.UNPACK_ROW_LENGTH, 0 ],
        [ gl.UNPACK_SKIP_ROWS, 0 ], [ gl.UNPACK_SKIP_PIXELS, 0 ],
        [ gl.UNPACK_FLIP_Y_WEBGL, false ], [ gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false ],
        [ gl.PIXEL_UNPACK_BUFFER_BINDING, null ]
    ]);
    const parameter = gl.getParameter, bind = gl.bindBuffer, store = gl.pixelStorei, bindTexture = gl.bindTexture;
    const reads = [];
    gl.getParameter = name => { reads.push(name); return state.has(name) ? state.get(name) : parameter(name); };
    let bound2D = null;
    gl.bindTexture = (target, texture) => { if (target === gl.TEXTURE_2D) bound2D = texture; bindTexture(target, texture); };
    gl.bindBuffer = (target, value) =>
    {
        if (target === gl.PIXEL_UNPACK_BUFFER) state.set(gl.PIXEL_UNPACK_BUFFER_BINDING, value);
        bind(target, value);
    };
    gl.pixelStorei = (name, value) => { state.set(name, value); store(name, value); };
    const uploads = [];
    gl.texSubImage2D = (target, level, x, y, width, height, format, type, words, offset = 0) =>
    {
        assert.equal(target, gl.TEXTURE_2D);
        assert.equal(level, 0);
        assert.equal(format, gl.RGBA_INTEGER);
        assert.equal(type, gl.UNSIGNED_INT);
        assert.ok(words instanceof Uint32Array);
        assert.equal(state.get(gl.UNPACK_ROW_LENGTH), 0);
        assert.equal(state.get(gl.UNPACK_SKIP_ROWS), 0);
        assert.equal(state.get(gl.UNPACK_SKIP_PIXELS), 0);
        assert.equal(state.get(gl.PIXEL_UNPACK_BUFFER_BINDING), null);
        uploads.push({ texture: bound2D, x, y, width, height,
            words: words.slice(offset, offset + width * height * 4) });
    };
    const context = new Tr2RenderContextALWebgl2({ gl });
    assert.equal(context.CreateDevice({ mode: { width: 8, height: 8 } }), ALResult.S_OK);
    t.after(() => context.Destroy());
    return { gl, calls, context, state, uploads, reads };
}

/** Existing typed-buffer source contract; data is deliberately passed with raw float bit patterns. */
function buffer(t, context, words, format = PixelFormat.PIXEL_FORMAT_R32_UINT, cpu = Tr2CpuUsage.WRITE)
{
    const count = format === PixelFormat.PIXEL_FORMAT_R32G32B32A32_FLOAT ? words.length / 4 : words.length;
    const description = Tr2BufferDescriptionAL.create__Format(format, count, Tr2GpuUsage.SHADER_RESOURCE, cpu);
    const value = context.CreateBuffer(description, words);
    assert.ok(value);
    t.after(() => value.Destroy());
    return value;
}

/** A wire-layout fixture uses non-default source registers; the sampler's own register is unrelated. */
function program(t, context, options = {})
{
    const binding = {
        kind: "structuredTexture", registerIndex: 2, name: "packedLights", format: "RGBA32UI", width: 4,
        cjsSemantic: "packedLocalLights", lightIndexRegister: 5, lightDataRegister: 9,
        lightProfileRegister: 10, dataTexelBase: 6, ...options
    };
    const block = { bytes: writeGlslBackendBlock({ stages: { pixel: { bindings: [ binding ],
        stageOutputs: [ { register: 0, name: "SV_Target0", width: 4, semanticName: "SV_Target", semanticIndex: 0 } ] } } }) };
    const stages = [];
    for (const [ type, source, signature ] of [
        [ ShaderType.VERTEX_SHADER, "#version 300 es\nvoid main(){gl_Position=vec4(0.0);}", { registers: [] } ],
        [ ShaderType.PIXEL_SHADER, "#version 300 es\nprecision highp float; uniform highp usampler2D packedLights; out vec4 SV_Target0; void main(){SV_Target0=vec4(texelFetch(packedLights,ivec2(0),0));}",
            { backendBlock: block, registers: [ { registerType: 32, registerIndex: 5 }, { registerType: 32, registerIndex: 9 } ] } ]
    ])
    {
        const implementation = new Tr2ShaderALWebgl2();
        assert.equal(implementation.Create(type, source, signature, "packed-light fixture", context), ALResult.S_OK);
        const shader = Tr2ShaderAL.create__Shader(implementation);
        stages.push(shader);
        t.after(() => shader.Destroy());
    }
    const value = context.CreateShaderProgram(stages);
    assert.ok(value);
    t.after(() => value.Destroy());
    return value;
}

/** Binds both original source registers through the selected program. */
function bindPair(context, linked, indices, data)
{
    assert.equal(context.SetShaderProgram(linked), ALResult.S_OK);
    assert.equal(context.SetSrv__BufferAL(ShaderType.PIXEL_SHADER, 5, indices), ALResult.S_OK);
    assert.equal(context.SetSrv__BufferAL(ShaderType.PIXEL_SHADER, 9, data), ALResult.S_OK);
    assert.equal(context._resourceBindings.Commit(), ALResult.S_OK);
    return context._resourceBindings.GetUnits()[0].packedLocalLights;
}

/** Reconstructs a small wire fixture's uploaded texels, including row boundaries and zero padding. */
function pixels(uploads, view)
{
    const result = new Uint32Array(view.width * view.height * 4);
    for (const upload of uploads)
        for (let row = 0; row < upload.height; ++row)
            result.set(upload.words.subarray(row * upload.width * 4, (row + 1) * upload.width * 4),
                ((upload.y + row) * view.width + upload.x) * 4);
    return result;
}

test("packed views resolve both registers, preserve raw words and padding, and share across binding batches", t =>
{
    const { gl, calls, context, state, uploads, reads } = device(t);
    const indexWords = new Uint32Array([ 0, 3, 5, 7, 0xffffffff, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61 ]);
    const dataWords = new Uint32Array([ 0x7fc12345, 0xffc54321, 0x80000000, 0x3f800000, 1, 2, 3, 4,
        5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26 ]);
    const indices = buffer(t, context, indexWords), data = buffer(t, context, dataWords);
    const linked = program(t, context);
    const view = bindPair(context, linked, indices, data);
    assert.equal(bindPair(context, linked, indices, data), view);
    assert.equal(view.indexWords.buffer, indices.TrinityALImpl_GetObject().GetCpuBytes().buffer, "no combined CPU copy");
    assert.equal(view.dataWords.buffer, data.TrinityALImpl_GetObject().GetCpuBytes().buffer);
    assert.equal(view.tail.byteLength, 16);
    const before = new Map(state);
    reads.length = 0;
    assert.equal(view.index._GetPackedShaderResourceTexture(view), view.texture);
    assert.deepEqual(reads, [], "no GL state is read back: getParameter waits for the GPU process");
    assert.deepEqual(state, before, "unpack state stays at the defaults");
    const expected = new Uint32Array(view.width * view.height * 4);
    expected.set(indexWords);
    expected.set(dataWords, view.dataTexelBase * 4);
    assert.deepEqual(pixels(uploads, view), expected, "indices, NaN payloads, signed zero and padding are exact");
    assert.equal(calls.filter(call => call[0] === "texStorage2D" && call[3] === gl.RGBA32UI).length, 1);
    const count = uploads.length;
    context.SetTopology(Topology.TOP_TRIANGLES);
    assert.equal(context.DrawPrimitive(0, 1), ALResult.S_OK);
    assert.equal(bindPair(context, linked, indices, data), view);
    assert.equal(context.DrawPrimitive(0, 1), ALResult.S_OK);
    assert.equal(uploads.length, count, "rebound and unchanged buffer pairs do not upload again");
    assert.ok(calls.some(call => call[0] === "bindTexture" && call[2] === view.texture));
    assert.equal(context.ResetResourceBindings(), ALResult.S_OK);
});

test("successful writes, range unmaps and copies invalidate only the affected source span", t =>
{
    const { context, uploads } = device(t);
    const indices = buffer(t, context, new Uint32Array(32));
    const data = buffer(t, context, new Uint32Array(16), PixelFormat.PIXEL_FORMAT_R32G32B32A32_FLOAT);
    const view = bindPair(context, program(t, context, { dataTexelBase: 8 }), indices, data);
    view.index._GetPackedShaderResourceTexture(view);
    uploads.length = 0;
    assert.equal(data.UpdateBuffer(4, 4, new Uint32Array([ 0x7fc98765 ]), context), ALResult.S_OK);
    view.index._GetPackedShaderResourceTexture(view);
    assert.equal(uploads.length, 1);
    assert.deepEqual([ uploads[0].x, uploads[0].y, uploads[0].width, uploads[0].height ], [ 0, 2, 1, 1 ]);
    assert.equal(uploads[0].words[1], 0x7fc98765);
    uploads.length = 0;
    const mapped = indices.MapForWriting(context);
    mapped.data[68] = 47;
    indices.UnmapForWriting__WrittenRange(68, 1, context);
    view.index._GetPackedShaderResourceTexture(view);
    assert.deepEqual([ uploads[0].x, uploads[0].y, uploads[0].width, uploads[0].height ], [ 0, 1, 1, 1 ]);
    assert.equal(uploads[0].words[1], 47);
    uploads.length = 0;
    assert.equal(context.CopySubBuffer(indices, 0, data, 4, 4), ALResult.S_OK);
    view.index._GetPackedShaderResourceTexture(view);
    assert.equal(uploads.length, 1);
    assert.equal(uploads[0].words[0], 0x7fc98765);
    uploads.length = 0;
    assert.equal(context.CopySubBuffer(indices, 129, data, 0, 4), ALResult.E_INVALIDARG);
    view.index._GetPackedShaderResourceTexture(view);
    assert.equal(uploads.length, 0, "a rejected copy does not dirty the view");
    indices.UnmapForWriting(context);
    view.index._GetPackedShaderResourceTexture(view);
    assert.equal(uploads.length, 1);
    assert.deepEqual([ uploads[0].width, uploads[0].height ], [ 4, 2 ], "whole-map writes upload whole source rows");
});

test("a direct batch retains the source pair and its counted texture until reset", t =>
{
    const { calls, context } = device(t);
    const indices = buffer(t, context, new Uint32Array(8)), data = buffer(t, context, new Uint32Array(8));
    const linked = program(t, context, { dataTexelBase: 2 });
    const before = textureBytes();
    const view = bindPair(context, linked, indices, data);
    const texture = view.texture;
    assert.equal(textureBytes() - before, view.width * view.height * 16);
    indices.Destroy();
    data.Destroy();
    assert.equal(view.index._GetPackedShaderResourceTexture(view), texture);
    assert.equal(context.ResetResourceBindings(), ALResult.S_OK);
    assert.equal(view.texture, null);
    assert.equal(view.indexWords, null);
    assert.equal(view.dataWords, null);
    assert.equal(textureBytes(), before);
    assert.equal(calls.filter(call => call[0] === "deleteTexture" && call[1] === texture).length, 1);
});

test("source recreation preserves the committed pair until the next batch", t =>
{
    const { context } = device(t);
    const indices = buffer(t, context, new Uint32Array(8)), data = buffer(t, context, new Uint32Array(8));
    const linked = program(t, context, { dataTexelBase: 4 });
    const old = bindPair(context, linked, indices, data);
    const previousTexture = old.texture;
    assert.equal(indices.Create(Tr2BufferDescriptionAL.create__Format(PixelFormat.PIXEL_FORMAT_R32_UINT, 12,
        Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.WRITE), new Uint32Array(12), context), ALResult.S_OK);
    assert.equal(old.texture, previousTexture, "the committed batch retains the old source");
    const current = bindPair(context, linked, indices, data);
    assert.notEqual(current, old);
    assert.notEqual(current.texture, previousTexture);
    assert.equal(old.texture, null);
    assert.ok(current.texture);
    assert.equal(data.TrinityALImpl_GetObject()._packedViews.length, 1);
});

test("invalid layouts refuse a packed view, and absent, incomplete or unrepresentable pairs commit an empty unit", t =>
{
    const { context, state, gl } = device(t);
    const indices = buffer(t, context, new Uint32Array(20)), data = buffer(t, context, new Uint32Array(4));
    const indexImpl = indices.TrinityALImpl_GetObject(), dataImpl = data.TrinityALImpl_GetObject();
    assert.equal(indexImpl._GetPackedShaderResource(dataImpl, 4, 4), null, "index bytes may not overlap the data base");
    assert.equal(indexImpl._GetPackedShaderResource(dataImpl, 3, 8), null, "the emitted bit addressing needs a power of two");
    state.set(gl.MAX_TEXTURE_SIZE, 4);
    assert.equal(indexImpl._GetPackedShaderResource(dataImpl, 4, 16), null, "height must fit the device");
    state.set(gl.MAX_TEXTURE_SIZE, 16384);
    const linked = program(t, context);
    assert.equal(bindPair(context, linked, null, null), null);
    assert.equal(context._resourceBindings.GetUnits()[0].resource, null);
    assert.equal(context.SetSrv__BufferAL(ShaderType.PIXEL_SHADER, 5, indices), ALResult.S_OK);
    // dx11 binds a null SRV for a slot without a valid resource (Tr2ResourceBindingsDx11.cpp:321-341).
    assert.equal(context._resourceBindings.Commit(), ALResult.S_OK, "an incomplete pair commits");
    assert.equal(context._resourceBindings.GetUnits()[0].resource, null);
    assert.equal(context._resourceBindings.GetUnits()[0].packedLocalLights, null);
    const overlapping = program(t, context, { dataTexelBase: 1 });
    assert.equal(bindPair(context, overlapping, indices, data), null, "an unrepresentable pair commits");
    assert.equal(context._resourceBindings.GetUnits()[0].resource, null);
    assert.equal(context.ResetResourceBindings(), ALResult.S_OK);
});

/** The texture a draw's calls left bound to TEXTURE_2D in one unit, or undefined where the draw did not bind it. */
function unitTexture(gl, calls, unit)
{
    const active = calls.findLastIndex(call => call[0] === "activeTexture" && call[1] === gl.TEXTURE0 + unit);
    if (active === -1) return undefined;
    return calls.slice(active + 1).findLast(call => call[0] === "bindTexture" && call[1] === gl.TEXTURE_2D)?.[2];
}

/**
 * Asserts a texture is a complete 1x1 RGBA32UI texture nothing uploads to; WebGL
 * initialises texture storage to zero, so every read is (0,0,0,0).
 */
function assertZeroTexture(gl, calls, uploads, texture)
{
    const created = calls.findIndex(call => call[0] === "createTexture" && call[1] === texture);
    assert.notEqual(created, -1);
    const setup = calls.slice(created + 1, created + 5);
    assert.deepEqual(setup[0], [ "bindTexture", gl.TEXTURE_2D, texture ]);
    assert.deepEqual(setup[1], [ "texStorage2D", gl.TEXTURE_2D, 1, gl.RGBA32UI, 1, 1 ], "one level of 1x1 RGBA32UI");
    assert.deepEqual(setup[2], [ "texParameteri", gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST ]);
    assert.deepEqual(setup[3], [ "texParameteri", gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST ]);
    assert.equal(uploads.filter(upload => upload.texture === texture).length, 0, "the zero-initialised storage is never written");
}

test("a draw after an incomplete pair binds the texture of zeros in the packed unit, not the previous draw's", t =>
{
    const { gl, calls, context, uploads } = device(t);
    const indices = buffer(t, context, new Uint32Array(8)), data = buffer(t, context, new Uint32Array(8));
    const linked = program(t, context, { dataTexelBase: 2 });
    context.SetTopology(Topology.TOP_TRIANGLES);
    const view = bindPair(context, linked, indices, data);
    const unit = context._resourceBindings.GetUnits()[0].unit;
    let start = calls.length;
    assert.equal(context.DrawPrimitive(0, 1), ALResult.S_OK);
    assert.ok(view.texture);
    assert.equal(unitTexture(gl, calls.slice(start), unit), view.texture, "a complete pair binds its texture");

    assert.equal(context.SetSrv__BufferAL(ShaderType.PIXEL_SHADER, 5, indices), ALResult.S_OK);
    start = calls.length;
    assert.equal(context.DrawPrimitive(0, 1), ALResult.S_OK);
    const zero = unitTexture(gl, calls.slice(start), unit);
    assert.ok(zero, "an incomplete pair binds a texture");
    assert.notEqual(zero, view.texture);
    assertZeroTexture(gl, calls, uploads, zero);
});

test("a draw with no light buffers binds one texture of zeros, which Destroy deletes", t =>
{
    const { gl, calls, context, uploads } = device(t);
    const linked = program(t, context);
    context.SetTopology(Topology.TOP_TRIANGLES);
    assert.equal(bindPair(context, linked, null, null), null, "no light buffers commit an empty unit");
    const unit = context._resourceBindings.GetUnits()[0].unit;
    let start = calls.length;
    assert.equal(context.DrawPrimitive(0, 1), ALResult.S_OK, "the draw happens");
    const zero = unitTexture(gl, calls.slice(start), unit);
    assert.ok(zero);
    assertZeroTexture(gl, calls, uploads, zero);

    start = calls.length;
    assert.equal(context.DrawPrimitive(0, 1), ALResult.S_OK);
    assert.equal(unitTexture(gl, calls.slice(start), unit), zero, "a later empty unit binds the same texture");
    assert.equal(calls.slice(start).filter(call => call[0] === "createTexture").length, 0, "the second draw creates no texture");

    context.Destroy();
    assert.equal(calls.filter(call => call[0] === "deleteTexture" && call[1] === zero).length, 1, "Destroy deletes it");
});

test("native-capacity data base uploads only actual compact source ranges without a combined CPU image", t =>
{
    const { context, uploads } = device(t);
    const indices = buffer(t, context, new Uint32Array([ 3, 3, 0, 0, 0 ]));
    const data = buffer(t, context, new Uint32Array(36));
    const view = indices.TrinityALImpl_GetObject()._GetPackedShaderResource(data.TrinityALImpl_GetObject(), 2048, 2097152);
    assert.ok(view);
    assert.equal(view.height, 1025);
    view.index._GetPackedShaderResourceTexture(view);
    assert.equal(uploads.reduce((sum, upload) => sum + upload.words.byteLength, 0), 32 + 144);
    assert.equal(view.indexWords.byteLength, 20);
    assert.equal(view.dataWords.byteLength, 144);
});

test("direct WebGL2 packed-light bindings resolve both source registers at the draw", t =>
{
    const { context, uploads } = device(t);
    const indices = buffer(t, context, new Uint32Array(16).fill(7));
    const data = buffer(t, context, new Uint32Array(16).fill(13), PixelFormat.PIXEL_FORMAT_R32G32B32A32_FLOAT);
    const linked = program(t, context);
    context.SetTopology(Topology.TOP_TRIANGLES);
    context.SetShaderProgram(linked);

    assert.equal(context.SetSrv__BufferAL(ShaderType.PIXEL_SHADER, 5, indices), ALResult.S_OK);
    // An incomplete pair commits an empty unit, as dx11 binds a null SRV
    // (Tr2ResourceBindingsDx11.cpp:321-341), and the draw happens.
    assert.equal(context._resourceBindings.Commit(), ALResult.S_OK, "an incomplete source pair commits");
    const draws = context.GetDrawCount();
    assert.equal(context.DrawPrimitive(0, 1), ALResult.S_OK, "the draw happens");
    assert.equal(context.GetDrawCount(), draws + 1);
    // The committed batch ends at the next setter (Tr2ResourceBindingsDx11.cpp:104-115), so both sources are set again.
    assert.equal(context.SetSrv__BufferAL(ShaderType.PIXEL_SHADER, 5, indices), ALResult.S_OK);
    assert.equal(context.SetSrv__BufferAL(ShaderType.PIXEL_SHADER, 9, data), ALResult.S_OK);
    assert.equal(context.DrawPrimitive(0, 1), ALResult.S_OK);
    assert.ok(uploads.some(upload => upload.words.includes(7)));
    assert.ok(uploads.some(upload => upload.words.includes(13)));
    const count = uploads.length;
    assert.equal(context.DrawPrimitive(0, 1), ALResult.S_OK);
    assert.equal(uploads.length, count, "an unchanged batch does not reupload either source");
});
