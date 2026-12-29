// The V5 space eye wetness (custom/interior/eyewetnessshader.fx) against the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/eyewetnessshader.sm_depth (its three tiers, and the three of
// eyewetnessshader_dxt5n, share one body), translated to WGSL by the format reader, on Dawn through
// support/skinSpaceDawn.js.
//
// - Main's colour: one light of the same direction and colour on both sides. The shipped side has one interior light
//   whose attenuation, spot and spot-shadow terms are exactly 1; ours has one local light in the tile's transparent
//   list, at the same position, whose colour times its V5 falloff is the shipped light's colour, and no sun. Both read
//   every varying from one storage record per pixel. The colour compared is the one before the output: the shipped
//   stage is tapped at the sum its saturate takes, before its power of 1 / 2.2; ours through
//   GetEyeWetnessShaderSpaceColor in a test technique. Lights in front of the surface and behind it (the lobe is not
//   gated by N.L), the eye behind it (the back faces, whose normal is not flipped), five specular powers, and the sun
//   once, through the same response.
// - Main's output: alpha 1 and every pixel covered on both sides; each side's colour is its own encode of its tap.
// - eyewetnessshader_dxt5n: our compiled container equals eyewetnessshader's but for its source hash, at every tier for
//   both targets, as the shipped pair do.
// - Negative controls change one input of ours, or take a variant of our response, and must differ.
//
// Game files are never committed: the shipped containers are read through tools-core's service and the file skips
// when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { getDevice, releaseDevice } from "./support/dawn.js";
import {
    W, H, SENTINEL, LIGHTS, direction, makeRecords, setup, drawLit, litCase, draw, pipeline, recordOursVS,
    uniformBuffer, registers, shippedResources, oursResources
} from "./support/skinSpaceDawn.js";
import { CompileEffectFile } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/platforms.js";
import { Macro } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { CjsFxEffectCompilerWebGL2 } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGL2/index.js";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";
import { clientResources } from "../support/clientResources.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/eyewetnessshader.sm_depth";
const EFFECT = "/custom/interior/interior-avatar-eyewetness-space-tap.fx";

// Our effect, plus a technique whose pixel stage writes the colour Main has before its output, and two controls lit
// by the sun alone: the lobe gated by N.L, and the normal flipped toward the eye on back faces.
const SOURCE = `
#include "eyewetnessshader.fx"

float4 EyeWetnessShaderTapPS( SkinVSOutput input ) : SV_Target0
{
    EyeWetnessShaderSurface surface = GetEyeWetnessShaderSurface( input.normal, input.eyeOffset );
    return float4( GetEyeWetnessShaderSpaceColor( surface, input.worldPosition, input.position.xy ), 1.0 );
}

float4 EyeWetnessShaderGatedPS( SkinVSOutput input ) : SV_Target0
{
    EyeWetnessShaderSurface surface = GetEyeWetnessShaderSurface( input.normal, input.eyeOffset );
    float3 sun = PerFramePS.SunDirection.xyz;
    return float4( saturate( dot( surface.normal, sun ) ) * GetEyeWetnessShaderLight( surface, sun, PerFramePS.SunDiffuseColor.rgb ), 1.0 );
}

float4 EyeWetnessShaderFlippedPS( SkinVSOutput input ) : SV_Target0
{
    EyeWetnessShaderSurface surface = GetEyeWetnessShaderSurface( input.normal, input.eyeOffset );
    surface.normal = dot( surface.normal, surface.unitView ) < 0.0 ? -surface.normal : surface.normal;
    return float4( GetEyeWetnessShaderLight( surface, PerFramePS.SunDirection.xyz, PerFramePS.SunDiffuseColor.rgb ), 1.0 );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 EyeWetnessShaderVS();
        PixelShader = compile ps_5_0 EyeWetnessShaderTapPS();
    }
}

technique Gated
{
    pass P0
    {
        VertexShader = compile vs_5_0 EyeWetnessShaderVS();
        PixelShader = compile ps_5_0 EyeWetnessShaderGatedPS();
    }
}

technique Flipped
{
    pass P0
    {
        VertexShader = compile vs_5_0 EyeWetnessShaderVS();
        PixelShader = compile ps_5_0 EyeWetnessShaderFlippedPS();
    }
}
`;

/**
 * The shipped Main pixel stage, writing the sum its saturate takes, before its power of 1 / 2.2; its alpha as it is.
 *
 * @param {string} pixel The translated stage.
 * @returns {string} The tapped stage.
 */
function tapSaturate(pixel)
{
    const sum = [ ...pixel.matchAll(/let value\d+: vec3<f32> = clamp\((.*), vec3<f32>\(0\.0\), vec3<f32>\(1\.0\)\);/gu) ];
    assert.equal(sum.length, 1, "the saturated sum");
    const write = [ ...pixel.matchAll(/let swizzleWrite0 = exp2\([^;]*\);/gu) ];
    assert.equal(write.length, 1, "the colour write");
    return pixel.replace(write[0][0], `let swizzleWrite0 = ${sum[0][1]};`);
}

/**
 * The effect reads no map.
 *
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} No views, and no pixel with the CE-284 normal.
 */
const makeMaps = () => ({ maps: {}, nanNormal: [] });

// The material, the same on both sides: a strength above the default's and a power of 8, which lights most pixels.
const MATERIAL = { EyeWetnessOptions: [ 0.7, 8, 0, 0 ] };

// The shipped Main pixel stage's textures, t0 on: the four spot shadow maps held at 1 and the noise map at 0.3.
const SHIPPED_TEXTURES = [ "one", "one", "one", "one", "noise" ];

const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: EFFECT, source: SOURCE, tapShipped: tapSaturate, lit: "Main", material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
const measured = [];

// ---------------------------------------------------------------- the local light
const LIGHT_COLOR = [ 1.3, 0.9, 0.6 ];
// Our local light's radius, above both lights' distances.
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
 * The shipped side's light block: one light at a position, its colour as given, radius 1e6, falloff 64 and the spot
 * cosines 3 and 2, so its attenuation and spot term are exactly 1; slots 0-3 shadowed through the spot maps held at 1.
 *
 * @param {number[]} position The light's position.
 * @param {number[]} color Its colour.
 * @returns {GPUBuffer} cb4.
 */
function shippedLight(position, color)
{
    const data = new Float32Array(79 * 4);
    new Int32Array(data.buffer)[0] = 1;
    data.set([ ...position, 1e6, ...color, 64, 0, 0, 3, 2 ], 4);
    for (let k = 0; k < 4; k++) data.set([ 0, 0, 0, 0.5, 0, 0, 0, 0.5, 0, 0, 0, 0, 0, 0, 0, 1 ], (63 + 4 * k) * 4);
    return uniformBuffer(data);
}

/**
 * Our side's light inputs: the sun of colour 0, and one local light listed in every tile's list of a type. The light
 * affects surfaces and has no spot, profile, inner radius or shadow.
 *
 * @param {number[]} position The light's position.
 * @param {number[]} color Its colour.
 * @param {number} listType The list it is in: 0 opaque, 1 transparent (Carbon's LIGHT_LIST_TYPE_*).
 * @returns {Promise<object>} The resources by name: cb2, LightBuffer and LightIndexBuffer.
 */
async function tileLight(position, color, listType)
{
    const device = await getDevice();
    const storage = data =>
    {
        const buffer = device.createBuffer({ size: Math.max(16, data.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(buffer, 0, data);
        return buffer;
    };
    // PerLightData: position and radius; colour and flags (LIGHT_FLAG_AFFECTS_SURFACE); direction, all 0.
    const lightData = new Float32Array(12);
    lightData.set([ ...position, RADIUS, ...color ]);
    new Uint32Array(lightData.buffer)[7] = 1 << 16;
    // 16-pixel tiles; each tile's head of the given type names node HEADS, which holds light 0 and ends the list.
    const tileCount = Math.ceil(W / 16) * Math.ceil(H / 16);
    const HEADS = tileCount * 3;
    const index = new Uint32Array(HEADS + 4);
    for (let t = 0; t < tileCount; t++) index[t * 3 + listType] = HEADS;
    index.set([ 0, 0 ], HEADS);
    return {
        "pixel:cb2": uniformBuffer(registers(118, { 12: [ 0, 0, 1, 0 ], 13: [ 0, 0, 0, 0 ], 14: [ 0, 0, 0, 0 ], 15: [ 0, 0, 0, 0 ], 17: [ W, H, 1, 0 ], 21: [ 0, 0, 1, 1 ] })),
        LightBuffer: storage(lightData),
        LightIndexBuffer: storage(index)
    };
}

/**
 * Draws a case through a shipped pass and one of ours, ours lit by the case's light in a tile list (the transparent
 * one by default), the shipped pass by its interior light of the same direction, its colour the light's times our
 * falloff.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @param {{ listType?: number, pass?: string }} [options] Our light's list; and the pass, the taps by default ("Main"
 *   draws both Main passes).
 * @returns {Promise<[Float32Array, Float32Array]>} The shipped and our colours.
 */
async function drawTile(c, { listType = 1, pass = "Tap" } = {})
{
    const scale = falloff(c.light.distance, RADIUS);
    const shippedBound = { ...shippedResources(shipped.get("Main"), c), cb4: shippedLight(c.light.position, LIGHT_COLOR.map(v => v * scale)) };
    const [ a ] = await draw(pipelines[`shipped${pass}`], shippedBound, { records: c.records });
    const [ b ] = await draw(pipelines[`ours${pass}`], { ...oursResources(ours.get(pass), c), ...await tileLight(c.light.position, LIGHT_COLOR, listType) }, { records: c.records });
    return [ a, b ];
}

/**
 * Compares two colour targets over the pixels a mask keeps.
 *
 * @param {Float32Array} a The first colour.
 * @param {Float32Array} b The second colour.
 * @param {(p: number) => boolean} [keep] The pixels to compare; all by default.
 * @returns {{ cases: number, nonFinite: number, maxAbs: number, maxRel: number, overSpecular: number }} The
 *   comparison, as the harness compares.
 */
function compareTargets(a, b, keep = () => true)
{
    const r = { cases: 0, nonFinite: 0, maxAbs: 0, maxRel: 0, overSpecular: 0 };
    for (let p = 0; p < W * H; p++)
    {
        if (!keep(p) || a[p * 4] === SENTINEL || b[p * 4] === SENTINEL) continue;
        r.cases++;
        for (let c = 0; c < 3; c++)
        {
            const x = a[p * 4 + c], y = b[p * 4 + c];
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
 * A case whose normals lean toward the light or away from it, and whose eye is in front of the surface or behind it.
 *
 * @param {number} seed The seed.
 * @param {object} options As litCase's.
 * @param {{ lightBehind?: boolean, eyeBehind?: boolean }} [sides] Whether normals lean away from the light, and whether
 *   each eye vector is mirrored through the pixel, so the surface faces away from it.
 * @returns {import("./support/skinSpaceDawn.js").SkinCase} The case.
 */
function wetCase(seed, options, { lightBehind = false, eyeBehind = false } = {})
{
    const c = litCase(seed, options);
    const records = makeRecords(seed, direction(c.light).map(v => (lightBehind ? -v : v)));
    if (eyeBehind)
    {
        for (let p = 0; p < W * H; p++) records.set(records.subarray(p * 32 + 20, p * 32 + 23).map(v => -v), p * 32 + 20);
    }
    return { ...c, records };
}

/**
 * How many pixels' interpolated normals face away from a direction: the light's, or each pixel's eye.
 *
 * @param {Float32Array} records The records.
 * @param {number[]|null} toward The light's direction, or null for each pixel's eye.
 * @returns {boolean[]} Which pixels face away.
 */
function facingAway(records, toward)
{
    return Array.from({ length: W * H }, (_, p) =>
    {
        const n = records.subarray(p * 32 + 8, p * 32 + 11);
        const d = toward ?? records.subarray(p * 32 + 20, p * 32 + 23);
        return n[0] * d[0] + n[1] * d[1] + n[2] * d[2] < 0;
    });
}

/**
 * The pixels with any colour above 1e-4, among those a mask keeps.
 *
 * @param {Float32Array} target A colour target.
 * @param {boolean[]} [only] The pixels to count; all by default.
 * @returns {number} The pixels.
 */
const lit = (target, only) => Array.from({ length: W * H }, (_, p) => (!only || only[p]) && [ 0, 1, 2 ].some(k => target[p * 4 + k] > 1e-4)).filter(Boolean).length;

const count = mask => mask.filter(Boolean).length;

// ---------------------------------------------------------------- Main's colour
// The shipped default power is 100.
const POWERS = [ 0, 1, 8, 100, 500 ];

test("Main, our light from the transparent list, lit from in front and from behind at specular powers 0, 1, 8, 100 and 500: within the specular tolerance", { skip }, async () =>
{
    for (const [ seed, light, lightBehind ] of [ [ 101, LIGHTS[0], false ], [ 202, LIGHTS[1], true ] ])
    {
        for (const power of POWERS)
        {
            const c = wetCase(seed + power, { light, material: { EyeWetnessOptions: [ 0.7, power, 0, 0 ] } }, { lightBehind });
            const [ a, b ] = await drawTile(c);
            const r = compareTargets(a, b);
            const away = facingAway(c.records, direction(light));
            measured.push([ `power ${power}, light ${lightBehind ? "behind" : "in front"}`, seed + power, { ...r, lit: lit(b), facingAway: count(away), litFacingAway: lit(b, away) } ]);
            assert.equal(r.cases, W * H);
            assert.equal(r.nonFinite, 0);
            assert.equal(r.overSpecular, 0, `power ${power}: largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
            // At the higher powers few pixels keep a lobe above 1e-4: at 500 from behind, ten.
            assert.ok(lit(b) > 0, `power ${power}: no pixel lit`);
            assert.ok(lightBehind ? count(away) > W * H / 2 : count(away) < W * H / 4, `${count(away)} pixels face away from the light`);
        }
    }
});

test("Main, the lobe is not gated by N.L: lit from behind, pixels facing away from the light are lit, on both sides alike", { skip }, async () =>
{
    const c = wetCase(303, { light: LIGHTS[1] }, { lightBehind: true });
    const away = facingAway(c.records, direction(c.light));
    const [ a, b ] = await drawTile(c);
    const r = compareTargets(a, b, p => away[p]);
    const result = { ...r, facingAway: count(away), shippedLit: lit(a, away), oursLit: lit(b, away) };
    measured.push([ "ungated, light behind", 303, result ]);
    assert.equal(r.overSpecular, 0);
    assert.ok(result.shippedLit > 200 && result.oursLit === result.shippedLit, `${result.shippedLit} and ${result.oursLit} pixels lit behind`);
});

test("Main, back faces: with the eye behind the surface the normal is not flipped, on both sides alike, and our cull direction changes nothing", { skip }, async () =>
{
    const c = wetCase(404, { light: LIGHTS[0] }, { eyeBehind: true });
    const back = facingAway(c.records, null);
    const [ a, b ] = await drawTile(c);
    const [ , mirrored ] = await drawTile({ ...c, oursCull: -1 });
    const r = compareTargets(a, b);
    const result = { ...r, backFacing: count(back), litBackFacing: lit(b, back), mirroredSame: b.every((v, i) => v === mirrored[i]) };
    measured.push([ "back faces", 404, result ]);
    assert.equal(r.cases, W * H);
    assert.equal(r.nonFinite, 0);
    assert.equal(r.overSpecular, 0, `largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
    assert.ok(result.backFacing > W * H * 3 / 4 && result.litBackFacing > 200, `${result.litBackFacing} of ${result.backFacing} back-facing pixels lit`);
    assert.equal(result.mirroredSame, true);
});

test("Main, the sun: ours lit by the sun alone matches the shipped stage's light of the same direction and colour, at the default power and at 8", { skip }, async () =>
{
    for (const [ seed, material ] of [ [ 505, {} ], [ 606, { EyeWetnessOptions: [ 0.1, 100, 0, 0 ] } ] ])
    {
        const { all, b } = await drawLit(wetCase(seed, { light: LIGHTS[0], material }));
        measured.push([ `sun${material.EyeWetnessOptions ? ", shipped default" : ", power 8"}`, seed, { ...all, lit: lit(b) } ]);
        assert.equal(all.cases, W * H);
        assert.equal(all.nonFinite, 0);
        assert.equal(all.overSpecular, 0, `largest differences ${all.maxRel} relative, ${all.maxAbs} absolute`);
        assert.ok(lit(b) > 10, `${lit(b)} pixels lit`);
    }
});

// ---------------------------------------------------------------- Main's output
/**
 * The sRGB encode of SpaceObjectOutput.fxh's LinearToSRGB, in double precision.
 *
 * @param {number} v A linear value.
 * @returns {number} The encoded value.
 */
const srgb = v => (v < 0.0031308 ? v * 12.92 : v ** (1 / 2.4) * 1.055 - 0.055);

test("Main's output: both sides cover every pixel and write alpha 1; the shipped colour is its saturated sum to 1 / 2.2, ours its colour sRGB-encoded at gamma 1", { skip }, async () =>
{
    const c = wetCase(707, { light: LIGHTS[0] });
    const [ shippedTap, oursTap ] = await drawTile(c);
    const [ shippedOut, oursOut ] = await drawTile(c, { pass: "Main" });
    const result = { covered: [ 0, 0 ], alphaOne: [ 0, 0 ], shippedEncode: 0, oursEncode: 0, overOne: 0 };
    for (let p = 0; p < W * H; p++)
    {
        [ shippedOut, oursOut ].forEach((out, side) =>
        {
            if (out[p * 4] !== SENTINEL) result.covered[side]++;
            if (out[p * 4 + 3] === 1) result.alphaOne[side]++;
        });
        for (let k = 0; k < 3; k++)
        {
            const s = shippedTap[p * 4 + k], o = oursTap[p * 4 + k];
            if (s > 1) result.overOne++;
            result.shippedEncode = Math.max(result.shippedEncode, Math.abs(shippedOut[p * 4 + k] - Math.min(Math.max(s, 0), 1) ** (1 / 2.2)));
            result.oursEncode = Math.max(result.oursEncode, Math.abs(oursOut[p * 4 + k] - srgb(Math.max(o, 1e-35))));
        }
    }
    measured.push([ "output", 707, result ]);
    assert.deepEqual(result.covered, [ W * H, W * H ]);
    assert.deepEqual(result.alphaOne, [ W * H, W * H ]);
    assert.ok(result.shippedEncode <= 1e-5 && result.oursEncode <= 1e-5, `${result.shippedEncode}, ${result.oursEncode}`);
});

// ---------------------------------------------------------------- the dxt5n container
// Carbon's container holds the source hash in bytes 8-39.
const HASH = [ 8, 40 ];

/**
 * The byte offsets where two containers differ.
 *
 * @param {Uint8Array} a A container.
 * @param {Uint8Array} b The other.
 * @returns {number[]} The offsets.
 */
function differences(a, b)
{
    assert.equal(a.byteLength, b.byteLength);
    return Array.from({ length: a.byteLength }, (_, i) => i).filter(i => a[i] !== b[i]);
}

test("eyewetnessshader_dxt5n: our compiled container equals eyewetnessshader's but for its source hash, at every tier for both targets, as the shipped pair do", { skip }, async () =>
{
    const TARGETS = [ [ "WebGPU", Platform.PLATFORM_WEBGPU, CjsFxEffectCompilerWebGPU ], [ "WebGL2", Platform.PLATFORM_WEBGL2, CjsFxEffectCompilerWebGL2 ] ];
    const result = {};
    for (const [ target, platform, Compiler ] of TARGETS)
    {
        for (const shaderModel of [ 3, 4, 5 ])
        {
            const compile = effect =>
            {
                const factory = session =>
                {
                    const compiler = new Compiler(session);
                    return { Create: () => compiler.Create(), CompileEffect: (text, defines, out) => compiler.CompileEffect(text, defines, out) };
                };
                const defines = [ new Macro("PLATFORM", GetPlatformIdString(platform)), new Macro("SHADERMODEL", String(shaderModel)) ];
                const { bytes, messages } = CompileEffectFile(effect, { read: readLibraryFile, compilers: new Map([ [ platform, factory ] ]), defines });
                assert.deepEqual(messages, []);
                return bytes;
            };
            const found = differences(compile("/custom/interior/eyewetnessshader.fx"), compile("/custom/interior/eyewetnessshader_dxt5n.fx"));
            result[`ours ${target} ${shaderModel}`] = found.length;
            assert.ok(found.length > 0 && found.every(i => i >= HASH[0] && i < HASH[1]), `${target} ${shaderModel}: ${found.slice(0, 8)}`);
        }
    }
    const resources = await clientResources();
    for (const tier of [ "sm_lo", "sm_hi", "sm_depth" ])
    {
        const read = name => resources.Read(`res:/graphics/effect.dx11/managed/interior/avatar/${name}.${tier}`);
        const found = differences(await read("eyewetnessshader"), await read("eyewetnessshader_dxt5n"));
        result[`shipped ${tier}`] = found.length;
        assert.ok(found.length > 0 && found.every(i => i >= HASH[0] && i < HASH[1]), `shipped ${tier}: ${found.slice(0, 8)}`);
    }
    measured.push([ "dxt5n containers, differing bytes", "-", result ]);
});

// ---------------------------------------------------------------- negative controls
test("negative controls: our specular power or strength changed, our light in the opaque list alone, the lobe gated by N.L or the normal flipped on back faces, differ from the shipped stage", { skip }, async () =>
{
    const front = wetCase(808, { light: LIGHTS[0] });
    const lightBehind = wetCase(909, { light: LIGHTS[1] }, { lightBehind: true });
    const eyeBehind = wetCase(1010, { light: LIGHTS[0] }, { eyeBehind: true });
    assert.equal(compareTargets(...await drawTile(front)).overSpecular, 0);

    // The variants lit by the sun alone, against the shipped tap lit by the same light.
    const variants = {};
    for (const name of [ "Gated", "Flipped" ])
    {
        const own = ours.get(name).pixel;
        variants[name] = await pipeline(recordOursVS(own), own, { records: true });
    }
    const sunOnly = async (variant, c) =>
    {
        const { a } = await drawLit(c);
        const [ b ] = await draw(variants[variant], oursResources(ours.get(variant), c), { records: c.records });
        return compareTargets(a, b);
    };
    const controls = {
        power: compareTargets(...await drawTile({ ...front, ours: { EyeWetnessOptions: [ 0.7, 12, 0, 0 ] } })),
        strength: compareTargets(...await drawTile({ ...front, ours: { EyeWetnessOptions: [ 0.6, 8, 0, 0 ] } })),
        opaqueList: compareTargets(...await drawTile(front, { listType: 0 })),
        gated: await sunOnly("Gated", lightBehind),
        flipped: await sunOnly("Flipped", eyeBehind)
    };
    for (const [ name, r ] of Object.entries(controls))
    {
        measured.push([ `control: ${name}`, "-", r ]);
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}, ${r.overSpecular}`);
    }
});

test("report the measured differences", { skip }, () =>
{
    for (const [ name, seed, r ] of measured) console.log(`# ${name} ${seed}: ${JSON.stringify(r)}`);
});
