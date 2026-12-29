// A long immediate constant buffer is bound as data: its rows travel in the shader's WGSL, and the backend makes one
// buffer of them.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsWebgpuFormat } from "@carbonenginejs/resources/formats/webgpu";
import { CjsCarbonEffectFormat } from "@carbonenginejs/resources/formats/carbonEffect";
import { CARBON_BACKEND_IMMEDIATE_CONSTANTS_SYMBOL, readImmediateConstants, writeImmediateConstants } from "@carbonenginejs/resources/format";
import { clientResources } from "../../../../support/clientResources.js";

const FILTER = "res:/graphics/effect.dx11/managed/space/system/reflection/reflectionfilteractivision128.sm_depth";
const BLUR = "res:/graphics/effect.dx11/managed/space/postprocess/bokeh.sm_depth";
const resources = await clientResources();
const skip = resources.skip ?? false;

/** The bits of the immediate constant buffer in an effect's first pass, as its bytecode holds them. */
function sourceWords(bytes, stageType)
{
    const { techniques } = CjsCarbonEffectFormat.readDescription(CjsCarbonEffectFormat.read(bytes, { emit: "raw" }), 0);
    const program = CjsWebgpuFormat.buildShaderIr(techniques[0].passes[0].stageInputs[stageType].sourceProgram.bytes);
    return program.immediateConstantBuffer.flatMap(row => row.map(value => value.uint32));
}

test("the rows read back from the WGSL bit for bit, negative zero and a NaN's payload included", () =>
{
    const words = Uint32Array.of(0x3f800000, 0x80000000, 0x7fc00123, 0xffffffff, 0, 1, 2, 0x7f800000);
    const source = `fn main() {}\n${writeImmediateConstants(words)}\n`;
    assert.deepEqual(readImmediateConstants(source), words);
    assert.equal(readImmediateConstants("fn main() {}\n"), null);
});

test("the reflection filter's 2,524 rows are one read-only storage buffer, translated and read from its package", { skip }, async () =>
{
    const bytes = await resources.Read(FILTER), expected = sourceWords(bytes, 2);
    assert.equal(expected.length, 2524 * 4);

    const built = CjsWebgpuFormat.buildEffect(bytes, { source: FILTER });
    for (const shaders of [ built.wgsl.shaders, CjsWebgpuFormat.read(built.bytes).shaders ])
    {
        const { code } = shaders[0];
        assert.match(code, /@group\(0\) @binding\(\d+\) var<storage, read> cjsImmediateConstants: array<vec4<f32>>;/u);
        assert.doesNotMatch(code, /const icb|icbRow/u);
        assert.deepEqual(Array.from(readImmediateConstants(code)), expected);
    }

    const bound = built.wgsl.layouts[0].bindGroups[0].bindings.filter(binding => binding.generatedSymbol === CARBON_BACKEND_IMMEDIATE_CONSTANTS_SYMBOL);
    assert.deepEqual(bound.map(({ resourceKind, registerIndex, buffer }) => [ resourceKind, registerIndex, buffer ]),
        [ [ "sampled-resource", 128, { type: "read-only-storage", hasDynamicOffset: false, minBindingSize: 16 } ] ]);
});

test("a short table stays a constant array, and adds no binding", { skip }, async () =>
{
    const built = CjsWebgpuFormat.buildEffect(await resources.Read(BLUR), { source: BLUR });
    const { code } = built.wgsl.shaders.find(shader => shader.code.includes("const icb"));
    assert.match(code, /const icb = array<vec4<f32>, (39|40|36)>\(/u);
    assert.doesNotMatch(code, /cjsImmediateConstants/u);
});
