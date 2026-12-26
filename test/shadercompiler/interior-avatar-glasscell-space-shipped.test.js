// The V5 space cell glass (custom/interior/glassshadercellcube.fx) against the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/glassshadercellcube.sm_depth, translated to WGSL by the format
// reader, on Dawn through support/skinSpaceDawn.js.
//
// The shipped lit pass (Main pass 1) is the full glass's (interior-avatar-glass-space-shipped.test.js) but for its
// reflection: CellReflectionMap and CellReflection2ndMap, lerped by saturate( CellReflectionInterpolation ), read along
// the reflected direction times ( -1, 1, -1 ) at level -mip, where the full glass reads its one cube at level mip. Its
// pass 0, vertex stage and Shadow are the full glass's, byte for byte, so the full glass's test covers ours.
// - The colour compared is the sum the shipped stage saturates, before its power of 1 / 2.2, against ours through
//   GetGlassShaderSpaceColor in a test technique that fetches the reflection as our lit pass does; the alpha
//   alongside. Our real lit pass is compared too: its output is the sRGB encode of the saturated shipped sum at gamma 1.
// - The shipped side's terms are isolated: one interior light whose attenuation, spot and spot-shadow terms are exactly
//   1, the scene ambient 0; or no light and the ambient alone. Ours: the sun along the light; or one local light in
//   the transparent tile list, its colour times its V5 falloff the shipped light's colour; or the ambient alone,
//   AmbientColor the shipped ambient raised to 2.2, as the shipped stage raises it.
// - The reflection alone (the other weights 0) at interpolations 0, 0.35 and 1, and past the ends (-0.5 and 1.6,
//   saturated); with two cubes of different texels at every mip, so a wrong cube, direction or level shows.
// - Level -mip: at the usual mip bias the mip is 0 or more and both sides read the base level; with the bias at -3.5 the
//   mip is -3 to 0, the level 0 to 3, and both sides read the smaller mips.
// - Negative controls change one input of ours and must differ.
// Not compared: the ambient's normal (the shipped ambient reads none), environment map and SH, our sun scale and
// shadow; the terms the full glass's test covers (Fresnel, lobe, glow, CE-291, CE-292) are compared only lit together.
//
// Game files are never committed: the shipped containers are read through tools-core's service and the file skips
// when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { getDevice, releaseDevice } from "./support/dawn.js";
import {
    W, H, SENTINEL, LIGHTS, direction, hash, texture, makeRecords, setup, translateShipped,
    draw, uniformBuffer, registers, shippedResources, oursResources, characterObjectData
} from "./support/skinSpaceDawn.js";
import { clientResources } from "../support/clientResources.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/glassshadercellcube.sm_depth";
const SHIPPED_FULL = "res:/graphics/effect.dx11/managed/interior/avatar/glassshader.sm_depth";

// Our effect, plus a technique whose pixel stage writes the colour the lit pass has before its output, and its alpha,
// the reflection fetched as our lit pass fetches it.
const SOURCE = `
#include "glassshadercellcube.fx"

float4 GlassCellTapPS( SkinVSOutput input ) : SV_Target0
{
    float2 normalMap = NormalMap.Sample( GlowMapSampler, input.texCoord.xy ).xy;
    GlassShaderSurface surface = GetGlassShaderSurface( input.texCoord, normalMap, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float3 direction = surface.reflectionDirection * float3( -1.0, 1.0, -1.0 );
    float3 reflection = lerp( CellReflectionMap.SampleLevel( ClothingReflectionCubeSampler, direction, -surface.reflectionMip ).rgb,
        CellReflection2ndMap.SampleLevel( ClothingReflectionCubeSampler, direction, -surface.reflectionMip ).rgb, saturate( CellReflectionInterpolation ) );
    return float4( GetGlassShaderSpaceColor( surface, reflection, input.worldPosition, input.position.xy ), GetGlassShaderAlpha( surface.diffuseMap ) );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 GlassShaderVS();
        PixelShader = compile ps_5_0 GlassCellTapPS();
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

// The cell cubes' face size; each has the full mip chain, 8 to 1, each level's texels its own.
const CUBE_SIZE = 8;

/**
 * A cube whose every texel of every mip is random.
 *
 * @param {number} seed The hash seed.
 * @returns {GPUTextureView} The view.
 */
function cube(seed)
{
    const levels = [];
    for (let size = CUBE_SIZE, level = 0; size >= 1; size >>= 1, level++)
    {
        const data = new Float32Array(size * size * 6 * 4);
        for (let i = 0; i < size * size * 6; i++) data.set([ 0.05 + 0.95 * hash(i, level, seed), 0.05 + 0.95 * hash(i, level, seed + 1), 0.05 + 0.95 * hash(i, level, seed + 2), 1 ], i * 4);
        levels.push(data);
    }
    return texture("rgba32float", CUBE_SIZE, CUBE_SIZE, levels, 16, { layers: 6, dimension: "cube" });
}

/**
 * The per-pixel maps: GlowMap, NormalMap, SpecularMap, DiffuseMap and CutMaskMap random, every 37th normal
 * (0.99, 0.99); the two cell cubes.
 *
 * @param {number} seed The hash seed.
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} The texture views by name.
 */
function makeMaps(seed)
{
    const rgba = fill =>
    {
        const data = new Float32Array(W * H * 4);
        for (let p = 0; p < W * H; p++) data.set(fill(p % W, Math.floor(p / W), p), p * 4);
        return texture("rgba32float", W, H, data, 16);
    };
    const r = (x, y, k) => hash(x, y, seed + k);
    const maps = {
        GlowMap: rgba((x, y) => [ r(x, y, 1), r(x, y, 2), r(x, y, 3), 1 ]),
        NormalMap: rgba((x, y, p) => (p % 37 === 0 ? [ 0.99, 0.99, 0, 1 ] : [ 0.1 + 0.8 * r(x, y, 4), 0.1 + 0.8 * r(x, y, 5), 0, 1 ])),
        SpecularMap: rgba((x, y) => [ 0.05 + 0.95 * r(x, y, 21), 0.05 + 0.95 * r(x, y, 22), 0.05 + 0.95 * r(x, y, 23), 0.05 + 0.9 * r(x, y, 24) ]),
        DiffuseMap: rgba((x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), r(x, y, 28) ]),
        CutMaskMap: rgba((x, y) => [ r(x, y, 29), 0, 0, 1 ]),
        CellReflectionMap: cube(seed + 40),
        CellReflection2ndMap: cube(seed + 50)
    };
    return { maps, nanNormal: [] };
}

// The material, the same on both sides: every term on, the full glass test's, and an interpolation between the cubes.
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
    GlassTransparencyOptions: [ 0.7, 0, 0, 0 ],
    CellReflectionInterpolation: [ 0.35 ]
};

// The reflection alone: the diffuse, the lobe, the Fresnel term and the glow off.
const REFLECTION_ONLY = { GlassOptions: [ 0.5, 0, 0, 60 ], GlassOptions2: [ 0, 3, 0, 0 ] };

// The shipped lit pixel stage's textures, t0 to t10: the four material maps, the four spot shadow maps held at 1, the
// noise map at 0.3, then CellReflection2ndMap and CellReflectionMap.
const SHIPPED_TEXTURES = [ "GlowMap", "NormalMap", "SpecularMap", "DiffuseMap", "one", "one", "one", "one", "noise", "CellReflection2ndMap", "CellReflectionMap" ];

const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: "/custom/interior/interior-avatar-glasscell-space-tap.fx", source: SOURCE, tapShipped: tapSaturate, lit: "Main/1", material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
const measured = [];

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
 * The shipped side's per-frame and light blocks: the scene ambient, and one light (or none) at the case's light, its
 * colour as given, radius 1e6, falloff 64, spot cosines 3 and 2; slots 0-3 shadowed through the spot maps held at 1.
 *
 * @param {object} c The case.
 * @param {{ color?: number[], ambient?: number[], count?: number }} [options] The light's colour, the ambient, the count.
 * @returns {object} cb2 and cb4.
 */
function shippedScene(c, { color = LIGHT_COLOR, ambient = [ 0, 0, 0 ], count = 1 } = {})
{
    const lights = new Float32Array(79 * 4);
    new Int32Array(lights.buffer)[0] = count;
    lights.set([ ...c.light.position, 1e6, ...color, 64, 0, 0, 3, 2 ], 4);
    for (let k = 0; k < 4; k++) lights.set([ 0, 0, 0, 0.5, 0, 0, 0, 0.5, 0, 0, 0, 0, 0, 0, 0, 1 ], (63 + 4 * k) * 4);
    return {
        cb2: uniformBuffer(registers(15, { 4: [ ...ambient, 0 ], 9: [ 0, 0, 0, c.cull ], 14: [ 0, 0, 1, 1 ] })),
        cb4: uniformBuffer(lights)
    };
}

/**
 * Our side's light inputs: the sun of colour 0, the ambient, and one local light (or none) in every tile's transparent
 * list.
 *
 * @param {object} c The case.
 * @param {{ ambient?: number[], light?: boolean }} [options] The ambient, and whether the local light is on.
 * @returns {Promise<object>} cb2, cb4, LightBuffer and LightIndexBuffer.
 */
async function tileLight(c, { ambient = [ 0, 0, 0 ], light = true } = {})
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
    for (let t = 0; t < tileCount && light; t++) index[t * 3 + 1] = HEADS;
    return {
        "pixel:cb2": uniformBuffer(registers(118, { 12: [ 0, 0, 1, 0 ], 13: [ 0, 0, 0, 0 ], 14: [ ...ambient, 0 ], 15: [ 0, 0, 0, 0 ], 17: [ W, H, 1, 0 ], 21: [ 0, 0, 1, 1 ] })),
        "pixel:cb4": characterObjectData({ ambient: [ ...ambient, 0 ] }),
        LightBuffer: storage(lightData),
        LightIndexBuffer: storage(index)
    };
}

// ---------------------------------------------------------------- cases and comparisons
/**
 * A case: maps and records whose normals lean toward the light or away from it.
 *
 * @param {number} seed The seed.
 * @param {{ light?: object, cull?: number, material?: object, behind?: boolean }} [options] The options.
 * @returns {import("./support/skinSpaceDawn.js").SkinCase} The case.
 */
function glassCase(seed, { light = LIGHTS[0], cull = 1, material = {}, behind = false } = {})
{
    const toward = direction(light).map(v => (behind ? -v : v));
    return { light, cull, material, maps: makeMaps(seed).maps, records: makeRecords(seed, toward) };
}

/**
 * Compares two colour targets over the pixels both cover, and their alphas.
 *
 * @param {Float32Array} a The first colour.
 * @param {Float32Array} b The second colour.
 * @returns {{ cases: number, covOnlyOne: number, nonFinite: number, maxAbs: number, maxRel: number, overSpecular: number,
 *   alphaAbs: number }} The comparison.
 */
function compare(a, b)
{
    const r = { cases: 0, covOnlyOne: 0, nonFinite: 0, maxAbs: 0, maxRel: 0, overSpecular: 0, alphaAbs: 0 };
    for (let p = 0; p < W * H; p++)
    {
        const coveredA = a[p * 4] !== SENTINEL, coveredB = b[p * 4] !== SENTINEL;
        if (coveredA !== coveredB) { r.covOnlyOne++; continue; }
        if (!coveredA) continue;
        r.cases++;
        for (let k = 0; k < 3; k++)
        {
            const x = a[p * 4 + k], y = b[p * 4 + k];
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
 * Draws a case through the shipped tap, lit by its light (the harness's), and our tap, lit by the sun along it.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase & { oursMaps?: Object<string, GPUTextureView> }} c The case;
 *   c.oursMaps over our side's maps.
 * @returns {Promise<{ all: object, a: Float32Array, b: Float32Array }>} The comparison and both colours.
 */
async function drawSun(c)
{
    const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main/1"), c), ...shippedScene(c) }, { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...(c.oursMaps ? c.oursMaps : {}) }, { records: c.records });
    return { all: compare(a, b), a, b };
}

/**
 * Asserts a comparison covers every pixel, is within the specular tolerance, and the alphas within 1e-6.
 *
 * @param {string} name The case.
 * @param {object} r The comparison.
 */
function assertMatch(name, r)
{
    assert.equal(r.cases, W * H, name);
    assert.equal(r.covOnlyOne, 0, name);
    assert.equal(r.nonFinite, 0, name);
    assert.equal(r.overSpecular, 0, `${name}: largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
    assert.ok(r.alphaAbs <= 1e-6, `${name}: alpha differs by ${r.alphaAbs}`);
}

/**
 * The pixels with any colour.
 *
 * @param {Float32Array} target A colour target.
 * @returns {number} The pixels.
 */
function lit(target)
{
    let count = 0;
    for (let p = 0; p < W * H; p++) if (target[p * 4] > 0 || target[p * 4 + 1] > 0 || target[p * 4 + 2] > 0) count++;
    return count;
}

// ---------------------------------------------------------------- tests
test("the shipped cell glass's pass 0, vertex stages and Shadow are the full glass's; its lit pass reads the two cell cubes and CellReflectionInterpolation", { skip }, async () =>
{
    const resources = await clientResources();
    const full = translateShipped(await resources.Read(SHIPPED_FULL), SHIPPED_FULL);
    for (const pass of [ "Main", "Main/1", "Shadow" ]) assert.equal(shipped.get(pass).vertex, full.get(pass).vertex, `${pass} vertex`);
    for (const pass of [ "Main", "Shadow" ]) assert.equal(shipped.get(pass).pixel, full.get(pass).pixel, `${pass} pixel`);
    assert.deepEqual(shipped.get("Main/1").constants.map(k => k.name).sort(), [ "TransformUV0", ...Object.keys(MATERIAL) ].sort());
    assert.equal([ ...shipped.get("Main/1").pixel.matchAll(/textureSampleLevel\(t(9|10), s2, /gu) ].length, 2);
});

test("lit together, the sun against the shipped light, in front and behind: within the specular tolerance, alpha to 1e-6", { skip }, async () =>
{
    for (const [ seed, light, cull, behind ] of [ [ 101, LIGHTS[0], 1, false ], [ 202, LIGHTS[1], -1, true ] ])
    {
        const { all, b } = await drawSun(glassCase(seed, { light, cull, behind }));
        measured.push([ `lit together, ${behind ? "behind" : "in front"}`, seed, { ...all, lit: lit(b) } ]);
        assertMatch("lit", all);
    }
});

test("one local light in the transparent tile list, its colour times its falloff the shipped light's, in front and behind", { skip }, async () =>
{
    for (const [ seed, light, cull, behind ] of [ [ 303, LIGHTS[0], 1, false ], [ 404, LIGHTS[1], -1, true ] ])
    {
        const c = glassCase(seed, { light, cull, behind });
        const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main/1"), c), ...shippedScene(c, { color: LIGHT_COLOR.map(v => v * falloff(light.distance, RADIUS)) }) }, { records: c.records });
        const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...await tileLight(c) }, { records: c.records });
        const r = compare(a, b);
        measured.push([ `local light, ${behind ? "behind" : "in front"}`, seed, r ]);
        assertMatch("local light", r);
    }
});

test("the ambient alone: the shipped scene ambient raised to 2.2 against our AmbientColor of that value", { skip }, async () =>
{
    const ambient = [ 0.6, 0.45, 0.3 ];
    const linear = ambient.map(v => Math.fround(v) ** 2.2);
    const c = glassCase(505, { material: { GlassOptions2: [ 0, 3, 0, 0 ], MaterialCubeReflection: [ 0, 2.5, 1.3, 0 ] } });
    const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main/1"), c), ...shippedScene(c, { ambient, count: 0 }) }, { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...await tileLight(c, { ambient: linear, light: false }) }, { records: c.records });
    const r = compare(a, b);
    measured.push([ "ambient", 505, { ...r, lit: lit(b) } ]);
    assertMatch("ambient", r);
    assert.equal(lit(b), W * H);
});

test("the reflection alone at interpolations -0.5, 0, 0.35, 1 and 1.6: within the specular tolerance; 0 and 1 read different cubes, -0.5 is 0 and 1.6 is 1 on both sides", { skip }, async () =>
{
    const colours = {};
    for (const t of [ -0.5, 0, 0.35, 1, 1.6 ])
    {
        const { all, a, b } = await drawSun(glassCase(606, { material: { ...REFLECTION_ONLY, CellReflectionInterpolation: [ t ] } }));
        measured.push([ `reflection, interpolation ${t}`, 606, { ...all, lit: lit(b) } ]);
        assertMatch(`interpolation ${t}`, all);
        assert.ok(lit(b) > 1000, `${t}: ${lit(b)} pixels reflect`);
        colours[t] = { a, b };
    }
    const cubes = compare(colours[0].a, colours[1].a);
    const below = [ compare(colours[-0.5].a, colours[0].a), compare(colours[-0.5].b, colours[0].b) ];
    const above = [ compare(colours[1.6].a, colours[1].a), compare(colours[1.6].b, colours[1].b) ];
    measured.push([ "the two cubes", 606, { cubes, below, above } ]);
    assert.ok(cubes.maxRel > 1e-1 && cubes.overSpecular > 1000, `0 against 1: ${cubes.maxRel}`);
    for (let i = 0; i < 2; i++)
    {
        assert.equal(below[i].maxAbs, 0);
        assert.equal(above[i].maxAbs, 0);
    }
});

test("level -mip: at the usual bias both sides read the base level; with the bias at -3.5 both read mips 0 to 3, and the colour moves", { skip }, async () =>
{
    const base = await drawSun(glassCase(707, { material: REFLECTION_ONLY }));
    const lower = await drawSun(glassCase(707, { material: { ...REFLECTION_ONLY, MaterialCubeReflectionControl: [ 0.6, -3.5, 3, 0 ] } }));
    // At the usual bias, changing the bias from 0.5 to 2.5 keeps the mip 0 or more: the level stays 0 on both sides.
    const raised = await drawSun(glassCase(707, { material: { ...REFLECTION_ONLY, MaterialCubeReflectionControl: [ 0.6, 2.5, 3, 0 ] } }));
    const moved = [ compare(base.a, lower.a), compare(base.b, lower.b) ];
    const same = [ compare(base.a, raised.a), compare(base.b, raised.b) ];
    measured.push([ "level -mip", 707, { base: base.all, lower: lower.all, raised: raised.all, moved, same } ]);
    assertMatch("base", base.all);
    assertMatch("bias -3.5", lower.all);
    assertMatch("bias 2.5", raised.all);
    for (let i = 0; i < 2; i++)
    {
        assert.ok(moved[i].maxRel > 1e-2 && moved[i].overSpecular > 100, `moved ${i}: ${moved[i].maxRel}`);
        assert.equal(same[i].maxAbs, 0);
    }
});

test("our real lit pass writes the sRGB encode, at gamma 1, of the saturated shipped sum", { skip }, async () =>
{
    const c = glassCase(808);
    const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main/1"), c), ...shippedScene(c) }, { records: c.records });
    const [ out ] = await draw(pipelines["oursMain/1"], oursResources(ours.get("Main/1"), c), { records: c.records });
    const encode = v => (v < 0.0031308 ? v * 12.92 : Math.pow(v, 1 / 2.4) * 1.055 - 0.055);
    let worst = 0, clamped = 0;
    for (let p = 0; p < W * H; p++)
    {
        for (let k = 0; k < 3; k++)
        {
            const s = a[p * 4 + k];
            if (s > 1) clamped++;
            const expected = encode(Math.min(Math.max(s, 1e-35), 1));
            worst = Math.max(worst, Math.abs(out[p * 4 + k] - expected) / Math.max(expected, 1e-2));
        }
    }
    measured.push([ "our lit pass", 808, { worst, clamped } ]);
    assert.ok(worst <= 1e-4, `the output is off by ${worst}`);
});

test("negative controls: our interpolation, cubes swapped, mip bias, or view mirrored differ from the shipped stage", { skip }, async () =>
{
    const c = glassCase(909, { material: REFLECTION_ONLY });
    assertMatch("control", (await drawSun(c)).all);
    const controls = [
        [ "interpolation", (await drawSun({ ...c, ours: { CellReflectionInterpolation: [ 0.8 ] } })).all ],
        [ "cubes swapped", (await drawSun({ ...c, oursMaps: { CellReflectionMap: c.maps.CellReflection2ndMap, CellReflection2ndMap: c.maps.CellReflectionMap } })).all ],
        [ "mip bias", (await drawSun({ ...c, ours: { MaterialCubeReflectionControl: [ 0.6, -3.5, 3, 0 ] } })).all ],
        [ "mirrored", (await drawSun({ ...c, oursCull: -1 })).all ]
    ];
    for (let i = 0; i < controls.length; i++)
    {
        const [ name, r ] = controls[i];
        measured.push([ name, 909, r ]);
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}`);
    }
});

test("report the measured differences", { skip }, () =>
{
    for (let i = 0; i < measured.length; i++)
    {
        const [ name, seed, r ] = measured[i];
        console.log(`# ${name} ${seed}: ${JSON.stringify(r)}`);
    }
});
