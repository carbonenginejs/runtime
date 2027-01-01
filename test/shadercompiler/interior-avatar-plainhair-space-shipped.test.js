// The V5 space plain hair (custom/interior/skinnedavatarhair.fx) against the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair.sm_depth (its sm_hi tier's bytecode), translated
// to WGSL by the format reader, on Dawn through support/skinSpaceDawn.js.
//
// - Q4: the shipped stage lights the values it is given, as stored (gamma); ours decodes five inputs as sRGB first, its
//   maps through sRGB views and its constants as Carbon's Tr2Vector4Parameter uploads an sRGB constant
//   (TriGammaToLinear, the colour raised to 2.2). So the shipped side is fed the decoded values: the same 8-bit maps
//   through sRGB views, and the decoded constants of the five; ours is fed the stored values, its maps 8-bit, sRGB
//   where our container flags them, and its constants decoded where our container flags them.
// - One light of the same direction and colour on both sides. The shipped side has one interior light whose
//   attenuation, cone and cube-shadow terms are exactly 1, no ambient and a sun of colour 0; ours has one local light
//   in the tile's transparent list, at the same position, whose colour times its V5 falloff is the shipped light's
//   colour, and no sun, ambient, environment or SH. Both read every varying from one storage record per pixel, the
//   object-space position among them, and every map at that pixel's texel. The colour compared is the one before the
//   output: the shipped stage is tapped at the sum its saturate takes; ours through GetAvatarHairPlainSpaceColor in a
//   test technique, which clips as Main does.
// - Lights in front and behind (the wrapped diffuse and the fake translucency), the diffuse and the lobes each on
//   their own, the head darkening near its centre and away from it, the ambient, and the shipped stage's own sun
//   against ours.
// - Our plain hair against our detailed hair (custom/interior/skinnedavatarhair_detailed.fx) with its strand left
//   unturned, on the same surface: both go through AvatarHairResponse.fxh.
// - The decode matters: the shipped stage fed the stored values differs from ours.
// - What Main writes: fogged, gamma-raised sRGB colour, alpha 1 and the velocity; the ambient occlusion scales the
//   whole colour.
// - Coverage: Main and Depth keep DiffuseMap.a 0.5 and above, as the shipped Main; Shadow discards the shipped
//   Shadow's pixels; Depth writes its shading normal.
// - The vertex stage on a skinned grid, TEXCOORD7 among its varyings; through the Shadow technique's real vertex
//   stages the cut mask is read at TEXCOORD0.zw = 0, a corner of the map, as shipped.
// - Negative controls change one input of ours and must differ.
//
// Game files are never committed: the shipped container is read through tools-core's service and the file skips when
// it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { getDevice, releaseDevice } from "./support/dawn.js";
import { CompileEffectFile } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/platforms.js";
import { Macro } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { readEffectAnalysis } from "@carbonenginejs/resources/formats/carbonEffect";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";
import {
    W, H, SENTINEL, LIGHTS, direction, hash, texture, makeRecords, setup, compileOurs,
    draw, pipeline, uniformBuffer, registers, localConstants, shippedResources, oursResources, recordOursVS,
    makeGrid, GRID_LAYOUT, sceneRegisters, dumpPS, SHIPPED_VARYINGS, OURS_VARYINGS
, characterObjectData } from "./support/skinSpaceDawn.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarhair.sm_depth";
const EFFECT_FILE = "/custom/interior/skinnedavatarhair.fx";
const EFFECT = "/custom/interior/interior-avatar-plainhair-space-tap.fx";
const DETAILED = "/custom/interior/interior-avatar-plainhair-detailed-tap.fx";

// Our effect, plus a technique whose pixel stage writes the colour Main has before fog and output, and DiffuseMap.a,
// clipped as Main clips.
const SOURCE = `
#include "skinnedavatarhair.fx"

float4 AvatarHairPlainTapPS( AvatarHairVSOutput input ) : SV_Target0
{
    float2 normalMap = NormalMap.Sample( GlowMapSampler, input.texCoord.xy ).xy;
    float alpha;
    AvatarHairSurface surface = GetAvatarHairPlainSurface( input.texCoord.xy, normalMap, input.normal, input.tangent, input.binormal, input.eyeOffset.xyz, CharacterSpaceSceneData.x, alpha );
    float3 color = GetAvatarHairPlainSpaceColor( surface, input.worldPosition, input.objectPosition, input.position.xy );
    ClipAvatarHairPlain( alpha );
    return float4( color, alpha );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 AvatarHairVS();
        PixelShader = compile ps_5_0 AvatarHairPlainTapPS();
    }
}
`;

// Our detailed hair, with the same kind of tap, unclipped.
const DETAILED_SOURCE = `
#include "skinnedavatarhair_detailed.fx"

float4 AvatarHairTapPS( AvatarHairVSOutput input ) : SV_Target0
{
    float2 normalMap = NormalMap.Sample( GlowMapSampler, input.texCoord.xy ).xy;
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
 * The shipped Main pixel stage, writing the sum its saturate takes: the ambient, the sun and the lights, times the
 * head darkening. Its alpha and discard as they are.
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

// ---------------------------------------------------------------- Q4
// The five inputs Q4 decodes as sRGB: the shipped side is fed these decoded.
const SRGB_CONSTANTS = [ "MaterialDiffuseColor", "HairSpecularColor1", "HairSpecularColor2" ];
const SRGB_MAPS = [ "DiffuseMap", "SpecularMap" ];

/**
 * A colour constant as Carbon uploads an sRGB one: TriGammaToLinear, rgb raised to 2.2, w kept.
 *
 * @param {number[]} v The stored value.
 * @returns {number[]} The uploaded value.
 */
const gammaToLinear = v => v.map((x, i) => (i < 3 ? Math.fround(x) ** 2.2 : x));

/**
 * Constants with the named ones decoded.
 *
 * @param {Object<string, number[]>} values The stored constants.
 * @param {string[]} names The ones to decode.
 * @returns {Object<string, number[]>} The constants.
 */
function decoded(values, names)
{
    return Object.fromEntries(Object.entries(values).map(([ name, v ]) => [ name, names.includes(name) ? gammaToLinear(v) : v ]));
}

// Our container's sRGB flags, read from the compiled container as the runtime reads it: the Main pixel stage's
// constants and textures.
const ourSrgb = { constants: [], maps: [] };

// ---------------------------------------------------------------- maps and records
/**
 * DiffuseMap's alpha at a pixel: half the pixels 0.52 to 1, kept by Main, and the rest 0.02 to 0.48.
 *
 * @param {number} seed The hash seed.
 * @param {number} x The texel x.
 * @param {number} y The texel y.
 * @returns {number} The alpha.
 */
function alphaOf(seed, x, y)
{
    const h = hash(x, y, seed + 31);
    return hash(x, y, seed + 30) < 0.5 ? 0.52 + 0.48 * h : 0.02 + 0.46 * h;
}

/**
 * One 8-bit map in three forms: ours, 8-bit and sRGB where our container flags it (name); the shipped side's, the same
 * bytes through an sRGB view, decoded as ours is (nameDecoded); and the stored values as floats (nameStored). Alpha is
 * never decoded.
 *
 * @param {Object<string, GPUTextureView>} maps The maps to add to.
 * @param {string} name The map.
 * @param {Uint8Array} bytes The texels, rgba.
 */
function storedMap(maps, name, bytes)
{
    const format = ourSrgb.maps.includes(name) ? "rgba8unorm-srgb" : "rgba8unorm";
    maps[name] = texture(format, W, H, bytes, 4);
    maps[`${name}Decoded`] = texture("rgba8unorm-srgb", W, H, bytes, 4);
    maps[`${name}Stored`] = texture("rgba32float", W, H, Float32Array.from(bytes, b => b / 255), 16);
}

/**
 * The per-pixel maps: NormalMap, TangentMap and CutMaskMap random floats; DiffuseMap and SpecularMap random bytes in
 * the three forms of storedMap, DiffuseMap's alpha as alphaOf gives it.
 *
 * @param {number} seed The hash seed.
 * @returns {{ maps: Object<string, GPUTextureView>, nanNormal: boolean[], texels: Object<string, Float32Array>,
 *   alpha: number[] }} The texture views by name, NormalMap's texels, and DiffuseMap's alpha as the stages read it; no
 *   pixel has the CE-284 normal.
 */
function makeMaps(seed)
{
    const r = (x, y, k) => hash(x, y, seed + k);
    const floats = fill =>
    {
        const data = new Float32Array(W * H * 4);
        for (let p = 0; p < W * H; p++) data.set(fill(p % W, Math.floor(p / W)), p * 4);
        return data;
    };
    const bytes = fill =>
    {
        const data = new Uint8Array(W * H * 4);
        for (let p = 0; p < W * H; p++) data.set(fill(p % W, Math.floor(p / W)).map(v => Math.round(255 * v)), p * 4);
        return data;
    };
    const normal = floats((x, y) => [ 0.1 + 0.8 * r(x, y, 4), 0.1 + 0.8 * r(x, y, 5), 0, r(x, y, 6) ]);
    const maps = {
        NormalMap: texture("rgba32float", W, H, normal, 16),
        TangentMap: texture("rgba32float", W, H, floats((x, y) => [ r(x, y, 7), 0, 0, 1 ]), 16),
        CutMaskMap: texture("rgba32float", W, H, floats((x, y) => [ r(x, y, 29), 0, 0, 1 ]), 16)
    };
    const diffuse = bytes((x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), alphaOf(seed, x, y) ]);
    storedMap(maps, "DiffuseMap", diffuse);
    storedMap(maps, "SpecularMap", bytes((x, y) => [ 0.05 + 0.95 * r(x, y, 21), 0.05 + 0.95 * r(x, y, 22), 0.05 + 0.95 * r(x, y, 23), 0.05 + 0.9 * r(x, y, 24) ]));
    const alpha = Array.from({ length: W * H }, (_, p) => diffuse[p * 4 + 3] / 255);
    return { maps, nanNormal: [], texels: { NormalMap: normal }, alpha };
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

// The material as stored, the same on both sides but for the decode: every term on, the lobes' powers up to 40 and 120.
const MATERIAL = {
    MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 0.9 ],
    MaterialCutoutColor: [ 0.6, 0.3, 0.2, 0.5 ],
    HairDiffuseBias: [ 0.1 ],
    HairParameters: [ 0.6, 1, 0.7, 0 ],
    HairSpecularFactors1: [ 0.2, 0.3, 40, 3 ],
    HairSpecularColor1: [ 0.8, 0.75, 0.7, 1 ],
    HairSpecularFactors2: [ 0.5, 0.2, 120, 2 ],
    HairSpecularColor2: [ 0.9, 0.95, 1, 1 ]
};

// Each term on its own: the diffuse with the lobes' tints 0, the lobes with the diffuse weight 0.
const TERMS = {
    diffuse: { HairSpecularFactors1: [ 0, 0.3, 40, 0 ], HairSpecularFactors2: [ 0, 0.2, 120, 0 ] },
    lobes: { HairDiffuseBias: [ 1 ] }
};

// The shipped Main pixel stage's textures, t0 to t2: NormalMap, then SpecularMap and DiffuseMap decoded. The interior
// shadow cubes (t10, t11) are left to the harness's zero cube.
const SHIPPED_TEXTURES = [ "NormalMap", "SpecularMapDecoded", "DiffuseMapDecoded" ];

const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: EFFECT, source: SOURCE, tapShipped: tapSaturate, lit: "Main", material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
const measured = [];

let detailed;
if (!skip)
{
    const factory = session =>
    {
        const compiler = new CjsFxEffectCompilerWebGPU(session);
        return { Create: () => compiler.Create(), CompileEffect: (text, defines, result) => compiler.CompileEffect(text, defines, result) };
    };
    const defines = [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGPU)), new Macro("SHADERMODEL", "5") ];
    const { bytes } = CompileEffectFile(EFFECT_FILE, { read: readLibraryFile, compilers: new Map([ [ Platform.PLATFORM_WEBGPU, factory ] ]), defines });
    const main = readEffectAnalysis(bytes, { source: EFFECT_FILE }).effectDescription.techniques.find(t => t.name === "Main").passes[0].stageInputs.find(s => s.stageType === 1);
    ourSrgb.constants = main.constants.filter(c => c.isSRGB).map(c => c.name);
    ourSrgb.maps = [ ...main.resources.values() ].filter(r => r.isSRGB).map(r => r.name);

    const tap = compileOurs(DETAILED, DETAILED_SOURCE).get("Tap");
    detailed = { technique: tap, pipeline: await pipeline(recordOursVS(tap.pixel), tap.pixel, { records: true }) };
}

// ---------------------------------------------------------------- the lights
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
 * The shipped side's per-frame and light blocks: the ambient colour, the sun, and one interior light at a position,
 * its colour as given, radius 1e6, falloff 64 and the cone cosines 3 and 2, so its attenuation and cone are exactly 1,
 * with both cube-shadow influences 0 and the two casters 1000 units away, so its shadow factor is exactly 1.
 *
 * @param {object} c The case: its light's position and its cull direction.
 * @param {{ color?: number[], ambient?: number[], sun?: number[], sunColor?: number[] }} [options] The light's colour,
 *   the ambient colour, and the sun's direction and colour (0 by default, along z).
 * @returns {{ cb2: GPUBuffer, cb4: GPUBuffer }} The blocks.
 */
function shippedScene(c, { color = LIGHT_COLOR.map(v => v * falloff(c.light.distance, RADIUS)), ambient = [ 0, 0, 0 ], sun = [ 0, 0, 1 ], sunColor = [ 0, 0, 0 ] } = {})
{
    const lights = new Float32Array(79 * 4);
    new Int32Array(lights.buffer)[0] = 1;
    lights.set([ ...c.light.position, 1e6, ...color, 64, 0, 0, 3, 2 ], 4);
    lights.set([ 1000, 0, 0, 1, 0, 1000, 0, 1 ], 61 * 4);
    return {
        cb2: uniformBuffer(registers(15, { 4: [ ...ambient, 0 ], 6: [ ...sun, 0 ], 7: [ ...sunColor, 0 ], 9: [ 0, 0, 0, c.cull ], 14: [ 0, 0, 1, 1 ] })),
        cb4: uniformBuffer(lights)
    };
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

// ---------------------------------------------------------------- cases and comparisons
/**
 * A case fed as Q4 asks: the shipped side the five inputs decoded by name; ours the stored constants, decoded where
 * our container flags them, and its overrides likewise. Records whose normals lean toward the light or away from it,
 * with object-space positions about the head's centre.
 *
 * @param {number} seed The seed.
 * @param {{ light?: object, cull?: number, material?: object, behind?: boolean, head?: object, ours?: object }}
 *   [options] The light, cull direction, material overrides as stored, whether normals lean away from the light,
 *   hairRecords' options, and our side's overrides as stored.
 * @returns {object} The case.
 */
function hairCase(seed, { light = LIGHTS[0], cull = 1, material = {}, behind = false, head = {}, ours: oursOverrides = {} } = {})
{
    const { maps, nanNormal, texels, alpha } = makeMaps(seed);
    const toward = direction(light).map(v => (behind ? -v : v));
    const stored = { ...MATERIAL, ...material };
    return {
        light, cull, maps, nanNormal, texels, alpha, stored,
        material: decoded(stored, SRGB_CONSTANTS),
        ours: decoded({ ...stored, ...oursOverrides }, ourSrgb.constants),
        records: hairRecords(seed, toward, head)
    };
}

/**
 * Draws a case through the tapped shipped stage and our tap, ours lit by the case's light in a tile list (the
 * transparent one by default).
 *
 * @param {object} c The case.
 * @param {number} [listType] Our light's list.
 * @returns {Promise<{ a: Float32Array, b: Float32Array }>} The shipped colour and ours.
 */
async function drawTile(c, listType = 1)
{
    const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main"), c), ...shippedScene(c) }, { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...await tileLight(c.light.position, LIGHT_COLOR, listType) }, { records: c.records });
    return { a, b };
}

/**
 * Compares two colour targets: the pixels each keeps, and the colour over the pixels both keep.
 *
 * @param {{ a: Float32Array, b: Float32Array }} drawn The shipped colour and ours.
 * @returns {{ cases: number, covOnlyOne: number, nonFinite: number, maxAbs: number, maxRel: number,
 *   overSpecular: number }} The comparison.
 */
function compareKept({ a, b })
{
    const r = { cases: 0, covOnlyOne: 0, nonFinite: 0, maxAbs: 0, maxRel: 0, overSpecular: 0 };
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
    }
    return r;
}

/**
 * The pixels Main keeps: DiffuseMap.a 0.5 and above.
 *
 * @param {object} c The case.
 * @returns {number} The pixels.
 */
const keptBy = c => c.alpha.filter(a => a >= 0.5).length;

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
const lit = target => Array.from({ length: W * H }, (_, p) => target[p * 4] !== SENTINEL && [ 0, 1, 2 ].some(k => target[p * 4 + k] > 0)).filter(Boolean).length;

/**
 * Asserts a comparison against the shipped stage: the pixels Main keeps on both sides alike, all finite, within the
 * specular tolerance.
 *
 * @param {object} c The case.
 * @param {object} r A compareKept result.
 * @param {string} name The comparison's name.
 */
function assertMatches(c, r, name)
{
    assert.equal(r.covOnlyOne, 0, `${name}: coverage`);
    assert.equal(r.cases, keptBy(c), `${name}: kept`);
    assert.equal(r.nonFinite, 0, `${name}: non-finite`);
    assert.equal(r.overSpecular, 0, `${name}: largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
}

// ---------------------------------------------------------------- tests
test("our container flags sRGB the five inputs Q4 decodes, and no other material input", { skip }, () =>
{
    assert.deepEqual([ ...ourSrgb.constants ].sort(), [ ...SRGB_CONSTANTS ].sort());
    assert.deepEqual(ourSrgb.maps.filter(name => name !== "EveSpaceSceneEnvMap").sort(), [ ...SRGB_MAPS ].sort());
});

test("our light from the transparent list, lit from in front and from behind: within the specular tolerance of the shipped stage fed decoded values, over the pixels of DiffuseMap.a 0.5 and above", { skip }, async () =>
{
    for (const [ seed, light, cull, behind ] of [ [ 101, LIGHTS[0], 1, false ], [ 202, LIGHTS[1], -1, true ] ])
    {
        const c = hairCase(seed, { light, cull, behind });
        const drawn = await drawTile(c);
        const r = compareKept(drawn);
        const away = facingAway(c);
        measured.push([ `lit, ${behind ? "behind" : "in front"}`, seed, { ...r, facingAway: away, lit: lit(drawn.b) } ]);
        assertMatches(c, r, `seed ${seed}`);
        assert.ok(r.cases > 1000 && r.cases < W * H - 1000, `${r.cases} pixels kept`);
        assert.ok(behind ? away > W * H / 2 : away < W * H / 4, `${away} pixels face away`);
    }
});

test("the diffuse and the lobes each on their own, in front and behind: within the specular tolerance, each lighting most kept pixels", { skip }, async () =>
{
    for (const [ seed, light, behind ] of [ [ 303, LIGHTS[0], false ], [ 404, LIGHTS[1], true ] ])
    {
        for (const [ term, material ] of Object.entries(TERMS))
        {
            const c = hairCase(seed, { light, behind, material });
            const drawn = await drawTile(c);
            const r = compareKept(drawn);
            measured.push([ `${term}, ${behind ? "behind" : "in front"}`, seed, { ...r, lit: lit(drawn.b) } ]);
            assertMatches(c, r, term);
            assert.ok(lit(drawn.b) > r.cases * 0.9, `${term}: ${lit(drawn.b)} of ${r.cases} pixels lit`);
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
        results[z] = compareKept(drawn);
        colours[z] = drawn.b;
        assertMatches(c, results[z], `z ${z}`);
    }
    let brighter = 0;
    for (let p = 0; p < W * H; p++) if (colours[0][p * 4] !== SENTINEL && colours[0.7][p * 4] > colours[0][p * 4] * 1.01 + 1e-6) brighter++;
    measured.push([ "translucency", 505, { z0: results[0], z07: results[0.7], brighter } ]);
    assert.ok(brighter > 500, `${brighter} pixels brighter`);
});

test("the head darkening near the head's centre and away from it: matches; near it ours is the far colour times the darkening", { skip }, async () =>
{
    const near = hairCase(707, { head: { near: 0.2 } });
    const far = { ...near, records: hairRecords(707, direction(near.light), { far: 0.3 }) };
    const drawnNear = await drawTile(near);
    const drawnFar = await drawTile(far);
    const rNear = compareKept(drawnNear), rFar = compareKept(drawnFar);
    let darkened = 0, worst = 0;
    for (let p = 0; p < W * H; p++)
    {
        if (drawnNear.b[p * 4] === SENTINEL) continue;
        const position = [ 11, 15, 19 ].map(k => near.records[p * 32 + k]);
        const hd = darkening(position);
        if (hd < 0.99) darkened++;
        for (let k = 0; k < 3; k++)
        {
            const value = drawnFar.b[p * 4 + k];
            if (value > 1e-3) worst = Math.max(worst, Math.abs(drawnNear.b[p * 4 + k] / value - hd));
        }
    }
    measured.push([ "head darkening", 707, { near: rNear, far: rFar, darkened, worst } ]);
    assertMatches(near, rNear, "near");
    assertMatches(far, rFar, "far");
    assert.ok(darkened > 500, `${darkened} pixels darkened`);
    assert.ok(worst < 1e-5, `the ratio is off the darkening by ${worst}`);
});

test("the ambient: the shipped ambient colour against ours as the scene's AmbientColor, times HairParameters.x and the albedo, no light on either side", { skip }, async () =>
{
    const ambient = [ 0.5, 0.35, 0.2 ];
    const c = hairCase(808);
    const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main"), c), ...shippedScene(c, { color: [ 0, 0, 0 ], ambient }) }, { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...await tileLight(c.light.position, [ 0, 0, 0 ], 1, { 14: [ ...ambient, 0 ] }), "pixel:cb4": characterObjectData({ ambient: [ ...ambient, 0 ] }) }, { records: c.records });
    const r = compareKept({ a, b });
    measured.push([ "ambient", 808, { ...r, lit: lit(b) } ]);
    assertMatches(c, r, "ambient");
    assert.ok(lit(b) === r.cases);
});

test("the sun: the shipped stage's own sun against ours of the same direction and colour, through the same response, no other light", { skip }, async () =>
{
    for (const [ seed, light, behind ] of [ [ 909, LIGHTS[0], false ], [ 919, LIGHTS[1], true ] ])
    {
        const c = hairCase(seed, { light, behind });
        const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main"), c), ...shippedScene(c, { color: [ 0, 0, 0 ], sun: direction(light), sunColor: LIGHT_COLOR }) }, { records: c.records });
        const [ b ] = await draw(pipelines.oursTap, oursResources(ours.get("Tap"), c), { records: c.records });
        const r = compareKept({ a, b });
        measured.push([ `sun, ${behind ? "behind" : "in front"}`, seed, { ...r, lit: lit(b) } ]);
        assertMatches(c, r, `sun ${seed}`);
        assert.ok(lit(b) > r.cases * 0.9, `${lit(b)} of ${r.cases} pixels lit`);
    }
});

test("our plain hair and our detailed hair, its strand unturned, give one colour on the same surface: both go through AvatarHairResponse.fxh", { skip }, async () =>
{
    const result = {};
    for (const [ seed, light, behind ] of [ [ 1001, LIGHTS[0], false ], [ 1002, LIGHTS[1], true ] ])
    {
        const ambient = [ 0.2, 0.15, 0.1 ];
        const c = hairCase(seed, { light, behind, ours: { TangentMapParameters: [ 0, 0, 0, 0 ] } });
        const lights = await tileLight(c.light.position, LIGHT_COLOR, 1, { 12: [ ...direction(LIGHTS[1 - LIGHTS.indexOf(light)]), 0 ], 13: [ 0.7, 0.6, 0.5, 0 ], 14: [ ...ambient, 0 ] });
        const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...lights }, { records: c.records });
        const [ d ] = await draw(detailed.pipeline, { ...oursResources(detailed.technique, c), ...lights }, { records: c.records });
        // Our detailed hair's tap does not clip: compare the pixels the plain tap keeps.
        const kept = Float32Array.from(d, (v, i) => (b[i - i % 4] === SENTINEL ? SENTINEL : v));
        const r = compareKept({ a: kept, b });
        // The strand turned by a fifth of a quarter turn in the detailed hair: the comparison sees the strand.
        const [ turned ] = await draw(detailed.pipeline, { ...oursResources(detailed.technique, { ...c, ours: { ...c.ours, TangentMapParameters: [ 0, 0.2, 0, 0 ] } }), ...lights }, { records: c.records });
        const control = compareKept({ a: Float32Array.from(turned, (v, i) => (b[i - i % 4] === SENTINEL ? SENTINEL : v)), b });
        result[seed] = { same: r, turned: control };
        assertMatches(c, r, `seed ${seed}`);
        assert.ok(r.maxAbs <= 1e-5, `largest difference ${r.maxAbs}`);
        assert.ok(control.maxRel > 1e-2 && control.overSpecular > 100, `turned: ${control.maxRel}, ${control.overSpecular}`);
    }
    measured.push([ "plain against detailed", 0, result ]);
});

test("the interior's tints: ours with a sun tint and scale, or a local-light tint and gain, matches ours lit by the sun's or the light's colour times them, and differs from ours untinted", { skip }, async () =>
{
    const c = hairCase(1011);
    const tint = [ 0.8, 0.5, 0.25 ], strength = 1.5;
    const times = LIGHT_COLOR.map((v, i) => v * tint[i] * strength);
    const sun = color => ({ 12: [ ...direction(c.light), 0 ], 13: [ ...color, 0 ] });
    const tap = async (lights, settings) => (await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...lights, "pixel:cb4": characterObjectData(settings) }, { records: c.records }))[0];
    const result = {};
    // The sun alone, the tile light black; then the tile light alone, the sun black.
    const cases = [
        [ "sun", await tap(await tileLight(c.light.position, [ 0, 0, 0 ], 1, sun(LIGHT_COLOR)), { sun: [ ...tint, strength ] }),
            await tap(await tileLight(c.light.position, [ 0, 0, 0 ], 1, sun(times)), {}),
            await tap(await tileLight(c.light.position, [ 0, 0, 0 ], 1, sun(LIGHT_COLOR)), {}) ],
        [ "local light", await tap(await tileLight(c.light.position, LIGHT_COLOR, 1), { localLights: [ ...tint, strength ] }),
            await tap(await tileLight(c.light.position, times, 1), {}),
            await tap(await tileLight(c.light.position, LIGHT_COLOR, 1), {}) ]
    ];
    for (const [ name, tinted, multiplied, untinted ] of cases)
    {
        const r = compareKept({ a: multiplied, b: tinted });
        const control = compareKept({ a: untinted, b: tinted });
        result[name] = { same: r, untinted: control, lit: lit(tinted) };
        assertMatches(c, r, name);
        assert.ok(lit(tinted) > r.cases * 0.5, `${name}: ${lit(tinted)} of ${r.cases} pixels lit`);
        assert.ok(control.overSpecular > 100, `${name} untinted: ${control.overSpecular}`);
    }
    measured.push([ "tints", 1011, result ]);
});

test("the incoming sRGB decode keeps each light's strength: ours in sRGB matches ours in linear lit by max * pow( colour / max, 2.2 ), for the sun and a local light; white is unchanged", { skip }, async () =>
{
    const c = hairCase(1012);
    const decode = color => { const m = Math.max(...color); return color.map(v => m * Math.pow(v / m, 2.2)); };
    const sun = color => ({ 12: [ ...direction(c.light), 0 ], 13: [ ...color, 0 ] });
    const tap = async (lights, settings) => (await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...lights, "pixel:cb4": characterObjectData(settings) }, { records: c.records }))[0];
    const srgb = { incoming: [ 1, 2.2, 0, 0 ] };
    const result = {};
    for (const [ name, color ] of [ [ "coloured", LIGHT_COLOR ], [ "white", [ 1.5, 1.5, 1.5 ] ] ])
    {
        const r = {
            sun: compareKept({ a: await tap(await tileLight(c.light.position, [ 0, 0, 0 ], 1, sun(decode(color))), {}), b: await tap(await tileLight(c.light.position, [ 0, 0, 0 ], 1, sun(color)), srgb) }),
            local: compareKept({ a: await tap(await tileLight(c.light.position, decode(color), 1), {}), b: await tap(await tileLight(c.light.position, color, 1), srgb) })
        };
        result[name] = r;
        assertMatches(c, r.sun, name + " sun");
        assertMatches(c, r.local, name + " local light");
    }
    // White decodes to itself: sRGB and linear give the same pixels, to the GPU's pow( 1, y ), within a float step.
    const white = [ 1.5, 1.5, 1.5 ];
    const same = compareKept({ a: await tap(await tileLight(c.light.position, white, 1), {}), b: await tap(await tileLight(c.light.position, white, 1), srgb) });
    assert.ok(same.maxAbs <= 1e-6, `white unchanged: largest difference ${same.maxAbs}`);
    measured.push([ "sRGB decode", 1012, result ]);
});

test("the settings switched off render as before them: no decode, tint or gain, the sun scaled by CharacterSpaceSceneData.z", { skip }, async () =>
{
    const c = hairCase(1013);
    const sun = { 12: [ ...direction(c.light), 0 ], 13: [ ...LIGHT_COLOR, 0 ] };
    const tap = async settings => (await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...await tileLight(c.light.position, LIGHT_COLOR, 1, sun), "pixel:cb4": characterObjectData(settings) }, { records: c.records }))[0];
    const plain = await tap({});
    const changed = { incoming: [ 1, 2.2, 0, 0 ], sun: [ 0.5, 0.25, 1, 0 ], localLights: [ 0.25, 1, 0.5, 3 ] };
    const off = compareKept({ a: plain, b: await tap({ ...changed, debug: [ 0, 0, 0, 0 ] }) });
    const on = compareKept({ a: plain, b: await tap(changed) });
    measured.push([ "settings off", 1013, { off, on } ]);
    assert.equal(off.maxAbs, 0, "off: as the defaults, whatever the settings hold; the sun at CharacterSpaceSceneData.z 1");
    assert.ok(on.overSpecular > 100, "on: the settings change the pixels");
});

test("the interior's ambient: as it comes in linear, decoded with a plain pow in sRGB, and pow 2.2 with the settings off, as before them", { skip }, async () =>
{
    const c = hairCase(1014);
    const authored = [ 0.6, 0.45, 0.3 ], decoded = authored.map(v => Math.pow(v, 2.2));
    const tap = async settings => (await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), ...await tileLight(c.light.position, [ 0, 0, 0 ], 1), "pixel:cb4": characterObjectData(settings) }, { records: c.records }))[0];
    const linear = await tap({ ambient: [ ...decoded, 0 ] });
    const srgb = compareKept({ a: linear, b: await tap({ ambient: [ ...authored, 0 ], incoming: [ 1, 2.2, 0, 0 ] }) });
    const off = compareKept({ a: linear, b: await tap({ ambient: [ ...authored, 0 ], debug: [ 0, 0, 0, 0 ] }) });
    const asItComes = compareKept({ a: linear, b: await tap({ ambient: [ ...authored, 0 ] }) });
    measured.push([ "ambient decode", 1014, { srgb, off, asItComes } ]);
    assertMatches(c, srgb, "sRGB");
    assertMatches(c, off, "settings off");
    assert.ok(asItComes.overSpecular > 100, "linear takes the ambient as it comes");
});

test("the decode matters: the shipped stage fed the stored maps or the stored constants differs from ours", { skip }, async () =>
{
    const c = hairCase(101);
    const storedMaps = { ...c.maps, SpecularMapDecoded: c.maps.SpecularMapStored, DiffuseMapDecoded: c.maps.DiffuseMapStored };
    const maps = compareKept(await drawTile({ ...c, maps: storedMaps }));
    const constants = compareKept(await drawTile({ ...c, material: c.stored }));
    measured.push([ "shipped fed the stored maps", 101, maps ], [ "shipped fed the stored constants", 101, constants ]);
    for (const [ name, r ] of [ [ "maps", maps ], [ "constants", constants ] ])
    {
        assert.equal(r.nonFinite, 0, name);
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}, ${r.overSpecular}`);
    }
});

// ---------------------------------------------------------------- what Main writes
/**
 * The sRGB encode, in double precision.
 *
 * @param {number} c A linear value.
 * @returns {number} The encoded value.
 */
const srgb = c => (c < 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

test("what Main writes: the colour fogged by the eye distance, raised to gamma 1 and encoded as sRGB, alpha 1 and a velocity; the ambient occlusion scales the whole colour", { skip }, async () =>
{
    const c = hairCase(1010);
    const fog = [ 0.2, 0.3, 0.4, 5000 ];
    const lights = await tileLight(c.light.position, LIGHT_COLOR, 1, { 15: fog });
    const occlusion = texture("rgba32float", 1, 1, new Float32Array([ 0.5, 0.5, 0.5, 0.5 ]), 16);
    const bound = (pass, SSAOMap) => ({ ...oursResources(ours.get(pass), c), ...lights, ...(SSAOMap ? { SSAOMap } : {}) });
    const [ open ] = await draw(pipelines.oursTap, bound("Tap"), { records: c.records });
    const [ tap ] = await draw(pipelines.oursTap, bound("Tap", occlusion), { records: c.records });
    const main = await draw(pipelines.oursMain, bound("Main", occlusion), { records: c.records });
    const result = { kept: 0, worst: 0, alpha1: 0, velocity: 0, occlusion: 0 };
    for (let p = 0; p < W * H; p++)
    {
        if (main[0][p * 4] === SENTINEL) continue;
        result.kept++;
        const distance = c.records[p * 32 + 23];
        const factor = Math.exp(-0.00001 * fog[3] * distance);
        for (let k = 0; k < 3; k++)
        {
            const expected = srgb(fog[k] + factor * (tap[p * 4 + k] - fog[k]));
            result.worst = Math.max(result.worst, Math.abs(main[0][p * 4 + k] - expected) / Math.max(1e-3, expected));
            result.occlusion = Math.max(result.occlusion, Math.abs(tap[p * 4 + k] - 0.5 * open[p * 4 + k]));
        }
        if (main[0][p * 4 + 3] === 1) result.alpha1++;
        if (main[1][p * 4] !== SENTINEL) result.velocity++;
    }
    measured.push([ "outputs", 1010, result ]);
    assert.equal(result.kept, keptBy(c));
    assert.ok(result.worst < 1e-5, `the outputs are off by ${result.worst}`);
    assert.ok(result.occlusion < 1e-7, `the occlusion is off by ${result.occlusion}`);
    assert.equal(result.alpha1, result.kept);
    assert.equal(result.velocity, result.kept);
    assert.equal(pipelines.oursMain.targets, 2);
});

// ---------------------------------------------------------------- coverage
test("coverage: Main and Depth keep the shipped Main's pixels, DiffuseMap.a 0.5 and above; Shadow keeps the shipped Shadow's at every cut-mask influence", { skip }, async () =>
{
    const c = hairCase(1111);
    const covered = target => Array.from({ length: W * H }, (_, p) => target[p * 4] !== SENTINEL);
    const count = mask => mask.filter(Boolean).length;
    const result = {};
    const [ s ] = await draw(pipelines.shippedMain, { ...shippedResources(shipped.get("Main"), c), ...shippedScene(c) }, { records: c.records });
    const [ o ] = await draw(pipelines.oursMain, { ...oursResources(ours.get("Main"), c), ...await tileLight(c.light.position, LIGHT_COLOR, 1) }, { records: c.records });
    const [ d ] = await draw(pipelines.oursDepth, oursResources(ours.get("Depth"), c), { records: c.records });
    assert.deepEqual(covered(o), covered(s), "Main");
    assert.deepEqual(covered(d), covered(s), "Depth");
    result.Main = count(covered(s));
    assert.equal(result.Main, keptBy(c));

    for (const CutMaskInfluence of [ 0, 0.35, 0.7, 1, 1.4 ])
    {
        const material = { CutMaskInfluence: [ CutMaskInfluence ] };
        const shadowBound = { "pixel:cb0": uniformBuffer(localConstants(shipped.get("Shadow"), shipped.get("Shadow").pixel, material)), cb2: uniformBuffer(registers(15, { 14: [ 0, 0, 1, 10 ] })), t0: c.maps.CutMaskMap };
        const [ shippedShadow ] = await draw(pipelines.shippedShadow, shadowBound, { records: c.records });
        const [ oursShadow ] = await draw(pipelines.oursShadow, oursResources(ours.get("Shadow"), { ...c, ours: material }), { records: c.records });
        const name = `Shadow, CutMaskInfluence ${CutMaskInfluence}`;
        assert.deepEqual(covered(oursShadow), covered(shippedShadow), name);
        result[name] = count(covered(shippedShadow));
    }
    measured.push([ "coverage", 1111, result ]);
    // Below an influence of 0.5 the alpha cannot fall under 0.5; at 1 and above it is the cut mask's.
    assert.equal(result["Shadow, CutMaskInfluence 0"], W * H);
    assert.equal(result["Shadow, CutMaskInfluence 0.35"], W * H);
    const partial = result["Shadow, CutMaskInfluence 0.7"], whole = result["Shadow, CutMaskInfluence 1"];
    assert.ok(partial < W * H - 300 && whole < partial - 300 && whole > 1000, `0.7: ${partial}, 1: ${whole}`);
    assert.equal(result["Shadow, CutMaskInfluence 1.4"], whole);
});

test("Depth writes Main's shading normal, n * 0.5 + 0.5 and alpha 1, as computed here from the records and the normal map", { skip }, async () =>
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
    assert.equal(compared, keptBy(c));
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
    const lastJoints = Object.fromEntries(Object.entries(scene.joints).map(([ r, v ]) => [ 240 + +r, v ]));
    const oursObject = registers(475, { ...scene.joints, ...Object.fromEntries(scene.world.map((r, i) => [ 231 + i, r ])), ...lastJoints, ...Object.fromEntries(scene.world.map((r, i) => [ 471 + i, r ])) });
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
    // CutMaskInfluence 1: the alpha is the cut mask's, discarded below 0.5.
    const cutMask = corner => { const data = new Float32Array(W * H * 4).fill(1 - corner); data.set([ corner, 0, 0, 1 ], 0); return texture("rgba32float", W, H, data, 16); };
    const material = { CutMaskInfluence: [ 1 ] };
    const covered = target => Array.from(target).map((v, i) => i % 4 === 0 && v !== SENTINEL);
    const result = {};
    for (const corner of [ 1, 0 ])
    {
        const map = cutMask(corner);
        const [ s ] = await draw(shippedShadow, { ...shippedBound, "pixel:cb0": uniformBuffer(localConstants(shipped.get("Shadow"), shipped.get("Shadow").pixel, material)), cb2: uniformBuffer(registers(15, { 14: [ 0, 0, 1, 10 ] })), t0: map }, geometry);
        const [ o ] = await draw(oursShadow, { ...oursBound, "pixel:cb0": uniformBuffer(localConstants(ours.get("Shadow"), ours.get("Shadow").pixel, material)), CutMaskMap: map }, geometry);
        result[`corner ${corner}`] = [ covered(s).filter(Boolean).length, covered(o).filter(Boolean).length ];
        assert.deepEqual(covered(o), covered(s), `corner ${corner}`);
    }
    measured.push([ "cut mask at the corner", 0, result ]);
    // The corner texel 1 and the rest 0: nothing is cut, though the mask is 0 nearly everywhere.
    assert.ok(result["corner 1"][0] > 200, `${result["corner 1"][0]} pixels kept`);
    // The corner texel 0 and the rest 1: everything is cut, though the mask is 1 nearly everywhere.
    assert.equal(result["corner 0"][0], 0);
});

// ---------------------------------------------------------------- negative controls
test("negative controls: our translucency, first shift, diffuse bias, cull direction or constants left undecoded changed, or our light in the opaque list alone, differ from the shipped stage", { skip }, async () =>
{
    const front = hairCase(101);
    const behind = hairCase(202, { light: LIGHTS[1], behind: true });
    assertMatches(front, compareKept(await drawTile(front)), "front");
    const changed = async (c, overrides) => compareKept(await drawTile({ ...c, ours: decoded({ ...c.stored, ...overrides }, ourSrgb.constants) }));
    const controls = {
        translucency: await changed(behind, { HairParameters: [ 0.6, 1, 0.2, 0 ] }),
        shift: await changed(front, { HairSpecularFactors1: [ 0.2, 0.9, 40, 3 ] }),
        diffuseBias: await changed(front, { HairDiffuseBias: [ 0.3 ] }),
        mirrored: compareKept(await drawTile({ ...front, oursCull: -1 })),
        undecoded: compareKept(await drawTile({ ...front, ours: front.stored })),
        opaqueList: compareKept(await drawTile(front, 0))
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
