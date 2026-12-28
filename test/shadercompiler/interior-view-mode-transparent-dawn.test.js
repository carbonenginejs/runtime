// The thermal and night view modes of a transparent V5 space entry, the linear BRDF's transparent-list version
// (custom/interior/skinnedavatarbrdflinear_transparent.fx, GetAvatarViewModeTransparentOutput in AvatarViewMode.fxh),
// on Dawn through support/skinSpaceDawn.js, which draws one point per pixel from a storage record with our side's
// scene: the sun along the case's light, unshadowed, sun scale 1, no tile lights, no ambient, environment or SH, fog
// 0 and gamma 1. Its shipped side is only the harness's setup.
//
// A tap in the same permutation writes, per pixel, the luminance of the light received through the transparent tile
// list (no ambient occlusion), the glow, the luminance night vision raises, and the alpha the normal Main writes (the
// cut-mask alpha). Against it:
// - thermal Main writes heat in all three channels, ThermalMaterialHeat (0.3) + glow + 0.25 x the received luminance,
//   with the normal Main's alpha;
// - night Main writes grey in all three channels, the sRGB encode of 4 x the tapped luminance, with that alpha;
// - both discard the pixels the normal Main discards.
// The normal permutation's code is the entry's without the permutation (interior-view-mode.test.js).
//
// Game files are never committed: setup reads the shipped container through tools-core's service and the file skips
// when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { releaseDevice } from "./support/dawn.js";
import { W, H, SENTINEL, LIGHTS, hash, texture, skinMaps, setup, draw, pipeline, litCase, oursResources, compileOurs, recordOursVS } from "./support/skinSpaceDawn.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdflinear.sm_depth";
const EFFECT = "/custom/interior/interior-view-mode-transparent-tap.fx";

// Permutations: CLOTH_JOINTS innermost (constants, ring), then VIEW_MODE (normal, thermal, night).
const THERMAL = 2, NIGHT = 4;

// Our transparent effect, plus a tap writing the received light's luminance, the glow, night's luminance and the
// normal Main's alpha; 0 in the normal mode.
const SOURCE = `
#include "skinnedavatarbrdflinear_transparent.fx"

float4 ViewModeTapPS( SkinVSOutput input ) : SV_Target0
{
#ifdef AVATAR_VIEW_MODE_ALTERNATE
    AvatarLinearSurface surface = GetAvatarLinearSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float3 received = GetAvatarSpaceListReceivedLight( surface.normal, input.worldPosition, input.position.xy, LIGHT_LIST_TYPE_TRANSPARENT );
    float alpha = CombineCutMaskAlpha( surface.baseAlpha, CutMaskMap.Sample( GlowMapSampler, input.texCoord.zw ).r );
    return float4( GetAvatarViewLuminance( received ), surface.glow, GetAvatarViewLuminance( surface.albedo * received + SkinGlowColor.rgb * surface.glow ), alpha );
#else
    return float4( 0.0, 0.0, 0.0, 1.0 );
#endif
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinVS();
        PixelShader = compile ps_5_0 ViewModeTapPS();
    }
}
`;

const LOOKUP_W = 16;
const LOOKUP_H = 32;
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
 * The linear entry's maps: the skins' material maps, both lookup maps random, and a random cube with its mips.
 *
 * @param {number} seed The hash seed.
 * @param {{ specular?: boolean }} options Whether SpecularMap has colour.
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} The texture views by name.
 */
function makeMaps(seed, { specular = true } = {})
{
    const made = skinMaps(seed, { specular, normalAlpha: () => 1 });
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

const MATERIAL = {
    MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 1 ],
    MaterialSpecularCurve: [ 6, 40, 0.6, 0.5 ],
    MaterialCutoutColor: [ 0.6, 0.3, 0.2, 1.6 ],
    MaterialSpecularFactors: [ 0.7, 0.9, 0.3, 0 ],
    SkinGlowSpecularAlpha: [ 0.4 ],
    SkinGlowColor: [ 0.7, 0.4, 0.2, 1 ],
    MaterialSpecularColor: [ 0.8, 0.7, 0.6, 1 ],
    MaterialLibraryID: [ 5, 0, 0, 0 ]
};
const SHIPPED_TEXTURES = [ "NormalMap", "SpecularMap", "DiffuseMap", "ClothingReflectionCube", "one", "one", "one", "one", "noise", "FresnelLookupMap", "ColorNdotLLookupMap", "CutMaskMap" ];

const { skip, ours } = await setup({ shipped: SHIPPED, path: EFFECT, lit: "Main", source: SOURCE, glowRegister: 8, material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });

// Each view mode's Main and Tap, each with its record pipeline.
const modes = {};
if (!skip)
{
    for (const [ name, index ] of [ [ "thermal", THERMAL ], [ "night", NIGHT ] ])
    {
        const techniques = compileOurs(EFFECT, SOURCE, index);
        modes[name] = {};
        for (const technique of [ "Main", "Tap" ])
        {
            const stage = techniques.get(technique);
            modes[name][technique] = { stage, pipeline: await pipeline(recordOursVS(stage.pixel), stage.pixel, { records: true, targets: 1 }) };
        }
    }
}

/**
 * Draws one of a view mode's techniques for a case.
 *
 * @param {object} entry The technique and its pipeline.
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @returns {Promise<Float32Array>} The colour target.
 */
async function drawMode(entry, c)
{
    const [ color ] = await draw(entry.pipeline, oursResources(entry.stage, c), { records: c.records });
    return color;
}

/**
 * Carbon's LinearToSRGB on one channel (SpaceObjectOutput.fxh).
 *
 * @param {number} x The linear value.
 * @returns {number} The encoded value.
 */
function linearToSrgb(x)
{
    return x < 0.0031308 ? x * 12.92 : Math.pow(x, 1 / 2.4) * 1.055 - 0.055;
}

// Lit cases: two seeds, each light, normals leaning toward and away from it; the glow threshold at 0.6, so the gloss
// above it glows.
const CASES = [ 1, 2 ].flatMap(seed => LIGHTS.slice(0, 2).map(light => [ seed, light ]));
const GLOW = { SkinGlowThreshold: [ 0.6 ] };

test("thermal Main writes 0.3 + glow + 0.25 x the received luminance in all three channels, with the normal alpha", { skip }, async () =>
{
    let covered = 0, unlit = 0, glowing = 0, translucent = 0;
    for (const [ seed, light ] of CASES)
    {
        const c = litCase(seed, { light, material: GLOW });
        const main = await drawMode(modes.thermal.Main, c), tap = await drawMode(modes.thermal.Tap, c);
        for (let p = 0; p < W * H; p++)
        {
            if (main[p * 4] === SENTINEL) { assert.equal(tap[p * 4], SENTINEL, `pixel ${p}: the tap covers what Main covers`); continue; }
            covered++;
            const heat = 0.3 + tap[p * 4 + 1] + 0.25 * tap[p * 4];
            assert.ok(Math.abs(main[p * 4] - heat) <= 2e-6 * Math.max(1, heat), `pixel ${p}: ${main[p * 4]} vs ${heat}`);
            assert.equal(main[p * 4 + 1], main[p * 4]);
            assert.equal(main[p * 4 + 2], main[p * 4]);
            assert.ok(Math.abs(main[p * 4 + 3] - tap[p * 4 + 3]) <= 1e-6, `pixel ${p}: alpha ${main[p * 4 + 3]} vs ${tap[p * 4 + 3]}`);
            if (tap[p * 4] === 0) unlit++;
            if (tap[p * 4 + 1] > 0) glowing++;
            if (tap[p * 4 + 3] < 0.999) translucent++;
        }
    }
    assert.ok(covered > 1000, `covered ${covered}`);
    assert.ok(unlit > 0 && unlit < covered, `some pixels receive no light (${unlit} of ${covered})`);
    assert.ok(glowing > 0, "some pixels glow");
    assert.ok(translucent > 0, "some pixels are translucent");
});

test("night Main writes the sRGB encode of 4 x the luminance of the albedo in the received light plus the glow, grey, with the normal alpha", { skip }, async () =>
{
    let covered = 0, black = 0;
    for (const [ seed, light ] of CASES)
    {
        const c = litCase(seed, { light, material: GLOW });
        const main = await drawMode(modes.night.Main, c), tap = await drawMode(modes.night.Tap, c);
        for (let p = 0; p < W * H; p++)
        {
            if (main[p * 4] === SENTINEL) continue;
            covered++;
            const expected = linearToSrgb(Math.max(4 * tap[p * 4 + 2], 1e-35));
            assert.ok(Math.abs(main[p * 4] - expected) <= 2e-5 * Math.max(1, expected), `pixel ${p}: ${main[p * 4]} vs ${expected}`);
            assert.equal(main[p * 4 + 1], main[p * 4]);
            assert.equal(main[p * 4 + 2], main[p * 4]);
            assert.ok(Math.abs(main[p * 4 + 3] - tap[p * 4 + 3]) <= 1e-6, `pixel ${p}: alpha ${main[p * 4 + 3]} vs ${tap[p * 4 + 3]}`);
            if (tap[p * 4 + 2] === 0) black++;
        }
    }
    assert.ok(covered > 1000, `covered ${covered}`);
    assert.ok(black < covered, "some pixels are lit");
});

test("thermal and night Main discard the pixels the normal Main discards", { skip }, async () =>
{
    const normal = { stage: ours.get("Main"), pipeline: await pipeline(recordOursVS(ours.get("Main").pixel), ours.get("Main").pixel, { records: true, targets: 1 }) };
    for (const [ seed, light ] of CASES)
    {
        const c = litCase(seed, { light });
        const base = await drawMode(normal, c);
        for (const name of [ "thermal", "night" ])
        {
            const mode = await drawMode(modes[name].Main, c);
            for (let p = 0; p < W * H; p++) assert.equal(mode[p * 4] === SENTINEL, base[p * 4] === SENTINEL, `${name} pixel ${p}`);
        }
    }
});
