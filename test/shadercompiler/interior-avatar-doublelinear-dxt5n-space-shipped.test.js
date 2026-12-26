// The V5 space two-material linear BRDF with a two-channel normal map (custom/interior/skinnedavatarbrdfdoublelinear_dxt5n.fx)
// against the shipped res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfdoublelinear_dxt5n.sm_depth (its three tiers share
// their bytecode), translated to WGSL by the format reader, on Dawn through support/skinSpaceDawn.js, as the linear
// entry's test does (interior-avatar-linear-space-shipped.test.js).
//
// - The BRDF: one light on both sides, as in the linear test. NormalMap.a is random across the pixels, so the two
//   materials blend everywhere (both sides read the normal from NormalMap's alpha and green and the weight from its red, so the
//   random NormalMap drives them alike) and the library row and the reflection take Material2's from 0.85 up on some pixels.
// - The cube reflection, with the two materials' reflections different, on, off and negative.
// - Negative controls change one input of ours, Material2's included, and must differ.
// - The clip: Main and Depth discard the pixels the shipped Main discards, with the diffuse colours' alphas in the
//   clip's alpha, and Shadow those the shipped Shadow discards, which it does whatever DecalClip.
//
// Game files are never committed: the shipped container is read through tools-core's service and the file skips when
// it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { releaseDevice } from "./support/dawn.js";
import {
    W, H, SENTINEL, DIFFUSE_TOLERANCE, LIGHTS, direction, hash, texture, skinMaps, makeRecords, setup, drawLit, litCase,
    draw, pipeline, uniformBuffer, registers, localConstants, shippedResources, oursResources, compileOurs, recordOursVS
} from "./support/skinSpaceDawn.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfdoublelinear_dxt5n.sm_depth";
const EFFECT = "/custom/interior/interior-avatar-doublelinear-dxt5n-space-tap.fx";

// Our effect, plus a technique whose pixel stage writes the colour Main has before fog and output.
const SOURCE = `
#include "skinnedavatarbrdfdoublelinear_dxt5n.fx"

float4 AvatarLinearTapPS( SkinVSOutput input ) : SV_Target0
{
    AvatarLinearSurface surface = GetAvatarLinearSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( GetAvatarLinearSpaceColor( surface, input.worldPosition, input.position.xy ), 1.0 );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinVS();
        PixelShader = compile ps_5_0 AvatarLinearTapPS();
    }
}
`;

// The lookup maps' size: 16 texels along N.L or N.V, one row per library ID.
const LOOKUP_W = 16;
const LOOKUP_H = 32;
// ClothingReflectionCube's face size; it has the full mip chain, 8 to 1.
const CUBE_SIZE = 8;

/**
 * A lookup map of random texels in [0.05, 1).
 *
 * @param {number} seed The hash seed.
 * @returns {GPUTextureView} The view.
 */
function lookupMap(seed)
{
    const data = new Float32Array(LOOKUP_W * LOOKUP_H * 4);
    for (let i = 0; i < LOOKUP_W * LOOKUP_H; i++) data.set([ 0.05 + 0.95 * hash(i, 0, seed), 0.05 + 0.95 * hash(i, 1, seed), 0.05 + 0.95 * hash(i, 2, seed), 1 ], i * 4);
    return texture("rgba32float", LOOKUP_W, LOOKUP_H, data, 16);
}

/**
 * The per-pixel maps: the material maps of the skins' set (this effect reads NormalMap, SpecularMap, DiffuseMap and
 * CutMaskMap of them), both lookup maps random, and a cube whose every texel of every mip is random.
 *
 * @param {number} seed The hash seed.
 * @param {{ specular?: boolean }} options Whether SpecularMap has colour (else only its alpha).
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} The texture views by name.
 */
function makeMaps(seed, { specular = true } = {})
{
    // The material weight: random over [0, 1), so both materials and both sides of 0.85 are in every case.
    const made = skinMaps(seed, { specular, normalAlpha: (x, y) => 0.15 + 0.7 * hash(x * 131 + y, 7, seed + 40) });
    made.maps.FresnelLookupMap = lookupMap(seed + 30);
    made.maps.ColorNdotLLookupMap = lookupMap(seed + 31);
    const levels = [];
    for (let size = CUBE_SIZE, level = 0; size >= 1; size >>= 1, level++)
    {
        const data = new Float32Array(size * size * 6 * 4);
        for (let i = 0; i < size * size * 6; i++) data.set([ 0.05 + 0.95 * hash(i, level, seed + 32), 0.05 + 0.95 * hash(i, level, seed + 33), 0.05 + 0.95 * hash(i, level, seed + 34), 1 ], i * 4);
        levels.push(data);
    }
    made.maps.ClothingReflectionCube = texture("rgba32float", CUBE_SIZE, CUBE_SIZE, levels, 16, { layers: 6, dimension: "cube" });
    return made;
}

// The material, the same on both sides. The reflection is off, as by default.
const MATERIAL = {
    MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 1 ],
    MaterialSpecularCurve: [ 6, 40, 0.6, 0.5 ],
    MaterialCutoutColor: [ 0.6, 0.3, 0.2, 1.6 ],
    MaterialSpecularFactors: [ 0.7, 0.9, 0.3, 0 ],
    SkinGlowSpecularAlpha: [ 0.4 ],
    SkinGlowColor: [ 0.7, 0.4, 0.2, 1 ],
    MaterialSpecularColor: [ 0.8, 0.7, 0.6, 1 ],
    MaterialLibraryID: [ 5, 0, 0, 0 ],
    Material2DiffuseColor: [ 0.4, 0.6, 0.85, 1 ],
    Material2SpecularCurve: [ 12, 25, 0.3, 1.5 ],
    Material2SpecularFactors: [ 0.4, 1.2, 0.8, 0 ],
    Material2SpecularColor: [ 0.5, 0.9, 0.4, 1 ],
    Material2LibraryID: [ 11, 0, 0, 0 ]
};

// The reflection on: intensity, Fresnel power and gamma; the specular-map mask at 0.6, and a mip of
// trunc( 0.5 + 3 * ( 1 - gloss ) ), 0 to 3 across the pixels; a tint.
const REFLECTION = {
    MaterialCubeReflection: [ 0.8, 2.5, 1.7, 0 ],
    MaterialCubeReflectionControl: [ 0.6, 0.5, 3, 0 ],
    MaterialCubeReflectionColor: [ 0.9, 0.7, 0.5, 1 ],
    Material2CubeReflection: [ 0.5, 1.5, 0.8, 0 ],
    Material2CubeReflectionControl: [ 0.2, 1.5, 2, 0 ],
    Material2CubeReflectionColor: [ 0.4, 0.8, 0.9, 1 ]
};

// The shipped Main pixel stage's textures, t0 on: three material maps and the cube, then the scene's four held at 1
// and one at 0.3, then the two lookup maps and CutMaskMap.
const SHIPPED_TEXTURES = [ "NormalMap", "SpecularMap", "DiffuseMap", "ClothingReflectionCube", "one", "one", "one", "one", "noise", "FresnelLookupMap", "ColorNdotLLookupMap", "CutMaskMap" ];

// SkinGlowColor is the shipped Main pixel stage's cb0 register 7.
const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: EFFECT, lit: "Main", source: SOURCE, glowRegister: 7, material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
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

const LIT_CASES = [
    [ 303, litCase, { light: LIGHTS[0], cull: 1 } ],
    [ 404, behindCase, { light: LIGHTS[1], cull: -1, material: { SkinGlowThreshold: [ 0.6 ], TransformUV0: [ 0.1, -0.2, 1.3, 0.9 ] } } ]
];

test("our diffuse and specular match the shipped stage's to 2e-5 relative, in front and behind, with glow and a UV transform", { skip }, async () =>
{
    for (const [ seed, make, options ] of LIT_CASES)
    {
        const c = make(seed, options);
        const { all } = await drawLit(c);
        const away = facingAway(c);
        measured.push([ make === litCase ? "lit, in front" : "lit, behind", seed, { ...all, facingAway: away } ]);
        assert.equal(all.cases, W * H);
        assert.equal(all.nonFinite, 0);
        assert.ok(all.maxRel <= 2e-5 && all.maxAbs <= 1e-5, `largest differences ${all.maxRel} relative, ${all.maxAbs} absolute`);
        // The behind case lights most pixels from behind their interpolated normal; the front case few.
        assert.ok(make === litCase ? away < W * H / 4 : away > W * H / 2, `${away} pixels face away`);
    }
});

test("the cube reflection matches the shipped stage's to 2e-5 relative when on, and is not added when its intensity is 0 or below", { skip }, async () =>
{
    for (const [ seed, make, light, cull ] of [ [ 505, litCase, LIGHTS[0], 1 ], [ 515, behindCase, LIGHTS[1], -1 ] ])
    {
        const c = make(seed, { light, cull, material: REFLECTION });
        const on = (await drawLit(c)).all;
        // Ours without the reflection, against the shipped stage with it: the reflection reaches the colour.
        const without = (await drawLit({ ...c, ours: { MaterialCubeReflection: [ 0, 2.5, 1.7, 0 ], Material2CubeReflection: [ 0, 1.5, 0.8, 0 ] } })).all;
        // Ours with its mip bias one higher: the mip reaches the colour.
        const mip = (await drawLit({ ...c, ours: { MaterialCubeReflectionControl: [ 0.6, 1.5, 3, 0 ] } })).all;
        // Both sides with a negative intensity: no reflection on either.
        const negative = (await drawLit({ ...c, material: { ...REFLECTION, MaterialCubeReflection: [ -0.5, 2.5, 1.7, 0 ], Material2CubeReflection: [ -0.5, 1.5, 0.8, 0 ] } })).all;
        measured.push([ "reflection on", seed, on ], [ "reflection removed from ours", seed, without ], [ "reflection mip bias raised in ours", seed, mip ], [ "reflection intensity -0.5", seed, negative ]);
        for (const [ name, r ] of [ [ "on", on ], [ "negative", negative ] ])
        {
            assert.equal(r.cases, W * H, name);
            assert.equal(r.nonFinite, 0, name);
            assert.ok(r.maxRel <= 2e-5 && r.maxAbs <= 1e-5, `${name}: largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
        }
        assert.ok(without.maxRel > 1e-2 && without.overSpecular > 100, `without: ${without.maxRel}`);
        assert.ok(mip.maxRel > 1e-2 && mip.overSpecular > 100, `mip: ${mip.maxRel}`);
    }
});

test("negative controls: our library rows moved, our lobe powers swapped, our second diffuse colour changed, our view mirrored, or our sun turned, differ from the shipped stage", { skip }, async () =>
{
    const c = litCase(303);
    assert.equal((await drawLit(c)).all.overSpecular, 0);
    const row = (await drawLit({ ...c, ours: { MaterialLibraryID: [ 17, 0, 0, 0 ] } })).all;
    const swapped = (await drawLit({ ...c, ours: { MaterialSpecularCurve: [ 40, 6, 0.6, 0.5 ] } })).all;
    const mirrored = (await drawLit({ ...c, oursCull: -1 })).all;
    const turned = (await drawLit({ ...c, sunDirection: direction(LIGHTS[1]) })).all;
    const row2 = (await drawLit({ ...c, ours: { Material2LibraryID: [ 23, 0, 0, 0 ] } })).all;
    const diffuse2 = (await drawLit({ ...c, ours: { Material2DiffuseColor: [ 0.85, 0.6, 0.4, 1 ] } })).all;
    measured.push([ "row", 303, row ], [ "powers swapped", 303, swapped ], [ "mirrored", 303, mirrored ], [ "turned", 303, turned ], [ "second row", 303, row2 ], [ "second diffuse", 303, diffuse2 ]);
    for (const [ name, r ] of [ [ "row", row ], [ "powers swapped", swapped ], [ "mirrored", mirrored ], [ "turned", turned ], [ "second row", row2 ], [ "second diffuse", diffuse2 ] ])
    {
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}`);
    }
});

test("Main and Depth discard the pixels the shipped Main discards, and Shadow those the shipped Shadow discards, whatever DecalClip", { skip }, async () =>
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
            const material = { DecalClip: [ DecalClip ], CutMaskInfluence: [ CutMaskInfluence ], MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 1 ], Material2DiffuseColor: [ 0.4, 0.6, 0.85, 0.9 ] };
            const c = { light: LIGHTS[0], cull: 1, maps, material };
            const label = `DecalClip ${DecalClip}, CutMaskInfluence ${CutMaskInfluence}`;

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

            const shadowBound = { "pixel:cb0": uniformBuffer(localConstants(shipped.get("Shadow"), shipped.get("Shadow").pixel, material)), cb2: uniformBuffer(registers(15, { 14: [ 0, 0, 1, 10 ] })), t0: maps.CutMaskMap };
            const [ shippedShadow ] = await draw(pipelines.shippedShadow, shadowBound, { records });
            const [ oursShadow ] = await draw(pipelines.oursShadow, oursResources(ours.get("Shadow"), c), { records });
            assert.deepEqual(covered(oursShadow), covered(shippedShadow), `Shadow, ${label}`);
            const cast = count(covered(shippedShadow));
            totals.shadowKept += cast;
            totals.shadowDiscarded += W * H - cast;
        }
    }
    measured.push([ "coverage", 606, totals ]);
    for (const [ name, value ] of Object.entries(totals)) assert.ok(value > 1000, `${name} ${value}`);
});

test("report the measured differences", { skip }, () =>
{
    for (const [ name, seed, r ] of measured) console.log(`# ${name} ${seed}: ${JSON.stringify(r)}`);
});
