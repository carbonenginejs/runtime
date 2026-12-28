// The thermal and night view modes of the V5 space avatar glass (custom/interior/glassshader.fx: GlassShaderTintPS in
// GlassShaderStages.fxh, Main pass 0; its lit pass, Main pass 1), on Dawn through support/skinSpaceDawn.js, which
// draws one point per pixel from a storage record with our side's scene: the sun along the case's light, unshadowed,
// sun scale 1, no tile lights, no ambient, environment or SH, fog 0 and gamma 1. Its shipped side is only the
// harness's setup. Each pass's pixel stage is read as it writes, before its blend.
//
// Glass blocks heat. A tap in the same permutation writes, per pixel, the luminance of the light received through the
// transparent tile list, the glass's coverage (DiffuseMap's alpha) and the lit pass's alpha. Against it:
// - thermal pass 0 writes one minus the coverage in all three channels and 1 in alpha, which its blend multiplies the
//   target by; thermal pass 1 writes the glass's heat, 0.1 + 0.25 x the received luminance, times the coverage, in all
//   three channels, with the lit pass's alpha, which its blend adds; a changed ThermalMaterialHeat moves pass 1 by
//   exactly the change times the coverage;
// - night pass 0 writes what the normal pass 0 writes, the shipped tint; night pass 1 writes black with the lit pass's
//   alpha, so the glass adds no light.
//
// Game files are never committed: setup reads the shipped container through tools-core's service and the file skips
// when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { releaseDevice } from "./support/dawn.js";
import { W, H, LIGHTS, hash, texture, setup, draw, pipeline, litCase, oursResources, compileOurs, recordOursVS } from "./support/skinSpaceDawn.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/glassshader.sm_depth";
const EFFECT = "/custom/interior/interior-view-mode-glass-tap.fx";

// Permutations: VIEW_MODE alone (normal, thermal, night).
const THERMAL = 1, NIGHT = 2;

// Our glass, plus a tap writing the received light's luminance, the coverage and the lit pass's alpha; 0 in the normal
// mode.
const SOURCE = `
#include "glassshader.fx"

float4 ViewModeTapPS( SkinVSOutput input ) : SV_Target0
{
#ifdef AVATAR_VIEW_MODE_ALTERNATE
    float2 normalMap = GetAvatarNormalMapXY( NormalMap.Sample( GlowMapSampler, input.texCoord.xy ) );
    GlassShaderSurface surface = GetGlassShaderSurface( input.texCoord, normalMap, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float3 received = GetAvatarSpaceListReceivedLight( surface.normal, input.worldPosition, input.position.xy, LIGHT_LIST_TYPE_TRANSPARENT );
    return float4( GetAvatarViewLuminance( received ), surface.diffuseMap.a, GetGlassShaderAlpha( surface.diffuseMap ), 1.0 );
#else
    return float4( 0.0, 0.0, 0.0, 1.0 );
#endif
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 GlassShaderVS();
        PixelShader = compile ps_5_0 ViewModeTapPS();
    }
}
`;

// GlassReflectionCube's face size; it has the full mip chain, 8 to 1.
const CUBE_SIZE = 8;

/**
 * The glass's per-pixel maps, random: GlowMap, NormalMap, SpecularMap, DiffuseMap (its alpha, the coverage, in [0, 1)),
 * CutMaskMap, and a cube whose every texel of every mip is random.
 *
 * @param {number} seed The hash seed.
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} The texture views by name.
 */
function makeMaps(seed)
{
    const r = (x, y, k) => hash(x, y, seed + k);
    const rgba = fill =>
    {
        const data = new Float32Array(W * H * 4);
        for (let p = 0; p < W * H; p++) data.set(fill(p % W, Math.floor(p / W)), p * 4);
        return texture("rgba32float", W, H, data, 16);
    };
    const levels = [];
    for (let size = CUBE_SIZE, level = 0; size >= 1; size >>= 1, level++)
    {
        const data = new Float32Array(size * size * 6 * 4);
        for (let i = 0; i < size * size * 6; i++) data.set([ 0.05 + 0.95 * hash(i, level, seed + 32), 0.05 + 0.95 * hash(i, level, seed + 33), 0.05 + 0.95 * hash(i, level, seed + 34), 1 ], i * 4);
        levels.push(data);
    }
    const maps = {
        GlowMap: rgba((x, y) => [ r(x, y, 1), r(x, y, 2), r(x, y, 3), 1 ]),
        NormalMap: rgba((x, y) => [ 0.1 + 0.8 * r(x, y, 4), 0.1 + 0.8 * r(x, y, 5), 0, 1 ]),
        SpecularMap: rgba((x, y) => [ 0.05 + 0.95 * r(x, y, 21), 0.05 + 0.95 * r(x, y, 22), 0.05 + 0.95 * r(x, y, 23), 0.05 + 0.9 * r(x, y, 24) ]),
        DiffuseMap: rgba((x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), r(x, y, 28) ]),
        CutMaskMap: rgba((x, y) => [ r(x, y, 29), 0, 0, 1 ]),
        GlassReflectionCube: texture("rgba32float", CUBE_SIZE, CUBE_SIZE, levels, 16, { layers: 6, dimension: "cube" })
    };
    return { maps, nanNormal: [] };
}

const MATERIAL = {
    MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 1 ],
    MaterialCutoutColor: [ 0.6, 0.3, 0.2, 1.6 ],
    MaterialCubeReflection: [ 0.7, 2.5, 1.3, 0 ],
    MaterialCubeReflectionControl: [ 0.6, 0.5, 3, 0 ],
    MaterialCubeReflectionColor: [ 0.9, 0.7, 0.5, 1 ],
    GlassOptions: [ 0.5, 0.8, 1.2, 60 ],
    GlassOptions2: [ 0.6, 3, 0.8, 0 ],
    GlowColor: [ 0.7, 0.4, 0.2, 1 ],
    GlassTransparencyColor: [ 0.8, 0.9, 0.6, 1 ],
    GlassTransparencyOptions: [ 0.7, 0, 0, 0 ]
};
const SHIPPED_TEXTURES = [ "GlowMap", "NormalMap", "SpecularMap", "DiffuseMap", "one", "one", "one", "one", "noise", "GlassReflectionCube" ];

// The shipped side is only the harness's setup: its lit stage is taken as it is, untapped.
const { skip, ours } = await setup({ shipped: SHIPPED, path: EFFECT, source: SOURCE, tapShipped: pixel => pixel, lit: "Main/1", material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });

/**
 * A technique's stage and its record pipeline.
 *
 * @param {object} stage The compiled pass.
 * @returns {Promise<object>} The entry.
 */
async function entryOf(stage)
{
    return { stage, pipeline: await pipeline(recordOursVS(stage.pixel), stage.pixel, { records: true, targets: 1 }) };
}

// Each view mode's two Main passes and Tap, and the normal pass 0.
const modes = {};
let normalTint = null;
if (!skip)
{
    for (const [ name, index ] of [ [ "thermal", THERMAL ], [ "night", NIGHT ] ])
    {
        const techniques = compileOurs(EFFECT, SOURCE, index);
        modes[name] = { tint: await entryOf(techniques.get("Main")), lit: await entryOf(techniques.get("Main/1")), tap: await entryOf(techniques.get("Tap")) };
    }
    normalTint = await entryOf(ours.get("Main"));
}

/**
 * Draws a pass for a case.
 *
 * @param {object} entry The pass and its pipeline.
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @returns {Promise<Float32Array>} The colour target.
 */
async function drawPass(entry, c)
{
    // Thermal pass 0 reads only DiffuseMap: it has no constants to bind.
    const bound = /var<uniform> cb0/u.test(entry.stage.pixel) ? oursResources(entry.stage, c) : { ...c.maps };
    const [ color ] = await draw(entry.pipeline, bound, { records: c.records });
    return color;
}

const CASES = [ 1, 2 ].flatMap(seed => LIGHTS.slice(0, 2).map(light => [ seed, light ]));

test("thermal: pass 0 holds back one minus the coverage; pass 1 adds the glass's heat at the coverage, with the lit pass's alpha", { skip }, async () =>
{
    let covered = 0, lit = 0, partial = 0;
    for (const [ seed, light ] of CASES)
    {
        const c = litCase(seed, { light });
        const tint = await drawPass(modes.thermal.tint, c), add = await drawPass(modes.thermal.lit, c), tap = await drawPass(modes.thermal.tap, c);
        for (let p = 0; p < W * H; p++)
        {
            covered++;
            const coverage = tap[p * 4 + 1];
            for (let k = 0; k < 3; k++) assert.ok(Math.abs(tint[p * 4 + k] - (1 - coverage)) <= 1e-6, `pixel ${p}: pass 0 ${tint[p * 4 + k]} vs ${1 - coverage}`);
            assert.equal(tint[p * 4 + 3], 1);
            const heat = (0.1 + 0.25 * tap[p * 4]) * coverage;
            assert.ok(Math.abs(add[p * 4] - heat) <= 2e-6 * Math.max(1, heat), `pixel ${p}: pass 1 ${add[p * 4]} vs ${heat}`);
            assert.equal(add[p * 4 + 1], add[p * 4]);
            assert.equal(add[p * 4 + 2], add[p * 4]);
            assert.ok(Math.abs(add[p * 4 + 3] - tap[p * 4 + 2]) <= 1e-6, `pixel ${p}: alpha ${add[p * 4 + 3]} vs ${tap[p * 4 + 2]}`);
            if (tap[p * 4] > 0) lit++;
            if (coverage > 0.05 && coverage < 0.95) partial++;
        }
    }
    assert.ok(lit > 0 && lit < covered, `some pixels receive light (${lit} of ${covered})`);
    assert.ok(partial > 0, "some pixels are partly covered");
});

test("thermal: a changed ThermalMaterialHeat moves pass 1 by exactly the change times the coverage", { skip }, async () =>
{
    const c = litCase(3, { light: LIGHTS[0] });
    const base = await drawPass(modes.thermal.lit, c);
    const hot = await drawPass(modes.thermal.lit, { ...c, material: { ThermalMaterialHeat: [ 0.5 ] } });
    const tap = await drawPass(modes.thermal.tap, c);
    for (let p = 0; p < W * H; p++) assert.ok(Math.abs(hot[p * 4] - base[p * 4] - 0.4 * tap[p * 4 + 1]) <= 2e-6, `pixel ${p}: ${hot[p * 4] - base[p * 4]}`);
});

test("night: pass 0 tints as the normal pass 0 does; pass 1 adds black with the lit pass's alpha", { skip }, async () =>
{
    for (const [ seed, light ] of CASES)
    {
        const c = litCase(seed, { light });
        const tint = await drawPass(modes.night.tint, c), normal = await drawPass(normalTint, c);
        const add = await drawPass(modes.night.lit, c), tap = await drawPass(modes.night.tap, c);
        for (let p = 0; p < W * H; p++)
        {
            for (let k = 0; k < 4; k++) assert.equal(tint[p * 4 + k], normal[p * 4 + k], `pixel ${p}: pass 0 channel ${k}`);
            for (let k = 0; k < 3; k++) assert.equal(add[p * 4 + k], 0, `pixel ${p}: pass 1 channel ${k}`);
            assert.ok(Math.abs(add[p * 4 + 3] - tap[p * 4 + 2]) <= 1e-6, `pixel ${p}: alpha ${add[p * 4 + 3]} vs ${tap[p * 4 + 2]}`);
        }
    }
});
