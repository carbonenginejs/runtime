import assert from "node:assert/strict";
import test from "node:test";

import { Tr2RenderContextALWebgl2, Tr2ShaderALWebgl2 } from "../../../npm/dist/trinityal/webgl2/index.js";
import { ALResult, Tr2ShaderAL, Tr2SamplerDescription,
    Tr2ConstantUsageAL } from "../../../npm/dist/trinityal/index.js";
import { ShaderType, Topology } from "../../../npm/dist/trinityal/consts/index.js";
import { CARBON_BACKEND_ADDRESS_MODES_SYMBOL } from "@carbonenginejs/resources/format";
import { writeGlslBackendBlock } from "@carbonenginejs/resources/format";
import { FakeWebgl2 } from "./fakeWebgl2.js";

const PIXEL = ShaderType.PIXEL_SHADER;

function device()
{
    const { gl, calls } = FakeWebgl2();
    const context = new Tr2RenderContextALWebgl2({ gl });
    assert.equal(context.CreateDevice({ mode: { width: 32, height: 32 } }), ALResult.S_OK);
    context.SetTopology(Topology.TOP_TRIANGLES);
    return { gl, calls, context };
}

/** Two resources sharing s3, with a generated modes buffer at an arbitrary register. */
function program(context, addressRegister = 5, addressed = true)
{
    const addressName = `cb${addressRegister}`;
    const bindings = [
        { kind: "constantBuffer", registerIndex: 12, name: "cb12", sizeInVec4: 1, style: "array" },
        { kind: "resource", registerIndex: 11, name: "s11", dimensionName: "texture2d", pairedSamplerRegisters: [3] },
        { kind: "resource", registerIndex: 12, name: "s12", dimensionName: "texture2d", pairedSamplerRegisters: [3] }
    ];
    if (addressed) bindings.push({ kind: "constantBuffer", registerIndex: addressRegister, name: addressName,
        sizeInVec4: 13, style: "array", symbol: CARBON_BACKEND_ADDRESS_MODES_SYMBOL });
    const backendBlock = { bytes: writeGlslBackendBlock({ stages: { pixel: { bindings,
        stageOutputs: [{ register: 0, name: "SV_Target0", width: 4, semanticName: "SV_Target", semanticIndex: 0 }] } } }) };
    const sources = [
        [ShaderType.VERTEX_SHADER, "#version 300 es\nvoid main() { gl_Position = vec4(0.0, 0.0, 0.0, 1.0); }"],
        [PIXEL, `#version 300 es
precision highp float;
uniform vec4 cb12[1];
${addressed ? `uniform vec4 ${addressName}[13];` : ""}
uniform sampler2D s11;
uniform sampler2D s12;
layout(location = 0) out vec4 SV_Target0;
void main() { SV_Target0 = cb12[0] + texture(s11, vec2(0.0)) + texture(s12, vec2(0.0))
    ${addressed ? `+ ${addressName}[11] + ${addressName}[12]` : ""}; }`]
    ];
    const shaders = sources.map(([type, source]) =>
    {
        const shader = new Tr2ShaderALWebgl2();
        const registers = type === PIXEL ? [
            { registerType: 1, registerIndex: 3 },
            { registerType: 32, registerIndex: 11 }, { registerType: 32, registerIndex: 12 }
        ] : [];
        assert.equal(shader.Create(type, source, { backendBlock, registers: registers, pipelineInputs: [] }, "addressing", context), ALResult.S_OK);
        return Tr2ShaderAL.create__Shader(shader);
    });
    return context.CreateShaderProgram(shaders);
}

function sampler(context, modes)
{
    return context.CreateSamplerState(Object.assign(new Tr2SamplerDescription(), {
        addressU: modes[0], addressV: modes[1], addressW: modes[2]
    }));
}

function draw(context, linked)
{
    assert.equal(context.SetShaderProgram(linked), ALResult.S_OK);
    assert.equal(context.DrawPrimitive(0, 1), ALResult.S_OK);
}

const uploads = (calls, name) => calls.filter(call => call[0] === "uniform4fv" && call[1].name === name);
const addressBinding = linked => linked.TrinityALImpl_GetObject().GetConstantBuffers()
    .find(binding => binding.symbol === CARBON_BACKEND_ADDRESS_MODES_SYMBOL);

test("resolved shared sampler modes reach each resource row through the serialized identity", () =>
{
    const { gl, calls, context } = device();
    const linked = program(context);
    const state = sampler(context, [4, 2, 5]);
    assert.equal(context.SetShaderProgram(linked), ALResult.S_OK);
    assert.equal(context.SetSampler(PIXEL, 3, state), ALResult.S_OK);
    calls.length = 0;
    draw(context, linked);
    const modes = uploads(calls, "cb5")[0][2];
    assert.deepEqual([...modes.subarray(44)], [4, 2, 5, 0, 4, 2, 5, 0], "both resources take sampler s3");
    assert.ok(modes.subarray(0, 44).every(value => value === 0), "absent resource rows stay zero");
    const native = state.TrinityALImpl_GetObject().GetGpuResource();
    assert.deepEqual([native.parameters.get(gl.TEXTURE_WRAP_S), native.parameters.get(gl.TEXTURE_WRAP_T), native.parameters.get(gl.TEXTURE_WRAP_R)],
        [gl.CLAMP_TO_EDGE, gl.MIRRORED_REPEAT, gl.CLAMP_TO_EDGE]);
    assert.equal(uploads(calls, "cb5").length, 1);
    assert.equal(context._resourceBindings.GetAddressModes(addressBinding(linked)), modes, "upload uses the committed batch's retained array");
    context.Destroy();
    state.Destroy();
    linked.Destroy();
});

test("sampler overrides rebuild rows and unchanged draws skip repeat uploads", () =>
{
    const { calls, context } = device();
    const linked = program(context);
    const original = sampler(context, [4, 1, 3]);
    const overridden = sampler(context, [1, 4, 5]);
    assert.equal(context.SetShaderProgram(linked), ALResult.S_OK);
    const constants = context.CreateConstantBuffer(16, Tr2ConstantUsageAL.ONE_SHOT, new Float32Array([9, 8, 7, 6]));
    context.SetConstants(constants, PIXEL, 12);
    context.SetConstants(constants, PIXEL, 5);
    calls.length = 0;
    assert.equal(context.SetSampler(PIXEL, 3, original), ALResult.S_OK);
    draw(context, linked);
    draw(context, linked);
    assert.equal(context.SetSampler(PIXEL, 3, overridden), ALResult.S_OK);
    draw(context, linked);
    draw(context, linked);
    assert.equal(context.SetSampler(PIXEL, 3, original), ALResult.S_OK);
    draw(context, linked);
    const rows = uploads(calls, "cb5").map(call => [...call[2].subarray(44)]);
    assert.deepEqual(rows, [[4, 1, 3, 0, 4, 1, 3, 0], [1, 4, 5, 0, 1, 4, 5, 0], [4, 1, 3, 0, 4, 1, 3, 0]]);
    assert.equal(uploads(calls, "cb12").length, 5);
    assert.ok(uploads(calls, "cb12").every(call => [...call[2]].join() === "9,8,7,6"), "ordinary high register stays native");
    context.Destroy();
    original.Destroy();
    overridden.Destroy();
    constants.Destroy();
    linked.Destroy();
});

test("missing samplers clear modes, programs retain separate uniform state, and no helper uploads nothing", () =>
{
    const { calls, context } = device();
    const first = program(context, 5);
    const second = program(context, 9);
    const plain = program(context, 5, false);
    const state = sampler(context, [4, 5, 4]);
    calls.length = 0;
    assert.equal(context.SetShaderProgram(first), ALResult.S_OK);
    assert.equal(context.SetSampler(PIXEL, 3, state), ALResult.S_OK);
    draw(context, first);
    draw(context, second);
    draw(context, first);
    assert.equal(uploads(calls, "cb5").length, 2, "selecting another program discards the prior batch");
    assert.equal(uploads(calls, "cb9").length, 1);
    assert.ok(uploads(calls, "cb5").at(-1)[2].every(value => value === 0));
    assert.ok(uploads(calls, "cb9")[0][2].every(value => value === 0));
    calls.length = 0;
    draw(context, plain);
    assert.equal(calls.filter(call => call[0] === "uniform4fv").length, 0);
    assert.equal(addressBinding(plain), undefined);
    context.Destroy();
    state.Destroy();
    first.Destroy();
    second.Destroy();
    plain.Destroy();
});

test("direct WebGL2 samplers update the paired resource rows and clear at reset", () =>
{
    const { calls, context } = device();
    const linked = program(context);
    const authored = sampler(context, [4, 2, 5]);
    context.SetShaderProgram(linked);
    assert.equal(context.SetSampler(PIXEL, 31, authored), ALResult.S_OK);
    assert.equal(context.DrawPrimitive(0, 1), ALResult.S_OK);
    const first = uploads(calls, "cb5").at(-1)[2];
    assert.ok(first.every(value => value === 0), "an unmapped sampler has no effect");

    assert.equal(context.SetSampler(PIXEL, 3, authored), ALResult.S_OK);
    assert.equal(context.DrawPrimitive(0, 1), ALResult.S_OK);
    const modes = uploads(calls, "cb5").at(-1)[2];
    assert.notEqual(modes, first, "the mapped sampler starts a new committed batch");
    assert.deepEqual([...modes.subarray(44)], [4, 2, 5, 0, 4, 2, 5, 0]);
    assert.equal(context.SetSamplerHeapView(PIXEL, 3), ALResult.E_INVALIDCALL);
    assert.equal(context.SetShaderProgram(linked), ALResult.S_OK);
    assert.equal(context.DrawPrimitive(0, 1), ALResult.S_OK);
    assert.equal(uploads(calls, "cb5").length, 2, "the unchanged draw reuses the packed modes");

    assert.equal(context.ResetResourceBindings(), ALResult.S_OK);
    assert.equal(context.DrawPrimitive(0, 1), ALResult.S_OK);
    assert.ok(uploads(calls, "cb5").at(-1)[2].every(value => value === 0));
    context.Destroy();
    authored.Destroy();
    linked.Destroy();
});
