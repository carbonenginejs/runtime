// The V5 space skin double for transparent-list areas
// (custom/interior/skinnedavatarbrdfsinglepassskin_double_transparent.fx) against the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdfsinglepassskin_double.sm_depth (its three tiers
// share their bytecode), translated to WGSL by the format reader, on Dawn through support/skinSpaceDawn.js.
//
// - The skin BRDF: one light of the same direction and colour on both sides, as in
//   interior-skin-double-space-shipped.test.js. The colour compared is the one before the output curves: the
//   shipped stage is tapped where it adds the glow, ours through GetSkinDoubleTransparentSpaceColor in a test
//   technique, the diffuse and the specular of one light walk. A negative control changes one input of ours and must
//   differ.
// - The clip and the alpha: Main discards the pixels the shipped Main discards and writes the shipped Main's alpha,
//   the cut-mask alpha; Shadow discards those the shipped Shadow does where DecalClip is on, and none where it is off.
// The vertex stages are the opaque entry's (SkinVertex.fxh), which interior-skin-double-space-shipped.test.js
// compares.
//
// Game files are never committed: the shipped container is read through tools-core's service and the file skips when
// it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { releaseDevice } from "./support/dawn.js";
import {
    W, H, SENTINEL, DIFFUSE_TOLERANCE, LIGHTS, direction, makeRecords, setup, drawLit, litCase,
    draw, uniformBuffer, registers, localConstants, shippedResources, oursResources
} from "./support/skinSpaceDawn.js";
import { SHIPPED, makeMaps, MATERIAL, SWAPPED, SHIPPED_TEXTURES } from "./support/skinDoubleSpaceDawn.js";

after(releaseDevice);

const EFFECT = "/custom/interior/interior-skin-double-transparent-space-tap.fx";

// Our effect, plus a technique whose pixel stage writes the colour Main has before fog and output.
const SOURCE = `
#include "skinnedavatarbrdfsinglepassskin_double_transparent.fx"

float4 SkinDoubleTransparentTapPS( SkinVSOutput input ) : SV_Target0
{
    SkinDoubleSurface surface = GetSkinDoubleSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( GetSkinDoubleTransparentSpaceColor( surface, input.worldPosition, input.position.xy ), 1.0 );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinVS();
        PixelShader = compile ps_5_0 SkinDoubleTransparentTapPS();
    }
}
`;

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

test("our skin's diffuse and specular match the shipped stage's to 2e-5 relative, with glow and a UV transform", { skip }, async () =>
{
    for (const [ seed, options ] of [
        [ 303, { light: LIGHTS[0], cull: 1 } ],
        [ 404, { light: LIGHTS[1], cull: -1, material: { SkinGlowThreshold: [ 0.6 ], TransformUV0: [ 0.1, -0.2, 1.3, 0.9 ] } } ]
    ])
    {
        const { all } = await drawLit(litCase(seed, options));
        measured.push([ "lit", seed, all ]);
        assert.equal(all.cases, W * H);
        assert.equal(all.nonFinite, 0);
        assert.ok(all.maxRel <= 2e-5 && all.maxAbs <= 1e-5, `largest differences ${all.maxRel} relative, ${all.maxAbs} absolute`);
    }
});

test("negative control: our materials swapped differ from the shipped stage", { skip }, async () =>
{
    const c = litCase(303);
    const swapped = (await drawLit({ ...c, ours: SWAPPED })).all;
    measured.push([ "swapped", 303, swapped ]);
    assert.ok(swapped.maxRel > 1e-2 && swapped.overSpecular > 100, `swapped: ${swapped.maxRel}`);
});

test("Main discards the pixels the shipped Main discards and writes its alpha, and Shadow discards as the shipped Shadow where DecalClip is on", { skip }, async () =>
{
    const { maps } = makeMaps(606);
    const records = makeRecords(606, direction(LIGHTS[0]));
    const covered = target => Array.from({ length: W * H }, (_, p) => target[p * 4] !== SENTINEL);
    const count = mask => mask.filter(Boolean).length;
    // Over all the settings, how many pixels the clipped draws kept, discarded and blended, so the comparisons are not
    // empty.
    const totals = { mainKept: 0, mainDiscarded: 0, mainPartial: 0, shadowKept: 0, shadowDiscarded: 0 };
    // The largest difference between our Main's alpha and the shipped Main's (the cut-mask alpha) where both drew.
    let alphaError = 0;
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
                assert.deepEqual(covered(oursMain), covered(shippedMain), `Main, ${label}`);
                for (let p = 0; p < W * H; p++)
                {
                    if (shippedMain[p * 4] === SENTINEL) continue;
                    alphaError = Math.max(alphaError, Math.abs(oursMain[p * 4 + 3] - shippedMain[p * 4 + 3]));
                    if (shippedMain[p * 4 + 3] < 0.99) totals.mainPartial++;
                }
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
                // Ours cuts only where DecalClip is on, as Main and Depth do; the shipped stage cuts whatever DecalClip is.
                if (DecalClip) assert.deepEqual(covered(oursShadow), covered(shippedShadow), `Shadow, ${label}`);
                else assert.equal(count(covered(oursShadow)), W * H, `Shadow keeps every pixel, ${label}`);
                const cast = count(covered(oursShadow));
                totals.shadowKept += cast;
                totals.shadowDiscarded += W * H - cast;
            }
        }
    }
    measured.push([ "coverage", 606, totals ], [ "Main alpha", 606, alphaError ]);
    for (const [ name, value ] of Object.entries(totals)) assert.ok(value > 1000, `${name} ${value}`);
    assert.ok(alphaError <= 1e-6, `Main alpha differs by ${alphaError}`);
});

test("report the measured differences", { skip }, () =>
{
    for (const [ name, seed, r ] of measured) console.log(`# ${name} ${seed}: ${JSON.stringify(r)}`);
});
