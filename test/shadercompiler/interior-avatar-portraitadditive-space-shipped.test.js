// The V5 space additive portrait (custom/interior/portraitbasicadditive.fx, portraitbasic.fx with
// PORTRAIT_BASIC_ADDITIVE) against the shipped res:/graphics/effect.dx11/managed/interior/avatar/portraitbasicadditive.sm_depth,
// translated to WGSL by the format reader, on Dawn through support/skinSpaceDawn.js.
//
// The shipped additive effect's stages are portraitbasic's, byte for byte; only its Main pass's states differ, adding
// the colour to the target with no depth write. Ours is the portrait's response (interior-avatar-portrait-space-shipped
// .test.js covers it) lit by the sun and the tile's transparent list, written as LinearToSRGB( gamma brightness( colour
// ) ), alpha 1, no fog; no Depth technique.
// - The stages: the shipped additive's equal the shipped portraitbasic's; our Main pass's blend, depth and cull states
//   equal the shipped additive Main's.
// - The colour compared is the sum the shipped stage saturates, before its power of 1 / 2.2, against ours through
//   GetPortraitBasicSpaceColor in a test technique. The shipped side's terms are isolated: one interior light whose
//   attenuation, spot and spot-shadow terms are exactly 1, the scene ambient 0; or no light and the ambient alone.
//   Ours: the sun along the light; or one local light in the transparent tile list, its colour times its V5 falloff
//   the shipped light's colour; or the ambient alone, AmbientColor the shipped ambient raised to 2.2, as the shipped
//   stage raises it, scaled on both sides by the diffuse weight and ShadingOptions.x.
// - What our Main writes: the sRGB encode of the tap's colour raised to the gamma brightness, unsaturated, alpha 1,
//   and the same with fog on; one colour target.
// - Negative controls change one input of ours and must differ; our light in the opaque list alone is not seen.
// Not compared: the ambient's normal (the shipped ambient reads none), environment map and SH, our sun scale and
// shadow; the vertex stage and Picking, which are portraitbasic's and its test's.
//
// Game files are never committed: the shipped containers are read through tools-core's service and the file skips
// when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { getDevice, releaseDevice } from "./support/dawn.js";
import { CompileEffectFile } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/platforms.js";
import { Macro } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { readEffectAnalysis } from "@carbonenginejs/resources/formats/carbonEffect";
import { emitRenderState } from "../../node_modules/@carbonenginejs/resources/src/formats/carbonEffect/core/render-states.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";
import {
    W, H, SENTINEL, LIGHTS, direction, hash, texture, makeRecords, setup, translateShipped,
    draw, uniformBuffer, registers, shippedResources, oursResources, characterObjectData
} from "./support/skinSpaceDawn.js";
import { clientResources } from "../support/clientResources.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/portraitbasicadditive.sm_depth";
const SHIPPED_BASE = "res:/graphics/effect.dx11/managed/interior/avatar/portraitbasic.sm_depth";
const EFFECT_FILE = "/custom/interior/portraitbasicadditive.fx";

// Our effect, plus a technique whose pixel stage writes the colour Main has before its output.
const SOURCE = `
#include "portraitbasicadditive.fx"

float4 PortraitBasicTapPS( SkinVSOutput input ) : SV_Target0
{
    PortraitBasicSurface surface = GetPortraitBasicSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( GetPortraitBasicSpaceColor( surface, input.worldPosition, input.position.xy ), 1.0 );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinUV0VS();
        PixelShader = compile ps_5_0 PortraitBasicTapPS();
    }
}
`;

/**
 * The shipped Main pixel stage, writing the sum its saturate takes, before its power of 1 / 2.2.
 *
 * @param {string} pixel The translated stage.
 * @returns {string} The tapped stage.
 */
function tapSaturate(pixel)
{
    const sum = [ ...pixel.matchAll(/clamp\((vec3<f32>\(value\d+, value\d+, value\d+\)), vec3<f32>\(0\.0\), vec3<f32>\(1\.0\)\);/gu) ];
    assert.equal(sum.length, 1, "the saturated sum");
    const write = [ ...pixel.matchAll(/let swizzleWrite0 = exp2\([^;]*\);/gu) ];
    assert.equal(write.length, 1, "the colour write");
    return pixel.replace(write[0][0], `let swizzleWrite0 = ${sum[0][1]};`);
}

/**
 * The per-pixel maps: NormalMap, SpecularMap and DiffuseMap random, every 37th normal (0.99, 0.99).
 *
 * @param {number} seed The hash seed.
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} The texture views by name.
 */
function makeMaps(seed)
{
    const rgba = fill =>
    {
        const data = new Float32Array(W * H * 4);
        for (let p = 0; p < W * H; p++) data.set(fill(p % W, Math.floor(p / W), p), p * 4);
        return texture("rgba32float", W, H, data, 16);
    };
    const r = (x, y, k) => hash(x, y, seed + k);
    const maps = {
        NormalMap: rgba((x, y, p) => (p % 37 === 0 ? [ 0.99, 0.99, 0, 1 ] : [ 0.1 + 0.8 * r(x, y, 4), 0.1 + 0.8 * r(x, y, 5), 0, 1 ])),
        SpecularMap: rgba((x, y) => [ r(x, y, 21), r(x, y, 22), r(x, y, 23), 0.05 + 0.9 * r(x, y, 24) ]),
        DiffuseMap: rgba((x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), r(x, y, 28) ])
    };
    return { maps, nanNormal: [] };
}

// The material, the same on both sides, the portrait test's.
const MATERIAL = {
    MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 1 ],
    MaterialSpecularCurve: [ 6, 40, 0.6, 0.5 ],
    MaterialSpecularFactors: [ 0.7, 0.9, 0.3, 0 ],
    MaterialSpecularColor: [ 0.8, 0.7, 0.6, 1 ],
    DiffuseColor: [ 0.8, 0.6, 0.9, 1 ],
    ShadingOptions: [ 0.7, 0.4, 0.3, 0.2 ]
};

// The shipped Main pixel stage's textures, t0 on: the three material maps, the four spot shadow maps held at 1 and the
// noise map at 0.3.
const SHIPPED_TEXTURES = [ "NormalMap", "SpecularMap", "DiffuseMap", "one", "one", "one", "one", "noise" ];

const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: "/custom/interior/interior-avatar-portraitadditive-space-tap.fx", source: SOURCE, tapShipped: tapSaturate, lit: "Main", material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
const measured = [];

// Both containers' Main pass states, by name, and our techniques.
const states = { shipped: {}, ours: {} };
let ourTechniques = [];
if (!skip)
{
    const factory = session =>
    {
        const compiler = new CjsFxEffectCompilerWebGPU(session);
        return { Create: () => compiler.Create(), CompileEffect: (text, defines, result) => compiler.CompileEffect(text, defines, result) };
    };
    const defines = [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGPU)), new Macro("SHADERMODEL", "5") ];
    const { bytes } = CompileEffectFile(EFFECT_FILE, { read: readLibraryFile, compilers: new Map([ [ Platform.PLATFORM_WEBGPU, factory ] ]), defines });
    const resources = await clientResources();
    const sides = [ [ "ours", readEffectAnalysis(bytes, { source: EFFECT_FILE }) ], [ "shipped", readEffectAnalysis(await resources.Read(SHIPPED), { source: SHIPPED }) ] ];
    for (let i = 0; i < sides.length; i++)
    {
        const [ side, analysis ] = sides[i];
        const pass = analysis.effectDescription.techniques.find(t => t.name === "Main").passes[0];
        const values = pass.renderStateValues;
        for (let k = 0; k < values.length; k++)
        {
            const state = emitRenderState({ key: values[k].state, value: values[k].value });
            states[side][state.name] = state.valueName === undefined ? state.value : state.valueName;
        }
        if (side === "ours") ourTechniques = analysis.effectDescription.techniques.map(t => t.name);
    }
}

// ---------------------------------------------------------------- lights
const LIGHT_COLOR = [ 1.3, 0.9, 0.6 ];
const RADIUS = 100;

/**
 * GetLocalLightFalloff (SpaceObjectLighting.fxh) in double precision.
 *
 * @param {number} distance The distance to the light.
 * @param {number} radius The light's radius.
 * @returns {number} The falloff.
 */
function falloff(distance, radius)
{
    const atRadius = 1 / (radius + 0.001);
    return Math.min(Math.max((1 / (distance + 0.001) - atRadius) / (1 / 0.001 - atRadius), 0), 1) / 0.001;
}

/**
 * The shipped side's per-frame and light blocks: the scene ambient, and one light (or none) at the case's light, its
 * colour as given, radius 1e6, falloff 64, spot cosines 3 and 2; slots 0-3 shadowed through the spot maps held at 1.
 *
 * @param {object} c The case.
 * @param {{ color?: number[], ambient?: number[], count?: number }} [options] The light's colour, the ambient, the count.
 * @returns {object} cb2 and cb4.
 */
function shippedScene(c, { color = LIGHT_COLOR, ambient = [ 0, 0, 0 ], count = 1 } = {})
{
    const lights = new Float32Array(79 * 4);
    new Int32Array(lights.buffer)[0] = count;
    lights.set([ ...c.light.position, 1e6, ...color, 64, 0, 0, 3, 2 ], 4);
    for (let k = 0; k < 4; k++) lights.set([ 0, 0, 0, 0.5, 0, 0, 0, 0.5, 0, 0, 0, 0, 0, 0, 0, 1 ], (63 + 4 * k) * 4);
    return {
        cb2: uniformBuffer(registers(15, { 4: [ ...ambient, 0 ], 9: [ 0, 0, 0, c.cull ], 14: [ 0, 0, 1, 1 ] })),
        cb4: uniformBuffer(lights)
    };
}

/**
 * Our side's light inputs: the sun of colour 0, the ambient, and one local light (or none) in every tile's list of a
 * type; and per-frame registers over the defaults.
 *
 * @param {object} c The case.
 * @param {{ ambient?: number[], light?: boolean, list?: number, frame?: Object<number, number[]> }} [options] The
 *   ambient, whether the local light is on, its list (0 opaque, 1 transparent), and per-frame registers.
 * @returns {Promise<object>} cb2, cb4, LightBuffer and LightIndexBuffer.
 */
async function tileLight(c, { ambient = [ 0, 0, 0 ], light = true, list = 1, frame = {} } = {})
{
    const device = await getDevice();
    const storage = data =>
    {
        const buffer = device.createBuffer({ size: Math.max(16, data.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(buffer, 0, data);
        return buffer;
    };
    const lightData = new Float32Array(12);
    lightData.set([ ...c.light.position, RADIUS, ...LIGHT_COLOR ]);
    new Uint32Array(lightData.buffer)[7] = 1 << 16;
    const tileCount = Math.ceil(W / 16) * Math.ceil(H / 16);
    const HEADS = tileCount * 3;
    const index = new Uint32Array(HEADS + 4);
    for (let t = 0; t < tileCount && light; t++) index[t * 3 + list] = HEADS;
    return {
        "pixel:cb2": uniformBuffer(registers(118, { 12: [ 0, 0, 1, 0 ], 13: [ 0, 0, 0, 0 ], 14: [ ...ambient, 0 ], 15: [ 0, 0, 0, 0 ], 17: [ W, H, 1, 0 ], 21: [ 0, 0, 1, 1 ], ...frame })),
        "pixel:cb4": characterObjectData({ ambient: [ ...ambient, 0 ] }),
        LightBuffer: storage(lightData),
        LightIndexBuffer: storage(index)
    };
}

// ---------------------------------------------------------------- cases and comparisons
/**
 * A case: maps and records whose normals lean toward the light or away from it.
 *
 * @param {number} seed The seed.
 * @param {{ light?: object, cull?: number, material?: object, behind?: boolean }} [options] The options.
 * @returns {import("./support/skinSpaceDawn.js").SkinCase} The case.
 */
function portraitCase(seed, { light = LIGHTS[0], cull = 1, material = {}, behind = false } = {})
{
    const toward = direction(light).map(v => (behind ? -v : v));
    return { light, cull, material, maps: makeMaps(seed).maps, records: makeRecords(seed, toward) };
}

/**
 * Compares two colour targets over the pixels both cover.
 *
 * @param {Float32Array} a The first colour.
 * @param {Float32Array} b The second colour.
 * @returns {{ cases: number, covOnlyOne: number, nonFinite: number, maxAbs: number, maxRel: number, overSpecular: number }}
 *   The comparison.
 */
function compare(a, b)
{
    const r = { cases: 0, covOnlyOne: 0, nonFinite: 0, maxAbs: 0, maxRel: 0, overSpecular: 0 };
    for (let p = 0; p < W * H; p++)
    {
        const coveredA = a[p * 4] !== SENTINEL, coveredB = b[p * 4] !== SENTINEL;
        if (coveredA !== coveredB) { r.covOnlyOne++; continue; }
        if (!coveredA) continue;
        r.cases++;
        for (let k = 0; k < 3; k++)
        {
            const x = a[p * 4 + k], y = b[p * 4 + k];
            if (!Number.isFinite(x) || !Number.isFinite(y)) { r.nonFinite++; continue; }
            const d = Math.abs(x - y), m = Math.max(Math.abs(x), Math.abs(y));
            r.maxAbs = Math.max(r.maxAbs, d);
            if (m > 1e-4) r.maxRel = Math.max(r.maxRel, d / m);
            if (d > 2e-4 * m + 1e-6) r.overSpecular++;
        }
    }
    return r;
}

/**
 * Asserts a comparison covers every pixel and is within the specular tolerance.
 *
 * @param {string} name The case.
 * @param {object} r The comparison.
 */
function assertMatch(name, r)
{
    assert.equal(r.cases, W * H, name);
    assert.equal(r.covOnlyOne, 0, name);
    assert.equal(r.nonFinite, 0, name);
    assert.equal(r.overSpecular, 0, `${name}: largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
}

/**
 * The pixels with any colour.
 *
 * @param {Float32Array} target A colour target.
 * @returns {number} The pixels.
 */
function lit(target)
{
    let count = 0;
    for (let p = 0; p < W * H; p++) if (target[p * 4] > 0 || target[p * 4 + 1] > 0 || target[p * 4 + 2] > 0) count++;
    return count;
}

/**
 * The sRGB encode, in double precision.
 *
 * @param {number} v A linear value.
 * @returns {number} The encoded value.
 */
const encode = v => (v < 0.0031308 ? v * 12.92 : Math.pow(v, 1 / 2.4) * 1.055 - 0.055);

// ---------------------------------------------------------------- tests
test("the shipped additive's stages are portraitbasic's; our Main pass adds with no depth write, as the shipped additive Main; we have no Depth technique", { skip }, async () =>
{
    const resources = await clientResources();
    const base = translateShipped(await resources.Read(SHIPPED_BASE), SHIPPED_BASE);
    assert.equal(shipped.get("Main").vertex, base.get("Main").vertex);
    assert.equal(shipped.get("Main").pixel, base.get("Main").pixel);
    measured.push([ "Main states", 0, states ]);
    const names = Object.keys(states.shipped);
    for (let i = 0; i < names.length; i++)
    {
        const name = names[i];
        if (name === "AlphaTestEnable" || name === "AlphaRef" || name === "AlphaFunc") continue;
        assert.equal(states.ours[name], states.shipped[name], name);
    }
    assert.ok(names.length >= 4, `${names.length} shipped states`);
    assert.deepEqual(ourTechniques, [ "Main", "Picking" ]);
});

test("the sun against the shipped light, in front and behind: within the specular tolerance", { skip }, async () =>
{
    for (const [ seed, light, cull, behind ] of [ [ 101, LIGHTS[0], 1, false ], [ 202, LIGHTS[1], -1, true ] ])
    {
        const c = portraitCase(seed, { light, cull, behind });
        const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main"), c), ...shippedScene(c) }, { records: c.records });
        const [ b ] = await draw(pipelines.oursTap, oursResources(ours.get("Tap"), c), { records: c.records });
        const r = compare(a, b);
        measured.push([ `sun, ${behind ? "behind" : "in front"}`, seed, { ...r, lit: lit(b) } ]);
        assertMatch("sun", r);
    }
});

test("one local light in the transparent tile list, its colour times its falloff the shipped light's, in front and behind; in the opaque list alone it is not seen", { skip }, async () =>
{
    for (const [ seed, light, cull, behind ] of [ [ 303, LIGHTS[0], 1, false ], [ 404, LIGHTS[1], -1, true ] ])
    {
        const c = portraitCase(seed, { light, cull, behind });
        const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main"), c), ...shippedScene(c, { color: LIGHT_COLOR.map(v => v * falloff(light.distance, RADIUS)) }) }, { records: c.records });
        const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...await tileLight(c) }, { records: c.records });
        const [ d ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...await tileLight(c, { list: 0 }) }, { records: c.records });
        const r = compare(a, b), opaque = compare(a, d);
        measured.push([ `local light, ${behind ? "behind" : "in front"}`, seed, { ...r, opaque } ]);
        assertMatch("local light", r);
        assert.ok(opaque.maxRel > 1e-2 && opaque.overSpecular > 100, `opaque list: ${opaque.maxRel}`);
    }
});

test("the ambient alone: the shipped scene ambient raised to 2.2 against our AmbientColor of that value, scaled by ShadingOptions.x", { skip }, async () =>
{
    const ambient = [ 0.6, 0.45, 0.3 ];
    const linear = ambient.map(v => Math.fround(v) ** 2.2);
    const c = portraitCase(505);
    const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main"), c), ...shippedScene(c, { ambient, count: 0 }) }, { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...await tileLight(c, { ambient: linear, light: false }) }, { records: c.records });
    const [ d ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), { ...c, ours: { ShadingOptions: [ 1, 0.4, 0.3, 0.2 ] } }), ...await tileLight(c, { ambient: linear, light: false }) }, { records: c.records });
    const r = compare(a, b), unscaled = compare(a, d);
    measured.push([ "ambient", 505, { ...r, lit: lit(b), unscaled } ]);
    assertMatch("ambient", r);
    assert.ok(lit(b) > W * H * 0.9);
    assert.ok(unscaled.maxRel > 1e-2 && unscaled.overSpecular > 100);
});

test("what our Main writes: the sRGB encode of the tap's colour raised to the gamma brightness, unsaturated, alpha 1, fog or no fog; one target", { skip }, async () =>
{
    const c = portraitCase(606);
    // The local light forty times as bright, so channels pass 1 after its falloff; gamma brightness 1.3; fog on in one
    // draw.
    const bright = await tileLight(c);
    const lightData = new Float32Array(12);
    lightData.set([ ...c.light.position, RADIUS, ...LIGHT_COLOR.map(v => v * 40) ]);
    new Uint32Array(lightData.buffer)[7] = 1 << 16;
    const device = await getDevice();
    const buffer = device.createBuffer({ size: 48, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(buffer, 0, lightData);
    const gamma = 1.3;
    const frame = { 21: [ 0, 0, 1, gamma ] };
    const plain = { ...await tileLight(c, { frame }), LightBuffer: buffer, LightIndexBuffer: bright.LightIndexBuffer };
    const fogged = { ...await tileLight(c, { frame: { ...frame, 15: [ 0.2, 0.3, 0.4, 5000 ] } }), LightBuffer: buffer, LightIndexBuffer: bright.LightIndexBuffer };
    const [ tap ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...plain }, { records: c.records });
    const [ out ] = await draw(pipelines.oursMain, { ...oursResources(ours.get("Main"), c), ...plain }, { records: c.records });
    const [ outFogged ] = await draw(pipelines.oursMain, { ...oursResources(ours.get("Main"), c), ...fogged }, { records: c.records });
    let worst = 0, past = 0, alphaOne = 0;
    for (let p = 0; p < W * H; p++)
    {
        for (let k = 0; k < 3; k++)
        {
            const s = tap[p * 4 + k];
            if (s > 1) past++;
            const expected = encode(Math.pow(Math.max(s, 1e-35), gamma));
            worst = Math.max(worst, Math.abs(out[p * 4 + k] - expected) / Math.max(expected, 1e-2));
        }
        if (out[p * 4 + 3] === 1) alphaOne++;
    }
    const fogSame = compare(out, outFogged);
    measured.push([ "what Main writes", 606, { worst, past, alphaOne, fogSame, targets: pipelines.oursMain.targets } ]);
    assert.ok(past > 100, `${past} channels past 1`);
    assert.ok(worst <= 1e-5, `the output is off by ${worst}`);
    assert.equal(alphaOne, W * H);
    assert.equal(fogSame.maxAbs, 0);
    assert.equal(pipelines.oursMain.targets, 1);
});

test("negative controls: our power, view mirrored, DiffuseColor, or sun turned differ from the shipped stage", { skip }, async () =>
{
    const c = portraitCase(707);
    const drawSun = async (k, sunDirection) =>
    {
        const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main"), k), ...shippedScene(k) }, { records: k.records });
        const [ b ] = await draw(pipelines.oursTap, oursResources(ours.get("Tap"), sunDirection ? { ...k, sunDirection } : k), { records: k.records });
        return compare(a, b);
    };
    assertMatch("control", await drawSun(c));
    const controls = [
        [ "power", await drawSun({ ...c, ours: { MaterialSpecularCurve: [ 6, 20, 0.6, 0.5 ] } }) ],
        [ "mirrored", await drawSun({ ...c, oursCull: -1 }) ],
        [ "DiffuseColor", await drawSun({ ...c, ours: { DiffuseColor: [ 0.6, 0.8, 0.9, 1 ] } }) ],
        [ "turned", await drawSun(c, direction(LIGHTS[1])) ]
    ];
    for (let i = 0; i < controls.length; i++)
    {
        const [ name, r ] = controls[i];
        measured.push([ name, 707, r ]);
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}`);
    }
});

test("report the measured differences", { skip }, () =>
{
    for (let i = 0; i < measured.length; i++)
    {
        const [ name, seed, r ] = measured[i];
        console.log(`# ${name} ${seed}: ${JSON.stringify(r)}`);
    }
});
