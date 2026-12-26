// The six V5 space _dxt5n entries (custom/interior/eyeshader_dxt5n.fx, glassshader_dxt5n.fx, portraitbasic_dxt5n.fx,
// skinnedavatarbrdfsinglepassskin_single_dxt5n.fx, skinnedavatarbrdfsinglepassskin_double_dxt5n.fx and
// skinnedavatarhair_dxt5n.fx) against the shipped _dxt5n containers under
// res:/graphics/effect.dx11/managed/interior/avatar/, translated to WGSL by the format reader, on Dawn through
// support/skinSpaceDawn.js.
//
// Each entry is its base effect with AVATAR_NORMAL_DXT5N (AvatarMaterial.fxh): the normal's x and y from NormalMap's
// alpha and green, and for the two-material skin the second material's weight from its red. So each is checked twice:
// - Against its shipped _dxt5n container, lit by one light, the colour before the output, tapped as the base effect's
//   own test taps it (interior-avatar-eye-, -glass-, -portrait-, -plainhair-space-shipped.test.js,
//   interior-skin-single- and -double-space-shipped.test.js): the eye, the glass's lit pass, the portrait and the two
//   skins with the shipped stage's one interior light (attenuation, spot and spot shadow exactly 1, no ambient)
//   against our sun of the same direction and colour; the plain hair with that interior light against our local light
//   in the transparent tile list, its colour times our falloff. Both sides read the swizzled normal map: the base
//   test's map with red and alpha exchanged, so its x is in alpha and its alpha, the skin's weight, in red.
// - Ours _dxt5n on the swizzled map against ours base on the original, bit for bit: the define changes only the fetch.
// - The plain hair: the decode its base test feeds (DiffuseMap and SpecularMap through sRGB views, its three colour
//   constants raised to 2.2) is fed to both sides alike, so the shipped side is not given stored values.
// - Negative controls: ours _dxt5n on the original map differs from the shipped stage on the swizzled one; for the
//   two-material skin, the weight moved out of red changes both sides alike.
// - Not compared here: ambient, environment, SH, fog, outputs, coverage of Depth and Shadow and the vertex stages; the
//   _dxt5n defines change none of them, and the base effects' tests cover them.
//
// Game files are never committed: the shipped containers are read through tools-core's service and the file skips
// when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { getDevice, releaseDevice } from "./support/dawn.js";
import {
    W, H, SENTINEL, LIGHTS, direction, hash, texture, skinMaps, makeRecords, setup, compileOurs,
    draw, pipeline, uniformBuffer, registers, shippedResources, oursResources, recordOursVS
} from "./support/skinSpaceDawn.js";
import { makeMaps as doubleMaps, MATERIAL as DOUBLE_MATERIAL, SHIPPED_TEXTURES as DOUBLE_TEXTURES } from "./support/skinDoubleSpaceDawn.js";
import { clientResources } from "../support/clientResources.js";

after(releaseDevice);

const SHIPPED_ROOT = "res:/graphics/effect.dx11/managed/interior/avatar/";
const { skip } = await clientResources();
const measured = [];

// ---------------------------------------------------------------- the normal maps
/**
 * A W by H rgba32float map from a texel function, as given or with red and alpha exchanged.
 *
 * @param {(x: number, y: number, p: number) => number[]} fill The texel at a pixel.
 * @param {boolean} swizzle Whether to exchange red and alpha.
 * @returns {GPUTextureView} The view.
 */
function normalMap(fill, swizzle)
{
    const data = new Float32Array(W * H * 4);
    for (let p = 0; p < W * H; p++)
    {
        const t = fill(p % W, Math.floor(p / W), p);
        data.set(swizzle ? [ t[3], t[1], t[2], t[0] ] : t, p * 4);
    }
    return texture("rgba32float", W, H, data, 16);
}

/**
 * A W by H rgba32float map from a texel function.
 *
 * @param {(x: number, y: number, p: number) => number[]} fill The texel at a pixel.
 * @returns {GPUTextureView} The view.
 */
const rgba = fill => normalMap(fill, false);

/**
 * The eye's, glass's and portrait's normal texel: random, every 37th (0.99, 0.99), alpha 1.
 *
 * @param {number} seed The hash seed.
 * @returns {(x: number, y: number, p: number) => number[]} The texel function.
 */
const plainNormal = seed => (x, y, p) => (p % 37 === 0 ? [ 0.99, 0.99, 0, 1 ] : [ 0.1 + 0.8 * hash(x, y, seed + 4), 0.1 + 0.8 * hash(x, y, seed + 5), 0, 1 ]);

/**
 * The skins' normal texel, as skinMaps makes it: random, every 37th (1, 1), alpha as given.
 *
 * @param {number} seed The hash seed.
 * @param {(x: number, y: number) => number} alpha The alpha at a pixel.
 * @returns {(x: number, y: number, p: number) => number[]} The texel function.
 */
const skinNormal = (seed, alpha) => (x, y, p) => (p % 37 === 0 ? [ 1, 1, 0, alpha(x, y) ] : [ 0.1 + 0.8 * hash(x, y, seed + 4), 0.1 + 0.8 * hash(x, y, seed + 5), 0, alpha(x, y) ]);

// The two-material skin's mask, as skinDoubleSpaceDawn.js makes it: at the weights where it switches and between.
const WEIGHTS = [ 0, 0.2, 0.45, 0.5, 0.55, 0.8, 0.85, 0.9, 1 ];
const doubleWeight = seed => (x, y) => (hash(x, y, seed + 1) < 0.5 ? WEIGHTS[Math.floor(hash(x, y, seed + 2) * WEIGHTS.length)] : hash(x, y, seed + 3));

// ---------------------------------------------------------------- the taps
/**
 * A tap that writes the sum the shipped stage saturates, before its power of 1 / 2.2.
 *
 * @param {RegExp} sumPattern The saturated sum, its first group the sum.
 * @returns {(pixel: string) => string} The tap.
 */
function tapSum(sumPattern)
{
    return pixel =>
    {
        const sum = [ ...pixel.matchAll(sumPattern) ];
        assert.equal(sum.length, 1, "the saturated sum");
        const write = [ ...pixel.matchAll(/let swizzleWrite0 = exp2\([^;]*\);/gu) ];
        assert.equal(write.length, 1, "the colour write");
        return pixel.replace(write[0][0], `let swizzleWrite0 = ${sum[0][1]};`);
    };
}

const SATURATED_SUM = /let value\d+: vec3<f32> = clamp\((.*), vec3<f32>\(0\.0\), vec3<f32>\(1\.0\)\);/gu;
const PORTRAIT_SUM = /clamp\((vec3<f32>\(value\d+, value\d+, value\d+\)), vec3<f32>\(0\.0\), vec3<f32>\(1\.0\)\);/gu;

/**
 * The skins' tap: the sum that adds SkinGlowColor to the lights, before the filmic curve.
 *
 * @param {number} register SkinGlowColor's cb0 register.
 * @returns {(pixel: string) => string} The tap.
 */
function tapGlow(register)
{
    return pixel =>
    {
        const glow = [ ...pixel.matchAll(new RegExp(`let (value\\d+): vec3<f32> = \\(\\(vec3<f32>\\(cb0\\[${register}\\]\\.x, cb0\\[${register}\\]\\.y, cb0\\[${register}\\]\\.z\\)`, "gu")) ];
        assert.equal(glow.length, 1, "the glow sum");
        const write = [ ...pixel.matchAll(/let swizzleWrite0 = exp2\([^;]*\);/gu) ];
        assert.equal(write.length, 1, "the colour write");
        return pixel.replace(write[0][0], `let swizzleWrite0 = ${glow[0][1]};`);
    };
}

/**
 * The plain hair's tap: the colour write without its saturate; alpha and discard as they are.
 *
 * @param {string} pixel The translated stage.
 * @returns {string} The tapped stage.
 */
function tapHair(pixel)
{
    const write = [ ...pixel.matchAll(/let swizzleWrite0 = clamp\((.*), vec3<f32>\(0\.0\), vec3<f32>\(1\.0\)\);/gu) ];
    assert.equal(write.length, 1, "the saturated colour write");
    return pixel.replace(write[0][0], `let swizzleWrite0 = ${write[0][1]};`);
}

/**
 * A tap effect: an entry, plus a technique Tap.
 *
 * @param {string} entry The entry's file.
 * @param {string} body The tap's pixel stage, AvatarTapPS.
 * @param {string} vertex The tap's vertex stage.
 * @returns {string} The effect.
 */
const tapEffect = (entry, body, vertex) => `
#include "${entry}"

${body}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 ${vertex}();
        PixelShader = compile ps_5_0 AvatarTapPS();
    }
}
`;

const EYE_TAP = `float4 AvatarTapPS( SkinVSOutput input ) : SV_Target0
{
    EyeShaderSurface surface = GetEyeShaderSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( GetEyeShaderSpaceColor( surface, input.worldPosition, input.position.xy ), 1.0 );
}`;

const GLASS_TAP = `float4 AvatarTapPS( SkinVSOutput input ) : SV_Target0
{
    float2 normalMap = GetAvatarNormalMapXY( NormalMap.Sample( GlowMapSampler, input.texCoord.xy ) );
    GlassShaderSurface surface = GetGlassShaderSurface( input.texCoord, normalMap, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float3 reflection = GlassReflectionCube.SampleLevel( ClothingReflectionCubeSampler, surface.reflectionDirection, surface.reflectionMip ).rgb;
    return float4( GetGlassShaderSpaceColor( surface, reflection, input.worldPosition, input.position.xy ), GetGlassShaderAlpha( surface.diffuseMap ) );
}`;

const PORTRAIT_TAP = `float4 AvatarTapPS( SkinVSOutput input ) : SV_Target0
{
    PortraitBasicSurface surface = GetPortraitBasicSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( GetPortraitBasicSpaceColor( surface, input.worldPosition, input.position.xy ), 1.0 );
}`;

const SINGLE_TAP = `float4 AvatarTapPS( SkinVSOutput input ) : SV_Target0
{
    SkinSingleSurface surface = GetSkinSingleSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( GetSkinSingleSpaceDiffuse( surface, input.worldPosition, input.position.xy ) + GetSkinSingleSpaceSpecular( surface, input.worldPosition, input.position.xy ), 1.0 );
}`;

const DOUBLE_TAP = `float4 AvatarTapPS( SkinVSOutput input ) : SV_Target0
{
    SkinDoubleSurface surface = GetSkinDoubleSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( GetSkinDoubleSpaceDiffuse( surface, input.worldPosition, input.position.xy ) + GetSkinDoubleSpaceSpecular( surface, input.worldPosition, input.position.xy ), 1.0 );
}`;

const HAIR_TAP = `float4 AvatarTapPS( AvatarHairVSOutput input ) : SV_Target0
{
    float2 normalMap = GetAvatarNormalMapXY( NormalMap.Sample( GlowMapSampler, input.texCoord.xy ) );
    float alpha;
    AvatarHairSurface surface = GetAvatarHairPlainSurface( input.texCoord.xy, normalMap, input.normal, input.tangent, input.binormal, input.eyeOffset.xyz, CharacterSpaceSceneData.x, alpha );
    float3 color = GetAvatarHairPlainSpaceColor( surface, input.worldPosition, input.objectPosition, input.position.xy );
    ClipAvatarHairPlain( alpha );
    return float4( color, alpha );
}`;

// ---------------------------------------------------------------- the maps of each effect
/**
 * A cube of random texels, each mip from size down to 1.
 *
 * @param {number} seed The hash seed.
 * @param {number} size The face size.
 * @param {boolean} mips Whether it has the full mip chain.
 * @returns {GPUTextureView} The view.
 */
function cube(seed, size, mips)
{
    const levels = [];
    for (let s = size, level = 0; s >= 1 && (mips || level === 0); s >>= 1, level++)
    {
        const data = new Float32Array(s * s * 6 * 4);
        for (let i = 0; i < s * s * 6; i++) data.set([ 0.05 + 0.95 * hash(i, level, seed + 32), 0.05 + 0.95 * hash(i, level, seed + 33), 0.05 + 0.95 * hash(i, level, seed + 34), 1 ], i * 4);
        levels.push(data);
    }
    return texture("rgba32float", size, size, levels, 16, { layers: 6, dimension: "cube" });
}

/**
 * An 8-bit map through an sRGB view, from a texel function.
 *
 * @param {(x: number, y: number) => number[]} fill The stored texel.
 * @returns {GPUTextureView} The view.
 */
function srgbMap(fill)
{
    const data = new Uint8Array(W * H * 4);
    for (let p = 0; p < W * H; p++) data.set(fill(p % W, Math.floor(p / W)).map(v => Math.round(255 * v)), p * 4);
    return texture("rgba8unorm-srgb", W, H, data, 4);
}

/**
 * The eye's maps, as its base test makes them.
 *
 * @param {number} seed The hash seed.
 * @param {boolean} swizzle Whether NormalMap is swizzled.
 * @returns {Object<string, GPUTextureView>} The maps.
 */
function eyeMaps(seed, swizzle)
{
    const r = (x, y, k) => hash(x, y, seed + k);
    return {
        NormalMap: normalMap(plainNormal(seed), swizzle),
        SpecularMap: rgba((x, y) => [ r(x, y, 21), r(x, y, 22), r(x, y, 23), 0.05 + 0.9 * r(x, y, 24) ]),
        DiffuseMap: rgba((x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), r(x, y, 28) ]),
        EyeReflectionCube: cube(seed, 8, false)
    };
}

/**
 * The glass's maps, as its base test makes them.
 *
 * @param {number} seed The hash seed.
 * @param {boolean} swizzle Whether NormalMap is swizzled.
 * @returns {Object<string, GPUTextureView>} The maps.
 */
function glassMaps(seed, swizzle)
{
    const r = (x, y, k) => hash(x, y, seed + k);
    return {
        GlowMap: rgba((x, y) => [ r(x, y, 1), r(x, y, 2), r(x, y, 3), 1 ]),
        NormalMap: normalMap(plainNormal(seed), swizzle),
        SpecularMap: rgba((x, y) => [ 0.05 + 0.95 * r(x, y, 21), 0.05 + 0.95 * r(x, y, 22), 0.05 + 0.95 * r(x, y, 23), 0.05 + 0.9 * r(x, y, 24) ]),
        DiffuseMap: rgba((x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), r(x, y, 28) ]),
        CutMaskMap: rgba((x, y) => [ r(x, y, 29), 0, 0, 1 ]),
        GlassReflectionCube: cube(seed, 8, true)
    };
}

/**
 * The portrait's maps, as its base test makes them.
 *
 * @param {number} seed The hash seed.
 * @param {boolean} swizzle Whether NormalMap is swizzled.
 * @returns {Object<string, GPUTextureView>} The maps.
 */
function portraitMaps(seed, swizzle)
{
    const r = (x, y, k) => hash(x, y, seed + k);
    return {
        NormalMap: normalMap(plainNormal(seed), swizzle),
        SpecularMap: rgba((x, y) => [ r(x, y, 21), r(x, y, 22), r(x, y, 23), 0.05 + 0.9 * r(x, y, 24) ]),
        DiffuseMap: rgba((x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), r(x, y, 28) ])
    };
}

/**
 * The single skin's maps, as its base test makes them: the skins' maps with NormalMap's alpha 1, and BeckmannLookup.
 *
 * @param {number} seed The hash seed.
 * @param {boolean} swizzle Whether NormalMap is swizzled.
 * @returns {Object<string, GPUTextureView>} The maps.
 */
function singleMaps(seed, swizzle)
{
    const { maps } = skinMaps(seed, { specular: true, normalAlpha: () => 1 });
    const beckmann = new Float32Array(32 * 32 * 4);
    for (let i = 0; i < 32 * 32; i++) beckmann.set([ 0.6 * hash(i, 0, seed + 30), hash(i, 1, seed + 31), 0, 1 ], i * 4);
    maps.BeckmannLookup = texture("rgba32float", 32, 32, beckmann, 16);
    maps.NormalMap = normalMap(skinNormal(seed, () => 1), swizzle);
    return maps;
}

/**
 * The two-material skin's maps, as its base test makes them, the mask in NormalMap's alpha, or in its red swizzled.
 *
 * @param {number} seed The hash seed.
 * @param {boolean} swizzle Whether NormalMap is swizzled.
 * @param {(x: number, y: number) => number} [weight] The mask; the base test's by default.
 * @returns {Object<string, GPUTextureView>} The maps.
 */
function twoMaterialMaps(seed, swizzle, weight = doubleWeight(seed))
{
    const { maps } = doubleMaps(seed, { specular: true });
    maps.NormalMap = normalMap(skinNormal(seed, weight), swizzle);
    return maps;
}

/**
 * The plain hair's maps, as its base test makes them: DiffuseMap and SpecularMap 8-bit through sRGB views, the same on
 * both sides, DiffuseMap's alpha half above 0.5 and half below.
 *
 * @param {number} seed The hash seed.
 * @param {boolean} swizzle Whether NormalMap is swizzled.
 * @returns {Object<string, GPUTextureView>} The maps.
 */
function hairMaps(seed, swizzle)
{
    const r = (x, y, k) => hash(x, y, seed + k);
    const alphaOf = (x, y) => (r(x, y, 30) < 0.5 ? 0.52 + 0.48 * r(x, y, 31) : 0.02 + 0.46 * r(x, y, 31));
    return {
        NormalMap: normalMap((x, y) => [ 0.1 + 0.8 * r(x, y, 4), 0.1 + 0.8 * r(x, y, 5), 0, r(x, y, 6) ], swizzle),
        TangentMap: rgba((x, y) => [ r(x, y, 7), 0, 0, 1 ]),
        CutMaskMap: rgba((x, y) => [ r(x, y, 29), 0, 0, 1 ]),
        DiffuseMap: srgbMap((x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), alphaOf(x, y) ]),
        SpecularMap: srgbMap((x, y) => [ 0.05 + 0.95 * r(x, y, 21), 0.05 + 0.95 * r(x, y, 22), 0.05 + 0.95 * r(x, y, 23), 0.05 + 0.9 * r(x, y, 24) ])
    };
}

// ---------------------------------------------------------------- records
/**
 * The records moved 0.45 of a texel toward +u and +v, as the eye's test moves them, so its parallax reads a
 * neighbouring DiffuseMap texel at some pixels.
 *
 * @param {Float32Array} records The records.
 * @returns {Float32Array} The moved records.
 */
function offsetRecords(records)
{
    const moved = records.slice();
    for (let p = 0; p < W * H; p++)
    {
        moved[p * 32 + 4] += 0.45 / W;
        moved[p * 32 + 5] += 0.45 / H;
    }
    return moved;
}

/**
 * Records with an object-space position within 0.2 of the head's centre, ( 0, 1.6, 0 ), as the hair's tests make them.
 *
 * @param {number} seed The seed.
 * @param {number[]} toward The direction normals lean to.
 * @returns {Float32Array} The records.
 */
function hairRecords(seed, toward)
{
    const records = makeRecords(seed, toward);
    const head = [ 0, 1.6, 0 ];
    for (let p = 0; p < W * H; p++)
    {
        const x = p % W, y = Math.floor(p / W);
        const dir = [ hash(x, y, seed + 40) * 2 - 1, hash(x, y, seed + 41) * 2 - 1, hash(x, y, seed + 42) * 2 - 1 ];
        const length = Math.hypot(dir[0], dir[1], dir[2]);
        const radius = 0.2 * hash(x, y, seed + 43);
        records[p * 32 + 11] = Math.fround(head[0] + dir[0] / length * radius);
        records[p * 32 + 15] = Math.fround(head[1] + dir[1] / length * radius);
        records[p * 32 + 19] = Math.fround(head[2] + dir[2] / length * radius);
    }
    return records;
}

// ---------------------------------------------------------------- the plain hair's light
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
 * The plain hair's shipped light: one interior light at the case's light, its colour ours times our falloff, radius
 * 1e6, falloff 64, cone cosines 3 and 2; the two cube-shadow casters 1000 units away; no sun or ambient.
 *
 * @param {object} c The case.
 * @returns {object} cb2 and cb4.
 */
function hairShippedLight(c)
{
    const lights = new Float32Array(79 * 4);
    new Int32Array(lights.buffer)[0] = 1;
    lights.set([ ...c.light.position, 1e6, ...LIGHT_COLOR.map(v => v * falloff(c.light.distance, RADIUS)), 64, 0, 0, 3, 2 ], 4);
    lights.set([ 1000, 0, 0, 1, 0, 1000, 0, 1 ], 61 * 4);
    return {
        cb2: uniformBuffer(registers(15, { 4: [ 0, 0, 0, 0 ], 6: [ 0, 0, 1, 0 ], 7: [ 0, 0, 0, 0 ], 9: [ 0, 0, 0, c.cull ], 14: [ 0, 0, 1, 1 ] })),
        cb4: uniformBuffer(lights)
    };
}

/**
 * The plain hair's light on our side: the sun of colour 0 and one local light in every tile's transparent list.
 *
 * @param {object} c The case.
 * @returns {Promise<object>} cb2, LightBuffer and LightIndexBuffer.
 */
async function hairOursLight(c)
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
    for (let t = 0; t < tileCount; t++) index[t * 3 + 1] = HEADS;
    return {
        "pixel:cb2": uniformBuffer(registers(118, { 12: [ 0, 0, 1, 0 ], 13: [ 0, 0, 0, 0 ], 14: [ 0, 0, 0, 0 ], 15: [ 0, 0, 0, 0 ], 17: [ W, H, 1, 0 ], 21: [ 0, 0, 1, 1 ] })),
        LightBuffer: storage(lightData),
        LightIndexBuffer: storage(index)
    };
}

/**
 * A colour constant as Carbon uploads an sRGB one: rgb raised to 2.2, w kept.
 *
 * @param {number[]} v The stored value.
 * @returns {number[]} The uploaded value.
 */
const gammaToLinear = v => [ Math.fround(v[0]) ** 2.2, Math.fround(v[1]) ** 2.2, Math.fround(v[2]) ** 2.2, v[3] ];

// ---------------------------------------------------------------- the six effects
/**
 * One _dxt5n effect: its entry, its base, the shipped container, the tap, the material, the shipped textures, the maps
 * and the records; whether it is lit by the tile light (the plain hair) or the sun.
 *
 * @typedef {object} Dxt5nEffect
 * @property {string} name The base effect.
 * @property {string} body The tap's pixel stage.
 * @property {string} vertex The tap's vertex stage.
 * @property {(pixel: string) => string} tapShipped The shipped tap.
 * @property {string} lit The shipped pass compared.
 * @property {Object<string, number[]>} material The material, on both sides.
 * @property {string[]} shippedTextures The shipped lit stage's textures, t0 on.
 * @property {(seed: number, swizzle: boolean) => Object<string, GPUTextureView>} maps The maps.
 * @property {(seed: number, toward: number[]) => Float32Array} records The records.
 * @property {boolean} [tile] Whether the light is the plain hair's.
 */

/** @type {Dxt5nEffect[]} */
const EFFECTS = [
    {
        name: "eyeshader", body: EYE_TAP, vertex: "EyeShaderVS", tapShipped: tapSum(SATURATED_SUM), lit: "Main",
        material: { MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 1 ], EyeOptions: [ 0.5, 1, 1.1347, 2.0662 ], EyeOptions2: [ 60, 20, 3.6074, 0 ] },
        shippedTextures: [ "NormalMap", "SpecularMap", "DiffuseMap", "one", "one", "one", "one", "noise", "EyeReflectionCube" ],
        maps: eyeMaps, records: (seed, toward) => offsetRecords(makeRecords(seed, toward))
    },
    {
        name: "glassshader", body: GLASS_TAP, vertex: "GlassShaderVS", tapShipped: tapSum(SATURATED_SUM), lit: "Main/1",
        material: {
            MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 1 ], MaterialCutoutColor: [ 0.6, 0.3, 0.2, 1.6 ], MaterialCubeReflection: [ 0.7, 2.5, 1.3, 0 ],
            MaterialCubeReflectionControl: [ 0.6, 0.5, 3, 0 ], MaterialCubeReflectionColor: [ 0.9, 0.7, 0.5, 1 ], GlassOptions: [ 0.5, 0.8, 1.2, 60 ],
            GlassOptions2: [ 0.6, 3, 0.8, 0 ], GlowColor: [ 0.7, 0.4, 0.2, 1 ], GlassTransparencyColor: [ 0.8, 0.9, 0.6, 1 ], GlassTransparencyOptions: [ 0.7, 0, 0, 0 ]
        },
        shippedTextures: [ "GlowMap", "NormalMap", "SpecularMap", "DiffuseMap", "one", "one", "one", "one", "noise", "GlassReflectionCube" ],
        maps: glassMaps, records: makeRecords
    },
    {
        name: "portraitbasic", body: PORTRAIT_TAP, vertex: "SkinUV0VS", tapShipped: tapSum(PORTRAIT_SUM), lit: "Main",
        material: {
            MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 1 ], MaterialSpecularCurve: [ 6, 40, 0.6, 0.5 ], MaterialSpecularFactors: [ 0.7, 0.9, 0.3, 0 ],
            MaterialSpecularColor: [ 0.8, 0.7, 0.6, 1 ], DiffuseColor: [ 0.8, 0.6, 0.9, 1 ], ShadingOptions: [ 0.7, 0.4, 0.3, 0.2 ]
        },
        shippedTextures: [ "NormalMap", "SpecularMap", "DiffuseMap", "one", "one", "one", "one", "noise" ],
        maps: portraitMaps, records: makeRecords
    },
    {
        name: "skinnedavatarbrdfsinglepassskin_single", body: SINGLE_TAP, vertex: "SkinVS", tapShipped: tapGlow(14), lit: "Main",
        material: {
            MaterialCutoutColor: [ 0.6, 0.3, 0.2, 1.6 ], MaterialSpecularFactors: [ 0.9, 0.6, 0.3, 0.2 ], WrinkleDarkeningFactor: [ 0.8, 0.6, 0, 0 ],
            WrinkleNormalStrength1: [ 0.3, 0.2, 0.1, 0.4 ], WrinkleNormalStrength2: [ 0.1, 0.3, 0.2, 0.1 ], WrinkleNormalStrength3: [ 0.2, 0.1, 0.3, 0.2 ],
            WrinkleParams: [ 0.9, 0.7, 0, 0 ], SkinGlowSpecularAlpha: [ 0.4 ], SkinGlowColor: [ 0.7, 0.4, 0.2, 1 ], MaterialSpecularColor: [ 0.8, 0.7, 0.6, 1 ]
        },
        shippedTextures: [ "NormalMap", "WrinkleNormalMap", "WrinkleNormalCorrectionMap", "WrinkleDiffuseMap", "WrinkleZoneMap", "SpecularMap", "DiffuseMap", "BeckmannLookup", "one", "one", "one", "one", "noise", "CutMaskMap" ],
        maps: singleMaps, records: makeRecords
    },
    {
        name: "skinnedavatarbrdfsinglepassskin_double", body: DOUBLE_TAP, vertex: "SkinVS", tapShipped: tapGlow(12), lit: "Main",
        material: DOUBLE_MATERIAL, shippedTextures: DOUBLE_TEXTURES, maps: (seed, swizzle) => twoMaterialMaps(seed, swizzle), records: makeRecords
    },
    {
        name: "skinnedavatarhair", body: HAIR_TAP, vertex: "AvatarHairVS", tapShipped: tapHair, lit: "Main",
        material: {
            MaterialDiffuseColor: gammaToLinear([ 0.9, 0.8, 0.7, 0.9 ]), MaterialCutoutColor: [ 0.6, 0.3, 0.2, 0.5 ], HairDiffuseBias: [ 0.1 ],
            HairParameters: [ 0.6, 1, 0.7, 0 ], HairSpecularFactors1: [ 0.2, 0.3, 40, 3 ], HairSpecularColor1: gammaToLinear([ 0.8, 0.75, 0.7, 1 ]),
            HairSpecularFactors2: [ 0.5, 0.2, 120, 2 ], HairSpecularColor2: gammaToLinear([ 0.9, 0.95, 1, 1 ])
        },
        shippedTextures: [ "NormalMap", "SpecularMap", "DiffuseMap" ],
        maps: hairMaps, records: hairRecords, tile: true
    }
];

// ---------------------------------------------------------------- drawing and comparing
/**
 * Compares two colour targets: the pixels each covers, and the colour over the pixels both cover.
 *
 * @param {Float32Array} a The first colour.
 * @param {Float32Array} b The second colour.
 * @returns {{ cases: number, covOnlyOne: number, nonFinite: number, maxAbs: number, maxRel: number,
 *   overSpecular: number }} The comparison.
 */
function compare(a, b)
{
    const r = { cases: 0, covOnlyOne: 0, nonFinite: 0, maxAbs: 0, maxRel: 0, overSpecular: 0 };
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
    }
    return r;
}

/**
 * Whether two colour targets are the same bits, alpha included.
 *
 * @param {Float32Array} a One target.
 * @param {Float32Array} b The other.
 * @returns {number} The channels whose bits differ.
 */
function bitsDiffer(a, b)
{
    const x = new Uint32Array(a.buffer, a.byteOffset, a.length), y = new Uint32Array(b.buffer, b.byteOffset, b.length);
    let count = 0;
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) count++;
    return count;
}

/**
 * Checks one effect: ours _dxt5n against the shipped _dxt5n, in front and behind; ours _dxt5n on the swizzled map
 * against ours base on the original; and the negative controls.
 *
 * @param {Dxt5nEffect} effect The effect.
 * @returns {Promise<object>} What was measured.
 */
async function checkEffect(effect)
{
    const dxt5n = `${effect.name}_dxt5n`;
    const space = await setup({
        shipped: `${SHIPPED_ROOT}${dxt5n}.sm_depth`, path: `/custom/interior/interior-avatar-${dxt5n}-space-tap.fx`,
        source: tapEffect(`${dxt5n}.fx`, effect.body, effect.vertex), tapShipped: effect.tapShipped, lit: effect.lit,
        material: effect.material, shippedTextures: effect.shippedTextures, makeMaps: () => ({ maps: {}, nanNormal: [] })
    });
    const { shipped, ours, pipelines } = space;
    const base = compileOurs(`/custom/interior/interior-avatar-${effect.name}-base-tap.fx`, tapEffect(`${effect.name}.fx`, effect.body, effect.vertex)).get("Tap");
    const basePipeline = await pipeline(recordOursVS(base.pixel), base.pixel, { records: true });

    const drawShipped = async c =>
    {
        const bound = { ...shippedResources(shipped.get(effect.lit), c), ...(effect.tile ? hairShippedLight(c) : {}) };
        return (await draw(pipelines.shippedTap, bound, { records: c.records }))[0];
    };
    const drawOurs = async (entry, technique, c) =>
    {
        const bound = { ...oursResources(technique, c), ...(effect.tile ? await hairOursLight(c) : {}) };
        return (await draw(entry, bound, { records: c.records }))[0];
    };

    const result = { name: effect.name };
    for (const [ seed, light, cull, behind ] of [ [ 101, LIGHTS[0], 1, false ], [ 202, LIGHTS[1], -1, true ] ])
    {
        const toward = direction(light).map(v => (behind ? -v : v));
        const records = effect.records(seed, toward);
        const swizzled = { light, cull, material: {}, maps: effect.maps(seed, true), records };
        const original = { ...swizzled, maps: effect.maps(seed, false) };
        const a = await drawShipped(swizzled);
        const b = await drawOurs(pipelines.oursTap, ours.get("Tap"), swizzled);
        const baseOnOriginal = await drawOurs(basePipeline, base, original);
        const dxt5nOnOriginal = await drawOurs(pipelines.oursTap, ours.get("Tap"), original);
        const label = behind ? "behind" : "in front";
        result[label] = {
            shipped: compare(a, b),
            baseBitsDiffer: bitsDiffer(b, baseOnOriginal),
            baseCovered: compare(b, baseOnOriginal).cases,
            control: compare(a, dxt5nOnOriginal)
        };
    }

    if (effect.name === "skinnedavatarbrdfsinglepassskin_double")
    {
        // The weight moved out of red: 1 - the base test's mask, the normal unchanged.
        const records = makeRecords(303, direction(LIGHTS[0]));
        const c = { light: LIGHTS[0], cull: 1, material: {}, maps: effect.maps(303, true), records };
        const inverted = { ...c, maps: twoMaterialMaps(303, true, (x, y) => 1 - doubleWeight(303)(x, y)) };
        const a = await drawShipped(c), b = await drawOurs(pipelines.oursTap, ours.get("Tap"), c);
        const ai = await drawShipped(inverted), bi = await drawOurs(pipelines.oursTap, ours.get("Tap"), inverted);
        result.weight = { matched: compare(ai, bi), shippedMoved: compare(a, ai), oursMoved: compare(b, bi) };
    }
    return result;
}

/**
 * Asserts one effect's measurements.
 *
 * @param {object} result What checkEffect measured.
 */
function assertEffect(result)
{
    for (const label of [ "in front", "behind" ])
    {
        const r = result[label];
        const name = `${result.name}, ${label}`;
        assert.ok(r.shipped.cases > 1000, `${name}: ${r.shipped.cases} pixels`);
        assert.equal(r.shipped.covOnlyOne, 0, name);
        assert.equal(r.shipped.nonFinite, 0, name);
        assert.equal(r.shipped.overSpecular, 0, `${name}: largest differences ${r.shipped.maxRel} relative, ${r.shipped.maxAbs} absolute`);
        assert.equal(r.baseCovered, r.shipped.cases, `${name}: base coverage`);
        assert.equal(r.baseBitsDiffer, 0, `${name}: ours _dxt5n on the swizzled map against ours base on the original`);
        assert.ok(r.control.maxRel > 1e-2 && r.control.overSpecular > 100, `${name}: control ${r.control.maxRel}, ${r.control.overSpecular}`);
    }
}

// ---------------------------------------------------------------- tests
for (let i = 0; i < EFFECTS.length; i++)
{
    const effect = EFFECTS[i];
    test(`${effect.name}_dxt5n: ours matches the shipped _dxt5n lit by one light, in front and behind, on the swizzled normal map; ours on that map is ours base on the original, bit for bit; ours on the original differs`, { skip }, async () =>
    {
        const result = await checkEffect(effect);
        measured.push([ `${effect.name}_dxt5n`, result ]);
        assertEffect(result);
        if (result.weight)
        {
            const w = result.weight;
            assert.equal(w.matched.overSpecular, 0, `weight moved: ${w.matched.maxRel}`);
            assert.equal(w.matched.nonFinite, 0);
            assert.ok(w.shippedMoved.maxRel > 1e-2 && w.shippedMoved.overSpecular > 100, `shipped weight: ${w.shippedMoved.maxRel}`);
            assert.ok(w.oursMoved.maxRel > 1e-2 && w.oursMoved.overSpecular > 100, `ours weight: ${w.oursMoved.maxRel}`);
        }
    });
}

test("report the measured differences", { skip }, () =>
{
    for (let i = 0; i < measured.length; i++) console.log(`# ${measured[i][0]}: ${JSON.stringify(measured[i][1])}`);
});
