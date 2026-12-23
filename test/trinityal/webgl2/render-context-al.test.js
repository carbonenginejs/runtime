import assert from "node:assert/strict";
import { test } from "node:test";

import {
    Tr2RenderContextALWebgl2,
    Tr2ShaderALWebgl2,
    Tr2ShaderProgramALWebgl2,
    Tr2VertexLayoutALWebgl2
} from "../../../npm/dist/trinityal/webgl2/index.js";
import { Tr2TextureAL, ALResult, Failed, Tr2BitmapDimensions, Tr2BufferDescriptionAL, Tr2ConstantUsageAL, Tr2ShaderAL } from "../../../npm/dist/trinityal/index.js";
import { PixelFormat, RenderState, ShaderType, Topology, Tr2CpuUsage, Tr2GpuUsage } from "../../../npm/dist/trinityal/consts/index.js";
import { writeGlslBackendBlock } from "../../../npm/dist/resource/format/carbonEffect/glslBackendBlock.js";
import { FakeWebgl2 } from "./fakeWebgl2.js";
import { g_statistics } from "../../../npm/dist/blue/index.js";

/** A context with a device and a 64x32 back buffer. */
function device()
{
    const { gl, calls } = FakeWebgl2();
    const context = new Tr2RenderContextALWebgl2({ gl });
    const result = context.CreateDevice({ mode: { width: 64, height: 32 } });
    return { gl, calls, context, result };
}

function texture(context, width, height, gpuUsage, format = PixelFormat.PIXEL_FORMAT_R8G8B8A8_UNORM)
{
    const created = new Tr2TextureAL();
    assert.equal(created.Create__GpuUsage(Tr2BitmapDimensions.create__WidthHeightMipCountFormat(width, height, 1, format), gpuUsage, context), ALResult.S_OK);
    return created;
}

const calledWith = (calls, name) => calls.filter(call => call[0] === name).map(call => call.slice(1));

test("CreateDevice makes the back buffer, sizes the canvas and binds slot zero", () =>
{
    const { gl, context, result } = device();

    assert.equal(result, ALResult.S_OK);
    assert.equal(context.IsValid(), true);
    assert.deepEqual([ gl.canvas.width, gl.canvas.height ], [ 64, 32 ]);
    assert.notEqual(context.GetRenderTarget(0), context.GetDefaultBackBuffer());
    assert.equal(context.GetRenderTarget(0).Equals(context.GetDefaultBackBuffer()), true);
    assert.equal(context.GetBackBufferFormat(), PixelFormat.PIXEL_FORMAT_B8G8R8A8_UNORM);
    assert.deepEqual(context.GetViewport(), { x: 0, y: 0, width: 64, height: 32, minZ: 0, maxZ: 1 });
    assert.deepEqual(context.GetRenderTargetSize(0), { result: ALResult.S_OK, width: 64, height: 32 });

    const { gl: lost } = FakeWebgl2();
    lost.lost = true;
    assert.equal(new Tr2RenderContextALWebgl2({ gl: lost }).CreateDevice(), ALResult.E_FAIL);
});

test("render targets need render-target usage and a slot in range, as dx11's", () =>
{
    const { context } = device();
    const sampled = texture(context, 16, 16, Tr2GpuUsage.SHADER_RESOURCE);
    const target = texture(context, 16, 16, Tr2GpuUsage.RENDER_TARGET);

    assert.equal(context.SetRenderTarget(0, sampled), ALResult.E_INVALIDARG);
    assert.equal(context.SetRenderTarget(8, target), ALResult.E_INVALIDARG);
    assert.equal(context.SetRenderTarget(1, target), ALResult.S_OK);
    assert.equal(context.GetRenderTarget(1).Equals(target), true);
    assert.equal(context.SetDepthStencil(target), ALResult.E_INVALIDARG, "no depth-stencil usage");
});

test("binding slot zero resets the viewport and attaches the target", () =>
{
    const { gl, calls, context } = device();
    const target = texture(context, 16, 8, Tr2GpuUsage.RENDER_TARGET);
    calls.length = 0;

    context.SetRenderTarget(0, target);

    assert.deepEqual(context.GetViewport(), { x: 0, y: 0, width: 16, height: 8, minZ: 0, maxZ: 1 });
    assert.ok(calledWith(calls, "framebufferTexture2D").some(([ , point, , native ]) => point === gl.COLOR_ATTACHMENT0 && native === target.TrinityALImpl_GetObject().GetGpuResource()));
    assert.equal(calledWith(calls, "drawBuffers").length, 0, "replacing the same active slot preserves its draw-buffer selection");
});

test("a depth-stencil of another size is not attached until the target matches, as dx11's", () =>
{
    const { gl, calls, context } = device();
    const depth = texture(context, 16, 16, Tr2GpuUsage.DEPTH_STENCIL, PixelFormat.PIXEL_FORMAT_D32_FLOAT);
    calls.length = 0;

    context.SetDepthStencil(depth);
    assert.equal(calledWith(calls, "framebufferTexture2D").filter(([ , point ]) => point === gl.DEPTH_ATTACHMENT).length, 0, "64x32 back buffer, 16x16 depth");

    context.SetRenderTarget(0, texture(context, 16, 16, Tr2GpuUsage.RENDER_TARGET));
    assert.equal(calledWith(calls, "framebufferTexture2D").filter(([ , point ]) => point === gl.DEPTH_ATTACHMENT).length, 1);
});

test("read-only depth stays attached with writes masked, and shaders sample one copy per span", () =>
{
    const { gl, calls, context } = device();
    const depth = texture(context, 64, 32, Tr2GpuUsage.DEPTH_STENCIL, PixelFormat.PIXEL_FORMAT_D32_FLOAT);
    context.SetRenderTarget(0, texture(context, 64, 32, Tr2GpuUsage.RENDER_TARGET));
    context.SetDepthStencil(depth);
    calls.length = 0;

    context.SetReadOnlyDepth(true);
    assert.equal(calledWith(calls, "framebufferRenderbuffer").length, 0, "the depth is not detached");
    assert.equal(calledWith(calls, "framebufferTexture2D").filter(([ , point ]) => point === gl.DEPTH_ATTACHMENT).length, 0);

    context._depthStencilState.depthWrite = true;
    context._dirty.depthStencil = true;
    context.ApplyDepthStencilState();
    assert.deepEqual(calledWith(calls, "depthMask").at(-1), [ false ]);

    const implementation = depth.TrinityALImpl_GetObject();
    const copy = context._GetDepthCopy(implementation);
    assert.equal(context._GetDepthCopy(implementation), copy);
    assert.equal(calledWith(calls, "blitFramebuffer").length, 1);

    context.SetReadOnlyDepth(false);
    context.ApplyDepthStencilState();
    assert.deepEqual(calledWith(calls, "depthMask").at(-1), [ true ]);

    context.SetReadOnlyDepth(true);
    context._GetDepthCopy(implementation);
    assert.equal(calledWith(calls, "blitFramebuffer").length, 2, "a new span copies again");
    assert.notEqual(context._GetDepthCopy(implementation), implementation.GetShaderResourceTexture(0));
});

test("render-target and depth stacks restore per slot, and an empty pop fails", () =>
{
    const { context } = device();
    const target = texture(context, 16, 16, Tr2GpuUsage.RENDER_TARGET);
    const backBuffer = context.GetDefaultBackBuffer();

    assert.equal(context.PushRenderTarget(0), ALResult.S_OK);
    context.SetRenderTarget(0, target);
    assert.equal(context.PopRenderTarget(0), ALResult.S_OK);
    assert.equal(context.GetRenderTarget(0).Equals(backBuffer), true);
    assert.ok(Failed(context.PopRenderTarget(0)));
    assert.ok(Failed(context.PopDepthStencil()));
    assert.equal(context.PushRenderTarget(8), ALResult.E_INVALIDARG);
});

test("Clear unpacks dx11's ARGB colour and clears depth, opening masks and scissor", () =>
{
    const { gl, calls, context } = device();
    context.SetRenderTarget(0, texture(context, 64, 32, Tr2GpuUsage.RENDER_TARGET));
    context.SetDepthStencil(texture(context, 64, 32, Tr2GpuUsage.DEPTH_STENCIL, PixelFormat.PIXEL_FORMAT_D32_FLOAT));
    calls.length = 0;

    assert.equal(context.Clear({ color: 0x80ff0000, depth: 0 }), ALResult.S_OK);

    const [ [ buffer, slot, colour ] ] = calledWith(calls, "clearBufferfv").filter(([ which ]) => which === gl.COLOR);
    assert.equal(buffer, gl.COLOR);
    assert.equal(slot, 0);
    assert.deepEqual(colour.map(value => Math.round(value * 255)), [ 255, 0, 0, 128 ]);
    assert.deepEqual(calledWith(calls, "clearBufferfv").find(([ which ]) => which === gl.DEPTH), [ gl.DEPTH, 0, [ 0 ] ]);
    assert.ok(calledWith(calls, "disable").some(([ what ]) => what === gl.SCISSOR_TEST));
    assert.ok(calledWith(calls, "depthMask").some(([ write ]) => write === true));
});

test("Present counts frames by fence without publishing the canvas", () =>
{
    const { gl, calls, context } = device();
    calls.length = 0;

    assert.equal(context.GetRecordingFrameNumber(), 1);
    assert.equal(context.Present(), ALResult.S_OK);

    assert.equal(calledWith(calls, "blitFramebuffer").length, 0);
    assert.equal(context.GetRecordingFrameNumber(), 2);
    assert.equal(context.GetRenderedFrameNumber(), 0, "the frame fence has not signalled");

    gl.finish();
    context.Present();
    assert.equal(context.GetRenderedFrameNumber(), 1, "frame 1's fence signalled; frame 2's was put after the finish");
});

test("EndScene publishes after drawing and resize without adding frame fences", () =>
{
    const { gl, calls, context } = device();
    context.Present();
    context.BeginScene();
    calls.length = 0;
    context.Clear({ color: 0xffff0000 });
    assert.equal(context.EndScene(), ALResult.S_OK);
    assert.deepEqual(calledWith(calls, "blitFramebuffer")[0], [ 0, 0, 64, 32, 0, 32, 64, 0, gl.COLOR_BUFFER_BIT, gl.NEAREST ]);
    assert.ok(calls.findIndex(call => call[0] === "clearBufferfv") < calls.findIndex(call => call[0] === "blitFramebuffer"));
    assert.equal(context.GetRecordingFrameNumber(), 2);
    assert.equal(calledWith(calls, "fenceSync").length, 0);

    context.Present();
    context.SetPresentParameters(0, { mode: { width: 96, height: 48 } });
    context.BeginScene();
    calls.length = 0;
    context.Clear({ color: 0xff00ff00 });
    context.EndScene();
    assert.deepEqual(calledWith(calls, "blitFramebuffer")[0], [ 0, 0, 96, 48, 0, 48, 96, 0, gl.COLOR_BUFFER_BIT, gl.NEAREST ]);
    assert.equal(context.GetRecordingFrameNumber(), 3);
    assert.equal(calledWith(calls, "fenceSync").length, 0);

    gl.lost = true;
    calls.length = 0;
    assert.equal(context.EndScene(), ALResult.E_FAIL);
    assert.equal(context.Present(), ALResult.E_FAIL);
    assert.equal(calledWith(calls, "blitFramebuffer").length, 0);
    assert.equal(calledWith(calls, "fenceSync").length, 0);
});

// ---------------------------------------------------------------- drawing

const VERTEX = `#version 300 es
in highp vec4 in_POSITION0;
uniform vec4 cb1[1];
uniform vec3 ssyf;
void main() { gl_Position = in_POSITION0 + cb1[0]; }
`;

const PIXEL = `#version 300 es
precision highp float;
out vec4 SV_Target0;
void main() { SV_Target0 = vec4(1.0); }
`;

const BLOCK = {
    bytes: writeGlslBackendBlock({
        stages: {
            vertex: {
                bindings: [ { kind: "constantBuffer", registerIndex: 1, name: "cb1", sizeInVec4: 1, style: "array" } ],
                stageInputs: [ { register: 0, name: "in_POSITION0", semanticName: "POSITION", semanticIndex: 0, componentTypeName: "float32", mask: 15 } ]
            },
            pixel: { bindings: [], stageOutputs: [ { register: 0, name: "SV_Target0", width: 4, semanticName: "SV_Target", semanticIndex: 0 } ] }
        }
    })
};

/** A context ready to draw one triangle list: program, layout, stream and indices. */
function drawable()
{
    const { gl, calls, context } = device();

    const shaders = [ [ ShaderType.VERTEX_SHADER, VERTEX ], [ ShaderType.PIXEL_SHADER, PIXEL ] ].map(([ type, source ]) =>
    {
        const shader = new Tr2ShaderALWebgl2();
        assert.equal(shader.Create(type, source, { backendBlock: BLOCK, registers: [], pipelineInputs: [ { usage: 0, usageIndex: 0, registerIndex: 0 } ] }, "test", context), ALResult.S_OK);
        return Tr2ShaderAL.create__Shader(shader);
    });
    const program = context.CreateShaderProgram(shaders);
    const layout = context.CreateVertexLayout({ items: [ { usage: 0, usageIndex: 0, type: "FLOAT32_3", offset: 0, stream: 0, instanceStepRate: 0 } ] });
    const vertices = context.CreateBuffer(Tr2BufferDescriptionAL.create__Stride(12, 4, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.NONE), new Float32Array(12));
    const indices = context.CreateBuffer(Tr2BufferDescriptionAL.create__Stride(2, 6, Tr2GpuUsage.INDEX_BUFFER, Tr2CpuUsage.NONE), new Uint16Array(6));

    context.SetShaderProgram(program);
    context.SetVertexLayout(layout);
    context.SetStreamSource(0, vertices, 0, 12);
    context.SetIndices__Stride(indices, 2);
    context.SetTopology(Topology.TOP_TRIANGLES);

    return { gl, calls, context, program, vertices, indices };
}

test("an indexed draw binds the program, points the attribute and draws elements", () =>
{
    const { gl, calls, context, program, vertices, indices } = drawable();
    calls.length = 0;

    assert.equal(context.DrawIndexedPrimitive(4, 3, 1), ALResult.S_OK);

    assert.deepEqual(calledWith(calls, "useProgram"), [ [ program.TrinityALImpl_GetObject().GetGpuResource() ] ]);
    assert.ok(calledWith(calls, "bindBuffer").some(([ target, buffer ]) => target === gl.ARRAY_BUFFER && buffer === vertices.TrinityALImpl_GetObject().GetGpuResource()));
    assert.deepEqual(calledWith(calls, "vertexAttribPointer"), [ [ 0, 3, gl.FLOAT, false, 12, 0 ] ]);
    assert.ok(calledWith(calls, "bindBuffer").some(([ target, buffer ]) => target === gl.ELEMENT_ARRAY_BUFFER && buffer === indices.TrinityALImpl_GetObject().GetGpuResource()));
    assert.deepEqual(calledWith(calls, "drawElementsInstanced"), [ [ gl.TRIANGLES, 3, gl.UNSIGNED_SHORT, 6, 1 ] ], "one triangle from index 3");
    assert.equal(context.GetDrawCount(), 1);
});

test("each draw counts primitives, vertices and draw calls as its dx11 method counts", () =>
{
    const { context } = drawable();
    const [ primitives, vertices, draws ] = [ "primitiveCount", "vertexCount", "sceneDrawcallCount" ].map(name => g_statistics.Find(`Trinity/AL/${name}`));
    g_statistics.Update();

    // A strip of two triangles is four vertices (Tr2RenderContextDx11.cpp:907-928).
    context.SetTopology(Topology.TOP_TRIANGLE_STRIP);
    context.DrawPrimitive(0, 2);
    context.DrawIndexedPrimitive(4, 0, 2);

    // The instanced draws count a third of their vertices as primitives, in whole numbers (:1000-1002, :1022-1024).
    context.SetTopology(Topology.TOP_TRIANGLES);
    context.DrawInstanced(7, 2);
    context.DrawIndexedInstanced(3, 1);

    g_statistics.Update();
    assert.deepEqual([ primitives.value, vertices.value, draws.value ], [ 2 + 2 + 4 + 1, 4 + 4 + 14 + 3, 4 ]);
});

test("vertex pointers and missing constants follow linked scalar types, including float-lowered bone indices", () =>
{
    const { gl, calls, context } = drawable();
    const inputs = [
        { register: 0, name: "in_BLENDINDICES0", semanticName: "BLENDINDICES", semanticIndex: 0, componentTypeName: "uint32", mask: 15 },
        { register: 1, name: "in_TEXCOORD0", semanticName: "TEXCOORD", semanticIndex: 0, componentTypeName: "int32", mask: 15 },
        { register: 2, name: "in_TEXCOORD1", semanticName: "TEXCOORD", semanticIndex: 1, componentTypeName: "uint32", mask: 15 }
    ];
    const pipelineInputs = [
        { usage: 6, usageIndex: 0, registerIndex: 0, type: 2 },
        { usage: 5, usageIndex: 0, registerIndex: 1, type: 1 },
        { usage: 5, usageIndex: 1, registerIndex: 2, type: 2 }
    ];
    const source = `#version 300 es
in highp vec4 in_BLENDINDICES0;
in highp ivec4 in_TEXCOORD0;
in highp uvec4 in_TEXCOORD1;
void main() { gl_Position = vec4(ivec4(in_BLENDINDICES0) * ivec4(3) + in_TEXCOORD0 + ivec4(in_TEXCOORD1)); }`;
    const backendBlock = { bytes: writeGlslBackendBlock({ stages: { vertex: { stageInputs: inputs },
        pixel: { stageOutputs: [ { register: 0, name: "SV_Target0", width: 4, semanticName: "SV_Target", semanticIndex: 0 } ] } } }) };
    const shaders = [ [ ShaderType.VERTEX_SHADER, source ], [ ShaderType.PIXEL_SHADER, PIXEL ] ].map(([ type, code ]) =>
    {
        const shader = new Tr2ShaderALWebgl2();
        assert.equal(shader.Create(type, code, { backendBlock, registers: [], pipelineInputs }, "input conversion", context), ALResult.S_OK);
        return Tr2ShaderAL.create__Shader(shader);
    });
    const program = context.CreateShaderProgram(shaders);
    const items = [
        { usage: 6, usageIndex: 0, type: "UInt16", elementCount: 4, offset: 0 },
        { usage: 5, usageIndex: 0, type: "Int16", elementCount: 4, offset: 8 },
        { usage: 5, usageIndex: 1, type: "UInt16", elementCount: 4, offset: 16 }
    ];
    const layout = context.CreateVertexLayout(items);
    const vertices = context.CreateBuffer(Tr2BufferDescriptionAL.create__Stride(24, 3, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.NONE), new Uint16Array(36));
    context.SetShaderProgram(program);
    context.SetVertexLayout(layout);
    context.SetStreamSource(0, vertices, 0, 24);
    calls.length = 0;
    assert.equal(context.DrawIndexedInstanced(3, 1), ALResult.S_OK);
    assert.deepEqual(calledWith(calls, "vertexAttribPointer"), [ [ 0, 4, gl.UNSIGNED_SHORT, false, 24, 0 ] ]);
    assert.deepEqual(calledWith(calls, "vertexAttribIPointer"), [ [ 1, 4, gl.SHORT, 24, 8 ], [ 2, 4, gl.UNSIGNED_SHORT, 24, 16 ] ]);
    assert.deepEqual(calledWith(calls, "enableVertexAttribArray"), [ [ 0 ], [ 1 ], [ 2 ] ]);

    // None of the three inputs has a declaration match now; their constants still use physical types.
    context.SetVertexLayout(context.CreateVertexLayout([ { usage: 0, usageIndex: 0, type: "FLOAT32_3", offset: 0 } ]));
    calls.length = 0;
    assert.equal(context.DrawIndexedInstanced(3, 1), ALResult.S_OK);
    assert.deepEqual(calledWith(calls, "vertexAttrib4f"), [ [ 0, 0, 0, 0, 0 ] ]);
    assert.deepEqual(calledWith(calls, "vertexAttribI4i"), [ [ 1, 0, 0, 0, 0 ] ]);
    assert.deepEqual(calledWith(calls, "vertexAttribI4ui"), [ [ 2, 0, 0, 0, 0 ] ]);
    assert.equal(calledWith(calls, "getActiveAttrib").length, 0, "physical reflection was resolved at link, never at draw");
});

test("MRT draws select sparse fragment locations without releasing targets, and clear restores its slot", () =>
{
    const { gl, calls, context, program: colour0 } = drawable();
    const target1 = texture(context, 64, 32, Tr2GpuUsage.RENDER_TARGET);
    const target2 = texture(context, 64, 32, Tr2GpuUsage.RENDER_TARGET);
    const depth = texture(context, 64, 32, Tr2GpuUsage.DEPTH_STENCIL, PixelFormat.PIXEL_FORMAT_D32_FLOAT);
    context.SetRenderTarget(1, target1);
    context.SetRenderTarget(2, target2);
    context.SetDepthStencil(depth);

    const programs = [];
    for (const locations of [ [ 0, 2 ], [ 2 ], [] ])
    {
        const outputs = locations.map(location => ({ register: location, name: `SV_Target${location}`, width: 4, semanticName: "SV_Target", semanticIndex: location }));
        const source = `#version 300 es\nprecision highp float;\n${locations.map(location => `layout(location = ${location}) out vec4 SV_Target${location};`).join("\n")}\nvoid main() { ${locations.map(location => `SV_Target${location} = vec4(1.0);`).join(" ")} }`;
        const backendBlock = { bytes: writeGlslBackendBlock({ stages: {
            vertex: { stageInputs: [ { register: 0, name: "in_POSITION0", semanticName: "POSITION", semanticIndex: 0, componentTypeName: "float32", mask: 15 } ] },
            pixel: { stageOutputs: outputs }
        } }) };
        const shaders = [ [ ShaderType.VERTEX_SHADER, VERTEX ], [ ShaderType.PIXEL_SHADER, source ] ].map(([ type, code ]) =>
        {
            const shader = new Tr2ShaderALWebgl2();
            assert.equal(shader.Create(type, code, { backendBlock, registers: [], pipelineInputs: [ { usage: 0, usageIndex: 0, registerIndex: 0 } ] }, "MRT fixture", context), ALResult.S_OK);
            return Tr2ShaderAL.create__Shader(shader);
        });
        programs.push(context.CreateShaderProgram(shaders));
    }

    calls.length = 0;
    const expected = [
        [ gl.COLOR_ATTACHMENT0, gl.NONE, gl.NONE ],
        [ gl.COLOR_ATTACHMENT0, gl.NONE, gl.COLOR_ATTACHMENT0 + 2 ],
        [ gl.NONE, gl.NONE, gl.COLOR_ATTACHMENT0 + 2 ],
        [ gl.NONE, gl.NONE, gl.NONE ]
    ];
    for (const [ index, program ] of [ colour0, ...programs ].entries())
    {
        context.SetShaderProgram(program);
        assert.equal(context.DrawIndexedPrimitive(4, 0, 1), ALResult.S_OK);
        assert.deepEqual(calledWith(calls, "drawBuffers").at(-1), [ expected[index] ]);
        assert.equal(context.GetRenderTarget(1).Equals(target1), true);
        assert.equal(context.GetRenderTarget(2).Equals(target2), true);
    }
    assert.equal(calledWith(calls, "framebufferTexture2D").length, 0, "program changes keep colour attachments");
    assert.equal(context.GetDepthStencil().Equals(depth), true);

    context.Clear({ clearColor: true, slot: 1, color: 0 });
    assert.deepEqual(calledWith(calls, "drawBuffers").at(-1), [ [ gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT0 + 1, gl.COLOR_ATTACHMENT0 + 2 ] ]);
    assert.equal(calledWith(calls, "clearBufferfv").at(-1)[1], 1);
    context.DrawIndexedPrimitive(4, 0, 1);
    assert.deepEqual(calledWith(calls, "drawBuffers").at(-1), [ [ gl.NONE, gl.NONE, gl.NONE ] ]);
    const selections = calledWith(calls, "drawBuffers").length;
    context.DrawIndexedPrimitive(4, 0, 1);
    assert.equal(calledWith(calls, "drawBuffers").length, selections, "unchanged draws reuse selection storage");

    context.SetRenderTarget(2, null);
    context.SetShaderProgram(programs[0]);
    context.DrawIndexedPrimitive(4, 0, 1);
    assert.deepEqual(calledWith(calls, "drawBuffers").at(-1), [ [ gl.COLOR_ATTACHMENT0, gl.NONE, gl.NONE ] ]);
});

test("shared geometry binds distinct vertex and index allocations with unchanged byte offsets", () =>
{
    const { gl, calls, context } = drawable();
    const bytes = new Uint8Array(60);
    new Uint16Array(bytes.buffer, 48).set([ 0, 1, 2, 0, 2, 3 ]);
    const shared = context.CreateBuffer(Tr2BufferDescriptionAL.create__Stride(4, 15,
        Tr2GpuUsage.VERTEX_BUFFER | Tr2GpuUsage.INDEX_BUFFER, Tr2CpuUsage.NONE), bytes);
    context.SetStreamSource(0, shared, 0, 12);
    context.SetIndices__Stride(shared, 2);
    calls.length = 0;

    assert.equal(context.DrawIndexedPrimitive(4, 24, 1), ALResult.S_OK);
    const vertex = calledWith(calls, "bindBuffer").find(([ target ]) => target === gl.ARRAY_BUFFER)[1];
    const index = calledWith(calls, "bindBuffer").find(([ target ]) => target === gl.ELEMENT_ARRAY_BUFFER)[1];
    assert.notEqual(vertex, index);
    assert.deepEqual(vertex.bytes, bytes);
    assert.deepEqual(index.bytes, bytes);
    assert.deepEqual(calledWith(calls, "drawElementsInstanced"), [ [ gl.TRIANGLES, 3, gl.UNSIGNED_SHORT, 48, 1 ] ]);
    shared.Destroy();
});

test("CopySubBuffer keeps all usage combinations, CPU bytes and shader views consistent", () =>
{
    const { gl, calls, context } = device();
    const usages = [ Tr2GpuUsage.VERTEX_BUFFER, Tr2GpuUsage.INDEX_BUFFER, Tr2GpuUsage.VERTEX_BUFFER | Tr2GpuUsage.INDEX_BUFFER ];
    for (const sourceUsage of usages)
    {
        for (const destinationUsage of usages)
        {
            const sourceBytes = new Uint8Array([ 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15 ]);
            const source = context.CreateBuffer(Tr2BufferDescriptionAL.create__Stride(4, 4, sourceUsage, Tr2CpuUsage.NONE), sourceBytes);
            calls.length = 0;
            const destination = context.CreateBuffer(Tr2BufferDescriptionAL.create__Stride(4, 4,
                destinationUsage | Tr2GpuUsage.SHADER_RESOURCE, Tr2CpuUsage.WRITE | Tr2CpuUsage.READ), null);
            const allocations = calledWith(calls, "createBuffer").map(([ buffer ]) => buffer);
            const impl = destination.TrinityALImpl_GetObject();
            impl.GetShaderResourceTexture();

            assert.equal(context.CopySubBuffer(destination, 4, source, 8, 4), ALResult.S_OK);
            const expected = new Uint8Array(16);
            expected.set([ 8, 9, 10, 11 ], 4);
            assert.deepEqual(impl.GetCpuBytes(), expected);
            for (const allocation of allocations) assert.deepEqual(allocation.bytes, expected);
            impl.GetShaderResourceTexture();
            assert.equal(calledWith(calls, "texImage2D").length, 2);

            assert.equal(context.CopySubBuffer(destination, 12, destination, 4, 4), ALResult.S_OK);
            expected.set([ 8, 9, 10, 11 ], 12);
            for (const allocation of allocations) assert.deepEqual(allocation.bytes, expected);
            assert.deepEqual(impl.GetCpuBytes(), expected);
            assert.equal(context.CopySubBuffer(destination, 14, source, 0, 4), ALResult.E_INVALIDARG);
            assert.equal(context.CopySubBuffer(destination, 5, destination, 4, 4), ALResult.E_INVALIDARG);
            assert.equal(gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING), null);
            source.Destroy();
            destination.Destroy();
        }
    }
});

test("the base vertex moves the stream offset, which WebGL2 draws have no argument for", () =>
{
    const { calls, context } = drawable();
    calls.length = 0;

    context.DrawIndexedInstanced(3, 1, 0, 2, 0);
    assert.deepEqual(calledWith(calls, "vertexAttribPointer")[0].slice(-1), [ 24 ], "two 12-byte vertices in");
});

test("every target is drawn top-down: the clip flip uniform is set", () =>
{
    const { calls, context } = drawable();
    calls.length = 0;

    context.DrawPrimitive(0, 1);
    assert.deepEqual(calledWith(calls, "uniform3f").map(([ location, ...value ]) => [ location.name, ...value ]), [ [ "ssyf", 0, 0, -1 ] ]);
});

test("a ONE_SHOT constant buffer is copied when bound, so refilling it later changes nothing", () =>
{
    const { calls, context } = drawable();
    const constants = context.CreateConstantBuffer(16, Tr2ConstantUsageAL.ONE_SHOT, new Float32Array([ 1, 2, 3, 4 ]));

    assert.equal(context.SetConstants(constants, ShaderType.VERTEX_SHADER, 1), ALResult.S_OK);
    constants.TrinityALImpl_GetObject().GetMirror().set(new Uint8Array(new Float32Array([ 9, 9, 9, 9 ]).buffer));
    calls.length = 0;

    context.DrawPrimitive(0, 1);
    const [ [ location, values ] ] = calledWith(calls, "uniform4fv");
    assert.equal(location.name, "cb1");
    assert.deepEqual([ ...values ], [ 1, 2, 3, 4 ]);
    assert.equal(context.SetConstants(constants, ShaderType.VERTEX_SHADER, 16), ALResult.E_INVALIDARG, "past dx11's 16 registers");
});

// ---------------------------------------------------------------- render states

/** A setup as `Tr2RenderStateSetup` presents its authored pairs. */
const setup = pairs => ({ authoredStates: pairs });

test("render states reach GL at the draw: blend, depth and cull", () =>
{
    const { gl, calls, context } = drawable();
    context.SetRenderStates(setup([
        [ RenderState.RS_ALPHABLENDENABLE, 1 ], [ RenderState.RS_SRCBLEND, 5 ], [ RenderState.RS_DESTBLEND, 6 ],
        [ RenderState.RS_ZWRITEENABLE, 0 ], [ RenderState.RS_CULLMODE, 3 ]
    ]));
    calls.length = 0;

    context.DrawPrimitive(0, 1);

    assert.deepEqual(calledWith(calls, "blendFuncSeparate"), [ [ gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA ] ]);
    assert.deepEqual(calledWith(calls, "depthMask"), [ [ false ] ]);
    assert.deepEqual(calledWith(calls, "cullFace"), [ [ gl.BACK ] ], "D3DCULL_CCW culls dx11's back faces");
    assert.deepEqual(calledWith(calls, "frontFace"), [ [ gl.CCW ] ], "dx11's clockwise front, mirrored by the top-down storage");

    calls.length = 0;
    context.DrawPrimitive(0, 1);
    assert.equal(calledWith(calls, "blendFuncSeparate").length, 0, "unchanged states are not set again");
});

test("CULLMODE_CW culls dx11's front faces and NONE disables culling", () =>
{
    // dx11: CW 2 is D3D11_CULL_FRONT with FrontCounterClockwise = FALSE
    // (Tr2RenderContextDx11.cpp:1818-1825). Targets are stored top-down through
    // the clip flip, which mirrors winding, so dx11's clockwise front is GL's CCW.
    for (const [ value, enabled, face ] of [ [ 2, true, "FRONT" ], [ 3, true, "BACK" ], [ 1, false, null ] ])
    {
        const { gl, calls, context } = drawable();
        context.SetRenderStates(setup([ [ RenderState.RS_CULLMODE, value ] ]));
        calls.length = 0;

        context.DrawPrimitive(0, 1);

        assert.deepEqual(calledWith(calls, "frontFace"), [ [ gl.CCW ] ]);
        assert.deepEqual(calledWith(calls, enabled ? "enable" : "disable").filter(([ cap ]) => cap === gl.CULL_FACE), [ [ gl.CULL_FACE ] ]);
        assert.deepEqual(calledWith(calls, "cullFace"), face ? [ [ gl[face] ] ] : []);
    }
});

test("the state manager's inverted cull and depth tables are applied to the pairs", () =>
{
    const { gl, calls, context } = drawable();
    context.SetRenderStates(setup([ [ RenderState.RS_CULLMODE, 3 ], [ RenderState.RS_ZFUNC, 4 ] ]), { invertedCullMode: true, invertedDepthTest: true });
    calls.length = 0;

    context.DrawPrimitive(0, 1);
    assert.deepEqual(calledWith(calls, "cullFace"), [ [ gl.FRONT ] ]);
    assert.deepEqual(calledWith(calls, "depthFunc"), [ [ gl.GEQUAL ] ], "LESSEQUAL inverts to GREATEREQUAL");
});

test("CE-48: without separate alpha, dx11 remaps a blend-factor source to SRC1_ALPHA", () =>
{
    const { gl, context } = drawable();
    context.SetRenderStates(setup([ [ RenderState.RS_ALPHABLENDENABLE, 1 ], [ RenderState.RS_SRCBLEND, 14 ], [ RenderState.RS_DESTBLEND, 1 ] ]));

    assert.equal(context.DrawPrimitive(0, 1), ALResult.E_FAIL, "SRC1_ALPHA needs WEBGL_blend_func_extended, which this device lacks");

    gl.extensions = { WEBGL_blend_func_extended: { SRC1_ALPHA_WEBGL: 0x8589 } };
    const { calls } = { calls: gl.calls };
    calls.length = 0;
    assert.equal(context.DrawPrimitive(0, 1), ALResult.S_OK);
    assert.deepEqual(calledWith(calls, "blendFuncSeparate"), [ [ gl.CONSTANT_COLOR, gl.ZERO, 0x8589, gl.ZERO ] ]);
});

test("wireframe cannot be rasterized, so the draw is refused", () =>
{
    const { context } = drawable();
    context.SetRenderStates(setup([ [ RenderState.RS_FILLMODE, 3 ] ]), { wireframe: true });

    assert.equal(context.DrawPrimitive(0, 1), ALResult.E_FAIL);
});

test("raw depth filtering switches off again for color and uploads only changed state", () =>
{
    const { gl, calls, context } = device();
    const depth = texture(context, 8, 8, Tr2GpuUsage.SHADER_RESOURCE | Tr2GpuUsage.DEPTH_STENCIL, PixelFormat.PIXEL_FORMAT_D32_FLOAT);
    const color = texture(context, 8, 8, Tr2GpuUsage.SHADER_RESOURCE | Tr2GpuUsage.RENDER_TARGET);
    const point = { name: "point" }, authored = { name: "authored" };
    const state = { location: { name: "cjsRawDepthLinear_s0" }, current: false };
    const unit = { unit: 0, resource: depth, colorSpace: 0, isBuffer: false, samplerConflict: false,
        rawDepthLinearState: state, sampler: { GetRawDepthLinearResource: () => point, GetGpuResource: () => authored } };
    const resources = { GetUnits: () => [unit] };
    context._ApplyTextureUnits(resources);
    context._ApplyTextureUnits(resources);
    unit.resource = color;
    context._ApplyTextureUnits(resources);
    context._ApplyTextureUnits(resources);

    assert.deepEqual(calledWith(calls, "uniform1i").filter(call => call[0] === "cjsRawDepthLinear_s0"),
        [["cjsRawDepthLinear_s0", 1], ["cjsRawDepthLinear_s0", 0]]);
    assert.deepEqual(calledWith(calls, "bindSampler").slice(-4), [[0, point], [0, point], [0, authored], [0, authored]]);
});

test("a depth texture under a filtering sampler binds the nearest one, colour keeps the authored", () =>
{
    const { calls, context } = device();
    const depth = texture(context, 8, 8, Tr2GpuUsage.SHADER_RESOURCE | Tr2GpuUsage.DEPTH_STENCIL, PixelFormat.PIXEL_FORMAT_D32_FLOAT);
    const color = texture(context, 8, 8, Tr2GpuUsage.SHADER_RESOURCE | Tr2GpuUsage.RENDER_TARGET);
    const nearest = { name: "nearest" }, authored = { name: "authored" };
    const filtering = { GetDepthNearestResource: () => nearest, GetGpuResource: () => authored };
    const point = { GetDepthNearestResource: () => null, GetGpuResource: () => authored };
    const unit = { unit: 0, resource: depth, colorSpace: 0, isBuffer: false, samplerConflict: false, sampler: filtering };
    const resources = { GetUnits: () => [unit] };

    context._ApplyTextureUnits(resources);
    unit.resource = color;
    context._ApplyTextureUnits(resources);
    unit.resource = depth;
    unit.sampler = point;
    context._ApplyTextureUnits(resources);

    assert.deepEqual(calledWith(calls, "bindSampler").slice(-3), [[0, nearest], [0, authored], [0, authored]]);
});

test("an absent ShadowMapAtlas binds no texture under its comparison sampler, which WebGL2 accepts", () =>
{
    // Measured in Chrome (ANGLE, WebGL2), 2026-12-23: a sampler2DShadow unit with no texture and a
    // COMPARE_REF_TO_TEXTURE sampler draws without error and reads 0, as dx11's null view; a 1x1 RGBA8
    // stand-in under the same sampler is refused with INVALID_OPERATION, so no colour dummy goes there.
    const { gl, calls, context } = device();
    const compare = { name: "ShadowMapAtlasSampler" };
    const unit = { unit: 3, resource: null, colorSpace: 0, isBuffer: false, samplerConflict: false, sampler: { GetGpuResource: () => compare } };
    calls.length = 0;

    context._ApplyTextureUnits({ GetUnits: () => [unit] });

    assert.deepEqual(calledWith(calls, "bindTexture"), [[gl.TEXTURE_2D, null], [gl.TEXTURE_2D_ARRAY, null], [gl.TEXTURE_CUBE_MAP, null], [gl.TEXTURE_3D, null]]);
    assert.deepEqual(calledWith(calls, "bindSampler"), [[3, compare]]);
});
