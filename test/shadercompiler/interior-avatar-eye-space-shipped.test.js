// The V5 space eye shader (custom/interior/eyeshader.fx) against the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/eyeshader.sm_depth (its three tiers share their bytecode),
// translated to WGSL by the format reader, on Dawn through support/skinSpaceDawn.js.
//
// - The BRDF: one light of the same direction and colour on both sides. The shipped side has one interior light
//   whose attenuation, spot and spot-shadow terms are exactly 1 and no ambient; ours has the sun (sun scale 1, no
//   shadow), no tile lights and no ambient, environment or SH. Both read every varying from one storage record per
//   pixel, and every map at that pixel's texel, so both see the same bits. The colour compared is the one before the
//   output: the shipped stage is tapped at the sum its saturate takes, before its power of 1 / 2.2; ours through
//   GetEyeShaderSpaceColor in a test technique. The diffuse, the caustic lobe, the specular and the reflection are
//   compared each on its own (EyeOptions and the light's colour turn the others off) and lit together, with normals
//   leaning toward the light and away from it.
// - Every record's texture coordinate sits 0.45 of a texel from its texel's centre, so the parallaxed DiffuseMap read
//   lands on the next texel at some pixels and on the same texel at the rest.
// - The reflection's weight: the shipped stage sums it over its interior lights, ours over the sun and the tile's
//   lights. With one light, with several, and with lights out of range, which the shipped stage counts in slot 4 and
//   on, and ours does not (the marked departure).
// - The sun's scale and shadow on the reflection's weight: ours at sun scale z and sun shadow s against the shipped
//   stage's one light under a spot shadow of z * s, which scales that light's share of the weight as ours scales the
//   sun's.
// - The ambient's normal: ours with the environment map and SH on, against the ambient computed here along the shipped
//   stage's bumped normal, since no shipped input reaches it (the shipped ambient reads no normal).
// - The lower-eye mask on both sides of its threshold; the ambient and MaterialDiffuseColor; CE-291.
// - Negative controls change one input of ours and must differ.
// - Main has no clip: the shipped Main and our Main and Depth cover every pixel.
// - The Main vertex stage on a skinned grid: its shipped bytecode is this effect's alone, though ours calls
//   SkinVertex.fxh's shared body. Picking (SkinPicking.fxh) is the shipped space V5 Picking's; its own test
//   covers it.
//
// Game files are never committed: the shipped container is read through tools-core's service and the file skips when
// it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { getDevice, releaseDevice } from "./support/dawn.js";
import {
    W, H, SENTINEL, DIFFUSE_TOLERANCE, LIGHTS, direction, hash, texture, makeRecords, setup, drawLit, litCase,
    draw, pipeline, uniformBuffer, registers, localConstants, shippedResources, oursResources,
    makeGrid, GRID_LAYOUT, sceneRegisters, dumpPS, SHIPPED_VARYINGS, OURS_VARYINGS
, characterObjectData } from "./support/skinSpaceDawn.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/eyeshader.sm_depth";
const EFFECT = "/custom/interior/interior-avatar-eye-space-tap.fx";

// Our effect, plus a technique whose pixel stage writes the colour Main has before fog and output.
const SOURCE = `
#include "eyeshader.fx"

float4 EyeShaderTapPS( SkinVSOutput input ) : SV_Target0
{
    EyeShaderSurface surface = GetEyeShaderSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( GetEyeShaderSpaceColor( surface, input.worldPosition, input.position.xy ), 1.0 );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 EyeShaderVS();
        PixelShader = compile ps_5_0 EyeShaderTapPS();
    }
}
`;

/**
 * The shipped Main pixel stage, writing the sum its saturate takes (the reflection plus the ambient and the lights),
 * before its power of 1 / 2.2.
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

// EyeReflectionCube's face size; one mip.
const CUBE_SIZE = 8;

/**
 * SpecularMap's texel at a pixel: random colour (or none), alpha in [0.05, 0.95).
 *
 * @param {number} seed The hash seed.
 * @param {number} x The texel x.
 * @param {number} y The texel y.
 * @param {boolean} specular Whether it has colour.
 * @returns {number[]} The texel.
 */
const specularTexel = (seed, x, y, specular) => [ ...(specular ? [ hash(x, y, seed + 21), hash(x, y, seed + 22), hash(x, y, seed + 23) ] : [ 0, 0, 0 ]), 0.05 + 0.9 * hash(x, y, seed + 24) ];

/**
 * The per-pixel maps this effect reads: NormalMap, SpecularMap and DiffuseMap random, and a cube of random texels.
 * Every 37th pixel's normal map is (0.99, 0.99), whose decoded xy has length above 1, so its z is the max's 0.
 *
 * @param {number} seed The hash seed.
 * @param {{ specular?: boolean, specularColor?: (rgb: number[]) => number[] }} options Whether SpecularMap has colour
 *   (else only its alpha), and what its colour is made of the random one (itself by default).
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} The texture views by name; no pixel has the CE-284 normal.
 */
function makeMaps(seed, { specular = true, specularColor = rgb => rgb } = {})
{
    const rgba = fill =>
    {
        const data = new Float32Array(W * H * 4);
        for (let p = 0; p < W * H; p++) data.set(fill(p % W, Math.floor(p / W), p), p * 4);
        return texture("rgba32float", W, H, data, 16);
    };
    const r = (x, y, k) => hash(x, y, seed + k);
    const cube = new Float32Array(CUBE_SIZE * CUBE_SIZE * 6 * 4);
    for (let i = 0; i < CUBE_SIZE * CUBE_SIZE * 6; i++) cube.set([ 0.05 + 0.95 * hash(i, 0, seed + 32), 0.05 + 0.95 * hash(i, 0, seed + 33), 0.05 + 0.95 * hash(i, 0, seed + 34), 1 ], i * 4);
    const maps = {
        NormalMap: rgba((x, y, p) => (p % 37 === 0 ? [ 0.99, 0.99, 0, 1 ] : [ 0.1 + 0.8 * r(x, y, 4), 0.1 + 0.8 * r(x, y, 5), 0, 1 ])),
        SpecularMap: rgba((x, y) =>
        {
            const texel = specularTexel(seed, x, y, specular);
            return [ ...specularColor(texel.slice(0, 3)), texel[3] ];
        }),
        DiffuseMap: rgba((x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), r(x, y, 28) ]),
        EyeReflectionCube: texture("rgba32float", CUBE_SIZE, CUBE_SIZE, cube, 16, { layers: 6, dimension: "cube" })
    };
    return { maps, nanNormal: [] };
}

// The material, the same on both sides: every term on, a specular power of 60 at most, a caustic power of 20.
const MATERIAL = {
    MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 1 ],
    EyeOptions: [ 0.5, 1, 1.1347, 2.0662 ],
    EyeOptions2: [ 60, 20, 3.6074, 0 ]
};

// The shipped Main pixel stage's textures, t0 on: the three material maps, the four spot shadow maps held at 1, the
// noise map at 0.3, and the cube.
const SHIPPED_TEXTURES = [ "NormalMap", "SpecularMap", "DiffuseMap", "one", "one", "one", "one", "noise", "EyeReflectionCube" ];

const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: EFFECT, lit: "Main", source: SOURCE, tapShipped: tapSaturate, material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
const measured = [];

// Each term on its own: EyeOptions keeps one of them (x the reflection, y the diffuse, z the specular, w the caustic).
const DIFFUSE_ONLY = { EyeOptions: [ 0, 1, 0, 0 ] };
const CAUSTIC_ONLY = { EyeOptions: [ 0, 0, 0, 2.0662 ] };
const SPECULAR_ONLY = { EyeOptions: [ 0, 0, 1.1347, 0 ] };

/**
 * The records moved 0.45 of a texel toward +u and +v, so a parallax shift of more than 0.05 of a texel reads the next
 * DiffuseMap texel, and every other map still reads the pixel's own.
 *
 * @param {Float32Array} records The records.
 * @returns {Float32Array} The moved records.
 */
function offsetRecords(records)
{
    const moved = records.slice();
    for (let p = 0; p < W * H; p++)
    {
        moved[p * 32 + 4] += 0.45 / W;
        moved[p * 32 + 5] += 0.45 / H;
    }
    return moved;
}

/**
 * A lit case with offset records, whose normals lean toward the light, or away from it.
 *
 * @param {number} seed The seed.
 * @param {object} options As litCase's.
 * @param {boolean} [behind] Whether normals lean away from the light.
 * @returns {import("./support/skinSpaceDawn.js").SkinCase} The case.
 */
function eyeCase(seed, options, behind = false)
{
    const c = litCase(seed, options);
    return { ...c, records: offsetRecords(behind ? makeRecords(seed, direction(c.light).map(v => -v)) : c.records) };
}

/**
 * How many pixels' interpolated normals face away from the case's light.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @returns {number} The pixels.
 */
function facingAway(c)
{
    const l = direction(c.light);
    let count = 0;
    for (let p = 0; p < W * H; p++)
    {
        const n = c.records.subarray(p * 32 + 8, p * 32 + 11);
        if (n[0] * l[0] + n[1] * l[1] + n[2] * l[2] < 0) count++;
    }
    return count;
}

/**
 * Compares two colour targets, as the harness does, over the pixels a mask keeps.
 *
 * @param {Float32Array} a The shipped side's colour.
 * @param {Float32Array} b Our side's colour.
 * @param {(p: number) => boolean} [keep] The pixels to compare; all by default.
 * @returns {{ cases: number, nonFinite: number, maxAbs: number, maxRel: number, overSpecular: number, differing: number }}
 *   The comparison, with the pixels whose colours differ by more than 1e-5 relative.
 */
function compareTargets(a, b, keep = () => true)
{
    const r = { cases: 0, nonFinite: 0, maxAbs: 0, maxRel: 0, overSpecular: 0, differing: 0 };
    for (let p = 0; p < W * H; p++)
    {
        if (!keep(p) || a[p * 4] === SENTINEL || b[p * 4] === SENTINEL) continue;
        r.cases++;
        let differs = false;
        for (let c = 0; c < 3; c++)
        {
            const x = a[p * 4 + c], y = b[p * 4 + c];
            if (!Number.isFinite(x) || !Number.isFinite(y)) { r.nonFinite++; continue; }
            const d = Math.abs(x - y), m = Math.max(Math.abs(x), Math.abs(y));
            r.maxAbs = Math.max(r.maxAbs, d);
            if (m > 1e-4) r.maxRel = Math.max(r.maxRel, d / m);
            if (d > 2e-4 * m + 1e-6) r.overSpecular++;
            if (d > 1e-5 * m + 1e-7) differs = true;
        }
        if (differs) r.differing++;
    }
    return r;
}

// ---------------------------------------------------------------- lights for the reflection's weight
const LIGHT_COLOR = [ 1.3, 0.9, 0.6 ];

/**
 * The shipped stage's light block: the lights in order, each with falloff 64 and the spot cosines 3 and 2 of the
 * harness's light (so in range its attenuation and spot term are exactly 1), and slots 0-3 shadowed through the spot
 * maps held at 1, so a slot-0-3 light is shadowed exactly when it is out of its radius.
 *
 * @param {{ position: number[], radius: number, color: number[] }[]} lights The lights.
 * @returns {GPUBuffer} cb4.
 */
function shippedLights(lights)
{
    const data = new Float32Array(79 * 4);
    new Int32Array(data.buffer)[0] = lights.length;
    lights.forEach((light, i) => data.set([ ...light.position, light.radius, ...light.color, 64, 0, 0, 3, 2 ], (1 + 6 * i) * 4));
    for (let k = 0; k < 4; k++) data.set([ 0, 0, 0, 0.5, 0, 0, 0, 0.5, 0, 0, 0, 0, 0, 0, 0, 1 ], (63 + 4 * k) * 4);
    return uniformBuffer(data);
}

/**
 * Our side's light inputs: the sun, and the tile's opaque lights, every tile listing all of them. Each tile light
 * affects surfaces, has no spot, profile, inner radius or shadow, and its colour is as given.
 *
 * @param {number[]} sunDirection The sun's direction.
 * @param {number[]} sunColor The sun's colour.
 * @param {{ position: number[], radius: number, color: number[] }[]} tiles The tile lights.
 * @returns {Promise<object>} The resources by name: cb2, LightBuffer and LightIndexBuffer.
 */
async function oursLights(sunDirection, sunColor, tiles)
{
    const device = await getDevice();
    const storage = data =>
    {
        const buffer = device.createBuffer({ size: Math.max(16, data.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(buffer, 0, data);
        return buffer;
    };
    // PerLightData: position and radius; colour and flags (LIGHT_FLAG_AFFECTS_SURFACE); direction, all 0.
    const lightData = new Float32Array(Math.max(1, tiles.length) * 12);
    tiles.forEach((light, i) =>
    {
        lightData.set([ ...light.position, light.radius, ...light.color ], i * 12);
        new Uint32Array(lightData.buffer)[i * 12 + 7] = 1 << 16;
    });
    // 16-pixel tiles, ( W / 16 ) x ( H / 16 ); each head's opaque entry names node HEADS, and node HEADS + 2i holds
    // light i and the next node, 0 at the end.
    const tileCount = Math.ceil(W / 16) * Math.ceil(H / 16);
    const HEADS = tileCount * 3;
    const index = new Uint32Array(HEADS + 2 * tiles.length + 4);
    for (let t = 0; t < tileCount && tiles.length; t++) index[t * 3] = HEADS;
    tiles.forEach((_, i) => index.set([ i, i + 1 < tiles.length ? HEADS + 2 * (i + 1) : 0 ], HEADS + 2 * i));
    return {
        "pixel:cb2": uniformBuffer(registers(118, { 12: [ ...sunDirection, 0 ], 13: [ ...sunColor, 0 ], 14: [ 0, 0, 0, 0 ], 15: [ 0, 0, 0, 0 ], 17: [ W, H, 1, 0 ], 21: [ 0, 0, 1, 1 ] })),
        LightBuffer: storage(lightData),
        LightIndexBuffer: storage(index)
    };
}

/**
 * Draws both sides with given light inputs.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @param {GPUBuffer} cb4 The shipped side's light block.
 * @param {object} lights Our side's light inputs, as oursLights gives them.
 * @returns {Promise<[Float32Array, Float32Array]>} The shipped and our colours.
 */
async function drawLights(c, cb4, lights)
{
    const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main"), c), cb4 }, { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...lights }, { records: c.records });
    return [ a, b ];
}

// ---------------------------------------------------------------- tests
test("each term on its own matches the shipped stage's, lit from in front and from behind: the diffuse to 1e-6, the caustic and specular lobes within the specular tolerance", { skip }, async () =>
{
    for (const [ seed, light, cull, behind ] of [ [ 101, LIGHTS[0], 1, false ], [ 202, LIGHTS[1], -1, true ] ])
    {
        for (const [ term, material ] of [ [ "diffuse", DIFFUSE_ONLY ], [ "caustic", CAUSTIC_ONLY ], [ "specular", SPECULAR_ONLY ] ])
        {
            const c = eyeCase(seed, { light, cull, material }, behind);
            const { all, b } = await drawLit(c);
            const lit = Array.from({ length: W * H }, (_, p) => b[p * 4] > 0 || b[p * 4 + 1] > 0 || b[p * 4 + 2] > 0).filter(Boolean).length;
            measured.push([ `${term}, ${behind ? "behind" : "in front"}`, seed, { ...all, lit, facingAway: facingAway(c) } ]);
            assert.equal(all.cases, W * H);
            assert.equal(all.covOnlyOne, 0);
            assert.equal(all.nonFinite, 0);
            assert.ok(lit > 50, `${term}: ${lit} pixels lit`);
            if (term === "diffuse") assert.ok(all.maxAbs <= DIFFUSE_TOLERANCE, `diffuse differs by ${all.maxAbs}`);
            else assert.equal(all.overSpecular, 0, `${term}: largest differences ${all.maxRel} relative, ${all.maxAbs} absolute`);
        }
        const c = eyeCase(seed, { light, cull }, behind);
        const away = facingAway(c);
        assert.ok(behind ? away > W * H / 2 : away < W * H / 4, `${away} pixels face away`);
    }
});

test("the specular is not gated by N.L: lit from behind, pixels the diffuse and caustic leave black take the lobe, on both sides alike", { skip }, async () =>
{
    const c = eyeCase(303, { light: LIGHTS[1], cull: 1 }, true);
    const specular = await drawLit({ ...c, material: SPECULAR_ONLY });
    const rest = await drawLit({ ...c, material: { EyeOptions: [ 0, 1, 0, 2.0662 ] } });
    let behind = 0;
    for (let p = 0; p < W * H; p++)
    {
        const dark = [ 0, 1, 2 ].every(k => rest.a[p * 4 + k] === 0);
        if (dark && [ 0, 1, 2 ].some(k => specular.a[p * 4 + k] > 1e-4)) behind++;
    }
    measured.push([ "specular from behind", 303, { ...specular.all, behind } ]);
    assert.ok(behind > 50, `${behind} pixels lit by the lobe alone`);
    assert.equal(specular.all.overSpecular, 0);
});

test("lit together, ours matches the shipped stage within the specular tolerance, at a specular power of 60 and at the shipped default's 500, in front and behind", { skip }, async () =>
{
    for (const [ seed, light, cull, behind, material ] of [
        [ 404, LIGHTS[0], 1, false, {} ],
        [ 505, LIGHTS[1], -1, true, {} ],
        [ 606, LIGHTS[0], 1, false, { EyeOptions2: [ 500, 50, 3.6074, 0 ] } ]
    ])
    {
        const c = eyeCase(seed, { light, cull, material }, behind);
        const { all } = await drawLit(c);
        measured.push([ `lit together, ${behind ? "behind" : "in front"}${material.EyeOptions2 ? ", powers 500 and 50" : ""}`, seed, all ]);
        assert.equal(all.cases, W * H);
        assert.equal(all.nonFinite, 0);
        assert.equal(all.overSpecular, 0, `largest differences ${all.maxRel} relative, ${all.maxAbs} absolute`);
    }
});

test("the parallax: the lights' DiffuseMap read moves to the next texel where the shipped stage's does; read unmoved, ours differs there", { skip }, async () =>
{
    const c = eyeCase(707, { light: LIGHTS[0], cull: 1, material: DIFFUSE_ONLY });
    const { all, a } = await drawLit(c);
    // Ours, given the records at their texels' centres: a shift under half a texel never leaves the texel.
    const centred = litCase(707, { light: LIGHTS[0], cull: 1, material: DIFFUSE_ONLY });
    const [ b ] = await draw(pipelines.oursTap, oursResources(ours.get("Tap"), centred), { records: centred.records });
    const unmoved = compareTargets(a, b);
    measured.push([ "parallax", 707, { all, moved: unmoved.differing } ]);
    assert.ok(all.maxAbs <= DIFFUSE_TOLERANCE, `diffuse differs by ${all.maxAbs}`);
    assert.ok(unmoved.differing > 100 && unmoved.differing < W * H, `${unmoved.differing} pixels read the next texel`);
});

test("the reflection's weight with one light: ours, from the sun, matches the shipped stage's from its one light", { skip }, async () =>
{
    // The lights' colours 0, so only the reflection is left: saturate( shadow * EyeOptions.y * N.L ) * EyeOptions.x * R.
    const c = eyeCase(808, { light: LIGHTS[0], cull: 1, material: { EyeOptions: [ 0.8, 0.6, 1.1347, 2.0662 ] } });
    const [ a, b ] = await drawLights(c, shippedLights([ { position: LIGHTS[0].position, radius: 1e6, color: [ 0, 0, 0 ] } ]), await oursLights(direction(LIGHTS[0]), [ 0, 0, 0 ], []));
    const r = compareTargets(a, b);
    const lit = Array.from({ length: W * H }, (_, p) => a[p * 4] > 0).filter(Boolean).length;
    measured.push([ "reflection, one light", 808, { ...r, lit } ]);
    assert.equal(r.cases, W * H);
    assert.ok(lit > 500, `${lit} pixels reflect`);
    assert.ok(r.maxRel <= 2e-6 && r.maxAbs <= 1e-6, `largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
});

test("the reflection's weight with several lights: ours, from the sun and two tile lights, matches the shipped stage's from three, saturated after the sum", { skip }, async () =>
{
    const c = eyeCase(909, { light: LIGHTS[0], cull: 1 });
    const others = [ LIGHTS[1], { position: [ 2, -1, 2 ], distance: 3 } ];
    const dark = [ 0, 0, 0 ];
    // The lights' colours 0, so only the reflection is left; EyeOptions.y as given.
    const run = async y =>
    {
        const weighted = { ...c, material: { EyeOptions: [ 0.8, y, 1.1347, 2.0662 ] } };
        return drawLights(weighted, shippedLights([ LIGHTS[0], ...others ].map(l => ({ position: l.position, radius: 1e6, color: dark }))),
            await oursLights(direction(LIGHTS[0]), dark, others.map(l => ({ position: l.position, radius: 1e6, color: dark }))));
    };
    const [ a, b ] = await run(0.8);
    const r = compareTargets(a, b);
    // Where the sum is under 1, halving EyeOptions.y halves the reflection; where saturate holds it at 1, less.
    const [ half ] = await run(0.4);
    let saturated = 0, reflecting = 0;
    for (let p = 0; p < W * H; p++)
    {
        if (a[p * 4] <= 1e-6) continue;
        reflecting++;
        if (a[p * 4] / half[p * 4] < 1.999) saturated++;
    }
    measured.push([ "reflection, three lights", 909, { ...r, reflecting, saturated } ]);
    assert.ok(saturated > 50 && saturated < reflecting - 50, `${saturated} of ${reflecting} pixels saturated`);
    assert.ok(r.maxRel <= 2e-6 && r.maxAbs <= 1e-6, `largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
});

test("the reflection's weight with lights out of range: the shipped stage counts slot 4 at full strength and slots 1-3 not at all; ours counts none (the marked departure)", { skip }, async () =>
{
    const c = eyeCase(1010, { light: LIGHTS[0], cull: 1, material: { EyeOptions: [ 0.8, 0.45, 1.1347, 2.0662 ] } });
    const dark = [ 0, 0, 0 ];
    const out = LIGHTS[1];
    const slot = (light, radius) => ({ position: light.position, radius, color: dark });
    // In range: radius 1e6. Out of range: radius 1, under the lights' distances of 3.
    const shippedOut = shippedLights([ slot(LIGHTS[0], 1e6), slot(out, 1), slot(out, 1), slot(out, 1), slot(out, 1) ]);
    const shippedInRange = shippedLights([ slot(LIGHTS[0], 1e6), slot(out, 1e6) ]);
    const shippedOne = shippedLights([ slot(LIGHTS[0], 1e6) ]);
    const lights = await oursLights(direction(LIGHTS[0]), dark, [ slot(out, 1), slot(out, 1), slot(out, 1), slot(out, 1) ]);

    const [ a, b ] = await drawLights(c, shippedOut, lights);
    const [ inRange ] = await drawLights(c, shippedInRange, lights);
    const [ one ] = await drawLights(c, shippedOne, lights);
    const shippedCountsSlot4 = compareTargets(a, inRange);
    const oursCountsNone = compareTargets(one, b);
    const departure = compareTargets(a, b);
    measured.push([ "reflection, out of range", 1010, { shippedCountsSlot4, oursCountsNone, departure } ]);
    // The shipped stage: four out-of-range copies of a light (slots 1-4) count as one in range; only slot 4 counts.
    assert.ok(shippedCountsSlot4.maxRel <= 2e-6 && shippedCountsSlot4.maxAbs <= 1e-6, `slot 4: ${shippedCountsSlot4.maxRel}`);
    // Ours: as the shipped stage with the in-range light alone.
    assert.ok(oursCountsNone.maxRel <= 2e-6 && oursCountsNone.maxAbs <= 1e-6, `ours: ${oursCountsNone.maxRel}`);
    // So the two differ wherever the out-of-range light faces the diffuse normal and the sum is not already saturated.
    assert.ok(departure.differing > 100, `${departure.differing} pixels differ`);
});

test("the lower-eye mask: below the threshold the lobe is full, above it gone, between it smooth, on both sides alike", { skip }, async () =>
{
    const c = eyeCase(1111, { light: LIGHTS[1], cull: 1, material: SPECULAR_ONLY });
    const diffuse = await drawLit({ ...c, material: DIFFUSE_ONLY });
    const specular = await drawLit(c);
    // The interpolated world normal's y, as the stage normalizes it; 1e-4 clear of the thresholds.
    const y = p =>
    {
        const n = c.records.subarray(p * 32 + 8, p * 32 + 11);
        return n[1] / Math.hypot(n[0], n[1], n[2]);
    };
    const bands = { full: p => y(p) <= -0.1 - 1e-4, gone: p => y(p) >= 0.2 + 1e-4, between: p => y(p) > -0.1 + 1e-4 && y(p) < 0.2 - 1e-4 };
    const result = {};
    for (const [ band, keep ] of Object.entries(bands))
    {
        const lit = side => Array.from({ length: W * H }, (_, p) => keep(p) && [ 0, 1, 2 ].some(k => side[p * 4 + k] > 0)).filter(Boolean).length;
        result[band] = {
            pixels: Array.from({ length: W * H }, (_, p) => keep(p)).filter(Boolean).length,
            specularLit: [ lit(specular.a), lit(specular.b) ],
            specular: compareTargets(specular.a, specular.b, keep),
            diffuse: compareTargets(diffuse.a, diffuse.b, keep)
        };
    }
    measured.push([ "lower-eye mask", 1111, result ]);
    for (const band of Object.values(result))
    {
        assert.ok(band.pixels > 50, `${band.pixels} pixels`);
        assert.equal(band.specular.overSpecular, 0);
        assert.ok(band.diffuse.maxAbs <= DIFFUSE_TOLERANCE, `diffuse differs by ${band.diffuse.maxAbs}`);
    }
    assert.deepEqual(result.gone.specularLit, [ 0, 0 ]);
    assert.ok(result.full.specularLit[0] > 50 && result.full.specularLit[1] === result.full.specularLit[0]);
    assert.ok(result.between.specularLit[0] > 10);
});

test("CE-291: the caustic tint is SpecularMap raised to 2.2 on both sides, not the map as sampled", { skip }, async () =>
{
    const seed = 1212;
    const c = eyeCase(seed, { light: LIGHTS[0], cull: 1, material: CAUSTIC_ONLY });
    const { all, a, b } = await drawLit(c);
    // Ours given the map raised to 1 / 2.2: its tint is then the map as sampled, a single decode.
    const single = { ...c, maps: makeMaps(seed, { specularColor: rgb => rgb.map(v => Math.fround(v) ** (1 / 2.2)) }).maps };
    const [ s ] = await draw(pipelines.oursTap, oursResources(ours.get("Tap"), single), { records: c.records });
    // Where the lobe is lit, the double decode over the single is the map's colour raised to 1.2.
    let worstRatio = 0, compared = 0, differs = 0;
    for (let p = 0; p < W * H; p++)
    {
        const texel = specularTexel(seed, p % W, Math.floor(p / W), true);
        for (let k = 0; k < 3; k++)
        {
            if (s[p * 4 + k] <= 1e-4 || texel[k] < 0.05) continue;
            compared++;
            const ratio = b[p * 4 + k] / s[p * 4 + k];
            worstRatio = Math.max(worstRatio, Math.abs(ratio / Math.fround(texel[k]) ** 1.2 - 1));
            if (Math.abs(ratio - 1) > 0.05) differs++;
        }
    }
    measured.push([ "CE-291", seed, { ...all, compared, differs, worstRatio } ]);
    assert.equal(all.overSpecular, 0, `largest differences ${all.maxRel} relative, ${all.maxAbs} absolute`);
    assert.ok(compared > 500 && differs > compared / 2, `${differs} of ${compared} channels differ from a single decode`);
    assert.ok(worstRatio <= 1e-4, `the ratio is off the map's colour raised to 1.2 by ${worstRatio}`);
    assert.ok(a.some(v => v > 0));
});

test("the ambient: the shipped scene ambient and our AmbientColor of the same linear value give the same colour, tinted by MaterialDiffuseColor alone", { skip }, async () =>
{
    // The shipped stage raises its scene ambient to 2.2; ours reads AmbientColor as it is, with the environment map's
    // weight (AmbientColor.a) 0 and the SH 0. The ambient reads DiffuseMap unmoved, the lights moved.
    const scene = [ 0.6, 0.45, 0.3 ];
    const linear = scene.map(v => Math.fround(v) ** 2.2);
    const c = eyeCase(1313, { light: LIGHTS[0], cull: 1 });
    const shippedBound = { ...shippedResources(shipped.get("Main"), c), cb2: uniformBuffer(registers(15, { 4: [ ...scene, 0 ], 9: [ 0, 0, 0, c.cull ], 14: [ 0, 0, 1, 1 ] })) };
    const oursCb2 = ambient => uniformBuffer(registers(118, { 12: [ ...direction(c.light), 0 ], 13: [ ...LIGHT_COLOR, 0 ], 14: [ ...ambient, 0 ], 15: [ 0, 0, 0, 0 ], 17: [ W, H, 1, 0 ], 21: [ 0, 0, 1, 1 ] }));
    const [ a ] = await draw(pipelines.shippedTap, shippedBound, { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), "pixel:cb2": oursCb2(linear), "pixel:cb4": characterObjectData({ ambient: [ ...linear, 0 ] }) }, { records: c.records });
    // Negative control: our MaterialDiffuseColor changed, with the ambient on.
    const tinted = { ...c, ours: { MaterialDiffuseColor: [ 0.5, 0.8, 0.9, 1 ] } };
    const [ d ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), tinted), "pixel:cb2": oursCb2(linear), "pixel:cb4": characterObjectData({ ambient: [ ...linear, 0 ] }) }, { records: c.records });
    // With no ambient, the same change leaves our colour as it was, bit for bit: the lights' albedo has no tint.
    const [ unlit ] = await draw(pipelines.oursTap, oursResources(ours.get("Tap"), c), { records: c.records });
    const [ unlitTinted ] = await draw(pipelines.oursTap, oursResources(ours.get("Tap"), tinted), { records: c.records });
    // The ambient's share of the shipped colour, so the comparison is not of the lights alone.
    const [ lightsOnly ] = await draw(pipelines.shippedTap, shippedResources(shipped.get("Main"), c), { records: c.records });
    let worst = 0, worstTinted = 0, smallestShare = Infinity;
    for (let p = 0; p < W * H; p++)
    {
        for (let k = 0; k < 3; k++)
        {
            const x = a[p * 4 + k];
            worst = Math.max(worst, Math.abs(x - b[p * 4 + k]) / x);
            worstTinted = Math.max(worstTinted, Math.abs(x - d[p * 4 + k]) / x);
            smallestShare = Math.min(smallestShare, (x - lightsOnly[p * 4 + k]) / x);
        }
    }
    const untinted = compareTargets(unlit, unlitTinted);
    measured.push([ "ambient", 1313, { worst, worstTinted, smallestShare, untintedMaxAbs: untinted.maxAbs } ]);
    assert.ok(smallestShare > 0.001, `the ambient's smallest share ${smallestShare}`);
    assert.ok(worst <= 2e-4, `ambient differs by ${worst} relative`);
    assert.ok(worstTinted > 1e-2, `tinted: ${worstTinted}`);
    assert.equal(untinted.maxAbs, 0);
});

// ---------------------------------------------------------------- the sun's scale and shadow, and the ambient's normal
/**
 * A 1x1 map of one value.
 *
 * @param {number} value The value.
 * @returns {GPUTextureView} The view.
 */
const solidMap = value => texture("rgba32float", 1, 1, new Float32Array([ value, value, value, value ]), 16);

/**
 * The shipped side's resources with one light of colour 0 under a spot shadow of k / 25: SpotlightShadow0 a 5x5 map
 * whose first k texels pass the depth compare (1) and the rest fail (0), NoiseMap 0 so the taps are not rotated, and
 * invShadowSize 0.2, so the 25 taps around the projection (0.5, 0.5) land one on each texel's centre.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @param {number} k The taps that pass.
 * @returns {object} The resources by name.
 */
function shippedSpotShadow(c, k)
{
    const data = new Float32Array(25 * 4);
    data.fill(1, 0, k * 4);
    return {
        ...shippedResources(shipped.get("Main"), c),
        cb2: uniformBuffer(registers(15, { 4: [ 0, 0, 0, 0 ], 9: [ 0, 0, 0, c.cull ], 14: [ 0, 0, 0.2, 1 ] })),
        cb4: shippedLights([ { position: c.light.position, radius: 1e6, color: [ 0, 0, 0 ] } ]),
        t3: texture("rgba32float", 5, 5, data, 16),
        t7: solidMap(0)
    };
}

/**
 * Our side's resources with the sun of colour 0 along the case's light, no tile lights, the sun scale z and the sun's
 * shadow s.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @param {number} z CharacterSpaceSceneData.z.
 * @param {number} s EveSpaceSceneShadowMap's value.
 * @returns {Promise<object>} The resources by name.
 */
async function oursSun(c, z, s)
{
    const tap = ours.get("Tap");
    return {
        ...oursResources(tap, c),
        ...await oursLights(direction(c.light), [ 0, 0, 0 ], []),
        "pixel:cb0": uniformBuffer(localConstants(tap, tap.pixel, { ...MATERIAL, ...c.material, CharacterSpaceSceneData: [ c.cull, 1, 1, 0 ] })),
        "pixel:cb4": characterObjectData({ sun: [ 1, 1, 1, z ] }),
        EveSpaceSceneShadowMap: solidMap(s)
    };
}

test("the sun's scale and shadow on the reflection's weight: ours at sun scale z and sun shadow s matches the shipped stage's one light under a spot shadow of z * s", { skip }, async () =>
{
    // The lights' colours 0, so only the reflection is left: saturate( shadow * EyeOptions.y * N.L ) * EyeOptions.x * R.
    // EyeOptions.y 0.6 keeps the weight under 1, so its saturate holds nothing, with z and s or without them.
    const c = eyeCase(1515, { light: LIGHTS[0], cull: 1, material: { EyeOptions: [ 0.8, 0.6, 1.1347, 2.0662 ] } });
    const drawBoth = async (k, z, s) =>
    {
        const [ a ] = await draw(pipelines.shippedTap, shippedSpotShadow(c, k), { records: c.records });
        const [ b ] = await draw(pipelines.oursTap, await oursSun(c, z, s), { records: c.records });
        return [ a, b ];
    };
    // The shipped stage unshadowed: where it reflects, and its own response to its shadow, k / 25 of this.
    const [ full ] = await drawBoth(25, 1, 1);
    const reflecting = Array.from({ length: W * H }, (_, p) => full[p * 4] > 1e-4).filter(Boolean).length;
    const results = [];
    for (const [ name, k, z, s ] of [
        [ "sun scale 0", 0, 0, 1 ],
        [ "sun scale 0.4", 10, 0.4, 1 ],
        [ "sun shadow 0.4", 10, 1, 0.4 ],
        [ "sun scale 0.5, shadow 0.8", 10, 0.5, 0.8 ]
    ])
    {
        const [ a, b ] = await drawBoth(k, z, s);
        let linear = 0;
        for (let p = 0; p < W * H; p++)
        {
            for (let ch = 0; ch < 3; ch++)
            {
                if (full[p * 4 + ch] > 1e-4) linear = Math.max(linear, Math.abs(a[p * 4 + ch] / full[p * 4 + ch] - k / 25));
            }
        }
        const r = compareTargets(a, b);
        results.push([ name, r, linear ]);
        measured.push([ `reflection, ${name}`, 1515, { ...r, reflecting, linear } ]);
    }
    assert.ok(reflecting > 500, `${reflecting} pixels reflect`);
    for (const [ name, r, linear ] of results)
    {
        assert.equal(r.cases, W * H);
        assert.ok(linear <= 1e-5, `${name}: the shipped reflection is off k / 25 of the unshadowed by ${linear}`);
        assert.ok(r.maxRel <= 2e-6 && r.maxAbs <= 1e-6, `${name}: largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
    }
});

// EveSpaceSceneEnvMap's faces, +X, -X, +Y, -Y, +Z and -Z, one colour each.
const ENV_FACES = [ [ 0.9, 0.2, 0.1 ], [ 0.1, 0.8, 0.3 ], [ 0.2, 0.3, 0.9 ], [ 0.6, 0.6, 0.1 ], [ 0.3, 0.1, 0.5 ], [ 0.7, 0.4, 0.8 ] ];
// The object's SH, as EvaluateShLighting reads it: rows 0-2 each channel's linear band and constant, rows 3-5 each
// channel's xy, yz, zz and zx terms, row 6 the x * x - y * y term.
const SH = [ [ 0.3, 0.5, -0.2, 0.9 ], [ -0.4, 0.2, 0.3, 0.8 ], [ 0.1, -0.3, 0.4, 0.7 ], [ 0.05, -0.04, 0.03, 0.02 ], [ -0.03, 0.05, 0.02, -0.04 ], [ 0.04, 0.02, -0.05, 0.03 ], [ 0.03, -0.02, 0.04, 0 ] ];
// AmbientColor: rgb, and in a the environment map's weight.
const AMBIENT = [ 0.05, 0.04, 0.03, 0.7 ];

/**
 * A pixel's bumped normal as the shipped stage builds it: the normal map decoded with its biases, its xy scaled, on the
 * normalized interpolated frame. Scale 1 gives the shading normal Nc; EyeOptions2.z gives the diffuse's Nd.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case, with centred records.
 * @param {number} seed The maps' seed.
 * @param {number} p The pixel.
 * @param {number} scale The scale of the decoded xy.
 * @returns {number[]} The unit normal.
 */
function bumpedNormal(c, seed, p, scale)
{
    const x = p % W, y = Math.floor(p / W);
    const texel = p % 37 === 0 ? [ 0.99, 0.99 ] : [ 0.1 + 0.8 * hash(x, y, seed + 4), 0.1 + 0.8 * hash(x, y, seed + 5) ];
    const tx = (Math.fround(texel[0]) + 0.0175) * 2 - 1, ty = (Math.fround(texel[1]) + 0.01) * 2 - 1;
    const tz = Math.sqrt(Math.max(1 - (tx * tx + ty * ty), 0));
    const unit = v => v.map(e => e / Math.hypot(...v));
    const [ n, t, b ] = [ 8, 12, 16 ].map(o => unit(Array.from(c.records.subarray(p * 32 + o, p * 32 + o + 3))));
    return unit([ 0, 1, 2 ].map(k => -(tx * scale) * c.cull * t[k] + ty * scale * b[k] + tz * n[k]));
}

/**
 * The environment map's face a direction samples: its largest component's axis and sign.
 *
 * @param {number[]} n The direction.
 * @returns {number} The face.
 */
function envFace(n)
{
    const [ ax, ay, az ] = n.map(Math.abs);
    if (ax >= ay && ax >= az) return n[0] > 0 ? 0 : 1;
    return ay >= az ? (n[1] > 0 ? 2 : 3) : (n[2] > 0 ? 4 : 5);
}

/**
 * The ambient light along a normal: AmbientColor, the environment map weighted by AmbientColor.a, and the SH over pi.
 *
 * @param {number[]} n The unit normal.
 * @returns {number[]} The light.
 */
function ambientAlong(n)
{
    const [ x, y, z ] = n;
    const quadratic = [ y * x, z * y, z * z, x * z ];
    const dot = (row, v) => row.reduce((sum, e, i) => sum + e * v[i], 0);
    return [ 0, 1, 2 ].map(k =>
    {
        const sh = Math.max(dot(SH[k], [ x, y, z, 1 ]) + dot(SH[3 + k], quadratic) + SH[6][k] * (x * x - y * y), 0);
        return AMBIENT[k] + ENV_FACES[envFace(n)][k] * AMBIENT[3] + sh / Math.PI;
    });
}

test("the ambient reads the shading normal Nc, not the diffuse's: ours with the environment map and SH on matches the ambient computed along Nc", { skip }, async () =>
{
    // No shipped input reaches this: the shipped ambient reads no normal. The expected colour is computed here from the
    // shipped stage's bumped normal (the normal map with its biases on the normalized frame), the scene's ambient, the
    // environment map's face along that normal and the SH, times DiffuseMap at the pixel and MaterialDiffuseColor.
    // The sun's colour 0 and EyeOptions.x 0 leave the ambient alone; EyeOptions2.z 3.6074 sets Nd apart from Nc.
    const envMap = texture("rgba32float", 1, 1, new Float32Array(ENV_FACES.flatMap(rgb => [ ...rgb, 1 ])), 16, { layers: 6, dimension: "cube" });
    const results = [];
    for (const [ seed, cull ] of [ [ 1616, 1 ], [ 1717, -1 ] ])
    {
        const c = litCase(seed, { light: LIGHTS[0], cull, material: { EyeOptions: [ 0, 0.6, 1.1347, 2.0662 ] } });
        const [ b ] = await draw(pipelines.oursTap, {
            ...oursResources(ours.get("Tap"), c),
            "pixel:cb2": uniformBuffer(registers(118, { 12: [ ...direction(c.light), 0 ], 13: [ 0, 0, 0, 0 ], 14: AMBIENT, 15: [ 0, 0, 0, 0 ], 17: [ W, H, 1, 0 ], 21: [ 0, 0, 1, 1 ] })),
            "pixel:cb4": uniformBuffer(registers(24, { ...SH, 7: AMBIENT, 8: [ 0, 2.2, 0, 0 ], 9: [ 1, 1, 1, 1 ], 10: [ 1, 1, 1, 1 ], 11: [ 1, 1, 1, 1 ], 12: [ 1, 1, 1, 1 ], 13: [ 1, 0, 0, 0 ], 14: [ 1, 1, 0, 0 ] })),
            EveSpaceSceneEnvMap: envMap
        }, { records: c.records });
        // Pixels whose Nc lies within 0.1% of a cube edge are left out: which face the sampler takes there is not decided.
        let compared = 0, worst = 0, worstNd = 0, apart = 0, facesApart = 0;
        for (let p = 0; p < W * H; p++)
        {
            const nc = bumpedNormal(c, seed, p, 1), nd = bumpedNormal(c, seed, p, MATERIAL.EyeOptions2[2]);
            const sorted = nc.map(Math.abs).sort((u, v) => v - u);
            if (sorted[1] >= 0.999 * sorted[0]) continue;
            compared++;
            const x = p % W, y = Math.floor(p / W);
            const albedo = [ 0, 1, 2 ].map(k => Math.fround(0.05 + 0.9 * hash(x, y, seed + 25 + k)) * Math.fround(MATERIAL.MaterialDiffuseColor[k]));
            const along = ambientAlong(nc).map((v, k) => v * albedo[k]), alongNd = ambientAlong(nd).map((v, k) => v * albedo[k]);
            if (envFace(nc) !== envFace(nd)) facesApart++;
            let differs = false;
            for (let k = 0; k < 3; k++)
            {
                worst = Math.max(worst, Math.abs(b[p * 4 + k] - along[k]) / along[k]);
                worstNd = Math.max(worstNd, Math.abs(b[p * 4 + k] - alongNd[k]) / alongNd[k]);
                if (Math.abs(alongNd[k] - along[k]) > 1e-3 * along[k]) differs = true;
            }
            if (differs) apart++;
        }
        results.push([ seed, compared, worst, apart, facesApart ]);
        measured.push([ `ambient normal, cull ${cull}`, seed, { compared, worst, worstNd, apart, facesApart } ]);
    }
    for (const [ seed, compared, worst, apart, facesApart ] of results)
    {
        assert.ok(compared > W * H * 0.9, `${seed}: ${compared} pixels compared`);
        // Along Nd the expected ambient differs from Nc's at most pixels, and at some by the environment map's face.
        assert.ok(apart > compared / 2 && facesApart > 50, `${seed}: Nc and Nd apart at ${apart} pixels, ${facesApart} by face`);
        assert.ok(worst <= 1e-4, `${seed}: the ambient differs by ${worst} relative`);
    }
});

test("negative controls: our diffuse normal scale, our caustic power, our view mirrored, or our sun turned, differ from the shipped stage", { skip }, async () =>
{
    const c = eyeCase(404, { light: LIGHTS[0], cull: 1 });
    assert.equal((await drawLit(c)).all.overSpecular, 0);
    const controls = {
        scale: (await drawLit({ ...c, ours: { EyeOptions2: [ 60, 20, 1, 0 ] } })).all,
        caustic: (await drawLit({ ...c, ours: { EyeOptions2: [ 60, 10, 3.6074, 0 ] } })).all,
        mirrored: (await drawLit({ ...c, oursCull: -1 })).all,
        turned: (await drawLit({ ...c, sunDirection: direction(LIGHTS[1]) })).all
    };
    for (const [ name, r ] of Object.entries(controls))
    {
        measured.push([ name, 404, r ]);
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}`);
    }
});

test("nothing is clipped: the shipped Main, and our Main and Depth, cover every pixel", { skip }, async () =>
{
    const c = eyeCase(1414, { light: LIGHTS[0], cull: 1 });
    const covered = target => Array.from({ length: W * H }, (_, p) => target[p * 4] !== SENTINEL).filter(Boolean).length;
    const [ shippedMain ] = await draw(pipelines.shippedMain, shippedResources(shipped.get("Main"), c), { records: c.records });
    const [ oursMain ] = await draw(pipelines.oursMain, oursResources(ours.get("Main"), c), { records: c.records });
    const [ oursDepth ] = await draw(pipelines.oursDepth, oursResources(ours.get("Depth"), c), { records: c.records });
    measured.push([ "coverage", 1414, { shippedMain: covered(shippedMain), oursMain: covered(oursMain), oursDepth: covered(oursDepth) } ]);
    for (const target of [ shippedMain, oursMain, oursDepth ]) assert.equal(covered(target), W * H);
});

// ---------------------------------------------------------------- vertex stages on a skinned grid
test("our Main vertex stage gives the shipped one's varyings on a skinned grid, 0 in TEXCOORD0.zw, and no velocity where nothing moved", { skip }, async () =>
{
    const grid = makeGrid();
    const scene = sceneRegisters();
    const transform = [ 0.1, -0.2, 1.3, 0.9 ];

    const shippedVS = { cb1: registers(10, { ...Object.fromEntries(scene.inverseView.map((r, i) => [ i, r ])), ...Object.fromEntries(scene.viewProjection.map((r, i) => [ 6 + i, r ])) }),
        cb3: registers(212, { ...scene.joints, ...Object.fromEntries(scene.world.map((r, i) => [ 207 + i, r ])) }) };
    const oursFrame = () => registers(46, { ...Object.fromEntries(scene.inverseView.map((r, i) => [ i, r ])), ...Object.fromEntries(scene.viewProjection.map((r, i) => [ 4 + i, r ])), ...Object.fromEntries(scene.viewProjection.map((r, i) => [ 28 + i, r ])) });
    const oursObject = moved =>
    {
        const last = moved ? scene.world.map((r, i) => (i === 3 ? [ r[0] + 0.05, r[1] - 0.04, r[2], r[3] ] : r)) : scene.world;
        const lastJoints = Object.fromEntries(Object.entries(scene.joints).map(([ r, v ]) => [ 240 + +r, v ]));
        return registers(475, { ...scene.joints, ...Object.fromEntries(scene.world.map((r, i) => [ 231 + i, r ])), ...lastJoints, ...Object.fromEntries(last.map((r, i) => [ 471 + i, r ])) });
    };

    const shippedBound = { "vertex:cb0": uniformBuffer(registers(1, { 0: transform })), cb1: uniformBuffer(shippedVS.cb1), cb3: uniformBuffer(shippedVS.cb3) };
    const oursBound = { "vertex:cb0": uniformBuffer(registers(1, { 0: transform })), cb1: uniformBuffer(oursFrame()), cb3: uniformBuffer(oursObject(false)) };
    const geometry = { vertexBuffer: grid.buffer, vertexCount: grid.count };

    let worst = 0;
    let coverageMismatch = 0;
    let zw = 0;
    for (const names of [ [ "uv", "n" ], [ "t", "b" ], [ "e", "p" ] ])
    {
        const a = await draw(await pipeline(shipped.get("Main").vertex, dumpPS(SHIPPED_VARYINGS, names), { buffers: GRID_LAYOUT, targets: 2 }), shippedBound, geometry);
        const b = await draw(await pipeline(ours.get("Main").vertex, dumpPS(OURS_VARYINGS, names), { buffers: GRID_LAYOUT, targets: 2 }), oursBound, geometry);
        for (let target = 0; target < 2; target++)
        {
            const width = names[target] === "uv" || names[target] === "e" ? 4 : 3;
            for (let p = 0; p < W * H; p++)
            {
                const coveredA = a[target][p * 4] !== SENTINEL, coveredB = b[target][p * 4] !== SENTINEL;
                if (coveredA !== coveredB) { coverageMismatch++; continue; }
                if (!coveredA) continue;
                for (let c = 0; c < width; c++)
                {
                    const x = a[target][p * 4 + c], y = b[target][p * 4 + c];
                    worst = Math.max(worst, Math.abs(x - y) / Math.max(1, Math.abs(x)));
                }
                if (names[target] === "uv")
                {
                    assert.deepEqual([ a[target][p * 4 + 2], a[target][p * 4 + 3], b[target][p * 4 + 2], b[target][p * 4 + 3] ], [ 0, 0, 0, 0 ]);
                    zw++;
                }
            }
        }
        if (names[0] === "uv") assert.ok(a[0].filter((v, i) => i % 4 === 0 && v !== SENTINEL).length > 500);
    }
    measured.push([ "varyings", 0, { worst, coverageMismatch, zw } ]);
    assert.ok(worst < 2e-6, `varyings differ by ${worst}`);
    assert.equal(coverageMismatch, 0);

    // Our Main, with last frame's joints, world and view projection those of this frame: no velocity; with last
    // frame's world moved: velocity.
    const main = await pipeline(ours.get("Main").vertex, ours.get("Main").pixel, { buffers: GRID_LAYOUT, targets: 2 });
    const frame = { "pixel:cb2": uniformBuffer(registers(118, { 17: [ W, H, 1, 0 ], 21: [ 0, 0, 1, 1 ] })) };
    const still = await draw(main, { ...oursBound, ...frame }, geometry);
    const moved = await draw(main, { ...oursBound, cb3: uniformBuffer(oursObject(true)), ...frame }, geometry);
    const stillCovered = still[1].filter((v, i) => i % 4 === 0 && v !== SENTINEL);
    assert.ok(stillCovered.length > 500);
    assert.ok(stillCovered.every(v => v === 0));
    assert.ok(still[1].every((v, i) => i % 4 !== 1 || v === 0 || v === SENTINEL));
    const movedCount = moved[1].filter((v, i) => i % 4 === 0 && v !== SENTINEL && v !== 0).length;
    assert.ok(movedCount > 500, `${movedCount} moving pixels`);
});

test("report the measured differences", { skip }, () =>
{
    for (const [ name, seed, r ] of measured) console.log(`# ${name} ${seed}: ${JSON.stringify(r)}`);
});
