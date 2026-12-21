// The V5 space skin double (custom/interior/skinnedavatarbrdfsinglepassskin_double.fx) against the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double.sm_depth (its three tiers
// share their bytecode), translated to WGSL by the format reader, on Dawn through support/skinSpaceDawn.js.
//
// - The skin BRDF: one light of the same direction and colour on both sides. The shipped side has one interior light
//   whose attenuation, spot and spot-shadow terms are exactly 1 and no ambient; ours has the sun (sun scale 1, no
//   shadow), no tile lights and no ambient, environment or SH. Both read every varying from one storage record per
//   pixel, and every map at that pixel's texel, so both see the same bits. The colour compared is the one before
//   the output curves: the shipped stage is tapped where it adds the glow, ours through GetSkinDoubleSpaceDiffuse plus GetSkinDoubleSpaceSpecular in
//   a test technique. Negative controls change one input of ours and must differ.
// - The clip: Main and Depth discard the pixels the shipped Main discards, and Shadow those the shipped Shadow does.
// - The vertex stages: ours, on a skinned grid, gives the shipped stage's varyings, and writes no velocity where
//   nothing moved. The skin single shares this vertex stage (SkinVertex.fxh) and its shipped bytecode, so this test
//   covers both.
//
// Game files are never committed: the shipped container is read through tools-core's service and the file skips when
// it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { releaseDevice } from "./support/dawn.js";
import {
    W, H, SENTINEL, DIFFUSE_TOLERANCE, LIGHTS, direction, hash, texture, skinMaps, makeRecords, setup, drawLit, litCase,
    draw, pipeline, uniformBuffer, registers, localConstants, shippedResources, oursResources,
    makeGrid, GRID_LAYOUT, sceneRegisters, dumpPS, SHIPPED_VARYINGS, OURS_VARYINGS
} from "./support/skinSpaceDawn.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double.sm_depth";
const EFFECT = "/custom/interior/interior-skin-double-space-tap.fx";

// Our effect, plus a technique whose pixel stage writes the colour Main has before fog and output.
const SOURCE = `
#include "skinnedavatarbrdfsinglepassskin_double.fx"

float4 SkinDoubleTapPS( SkinVSOutput input ) : SV_Target0
{
    SkinDoubleSurface surface = GetSkinDoubleSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( GetSkinDoubleSpaceDiffuse( surface, input.worldPosition, input.position.xy ) + GetSkinDoubleSpaceSpecular( surface, input.worldPosition, input.position.xy ), 1.0 );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinVS();
        PixelShader = compile ps_5_0 SkinDoubleTapPS();
    }
}
`;

/**
 * The per-pixel maps: the skin's maps, with NormalMap's alpha (the material mask) at the weights where it switches
 * and between, and FresnelLookupMap random.
 *
 * @param {number} seed The hash seed.
 * @param {{ specular?: boolean }} options Whether SpecularMap has colour (else only its alpha).
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} The texture views by name, and which pixels have the CE-284
 *   normal.
 */
function makeMaps(seed, { specular = true } = {})
{
    const r = (x, y, k) => hash(x, y, seed + k);
    const weights = [ 0, 0.2, 0.45, 0.5, 0.55, 0.8, 0.85, 0.9, 1 ];
    const made = skinMaps(seed, { specular, normalAlpha: (x, y) => (r(x, y, 1) < 0.5 ? weights[Math.floor(r(x, y, 2) * weights.length)] : r(x, y, 3)) });
    const fresnel = new Float32Array(16 * 32 * 4);
    for (let i = 0; i < 16 * 32; i++) fresnel.set([ hash(i, 0, seed + 30), hash(i, 1, seed + 31), 0, 1 ], i * 4);
    made.maps.FresnelLookupMap = texture("rgba32float", 16, 32, fresnel, 16);
    return made;
}

// The material, the same on both sides.
const MATERIAL = {
    MaterialSpecularCurve: [ 0.35, 40, 0.7, 0 ],
    MaterialCutoutColor: [ 0.6, 0.3, 0.2, 1.6 ],
    MaterialSpecularFactors: [ 0.9, 0.6, 0, 0 ],
    WrinkleDarkeningFactor: [ 0.8, 0.6, 0, 0 ],
    WrinkleNormalStrength1: [ 0.3, 0.2, 0.1, 0.4 ],
    WrinkleNormalStrength2: [ 0.1, 0.3, 0.2, 0.1 ],
    WrinkleNormalStrength3: [ 0.2, 0.1, 0.3, 0.2 ],
    WrinkleParams: [ 0.9, 0.7, 0, 0 ],
    SkinGlowSpecularAlpha: [ 0.4 ],
    SkinGlowColor: [ 0.7, 0.4, 0.2, 1 ],
    MaterialSpecularColor: [ 0.8, 0.7, 0.6, 1 ],
    MaterialLibraryID: [ 5, 0, 0, 0 ],
    Material2SpecularFactors: [ 0.5, 1.2, 0, 0 ],
    Material2SpecularCurve: [ 6, 24, 0.8, 0 ],
    Material2SpecularColor: [ 0.5, 0.6, 0.9, 1 ],
    Material2LibraryID: [ 17, 0, 0, 0 ]
};

// The first material's and the second's inputs swapped: a negative control.
const SWAPPED = {
    MaterialSpecularCurve: MATERIAL.Material2SpecularCurve,
    Material2SpecularCurve: MATERIAL.MaterialSpecularCurve,
    MaterialSpecularFactors: MATERIAL.Material2SpecularFactors,
    Material2SpecularFactors: MATERIAL.MaterialSpecularFactors,
    MaterialSpecularColor: MATERIAL.Material2SpecularColor,
    Material2SpecularColor: MATERIAL.MaterialSpecularColor,
    MaterialLibraryID: MATERIAL.Material2LibraryID,
    Material2LibraryID: MATERIAL.MaterialLibraryID
};

// The shipped Main pixel stage's textures, t0 on: the material maps, then the scene's four held at 1 and one at 0.3,
// then FresnelLookupMap and CutMaskMap.
const SHIPPED_TEXTURES = [ "NormalMap", "WrinkleNormalMap", "WrinkleNormalCorrectionMap", "WrinkleDiffuseMap", "WrinkleZoneMap", "SpecularMap", "DiffuseMap", "one", "one", "one", "one", "noise", "FresnelLookupMap", "CutMaskMap" ];

// SkinGlowColor is the shipped Main pixel stage's cb0 register 12.
const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: EFFECT, lit: "Main", source: SOURCE, glowRegister: 12, material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
const measured = [];

// ---------------------------------------------------------------- tests
test("with no specular colour, our skin's diffuse matches the shipped stage's to 1e-6", { skip }, async () =>
{
    for (const [ seed, light, cull ] of [ [ 101, LIGHTS[0], 1 ], [ 202, LIGHTS[1], -1 ] ])
    {
        const { all } = await drawLit(litCase(seed, { light, cull, specular: false }));
        measured.push([ "diffuse", seed, all ]);
        assert.equal(all.cases, W * H);
        assert.equal(all.covOnlyOne, 0);
        assert.equal(all.nonFinite, 0);
        assert.ok(all.maxAbs <= DIFFUSE_TOLERANCE, `diffuse differs by ${all.maxAbs}`);
    }
});

const LIT_CASES = [
    [ 303, { light: LIGHTS[0], cull: 1 } ],
    [ 404, { light: LIGHTS[1], cull: -1, material: { SkinGlowThreshold: [ 0.6 ], TransformUV0: [ 0.1, -0.2, 1.3, 0.9 ] } } ]
];

// The skin lobe's exp( -tan^2 / m^2 ) magnifies any difference in acos where m is small: with the native acos this
// was 3.3e-4 relative on 3 of 18,432 channels (case 404), until the printers lowered acos as fxc does.
test("our skin's diffuse and specular match the shipped stage's to 2e-5 relative, with glow and a UV transform", { skip }, async () =>
{
    for (const [ seed, options ] of LIT_CASES)
    {
        const { all } = await drawLit(litCase(seed, options));
        measured.push([ "lit", seed, all ]);
        assert.equal(all.cases, W * H);
        assert.equal(all.nonFinite, 0);
        assert.ok(all.maxRel <= 2e-5 && all.maxAbs <= 1e-5, `largest differences ${all.maxRel} relative, ${all.maxAbs} absolute`);
    }
});

test("CE-284: where the shading normal is NaN, ours writes the shipped stage's finite colour", { skip }, async () =>
{
    const c = litCase(505);
    const { nan } = await drawLit(c);
    measured.push([ "CE-284", 505, nan ]);
    // The pixels whose cutout is full: DiffuseMap.a * 1.6 of at least 1.
    assert.ok(nan.cases > 15, `${nan.cases} CE-284 pixels`);
    assert.equal(nan.nonFinite, 0);
    assert.equal(nan.overSpecular, 0);
});

test("negative controls: our materials swapped, or our sun turned, differ from the shipped stage", { skip }, async () =>
{
    const c = litCase(303);
    assert.equal((await drawLit(c)).all.overSpecular, 0);
    const swapped = (await drawLit({ ...c, ours: SWAPPED })).all;
    const turned = (await drawLit({ ...c, sunDirection: direction(LIGHTS[1]) })).all;
    measured.push([ "swapped", 303, swapped ], [ "turned", 303, turned ]);
    assert.ok(swapped.maxRel > 1e-2 && swapped.overSpecular > 100, `swapped: ${swapped.maxRel}`);
    assert.ok(turned.maxRel > 1e-2 && turned.overSpecular > 100, `turned: ${turned.maxRel}`);
});

test("Main and Depth discard the pixels the shipped Main discards, and Shadow those the shipped Shadow discards", { skip }, async () =>
{
    const { maps } = makeMaps(606);
    const records = makeRecords(606, direction(LIGHTS[0]));
    const covered = target => Array.from({ length: W * H }, (_, p) => target[p * 4] !== SENTINEL);
    const count = mask => mask.filter(Boolean).length;
    // Over all the settings, how many pixels the clipped draws kept and discarded, so the comparisons are not empty.
    const totals = { mainKept: 0, mainDiscarded: 0, shadowKept: 0, shadowDiscarded: 0 };
    for (const DecalClip of [ 0, 1 ])
    {
        for (const CutMaskInfluence of [ 0, 0.35, 1, 1.4 ])
        {
            for (const opacity of [ 1, 0.85 ])
            {
                const material = { DecalClip: [ DecalClip ], CutMaskInfluence: [ CutMaskInfluence ], MaterialDiffuseColor: [ 1, 1, 1, opacity ] };
                const c = { light: LIGHTS[0], cull: 1, maps, material };
                const label = `DecalClip ${DecalClip}, CutMaskInfluence ${CutMaskInfluence}, opacity ${opacity}`;

                const [ shippedMain ] = await draw(pipelines.shippedMain, shippedResources(shipped.get("Main"), c), { records });
                const [ oursMain ] = await draw(pipelines.oursMain, oursResources(ours.get("Main"), c), { records });
                const [ oursDepth ] = await draw(pipelines.oursDepth, oursResources(ours.get("Depth"), c), { records });
                assert.deepEqual(covered(oursMain), covered(shippedMain), `Main, ${label}`);
                assert.deepEqual(covered(oursDepth), covered(shippedMain), `Depth, ${label}`);
                const kept = count(covered(shippedMain));
                if (DecalClip)
                {
                    totals.mainKept += kept;
                    totals.mainDiscarded += W * H - kept;
                }
                else
                {
                    assert.equal(kept, W * H, `Main keeps ${kept}, ${label}`);
                }

                const shadowBound = { "pixel:cb0": uniformBuffer(localConstants(shipped.get("Shadow"), shipped.get("Shadow").pixel, material)), cb2: uniformBuffer(registers(15, { 14: [ 0, 0, 1, 10 ] })), t0: maps.DiffuseMap, t1: maps.CutMaskMap };
                const [ shippedShadow ] = await draw(pipelines.shippedShadow, shadowBound, { records });
                const [ oursShadow ] = await draw(pipelines.oursShadow, oursResources(ours.get("Shadow"), c), { records });
                assert.deepEqual(covered(oursShadow), covered(shippedShadow), `Shadow, ${label}`);
                const cast = count(covered(shippedShadow));
                totals.shadowKept += cast;
                totals.shadowDiscarded += W * H - cast;
            }
        }
    }
    measured.push([ "coverage", 606, totals ]);
    for (const [ name, value ] of Object.entries(totals)) assert.ok(value > 1000, `${name} ${value}`);
});

// ---------------------------------------------------------------- vertex stages on a skinned grid
test("our Main vertex stage gives the shipped one's varyings on a skinned grid, and no velocity where nothing moved", { skip }, async () =>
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
            }
        }
        if (names[0] === "uv") assert.ok(a[0].filter((v, i) => i % 4 === 0 && v !== SENTINEL).length > 500);
    }
    measured.push([ "varyings", 0, { worst, coverageMismatch } ]);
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
