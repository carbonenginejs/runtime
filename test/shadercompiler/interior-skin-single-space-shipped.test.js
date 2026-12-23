// The V5 space skin single (custom/interior/skinnedavatarbrdfsinglepassskin_single.fx) against the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_single.sm_depth (its three tiers
// share their bytecode), translated to WGSL by the format reader, on Dawn through support/skinSpaceDawn.js.
//
// - The skin BRDF: one light of the same direction and colour on both sides. The shipped side has one interior light
//   whose attenuation, spot and spot-shadow terms are exactly 1 and no ambient; ours has the sun (sun scale 1, no
//   shadow), no tile lights and no ambient, environment or SH. Both read every varying from one storage record per
//   pixel, and every map at that pixel's texel, so both see the same bits. The colour compared is the one before
//   the output curves: the shipped stage is tapped where it adds the glow, ours through GetSkinSingleSpaceDiffuse plus GetSkinSingleSpaceSpecular in
//   a test technique. Negative controls change one input of ours and must differ.
// - The clip: Main and Depth discard the pixels the shipped Main discards, and Shadow those the shipped Shadow does
//   where DecalClip is on; where it is off ours keeps every pixel, as Main and Depth do.
// - The vertex stages are the skin double's (SkinVertex.fxh), whose shipped bytecode is the same, and its test
//   covers them.
//
// Game files are never committed: the shipped container is read through tools-core's service and the file skips when
// it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { releaseDevice } from "./support/dawn.js";
import {
    W, H, SENTINEL, DIFFUSE_TOLERANCE, LIGHTS, direction, hash, texture, skinMaps, makeRecords, setup, drawLit, litCase,
    draw, uniformBuffer, registers, localConstants, shippedResources, oursResources
} from "./support/skinSpaceDawn.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_single.sm_depth";
const EFFECT = "/custom/interior/interior-skin-single-space-tap.fx";

// Our effect, plus a technique whose pixel stage writes the colour Main has before fog and output.
const SOURCE = `
#include "skinnedavatarbrdfsinglepassskin_single.fx"

float4 SkinSingleTapPS( SkinVSOutput input ) : SV_Target0
{
    SkinSingleSurface surface = GetSkinSingleSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( GetSkinSingleSpaceDiffuse( surface, input.worldPosition, input.position.xy ) + GetSkinSingleSpaceSpecular( surface, input.worldPosition, input.position.xy ), 1.0 );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinVS();
        PixelShader = compile ps_5_0 SkinSingleTapPS();
    }
}
`;

// BeckmannLookup's size; the test samples it at the nearest texel on both sides.
const BECKMANN_SIZE = 32;

/**
 * The per-pixel maps: the skin's maps, with NormalMap's alpha 1, and BeckmannLookup random in [0, 0.6), so its value
 * raised to the tenth stays within a few hundred.
 *
 * @param {number} seed The hash seed.
 * @param {{ specular?: boolean }} options Whether SpecularMap has colour (else only its alpha).
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} The texture views by name, and which pixels have the NaN
 *   normal.
 */
function makeMaps(seed, { specular = true } = {})
{
    const made = skinMaps(seed, { specular, normalAlpha: () => 1 });
    const beckmann = new Float32Array(BECKMANN_SIZE * BECKMANN_SIZE * 4);
    for (let i = 0; i < BECKMANN_SIZE * BECKMANN_SIZE; i++) beckmann.set([ 0.6 * hash(i, 0, seed + 30), hash(i, 1, seed + 31), 0, 1 ], i * 4);
    made.maps.BeckmannLookup = texture("rgba32float", BECKMANN_SIZE, BECKMANN_SIZE, beckmann, 16);
    return made;
}

// The material, the same on both sides.
const MATERIAL = {
    MaterialCutoutColor: [ 0.6, 0.3, 0.2, 1.6 ],
    MaterialSpecularFactors: [ 0.9, 0.6, 0.3, 0.2 ],
    WrinkleDarkeningFactor: [ 0.8, 0.6, 0, 0 ],
    WrinkleNormalStrength1: [ 0.3, 0.2, 0.1, 0.4 ],
    WrinkleNormalStrength2: [ 0.1, 0.3, 0.2, 0.1 ],
    WrinkleNormalStrength3: [ 0.2, 0.1, 0.3, 0.2 ],
    WrinkleParams: [ 0.9, 0.7, 0, 0 ],
    SkinGlowSpecularAlpha: [ 0.4 ],
    SkinGlowColor: [ 0.7, 0.4, 0.2, 1 ],
    MaterialSpecularColor: [ 0.8, 0.7, 0.6, 1 ]
};

// The shipped Main pixel stage's textures, t0 on: the material maps and BeckmannLookup, then the scene's four held at
// 1 and one at 0.3, then CutMaskMap.
const SHIPPED_TEXTURES = [ "NormalMap", "WrinkleNormalMap", "WrinkleNormalCorrectionMap", "WrinkleDiffuseMap", "WrinkleZoneMap", "SpecularMap", "DiffuseMap", "BeckmannLookup", "one", "one", "one", "one", "noise", "CutMaskMap" ];

// SkinGlowColor is the shipped Main pixel stage's cb0 register 14.
const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: EFFECT, lit: "Main", source: SOURCE, glowRegister: 14, material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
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

test("the CE-284 case: where the shading normal is NaN, ours writes the shipped stage's finite colour", { skip }, async () =>
{
    const c = litCase(505);
    const { nan } = await drawLit(c);
    measured.push([ "NaN normal", 505, nan ]);
    // The pixels whose cutout is full: DiffuseMap.a * 1.6 of at least 1.
    assert.ok(nan.cases > 15, `${nan.cases} NaN-normal pixels`);
    assert.equal(nan.nonFinite, 0);
    assert.equal(nan.overSpecular, 0);
});

test("MaterialSpecularColor's red, green and alpha are not read, as shipped; its blue is", { skip }, async () =>
{
    const c = litCase(303);
    const others = (await drawLit({ ...c, ours: { MaterialSpecularColor: [ 0.1, 0.2, 0.6, 0.3 ] } })).all;
    const blue = (await drawLit({ ...c, ours: { MaterialSpecularColor: [ 0.8, 0.7, 0.2, 1 ] } })).all;
    measured.push([ "specular colour red, green, alpha", 303, others ], [ "specular colour blue", 303, blue ]);
    assert.equal(others.overSpecular, 0);
    assert.ok(blue.maxRel > 1e-2 && blue.overSpecular > 100, `blue: ${blue.maxRel}`);
});

test("negative controls: our specular strength changed, our view mirrored, or our sun turned, differ from the shipped stage", { skip }, async () =>
{
    const c = litCase(303);
    assert.equal((await drawLit(c)).all.overSpecular, 0);
    const strength = (await drawLit({ ...c, ours: { MaterialSpecularFactors: [ 0.9, 1.5, 0.3, 0.2 ] } })).all;
    const mirrored = (await drawLit({ ...c, oursCull: -1 })).all;
    const turned = (await drawLit({ ...c, sunDirection: direction(LIGHTS[1]) })).all;
    measured.push([ "strength", 303, strength ], [ "mirrored", 303, mirrored ], [ "turned", 303, turned ]);
    for (const [ name, r ] of [ [ "strength", strength ], [ "mirrored", mirrored ], [ "turned", turned ] ])
    {
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}`);
    }
});

test("Main and Depth discard the pixels the shipped Main discards, and Shadow those the shipped Shadow discards where DecalClip is on and none where it is off", { skip }, async () =>
{
    const { maps, nanNormal } = makeMaps(606);
    const records = makeRecords(606, direction(LIGHTS[0]));
    const covered = target => Array.from({ length: W * H }, (_, p) => target[p * 4] !== SENTINEL);
    const count = mask => mask.filter(Boolean).length;
    // Over all the settings, how many pixels the clipped draws kept and discarded, so the comparisons are not empty.
    const totals = { mainKept: 0, mainDiscarded: 0, shadowKept: 0, shadowDiscarded: 0 };
    // What Depth writes at the NaN-normal pixels it keeps: recorded, not asserted (WGSL leaves normalize of a zero
    // vector to the implementation).
    const depthAtNaN = { kept: 0, nonFinite: 0 };
    for (const DecalClip of [ 0, 1 ])
    {
        for (const CutMaskInfluence of [ 0, 0.35, 1, 1.4 ])
        {
            const material = { DecalClip: [ DecalClip ], CutMaskInfluence: [ CutMaskInfluence ] };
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
            for (let p = 0; p < W * H; p++)
            {
                if (!nanNormal[p] || oursDepth[p * 4] === SENTINEL) continue;
                depthAtNaN.kept++;
                if (![ 0, 1, 2 ].every(k => Number.isFinite(oursDepth[p * 4 + k]))) depthAtNaN.nonFinite++;
            }

            const shadowBound = { "pixel:cb0": uniformBuffer(localConstants(shipped.get("Shadow"), shipped.get("Shadow").pixel, material)), cb2: uniformBuffer(registers(15, { 14: [ 0, 0, 1, 10 ] })), t0: maps.CutMaskMap };
            const [ shippedShadow ] = await draw(pipelines.shippedShadow, shadowBound, { records });
            const [ oursShadow ] = await draw(pipelines.oursShadow, oursResources(ours.get("Shadow"), c), { records });
            // Ours cuts only where DecalClip is on, as Main and Depth do; the shipped stage cuts whatever DecalClip is.
            if (DecalClip) assert.deepEqual(covered(oursShadow), covered(shippedShadow), `Shadow, ${label}`);
            else assert.equal(count(covered(oursShadow)), W * H, `Shadow keeps every pixel, ${label}`);
            const cast = count(covered(oursShadow));
            totals.shadowKept += cast;
            totals.shadowDiscarded += W * H - cast;
        }
    }
    measured.push([ "coverage", 606, totals ], [ "Depth at NaN normals", 606, depthAtNaN ]);
    for (const [ name, value ] of Object.entries(totals)) assert.ok(value > 1000, `${name} ${value}`);
});

test("report the measured differences", { skip }, () =>
{
    for (const [ name, seed, r ] of measured) console.log(`# ${name} ${seed}: ${JSON.stringify(r)}`);
});
