// The V5 space fast detailed hair (custom/interior/skinnedavatarhair_detailed_fast.fx, AVATAR_HAIR_FAST) against the
// shipped res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed_fast.sm_depth, translated to
// WGSL by the format reader, on Dawn through support/skinSpaceDawn.js.
//
// The shipped fast stage reads no normal or tangent map: the normal is the interpolated geometry normal and the strand
// the interpolated binormal. Each interior light adds the wrapped N.L (N.L in front, HairParameters.z times the light
// behind) times the albedo and 0.875, and two lobes that are not faded as the light swings behind; there is no head
// darkening. The ambient is the scene ambient squared, times HairParameters.x and the albedo. It draws one pass,
// discarding DiffuseMap.a below 0.08, and writes its filmic curve's square root with DiffuseMap.a.
// - The colour compared is the sum the shipped filmic curve takes, against ours through
//   GetAvatarHairDetailedSpaceColor in a test technique that clips as our Main does; the alpha alongside. The shipped
//   side's terms are isolated: one interior light whose attenuation is exactly 1 (radius 1e6, falloff 64; the fast stage
//   has no cone or shadow), the scene ambient 0; or no light and the ambient alone. Ours: one local light in the
//   transparent tile list, its colour times its V5 falloff the shipped light's colour; or the sun of the shipped
//   light's colour; or the ambient alone, AmbientColor the shipped ambient squared.
// - Lit in front and behind (the translucency), the diffuse and the lobes each on their own.
// - No darkening: object positions near the head's centre and far from it give the same colour on both sides.
// - No normal or tangent map: changing them changes nothing on our side (the shipped stage binds neither).
// - Coverage: our Main, Depth and tap keep the shipped Main's pixels, DiffuseMap.a 0.08 and above.
// - The vertex stage is the full detailed hair's, and the shipped fast Shadow stage the detailed one's, byte for byte,
//   so the detailed hair's test covers them; skinnedavatarhair_detailed_fast_dxt5n's shipped stages are _fast's, every
//   pass, byte for byte, so it takes our _fast entry.
// - Negative controls change one input of ours and must differ.
// Not compared: the environment map and SH, our sun scale and shadow, fog and the output curve.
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

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed_fast.sm_depth";
const SHIPPED_DXT5N = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed_fast_dxt5n.sm_depth";
const SHIPPED_DETAILED = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair_detailed.sm_depth";

// Our effect, plus a technique whose pixel stage writes the colour Main has before its output, and DiffuseMap.a,
// clipped as Main clips.
const SOURCE = `
#include "skinnedavatarhair_detailed_fast.fx"

float4 AvatarHairFastTapPS( AvatarHairVSOutput input ) : SV_Target0
{
    float alpha;
    AvatarHairSurface surface = GetAvatarHairDetailedSurface( input.texCoord.xy, float2( 0.0, 0.0 ), input.normal, input.tangent, input.binormal, input.eyeOffset.xyz, CharacterSpaceSceneData.x, alpha );
    float3 color = GetAvatarHairDetailedSpaceColor( surface, input.worldPosition, input.objectPosition, input.position.xy );
    ClipAvatarHairFast( alpha );
    return float4( color, alpha );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 AvatarHairVS();
        PixelShader = compile ps_5_0 AvatarHairFastTapPS();
    }
}
`;

/**
 * The shipped Main pixel stage, writing the sum its filmic curve takes; its alpha and discard as they are.
 *
 * @param {string} pixel The translated stage.
 * @returns {string} The tapped stage.
 */
function tapFilmic(pixel)
{
    // The curve's numerator and denominator both start x * 0.22 (0x3e6147ae).
    const sums = [ ...pixel.matchAll(/\(\((vec3<f32>\(value\d+, value\d+, value\d+\)) \* vec3<f32>\(bitcast<f32>\(0x3e6147aeu\)/gu) ];
    assert.equal(sums.length, 2, "the curve's two polynomials");
    assert.equal(sums[0][1], sums[1][1], "one sum");
    const write = [ ...pixel.matchAll(/let swizzleWrite0 = sqrt\([^;]*\);/gu) ];
    assert.equal(write.length, 1, "the colour write");
    return pixel.replace(write[0][0], `let swizzleWrite0 = ${sums[0][1]};`);
}

/**
 * DiffuseMap's alpha at a pixel: a sixth of the pixels 0 to 0.075, discarded on both sides; the rest 0.085 to 1.
 *
 * @param {number} seed The hash seed.
 * @param {number} x The texel x.
 * @param {number} y The texel y.
 * @returns {number} The alpha.
 */
function alphaOf(seed, x, y)
{
    const h = hash(x, y, seed + 31);
    return hash(x, y, seed + 30) < 1 / 6 ? 0.075 * h : 0.085 + 0.915 * h;
}

/**
 * The per-pixel maps: SpecularMap and DiffuseMap random, DiffuseMap's alpha as alphaOf gives it; NormalMap and
 * TangentMap random, which only our side declares.
 *
 * @param {number} seed The hash seed.
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} The texture views by name.
 */
function makeMaps(seed)
{
    const rgba = fill =>
    {
        const data = new Float32Array(W * H * 4);
        for (let p = 0; p < W * H; p++) data.set(fill(p % W, Math.floor(p / W)), p * 4);
        return texture("rgba32float", W, H, data, 16);
    };
    const r = (x, y, k) => hash(x, y, seed + k);
    const maps = {
        NormalMap: rgba((x, y) => [ 0.1 + 0.8 * r(x, y, 4), 0.1 + 0.8 * r(x, y, 5), 0, r(x, y, 6) ]),
        SpecularMap: rgba((x, y) => [ 0.05 + 0.95 * r(x, y, 21), 0.05 + 0.95 * r(x, y, 22), 0.05 + 0.95 * r(x, y, 23), 0.05 + 0.9 * r(x, y, 24) ]),
        DiffuseMap: rgba((x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), alphaOf(seed, x, y) ]),
        TangentMap: rgba((x, y) => [ r(x, y, 7), 0, 0, 1 ]),
        CutMaskMap: rgba((x, y) => [ r(x, y, 29), 0, 0, 1 ])
    };
    return { maps, nanNormal: [] };
}

// The head's centre in object space, which the full hair's darkening measures from.
const HEAD = [ 0, 1.6, 0 ];

/**
 * Records with an object-space position per pixel: within 0.2 of the head's centre, or from far to far + 1 away.
 *
 * @param {number} seed The seed.
 * @param {number[]} toward The direction normals lean to.
 * @param {number} [far] The distance the positions start at; 0 for within 0.2.
 * @returns {Float32Array} The records.
 */
function hairRecords(seed, toward, far = 0)
{
    const records = makeRecords(seed, toward);
    for (let p = 0; p < W * H; p++)
    {
        const x = p % W, y = Math.floor(p / W);
        const dir = [ hash(x, y, seed + 40) * 2 - 1, hash(x, y, seed + 41) * 2 - 1, hash(x, y, seed + 42) * 2 - 1 ];
        const length = Math.hypot(dir[0], dir[1], dir[2]);
        const radius = far ? far + hash(x, y, seed + 43) : 0.2 * hash(x, y, seed + 43);
        records[p * 32 + 11] = Math.fround(HEAD[0] + dir[0] / length * radius);
        records[p * 32 + 15] = Math.fround(HEAD[1] + dir[1] / length * radius);
        records[p * 32 + 19] = Math.fround(HEAD[2] + dir[2] / length * radius);
    }
    return records;
}

// The material, the same on both sides: every term on, the lobes' powers up to 40 and 120. HairDiffuseBias and
// TangentMapParameters are ours alone; the fast entry reads neither.
const MATERIAL = {
    TransformUV0: [ 0.25, 0.25, 2.25, 2.25 ],
    MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 0.9 ],
    MaterialCutoutColor: [ 0.6, 0.3, 0.2, 0.5 ],
    HairDiffuseBias: [ 0.3 ],
    HairParameters: [ 0.6, 1, 0.7, 0 ],
    HairSpecularFactors1: [ 0.2, 0.3, 40, 3 ],
    HairSpecularColor1: [ 0.8, 0.75, 0.7, 1 ],
    HairSpecularFactors2: [ 0.5, 0.2, 120, 2 ],
    HairSpecularColor2: [ 0.9, 0.95, 1, 1 ],
    TangentMapParameters: [ 0.6, 0.2, 0, 0 ]
};

// Each term on its own: the diffuse with the lobes' tints 0, the lobes with the translucency 0 and the albedo black.
const TERMS = {
    diffuse: { HairSpecularFactors1: [ 0, 0.3, 40, 0 ], HairSpecularFactors2: [ 0, 0.2, 120, 0 ] },
    lobes: { MaterialDiffuseColor: [ 0, 0, 0, 0.9 ], HairParameters: [ 0.6, 1, 0, 0 ] }
};

// The shipped Main pixel stage's textures, t0 and t1.
const SHIPPED_TEXTURES = [ "SpecularMap", "DiffuseMap" ];

const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: "/custom/interior/interior-avatar-hairfast-space-tap.fx", source: SOURCE, tapShipped: tapFilmic, lit: "Main", material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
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
 * colour as given, radius 1e6 and falloff 64, so its attenuation is exactly 1.
 *
 * @param {object} c The case.
 * @param {{ color?: number[], ambient?: number[], count?: number }} [options] The light's colour (ours times our
 *   falloff by default), the scene ambient, the light count.
 * @returns {object} cb2 and cb4.
 */
function shippedScene(c, { color = LIGHT_COLOR.map(v => v * falloff(c.light.distance, RADIUS)), ambient = [ 0, 0, 0 ], count = 1 } = {})
{
    const lights = new Float32Array(79 * 4);
    new Int32Array(lights.buffer)[0] = count;
    lights.set([ ...c.light.position, 1e6, ...color, 64 ], 4);
    return {
        cb2: uniformBuffer(registers(10, { 4: [ ...ambient, 0 ], 9: [ 0, 0, 0, c.cull ] })),
        cb4: uniformBuffer(lights)
    };
}

/**
 * Our side's light inputs: the sun of colour 0, the ambient, and one local light (or none) in every tile's transparent
 * list.
 *
 * @param {object} c The case.
 * @param {{ ambient?: number[], light?: boolean, list?: number }} [options] The ambient, whether the local light is on,
 *   and the list it is in: 0 opaque, 1 transparent (Carbon's LIGHT_LIST_TYPE_*).
 * @returns {Promise<object>} cb2, cb4, LightBuffer and LightIndexBuffer.
 */
async function oursLights(c, { ambient = [ 0, 0, 0 ], light = true, list = 1 } = {})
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
    for (let t = 0; t < tileCount && light; t++) index[t * 3 + list] = HEADS;
    return {
        "pixel:cb2": uniformBuffer(registers(118, { 12: [ 0, 0, 1, 0 ], 13: [ 0, 0, 0, 0 ], 14: [ ...ambient, 0 ], 15: [ 0, 0, 0, 0 ], 17: [ W, H, 1, 0 ], 21: [ 0, 0, 1, 1 ] })),
        "pixel:cb4": characterObjectData({ ambient: [ ...ambient, 0 ] }),
        LightBuffer: storage(lightData),
        LightIndexBuffer: storage(index)
    };
}

// ---------------------------------------------------------------- cases and comparisons
/**
 * A case: the maps and records whose normals lean toward the light or away from it, positions near the head's centre.
 *
 * @param {number} seed The seed.
 * @param {{ light?: object, cull?: number, material?: object, behind?: boolean, far?: number }} [options] The options.
 * @returns {object} The case.
 */
function hairCase(seed, { light = LIGHTS[0], cull = 1, material = {}, behind = false, far = 0 } = {})
{
    const toward = direction(light).map(v => (behind ? -v : v));
    return { light, cull, material, maps: makeMaps(seed).maps, records: hairRecords(seed, toward, far) };
}

/**
 * Compares two colour targets: the pixels each keeps, the colour and the alpha over the pixels both keep.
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
        const keptA = a[p * 4] !== SENTINEL, keptB = b[p * 4] !== SENTINEL;
        if (keptA !== keptB) { r.covOnlyOne++; continue; }
        if (!keptA) continue;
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
 * The pixels DiffuseMap.a keeps: 0.08 and above.
 *
 * @param {number} seed The maps' seed.
 * @returns {number} The pixels.
 */
function keptBy(seed)
{
    let count = 0;
    for (let p = 0; p < W * H; p++) if (Math.fround(alphaOf(seed, p % W, Math.floor(p / W))) >= Math.fround(0.08)) count++;
    return count;
}

/**
 * Draws a case through the shipped tap and our tap, the local light on both sides by default.
 *
 * @param {object} c The case.
 * @param {{ ambient?: number[], light?: boolean }} [lighting] The ambient (ours squared from the shipped one), and
 *   whether the light is on.
 * @returns {Promise<{ all: object, a: Float32Array, b: Float32Array }>} The comparison and both colours.
 */
async function drawCase(c, { ambient = [ 0, 0, 0 ], light = true } = {})
{
    const squared = [ ambient[0] * ambient[0], ambient[1] * ambient[1], ambient[2] * ambient[2] ].map(Math.fround);
    const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main"), c), ...shippedScene(c, { ambient, count: light ? 1 : 0 }) }, { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...await oursLights(c, { ambient: squared, light }) }, { records: c.records });
    return { all: compare(a, b), a, b };
}

/**
 * Asserts a comparison keeps the right pixels, within the specular tolerance, alpha equal.
 *
 * @param {string} name The case.
 * @param {object} r The comparison.
 * @param {number} seed The maps' seed.
 */
function assertMatch(name, r, seed)
{
    assert.equal(r.covOnlyOne, 0, name);
    assert.equal(r.cases, keptBy(seed), name);
    assert.equal(r.nonFinite, 0, name);
    assert.equal(r.overSpecular, 0, `${name}: largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
    assert.equal(r.alphaAbs, 0, name);
}

/**
 * The kept pixels with any colour.
 *
 * @param {Float32Array} target A colour target.
 * @returns {number} The pixels.
 */
function lit(target)
{
    let count = 0;
    for (let p = 0; p < W * H; p++) if (target[p * 4] !== SENTINEL && (target[p * 4] > 0 || target[p * 4 + 1] > 0 || target[p * 4 + 2] > 0)) count++;
    return count;
}

// ---------------------------------------------------------------- tests
test("the shipped fast stage reads SpecularMap and DiffuseMap alone; its vertex stage and Shadow stage are the detailed hair's; _fast_dxt5n's stages are _fast's, every pass", { skip }, async () =>
{
    const resources = await clientResources();
    const detailed = translateShipped(await resources.Read(SHIPPED_DETAILED), SHIPPED_DETAILED);
    const dxt5n = translateShipped(await resources.Read(SHIPPED_DXT5N), SHIPPED_DXT5N);
    const textures = [ ...shipped.get("Main").pixel.matchAll(/var (t\d+): texture/gu) ].map(m => m[1]);
    assert.deepEqual(textures, [ "t0", "t1" ]);
    assert.equal(shipped.get("Main").vertex, detailed.get("Main").vertex);
    assert.equal(shipped.get("Shadow").vertex, detailed.get("Shadow").vertex);
    assert.equal(shipped.get("Shadow").pixel, detailed.get("Shadow").pixel);
    assert.deepEqual([ ...dxt5n.keys() ], [ ...shipped.keys() ]);
    for (const [ name, pass ] of shipped)
    {
        assert.equal(dxt5n.get(name).vertex, pass.vertex, `${name} vertex`);
        assert.equal(dxt5n.get(name).pixel, pass.pixel, `${name} pixel`);
    }
    const names = shipped.get("Main").constants.map(k => k.name).sort();
    assert.deepEqual(names, [ "HairParameters", "HairSpecularColor1", "HairSpecularColor2", "HairSpecularFactors1", "HairSpecularFactors2", "MaterialCutoutColor", "MaterialDiffuseColor" ]);
});

test("one light, our light from the transparent list, lit from in front and from behind: within the specular tolerance, alpha equal, the shipped pixels kept", { skip }, async () =>
{
    for (const [ seed, light, cull, behind ] of [ [ 101, LIGHTS[0], 1, false ], [ 202, LIGHTS[1], -1, true ] ])
    {
        const { all, b } = await drawCase(hairCase(seed, { light, cull, behind }));
        measured.push([ `light, ${behind ? "behind" : "in front"}`, seed, { ...all, lit: lit(b) } ]);
        assertMatch("light", all, seed);
        assert.ok(lit(b) > 2000, `${lit(b)} pixels lit`);
    }
});

test("the diffuse and the lobes each on their own, in front and behind: within the specular tolerance", { skip }, async () =>
{
    for (const [ seed, light, behind ] of [ [ 303, LIGHTS[0], false ], [ 404, LIGHTS[1], true ] ])
    {
        const terms = Object.entries(TERMS);
        for (let i = 0; i < terms.length; i++)
        {
            const [ term, material ] = terms[i];
            const { all, b } = await drawCase(hairCase(seed, { light, behind, material }));
            measured.push([ `${term}, ${behind ? "behind" : "in front"}`, seed, { ...all, lit: lit(b) } ]);
            assertMatch(term, all, seed);
            assert.ok(lit(b) > 1500, `${term}: ${lit(b)} pixels lit`);
        }
    }
});

test("the translucency: lit from behind, HairParameters.z 0 and 0.7 match on both sides, and the 0.7 brightens the pixels the light is behind", { skip }, async () =>
{
    const colours = {};
    for (const z of [ 0, 0.7 ])
    {
        const seed = 505;
        const { all, b } = await drawCase(hairCase(seed, { light: LIGHTS[1], behind: true, material: { ...TERMS.diffuse, HairParameters: [ 0.6, 1, z, 0 ] } }));
        measured.push([ `translucency ${z}`, seed, all ]);
        assertMatch(`z ${z}`, all, seed);
        colours[z] = b;
    }
    let brighter = 0;
    for (let p = 0; p < W * H; p++) if (colours[0][p * 4] !== SENTINEL && colours[0.7][p * 4] > colours[0][p * 4] * 1.01 + 1e-6) brighter++;
    measured.push([ "translucency brightens", 505, { brighter } ]);
    assert.ok(brighter > 1000, `${brighter} pixels brighter`);
});

test("the sun: ours lit by the sun of the shipped light's colour, through the same response, matches the shipped light", { skip }, async () =>
{
    const seed = 606;
    const c = hairCase(seed);
    const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main"), c), ...shippedScene(c, { color: LIGHT_COLOR }) }, { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, oursResources(ours.get("Tap"), c), { records: c.records });
    const r = compare(a, b);
    measured.push([ "sun", seed, { ...r, lit: lit(b) } ]);
    assertMatch("sun", r, seed);
});

test("the ambient alone: the shipped scene ambient squared (not raised to 2.2, as the detailed hair's is), times HairParameters.x and the albedo, against our AmbientColor of that value", { skip }, async () =>
{
    const seed = 707;
    const ambient = [ 0.6, 0.45, 0.3 ];
    const { all, a, b } = await drawCase(hairCase(seed), { ambient, light: false });
    measured.push([ "ambient", seed, { ...all, lit: lit(b) } ]);
    assertMatch("ambient", all, seed);
    assert.equal(lit(b), keptBy(seed));
    // Ours given the ambient raised to 2.2 instead: it differs.
    const c = hairCase(seed);
    const pow22 = ambient.map(v => Math.fround(v) ** 2.2);
    const [ d ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...await oursLights(c, { ambient: pow22, light: false }) }, { records: c.records });
    const raised = compare(a, d);
    measured.push([ "ambient raised to 2.2 in ours", seed, raised ]);
    assert.ok(raised.maxRel > 1e-2 && raised.overSpecular > 100);
});

test("no head darkening: positions near the head's centre and far from it give the same colour, bit for bit, on both sides", { skip }, async () =>
{
    const seed = 808;
    const near = await drawCase(hairCase(seed));
    const far = await drawCase(hairCase(seed, { far: 0.3 }));
    const shippedSame = compare(near.a, far.a), oursSame = compare(near.b, far.b);
    measured.push([ "no darkening", seed, { near: near.all, far: far.all, shippedSame, oursSame } ]);
    assertMatch("near", near.all, seed);
    assertMatch("far", far.all, seed);
    assert.equal(shippedSame.maxAbs, 0);
    assert.equal(oursSame.maxAbs, 0);
});

test("no normal or tangent map: our colour is the same, bit for bit, whatever NormalMap and TangentMap hold", { skip }, async () =>
{
    const seed = 909;
    const c = hairCase(seed);
    const other = makeMaps(seed + 500).maps;
    const one = await drawCase(c);
    const two = await drawCase({ ...c, maps: { ...c.maps, NormalMap: other.NormalMap, TangentMap: other.TangentMap } });
    const same = compare(one.b, two.b);
    measured.push([ "no normal or tangent map", seed, same ]);
    assert.equal(same.maxAbs, 0);
    assert.equal(same.cases, keptBy(seed));
});

test("coverage: our Main, Depth and tap keep the shipped Main's pixels, DiffuseMap.a 0.08 and above", { skip }, async () =>
{
    const seed = 1010;
    const c = hairCase(seed);
    const covered = target =>
    {
        const mask = [];
        for (let p = 0; p < W * H; p++) mask.push(target[p * 4] !== SENTINEL);
        return mask;
    };
    const lights = await oursLights(c);
    const [ shippedMain ] = await draw(pipelines.shippedMain, { ...shippedResources(shipped.get("Main"), c), ...shippedScene(c) }, { records: c.records });
    const [ oursMain ] = await draw(pipelines.oursMain, { ...oursResources(ours.get("Main"), c), ...lights }, { records: c.records });
    // Our Depth pixel stage takes no constants, only DiffuseMap.
    const [ oursDepth ] = await draw(pipelines.oursDepth, { DiffuseMap: c.maps.DiffuseMap }, { records: c.records });
    const kept = covered(shippedMain);
    assert.deepEqual(covered(oursMain), kept, "Main");
    assert.deepEqual(covered(oursDepth), kept, "Depth");
    const count = kept.filter(Boolean).length;
    measured.push([ "coverage", seed, { kept: count, of: W * H } ]);
    assert.equal(count, keptBy(seed));
    assert.ok(count < W * H - 300 && count > W * H / 2, `${count} kept`);
});

test("negative controls: our translucency, first shift, second power, specular colour, or our light in the opaque list alone, differ from the shipped stage", { skip }, async () =>
{
    const front = hairCase(101);
    const behind = hairCase(202, { light: LIGHTS[1], behind: true });
    assertMatch("control", (await drawCase(front)).all, 101);
    const controls = [
        [ "translucency", (await drawCase({ ...behind, ours: { HairParameters: [ 0.6, 1, 0.2, 0 ] } })).all ],
        [ "shift", (await drawCase({ ...front, ours: { HairSpecularFactors1: [ 0.2, 0.9, 40, 3 ] } })).all ],
        [ "power", (await drawCase({ ...front, ours: { HairSpecularFactors2: [ 0.5, 0.2, 20, 2 ] } })).all ],
        [ "specular colour", (await drawCase({ ...front, ours: { HairSpecularColor1: [ 0.2, 0.75, 0.7, 1 ] } })).all ]
    ];
    // Our light in the opaque list alone: the transparent-list walk does not find it.
    const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main"), front), ...shippedScene(front) }, { records: front.records });
    const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), front), ...await oursLights(front, { list: 0 }) }, { records: front.records });
    controls.push([ "opaque list", compare(a, b) ]);
    for (let i = 0; i < controls.length; i++)
    {
        const [ name, r ] = controls[i];
        measured.push([ name, 0, r ]);
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}, ${r.overSpecular}`);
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
