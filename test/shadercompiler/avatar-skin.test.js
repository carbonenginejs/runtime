import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compileLibrary } from "../../scripts/shadercompiler/compile-library.mjs";
import { CjsCarbonEffectReader } from "../../src/resource/format/carbonEffect/CjsCarbonEffectReader.js";

const EFFECT = "character/avatar/skinnedavatarbrdfsinglepassskin_single.fx";
const BASE = "character/avatar/skinnedavatarbrdfsinglepassskin_single";
const TREES = [ "effect.webgpu", "effect.webgl" ];
const MODELS = [ "sm_hi", "sm_lo", "sm_depth" ];

/**
 * Compiles the avatar skin effect for every target and reads each tree's body back.
 *
 * @returns {{ written: string[], skipped: string[][], files: Record<string, Uint8Array>, bodies: Record<string, object> }} What came out, by tree.
 */
function compileSkin()
{
    const out = mkdtempSync(join(tmpdir(), "cjs-avatar-skin-"));
    try
    {
        const skipped = [];
        const written = compileLibrary(out, [ EFFECT ], (tree, name, reason) => skipped.push([ tree, name, reason ])).map(file => file.path);
        const files = {};
        const bodies = {};
        for (const tree of TREES)
        {
            for (const model of MODELS)
            {
                files[`${tree}.${model}`] = new Uint8Array(readFileSync(join(out, `graphics/${tree}/cjs/${BASE}.${model}`)));
            }
            bodies[tree] = new CjsCarbonEffectReader(files[`${tree}.sm_hi`], { source: EFFECT }).readDescription(0);
        }
        return { written, skipped, files, bodies };
    }
    finally
    {
        rmSync(out, { recursive: true, force: true });
    }
}

const compiled = compileSkin();

/**
 * A technique's one pass and its two stages.
 *
 * @param {string} tree The target tree.
 * @param {string} name The technique.
 * @returns {{ pass: object, vs: object, ps: object }} The pass, its vertex stage and its pixel stage.
 */
function technique(tree, name)
{
    const pass = compiled.bodies[tree].techniques.find(item => item.name.value === name).passes[0];
    return { pass, vs: pass.stages.find(stage => stage.type === 0), ps: pass.stages.find(stage => stage.type === 1) };
}

/**
 * A stage's shader text.
 *
 * @param {object} stage The stage.
 * @returns {string} Its WGSL or GLSL.
 */
function code(stage)
{
    return new TextDecoder().decode(stage.shaderData.bytes);
}

test("the avatar skin effect compiles for WebGPU and WebGL2 at every shader model", () =>
{
    assert.deepEqual(compiled.skipped, []);
    for (const tree of TREES)
    {
        for (const model of MODELS)
        {
            assert.ok(compiled.written.includes(`graphics/${tree}/cjs/${BASE}.${model}`));
            // The shipped effect holds the same shaders at its three shader models.
            assert.deepEqual(compiled.files[`${tree}.${model}`], compiled.files[`${tree}.sm_hi`]);
        }
        assert.deepEqual(compiled.bodies[tree].techniques.map(item => item.name.value), [ "Main", "Picking", "Shadow" ]);
        assert.ok(code(technique(tree, "Main").ps).length > 0);
    }
    assert.ok(code(technique("effect.webgl", "Main").vs).startsWith("#version 300 es\n"));
    assert.ok(code(technique("effect.webgpu", "Main").vs).includes("@vertex"));
});

test("the skin pass declares the shipped effect's textures, inside the 16 a pixel stage may hold", () =>
{
    for (const tree of TREES)
    {
        const { ps } = technique(tree, "Main");
        const textures = Object.fromEntries(ps.textures.map(texture => [ texture.name.value, [ texture.isSRGB, texture.isAutoregister ] ]));
        assert.deepEqual(textures, {
            SpotlightShadow0: [ 0, 1 ], SpotlightShadow1: [ 0, 1 ], SpotlightShadow2: [ 0, 1 ], SpotlightShadow3: [ 0, 1 ], NoiseMap: [ 0, 1 ],
            NormalMap: [ 0, 0 ], WrinkleNormalMap: [ 0, 0 ], WrinkleNormalCorrectionMap: [ 0, 0 ], WrinkleDiffuseMap: [ 0, 0 ], WrinkleZoneMap: [ 0, 0 ],
            SpecularMap: [ 1, 0 ], DiffuseMap: [ 1, 0 ], BeckmannLookup: [ 0, 0 ], CutMaskMap: [ 0, 0 ]
        });
        assert.ok(ps.textures.length <= 16);
        assert.deepEqual(technique(tree, "Main").vs.textures, []);
        assert.deepEqual(technique(tree, "Shadow").ps.textures.map(texture => texture.name.value), [ "CutMaskMap" ]);
        assert.deepEqual(technique(tree, "Picking").ps.textures, []);
    }
});

test("the skin pass samples as the shipped effect does", () =>
{
    // minFilter, magFilter, mipFilter, addressU, addressV, addressW, maxAnisotropy, isDynamic, from the shipped container.
    const shipped = {
        GlowMapSampler: [ 3, 2, 2, 1, 1, 3, 4, 0 ],
        DiffuseMapSampler: [ 3, 2, 2, 1, 1, 3, 4, 1 ],
        DiffuseScatterSampler: [ 2, 2, 0, 3, 3, 3, 16, 0 ],
        SpotlightShadow0Sampler: [ 1, 1, 0, 3, 3, 3, 16, 0 ],
        NoiseMapSampler: [ 2, 2, 0, 1, 1, 3, 16, 0 ]
    };
    for (const tree of TREES)
    {
        const samplers = Object.fromEntries(technique(tree, "Main").ps.samplers.map(sampler => [ sampler.name.value,
            [ sampler.minFilter, sampler.magFilter, sampler.mipFilter, sampler.addressU, sampler.addressV, sampler.addressW, sampler.maxAnisotropy, sampler.isDynamic ] ]));
        assert.deepEqual(samplers, shipped);
    }
});

test("the skin effect's constants keep the shipped names and defaults", () =>
{
    for (const tree of TREES)
    {
        const { vs, ps } = technique(tree, "Main");
        assert.deepEqual(vs.constants.map(constant => constant.name.value), [ "TransformUV0" ]);
        assert.deepEqual(ps.constants.map(constant => constant.name.value), [
            "TransformUV0", "MaterialCutoutColor", "MaterialSpecularFactors", "WrinkleDarkeningFactor", "WrinkleNormalStrength1", "WrinkleNormalStrength2",
            "WrinkleNormalStrength3", "WrinkleParams", "CutMaskInfluence", "SkinGlowThreshold", "SkinGlowSpecularAlpha", "SkinGlowColor", "MaterialSpecularColor", "DecalClip"
        ]);

        const bytes = ps.defaultValues.bytes;
        const defaults = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
        const value = name =>
        {
            const constant = ps.constants.find(item => item.name.value === name);
            return Array.from(defaults.subarray(constant.offset / 4, (constant.offset + constant.size) / 4));
        };
        assert.deepEqual(value("TransformUV0"), [ 0, 0, 1, 1 ]);
        assert.deepEqual(value("MaterialSpecularFactors"), [ 1, 0, 0, 0 ]);
        assert.deepEqual(value("WrinkleDarkeningFactor"), [ 1, 1, 0, 0 ]);
        assert.deepEqual(value("SkinGlowThreshold"), [ 2 ]);
        assert.deepEqual(value("DecalClip"), [ 0 ]);

        assert.deepEqual(technique(tree, "Shadow").ps.constants.map(constant => constant.name.value), [ "CutMaskInfluence" ]);
        assert.deepEqual(technique(tree, "Picking").ps.constants.map(constant => [ constant.name.value, constant.offset ]), [ [ "objectId", 0 ], [ "areaId", 4 ], [ "PickingComponents", 16 ] ]);
    }
});

test("the skin effect binds the interior scene's buffers in Carbon's slots", () =>
{
    const slots = stage => stage.registers.filter(register => register.registerType === 0).map(register => register.registerIndex).sort();
    for (const tree of TREES)
    {
        // b0 the effect's constants, b1 PerFrameVS, b2 PerFramePS, b3 PerObjectVS, b4 PerObjectPS.
        assert.deepEqual(slots(technique(tree, "Main").vs), [ 0, 1, 3 ]);
        assert.deepEqual(slots(technique(tree, "Main").ps), [ 0, 2, 4 ]);
        assert.deepEqual(slots(technique(tree, "Shadow").ps), [ 0, 2 ]);
        assert.deepEqual(slots(technique(tree, "Picking").ps), [ 0 ]);
    }
});

test("the skin effect's vertex inputs and render states are the shipped effect's", () =>
{
    const inputs = stage => stage.pipelineInputs.map(input => [ input.usage, input.usageIndex, input.type, input.dimension ]);
    for (const tree of TREES)
    {
        // POSITION, BLENDWEIGHT, BLENDINDICES (integer), TEXCOORD0, NORMAL, TANGENT, BINORMAL, TEXCOORD1.
        const full = [ [ 0, 0, 0, 3 ], [ 7, 0, 0, 4 ], [ 6, 0, 2, 4 ], [ 5, 0, 0, 2 ], [ 2, 0, 0, 3 ], [ 3, 0, 0, 3 ], [ 4, 0, 0, 3 ], [ 5, 1, 0, 2 ] ];
        assert.deepEqual(inputs(technique(tree, "Main").vs), full);
        assert.deepEqual(inputs(technique(tree, "Shadow").vs), full);
        assert.deepEqual(inputs(technique(tree, "Picking").vs), [ [ 0, 0, 0, 3 ], [ 5, 0, 0, 2 ], [ 7, 0, 0, 4 ], [ 6, 0, 2, 4 ] ]);

        const states = name => Object.fromEntries(technique(tree, name).pass.renderStates.map(state => [ state.state, state.value ]));
        // SeparateAlphaBlendEnable, SrcBlendAlpha ONE, DestBlendAlpha ONE.
        assert.deepEqual(states("Main"), { 206: 1, 207: 2, 208: 2 });
        assert.deepEqual(states("Picking"), {});
        // AlphaBlendEnable false.
        assert.deepEqual(states("Shadow"), { 27: 0 });
    }
});

test("a light of the per-object array and a row of a matrix read as registers", () =>
{
    const wgsl = technique("effect.webgpu", "Main");
    const glsl = technique("effect.webgl", "Main");

    // PerObjectPS.lights[i].color: register 1 holds the first light, six registers a light.
    assert.ok(code(wgsl.ps).includes("cb4[2 + (i) * 6].xyz"));
    assert.ok(code(glsl.ps).includes("ps_cb4[2 + (i) * 6].xyz"));

    // Carbon's ExtractEyePosFromViewMatrix reads mat[0].w: a row is a column of the transpose.
    assert.ok(code(wgsl.vs).includes("transpose(mat)[0i].w"));
    assert.ok(code(glsl.vs).includes("transpose(mat)[0].w"));
});
