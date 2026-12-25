// The V5 space detailed hair (custom/interior/skinnedavatarhair_detailed.fx and skinnedavatarhair_detailed_dxt5n.fx)
// against the shipped res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed.sm_depth and
// skinnedavatarhair_detailed_dxt5n.sm_depth (the three tiers of each share their bytecode), translated to WGSL by the
// format reader, on Dawn through support/skinSpaceDawn.js.
//
// - Both Main passes, one light of the same direction and colour on both sides. The shipped side has one interior
//   light whose attenuation and cone are exactly 1 and no ambient; ours has one local light in the tile's transparent
//   list, at the same position, whose colour times its V5 falloff is the shipped light's colour, and no sun, ambient,
//   environment or SH. Both read every varying from one storage record per pixel, the object-space position among
//   them, and every map at that pixel's texel. The colour compared is the one before the output: each shipped pass is
//   tapped at the sum its filmic curve takes, before that curve and its power of 1 / 2.2; ours through
//   GetAvatarHairDetailedSpaceColor in a test technique. Each shipped pass keeps its own pixels, pass 0 DiffuseMap.a
//   0.98 and above, pass 1 the rest but 0, so between them they compare every pixel whose alpha is not 0.
// - Lights in front and behind (the wrapped diffuse and the fake translucency), the diffuse and the lobes each on
//   their own, the strand turned by the tangent map, the head darkening near its centre and away from it, the
//   ambient, and the sun through the same response.
// - What each pass writes: fogged, gamma-raised sRGB colour, alpha 1 and the velocity in pass 0, the shipped alpha
//   and no velocity in pass 1.
// - Coverage: pass 0 keeps DiffuseMap.a 0.98 and above, pass 1 the rest but 0, on both sides; Depth keeps pass 0's
//   pixels and writes its shading normal; Shadow discards the shipped Shadow's pixels, the checkerboard and the cut
//   that DecalClip turns on.
// - The vertex stage on a skinned grid, TEXCOORD7 among its varyings; through the Shadow technique's real vertex
//   stages the cut mask is read at TEXCOORD0.zw = 0, a corner of the map, as shipped.
// - The dxt5n effects differ from the plain-named ones only in the normal fetch, on both sides.
// - Negative controls change one input of ours and must differ.
//
// Game files are never committed: the shipped containers are read through tools-core's service and the file skips
// when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { getDevice, releaseDevice } from "./support/dawn.js";
import {
    W, H, SENTINEL, LIGHTS, direction, hash, texture, makeRecords, setup, compileOurs, translateShipped,
    draw, pipeline, uniformBuffer, registers, localConstants, shippedResources, oursResources, recordOursVS,
    RECORD_SHIPPED_VS, makeGrid, GRID_LAYOUT, sceneRegisters, dumpPS, SHIPPED_VARYINGS, OURS_VARYINGS
, characterObjectData } from "./support/skinSpaceDawn.js";
import { clientResources } from "../support/clientResources.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed.sm_depth";
const SHIPPED_DXT5N = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed_dxt5n.sm_depth";
const EFFECT = "/custom/interior/interior-avatar-hair-space-tap.fx";
const EFFECT_DXT5N = "/custom/interior/interior-avatar-hair-dxt5n-space-tap.fx";

/**
 * Our effect, plus a technique whose pixel stage writes the colour both Main passes have before their output, and
 * DiffuseMap.a.
 *
 * @param {string} entry The entry to include.
 * @param {string} channels The normal map's channels it reads.
 * @returns {string} The tap effect.
 */
const tapSource = (entry, channels) => `
#include "${entry}"

float4 AvatarHairTapPS( AvatarHairVSOutput input ) : SV_Target0
{
    float2 normalMap = NormalMap.Sample( GlowMapSampler, input.texCoord.xy ).${channels};
    float alpha;
    AvatarHairSurface surface = GetAvatarHairDetailedSurface( input.texCoord.xy, normalMap, input.normal, input.tangent, input.binormal, input.eyeOffset.xyz, CharacterSpaceSceneData.x, alpha );
    return float4( GetAvatarHairDetailedSpaceColor( surface, input.worldPosition, input.objectPosition, input.position.xy ), alpha );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 AvatarHairVS();
        PixelShader = compile ps_5_0 AvatarHairTapPS();
    }
}
`;

/**
 * A shipped Main pixel stage, writing the head-darkened sum its filmic curve takes, before that curve and its power of
 * 1 / 2.2; its alpha and discard as they are.
 *
 * @param {string} pixel The translated stage.
 * @returns {string} The tapped stage.
 */
function tapFilmic(pixel)
{
    // The curve's numerator and denominator both start x * 0.22 (0x3e6147ae).
    const sums = [ ...pixel.matchAll(/\(\(vec3<f32>\((value\d+)\.x, \1\.y, \1\.z\) \* vec3<f32>\(bitcast<f32>\(0x3e6147aeu\)/gu) ];
    assert.equal(sums.length, 2, "the curve's two polynomials");
    assert.equal(sums[0][1], sums[1][1], "one sum");
    const write = [ ...pixel.matchAll(/let swizzleWrite0 = exp2\([^;]*\);/gu) ];
    assert.equal(write.length, 1, "the colour write");
    return pixel.replace(write[0][0], `let swizzleWrite0 = ${sums[0][1]};`);
}

// ---------------------------------------------------------------- maps and records
/**
 * DiffuseMap's alpha at a pixel: 0 at every 41st, else half the pixels 0.981 to 1, kept by pass 0, and the rest 0.05
 * to 0.95, kept by pass 1.
 *
 * @param {number} seed The hash seed.
 * @param {number} x The texel x.
 * @param {number} y The texel y.
 * @returns {number} The alpha.
 */
function alphaOf(seed, x, y)
{
    if ((y * W + x) % 41 === 0) return 0;
    const h = hash(x, y, seed + 31);
    return hash(x, y, seed + 30) < 0.5 ? 0.981 + 0.019 * h : 0.05 + 0.9 * h;
}

/**
 * The per-pixel maps: NormalMap, SpecularMap, DiffuseMap, TangentMap and CutMaskMap random, DiffuseMap's alpha as
 * alphaOf gives it, and their texels.
 *
 * @param {number} seed The hash seed.
 * @param {{ dxt5n?: boolean }} [options] Whether NormalMap holds the normal in alpha and green (its red then random),
 *   as the dxt5n effects read it.
 * @returns {{ maps: Object<string, GPUTextureView>, nanNormal: boolean[], texels: Object<string, Float32Array> }} The
 *   texture views and texels by name; no pixel has the CE-284 normal.
 */
function makeMaps(seed, { dxt5n = false } = {})
{
    const texels = {};
    const rgba = (name, fill) =>
    {
        const data = new Float32Array(W * H * 4);
        for (let p = 0; p < W * H; p++) data.set(fill(p % W, Math.floor(p / W)), p * 4);
        texels[name] = data;
        return texture("rgba32float", W, H, data, 16);
    };
    const r = (x, y, k) => hash(x, y, seed + k);
    const maps = {
        NormalMap: rgba("NormalMap", (x, y) =>
        {
            const nx = 0.1 + 0.8 * r(x, y, 4), ny = 0.1 + 0.8 * r(x, y, 5);
            return dxt5n ? [ r(x, y, 6), ny, 0, nx ] : [ nx, ny, 0, r(x, y, 6) ];
        }),
        SpecularMap: rgba("SpecularMap", (x, y) => [ 0.05 + 0.95 * r(x, y, 21), 0.05 + 0.95 * r(x, y, 22), 0.05 + 0.95 * r(x, y, 23), 0.05 + 0.9 * r(x, y, 24) ]),
        DiffuseMap: rgba("DiffuseMap", (x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), alphaOf(seed, x, y) ]),
        TangentMap: rgba("TangentMap", (x, y) => [ r(x, y, 7), 0, 0, 1 ]),
        CutMaskMap: rgba("CutMaskMap", (x, y) => [ r(x, y, 29), 0, 0, 1 ])
    };
    return { maps, nanNormal: [], texels };
}

// The head's centre in object space, which the head darkening measures from.
const HEAD = [ 0, 1.6, 0 ];

/**
 * Records with an object-space position per pixel, in the w of normal, tangent and binormal: within near of the head's
 * centre at every pixel, or, with far, from far to far + 1 away.
 *
 * @param {number} seed The seed.
 * @param {number[]} toward The direction normals lean to.
 * @param {{ near?: number, far?: number }} [options] The radius the positions fall within, or the distance they start at.
 * @returns {Float32Array} The records.
 */
function hairRecords(seed, toward, { near = 0.2, far = 0 } = {})
{
    const records = makeRecords(seed, toward);
    for (let y = 0; y < H; y++)
    {
        for (let x = 0; x < W; x++)
        {
            const p = y * W + x;
            const dir = [ 0, 1, 2 ].map(k => hash(x, y, seed + 40 + k) * 2 - 1);
            const length = Math.hypot(...dir);
            const radius = far ? far + hash(x, y, seed + 43) : near * hash(x, y, seed + 43);
            const position = dir.map((v, k) => Math.fround(HEAD[k] + v / length * radius));
            records[p * 32 + 11] = position[0];
            records[p * 32 + 15] = position[1];
            records[p * 32 + 19] = position[2];
        }
    }
    return records;
}

/**
 * The head darkening at an object-space position, in double precision.
 *
 * @param {number[]} position The position.
 * @returns {number} The darkening.
 */
function darkening(position)
{
    const d = Math.hypot(...position.map((v, k) => v - HEAD[k])) * 0.625;
    const outside = Math.min(d * d * 130, 1) ** 1.5;
    return outside + 0.2 * (1 - outside);
}

// The material, the same on both sides: every term on, the lobes' powers up to 40 and 120, the strand turned by up to
// 0.6 of a quarter turn about 0.2, and the tangent map read where ( uv - 0.25 ) / 2 is, a quarter of a texel from a
// texel's edge.
const MATERIAL = {
    TransformUV0: [ 0.25, 0.25, 2.25, 2.25 ],
    MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 0.9 ],
    MaterialCutoutColor: [ 0.6, 0.3, 0.2, 0.5 ],
    HairDiffuseBias: [ 0.1 ],
    HairParameters: [ 0.6, 1, 0.7, 0 ],
    HairSpecularFactors1: [ 0.2, 0.3, 40, 3 ],
    HairSpecularColor1: [ 0.8, 0.75, 0.7, 1 ],
    HairSpecularFactors2: [ 0.5, 0.2, 120, 2 ],
    HairSpecularColor2: [ 0.9, 0.95, 1, 1 ],
    TangentMapParameters: [ 0.6, 0.2, 0, 0 ]
};

// Each term on its own: the diffuse with the lobes' tints 0, the lobes with the diffuse weight 0.
const TERMS = {
    diffuse: { HairSpecularFactors1: [ 0, 0.3, 40, 0 ], HairSpecularFactors2: [ 0, 0.2, 120, 0 ] },
    lobes: { HairDiffuseBias: [ 1 ] }
};

// The shipped Main pixel stage's textures, t0 on.
const SHIPPED_TEXTURES = [ "NormalMap", "SpecularMap", "DiffuseMap", "TangentMap" ];

const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: EFFECT, source: tapSource("skinnedavatarhair_detailed.fx", "xy"), tapShipped: tapFilmic, lit: "Main", material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
const measured = [];
// Pass 1's shipped tap; setup taps pass 0.
const shippedTap1 = skip ? null : await pipeline(RECORD_SHIPPED_VS, tapFilmic(shipped.get("Main/1").pixel), { records: true });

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
 * The shipped side's light block: one light at a position, its colour as given, radius 1e6, falloff 64 and the cone
 * cosines 3 and 2, so its attenuation and cone are exactly 1.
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
    return uniformBuffer(data);
}

/**
 * Our side's light inputs: the sun of colour 0, and one local light listed in every tile's list of a type. The light
 * affects surfaces and has no spot, profile, inner radius or shadow.
 *
 * @param {number[]} position The light's position.
 * @param {number[]} color Its colour.
 * @param {number} listType The list it is in: 0 opaque, 1 transparent (Carbon's LIGHT_LIST_TYPE_*).
 * @param {Object<number, number[]>} [frame] Per-frame registers over the default ones.
 * @returns {Promise<object>} The resources by name: cb2, LightBuffer and LightIndexBuffer.
 */
async function tileLight(position, color, listType, frame = {})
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
        "pixel:cb2": uniformBuffer(registers(118, { 12: [ 0, 0, 1, 0 ], 13: [ 0, 0, 0, 0 ], 14: [ 0, 0, 0, 0 ], 15: [ 0, 0, 0, 0 ], 17: [ W, H, 1, 0 ], 21: [ 0, 0, 1, 1 ], ...frame })),
        LightBuffer: storage(lightData),
        LightIndexBuffer: storage(index)
    };
}

/**
 * The shipped side's resources for a pass, its light at the case's light's position with our light's colour times
 * our falloff.
 *
 * @param {string} pass "Main" or "Main/1".
 * @param {object} c The case.
 * @returns {object} The resources.
 */
function shippedTile(pass, c)
{
    const scale = falloff(c.light.distance, RADIUS);
    return { ...shippedResources(shipped.get(pass), c), cb4: shippedLight(c.light.position, LIGHT_COLOR.map(v => v * scale)) };
}

/**
 * Draws a case through both shipped taps and ours, ours lit by the case's light in a tile list (the transparent one
 * by default).
 *
 * @param {object} c The case.
 * @param {number} [listType] Our light's list.
 * @returns {Promise<{ a0: Float32Array, a1: Float32Array, b: Float32Array }>} The shipped pass 0 and pass 1 colours,
 *   and ours.
 */
async function drawTile(c, listType = 1)
{
    const [ a0 ] = await draw(pipelines.shippedTap, shippedTile("Main", c), { records: c.records });
    const [ a1 ] = await draw(shippedTap1, shippedTile("Main/1", c), { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...await tileLight(c.light.position, LIGHT_COLOR, listType) }, { records: c.records });
    return { a0, a1, b };
}

/**
 * Compares our colour with each shipped pass's over the pixels that pass keeps.
 *
 * @param {{ a0: Float32Array, a1: Float32Array, b: Float32Array }} drawn A drawTile result.
 * @returns {{ pass0: number, pass1: number, both: number, nonFinite: number, maxAbs: number, maxRel: number,
 *   overSpecular: number }} The pixels each pass kept and both kept, and the comparison.
 */
function compareTaps({ a0, a1, b })
{
    const r = { pass0: 0, pass1: 0, both: 0, nonFinite: 0, maxAbs: 0, maxRel: 0, overSpecular: 0 };
    for (let p = 0; p < W * H; p++)
    {
        const kept0 = a0[p * 4] !== SENTINEL, kept1 = a1[p * 4] !== SENTINEL;
        if (kept0) r.pass0++;
        if (kept1) r.pass1++;
        if (kept0 && kept1) r.both++;
        const a = kept0 ? a0 : kept1 ? a1 : null;
        if (!a) continue;
        for (let k = 0; k < 3; k++)
        {
            const x = a[p * 4 + k], y = b[p * 4 + k];
            if (!Number.isFinite(x) || !Number.isFinite(y)) { r.nonFinite++; continue; }
            const d = Math.abs(x - y), m = Math.max(Math.abs(x), Math.abs(y));
            r.maxAbs = Math.max(r.maxAbs, d);
            if (m > 1e-4) r.maxRel = Math.max(r.maxRel, d / m);
            if (d > 2e-4 * m + 1e-6) r.overSpecular++;
        }
    }
    return r;
}

/**
 * Compares two colour targets over the pixels both cover.
 *
 * @param {Float32Array} a One target.
 * @param {Float32Array} b The other.
 * @returns {{ cases: number, maxAbs: number, maxRel: number, overSpecular: number }} The comparison.
 */
function compareTargets(a, b)
{
    const r = { cases: 0, maxAbs: 0, maxRel: 0, overSpecular: 0 };
    for (let p = 0; p < W * H; p++)
    {
        if (a[p * 4] === SENTINEL || b[p * 4] === SENTINEL) continue;
        r.cases++;
        for (let k = 0; k < 3; k++)
        {
            const x = a[p * 4 + k], y = b[p * 4 + k];
            const d = Math.abs(x - y), m = Math.max(Math.abs(x), Math.abs(y));
            r.maxAbs = Math.max(r.maxAbs, d);
            if (m > 1e-4) r.maxRel = Math.max(r.maxRel, d / m);
            if (d > 2e-4 * m + 1e-6) r.overSpecular++;
        }
    }
    return r;
}

/**
 * A case: the light, the cull direction, the maps, and records whose normals lean toward the light or away from it,
 * with object-space positions about the head's centre.
 *
 * @param {number} seed The seed.
 * @param {{ light?: object, cull?: number, material?: object, behind?: boolean, head?: object }} [options] The light,
 *   cull direction, material overrides, whether normals lean away from the light, and hairRecords' options.
 * @returns {object} The case.
 */
function hairCase(seed, { light = LIGHTS[0], cull = 1, material = {}, behind = false, head = {} } = {})
{
    const { maps, nanNormal, texels } = makeMaps(seed);
    const toward = direction(light).map(v => (behind ? -v : v));
    return { light, cull, material, maps, nanNormal, texels, records: hairRecords(seed, toward, head) };
}

/**
 * The pixels whose DiffuseMap.a is 0, which neither pass keeps.
 *
 * @param {number} seed The maps' seed.
 * @returns {number} The pixels.
 */
const zeroAlpha = seed => Array.from({ length: W * H }, (_, p) => alphaOf(seed, p % W, Math.floor(p / W)) === 0).filter(Boolean).length;

/**
 * How many pixels' interpolated normals face away from the case's light.
 *
 * @param {object} c The case.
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

// ---------------------------------------------------------------- Main, both passes
test("both passes, our light from the transparent list, lit from in front and from behind: within the specular tolerance; pass 0 compares the pixels of DiffuseMap.a 0.98 and above, pass 1 the rest but 0", { skip }, async () =>
{
    for (const [ seed, light, cull, behind ] of [ [ 101, LIGHTS[0], 1, false ], [ 202, LIGHTS[1], -1, true ] ])
    {
        const c = hairCase(seed, { light, cull, behind });
        const r = compareTaps(await drawTile(c));
        const away = facingAway(c);
        measured.push([ `lit, ${behind ? "behind" : "in front"}`, seed, { ...r, facingAway: away } ]);
        assert.equal(r.both, 0);
        assert.equal(r.pass0 + r.pass1, W * H - zeroAlpha(seed));
        assert.ok(r.pass0 > 1000 && r.pass1 > 1000, `${r.pass0} and ${r.pass1} pixels`);
        assert.equal(r.nonFinite, 0);
        assert.equal(r.overSpecular, 0, `largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
        assert.ok(behind ? away > W * H / 2 : away < W * H / 4, `${away} pixels face away`);
    }
});

test("the diffuse and the lobes each on their own, in front and behind: within the specular tolerance, each lighting most pixels", { skip }, async () =>
{
    for (const [ seed, light, behind ] of [ [ 303, LIGHTS[0], false ], [ 404, LIGHTS[1], true ] ])
    {
        for (const [ term, material ] of Object.entries(TERMS))
        {
            const drawn = await drawTile(hairCase(seed, { light, behind, material }));
            const r = compareTaps(drawn);
            measured.push([ `${term}, ${behind ? "behind" : "in front"}`, seed, { ...r, lit: lit(drawn.b) } ]);
            assert.equal(r.nonFinite, 0);
            assert.equal(r.overSpecular, 0, `${term}: largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
            assert.ok(lit(drawn.b) > 2000, `${term}: ${lit(drawn.b)} pixels lit`);
        }
    }
});

test("the fake translucency: lit from behind, HairParameters.z 0 and 0.7 match on both sides, and the 0.7 brightens the pixels the light is behind", { skip }, async () =>
{
    const results = {};
    const colours = {};
    for (const z of [ 0, 0.7 ])
    {
        const c = hairCase(505, { light: LIGHTS[1], behind: true, material: { ...TERMS.diffuse, HairParameters: [ 0.6, 1, z, 0 ] } });
        const drawn = await drawTile(c);
        results[z] = compareTaps(drawn);
        colours[z] = drawn.b;
        assert.equal(results[z].overSpecular, 0, `z ${z}: ${results[z].maxRel}`);
    }
    let brighter = 0;
    for (let p = 0; p < W * H; p++) if (colours[0.7][p * 4] > colours[0][p * 4] * 1.01 + 1e-6) brighter++;
    measured.push([ "translucency", 505, { z0: results[0], z07: results[0.7], brighter } ]);
    assert.ok(brighter > 1000, `${brighter} pixels brighter`);
});

test("the strand turned by the tangent map: matches with the turn on and off, and the turn changes the lobes", { skip }, async () =>
{
    const results = {};
    const colours = {};
    for (const [ name, parameters ] of [ [ "turned", [ 0.6, 0.2, 0, 0 ] ], [ "straight", [ 0, 0, 0, 0 ] ] ])
    {
        const drawn = await drawTile(hairCase(606, { material: { ...TERMS.lobes, TangentMapParameters: parameters } }));
        results[name] = compareTaps(drawn);
        colours[name] = drawn.b;
        assert.equal(results[name].overSpecular, 0, `${name}: ${results[name].maxRel}`);
    }
    const r = compareTargets(colours.turned, colours.straight);
    measured.push([ "strand", 606, { ...results, turnChanges: r } ]);
    assert.ok(r.maxRel > 0.1 && r.overSpecular > 1000, `the turn changes ${r.overSpecular} channels`);
});

test("the head darkening near the head's centre and away from it: matches; near it ours is the far colour times the darkening", { skip }, async () =>
{
    const near = hairCase(707, { head: { near: 0.2 } });
    const far = { ...near, records: hairRecords(707, direction(near.light), { far: 0.3 }) };
    const drawnNear = await drawTile(near);
    const drawnFar = await drawTile(far);
    const rNear = compareTaps(drawnNear), rFar = compareTaps(drawnFar);
    // Near: ours over the far colour, against the darkening at each pixel's position.
    let darkened = 0, worst = 0;
    for (let p = 0; p < W * H; p++)
    {
        const position = [ 11, 15, 19 ].map(k => near.records[p * 32 + k]);
        const hd = darkening(position);
        if (hd < 0.99) darkened++;
        for (let k = 0; k < 3; k++)
        {
            const f = drawnFar.b[p * 4 + k];
            if (f > 1e-3) worst = Math.max(worst, Math.abs(drawnNear.b[p * 4 + k] / f - hd));
        }
    }
    measured.push([ "head darkening", 707, { near: rNear, far: rFar, darkened, worst } ]);
    assert.equal(rNear.overSpecular, 0, `near: ${rNear.maxRel}`);
    assert.equal(rFar.overSpecular, 0, `far: ${rFar.maxRel}`);
    assert.ok(darkened > 1000, `${darkened} pixels darkened`);
    assert.ok(worst < 1e-5, `the ratio is off the darkening by ${worst}`);
});

test("the ambient: the shipped ambient colour raised to 2.2 against ours as the scene's AmbientColor, times HairParameters.x and the albedo, no light on either side", { skip }, async () =>
{
    const ambient = [ 0.5, 0.35, 0.2 ];
    const c = { ...hairCase(808), material: { HairParameters: [ 0.6, 1, 0.7, 0 ] } };
    const shippedBound = pass => ({ ...shippedResources(shipped.get(pass), c), cb2: uniformBuffer(registers(15, { 4: [ ...ambient, 0 ], 9: [ 0, 0, 0, 1 ], 14: [ 0, 0, 1, 1 ] })), cb4: shippedLight(c.light.position, [ 0, 0, 0 ]) });
    const [ a0 ] = await draw(pipelines.shippedTap, shippedBound("Main"), { records: c.records });
    const [ a1 ] = await draw(shippedTap1, shippedBound("Main/1"), { records: c.records });
    const linear = ambient.map(v => Math.fround(v) ** 2.2);
    const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...await tileLight(c.light.position, [ 0, 0, 0 ], 1, { 14: [ ...linear, 0 ] }), "pixel:cb4": characterObjectData({ ambient: [ ...linear, 0 ] }) }, { records: c.records });
    const r = compareTaps({ a0, a1, b });
    measured.push([ "ambient", 808, { ...r, lit: lit(b) } ]);
    assert.equal(r.overSpecular, 0, `largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
    assert.ok(lit(b) > 3000);
});

test("the sun: ours lit by the sun alone, through the same response, matches the shipped stage's light of the same direction and colour", { skip }, async () =>
{
    const c = hairCase(909);
    const [ a0 ] = await draw(pipelines.shippedTap, shippedResources(shipped.get("Main"), c), { records: c.records });
    const [ a1 ] = await draw(shippedTap1, shippedResources(shipped.get("Main/1"), c), { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, oursResources(ours.get("Tap"), c), { records: c.records });
    const r = compareTaps({ a0, a1, b });
    measured.push([ "sun", 909, r ]);
    assert.equal(r.overSpecular, 0, `largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
});

// ---------------------------------------------------------------- what the passes write
/**
 * The sRGB encode, in double precision.
 *
 * @param {number} c A linear value.
 * @returns {number} The encoded value.
 */
const srgb = c => (c < 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

test("what the passes write: the colour fogged by the eye distance, raised to gamma 1 and encoded as sRGB; pass 0 alpha 1 and a velocity, pass 1 the shipped alpha and colour only", { skip }, async () =>
{
    const c = hairCase(1010);
    const fog = [ 0.2, 0.3, 0.4, 5000 ];
    const frame = { 15: fog };
    const lights = await tileLight(c.light.position, LIGHT_COLOR, 1, frame);
    const bound = pass => ({ ...oursResources(ours.get(pass), c), ...lights });
    const [ tap ] = await draw(pipelines.oursTap, bound("Tap"), { records: c.records });
    const pass0 = await draw(pipelines.oursMain, bound("Main"), { records: c.records });
    const [ pass1 ] = await draw(pipelines["oursMain/1"], bound("Main/1"), { records: c.records });
    const [ shippedPass1 ] = await draw(pipelines["shippedMain/1"], shippedTile("Main/1", c), { records: c.records });
    const result = { pass0: 0, pass1: 0, worst: 0, alpha1: 0, velocity: 0, alphaShipped: 0 };
    for (let p = 0; p < W * H; p++)
    {
        const distance = c.records[p * 32 + 23];
        const factor = Math.exp(-0.00001 * fog[3] * distance);
        const expected = [ 0, 1, 2 ].map(k => srgb(fog[k] + factor * (tap[p * 4 + k] - fog[k])));
        for (const [ target, name ] of [ [ pass0[0], "pass0" ], [ pass1, "pass1" ] ])
        {
            if (target[p * 4] === SENTINEL) continue;
            result[name]++;
            for (let k = 0; k < 3; k++) result.worst = Math.max(result.worst, Math.abs(target[p * 4 + k] - expected[k]) / Math.max(1e-3, expected[k]));
        }
        if (pass0[0][p * 4] !== SENTINEL)
        {
            if (pass0[0][p * 4 + 3] === 1) result.alpha1++;
            if (pass0[1][p * 4] !== SENTINEL) result.velocity++;
        }
        if (pass1[p * 4] !== SENTINEL) result.alphaShipped = Math.max(result.alphaShipped, Math.abs(pass1[p * 4 + 3] - shippedPass1[p * 4 + 3]));
    }
    measured.push([ "outputs", 1010, result ]);
    assert.ok(result.pass0 > 1000 && result.pass1 > 1000);
    assert.ok(result.worst < 1e-5, `the outputs are off by ${result.worst}`);
    assert.equal(result.alpha1, result.pass0);
    assert.equal(result.velocity, result.pass0);
    assert.equal(result.alphaShipped, 0);
    assert.deepEqual([ pipelines.oursMain.targets, pipelines["oursMain/1"].targets ], [ 2, 1 ]);
});

// ---------------------------------------------------------------- coverage
test("coverage: each Main pass keeps the shipped pass's pixels; Depth keeps pass 0's; Shadow discards the shipped Shadow's pixels, the checkerboard and the cut DecalClip turns on", { skip }, async () =>
{
    const c = hairCase(1111);
    const covered = target => Array.from({ length: W * H }, (_, p) => target[p * 4] !== SENTINEL);
    const count = mask => mask.filter(Boolean).length;
    const lights = await tileLight(c.light.position, LIGHT_COLOR, 1);
    const result = {};
    for (const pass of [ "Main", "Main/1" ])
    {
        const [ s ] = await draw(pipelines[`shipped${pass}`], shippedTile(pass, c), { records: c.records });
        const [ o ] = await draw(pipelines[`ours${pass}`], { ...oursResources(ours.get(pass), c), ...lights }, { records: c.records });
        assert.deepEqual(covered(o), covered(s), pass);
        result[pass] = count(covered(s));
        if (pass === "Main")
        {
            const [ d ] = await draw(pipelines.oursDepth, oursResources(ours.get("Depth"), c), { records: c.records });
            assert.deepEqual(covered(d), covered(s), "Depth");
            result.Depth = count(covered(d));
        }
    }
    assert.equal(result.Main + result["Main/1"], W * H - zeroAlpha(1111));

    const checker = Array.from({ length: W * H }, (_, p) => (p % W) % 2 === Math.floor(p / W) % 2);
    for (const DecalClip of [ 0, 1 ])
    {
        for (const CutMaskInfluence of [ 0, 0.35, 1, 1.4 ])
        {
            // MaterialDiffuseColor.a 1, so the alpha is DiffuseMap.a's where the cut mask counts for nothing.
            const material = { MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 1 ], CutMaskInfluence: [ CutMaskInfluence ], DecalClip: [ DecalClip ] };
            const shadowBound = { "pixel:cb0": uniformBuffer(localConstants(shipped.get("Shadow"), shipped.get("Shadow").pixel, { ...MATERIAL, ...material })), cb2: uniformBuffer(registers(15, { 14: [ 0, 0, 1, 10 ] })), t0: c.maps.DiffuseMap, t1: c.maps.CutMaskMap };
            const [ s ] = await draw(pipelines.shippedShadow, shadowBound, { records: c.records });
            const [ o ] = await draw(pipelines.oursShadow, oursResources(ours.get("Shadow"), { ...c, material }), { records: c.records });
            const name = `Shadow, DecalClip ${DecalClip}, CutMaskInfluence ${CutMaskInfluence}`;
            assert.deepEqual(covered(o), covered(s), name);
            assert.ok(covered(s).every((k, p) => !k || checker[p]), name);
            result[name] = count(covered(s));
        }
    }
    measured.push([ "coverage", 1111, result ]);
    for (const CutMaskInfluence of [ 0, 0.35, 1, 1.4 ]) assert.equal(result[`Shadow, DecalClip 0, CutMaskInfluence ${CutMaskInfluence}`], W * H / 2);
    // With DecalClip on and the cut mask counting for nothing, the checkerboard's pixels of DiffuseMap.a 0.98 and above
    // are kept; with the cut mask counting, fewer.
    const decal = result["Shadow, DecalClip 1, CutMaskInfluence 0"];
    assert.ok(decal > 300 && decal < W * H / 2 - 300, `DecalClip 1, CutMaskInfluence 0: ${decal}`);
    for (const CutMaskInfluence of [ 0.35, 1, 1.4 ])
    {
        const kept = result[`Shadow, DecalClip 1, CutMaskInfluence ${CutMaskInfluence}`];
        assert.ok(kept < decal, `DecalClip 1, CutMaskInfluence ${CutMaskInfluence}: ${kept}`);
    }
});

test("Depth writes pass 0's shading normal, n * 0.5 + 0.5 and alpha 1, as computed here from the records and the normal map", { skip }, async () =>
{
    const c = hairCase(1212, { cull: -1 });
    const [ d ] = await draw(pipelines.oursDepth, oursResources(ours.get("Depth"), c), { records: c.records });
    const guarded = v => { const l2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2]; return l2 > 0.0001 ? v.map(x => x / Math.sqrt(l2)) : v; };
    let compared = 0, worst = 0;
    for (let p = 0; p < W * H; p++)
    {
        if (d[p * 4] === SENTINEL) continue;
        compared++;
        const n = c.texels.NormalMap.subarray(p * 4, p * 4 + 4);
        const x = (n[0] + 0.0175) * 2 - 1, y = (n[1] + 0.01) * 2 - 1, z = Math.sqrt(Math.max(1 - x * x - y * y, 0));
        const record = c.records.subarray(p * 32, p * 32 + 32);
        const t = guarded(Array.from(record.subarray(12, 15))), b = guarded(Array.from(record.subarray(16, 19))), n0 = guarded(Array.from(record.subarray(8, 11)));
        const bumped = guarded([ 0, 1, 2 ].map(k => -x * c.cull * t[k] + y * b[k] + z * n0[k]));
        const length = Math.hypot(...bumped);
        for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(d[p * 4 + k] - (bumped[k] / length * 0.5 + 0.5)));
        assert.equal(d[p * 4 + 3], 1);
    }
    measured.push([ "Depth normal", 1212, { compared, worst } ]);
    assert.ok(compared > 1000);
    assert.ok(worst < 1e-5, `the normal is off by ${worst}`);
});

// ---------------------------------------------------------------- vertex stages on a skinned grid
/**
 * The skinned grid's scene, as the shipped and our vertex stages read it.
 *
 * @returns {{ shippedBound: object, oursBound: object, geometry: object }} The vertex resources and the grid.
 */
function gridScene()
{
    const grid = makeGrid();
    const scene = sceneRegisters();
    const transform = [ 0.1, -0.2, 1.3, 0.9 ];
    const shippedVS = { cb1: registers(10, { ...Object.fromEntries(scene.inverseView.map((r, i) => [ i, r ])), ...Object.fromEntries(scene.viewProjection.map((r, i) => [ 6 + i, r ])) }),
        cb3: registers(212, { ...scene.joints, ...Object.fromEntries(scene.world.map((r, i) => [ 207 + i, r ])) }) };
    const oursFrame = registers(46, { ...Object.fromEntries(scene.inverseView.map((r, i) => [ i, r ])), ...Object.fromEntries(scene.viewProjection.map((r, i) => [ 4 + i, r ])), ...Object.fromEntries(scene.viewProjection.map((r, i) => [ 28 + i, r ])) });
    const lastJoints = Object.fromEntries(Object.entries(scene.joints).map(([ r, v ]) => [ 216 + +r, v ]));
    const oursObject = registers(427, { ...scene.joints, ...Object.fromEntries(scene.world.map((r, i) => [ 207 + i, r ])), ...lastJoints, ...Object.fromEntries(scene.world.map((r, i) => [ 423 + i, r ])) });
    return {
        shippedBound: { "vertex:cb0": uniformBuffer(registers(1, { 0: transform })), cb1: uniformBuffer(shippedVS.cb1), cb3: uniformBuffer(shippedVS.cb3) },
        oursBound: { "vertex:cb0": uniformBuffer(registers(1, { 0: transform })), cb1: uniformBuffer(oursFrame), cb3: uniformBuffer(oursObject) },
        geometry: { vertexBuffer: grid.buffer, vertexCount: grid.count }
    };
}

test("our Main vertex stage gives the shipped one's varyings on a skinned grid, TEXCOORD7 the unskinned position and 0 in TEXCOORD0.zw", { skip }, async () =>
{
    const { shippedBound, oursBound, geometry } = gridScene();
    const shippedVaryings = `${SHIPPED_VARYINGS}, @location(7) o: vec3<f32>`;
    const oursVaryings = `${OURS_VARYINGS}, @location(7) o: vec3<f32>`;
    let worst = 0, coverageMismatch = 0, zw = 0, objectMoved = 0;
    for (const names of [ [ "uv", "n" ], [ "t", "b" ], [ "e", "p" ], [ "o", "p" ] ])
    {
        const a = await draw(await pipeline(shipped.get("Main").vertex, dumpPS(shippedVaryings, names), { buffers: GRID_LAYOUT, targets: 2 }), shippedBound, geometry);
        const b = await draw(await pipeline(ours.get("Main").vertex, dumpPS(oursVaryings, names), { buffers: GRID_LAYOUT, targets: 2 }), oursBound, geometry);
        for (let target = 0; target < 2; target++)
        {
            const width = names[target] === "uv" || names[target] === "e" ? 4 : 3;
            for (let p = 0; p < W * H; p++)
            {
                const coveredA = a[target][p * 4] !== SENTINEL, coveredB = b[target][p * 4] !== SENTINEL;
                if (coveredA !== coveredB) { coverageMismatch++; continue; }
                if (!coveredA) continue;
                for (let k = 0; k < width; k++) worst = Math.max(worst, Math.abs(a[target][p * 4 + k] - b[target][p * 4 + k]) / Math.max(1, Math.abs(a[target][p * 4 + k])));
                if (names[target] === "uv")
                {
                    assert.deepEqual([ a[target][p * 4 + 2], a[target][p * 4 + 3], b[target][p * 4 + 2], b[target][p * 4 + 3] ], [ 0, 0, 0, 0 ]);
                    zw++;
                }
                // TEXCOORD7 is the grid's own position, not the skinned world position beside it.
                if (names[target] === "o" && Math.abs(a[0][p * 4] - a[1][p * 4]) > 1e-3) objectMoved++;
            }
        }
    }
    measured.push([ "varyings", 0, { worst, coverageMismatch, zw, objectMoved } ]);
    assert.ok(worst < 2e-6, `varyings differ by ${worst}`);
    assert.equal(coverageMismatch, 0);
    assert.ok(zw > 500 && objectMoved > 500);
});

test("through the Shadow technique's real vertex stages the cut follows CutMaskMap's corner at ( 0, 0 ), on both sides alike", { skip }, async () =>
{
    const { shippedBound, oursBound, geometry } = gridScene();
    const shippedShadow = await pipeline(shipped.get("Shadow").vertex, shipped.get("Shadow").pixel, { buffers: GRID_LAYOUT });
    const oursShadow = await pipeline(ours.get("Shadow").vertex, ours.get("Shadow").pixel, { buffers: GRID_LAYOUT });
    // DiffuseMap.a 1, so with CutMaskInfluence 0.5 the alpha is 0.5 + 0.5 * the cut mask, under 0.98 below 0.96.
    const diffuse = texture("rgba32float", W, H, new Float32Array(W * H * 4).fill(1), 16);
    const cutMask = corner => { const data = new Float32Array(W * H * 4).fill(1 - corner); data.set([ corner, 0, 0, 1 ], 0); return texture("rgba32float", W, H, data, 16); };
    const material = { MaterialDiffuseColor: [ 1, 1, 1, 1 ], CutMaskInfluence: [ 0.5 ], DecalClip: [ 1 ] };
    const covered = target => target.filter((v, i) => i % 4 === 0 && v !== SENTINEL).length;
    const result = {};
    for (const corner of [ 1, 0 ])
    {
        const map = cutMask(corner);
        const [ s ] = await draw(shippedShadow, { ...shippedBound, "pixel:cb0": uniformBuffer(localConstants(shipped.get("Shadow"), shipped.get("Shadow").pixel, material)), cb2: uniformBuffer(registers(15, { 14: [ 0, 0, 1, 10 ] })), t0: diffuse, t1: map }, geometry);
        const [ o ] = await draw(oursShadow, { ...oursBound, "pixel:cb0": uniformBuffer(localConstants(ours.get("Shadow"), ours.get("Shadow").pixel, material)), DiffuseMap: diffuse, CutMaskMap: map }, geometry);
        result[`corner ${corner}`] = [ covered(s), covered(o) ];
        assert.deepEqual(Array.from(o).map((v, i) => i % 4 === 0 && v !== SENTINEL), Array.from(s).map((v, i) => i % 4 === 0 && v !== SENTINEL), `corner ${corner}`);
    }
    measured.push([ "cut mask at the corner", 0, result ]);
    // The corner texel 1 and the rest 0: nothing is cut but the checkerboard, though the mask is 0 nearly everywhere.
    assert.ok(result["corner 1"][0] > 200, `${result["corner 1"][0]} pixels kept`);
    // The corner texel 0 and the rest 1: everything is cut, though the mask is 1 nearly everywhere.
    assert.equal(result["corner 0"][0], 0);
});

// ---------------------------------------------------------------- dxt5n
test("dxt5n: our two effects' stages differ only in the normal fetch, the shipped two's alike; our dxt5n matches the shipped dxt5n with the normal in alpha and green", { skip }, async () =>
{
    const resources = await clientResources();
    const shippedDxt5n = translateShipped(await resources.Read(SHIPPED_DXT5N), SHIPPED_DXT5N);
    const oursDxt5n = compileOurs(EFFECT_DXT5N, tapSource("skinnedavatarhair_detailed_dxt5n.fx", "ag"));
    const differing = (a, b) =>
    {
        const left = a.split("\n"), right = b.split("\n");
        assert.equal(left.length, right.length);
        return left.flatMap((line, i) => (line === right[i] ? [] : [ [ line, right[i] ] ]));
    };
    const result = {};
    for (const pass of [ "Main", "Main/1", "Depth", "Picking", "Shadow", "Tap" ])
    {
        for (const stage of [ "vertex", "pixel" ])
        {
            const lines = differing(ours.get(pass)[stage], oursDxt5n.get(pass)[stage]);
            result[`ours ${pass} ${stage}`] = lines.length;
            assert.ok(lines.every(([ a, b ]) => /textureSample\(NormalMap, GlowMapSampler, .*\)\.xy;$/u.test(a) && b === a.replace(/\.xy;$/u, ".wy;")), `ours ${pass} ${stage}`);
            if (!shipped.has(pass) || pass === "Tap") continue;
            const shippedLines = differing(shipped.get(pass)[stage], shippedDxt5n.get(pass)[stage]);
            result[`shipped ${pass} ${stage}`] = shippedLines.length;
            if (stage === "vertex" || pass === "Shadow") assert.equal(shippedLines.length, 0, `shipped ${pass} ${stage}`);
        }
    }
    for (const pass of [ "Main", "Main/1" ])
    {
        assert.equal(result[`ours ${pass} pixel`], 1);
        assert.ok(result[`shipped ${pass} pixel`] > 0 && result[`shipped ${pass} pixel`] <= 4, `shipped ${pass}: ${result[`shipped ${pass} pixel`]} lines`);
    }
    assert.equal(result["ours Depth pixel"], 1);

    // Ours dxt5n against the shipped dxt5n, both passes, the normal in alpha and green and noise in red.
    const shippedTaps = { Main: await pipeline(RECORD_SHIPPED_VS, tapFilmic(shippedDxt5n.get("Main").pixel), { records: true }), "Main/1": await pipeline(RECORD_SHIPPED_VS, tapFilmic(shippedDxt5n.get("Main/1").pixel), { records: true }) };
    const oursTap = await pipeline(recordOursVS(oursDxt5n.get("Tap").pixel), oursDxt5n.get("Tap").pixel, { records: true });
    const c = { ...hairCase(1313), maps: makeMaps(1313, { dxt5n: true }).maps };
    const scale = falloff(c.light.distance, RADIUS);
    const shippedBound = pass => ({ ...shippedResources(shippedDxt5n.get(pass), c), cb4: shippedLight(c.light.position, LIGHT_COLOR.map(v => v * scale)) });
    const [ a0 ] = await draw(shippedTaps.Main, shippedBound("Main"), { records: c.records });
    const [ a1 ] = await draw(shippedTaps["Main/1"], shippedBound("Main/1"), { records: c.records });
    const [ b ] = await draw(oursTap, { ...oursResources(oursDxt5n.get("Tap"), c), ...await tileLight(c.light.position, LIGHT_COLOR, 1) }, { records: c.records });
    const r = compareTaps({ a0, a1, b });
    // The plain-named effect reading the same map sees the noise in red: it differs.
    const plain = compareTaps(await drawTile(c));
    measured.push([ "dxt5n", 1313, { lines: result, dxt5n: r, plainOnDxt5nMap: plain } ]);
    assert.equal(r.pass0 + r.pass1, W * H - zeroAlpha(1313));
    assert.equal(r.overSpecular, 0, `largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
    assert.equal(plain.overSpecular, 0, "the shipped plain-named effect reads red as ours does");
    const control = compareTaps({ a0, a1, b: (await drawTile(c)).b });
    measured.push([ "dxt5n control", 1313, control ]);
    assert.ok(control.overSpecular > 1000, `the plain-named fetch on the dxt5n map: ${control.overSpecular}`);
});

// ---------------------------------------------------------------- negative controls
test("negative controls: our translucency, strand turn, tangent-map coordinate, first shift, diffuse bias or cull direction changed, or our light in the opaque list alone, differ from the shipped stage", { skip }, async () =>
{
    const front = hairCase(101);
    const behind = hairCase(202, { light: LIGHTS[1], behind: true });
    assert.equal(compareTaps(await drawTile(front)).overSpecular, 0);
    const changed = async (c, ours) => compareTaps(await drawTile({ ...c, ours }));
    const controls = {
        translucency: await changed(behind, { HairParameters: [ 0.6, 1, 0.2, 0 ] }),
        turn: await changed(front, { TangentMapParameters: [ 0.3, 0.2, 0, 0 ] }),
        tangentCoordinate: await changed(front, { TransformUV0: [ 0, 0, 1, 1 ] }),
        shift: await changed(front, { HairSpecularFactors1: [ 0.2, 0.9, 40, 3 ] }),
        diffuseBias: await changed(front, { HairDiffuseBias: [ 0.3 ] }),
        mirrored: compareTaps(await drawTile({ ...front, oursCull: -1 })),
        opaqueList: compareTaps(await drawTile(front, 0))
    };
    for (const [ name, r ] of Object.entries(controls))
    {
        measured.push([ name, 0, r ]);
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}, ${r.overSpecular}`);
    }
});

test("report the measured differences", { skip }, () =>
{
    for (const [ name, seed, r ] of measured) console.log(`# ${name} ${seed}: ${JSON.stringify(r)}`);
});
