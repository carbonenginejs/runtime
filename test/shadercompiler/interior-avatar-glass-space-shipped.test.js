// The V5 space glass (custom/interior/glassshader.fx) against the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/glassshader.sm_depth (its three tiers share their bytecode),
// translated to WGSL by the format reader, on Dawn through support/skinSpaceDawn.js.
//
// - Pass 1, the lit pass: one light of the same direction and colour on both sides. The shipped side has one interior
//   light whose attenuation, spot and spot-shadow terms are exactly 1 and no ambient; ours has one local light in the
//   tile's transparent list, at the same position, whose colour times its V5 falloff is the shipped light's colour,
//   and no sun, ambient, environment or SH. Both read every varying from one storage record per pixel, and every map
//   at that pixel's texel. The colour compared is the one before the output: the shipped stage is tapped at the sum
//   its saturate takes, before its power of 1 / 2.2; ours through GetGlassShaderSpaceColor in a test technique, which
//   writes the lit pass's alpha too. The diffuse, the lobe, the specular map's Fresnel term, the reflection and the
//   glow are compared each on its own and lit together, with normals leaning toward the light and away from it; the
//   sun once, through the same response.
// - CE-291 and CE-292 shown on both sides; the alpha, with its 0.4 floor reached.
// - Pass 0: our tint against the shipped one.
// - Coverage: Main's two passes cover every pixel on both sides; Shadow discards the shipped Shadow's pixels: the 2x2
//   checkerboard and the cut mask under 0.753.
// - Negative controls change one input of ours and must differ.
//
// Game files are never committed: the shipped container is read through tools-core's service and the file skips when
// it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { getDevice, releaseDevice } from "./support/dawn.js";
import {
    W, H, SENTINEL, DIFFUSE_TOLERANCE, LIGHTS, direction, hash, texture, makeRecords, setup, drawLit, litCase,
    draw, uniformBuffer, registers, localConstants, shippedResources, oursResources, characterObjectData
} from "./support/skinSpaceDawn.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/glassshader.sm_depth";
const EFFECT = "/custom/interior/interior-avatar-glass-space-tap.fx";

// Our effect, plus a technique whose pixel stage writes the colour the lit pass has before its output, and its alpha.
const SOURCE = `
#include "glassshader.fx"

float4 GlassShaderTapPS( SkinVSOutput input ) : SV_Target0
{
    float2 normalMap = NormalMap.Sample( GlowMapSampler, input.texCoord.xy ).xy;
    GlassShaderSurface surface = GetGlassShaderSurface( input.texCoord, normalMap, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float3 reflection = GlassReflectionCube.SampleLevel( ClothingReflectionCubeSampler, surface.reflectionDirection, surface.reflectionMip ).rgb;
    return float4( GetGlassShaderSpaceColor( surface, reflection, input.worldPosition, input.position.xy ), GetGlassShaderAlpha( surface.diffuseMap ) );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 GlassShaderVS();
        PixelShader = compile ps_5_0 GlassShaderTapPS();
    }
}
`;

/**
 * The shipped lit pixel stage, writing the sum its saturate takes, before its power of 1 / 2.2; its alpha as it is.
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

// GlassReflectionCube's face size; it has the full mip chain, 8 to 1.
const CUBE_SIZE = 8;

/**
 * Whether a pixel faces the eye in the CE-292 records.
 *
 * @param {number} p The pixel.
 * @returns {boolean} Whether it does.
 */
const facing = p => p % 5 === 0;

/**
 * SpecularMap's texel at a pixel: colour in [0.05, 1), alpha in [0.05, 0.95).
 *
 * @param {number} seed The hash seed.
 * @param {number} x The texel x.
 * @param {number} y The texel y.
 * @returns {number[]} The texel.
 */
const specularTexel = (seed, x, y) => [ 0.05 + 0.95 * hash(x, y, seed + 21), 0.05 + 0.95 * hash(x, y, seed + 22), 0.05 + 0.95 * hash(x, y, seed + 23), 0.05 + 0.9 * hash(x, y, seed + 24) ];

/**
 * The per-pixel maps this effect reads: GlowMap, NormalMap, SpecularMap, DiffuseMap and CutMaskMap random, and a cube
 * whose every texel of every mip is random. Every 37th pixel's normal map is (0.99, 0.99), whose decoded xy has length
 * above 1, so its z is the max's 0.
 *
 * @param {number} seed The hash seed.
 * @param {{ specularColor?: (rgb: number[]) => number[], flat?: boolean }} [options] What SpecularMap's colour is made of
 *   the random one (itself by default); and whether the facing pixels' normal map is flat, (0.502, 0.502), which
 *   decodes to within 1e-7 of the interpolated normal.
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} The texture views by name; no pixel has the CE-284 normal.
 */
function makeMaps(seed, { specularColor = rgb => rgb, flat = false } = {})
{
    const rgba = fill =>
    {
        const data = new Float32Array(W * H * 4);
        for (let p = 0; p < W * H; p++) data.set(fill(p % W, Math.floor(p / W), p), p * 4);
        return texture("rgba32float", W, H, data, 16);
    };
    const r = (x, y, k) => hash(x, y, seed + k);
    const levels = [];
    for (let size = CUBE_SIZE, level = 0; size >= 1; size >>= 1, level++)
    {
        const data = new Float32Array(size * size * 6 * 4);
        for (let i = 0; i < size * size * 6; i++) data.set([ 0.05 + 0.95 * hash(i, level, seed + 32), 0.05 + 0.95 * hash(i, level, seed + 33), 0.05 + 0.95 * hash(i, level, seed + 34), 1 ], i * 4);
        levels.push(data);
    }
    const maps = {
        GlowMap: rgba((x, y) => [ r(x, y, 1), r(x, y, 2), r(x, y, 3), 1 ]),
        NormalMap: rgba((x, y, p) =>
        {
            if (flat && facing(p)) return [ 0.502, 0.502, 0, 1 ];
            return p % 37 === 0 ? [ 0.99, 0.99, 0, 1 ] : [ 0.1 + 0.8 * r(x, y, 4), 0.1 + 0.8 * r(x, y, 5), 0, 1 ];
        }),
        SpecularMap: rgba((x, y) =>
        {
            const texel = specularTexel(seed, x, y);
            return [ ...specularColor(texel.slice(0, 3)), texel[3] ];
        }),
        DiffuseMap: rgba((x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), r(x, y, 28) ]),
        CutMaskMap: rgba((x, y) => [ r(x, y, 29), 0, 0, 1 ]),
        GlassReflectionCube: texture("rgba32float", CUBE_SIZE, CUBE_SIZE, levels, 16, { layers: 6, dimension: "cube" })
    };
    return { maps, nanNormal: [] };
}

// The material, the same on both sides: every term on, a specular power of 60 at most, the reflection at a mip of
// trunc( 0.5 + 3 * ( 1 - SpecularMap.a ) ), 0 to 3 across the pixels, and its Fresnel power above 0.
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

// Each term on its own; the others' weights 0.
const NONE = { GlassOptions: [ 0.5, 0, 0, 60 ], GlassOptions2: [ 0, 3, 0, 0 ], MaterialCubeReflection: [ 0, 2.5, 1.3, 0 ] };
const TERMS = {
    diffuse: { ...NONE, GlassOptions: [ 0.5, 0.8, 0, 60 ] },
    specular: { ...NONE, GlassOptions: [ 0.5, 0, 1.2, 60 ] },
    fresnel: { ...NONE, GlassOptions2: [ 0.6, 3, 0, 0 ] },
    reflection: { ...NONE, MaterialCubeReflection: [ 0.7, 2.5, 1.3, 0 ] },
    // The glow map is read where the texture coordinate was before TransformUV0: ( uv - 0.25 ) / 2, which lands a
    // quarter of a texel from a texel's edge.
    glow: { ...NONE, GlassOptions2: [ 0, 3, 0.8, 0 ], TransformUV0: [ 0.25, 0.25, 2.25, 2.25 ] }
};

// The shipped lit pixel stage's textures, t0 on: the four material maps, the four spot shadow maps held at 1, the noise
// map at 0.3, and the cube.
const SHIPPED_TEXTURES = [ "GlowMap", "NormalMap", "SpecularMap", "DiffuseMap", "one", "one", "one", "one", "noise", "GlassReflectionCube" ];

const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: EFFECT, source: SOURCE, tapShipped: tapSaturate, lit: "Main/1", material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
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
 * Draws a case through both taps, ours lit by the case's light in a tile list (the transparent one by default), the
 * shipped stage by its interior light of the same direction, its colour the light's times our falloff.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @param {number} [listType] Our light's list.
 * @returns {Promise<[Float32Array, Float32Array]>} The shipped and our colours.
 */
async function drawTile(c, listType = 1)
{
    const scale = falloff(c.light.distance, RADIUS);
    const shippedBound = { ...shippedResources(shipped.get("Main/1"), c), cb4: shippedLight(c.light.position, LIGHT_COLOR.map(v => v * scale)) };
    const [ a ] = await draw(pipelines.shippedTap, shippedBound, { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...await tileLight(c.light.position, LIGHT_COLOR, listType) }, { records: c.records });
    return [ a, b ];
}

/**
 * Compares two colour targets over the pixels a mask keeps.
 *
 * @param {Float32Array} a The shipped side's colour.
 * @param {Float32Array} b Our side's colour.
 * @param {(p: number) => boolean} [keep] The pixels to compare; all by default.
 * @returns {{ cases: number, nonFinite: number, maxAbs: number, maxRel: number, overSpecular: number, alphaAbs: number }}
 *   The comparison: the colour's, as the harness compares, and the largest alpha difference.
 */
function compareTargets(a, b, keep = () => true)
{
    const r = { cases: 0, nonFinite: 0, maxAbs: 0, maxRel: 0, overSpecular: 0, alphaAbs: 0 };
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
        r.alphaAbs = Math.max(r.alphaAbs, Math.abs(a[p * 4 + 3] - b[p * 4 + 3]));
    }
    return r;
}

/**
 * A lit case whose normals lean toward the light, or away from it.
 *
 * @param {number} seed The seed.
 * @param {object} options As litCase's.
 * @param {boolean} [behind] Whether normals lean away from the light.
 * @returns {import("./support/skinSpaceDawn.js").SkinCase} The case.
 */
function glassCase(seed, options, behind = false)
{
    const c = litCase(seed, options);
    return behind ? { ...c, records: makeRecords(seed, direction(c.light).map(v => -v)) } : c;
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
 * The pixels with any colour.
 *
 * @param {Float32Array} target A colour target.
 * @returns {number} The pixels.
 */
const lit = target => Array.from({ length: W * H }, (_, p) => [ 0, 1, 2 ].some(k => target[p * 4 + k] > 0)).filter(Boolean).length;

// ---------------------------------------------------------------- pass 1
test("pass 1, each term on its own, our light from the transparent list: the diffuse to 1e-6, the lobe, the Fresnel term, the reflection and the glow within the specular tolerance, lit from in front and from behind", { skip }, async () =>
{
    for (const [ seed, light, cull, behind ] of [ [ 101, LIGHTS[0], 1, false ], [ 202, LIGHTS[1], -1, true ] ])
    {
        for (const [ term, material ] of Object.entries(TERMS))
        {
            const c = glassCase(seed, { light, cull, material }, behind);
            const [ a, b ] = await drawTile(c);
            const r = compareTargets(a, b);
            measured.push([ `${term}, ${behind ? "behind" : "in front"}`, seed, { ...r, lit: lit(b), facingAway: facingAway(c) } ]);
            assert.equal(r.cases, W * H);
            assert.equal(r.nonFinite, 0);
            assert.ok(lit(b) > 500, `${term}: ${lit(b)} pixels lit`);
            if (term === "diffuse") assert.ok(r.maxAbs <= DIFFUSE_TOLERANCE, `diffuse differs by ${r.maxAbs}`);
            else assert.equal(r.overSpecular, 0, `${term}: largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
        }
        const away = facingAway(glassCase(seed, { light, cull }, behind));
        assert.ok(behind ? away > W * H / 2 : away < W * H / 4, `${away} pixels face away`);
    }
});

test("pass 1, lit together through the transparent list, in front and behind and at the shipped specular power of 500: within the specular tolerance, alpha to 1e-6", { skip }, async () =>
{
    for (const [ seed, light, cull, behind, material ] of [
        [ 303, LIGHTS[0], 1, false, {} ],
        [ 404, LIGHTS[1], -1, true, {} ],
        [ 505, LIGHTS[0], 1, false, { GlassOptions: [ 0.5, 1, 1, 500 ] } ]
    ])
    {
        const c = glassCase(seed, { light, cull, material }, behind);
        const r = compareTargets(...await drawTile(c));
        measured.push([ `lit together, ${behind ? "behind" : "in front"}${material.GlassOptions ? ", power 500" : ""}`, seed, r ]);
        assert.equal(r.cases, W * H);
        assert.equal(r.nonFinite, 0);
        assert.equal(r.overSpecular, 0, `largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
        assert.ok(r.alphaAbs <= 1e-6, `alpha differs by ${r.alphaAbs}`);
    }
});

test("pass 1, the lobe is not gated by N.L: lit from behind, pixels the diffuse leaves black take the lobe, on both sides alike", { skip }, async () =>
{
    const c = glassCase(606, { light: LIGHTS[1], cull: 1 }, true);
    const [ specular, oursSpecular ] = await drawTile({ ...c, material: TERMS.specular });
    const [ diffuse ] = await drawTile({ ...c, material: TERMS.diffuse });
    let behind = 0;
    for (let p = 0; p < W * H; p++)
    {
        const dark = [ 0, 1, 2 ].every(k => diffuse[p * 4 + k] === 0);
        if (dark && [ 0, 1, 2 ].some(k => specular[p * 4 + k] > 1e-4)) behind++;
    }
    const r = compareTargets(specular, oursSpecular);
    measured.push([ "lobe from behind", 606, { ...r, behind } ]);
    assert.ok(behind > 50, `${behind} pixels lit by the lobe alone`);
    assert.equal(r.overSpecular, 0);
});

test("pass 1, the sun: ours lit by the sun alone matches the shipped stage's light of the same direction and colour", { skip }, async () =>
{
    const { all } = await drawLit(glassCase(707, { light: LIGHTS[0], cull: 1 }));
    measured.push([ "sun", 707, all ]);
    assert.equal(all.cases, W * H);
    assert.equal(all.nonFinite, 0);
    assert.equal(all.overSpecular, 0, `largest differences ${all.maxRel} relative, ${all.maxAbs} absolute`);
});

test("pass 1, what it writes: the colour saturated, as the shipped stage saturates its sum, then sRGB-encoded at gamma 1; lit four times as bright, the channels past 1 write 1", { skip }, async () =>
{
    const c = glassCase(1313, { light: LIGHTS[0], cull: 1 });
    const lights = await tileLight(c.light.position, LIGHT_COLOR.map(v => v * 4), 1);
    const [ sum ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...lights }, { records: c.records });
    const [ out ] = await draw(pipelines["oursMain/1"], { ...oursResources(ours.get("Main/1"), c), ...lights }, { records: c.records });
    const encode = v => (v < 0.0031308 ? v * 12.92 : Math.pow(v, 1 / 2.4) * 1.055 - 0.055);
    let past = 0, maxAbs = 0;
    for (let p = 0; p < W * H; p++)
    {
        for (let k = 0; k < 3; k++)
        {
            const s = sum[p * 4 + k];
            if (s > 1) past++;
            maxAbs = Math.max(maxAbs, Math.abs(out[p * 4 + k] - encode(Math.min(Math.max(s, 1e-35), 1))));
        }
    }
    measured.push([ "what pass 1 writes", 1313, { past, maxAbs } ]);
    assert.ok(past > 100, `${past} channels past 1`);
    assert.ok(maxAbs <= 1e-5, `largest difference ${maxAbs}`);
});

test("pass 1, the interior's glass controls: clamp off writes the raw sum, the highlight gain scales the lobe alone, and with the settings off the glass clamps at gain 1, as shipped", { skip }, async () =>
{
    const c = glassCase(1414, { light: LIGHTS[0], cull: 1 });
    const lights = await tileLight(c.light.position, LIGHT_COLOR.map(v => v * 4), 1);
    const encode = v => (v < 0.0031308 ? v * 12.92 : Math.pow(v, 1 / 2.4) * 1.055 - 0.055);
    const with_ = (technique, settings, material = c.material) => draw(pipelines[technique], { ...oursResources(ours.get(technique === "oursTap" ? "Tap" : "Main/1"), { ...c, material }), ...lights, "pixel:cb4": characterObjectData(settings) }, { records: c.records });
    const [ sum ] = await with_("oursTap", {});

    // Clamp off: the encode of the sum as it is; the settings off with the clamp off: the encode of the saturated sum.
    const raw = async (settings, clamped) =>
    {
        const [ out ] = await with_("oursMain/1", settings);
        let past = 0, maxAbs = 0;
        for (let p = 0; p < W * H; p++) for (let k = 0; k < 3; k++)
        {
            const s = sum[p * 4 + k];
            if (s > 1) past++;
            maxAbs = Math.max(maxAbs, Math.abs(out[p * 4 + k] - encode(clamped ? Math.min(Math.max(s, 1e-35), 1) : Math.max(s, 1e-35))));
        }
        return { past, maxAbs };
    };
    const clampOff = await raw({ glass: [ 0, 1, 0, 0 ] }, false), settingsOff = await raw({ glass: [ 0, 1, 0, 0 ], debug: [ 0, 0, 0, 0 ] }, true);

    // The lobe alone, at gain 2 and 1; and at gain 2 with the settings off, as at 1.
    const specular = TERMS.specular;
    const [ one ] = await with_("oursTap", {}, specular);
    const [ two ] = await with_("oursTap", { glass: [ 1, 2, 0, 0 ] }, specular);
    const [ ignored ] = await with_("oursTap", { glass: [ 1, 2, 0, 0 ], debug: [ 0, 0, 0, 0 ] }, specular);
    let doubled = 0, lit = 0, ignoredAbs = 0;
    for (let p = 0; p < W * H; p++) for (let k = 0; k < 3; k++)
    {
        const a = one[p * 4 + k], b = two[p * 4 + k];
        if (a > 1e-4) { lit++; doubled = Math.max(doubled, Math.abs(b - 2 * a) / (2 * a)); }
        ignoredAbs = Math.max(ignoredAbs, Math.abs(ignored[p * 4 + k] - a));
    }
    measured.push([ "glass controls", 1414, { clampOff, settingsOff, lit, doubled, ignoredAbs } ]);
    assert.ok(clampOff.past > 100, `${clampOff.past} channels past 1`);
    assert.ok(clampOff.maxAbs <= 1e-4 * 4, `clamp off: largest difference ${clampOff.maxAbs}`);
    assert.ok(settingsOff.maxAbs <= 1e-5, `settings off, clamp off: still clamped; largest difference ${settingsOff.maxAbs}`);
    assert.ok(lit > 100, `${lit} channels lit by the lobe`);
    assert.ok(doubled <= 1e-5, `gain 2: largest relative difference from twice the lobe ${doubled}`);
    assert.equal(ignoredAbs, 0, "settings off: the gain is not read");
});

test("pass 1, the alpha: max( 1 - max( tint ), 0.4 ) * DiffuseMap.a on both sides to 1e-6, the floor reached at some pixels and not at others", { skip }, async () =>
{
    const c = glassCase(808, { light: LIGHTS[0], cull: 1 });
    const [ a, b ] = await drawTile(c);
    const r = compareTargets(a, b);
    // Where the floor holds, the alpha is 0.4 times DiffuseMap.a.
    let floored = 0;
    for (let p = 0; p < W * H; p++)
    {
        const da = Math.fround(hash(p % W, Math.floor(p / W), 808 + 28));
        if (da > 0.05 && Math.abs(b[p * 4 + 3] - 0.4 * da) <= 1e-6) floored++;
    }
    measured.push([ "alpha", 808, { alphaAbs: r.alphaAbs, floored } ]);
    assert.ok(r.alphaAbs <= 1e-6, `alpha differs by ${r.alphaAbs}`);
    assert.ok(floored > 100 && floored < W * H - 100, `${floored} pixels at the floor`);
});

test("CE-291: the Fresnel term's tint is SpecularMap raised to 2.2 on both sides, not the map as sampled", { skip }, async () =>
{
    const seed = 909;
    const c = glassCase(seed, { light: LIGHTS[0], cull: 1, material: TERMS.fresnel });
    const [ a, b ] = await drawTile(c);
    const r = compareTargets(a, b);
    // Ours given the map raised to 1 / 2.2: its tint is then the map as sampled, a single decode.
    const single = { ...c, maps: makeMaps(seed, { specularColor: rgb => rgb.map(v => Math.fround(v) ** (1 / 2.2)) }).maps };
    const [ , s ] = await drawTile(single);
    // Where the term is lit, the double decode over the single is the map's colour raised to 1.2.
    let worstRatio = 0, compared = 0, differs = 0;
    for (let p = 0; p < W * H; p++)
    {
        const texel = specularTexel(seed, p % W, Math.floor(p / W));
        for (let k = 0; k < 3; k++)
        {
            if (s[p * 4 + k] <= 1e-4) continue;
            compared++;
            const ratio = b[p * 4 + k] / s[p * 4 + k];
            worstRatio = Math.max(worstRatio, Math.abs(ratio / Math.fround(texel[k]) ** 1.2 - 1));
            if (Math.abs(ratio - 1) > 0.05) differs++;
        }
    }
    measured.push([ "CE-291", seed, { ...r, compared, differs, worstRatio } ]);
    assert.equal(r.overSpecular, 0, `largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
    assert.ok(compared > 500 && differs > compared / 2, `${differs} of ${compared} channels differ from a single decode`);
    assert.ok(worstRatio <= 1e-4, `the ratio is off the map's colour raised to 1.2 by ${worstRatio}`);
});

/**
 * The CE-292 records: every fifth pixel's eye along its interpolated normal, the eye vector's interpolated length 2
 * (TEXCOORD4.w half of |TEXCOORD4.xyz|), so with the flat normal map E.N is about 2 and its saturate exactly 1, the
 * view along the normal with no rounding left to keep the dot under 1.
 *
 * @param {number} seed The seed.
 * @returns {Float32Array} The records.
 */
function facingRecords(seed)
{
    const records = makeRecords(seed, direction(LIGHTS[0]));
    for (let p = 0; p < W * H; p++)
    {
        if (!facing(p)) continue;
        const n = records.subarray(p * 32 + 8, p * 32 + 11);
        records.set([ ...[ ...n ].map(v => v * 4), 2 ], p * 32 + 20);
    }
    return records;
}

test("CE-292: at MaterialCubeReflection.y 0 with the view along the normal, the shipped sum is NaN and its output black; ours gives what the backend gives; at a power above 0 both match", { skip }, async () =>
{
    const seed = 1010;
    const records = facingRecords(seed);
    const { maps } = makeMaps(seed, { flat: true });
    const quirk = { ...TERMS.reflection, MaterialCubeReflection: [ 0.7, 0, 1.3, 0 ] };
    const c = { light: LIGHTS[0], cull: 1, maps, records, material: quirk };
    const [ a, b ] = await drawTile(c);
    // The shipped lit pass's own output there.
    const [ out ] = await draw(pipelines["shippedMain/1"], { ...shippedResources(shipped.get("Main/1"), c), cb4: shippedLight(c.light.position, [ 0, 0, 0 ]) }, { records });
    const count = (target, test) => Array.from({ length: W * H }, (_, p) => facing(p) && [ 0, 1, 2 ].some(k => test(target[p * 4 + k]))).filter(Boolean).length;
    const nan = v => !Number.isFinite(v);
    const result = {
        facing: Array.from({ length: W * H }, (_, p) => facing(p)).filter(Boolean).length,
        shippedTapNonFinite: count(a, nan),
        shippedOutputBlack: Array.from({ length: W * H }, (_, p) => facing(p) && [ 0, 1, 2 ].every(k => out[p * 4 + k] === 0)).filter(Boolean).length,
        oursNonFinite: count(b, nan),
        elsewhere: compareTargets(a, b, p => !facing(p))
    };
    // The control: a Fresnel power of 2.5 gives 0 there, finite on both sides.
    const [ ca, cb ] = await drawTile({ ...c, material: TERMS.reflection });
    result.control = compareTargets(ca, cb);
    measured.push([ "CE-292", seed, result ]);
    assert.equal(result.shippedTapNonFinite, result.facing);
    assert.equal(result.shippedOutputBlack, result.facing);
    assert.equal(result.elsewhere.nonFinite, 0);
    assert.equal(result.elsewhere.overSpecular, 0);
    assert.equal(result.control.nonFinite, 0);
    assert.equal(result.control.overSpecular, 0);
});

test("negative controls: our specular power, our view mirrored, our glow read at the transformed coordinate, our reflection's mip raised, or our light in the opaque list alone, differ from the shipped stage", { skip }, async () =>
{
    const c = glassCase(303, { light: LIGHTS[0], cull: 1 });
    assert.equal(compareTargets(...await drawTile(c)).overSpecular, 0);
    const glow = glassCase(303, { light: LIGHTS[0], cull: 1, material: TERMS.glow });
    const reflection = glassCase(303, { light: LIGHTS[0], cull: 1, material: TERMS.reflection });
    const controls = {
        power: compareTargets(...await drawTile({ ...c, ours: { GlassOptions: [ 0.5, 0.8, 1.2, 20 ] } })),
        mirrored: compareTargets(...await drawTile({ ...c, oursCull: -1 })),
        glow: compareTargets(...await drawTile({ ...glow, ours: { TransformUV0: [ 0, 0, 1, 1 ] } })),
        mip: compareTargets(...await drawTile({ ...reflection, ours: { MaterialCubeReflectionControl: [ 0.6, 1.5, 3, 0 ] } })),
        opaqueList: compareTargets(...await drawTile(c, 0))
    };
    for (const [ name, r ] of Object.entries(controls))
    {
        measured.push([ name, 303, r ]);
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}`);
    }
});

// ---------------------------------------------------------------- pass 0
test("pass 0: our tint matches the shipped one to 1e-6, alpha 1; our transparency mix-in changed differs", { skip }, async () =>
{
    const { maps } = makeMaps(1111);
    const c = { light: LIGHTS[0], cull: 1, maps, records: makeRecords(1111, direction(LIGHTS[0])), material: {} };
    const shippedBound = { ...shippedResources(shipped.get("Main"), c), t0: maps.DiffuseMap };
    const [ a ] = await draw(pipelines.shippedMain, shippedBound, { records: c.records });
    const [ b ] = await draw(pipelines.oursMain, oursResources(ours.get("Main"), c), { records: c.records });
    const [ d ] = await draw(pipelines.oursMain, oursResources(ours.get("Main"), { ...c, ours: { GlassTransparencyOptions: [ 0.3, 0, 0, 0 ] } }), { records: c.records });
    const r = compareTargets(a, b), control = compareTargets(a, d);
    const alphaOne = Array.from({ length: W * H }, (_, p) => a[p * 4 + 3] === 1 && b[p * 4 + 3] === 1).filter(Boolean).length;
    measured.push([ "pass 0", 1111, { ...r, alphaOne, control } ]);
    assert.equal(r.cases, W * H);
    assert.ok(r.maxAbs <= 1e-6, `tint differs by ${r.maxAbs}`);
    assert.equal(alphaOne, W * H);
    assert.ok(control.maxRel > 1e-2, `control: ${control.maxRel}`);
});

// ---------------------------------------------------------------- coverage
test("coverage: Main's two passes cover every pixel on both sides; Shadow discards the pixels the shipped Shadow discards, the checkerboard and the cut", { skip }, async () =>
{
    const { maps } = makeMaps(1212);
    const records = makeRecords(1212, direction(LIGHTS[0]));
    const covered = target => Array.from({ length: W * H }, (_, p) => target[p * 4] !== SENTINEL);
    const count = mask => mask.filter(Boolean).length;
    const c = { light: LIGHTS[0], cull: 1, maps, material: {} };
    const result = {};
    for (const pass of [ "Main", "Main/1" ])
    {
        const [ s ] = await draw(pipelines[`shipped${pass}`], { ...shippedResources(shipped.get(pass), c), ...(pass === "Main" ? { t0: maps.DiffuseMap } : {}) }, { records });
        const [ o ] = await draw(pipelines[`ours${pass}`], oursResources(ours.get(pass), c), { records });
        result[pass] = [ count(covered(s)), count(covered(o)) ];
        assert.deepEqual(result[pass], [ W * H, W * H ], pass);
    }
    // The checkerboard: a pixel is kept where its x and y have the same parity.
    const checker = Array.from({ length: W * H }, (_, p) => (p % W) % 2 === Math.floor(p / W) % 2);
    for (const CutMaskInfluence of [ 0, 0.35, 1, 1.4 ])
    {
        const material = { CutMaskInfluence: [ CutMaskInfluence ] };
        const shadowBound = { "pixel:cb0": uniformBuffer(localConstants(shipped.get("Shadow"), shipped.get("Shadow").pixel, material)), cb2: uniformBuffer(registers(15, { 14: [ 0, 0, 1, 10 ] })), t0: maps.CutMaskMap };
        const [ s ] = await draw(pipelines.shippedShadow, shadowBound, { records });
        const [ o ] = await draw(pipelines.oursShadow, oursResources(ours.get("Shadow"), { ...c, material }), { records });
        assert.deepEqual(covered(o), covered(s), `Shadow, CutMaskInfluence ${CutMaskInfluence}`);
        const kept = covered(s);
        // Nothing the checkerboard discards is kept.
        assert.ok(kept.every((k, p) => !k || checker[p]), `CutMaskInfluence ${CutMaskInfluence}`);
        result[`Shadow ${CutMaskInfluence}`] = count(kept);
    }
    measured.push([ "coverage", 1212, result ]);
    // At influence 0 the cut mask counts for nothing: the checkerboard alone, half the pixels.
    assert.equal(result["Shadow 0"], W * H / 2);
    // Above 0 the cut takes more.
    assert.ok(result["Shadow 1"] < W * H / 2 - 100 && result["Shadow 1"] > 100, `${result["Shadow 1"]}`);
});

test("report the measured differences", { skip }, () =>
{
    for (const [ name, seed, r ] of measured) console.log(`# ${name} ${seed}: ${JSON.stringify(r)}`);
});
