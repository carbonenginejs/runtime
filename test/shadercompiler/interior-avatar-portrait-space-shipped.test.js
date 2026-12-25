// The V5 space portrait BRDF (custom/interior/portraitbasic.fx) against the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/portraitbasic.sm_depth (its three tiers share their bytecode),
// translated to WGSL by the format reader, on Dawn through support/skinSpaceDawn.js.
//
// - The BRDF: one light of the same direction and colour on both sides. The shipped side has one interior light
//   whose attenuation, spot and spot-shadow terms are exactly 1 and no ambient; ours has the sun (sun scale 1, no
//   shadow), no tile lights and no ambient, environment or SH. Both read every varying from one storage record per
//   pixel, and every map at that pixel's texel, so both see the same bits. The colour compared is the one before the
//   output: the shipped stage is tapped at the sum its saturate takes, before its power of 1 / 2.2; ours through
//   GetPortraitBasicSpaceColor in a test technique. Normals lean toward the light in some cases and away from it in
//   others, so the ungated specular is reached from behind the surface.
// - The ambient: the shipped scene ambient against our AmbientColor of the same linear value, scaled on both sides by
//   the diffuse weight and ShadingOptions.x.
// - The 0^0 quirk: where the specular power is 0 and N.H is 0 or less, the shipped lobe is 0^0, NaN. Recorded and compared.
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
import { releaseDevice } from "./support/dawn.js";
import {
    W, H, SENTINEL, DIFFUSE_TOLERANCE, LIGHTS, direction, hash, texture, makeRecords, setup, drawLit, litCase,
    draw, pipeline, uniformBuffer, registers, shippedResources, oursResources,
    makeGrid, GRID_LAYOUT, sceneRegisters, dumpPS, SHIPPED_VARYINGS, OURS_VARYINGS
, characterObjectData } from "./support/skinSpaceDawn.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/portraitbasic.sm_depth";
const EFFECT = "/custom/interior/interior-avatar-portrait-space-tap.fx";

// Our effect, plus a technique whose pixel stage writes the colour Main has before fog and output.
const SOURCE = `
#include "portraitbasic.fx"

float4 PortraitBasicTapPS( SkinVSOutput input ) : SV_Target0
{
    PortraitBasicSurface surface = GetPortraitBasicSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( GetPortraitBasicSpaceColor( surface, input.worldPosition, input.position.xy ), 1.0 );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 PortraitBasicVS();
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

// Every ZERO_POWER-th pixel has SpecularMap.a 0 where a case asks for it: a specular power of 0 (the 0^0 quirk).
const ZERO_POWER = 5;

/**
 * The per-pixel maps this effect reads: NormalMap, SpecularMap and DiffuseMap, random. Every 37th pixel's normal map
 * is (0.99, 0.99), whose decoded xy has length above 1, so its z is the max's 0.
 *
 * @param {number} seed The hash seed.
 * @param {{ specular?: boolean, zeroPower?: boolean }} options Whether SpecularMap has colour (else only its alpha), and
 *   whether every ZERO_POWER-th pixel's alpha is 0 (else every alpha is at least 0.05).
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} The texture views by name; no pixel has the CE-284 normal.
 */
function makeMaps(seed, { specular = true, zeroPower = false } = {})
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
        SpecularMap: rgba((x, y, p) => [ ...(specular ? [ r(x, y, 21), r(x, y, 22), r(x, y, 23) ] : [ 0, 0, 0 ]), zeroPower && p % ZERO_POWER === 0 ? 0 : 0.05 + 0.9 * r(x, y, 24) ]),
        DiffuseMap: rgba((x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), r(x, y, 28) ])
    };
    return { maps, nanNormal: [] };
}

// The material, the same on both sides. MaterialSpecularCurve.y is the teeth's 400 in one case.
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

const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: EFFECT, lit: "Main", source: SOURCE, tapShipped: tapSaturate, material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
const measured = [];

/**
 * A lit case whose normals lean away from the light, so most pixels have the light behind them.
 *
 * @param {number} seed The seed.
 * @param {object} options As litCase's.
 * @returns {import("./support/skinSpaceDawn.js").SkinCase} The case.
 */
function behindCase(seed, options)
{
    const c = litCase(seed, options);
    return { ...c, records: makeRecords(seed, direction(c.light).map(v => -v)) };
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
 * Which pixels of a colour target have a non-finite channel.
 *
 * @param {Float32Array} target The target.
 * @returns {boolean[]} The pixels.
 */
const nonFinite = target => Array.from({ length: W * H }, (_, p) => [ 0, 1, 2 ].some(c => !Number.isFinite(target[p * 4 + c])));

// ---------------------------------------------------------------- tests
test("with no specular colour, our diffuse matches the shipped stage's to 1e-6, lit from in front and from behind", { skip }, async () =>
{
    for (const [ seed, make, light, cull ] of [ [ 101, litCase, LIGHTS[0], 1 ], [ 202, behindCase, LIGHTS[1], -1 ] ])
    {
        const c = make(seed, { light, cull, specular: false });
        const { all } = await drawLit(c);
        measured.push([ make === litCase ? "diffuse, in front" : "diffuse, behind", seed, { ...all, facingAway: facingAway(c) } ]);
        assert.equal(all.cases, W * H);
        assert.equal(all.covOnlyOne, 0);
        assert.equal(all.nonFinite, 0);
        assert.ok(all.maxAbs <= DIFFUSE_TOLERANCE, `diffuse differs by ${all.maxAbs}`);
    }
});

// A lobe raised to a power multiplies a relative difference in N.H by that power, so at the teeth's 400 a difference
// of a unit or two in the last place of N.H (the shipped side derives the light direction from the light's position;
// ours is given it) reaches about 5e-5 relative. That case is held to the harness's specular tolerance, 2e-4 relative
// plus 1e-6.
const LIT_CASES = [
    [ 303, litCase, { light: LIGHTS[0], cull: 1 }, false ],
    [ 404, behindCase, { light: LIGHTS[1], cull: -1, material: { MaterialSpecularCurve: [ 0, 400, 0, 10 ], TransformUV0: [ 0.1, -0.2, 1.3, 0.9 ] } }, true ]
];

test("our diffuse and specular match the shipped stage's to 2e-5 relative in front, and within the specular tolerance behind with the teeth's power and a UV transform", { skip }, async () =>
{
    for (const [ seed, make, options, teeth ] of LIT_CASES)
    {
        const c = make(seed, options);
        const { all } = await drawLit(c);
        const away = facingAway(c);
        measured.push([ make === litCase ? "lit, in front" : "lit, behind, power 400", seed, { ...all, facingAway: away } ]);
        assert.equal(all.cases, W * H);
        assert.equal(all.nonFinite, 0);
        if (teeth) assert.equal(all.overSpecular, 0, `largest differences ${all.maxRel} relative, ${all.maxAbs} absolute`);
        else assert.ok(all.maxRel <= 2e-5 && all.maxAbs <= 1e-5, `largest differences ${all.maxRel} relative, ${all.maxAbs} absolute`);
        // The behind case lights most pixels from behind their interpolated normal; the front case few.
        assert.ok(make === litCase ? away < W * H / 4 : away > W * H / 2, `${away} pixels face away`);
    }
});

test("the specular is not gated by N.L: lit from behind, pixels the diffuse leaves black take the lobe, on both sides alike", { skip }, async () =>
{
    const c = behindCase(505, { light: LIGHTS[1], cull: 1 });
    const lit = await drawLit(c);
    const diffuse = await drawLit({ ...c, maps: makeMaps(505, { specular: false }).maps });
    // Pixels whose shading normal faces away from the light (no diffuse, and no ambient) and that the lobe still lights.
    let behind = 0;
    for (let p = 0; p < W * H; p++)
    {
        const dark = [ 0, 1, 2 ].every(k => diffuse.a[p * 4 + k] === 0);
        if (dark && [ 0, 1, 2 ].some(k => lit.a[p * 4 + k] > 1e-3)) behind++;
    }
    measured.push([ "specular from behind", 505, { ...lit.all, behind } ]);
    assert.ok(behind > 50, `${behind} pixels lit by the lobe alone`);
    assert.equal(lit.all.nonFinite, 0);
    // Light from behind meets the lobe near grazing, where N.H is small and the power magnifies its relative
    // difference: held to the specular tolerance and 1e-5 absolute.
    assert.equal(lit.all.overSpecular, 0);
    assert.ok(lit.all.maxAbs <= 1e-5, `largest difference ${lit.all.maxAbs} absolute`);
});

test("the ambient: the shipped scene ambient and our AmbientColor of the same linear value give the same colour, scaled by ShadingOptions.x", { skip }, async () =>
{
    // The shipped stage raises its scene ambient to 2.2; ours reads AmbientColor as it is, with the environment map's
    // weight (AmbientColor.a) 0 and the SH 0.
    const scene = [ 0.6, 0.45, 0.3 ];
    const linear = scene.map(v => Math.fround(v) ** 2.2);
    const c = litCase(606, { light: LIGHTS[0], cull: 1 });
    const shippedBound = { ...shippedResources(shipped.get("Main"), c), cb2: uniformBuffer(registers(15, { 4: [ ...scene, 0 ], 9: [ 0, 0, 0, c.cull ], 14: [ 0, 0, 1, 1 ] })) };
    const oursCb2 = ambient => uniformBuffer(registers(118, { 12: [ ...direction(c.light), 0 ], 13: [ 1.3, 0.9, 0.6, 0 ], 14: [ ...ambient, 0 ], 15: [ 0, 0, 0, 0 ], 17: [ W, H, 1, 0 ], 21: [ 0, 0, 1, 1 ] }));
    const [ a ] = await draw(pipelines.shippedTap, shippedBound, { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), "pixel:cb2": oursCb2(linear), "pixel:cb4": characterObjectData({ ambient: [ ...linear, 0 ] }) }, { records: c.records });
    // Negative control: our ShadingOptions.x at 1, in place of 0.7.
    const unscaled = { ...c, ours: { ShadingOptions: [ 1, 0.4, 0.3, 0.2 ] } };
    const [ d ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), unscaled), "pixel:cb2": oursCb2(linear), "pixel:cb4": characterObjectData({ ambient: [ ...linear, 0 ] }) }, { records: c.records });
    // The ambient's share of the shipped colour, so the comparison is not of the sun alone.
    const [ sunOnly ] = await draw(pipelines.shippedTap, shippedResources(shipped.get("Main"), c), { records: c.records });
    let worst = 0, worstUnscaled = 0, smallestShare = Infinity;
    for (let p = 0; p < W * H; p++)
    {
        for (let k = 0; k < 3; k++)
        {
            const x = a[p * 4 + k];
            worst = Math.max(worst, Math.abs(x - b[p * 4 + k]) / x);
            worstUnscaled = Math.max(worstUnscaled, Math.abs(x - d[p * 4 + k]) / x);
            smallestShare = Math.min(smallestShare, (x - sunOnly[p * 4 + k]) / x);
        }
    }
    measured.push([ "ambient", 606, { worst, worstUnscaled, smallestShare } ]);
    assert.ok(smallestShare > 0.001, `the ambient's smallest share ${smallestShare}`);
    assert.ok(worst <= 2e-5, `ambient differs by ${worst} relative`);
    assert.ok(worstUnscaled > 1e-2, `unscaled: ${worstUnscaled}`);
});

test("the 0^0 quirk: where the specular power is 0 and N.H is 0 or less, the shipped lobe is NaN; recorded and compared", { skip }, async () =>
{
    const c = { ...behindCase(707, { light: LIGHTS[1], cull: 1 }), maps: makeMaps(707, { zeroPower: true }).maps };
    const { all, a, b } = await drawLit(c);
    const zero = Array.from({ length: W * H }, (_, p) => p % ZERO_POWER === 0);
    const shippedNaN = nonFinite(a), oursNaN = nonFinite(b);
    const count = mask => mask.filter(Boolean).length;
    const both = count(shippedNaN.map((v, p) => v && oursNaN[p]));

    // What each side's Main writes at the shipped NaN pixels.
    const [ shippedMain ] = await draw(pipelines.shippedMain, shippedResources(shipped.get("Main"), c), { records: c.records });
    const [ oursMain ] = await draw(pipelines.oursMain, oursResources(ours.get("Main"), c), { records: c.records });
    const written = target =>
    {
        const out = { black: 0, nonFinite: 0, other: 0, largest: 0 };
        for (let p = 0; p < W * H; p++)
        {
            if (!shippedNaN[p]) continue;
            const rgb = [ 0, 1, 2 ].map(k => target[p * 4 + k]);
            if (rgb.some(v => !Number.isFinite(v))) out.nonFinite++;
            else if (rgb.every(v => v === 0)) out.black++;
            else out.other++;
            out.largest = Math.max(out.largest, ...rgb.filter(Number.isFinite));
        }
        return out;
    };
    const result = {
        zeroPower: count(zero), shippedNaN: count(shippedNaN), oursNaN: count(oursNaN), both,
        rest: all, shippedMain: written(shippedMain), oursMain: written(oursMain)
    };
    measured.push([ "0^0", 707, result ]);

    // The case is reached, and only where the power is 0. On this device ours is NaN at the same pixels, as Dawn's
    // pow( 0, 0 ) is NaN as the shipped stage's exp and log are; WGSL does not promise it, so another backend may
    // differ (the 0^0 quirk). What each Main writes there, after its clamp or its fog and gamma, is recorded, not asserted.
    assert.ok(result.shippedNaN > 50, `${result.shippedNaN} shipped NaN pixels`);
    assert.ok(shippedNaN.every((v, p) => !v || zero[p]));
    assert.deepEqual(oursNaN, shippedNaN);
    // Everywhere both are finite, the colours agree.
    assert.ok(all.maxRel <= 2e-5 && all.maxAbs <= 1e-5, `largest differences ${all.maxRel} relative, ${all.maxAbs} absolute`);
});

test("negative controls: our power, our view mirrored, our DiffuseColor, or our sun turned, differ from the shipped stage", { skip }, async () =>
{
    const c = litCase(303);
    assert.equal((await drawLit(c)).all.overSpecular, 0);
    const power = (await drawLit({ ...c, ours: { MaterialSpecularCurve: [ 6, 20, 0.6, 0.5 ] } })).all;
    const mirrored = (await drawLit({ ...c, oursCull: -1 })).all;
    const diffuseColor = (await drawLit({ ...c, ours: { DiffuseColor: [ 0.6, 0.8, 0.9, 1 ] } })).all;
    const turned = (await drawLit({ ...c, sunDirection: direction(LIGHTS[1]) })).all;
    measured.push([ "power", 303, power ], [ "mirrored", 303, mirrored ], [ "DiffuseColor", 303, diffuseColor ], [ "turned", 303, turned ]);
    for (const [ name, r ] of [ [ "power", power ], [ "mirrored", mirrored ], [ "DiffuseColor", diffuseColor ], [ "turned", turned ] ])
    {
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}`);
    }
});

test("nothing is clipped: the shipped Main, and our Main and Depth, cover every pixel", { skip }, async () =>
{
    const c = litCase(808);
    const covered = target => Array.from({ length: W * H }, (_, p) => target[p * 4] !== SENTINEL).filter(Boolean).length;
    const [ shippedMain ] = await draw(pipelines.shippedMain, shippedResources(shipped.get("Main"), c), { records: c.records });
    const [ oursMain ] = await draw(pipelines.oursMain, oursResources(ours.get("Main"), c), { records: c.records });
    const [ oursDepth ] = await draw(pipelines.oursDepth, oursResources(ours.get("Depth"), c), { records: c.records });
    measured.push([ "coverage", 808, { shippedMain: covered(shippedMain), oursMain: covered(oursMain), oursDepth: covered(oursDepth) } ]);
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
        const lastJoints = Object.fromEntries(Object.entries(scene.joints).map(([ r, v ]) => [ 216 + +r, v ]));
        return registers(427, { ...scene.joints, ...Object.fromEntries(scene.world.map((r, i) => [ 207 + i, r ])), ...lastJoints, ...Object.fromEntries(last.map((r, i) => [ 423 + i, r ])) });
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
