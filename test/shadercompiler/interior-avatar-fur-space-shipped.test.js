// The V5 space fur shells (custom/interior/skinnedavatarfurshells.fx and skinnedavatarfurshells_fast.fx,
// AvatarFurShells.fxh) against the shipped res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarfurshells
// .sm_depth (five passes) and skinnedavatarfurshells_fast.sm_depth (one pass), translated to WGSL by the format reader,
// on Dawn through support/skinSpaceDawn.js.
//
// Each shipped pass walks the coordinate four steps along the view toward the longest LengthTexture sample, turns it
// by FurGrainRotation (mirrored where MirrorGrain is 0 or more and u is 0.5 or more), reads FurTexture at UVScale, and
// lights it by each interior light's N.L along the interpolated normal as it is, times MaterialDiffuseColor, the
// light's colour and attenuation, the fur and length colours, doubled; no ambient, no cone or shadow. Passes 1-4 comb
// their coordinate by CombTexture and scale the alpha. The full effect's passes end in a filmic curve and a power of
// 1 / 2.2; the fast pass writes the colour as it is. Each discards alpha 0.02 or less.
// - Our real Main passes are compared, untapped: with fog off and gamma 1 ours writes LinearToSRGB( colour ) and the
//   shipped alpha, so each is checked against the sRGB encode of the shipped colour, tapped at the curve's input in the
//   full effect and as written in the fast one, and its alpha, over the same kept pixels.
// - The shipped side's terms are isolated: one interior light whose attenuation is exactly 1 (radius 1e6, falloff 64).
//   Ours: the sun of the shipped light's colour along it; or one local light in the transparent tile list, its colour
//   times its V5 falloff the shipped light's colour; or nothing (both sides black, the alpha alone).
// - The records' normals are scaled by 0.7 to 1.3, so the N.L along the normal as it is, not normalized, is compared;
//   the coordinate walk moves to the next LengthTexture texel at some pixels; FurTexture is read past 1 and wraps, so
//   both sides wrap (the shipped s0 and s1, our CombSampler and TextureSampler).
// - MirrorGrain on and off.
// - The vertex stages: on a skinned grid, our five shells' vertex stages give the shipped passes' varyings and
//   positions, gravityOffset and the displacement along the normal included.
// - skinnedavatarfurshells_fast_dxt5n's shipped stages are _fast's, byte for byte, so it takes our _fast entry.
// - Negative controls change one input of ours and must differ.
// Not compared: the LOD bias (the maps have one level, so the bias of each SampleBias, the same expression on both
// sides, picks nothing); the blend states.
//
// Game files are never committed: the shipped containers are read through tools-core's service and the file skips
// when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { getDevice, releaseDevice } from "./support/dawn.js";
import {
    W, H, SENTINEL, LIGHTS, direction, hash, texture, makeRecords, setup, translateShipped,
    draw, pipeline, uniformBuffer, registers, shippedResources, oursResources, RECORD_SHIPPED_VS,
    makeGrid, GRID_LAYOUT, sceneRegisters, dumpPS, SHIPPED_VARYINGS, OURS_VARYINGS
} from "./support/skinSpaceDawn.js";
import { clientResources } from "../support/clientResources.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarfurshells.sm_depth";
const SHIPPED_FAST = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarfurshells_fast.sm_depth";
const SHIPPED_FAST_DXT5N = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarfurshells_fast_dxt5n.sm_depth";
const PASSES = [ "Main", "Main/1", "Main/2", "Main/3", "Main/4" ];

/**
 * Our effect, plus a technique Tap (the first pass again), which the harness asks for.
 *
 * @param {string} entry The entry to include.
 * @returns {string} The effect.
 */
const tapSource = entry => `
#include "${entry}"

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 FurVS0();
        PixelShader = compile ps_5_0 FurPS0();
    }
}
`;

/**
 * A full shipped pass, writing the colour its filmic curve takes; its alpha and discard as they are.
 *
 * @param {string} pixel The translated stage.
 * @returns {string} The tapped stage.
 */
function tapCurve(pixel)
{
    // The curve's numerator: x * ( x * 0.22 + 0.03 ) + 0.002 (0x3b03126f).
    const curve = [ ...pixel.matchAll(/= \(\(vec3<f32>\((value\d+)\.x, \1\.y, \1\.z\) \* vec3<f32>\((value\d+)\.x, \2\.y, \2\.z\)\) \+ vec3<f32>\(bitcast<f32>\(0x3b03126fu\)/gu) ];
    assert.equal(curve.length, 1, "the curve's numerator");
    const gamma = [ ...pixel.matchAll(/let (value\d+): vec3<f32> = exp2\([^;]*\);/gu) ];
    assert.equal(gamma.length, 1, "the power of 1 / 2.2");
    return pixel.replace(gamma[0][0], `let ${gamma[0][1]}: vec3<f32> = ${curve[0][1]};`);
}

/**
 * The per-pixel maps: FurTexture, LengthTexture and CombTexture random, one level each.
 *
 * @param {number} seed The hash seed.
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} The texture views by name.
 */
function makeMaps(seed)
{
    const rgba = fill =>
    {
        const data = new Float32Array(W * H * 4);
        for (let p = 0; p < W * H; p++) data.set(fill(p % W, Math.floor(p / W)), p * 4);
        return texture("rgba32float", W, H, data, 16);
    };
    const r = (x, y, k) => hash(x, y, seed + k);
    const maps = {
        FurTexture: rgba((x, y) => [ 0.05 + 0.95 * r(x, y, 1), 0.05 + 0.95 * r(x, y, 2), 0.05 + 0.95 * r(x, y, 3), r(x, y, 4) ]),
        LengthTexture: rgba((x, y) => [ r(x, y, 5), 0.05 + 0.95 * r(x, y, 6), 0.05 + 0.95 * r(x, y, 7), 0.2 + 0.8 * r(x, y, 8) ]),
        CombTexture: rgba((x, y) => [ r(x, y, 9), r(x, y, 10), 0, 1 ])
    };
    return { maps, nanNormal: [] };
}

// The material, the same on both sides: the fur read 3.5 times across the map, turned 0.4 radians, mirrored; a strong
// parallax and comb so the walk and the comb move to the next texel at some pixels.
const MATERIAL = {
    TransformUV0: [ 0.1, -0.2, 1.3, 0.9 ],
    MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 1 ],
    UVScale: [ 3.5 ],
    AlphaMultiplier: [ 1.4 ],
    CombStrength: [ 2 ],
    FurGrainRotation: [ 0.4 ],
    MirrorGrain: [ 0 ],
    FurParallax: [ -0.004 ],
    gravityOffset: [ 0.02, -0.05, 0.01, 0 ]
};

// The shipped pixel stages' textures: FurTexture, LengthTexture, then in passes 1-4 CombTexture.
const SHIPPED_TEXTURES = [ "FurTexture", "LengthTexture", "CombTexture" ];

const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: "/custom/interior/interior-avatar-fur-space-tap.fx", source: tapSource("skinnedavatarfurshells.fx"), tapShipped: tapCurve, lit: "Main", material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
const measured = [];

// Each shipped pass tapped at its curve's input; a nearest sampler that wraps.
const shippedTaps = {};
let wrap;
if (!skip)
{
    for (let i = 0; i < PASSES.length; i++) shippedTaps[PASSES[i]] = await pipeline(RECORD_SHIPPED_VS, tapCurve(shipped.get(PASSES[i]).pixel), { records: true });
    wrap = (await getDevice()).createSampler({ magFilter: "nearest", minFilter: "nearest", mipmapFilter: "nearest", addressModeU: "repeat", addressModeV: "repeat" });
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
 * The shipped side's light block: one light (or none) at the case's light, its colour as given, radius 1e6, falloff 64.
 *
 * @param {object} c The case.
 * @param {{ color?: number[], count?: number }} [options] The colour and the count.
 * @returns {object} cb4.
 */
function shippedLight(c, { color = LIGHT_COLOR, count = 1 } = {})
{
    const lights = new Float32Array(79 * 4);
    new Int32Array(lights.buffer)[0] = count;
    lights.set([ ...c.light.position, 1e6, ...color, 64 ], 4);
    return { cb4: uniformBuffer(lights) };
}

/**
 * Our side's light inputs: the sun along the case's light with a colour, and one local light (or none) in every tile's
 * list of a type.
 *
 * @param {object} c The case.
 * @param {{ sunColor?: number[], light?: boolean, list?: number }} [options] The sun's colour, whether the local light
 *   is on, and its list (0 opaque, 1 transparent).
 * @returns {Promise<object>} cb2, LightBuffer and LightIndexBuffer.
 */
async function oursLights(c, { sunColor = [ 0, 0, 0 ], light = false, list = 1 } = {})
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
        "pixel:cb2": uniformBuffer(registers(118, { 12: [ ...direction(c.light), 0 ], 13: [ ...sunColor, 0 ], 14: [ 0, 0, 0, 0 ], 15: [ 0, 0, 0, 0 ], 17: [ W, H, 1, 0 ], 21: [ 0, 0, 1, 1 ] })),
        LightBuffer: storage(lightData),
        LightIndexBuffer: storage(index)
    };
}

// The lightings compared: our sun against the shipped light; our tile light against the shipped light at our falloff;
// nothing on either side.
const LIGHTINGS = {
    sun: { shipped: () => ({}), ours: { sunColor: LIGHT_COLOR } },
    tile: { shipped: c => ({ color: LIGHT_COLOR.map(v => v * falloff(c.light.distance, RADIUS)) }), ours: { light: true } },
    none: { shipped: () => ({ count: 0 }), ours: {} }
};

// ---------------------------------------------------------------- cases and comparisons
/**
 * A case: the maps and records whose normals lean toward the light or away from it, scaled by 0.7 to 1.3.
 *
 * @param {number} seed The seed.
 * @param {{ light?: object, cull?: number, material?: object, behind?: boolean }} [options] The options.
 * @returns {object} The case.
 */
function furCase(seed, { light = LIGHTS[0], cull = 1, material = {}, behind = false } = {})
{
    const toward = direction(light).map(v => (behind ? -v : v));
    const records = makeRecords(seed, toward);
    for (let p = 0; p < W * H; p++)
    {
        const s = 0.7 + 0.6 * hash(p % W, Math.floor(p / W), seed + 70);
        for (let k = 0; k < 3; k++) records[p * 32 + 8 + k] = Math.fround(records[p * 32 + 8 + k] * s);
    }
    return { light, cull, material, maps: makeMaps(seed).maps, records };
}

/**
 * The sRGB encode, in double precision.
 *
 * @param {number} v A linear value.
 * @returns {number} The encoded value.
 */
const encode = v => (v < 0.0031308 ? v * 12.92 : Math.pow(v, 1 / 2.4) * 1.055 - 0.055);

/**
 * Compares our output with the sRGB encode of the shipped colour, and the alphas, over the pixels both keep.
 *
 * @param {Float32Array} a The shipped colour and alpha.
 * @param {Float32Array} b Our output.
 * @returns {{ kept: number, covOnlyOne: number, nonFinite: number, maxRel: number, over: number, alphaAbs: number,
 *   lit: number }} The comparison: channels over 2e-5 relative plus 2e-6 counted; the kept pixels with colour.
 */
function compareEncoded(a, b)
{
    const r = { kept: 0, covOnlyOne: 0, nonFinite: 0, maxRel: 0, over: 0, alphaAbs: 0, lit: 0 };
    for (let p = 0; p < W * H; p++)
    {
        const keptA = a[p * 4] !== SENTINEL, keptB = b[p * 4] !== SENTINEL;
        if (keptA !== keptB) { r.covOnlyOne++; continue; }
        if (!keptA) continue;
        r.kept++;
        if (a[p * 4] > 0 || a[p * 4 + 1] > 0 || a[p * 4 + 2] > 0) r.lit++;
        for (let k = 0; k < 3; k++)
        {
            const x = encode(Math.max(a[p * 4 + k], 0)), y = b[p * 4 + k];
            if (!Number.isFinite(x) || !Number.isFinite(y)) { r.nonFinite++; continue; }
            const d = Math.abs(x - y), m = Math.max(Math.abs(x), Math.abs(y));
            if (m > 1e-4) r.maxRel = Math.max(r.maxRel, d / m);
            if (d > 2e-5 * m + 2e-6) r.over++;
        }
        r.alphaAbs = Math.max(r.alphaAbs, Math.abs(a[p * 4 + 3] - b[p * 4 + 3]));
    }
    return r;
}

/**
 * Draws a case through a shipped pass (tapped where the full effect has a curve) and our pass of the same name.
 *
 * @param {object} c The case.
 * @param {string} pass The pass.
 * @param {object} lighting One of LIGHTINGS.
 * @param {{ shippedEntry?: object, shippedPass?: object, oursEntry?: object, oursPass?: object }} [sides] Other sides
 *   to draw, the fast effect's.
 * @returns {Promise<object>} The comparison.
 */
async function drawPass(c, pass, lighting, sides = {})
{
    const shippedEntry = sides.shippedEntry ? sides.shippedEntry : shippedTaps[pass];
    const shippedPass = sides.shippedPass ? sides.shippedPass : shipped.get(pass);
    const oursEntry = sides.oursEntry ? sides.oursEntry : pipelines[`ours${pass}`];
    const oursPass = sides.oursPass ? sides.oursPass : ours.get(pass);
    const [ a ] = await draw(shippedEntry, { ...shippedResources(shippedPass, c), ...shippedLight(c, lighting.shipped(c)), "pixel:s0": wrap, "pixel:s1": wrap }, { records: c.records });
    const [ b ] = await draw(oursEntry, { ...oursResources(oursPass, c), ...await oursLights(c, lighting.ours), CombSampler: wrap, TextureSampler: wrap }, { records: c.records });
    return compareEncoded(a, b);
}

/**
 * Asserts a comparison keeps the same pixels, some of them, within 2e-5 relative after the encode, alpha to 1e-6.
 *
 * @param {string} name The case.
 * @param {object} r The comparison.
 */
function assertMatch(name, r)
{
    assert.equal(r.covOnlyOne, 0, name);
    assert.ok(r.kept > 100, `${name}: ${r.kept} pixels kept`);
    assert.equal(r.nonFinite, 0, name);
    assert.equal(r.over, 0, `${name}: largest difference ${r.maxRel} relative`);
    assert.ok(r.alphaAbs <= 1e-6, `${name}: alpha off by ${r.alphaAbs}`);
}

// ---------------------------------------------------------------- tests
test("the full effect, each of its five passes, lit by the sun or a tile light against the shipped light, in front and behind, and unlit: our output is the encode of the shipped colour, alpha equal, the same pixels kept", { skip }, async () =>
{
    for (let i = 0; i < PASSES.length; i++)
    {
        const pass = PASSES[i];
        for (const [ seed, light, cull, behind ] of [ [ 101, LIGHTS[0], 1, false ], [ 202, LIGHTS[1], -1, true ] ])
        {
            const names = Object.keys(LIGHTINGS);
            for (let j = 0; j < names.length; j++)
            {
                const r = await drawPass(furCase(seed + i, { light, cull, behind }), pass, LIGHTINGS[names[j]]);
                const name = `${pass}, ${names[j]}, ${behind ? "behind" : "in front"}`;
                measured.push([ name, seed + i, r ]);
                assertMatch(name, r);
                if (names[j] === "none") assert.equal(r.lit, 0, name);
                else assert.ok(r.lit > (behind ? 50 : r.kept / 3), `${name}: ${r.lit} of ${r.kept} lit`);
            }
        }
    }
});

test("MirrorGrain off and a larger turn, every pass: our output is the encode of the shipped colour", { skip }, async () =>
{
    for (let i = 0; i < PASSES.length; i++)
    {
        const r = await drawPass(furCase(303 + i, { material: { MirrorGrain: [ -1 ], FurGrainRotation: [ 1.1 ] } }), PASSES[i], LIGHTINGS.sun);
        measured.push([ `${PASSES[i]}, MirrorGrain -1`, 303 + i, r ]);
        assertMatch(PASSES[i], r);
    }
});

test("the fast effect, its one pass written as it is: our output is the encode of the shipped colour, lit by the sun or a tile light and unlit; _fast_dxt5n's stages are _fast's", { skip }, async () =>
{
    const resources = await clientResources();
    const fastDxt5n = translateShipped(await resources.Read(SHIPPED_FAST_DXT5N), SHIPPED_FAST_DXT5N);
    const fullPass0 = shipped.get("Main");
    const fast = await setup({ shipped: SHIPPED_FAST, path: "/custom/interior/interior-avatar-furfast-space-tap.fx", source: tapSource("skinnedavatarfurshells_fast.fx"), tapShipped: pixel => pixel, lit: "Main", material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
    assert.deepEqual([ ...fast.shipped.keys() ], [ "Main" ]);
    assert.deepEqual([ ...fastDxt5n.keys() ], [ "Main" ]);
    assert.equal(fastDxt5n.get("Main").vertex, fast.shipped.get("Main").vertex);
    assert.equal(fastDxt5n.get("Main").pixel, fast.shipped.get("Main").pixel);
    assert.equal(fast.shipped.get("Main").vertex, fullPass0.vertex);
    assert.ok(fast.ours.has("Main") && !fast.ours.has("Main/1"));
    const sides = { shippedEntry: fast.pipelines.shippedMain, shippedPass: fast.shipped.get("Main"), oursEntry: fast.pipelines.oursMain, oursPass: fast.ours.get("Main") };
    for (const [ seed, light, cull, behind ] of [ [ 404, LIGHTS[0], 1, false ], [ 505, LIGHTS[1], -1, true ] ])
    {
        const names = Object.keys(LIGHTINGS);
        for (let j = 0; j < names.length; j++)
        {
            const r = await drawPass(furCase(seed, { light, cull, behind }), "Main", LIGHTINGS[names[j]], sides);
            const name = `fast, ${names[j]}, ${behind ? "behind" : "in front"}`;
            measured.push([ name, seed, r ]);
            assertMatch(name, r);
        }
    }
    // A control: ours against the full effect's first pass, which ends in its curve, differs.
    const control = await drawPass(furCase(404), "Main", LIGHTINGS.sun, { ...sides, shippedEntry: await pipeline(RECORD_SHIPPED_VS, fullPass0.pixel, { records: true }), shippedPass: fullPass0 });
    measured.push([ "fast against the full first pass's output", 404, control ]);
    assert.ok(control.over > 100, `${control.over} channels over`);
});

test("negative controls: our turn, mirroring, parallax, scale, comb or alpha multiplier changed, or our light in the opaque list alone, differ from the shipped stage", { skip }, async () =>
{
    // The fast setup above replaced the harness's state: set up the full effect again.
    const full = await setup({ shipped: SHIPPED, path: "/custom/interior/interior-avatar-fur-space-tap.fx", source: tapSource("skinnedavatarfurshells.fx"), tapShipped: tapCurve, lit: "Main", material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
    const c = furCase(606);
    const sides = pass => ({ shippedEntry: shippedTaps[pass], shippedPass: full.shipped.get(pass), oursEntry: full.pipelines[`ours${pass}`], oursPass: full.ours.get(pass) });
    assertMatch("control", await drawPass(c, "Main/1", LIGHTINGS.sun, sides("Main/1")));
    const controls = [
        [ "turn", await drawPass({ ...c, ours: { FurGrainRotation: [ 0.6 ] } }, "Main", LIGHTINGS.sun, sides("Main")) ],
        [ "mirroring", await drawPass({ ...c, ours: { MirrorGrain: [ -1 ] } }, "Main", LIGHTINGS.sun, sides("Main")) ],
        [ "parallax", await drawPass({ ...c, ours: { FurParallax: [ 0.004 ] } }, "Main", LIGHTINGS.sun, sides("Main")) ],
        [ "scale", await drawPass({ ...c, ours: { UVScale: [ 4.5 ] } }, "Main", LIGHTINGS.sun, sides("Main")) ],
        [ "comb", await drawPass({ ...c, ours: { CombStrength: [ 4 ] } }, "Main/2", LIGHTINGS.sun, sides("Main/2")) ],
        [ "alpha multiplier", await drawPass({ ...c, ours: { AlphaMultiplier: [ 1.1 ] } }, "Main/1", LIGHTINGS.sun, sides("Main/1")) ]
    ];
    // Our light in the opaque list alone: the transparent-list walk does not find it.
    const [ a ] = await draw(shippedTaps.Main, { ...shippedResources(full.shipped.get("Main"), c), ...shippedLight(c, LIGHTINGS.tile.shipped(c)), "pixel:s0": wrap, "pixel:s1": wrap }, { records: c.records });
    const [ b ] = await draw(full.pipelines.oursMain, { ...oursResources(full.ours.get("Main"), c), ...await oursLights(c, { light: true, list: 0 }), CombSampler: wrap, TextureSampler: wrap }, { records: c.records });
    controls.push([ "opaque list", compareEncoded(a, b) ]);
    for (let i = 0; i < controls.length; i++)
    {
        const [ name, r ] = controls[i];
        measured.push([ name, 606, r ]);
        assert.ok(r.over > 100 || r.covOnlyOne > 20 || r.alphaAbs > 1e-2, `${name}: ${r.over} channels over, ${r.covOnlyOne} pixels kept on one side`);
    }
});

// ---------------------------------------------------------------- vertex stages on a skinned grid
/**
 * Draws the skinned grid through every shipped pass's vertex stage and ours, and compares the varyings over the pixels
 * both cover.
 *
 * @param {object} full The full effect's setup.
 * @param {number[]} gravity The gravityOffset both sides take.
 * @returns {Promise<{ coverageMismatch: number, compared: number, moved: number, passes: Object<string, object> }>} The
 *   pixels covered by one side, compared, and moved from the first pass; and each pass's largest difference
 *   (relative to the larger of 1 and the shipped value), where it is, the pixels it covers and the pixels with a varying
 *   over 2e-6.
 */
async function gridVaryings(full, gravity)
{
    const grid = makeGrid();
    const scene = sceneRegisters();
    const rows = (matrix, first) => Object.fromEntries(matrix.map((r, i) => [ first + i, r ]));
    const lastJoints = Object.fromEntries(Object.entries(scene.joints).map(([ r, v ]) => [ 240 + +r, v ]));
    const vertexConstants = technique =>
    {
        const { constants, defaults } = technique.vertexConstants;
        const data = new Float32Array(Math.max(4, Math.ceil(defaults.byteLength / 16) * 4));
        new Uint8Array(data.buffer).set(defaults.subarray(0, Math.min(defaults.byteLength, data.byteLength)));
        for (let i = 0; i < constants.length; i++)
        {
            const value = constants[i].name === "gravityOffset" ? gravity : MATERIAL[constants[i].name];
            if (value) data.set(value.map(Math.fround), constants[i].offset / 4);
        }
        return uniformBuffer(data);
    };
    const geometry = { vertexBuffer: grid.buffer, vertexCount: grid.count };
    const result = { coverageMismatch: 0, compared: 0, moved: 0, passes: {} };
    let firstWorld = null;
    for (let i = 0; i < PASSES.length; i++)
    {
        const pass = PASSES[i];
        const shippedVS = { "vertex:cb0": vertexConstants(full.shipped.get(pass)), cb1: uniformBuffer(registers(10, { ...rows(scene.inverseView, 0), ...rows(scene.viewProjection, 6) })), cb3: uniformBuffer(registers(212, { ...scene.joints, ...rows(scene.world, 207) })) };
        const oursVS = { "vertex:cb0": vertexConstants(full.ours.get(pass)), cb1: uniformBuffer(registers(46, { ...rows(scene.inverseView, 0), ...rows(scene.viewProjection, 4), ...rows(scene.viewProjection, 28) })), cb3: uniformBuffer(registers(475, { ...scene.joints, ...rows(scene.world, 231), ...lastJoints, ...rows(scene.world, 471) })) };
        const own = { worst: 0, covered: 0, at: null, pixels: [] };
        for (const names of [ [ "uv", "n" ], [ "t", "b" ], [ "e", "p" ] ])
        {
            const a = await draw(await pipeline(full.shipped.get(pass).vertex, dumpPS(SHIPPED_VARYINGS, names), { buffers: GRID_LAYOUT, targets: 2 }), shippedVS, geometry);
            const b = await draw(await pipeline(full.ours.get(pass).vertex, dumpPS(OURS_VARYINGS, names), { buffers: GRID_LAYOUT, targets: 2 }), oursVS, geometry);
            for (let target = 0; target < 2; target++)
            {
                const width = names[target] === "uv" || names[target] === "e" ? 4 : 3;
                for (let p = 0; p < W * H; p++)
                {
                    const coveredA = a[target][p * 4] !== SENTINEL, coveredB = b[target][p * 4] !== SENTINEL;
                    if (coveredA !== coveredB) { result.coverageMismatch++; continue; }
                    if (!coveredA) continue;
                    result.compared++;
                    let over = false;
                    for (let k = 0; k < width; k++)
                    {
                        const d = Math.abs(a[target][p * 4 + k] - b[target][p * 4 + k]) / Math.max(1, Math.abs(a[target][p * 4 + k]));
                        if (d > own.worst) { own.worst = d; own.at = [ `${names[target]}.${"xyzw"[k]}`, p, a[target][p * 4 + k], b[target][p * 4 + k] ]; }
                        if (d > 2e-6) over = true;
                    }
                    if (over && !own.pixels.includes(p)) own.pixels.push(p);
                    if (names[0] === "uv" && target === 0) own.covered++;
                }
            }
            // The shells' world positions move from the first pass's.
            if (names[0] === "e")
            {
                if (i === 0) firstWorld = a[1];
                else for (let p = 0; p < W * H; p++) if (a[1][p * 4] !== SENTINEL && firstWorld[p * 4] !== SENTINEL && Math.abs(a[1][p * 4 + 1] - firstWorld[p * 4 + 1]) > 1e-3) result.moved++;
            }
        }
        result.passes[pass] = own;
    }
    return result;
}

// The shells add the push along the normal and gravityOffset in the shipped order (normal first, then the offset),
// so that pixels on a fold of the grid, where two pushed layers meet, resolve to the same surface on both sides.
test("our five shells' vertex stages give the shipped passes' varyings and positions on a skinned grid: with and without gravityOffset, to 2e-6", { skip }, async () =>
{
    const full = await setup({ shipped: SHIPPED, path: "/custom/interior/interior-avatar-fur-space-tap.fx", source: tapSource("skinnedavatarfurshells.fx"), tapShipped: tapCurve, lit: "Main", material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
    const still = await gridVaryings(full, [ 0, 0, 0, 0 ]);
    const pulled = await gridVaryings(full, MATERIAL.gravityOffset);
    measured.push([ "shell varyings, no gravityOffset", 0, still ], [ "shell varyings, gravityOffset", 0, pulled ]);
    for (const r of [ still, pulled ])
    {
        assert.ok(r.compared > 10000, `${r.compared} pixels compared`);
        assert.equal(r.coverageMismatch, 0);
    }
    for (let i = 0; i < PASSES.length; i++)
    {
        const pass = PASSES[i];
        assert.ok(still.passes[pass].worst < 2e-6, `${pass}, no gravityOffset: ${still.passes[pass].worst}`);
        assert.ok(pulled.passes[pass].worst < 2e-6, `${pass}: ${pulled.passes[pass].worst}`);
    }
    assert.ok(pulled.moved > 500, `${pulled.moved} pixels moved by the shells`);
});

test("report the measured differences", { skip }, () =>
{
    for (let i = 0; i < measured.length; i++)
    {
        const [ name, seed, r ] = measured[i];
        console.log(`# ${name} ${seed}: ${JSON.stringify(r)}`);
    }
});
