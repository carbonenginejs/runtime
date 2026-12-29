import { StubTarget, StubBuffer } from "../../support/stubContext.js";
import assert from "node:assert/strict";
import { test } from "node:test";

import { Tr2RenderContextALWebgl2, Tr2ShaderALWebgl2, Tr2ShaderProgramALWebgl2 } from "../../../npm/dist/trinityal/webgl2/index.js";
import { ALResult, Tr2SamplerStateAL, Tr2ShaderAL, Tr2ShaderProgramAL } from "../../../npm/dist/trinityal/index.js";
import { ShaderType, Tr2ColorSpace } from "../../../npm/dist/trinityal/consts/index.js";
import { writeGlslBackendBlock } from "@carbonenginejs/resources/format";
import { FakeRenderContext, FakeWebgl2 } from "./fakeWebgl2.js";

// Register types as the register map reads them (Tr2RegisterMapAL).
const SAMPLER = 1;
const SRV = 32;
const UAV = 64;

const VERTEX = `#version 300 es
in highp vec4 in_POSITION0;
void main() { gl_Position = in_POSITION0; }
`;

const PIXEL = `#version 300 es
precision highp float;
uniform mediump sampler2D s0;
uniform mediump sampler2D s1;
out vec4 SV_Target0;
void main() { SV_Target0 = texture(s0, vec2(0.0)) + texture(s1, vec2(0.0)); }
`;

/** t0 is sampled through s3; t1 through both s0 and s2. */
const PIXEL_BLOCK = {
    bytes: writeGlslBackendBlock({
        stages: {
            pixel: {
                bindings: [
                    { kind: "resource", registerIndex: 0, name: "s0", dimensionName: "texture2d", pairedSamplerRegisters: [ 3 ] },
                    { kind: "resource", registerIndex: 1, name: "s1", dimensionName: "texture2d", pairedSamplerRegisters: [ 0, 2 ] }
                ]
            }
        }
    })
};

const PIXEL_REGISTERS = [
    { registerType: SRV, registerIndex: 0 },
    { registerType: SRV, registerIndex: 1 },
    { registerType: SAMPLER, registerIndex: 0 },
    { registerType: SAMPLER, registerIndex: 2 },
    { registerType: SAMPLER, registerIndex: 3 }
];

function shader(gl, type, source, signature)
{
    const created = new Tr2ShaderALWebgl2();
    assert.equal(created.Create(type, source, signature, "test", FakeRenderContext(gl)), ALResult.S_OK);
    return Tr2ShaderAL.create__Shader(created);
}

/** A linked program, its stages carrying the given register lists. */
function program(gl, { vertexRegisters = [], pixelRegisters = PIXEL_REGISTERS } = {})
{
    const stages = [
        shader(gl, ShaderType.VERTEX_SHADER, VERTEX, { registers: vertexRegisters }),
        shader(gl, ShaderType.PIXEL_SHADER, PIXEL, { backendBlock: PIXEL_BLOCK, registers: pixelRegisters })
    ];
    // The handle asks its context's factory, as Tr2ShaderProgramAL::Create does.
    const context = {
        ...FakeRenderContext(gl),
        CreateShaderProgram(shaders, count)
        {
            const implementation = new Tr2ShaderProgramALWebgl2();
            return { result: implementation.Create(shaders, count, FakeRenderContext(gl)), implementation };
        }
    };
    const linked = new Tr2ShaderProgramAL();
    assert.equal(linked.Create(stages, stages.length, context), ALResult.S_OK);
    return linked;
}

test("each texture unit gets its register's resource and its paired sampler", () =>
{
    const { gl } = FakeWebgl2();
    const linked = program(gl);
    const context = new Tr2RenderContextALWebgl2({ gl });
    assert.equal(context.SetShaderProgram(linked), ALResult.S_OK);
    const texture = StubTarget();
    const buffer = StubBuffer();
    // Direct bindings copy sampler handles while retaining their implementations.
    const first = new Tr2SamplerStateAL();
    first._sampler = { kind: "sampler s3", IsValid: () => true };
    const second = new Tr2SamplerStateAL();
    second._sampler = { kind: "sampler s0", IsValid: () => true };

    context.SetSrv__TextureAL(ShaderType.PIXEL_SHADER, 0, texture, Tr2ColorSpace.COLOR_SPACE_SRGB);
    context.SetSrv__BufferAL(ShaderType.PIXEL_SHADER, 1, buffer);
    context.SetSampler(ShaderType.PIXEL_SHADER, 3, first);
    context.SetSampler(ShaderType.PIXEL_SHADER, 0, second);

    assert.equal(context._resourceBindings.Commit(), ALResult.S_OK);
    const units = context._resourceBindings.GetUnits();
    assert.equal(units[0].resource.Equals(texture), true);
    assert.equal(units[1].resource.Equals(buffer), true);
    assert.deepEqual(units.map(({ resource, ...unit }) => unit), [
        { unit: 0, colorSpace: Tr2ColorSpace.COLOR_SPACE_SRGB, isBuffer: false, sampler: first.TrinityALImpl_GetObject(), samplerConflict: false,
            rawDepthLinearState: null, isPacked: false, packedLocalLights: null },
        { unit: 1, colorSpace: 0, isBuffer: true, sampler: second.TrinityALImpl_GetObject(), samplerConflict: true,
            rawDepthLinearState: null, isPacked: false, packedLocalLights: null }
    ]);
});

test("an empty slot leaves its unit empty", () =>
{
    const { gl } = FakeWebgl2();
    const linked = program(gl);
    const context = new Tr2RenderContextALWebgl2({ gl });
    assert.equal(context.SetShaderProgram(linked), ALResult.S_OK);
    assert.equal(context._resourceBindings.Commit(), ALResult.S_OK);
    const units = context._resourceBindings.GetUnits();
    assert.ok(units.every(unit => unit.resource === null && unit.sampler === null));
});

test("an unordered-access view is accepted at every stage, as Carbon's SetUav stores it whatever the stage", () =>
{
    // Tr2ResourceBindingsDx11.cpp:249-279; only Commit filters by stage.
    const { gl } = FakeWebgl2();
    const linked = program(gl, { vertexRegisters: [ { registerType: UAV, registerIndex: 0 } ] });
    const context = new Tr2RenderContextALWebgl2({ gl });
    assert.equal(context.SetShaderProgram(linked), ALResult.S_OK);
    assert.equal(context.SetUav__TextureAL(ShaderType.VERTEX_SHADER, 0, null), ALResult.S_OK);
    assert.equal(context.SetUav__BufferAL(ShaderType.VERTEX_SHADER, 0, null), ALResult.S_OK);
    assert.equal(context.SetUav__TextureAL(ShaderType.VERTEX_SHADER, 7, null), ALResult.S_OK, "a register the program does not use");
    assert.equal(context._resourceBindings.Commit(), ALResult.S_OK);
});

test("a texture unordered-access view is kept for the dispatch, and a new batch lets it go", () =>
{
    const { gl } = FakeWebgl2();
    const linked = program(gl, { pixelRegisters: [ ...PIXEL_REGISTERS, { registerType: UAV, registerIndex: 1 } ] });
    const context = new Tr2RenderContextALWebgl2({ gl });
    assert.equal(context.SetShaderProgram(linked), ALResult.S_OK);
    const texture = StubTarget();
    assert.equal(texture.IsValid(), true);
    const retained = texture._texture;
    assert.equal(retained.owners, 1);
    assert.equal(context.SetUav__TextureAL(ShaderType.PIXEL_SHADER, 1, texture, 0), ALResult.S_OK);
    assert.equal(context._resourceBindings.Commit(), ALResult.S_OK);
    assert.equal(retained.owners, 2, "the slot holds the texture RunComputeShader attaches");
    assert.equal(context._resourceBindings.GetUav(ShaderType.PIXEL_SHADER, 1).texture.Equals(texture), true);
    assert.equal(context._resourceBindings.Reset(), ALResult.S_OK);
    assert.equal(retained.owners, 1);
    texture.Destroy();
    assert.equal(retained.owners, 0);
});

test("WebGL2 rejects all direct heap views regardless of the selected register", () =>
{
    const { gl } = FakeWebgl2();
    const context = new Tr2RenderContextALWebgl2({ gl });
    const stage = ShaderType.PIXEL_SHADER;
    const heapRegisters = [ [ "SetSrvHeapView", 0 ], [ "SetUavHeapView", 1 ], [ "SetSamplerHeapView", 0 ] ];
    for (const [ method, registerIndex ] of heapRegisters)
    {
        assert.equal(context[method](stage, registerIndex), ALResult.E_INVALIDCALL, method + " without a program");
    }

    const linked = program(gl, { pixelRegisters: [ ...PIXEL_REGISTERS, { registerType: UAV, registerIndex: 1 } ] });
    assert.equal(context.SetShaderProgram(linked), ALResult.S_OK);
    for (const [ method, registerIndex ] of heapRegisters)
    {
        assert.equal(context[method](stage, registerIndex), ALResult.E_INVALIDCALL, method + " active");
        assert.equal(context[method](stage, 31), ALResult.E_INVALIDCALL, method + " inactive");
    }
    context.ResetResourceBindings();
    linked.Destroy();
});

test("Discard drops the bindings and the program, as the render context's Destroy asks (Tr2ResourceBindingsDx11.cpp:118-131)", () =>
{
    const { gl } = FakeWebgl2();
    const linked = program(gl);
    const context = new Tr2RenderContextALWebgl2({ gl });
    assert.equal(context.SetShaderProgram(linked), ALResult.S_OK);
    context.SetSrv__TextureAL(ShaderType.PIXEL_SHADER, 0, StubTarget(), Tr2ColorSpace.COLOR_SPACE_SRGB);
    const bindings = context._resourceBindings;
    assert.equal(bindings.Commit(), ALResult.S_OK);
    assert.equal(bindings._srvs.filter(slot => slot.type !== 0).length, 1);

    bindings.Discard();
    assert.equal(bindings._program, null);
    assert.ok(bindings._srvs.every(slot => slot.type === 0 && !slot.texture.IsValid()), "every slot empties and lets go");
    assert.equal(bindings._sealed, false, "nothing stays committed");
    assert.equal(bindings.Commit(), ALResult.E_INVALIDCALL, "with no program there is nothing to commit");
});
