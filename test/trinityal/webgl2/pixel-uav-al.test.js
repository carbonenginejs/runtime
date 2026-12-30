import assert from "node:assert/strict";
import { test } from "node:test";
import { Tr2RenderContextALWebgl2, Tr2ShaderALWebgl2 } from "../../../npm/dist/trinityal/webgl2/index.js";
import { Tr2TextureAL, ALResult, Tr2BitmapDimensions, Tr2BufferDescriptionAL, Tr2ShaderAL } from "../../../npm/dist/trinityal/index.js";
import { PixelFormat, RenderState, ShaderType, TextureType, Topology, Tr2CpuUsage, Tr2GpuUsage } from "../../../npm/dist/trinityal/consts/index.js";
import { BlueClasses } from "../../../npm/dist/blue/index.js";
import { writeGlslBackendBlock } from "@carbonenginejs/resources/format";
import { FakeWebgl2 } from "./fakeWebgl2.js";

BlueClasses.initialize();

function device()
{
    const { gl, calls } = FakeWebgl2();
    gl.isEnabled = name =>
    {
        assert.equal(name, gl.SCISSOR_TEST);
        return true;
    };
    const context = new Tr2RenderContextALWebgl2({ gl });
    assert.equal(context.CreateDevice({ mode: { width: 64, height: 32 } }), ALResult.S_OK);
    const pixel = {
        stageOutputs: [ { register: 0, name: "SV_Target0", width: 4, semanticName: "SV_Target", semanticIndex: 0 } ],
        bindings: [
            { kind: "uavTexture", name: "cjsUav1", registerIndex: 1, slice: null, location: 1, returnTypes: Array(4).fill("uint") },
            { kind: "uavRead", name: "cjsUavRead1", registerIndex: 1, samplerType: "usampler2D", dimensionName: "texture2d" }
        ]
    };
    const backendBlock = { bytes: writeGlslBackendBlock({ stages: { vertex: { bindings: [], stageInputs: [] }, pixel } }) };
    const vs = "#version 300 es\nvoid main(){gl_Position=vec4(0.0);}";
    const ps = [
        "#version 300 es", "precision highp float;", "layout(location = 0) out vec4 SV_Target0;",
        "layout(location = 1) out uvec4 cjsUav1;", "uniform highp usampler2D cjsUavRead1;",
        "void main(){cjsUav1 = texelFetch(cjsUavRead1,ivec2(gl_FragCoord.xy),0); SV_Target0=vec4(1.0);}"
    ].join("\n");
    const shaders = [ [ ShaderType.VERTEX_SHADER, vs ], [ ShaderType.PIXEL_SHADER, ps ] ].map(([ type, source ]) =>
    {
        const shader = new Tr2ShaderALWebgl2();
        const registers = type === ShaderType.PIXEL_SHADER ? [ { registerType: 64, registerIndex: 1 } ] : [];
        assert.equal(shader.Create(type, source, { backendBlock, registers, pipelineInputs: [] }, "pixel UAV", context), ALResult.S_OK);
        return Tr2ShaderAL.create__Shader(shader);
    });
    const program = context.CreateShaderProgram(shaders);
    context.SetShaderProgram(program);
    context.SetTopology(Topology.TOP_TRIANGLES);
    assert.equal(program.TrinityALImpl_GetObject().GetTextures().length, 1);
    return { context, calls, gl };
}

function setUav(context)
{
    const texture = new Tr2TextureAL();
    const dimensions = Tr2BitmapDimensions.create__AllFields(TextureType.TEX_TYPE_2D, PixelFormat.PIXEL_FORMAT_R32_UINT, 64, 32, 1, 1, 1);
    assert.equal(texture.Create__GpuUsage(dimensions, Tr2GpuUsage.UNORDERED_ACCESS | Tr2GpuUsage.SHADER_RESOURCE, context), ALResult.S_OK);
    assert.equal(context.SetUav__TextureAL(ShaderType.PIXEL_SHADER, 1, texture), ALResult.S_OK);
    return texture.TrinityALImpl_GetObject().GetGpuResource();
}

test("a pixel UAV snapshots before drawing, then restores the caller's targets and state", () =>
{
    const { gl, calls, context } = device();
    const texture = setUav(context);
    context.SetRenderStates({ authoredStates: [ [ RenderState.RS_ALPHABLENDENABLE, 1 ] ] });
    for (let draw = 0; draw < 2; draw++)
    {
        calls.length = 0;
        assert.equal(context.DrawPrimitive(0, 1), ALResult.S_OK);
        const copy = calls.findIndex(c => c[0] === "blitFramebuffer" && c.at(-1) === gl.NEAREST);
        const attach = calls.findIndex(c => c[0] === "framebufferTexture2D" && c[2] === gl.COLOR_ATTACHMENT0 + 1 && c[4] === texture);
        const raster = calls.findIndex(c => c[0] === "drawArraysInstanced");
        const detach = calls.findIndex(c => c[0] === "framebufferTexture2D" && c[2] === gl.COLOR_ATTACHMENT0 + 1 && c[4] === null);
        assert.ok(copy >= 0 && copy < attach && attach < raster && raster < detach);
        assert.ok(calls.slice(0, copy).some(c => c[0] === "disable" && c[1] === gl.SCISSOR_TEST));
        assert.ok(calls.slice(copy, attach).some(c => c[0] === "enable" && c[1] === gl.SCISSOR_TEST));
        const buffers = calls.filter(c => c[0] === "drawBuffers");
        assert.deepEqual(buffers.at(-2)[1], [ gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT0 + 1 ]);
        assert.deepEqual(buffers.at(-1)[1], [ gl.COLOR_ATTACHMENT0 ]);
        assert.ok(calls.slice(attach, raster).some(c => c[0] === "disable" && c[1] === gl.BLEND));
        assert.ok(calls.slice(detach).some(c => c[0] === "enable" && c[1] === gl.BLEND));
        assert.equal(context.GetRenderTarget(0).Equals(context.GetDefaultBackBuffer()), true);
        if (draw) assert.ok(!calls.some(c => c[0] === "texStorage2D"));
    }
});

test("an indexed pixel UAV draw preserves disabled blending", () =>
{
    const { gl, calls, context } = device();
    setUav(context);
    const description = Tr2BufferDescriptionAL.create__Stride(2, 3, Tr2GpuUsage.INDEX_BUFFER, Tr2CpuUsage.NONE);
    context.SetIndices__Stride(context.CreateBuffer(description, new Uint16Array([ 0, 1, 2 ])), 2);
    calls.length = 0;
    assert.equal(context.DrawIndexedPrimitive(0, 0, 1), ALResult.S_OK);
    const copy = calls.findIndex(c => c[0] === "blitFramebuffer");
    const draw = calls.findIndex(c => c[0] === "drawElementsInstanced");
    const restore = calls.findLastIndex(c => c[0] === "drawBuffers");
    assert.ok(copy >= 0 && copy < draw && draw < restore);
    assert.deepEqual(calls[restore][1], [ gl.COLOR_ATTACHMENT0 ]);
    assert.ok(!calls.some(c => c[0] === "enable" && c[1] === gl.BLEND));
});
