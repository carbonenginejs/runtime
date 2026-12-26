// The V5 space fast glass (custom/interior/glassshader_fast.fx and glassshader_fast_dxt5n.fx, glassshader.fx with
// AVATAR_GLASS_FAST) against the shipped res:/graphics/effect.dx11/managed/interior/avatar/glassshader_fast.sm_depth
// and glassshader_fast_dxt5n.sm_depth, translated to WGSL by the format reader, on Dawn through
// support/skinSpaceDawn.js.
//
// The shipped fast lit pass (Main pass 1) lights by its interior lights alone, each white at full strength: its loop
// reads each light's position and its two cube-shadow influences, no colour, radius, falloff or cone. It adds the scene
// ambient, as it is, times DiffuseMap and MaterialDiffuseColor, the glow, and the reflection cube read at its own mip
// along the view mirrored about the normal, weighted by GlassOptions.x times the lights' N.L summed and saturated
// (each light's N.L times its cube-shadow factor); no Fresnel term. It saturates the sum and writes it, with the full
// glass's alpha. Ours (GlassShaderSpace.fxh, glassshader.fx) reads the cube with Sample, drops the Fresnel term and
// weights the reflection by the sun's and the tile lights' N.L, the sun's times its shadow and scale.
// - The colour compared is the sum the shipped stage saturates, against ours through GetGlassShaderSpaceColor in a test
//   technique; the alpha alongside. The shipped side's terms are isolated: one interior light whose cube shadow is
//   exactly 1 (both influences 0), the scene ambient 0; or no light and the ambient alone. Ours: the sun of colour 1
//   along the light; or one local light in the transparent tile list, its colour 1 over its V5 falloff; or the sun
//   and a tile light against two shipped lights, with the reflection's weight past 1 at some pixels.
// - Each term on its own (the diffuse, the lobe, the reflection, the glow) and together, in front and behind.
// - The reflection's mip: the cube has a full mip chain of different texels; points are drawn, so both sides' implicit
//   level is the base level.
// - No Fresnel: GlassOptions2.x and .y change neither side.
// - The shipped light's colour is not read: a light of colour 0 and of colour (1.3, 0.9, 0.6) give the same colour.
// - Negative controls change one input of ours and must differ.
// - Pass 0, the vertex stage and Shadow: the shipped fast stages are the full glass's, byte for byte, so the full
//   glass's test covers ours.
// - _fast_dxt5n: its shipped lit pass differs from _fast's only in the normal fetch; ours against it on the normal map
//   with red and alpha exchanged.
// Not compared: the shipped light colour, attenuation and cone (it reads none), its cube shadows past exactly 1, the
// ambient's normal (the shipped ambient reads none), environment map and SH, our sun scale and shadow, the output.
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

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/glassshader_fast.sm_depth";
const SHIPPED_DXT5N = "res:/graphics/effect.dx11/managed/interior/avatar/glassshader_fast_dxt5n.sm_depth";
const SHIPPED_FULL = "res:/graphics/effect.dx11/managed/interior/avatar/glassshader.sm_depth";

/**
 * Our effect, plus a technique whose pixel stage writes the colour the lit pass has before its output, and its alpha.
 *
 * @param {string} entry The entry to include.
 * @returns {string} The tap effect.
 */
const tapSource = entry => `
#include "${entry}"

float4 GlassShaderTapPS( SkinVSOutput input ) : SV_Target0
{
    float2 normalMap = GetAvatarNormalMapXY( NormalMap.Sample( GlowMapSampler, input.texCoord.xy ) );
    GlassShaderSurface surface = GetGlassShaderSurface( input.texCoord, normalMap, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float3 reflection = GlassReflectionCube.Sample( ClothingReflectionCubeSampler, surface.reflectionDirection ).rgb;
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
 * The shipped lit pixel stage, writing the sum its saturate takes; its alpha as it is.
 *
 * @param {string} pixel The translated stage.
 * @returns {string} The tapped stage.
 */
function tapSaturate(pixel)
{
    const write = [ ...pixel.matchAll(/let swizzleWrite0 = clamp\((.*), vec3<f32>\(0\.0\), vec3<f32>\(1\.0\)\);/gu) ];
    assert.equal(write.length, 1, "the saturated colour write");
    return pixel.replace(write[0][0], `let swizzleWrite0 = ${write[0][1]};`);
}

// GlassReflectionCube's face size; it has the full mip chain, 8 to 1, each level's texels its own.
const CUBE_SIZE = 8;

/**
 * The per-pixel maps: GlowMap, NormalMap, SpecularMap, DiffuseMap and CutMaskMap random, every 37th normal
 * (0.99, 0.99), and a cube whose every texel of every mip is random.
 *
 * @param {number} seed The hash seed.
 * @param {{ swizzle?: boolean }} [options] Whether NormalMap has red and alpha exchanged, for the dxt5n fetch.
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} The texture views by name.
 */
function makeMaps(seed, { swizzle = false } = {})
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
    const normal = (x, y, p) => (p % 37 === 0 ? [ 0.99, 0.99, 0, 0.3 ] : [ 0.1 + 0.8 * r(x, y, 4), 0.1 + 0.8 * r(x, y, 5), 0, 0.3 ]);
    const maps = {
        GlowMap: rgba((x, y) => [ r(x, y, 1), r(x, y, 2), r(x, y, 3), 1 ]),
        NormalMap: rgba((x, y, p) => { const t = normal(x, y, p); return swizzle ? [ t[3], t[1], t[2], t[0] ] : t; }),
        SpecularMap: rgba((x, y) => [ 0.05 + 0.95 * r(x, y, 21), 0.05 + 0.95 * r(x, y, 22), 0.05 + 0.95 * r(x, y, 23), 0.05 + 0.9 * r(x, y, 24) ]),
        DiffuseMap: rgba((x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), r(x, y, 28) ]),
        CutMaskMap: rgba((x, y) => [ r(x, y, 29), 0, 0, 1 ]),
        GlassReflectionCube: texture("rgba32float", CUBE_SIZE, CUBE_SIZE, levels, 16, { layers: 6, dimension: "cube" })
    };
    return { maps, nanNormal: [] };
}

// The material, the same on both sides: every term on, a specular power of 60 at most. The cube reflection's
// constants are ours alone (the shipped fast stage has none); our fast entry reads none of them either.
const MATERIAL = {
    MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 1 ],
    MaterialCutoutColor: [ 0.6, 0.3, 0.2, 1.6 ],
    GlassOptions: [ 0.5, 0.8, 1.2, 60 ],
    GlassOptions2: [ 0.6, 3, 0.8, 0 ],
    GlowColor: [ 0.7, 0.4, 0.2, 1 ],
    GlassTransparencyColor: [ 0.8, 0.9, 0.6, 1 ],
    GlassTransparencyOptions: [ 0.7, 0, 0, 0 ]
};

// Each term on its own; the others' weights 0.
const NONE = { GlassOptions: [ 0, 0, 0, 60 ], GlassOptions2: [ 0.6, 3, 0, 0 ] };
const TERMS = {
    diffuse: { ...NONE, GlassOptions: [ 0, 0.8, 0, 60 ] },
    specular: { ...NONE, GlassOptions: [ 0, 0, 1.2, 60 ] },
    reflection: { ...NONE, GlassOptions: [ 0.5, 0, 0, 60 ] },
    // The glow map is read where the texture coordinate was before TransformUV0.
    glow: { ...NONE, GlassOptions2: [ 0.6, 3, 0.8, 0 ], TransformUV0: [ 0.25, 0.25, 2.25, 2.25 ] }
};

// The shipped lit pixel stage's textures, t0 to t4; its cube shadows, t10 and t11, are left to the harness's zero
// cube, which the influences of 0 turn into factors of exactly 1.
const SHIPPED_TEXTURES = [ "GlowMap", "NormalMap", "SpecularMap", "DiffuseMap", "GlassReflectionCube" ];

const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: "/custom/interior/interior-avatar-glassfast-space-tap.fx", source: tapSource("glassshader_fast.fx"), tapShipped: tapSaturate, lit: "Main/1", material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
const measured = [];

// ---------------------------------------------------------------- lights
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
 * The shipped side's per-frame and light blocks: the scene ambient, and lights at the given positions with a colour,
 * radius 1e6 and both cube-shadow influences 0; the two cube-shadow casters 1000 units away.
 *
 * @param {object} c The case.
 * @param {number[][]} positions The lights' positions.
 * @param {{ ambient?: number[], color?: number[] }} [options] The scene ambient, and the lights' colour.
 * @returns {object} cb2 and cb4.
 */
function shippedScene(c, positions, { ambient = [ 0, 0, 0 ], color = [ 0, 0, 0 ] } = {})
{
    const lights = new Float32Array(79 * 4);
    new Int32Array(lights.buffer)[0] = positions.length;
    for (let i = 0; i < positions.length; i++) lights.set([ ...positions[i], 1e6, ...color, 64, 0, 0, 3, 2 ], (1 + 6 * i) * 4);
    lights.set([ 1000, 0, 0, 1, 0, 1000, 0, 1 ], 61 * 4);
    return {
        cb2: uniformBuffer(registers(15, { 4: [ ...ambient, 0 ], 9: [ 0, 0, 0, c.cull ], 14: [ 0, 0, 1, 1 ] })),
        cb4: uniformBuffer(lights)
    };
}

/**
 * Our side's light inputs: the sun along a direction with a colour, the ambient, and local lights in every tile's
 * transparent list, each at a position with a colour. Without a sun colour the sun scale is 0 too: the reflection's
 * weight takes the sun's N.L whatever its colour, as the shipped weight takes each light's whatever its colour.
 *
 * @param {{ sun?: number[], sunColor?: number[], ambient?: number[], tiles?: { position: number[], color: number[] }[] }} lighting
 *   The lighting.
 * @returns {Promise<object>} cb2, cb4, LightBuffer and LightIndexBuffer.
 */
async function oursLights({ sun = [ 0, 0, 1 ], sunColor = [ 0, 0, 0 ], ambient = [ 0, 0, 0 ], tiles = [] })
{
    const device = await getDevice();
    const storage = data =>
    {
        const buffer = device.createBuffer({ size: Math.max(16, data.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(buffer, 0, data);
        return buffer;
    };
    const lightData = new Float32Array(Math.max(1, tiles.length) * 12);
    for (let i = 0; i < tiles.length; i++)
    {
        lightData.set([ ...tiles[i].position, RADIUS, ...tiles[i].color ], i * 12);
        new Uint32Array(lightData.buffer)[i * 12 + 7] = 1 << 16;
    }
    const tileCount = Math.ceil(W / 16) * Math.ceil(H / 16);
    const HEADS = tileCount * 3;
    const index = new Uint32Array(HEADS + 2 * tiles.length + 4);
    for (let t = 0; t < tileCount && tiles.length; t++) index[t * 3 + 1] = HEADS;
    for (let i = 0; i < tiles.length; i++) index.set([ i, i + 1 < tiles.length ? HEADS + 2 * (i + 1) : 0 ], HEADS + 2 * i);
    return {
        "pixel:cb2": uniformBuffer(registers(118, { 12: [ ...sun, 0 ], 13: [ ...sunColor, 0 ], 14: [ ...ambient, 0 ], 15: [ 0, 0, 0, 0 ], 17: [ W, H, 1, 0 ], 21: [ 0, 0, 1, 1 ] })),
        "pixel:cb4": characterObjectData({ ambient: [ ...ambient, 0 ], sun: [ 1, 1, 1, sunColor[0] || sunColor[1] || sunColor[2] ? 1 : 0 ] }),
        LightBuffer: storage(lightData),
        LightIndexBuffer: storage(index)
    };
}

/**
 * A white tile light at a light's position: colour 1 over its falloff at the origin.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinLight} light The light.
 * @returns {{ position: number[], color: number[] }} The tile light.
 */
function whiteTile(light)
{
    const k = 1 / falloff(light.distance, RADIUS);
    return { position: light.position, color: [ k, k, k ] };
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
 * Draws a case through the shipped tap, lit by lights at positions, and our tap, lit as given.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @param {number[][]} positions The shipped lights' positions.
 * @param {object} lighting Our lighting, as oursLights takes it.
 * @param {object} [scene] The shipped scene's options, as shippedScene takes them.
 * @returns {Promise<{ all: object, a: Float32Array, b: Float32Array }>} The comparison and both colours.
 */
async function drawCase(c, positions, lighting, scene)
{
    const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main/1"), c), ...shippedScene(c, positions, scene) }, { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...await oursLights(lighting) }, { records: c.records });
    return { all: compare(a, b), a, b };
}

/**
 * The sun of colour 1 along the case's light, against the shipped light at its position.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @returns {Promise<{ all: object, a: Float32Array, b: Float32Array }>} The comparison and both colours.
 */
const drawSun = c => drawCase(c, [ c.light.position ], { sun: direction(c.light), sunColor: [ 1, 1, 1 ] });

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
test("the shipped fast lit pass takes no cube-reflection constants; its pass 0, vertex stage and Shadow are the full glass's", { skip }, async () =>
{
    const resources = await clientResources();
    const full = translateShipped(await resources.Read(SHIPPED_FULL), SHIPPED_FULL);
    for (const pass of [ "Main", "Main/1", "Shadow" ]) assert.equal(shipped.get(pass).vertex, full.get(pass).vertex, `${pass} vertex`);
    for (const pass of [ "Main", "Shadow" ]) assert.equal(shipped.get(pass).pixel, full.get(pass).pixel, `${pass} pixel`);
    assert.deepEqual(shipped.get("Main/1").constants.map(k => k.name).sort(), [ "TransformUV0", ...Object.keys(MATERIAL) ].sort());
});

test("each term on its own and all together, the sun of colour 1 against the shipped light, in front and behind: within the specular tolerance, alpha to 1e-6", { skip }, async () =>
{
    for (const [ seed, light, cull, behind ] of [ [ 101, LIGHTS[0], 1, false ], [ 202, LIGHTS[1], -1, true ] ])
    {
        const terms = Object.entries({ ...TERMS, together: {} });
        for (let i = 0; i < terms.length; i++)
        {
            const [ term, material ] = terms[i];
            const { all, b } = await drawSun(glassCase(seed, { light, cull, material, behind }));
            measured.push([ `sun, ${term}, ${behind ? "behind" : "in front"}`, seed, { ...all, lit: lit(b) } ]);
            assertMatch(term, all);
            assert.ok(lit(b) > 200, `${term}: ${lit(b)} pixels lit`);
        }
    }
});

test("one local light in the transparent tile list, its colour 1 over its falloff, against the shipped light, in front and behind", { skip }, async () =>
{
    for (const [ seed, light, cull, behind ] of [ [ 303, LIGHTS[0], 1, false ], [ 404, LIGHTS[1], -1, true ] ])
    {
        const { all, b } = await drawCase(glassCase(seed, { light, cull, behind }), [ light.position ], { tiles: [ whiteTile(light) ] });
        measured.push([ `local light, ${behind ? "behind" : "in front"}`, seed, { ...all, lit: lit(b) } ]);
        assertMatch("local light", all);
    }
});

test("two lights: our sun and a tile light against the shipped two lights; the reflection's weight saturated after the sum, past 1 at some pixels", { skip }, async () =>
{
    const c = glassCase(505, { material: TERMS.reflection });
    const both = { sun: direction(LIGHTS[0]), sunColor: [ 1, 1, 1 ], tiles: [ whiteTile(LIGHTS[1]) ] };
    const two = await drawCase(c, [ LIGHTS[0].position, LIGHTS[1].position ], both);
    // Each light alone, on the shipped side: where the summed N.L passes 1 the two together are less than the sum of
    // the two alone; where it does not, they are that sum.
    const first = await drawSun(c);
    const second = await drawCase(c, [ LIGHTS[1].position ], { tiles: [ whiteTile(LIGHTS[1]) ] });
    let saturated = 0, summed = 0;
    for (let p = 0; p < W * H; p++)
    {
        const x = two.a[p * 4], s = first.a[p * 4] + second.a[p * 4];
        if (first.a[p * 4] <= 1e-4 || second.a[p * 4] <= 1e-4) continue;
        if (x < s * (1 - 1e-3)) saturated++;
        else if (Math.abs(x - s) <= 1e-5 * s + 1e-6) summed++;
    }
    const together = await drawCase({ ...c, material: {} }, [ LIGHTS[0].position, LIGHTS[1].position ], both);
    measured.push([ "two lights", 505, { reflection: two.all, second: second.all, together: together.all, saturated, summed } ]);
    assertMatch("two lights, reflection", two.all);
    assertMatch("second light alone", second.all);
    assertMatch("two lights, together", together.all);
    assert.ok(saturated > 50 && summed > 50, `${saturated} pixels saturated after the sum, ${summed} summed`);
});

test("the ambient alone: the shipped scene ambient as it is against our AmbientColor of the same value, times DiffuseMap and MaterialDiffuseColor", { skip }, async () =>
{
    const ambient = [ 0.6, 0.45, 0.3 ];
    const c = glassCase(606, { material: { GlassOptions2: [ 0.6, 3, 0, 0 ] } });
    const { all, b } = await drawCase(c, [], { ambient }, { ambient });
    measured.push([ "ambient", 606, { ...all, lit: lit(b) } ]);
    assertMatch("ambient", all);
    assert.equal(lit(b), W * H);
});

test("no Fresnel term: GlassOptions2.x and .y change neither side; the shipped light's colour is not read", { skip }, async () =>
{
    const c = glassCase(707);
    const off = await drawSun({ ...c, material: { GlassOptions2: [ 0, 1, 0.8, 0 ] } });
    const on = await drawSun({ ...c, material: { GlassOptions2: [ 0.9, 5, 0.8, 0 ] } });
    const [ coloured ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main/1"), c), ...shippedScene(c, [ c.light.position ], { color: [ 1.3, 0.9, 0.6 ] }) }, { records: c.records });
    const shippedSame = compare(off.a, on.a), oursSame = compare(off.b, on.b), colourSame = compare(on.a, coloured);
    measured.push([ "Fresnel weights and light colour", 707, { off: off.all, on: on.all, shippedSame, oursSame, colourSame } ]);
    assertMatch("off", off.all);
    assertMatch("on", on.all);
    assert.equal(shippedSame.maxAbs, 0);
    assert.equal(oursSame.maxAbs, 0);
    assert.equal(colourSame.maxAbs, 0);
});

test("negative controls: our specular power, reflection weight, view mirrored or sun turned differ from the shipped stage", { skip }, async () =>
{
    const c = glassCase(808);
    assertMatch("control", (await drawSun(c)).all);
    const controls = [
        [ "power", (await drawSun({ ...c, ours: { GlassOptions: [ 0.5, 0.8, 1.2, 20 ] } })).all ],
        [ "reflection weight", (await drawSun({ ...c, ours: { GlassOptions: [ 0.9, 0.8, 1.2, 60 ] } })).all ],
        [ "mirrored", (await drawSun({ ...c, oursCull: -1 })).all ],
        [ "turned", (await drawCase(c, [ c.light.position ], { sun: direction(LIGHTS[1]), sunColor: [ 1, 1, 1 ] })).all ]
    ];
    for (let i = 0; i < controls.length; i++)
    {
        const [ name, r ] = controls[i];
        measured.push([ name, 808, r ]);
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}`);
    }
});

test("_fast_dxt5n: the shipped lit pass differs from _fast's only in the normal fetch; ours matches it on the normal map with red and alpha exchanged, and differs on the original", { skip }, async () =>
{
    const resources = await clientResources();
    const shippedDxt5n = translateShipped(await resources.Read(SHIPPED_DXT5N), SHIPPED_DXT5N);
    const left = shipped.get("Main/1").pixel.split("\n"), right = shippedDxt5n.get("Main/1").pixel.split("\n");
    assert.equal(left.length, right.length);
    const differing = [];
    for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) differing.push(right[i].trim());
    assert.equal(differing.length, 2, differing.join("\n"));
    assert.ok(/textureSample\(t1, s0, .*\)\.yw;$/u.test(differing[0]), differing[0]);
    for (const pass of [ "Main", "Shadow" ]) assert.equal(shippedDxt5n.get(pass).pixel, shipped.get(pass).pixel, pass);

    const space = await setup({ shipped: SHIPPED_DXT5N, path: "/custom/interior/interior-avatar-glassfast-dxt5n-space-tap.fx", source: tapSource("glassshader_fast_dxt5n.fx"), tapShipped: tapSaturate, lit: "Main/1", material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
    const results = {};
    for (const [ seed, light, cull, behind ] of [ [ 909, LIGHTS[0], 1, false ], [ 1010, LIGHTS[1], -1, true ] ])
    {
        const toward = direction(light).map(v => (behind ? -v : v));
        const records = makeRecords(seed, toward);
        const swizzled = { light, cull, material: {}, maps: makeMaps(seed, { swizzle: true }).maps, records };
        const original = { ...swizzled, maps: makeMaps(seed).maps };
        const bound = async c => ({ ...oursResources(space.ours.get("Tap"), c), ...await oursLights({ sun: direction(light), sunColor: [ 1, 1, 1 ] }) });
        const [ a ] = await draw(space.pipelines.shippedTap, { ...shippedResources(space.shipped.get("Main/1"), swizzled), ...shippedScene(swizzled, [ light.position ]) }, { records });
        const [ b ] = await draw(space.pipelines.oursTap, await bound(swizzled), { records });
        const [ d ] = await draw(space.pipelines.oursTap, await bound(original), { records });
        results[behind ? "behind" : "in front"] = { match: compare(a, b), control: compare(a, d) };
    }
    measured.push([ "_fast_dxt5n", 909, { differing, ...results } ]);
    for (const [ name, r ] of Object.entries(results))
    {
        assertMatch(name, r.match);
        assert.ok(r.control.maxRel > 1e-2 && r.control.overSpecular > 100, `${name} control: ${r.control.maxRel}`);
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
