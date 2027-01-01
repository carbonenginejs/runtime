// The V5 space entry of the older avatar shading (custom/interior/skinnedavatar.fx, AvatarLegacySurface.fxh) against
// the shipped res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatar.sm_depth, translated to WGSL by the
// format reader, on Dawn through support/skinSpaceDawn.js.
//
// The shipped Main pixel stage lights with the interior's point-light loop, its own sun and the scene ambient, adds
// the cube reflection and writes interior fog. Ours takes the response from AvatarLegacySurface.fxh and the light
// sources from V5, so the two are compared term by term: our tap (a test technique) adds the ambient, one light
// through GetAvatarLegacyLight and the sun through GetAvatarLegacySun, then GetAvatarLegacyReflection, with the light
// direction and colour given as constants; the shipped stage is tapped at the colour its fog takes.
//
// - The shipped side's terms are isolated: one interior light whose attenuation is exactly 1 (radius 1e6, falloff
//   64) and whose first-light cube shadow is exactly 1 (ShadowCubeMap0 a cube of ones, so the depth test passes); no
//   light at all (count 0) where the sun or the ambient is compared; the sun's or the ambient's colour 0 where it is
//   not. Fog is off (maxFogAmount 0, maxFogDistance 1 so its factor is not 0 / 0 at the eye), and the untapped Main is
//   checked equal to the tap with it off.
// - sRGB decode: ours decodes DiffuseMap, SpecularMap, ReflectionMap and MaterialDiffuseColor (Tr2sRGB), which the
//   shipped container does not flag; the shipped side is fed their decoded values, as the gamma and detailed tests
//   do: the maps through sRGB views of the same bytes, the colour raised to 2.2.
// - The cases: one local light (in front and behind, the lobes not gated by N.L); the sun alone, including pixels
//   whose N.L is below 0.105, where the sun's diffuse is below 0.01 and its lobes are cut; the ambient alone with
//   MaterialAmbientFactor 1.6; the reflection with every term on, a rotated ReflectionMapTransform and every
//   ReflectionFactors component non-zero.
// - Negative controls change one input of ours (FresnelFactors, MaterialSpecularModulation, MaterialSpecularCurve,
//   MaterialAmbientFactor, ReflectionMapTransform, the decode) and must differ.
// - No clip: the shipped Main and Shadow, and our Main, Depth and Shadow, cover every pixel.
// - The vertex stages: our Main and Depth (SkinUV0VS, SkinUV0DepthVS) give the shipped Main's varyings on a skinned
//   grid, with 0 in TEXCOORD0.zw.
//
// MaterialSpecularCurve.x defaults to 0, so where N.H is 0 or less the secondary lobe is pow( 0, 0 ), NaN, on both
// sides (the quirk AvatarLegacySurface.fxh documents). Every case here keeps MaterialSpecularCurve.x above 0, away
// from it.
//
// Game files are never committed: the shipped container is read through tools-core's service and the file skips when
// it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { releaseDevice } from "./support/dawn.js";
import { CompileEffectFile } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/ShaderCompiler/shaderCompiler.js";
import { GetPlatformIdString, Platform } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/platforms.js";
import { Macro } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/Macro.js";
import { CjsFxEffectCompilerWebGPU } from "../../node_modules/@carbonenginejs/resources/src/shader/compiler/core/EffectCompilerWebGPU/index.js";
import { readEffectAnalysis } from "@carbonenginejs/resources/formats/carbonEffect";
import { readLibraryFile } from "../../scripts/shadercompiler/compile-library.mjs";
import {
    W, H, SENTINEL, LIGHTS, direction, hash, texture, makeRecords, setup, litCase,
    draw, pipeline, uniformBuffer, registers, localConstants, shippedResources, oursResources, recordOursVS,
    characterObjectData, makeGrid, GRID_LAYOUT, sceneRegisters, dumpPS, SHIPPED_VARYINGS, OURS_VARYINGS
} from "./support/skinSpaceDawn.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatar.sm_depth";
const EFFECT_FILE = "/custom/interior/skinnedavatar.fx";
const EFFECT = "/custom/interior/interior-avatar-skinnedavatar-space-tap.fx";

// Our effect, plus a technique whose pixel stage writes the response's terms for a light and a sun given as
// constants, and one that writes the shading normal's N.L to the sun.
const SOURCE = `
#include "skinnedavatar.fx"

float4 TapLightDirection;
float4 TapLightColor;
float4 TapSunDirection;
float4 TapSunColor;

float4 AvatarLegacyTapPS( SkinVSOutput input ) : SV_Target0
{
    AvatarLegacySurface surface = GetAvatarLegacySurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float3 color = surface.albedo * MaterialAmbientFactor * GetAvatarSpaceAmbient( surface.normal );
    color += GetAvatarLegacyLight( surface, TapLightDirection.xyz, TapLightColor.rgb );
    color += GetAvatarLegacySun( surface, TapSunDirection.xyz, TapSunColor.rgb );
    color += GetAvatarLegacyReflection( surface, color );
    return float4( color, 1.0 );
}

float4 AvatarLegacySunGatePS( SkinVSOutput input ) : SV_Target0
{
    AvatarLegacySurface surface = GetAvatarLegacySurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( dot( surface.normal, TapSunDirection.xyz ), 0.0, 0.0, 1.0 );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinUV0VS();
        PixelShader = compile ps_5_0 AvatarLegacyTapPS();
    }
}

technique SunGate
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinUV0VS();
        PixelShader = compile ps_5_0 AvatarLegacySunGatePS();
    }
}
`;

/**
 * The shipped Main pixel stage, writing the colour its fog takes: the lights, the sun, the ambient and the
 * reflection.
 *
 * @param {string} pixel The translated stage.
 * @returns {string} The tapped stage.
 */
function tapFog(pixel)
{
    const fog = [ ...pixel.matchAll(/let value\d+: vec3<f32> = \(vec3<f32>\(-\((value\d+)\.x\), -\(\1\.y\), -\(\1\.z\)\) \+ vec3<f32>\(cb2\[5\]\.x, cb2\[5\]\.y, cb2\[5\]\.z\)\);/gu) ];
    assert.equal(fog.length, 1, "the fog's colour");
    const write = [ ...pixel.matchAll(/let swizzleWrite0 = [^;]*;/gu) ];
    assert.equal(write.length, 1, "the colour write");
    return pixel.replace(write[0][0], `let swizzleWrite0 = ${fog[0][1]};`);
}

// The four inputs our container decodes as sRGB: the shipped side is fed these decoded.
const SRGB_CONSTANTS = [ "MaterialDiffuseColor" ];
const SRGB_MAPS = [ "DiffuseMap", "SpecularMap", "ReflectionMap" ];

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

/**
 * A rotation about an axis, as the 16 floats of a constant matrix.
 *
 * @param {number[]} axis The axis.
 * @param {number} angle The angle.
 * @returns {number[]} The matrix.
 */
function rotation(axis, angle)
{
    const l = Math.hypot(axis[0], axis[1], axis[2]);
    const x = axis[0] / l, y = axis[1] / l, z = axis[2] / l, c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
    return [
        t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0,
        t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0,
        t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0,
        0, 0, 0, 1
    ];
}

/**
 * A matrix's transpose: for a rotation, its inverse.
 *
 * @param {number[]} m The matrix.
 * @returns {number[]} The transpose.
 */
function transpose(m)
{
    const out = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) out.push(m[c * 4 + r]);
    return out;
}

const IDENTITY = [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ];
const TRANSFORM = rotation([ 0.3, 1, 0.2 ], 0.9);

// Our container's Main pixel stage, read from the compiled container as the runtime reads it: its sRGB flags, and the
// names of its constants.
const ourSrgb = { constants: [], maps: [] };
const ourMain = { constants: [] };

// ReflectionMap's face size; one mip level.
const CUBE_SIZE = 8;

/**
 * One 8-bit map in two forms: ours, 8-bit and sRGB where our container flags it (name); and the shipped side's, the
 * same bytes through an sRGB view, decoded as ours is (nameDecoded).
 *
 * @param {Object<string, GPUTextureView>} maps The maps to add to.
 * @param {string} name The map.
 * @param {number} w The width.
 * @param {number} h The height.
 * @param {Uint8Array} bytes The bytes, rgba.
 * @param {{ layers?: number, dimension?: string }} [options] As texture's.
 */
function storedMap(maps, name, w, h, bytes, options)
{
    const format = ourSrgb.maps.includes(name) ? "rgba8unorm-srgb" : "rgba8unorm";
    maps[name] = texture(format, w, h, bytes, 4, options);
    maps[`${name}Decoded`] = texture("rgba8unorm-srgb", w, h, bytes, 4, options);
}

/**
 * The per-pixel maps this effect reads: NormalMap random as floats, every 37th pixel (0.99, 0.99), whose decoded xy
 * has length above 1, so its z is the max's 0; DiffuseMap, SpecularMap and ReflectionMap as random bytes in the two
 * forms of storedMap.
 *
 * @param {number} seed The hash seed.
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} The texture views by name.
 */
function makeMaps(seed)
{
    const r = (x, y, k) => hash(x, y, seed + k);
    const normal = new Float32Array(W * H * 4);
    for (let p = 0; p < W * H; p++)
    {
        const x = p % W, y = Math.floor(p / W);
        normal.set(p % 37 === 0 ? [ 0.99, 0.99, 0, 1 ] : [ 0.1 + 0.8 * r(x, y, 4), 0.1 + 0.8 * r(x, y, 5), 0, 1 ], p * 4);
    }
    const maps = { NormalMap: texture("rgba32float", W, H, normal, 16) };
    const byte = v => Math.round(255 * v);
    const bytes = (count, fill) =>
    {
        const data = new Uint8Array(count * 4);
        for (let p = 0; p < count; p++)
        {
            const v = fill(p % W, Math.floor(p / W), p);
            for (let k = 0; k < 4; k++) data[p * 4 + k] = byte(v[k]);
        }
        return data;
    };
    storedMap(maps, "DiffuseMap", W, H, bytes(W * H, (x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), r(x, y, 28) ]));
    storedMap(maps, "SpecularMap", W, H, bytes(W * H, (x, y) => [ r(x, y, 21), r(x, y, 22), r(x, y, 23), r(x, y, 24) ]));
    storedMap(maps, "ReflectionMap", CUBE_SIZE, CUBE_SIZE, bytes(CUBE_SIZE * CUBE_SIZE * 6, (x, y, i) => [ 0.05 + 0.95 * hash(i, 0, seed + 32), 0.05 + 0.95 * hash(i, 1, seed + 33), 0.05 + 0.95 * hash(i, 2, seed + 34), 1 ]), { layers: 6, dimension: "cube" });
    return { maps, nanNormal: [] };
}

// The material as stored, the same on both sides but for the decode. MaterialSpecularCurve.x is above 0 (the header's
// quirk); MaterialDiffuseColor is not white; the reflection is off, as by default.
const MATERIAL = {
    MaterialAmbientFactor: [ 0.7 ],
    MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 1 ],
    MaterialSpecularCurve: [ 6, 40, 0.6, 0 ],
    MaterialSpecularFactors: [ 0.7, 0.9, 0, 0 ],
    MaterialSpecularModulation: [ 0.3 ],
    ReflectionMapTransform: IDENTITY,
    ReflectionFactors: [ 0, 0, 0, 0 ],
    FresnelFactors: [ 2.5, 1.4, 0.6, 0 ]
};

// The shipped Main pixel stage's textures, t0 to t3: NormalMap, and SpecularMap, DiffuseMap and ReflectionMap
// decoded. Its first light's shadow cube, t10, is bound per draw.
const SHIPPED_TEXTURES = [ "NormalMap", "SpecularMapDecoded", "DiffuseMapDecoded", "ReflectionMapDecoded" ];

// The harness's light colour (skinSpaceDawn.js LIGHT_COLOR), which its shipped light carries; and a sun colour.
const LIGHT_COLOR = [ 1.3, 0.9, 0.6 ];
const SUN_COLOR = [ 1.1, 0.95, 0.8 ];
const AMBIENT = [ 0.5, 0.4, 0.3 ];

const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: EFFECT, lit: "Main", source: SOURCE, tapShipped: tapFog, material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
const measured = [];

// The first light's shadow cube, all ones; the sun-gate pipeline.
let onesCube;
let sunGate;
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
    ourMain.constants = main.constants.map(c => c.name);
    onesCube = texture("rgba32float", 1, 1, new Float32Array(24).fill(1), 16, { layers: 6, dimension: "cube" });
    sunGate = await pipeline(recordOursVS(ours.get("SunGate").pixel), ours.get("SunGate").pixel, { records: true });
}

/**
 * What a case lights with: the case's light as a local light, a sun, an ambient; each off when absent.
 *
 * @typedef {object} Lighting
 * @property {boolean} [light] Whether the case's light is on.
 * @property {number[]} [sun] The sun's direction, with SUN_COLOR.
 * @property {number[]} [ambient] The ambient colour.
 * @property {number[]} [fog] The fog's amount and colour, on the shipped side; off (amount 0) when absent.
 */

/**
 * The shipped side's resources: the harness's, with the light count 1 or 0, the sun, the ambient and fog off (or as
 * given) in the per-frame constants, and the shadow cube of ones.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @param {Lighting} lighting The lighting.
 * @returns {object} The resources by name.
 */
function shippedBound(c, lighting)
{
    const bound = shippedResources(shipped.get("Main"), c);
    const sunDirection = lighting.sun ? lighting.sun : [ 0, 0, 0 ];
    const sunColor = lighting.sun ? SUN_COLOR : [ 0, 0, 0 ];
    const ambient = lighting.ambient ? lighting.ambient : [ 0, 0, 0 ];
    // Fog on starts at -1, so the pixels, at the eye, are halfway along its ramp from -1 to 1.
    const fog = lighting.fog ? lighting.fog : [ 0, 0, 0, 0 ];
    const minFogDistance = lighting.fog ? -1 : 0;
    bound.cb2 = uniformBuffer(registers(10, { 4: [ ...ambient, 0 ], 5: [ fog[1], fog[2], fog[3], 0 ], 6: [ ...sunDirection, 0 ], 7: [ ...sunColor, 0 ], 9: [ fog[0], 1, minFogDistance, c.cull ] }));
    if (!lighting.light)
    {
        const lights = new Float32Array(79 * 4);
        lights.set([ ...c.light.position, 1e6, ...LIGHT_COLOR, 64 ], 4);
        bound.cb4 = uniformBuffer(lights);
    }
    bound.t10 = onesCube;
    return bound;
}

/**
 * Our side's resources for a tap technique: the light's direction and colour, the sun and the ambient as the shipped
 * side has them.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinTechnique} technique Our technique.
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @param {Lighting} lighting The lighting.
 * @returns {object} The resources by name.
 */
function oursBound(technique, c, lighting)
{
    const tap = {
        TapLightDirection: [ ...direction(c.light), 0 ],
        TapLightColor: lighting.light ? [ ...LIGHT_COLOR, 0 ] : [ 0, 0, 0, 0 ],
        TapSunDirection: lighting.sun ? [ ...lighting.sun, 0 ] : [ 0, 0, 0, 0 ],
        TapSunColor: lighting.sun ? [ ...SUN_COLOR, 0 ] : [ 0, 0, 0, 0 ]
    };
    const bound = oursResources(technique, { ...c, ours: { ...c.ours, ...tap } });
    bound["pixel:cb4"] = characterObjectData({ ambient: lighting.ambient ? [ ...lighting.ambient, 0 ] : [ 0, 0, 0, 0 ] });
    return bound;
}

// The harness's specular tolerance: 2e-4 relative plus 1e-6.
const SPECULAR_TOLERANCE = 2e-4;

/**
 * Compares two colour targets over the pixels both cover, as the harness's drawLit does.
 *
 * @param {Float32Array} a The first colour, the shipped side's where the two sides are compared.
 * @param {Float32Array} b The second colour.
 * @returns {import("./support/skinSpaceDawn.js").SkinComparison} The comparison.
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
        for (let c = 0; c < 3; c++)
        {
            const x = a[p * 4 + c], y = b[p * 4 + c];
            if (!Number.isFinite(x) || !Number.isFinite(y)) { r.nonFinite++; continue; }
            const d = Math.abs(x - y), m = Math.max(Math.abs(x), Math.abs(y));
            r.maxAbs = Math.max(r.maxAbs, d);
            if (m > 1e-4) r.maxRel = Math.max(r.maxRel, d / m);
            if (d > SPECULAR_TOLERANCE * m + 1e-6) r.overSpecular++;
        }
    }
    return r;
}

/**
 * Draws one case through the tapped shipped stage and our tap.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @param {Lighting} lighting The lighting.
 * @returns {Promise<{ all: import("./support/skinSpaceDawn.js").SkinComparison, a: Float32Array, b: Float32Array }>}
 *   The comparison and both colours.
 */
async function drawCase(c, lighting)
{
    const [ a ] = await draw(pipelines.shippedTap, shippedBound(c, lighting), { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, oursBound(ours.get("Tap"), c, lighting), { records: c.records });
    return { all: compare(a, b), a, b };
}

/**
 * A case fed with the sRGB decode: the shipped side MaterialDiffuseColor decoded; ours the stored constants, decoded
 * where our container flags them, and its overrides likewise.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case, its material as stored.
 * @param {Object<string, number[]>} [oursOverrides] Our side's overrides, as stored.
 * @returns {import("./support/skinSpaceDawn.js").SkinCase} The case.
 */
function fed(c, oursOverrides = {})
{
    const stored = { ...MATERIAL, ...c.material };
    return { ...c, material: decoded(stored, SRGB_CONSTANTS), ours: decoded({ ...stored, ...oursOverrides }, ourSrgb.constants) };
}

/**
 * A lit case whose normals lean away from the light, so most pixels have the light behind them.
 *
 * @param {number} seed The seed.
 * @param {object} options As litCase's.
 * @returns {import("./support/skinSpaceDawn.js").SkinCase} The case.
 */
function behindCase(seed, options)
{
    const c = litCase(seed, options);
    return { ...c, records: makeRecords(seed, direction(c.light).map(v => -v)) };
}

/**
 * Asserts a comparison is within 2e-5 relative and 1e-5 absolute over every pixel.
 *
 * @param {string} name The case.
 * @param {import("./support/skinSpaceDawn.js").SkinComparison} r The comparison.
 */
function assertMatch(name, r)
{
    assert.equal(r.cases, W * H, name);
    assert.equal(r.covOnlyOne, 0, name);
    assert.equal(r.nonFinite, 0, name);
    assert.ok(r.maxRel <= 2e-5 && r.maxAbs <= 1e-5, `${name}: largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
}

// ---------------------------------------------------------------- tests
test("our container flags sRGB the four inputs the decode covers, and our Main takes every shipped Main material constant", { skip }, () =>
{
    assert.deepEqual([ ...ourSrgb.constants ].sort(), [ ...SRGB_CONSTANTS ].sort());
    assert.deepEqual(ourSrgb.maps.filter(name => name !== "EveSpaceSceneEnvMap").sort(), [ ...SRGB_MAPS ].sort());
    const shippedConstants = shipped.get("Main").constants.map(c => c.name);
    assert.deepEqual([ ...shippedConstants ].sort(), Object.keys(MATERIAL).sort());
    for (let i = 0; i < shippedConstants.length; i++) assert.ok(ourMain.constants.includes(shippedConstants[i]), `ours lacks ${shippedConstants[i]}`);
});

test("fog off: the untapped shipped Main writes exactly the colour its fog takes, and fog on moves it", { skip }, async () =>
{
    const c = fed(litCase(303, { material: { ReflectionFactors: [ 0.4, 0.8, 0.2, 0.6 ] } }));
    const lighting = { light: true, sun: direction(LIGHTS[1]), ambient: AMBIENT };
    const [ tapped ] = await draw(pipelines.shippedTap, shippedBound(c, lighting), { records: c.records });
    const [ main ] = await draw(pipelines.shippedMain, shippedBound(c, lighting), { records: c.records });
    const [ fogged ] = await draw(pipelines.shippedMain, shippedBound(c, { ...lighting, fog: [ 0.5, 0.2, 0.3, 0.4 ] }), { records: c.records });
    const same = compare(tapped, main), moved = compare(tapped, fogged);
    measured.push([ "fog off, untapped against tapped", 303, same ], [ "fog on, untapped against tapped", 303, moved ]);
    assert.equal(same.cases, W * H);
    assert.equal(same.maxAbs, 0, `fog off differs by ${same.maxAbs}`);
    assert.ok(moved.maxRel > 1e-2 && moved.overSpecular > 100, `fog on: ${moved.maxRel}`);
});

test("one local light: ours matches the shipped point light to 2e-5 relative, lit from in front and from behind", { skip }, async () =>
{
    for (const [ seed, make, light, cull ] of [ [ 101, litCase, LIGHTS[0], 1 ], [ 202, behindCase, LIGHTS[1], -1 ] ])
    {
        const c = fed(make(seed, { light, cull, material: { TransformUV0: [ 0.1, -0.2, 1.3, 0.9 ] } }));
        const { all } = await drawCase(c, { light: true });
        measured.push([ make === litCase ? "light, in front" : "light, behind", seed, all ]);
        assertMatch("light", all);
    }
});

test("the sun alone: ours matches the shipped sun to 2e-5 relative, including pixels whose N.L is below 0.105, where the lobes are cut", { skip }, async () =>
{
    for (const [ seed, make, light, cull ] of [ [ 303, litCase, LIGHTS[0], 1 ], [ 404, behindCase, LIGHTS[1], -1 ] ])
    {
        const c = fed(make(seed, { light, cull }));
        const sun = direction(light);
        const { all } = await drawCase(c, { sun });
        // The shading normal's N.L to the sun, from our surface.
        const [ gate ] = await draw(sunGate, oursBound(ours.get("SunGate"), c, { sun }), { records: c.records });
        let cut = 0, cutFacing = 0;
        for (let p = 0; p < W * H; p++)
        {
            const NdotL = gate[p * 4];
            if (2 * NdotL - 0.2 < 0.01) cut++;
            if (NdotL > 0 && 2 * NdotL - 0.2 < 0.01) cutFacing++;
        }
        measured.push([ make === litCase ? "sun, in front" : "sun, behind", seed, { ...all, cut, cutFacing } ]);
        assertMatch("sun", all);
        if (make === behindCase)
        {
            assert.ok(cut > W * H / 2, `${cut} pixels with the lobes cut`);
            assert.ok(cutFacing > 20, `${cutFacing} pixels facing the sun with N.L below 0.105`);
        }
    }
});

test("the ambient alone, with MaterialAmbientFactor 1.6: ours matches the shipped scene ambient to 2e-5 relative", { skip }, async () =>
{
    const c = fed(litCase(505, { material: { MaterialAmbientFactor: [ 1.6 ] } }));
    const { all } = await drawCase(c, { ambient: AMBIENT });
    measured.push([ "ambient", 505, all ]);
    assertMatch("ambient", all);
});

test("the reflection: every term on, ReflectionMapTransform a rotation and every ReflectionFactors component non-zero, ours matches to 2e-5 relative", { skip }, async () =>
{
    const material = { ReflectionMapTransform: TRANSFORM, ReflectionFactors: [ 0.4, 0.8, 0.2, 0.6 ], MaterialAmbientFactor: [ 1.6 ] };
    for (const [ seed, make, light, cull, sunLight ] of [ [ 606, litCase, LIGHTS[0], 1, LIGHTS[1] ], [ 707, behindCase, LIGHTS[1], -1, LIGHTS[0] ] ])
    {
        const c = make(seed, { light, cull, material });
        const lighting = { light: true, sun: direction(sunLight), ambient: AMBIENT };
        const on = await drawCase(fed(c), lighting);
        const off = await drawCase(fed({ ...c, material: { ...material, ReflectionFactors: [ 0, 0, 0, 0 ] } }), lighting);
        // The reflection's share of the shipped colour, so the comparison is not of the lights alone.
        const share = compare(on.a, off.a);
        measured.push([ "reflection on", seed, on.all ], [ "reflection on against off, shipped", seed, share ]);
        assertMatch("reflection", on.all);
        assertMatch("reflection off", off.all);
        assert.ok(share.maxRel > 1e-1 && share.overSpecular > 1000, `the reflection's share ${share.maxRel}`);
    }
});

test("negative controls: our FresnelFactors, modulation, curve, ambient factor, transform or decode changed differ from the shipped stage", { skip }, async () =>
{
    const c = litCase(808, { material: { ReflectionMapTransform: TRANSFORM, ReflectionFactors: [ 0.4, 0.8, 0.2, 0.6 ], MaterialAmbientFactor: [ 1.6 ] } });
    const lighting = { light: true, sun: direction(LIGHTS[1]), ambient: AMBIENT };
    assertMatch("control", (await drawCase(fed(c), lighting)).all);
    const controls = [
        [ "FresnelFactors", fed(c, { FresnelFactors: [ 2.5, 1.0, 0.6, 0 ] }), { light: true } ],
        [ "Fresnel power", fed(c, { FresnelFactors: [ 1.5, 1.4, 0.6, 0 ] }), { light: true } ],
        [ "modulation", fed(c, { MaterialSpecularModulation: [ 0.6 ] }), lighting ],
        [ "curve swapped", fed(c, { MaterialSpecularCurve: [ 40, 6, 0.6, 0 ] }), lighting ],
        [ "ambient factor", fed(c, { MaterialAmbientFactor: [ 1 ] }), { ambient: AMBIENT } ],
        [ "transform inverted", fed(c, { ReflectionMapTransform: transpose(TRANSFORM) }), lighting ],
        [ "undecoded", { ...fed(c), ours: { ...MATERIAL, ...c.material } }, lighting ]
    ];
    for (let i = 0; i < controls.length; i++)
    {
        const [ name, changed, which ] = controls[i];
        const r = (await drawCase(changed, which)).all;
        measured.push([ name, 808, r ]);
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}`);
    }
});

test("no clip: the shipped Main and Shadow, and our Main, Depth and Shadow, cover every pixel", { skip }, async () =>
{
    const c = fed(litCase(909, { material: { CutMaskInfluence: [ 1 ] } }));
    const cutMask = texture("rgba32float", W, H, new Float32Array(W * H * 4), 16);
    const covered = target =>
    {
        let count = 0;
        for (let p = 0; p < W * H; p++) if (target[p * 4] !== SENTINEL) count++;
        return count;
    };
    const [ shippedMain ] = await draw(pipelines.shippedMain, shippedBound(c, { light: true }), { records: c.records });
    const [ oursMain ] = await draw(pipelines.oursMain, oursResources(ours.get("Main"), c), { records: c.records });
    const [ oursDepth ] = await draw(pipelines.oursDepth, oursResources(ours.get("Depth"), c), { records: c.records });
    const shadowBound = { "pixel:cb0": uniformBuffer(localConstants(shipped.get("Shadow"), shipped.get("Shadow").pixel, { CutMaskInfluence: [ 1 ] })), cb2: uniformBuffer(registers(15, { 14: [ 0, 0, 1, 10 ] })), t0: cutMask };
    const [ shippedShadow ] = await draw(pipelines.shippedShadow, shadowBound, { records: c.records });
    // Our Shadow pixel stage takes no constants and no textures.
    const [ oursShadow ] = await draw(pipelines.oursShadow, {}, { records: c.records });
    const counts = { shippedMain: covered(shippedMain), shippedShadow: covered(shippedShadow), oursMain: covered(oursMain), oursDepth: covered(oursDepth), oursShadow: covered(oursShadow) };
    measured.push([ "coverage", 909, counts ]);
    for (const [ name, count ] of Object.entries(counts)) assert.equal(count, W * H, name);
});

// ---------------------------------------------------------------- vertex stages on a skinned grid
test("our Main and Depth vertex stages give the shipped Main's varyings on a skinned grid, with 0 in TEXCOORD0.zw", { skip }, async () =>
{
    const grid = makeGrid();
    const scene = sceneRegisters();
    const transform = [ 0.1, -0.2, 1.3, 0.9 ];
    const rows = (matrix, first) => Object.fromEntries(matrix.map((r, i) => [ first + i, r ]));

    const shippedVS = {
        "vertex:cb0": uniformBuffer(registers(1, { 0: transform })),
        cb1: uniformBuffer(registers(10, { ...rows(scene.inverseView, 0), ...rows(scene.viewProjection, 6) })),
        cb3: uniformBuffer(registers(212, { ...scene.joints, ...rows(scene.world, 207) }))
    };
    const lastJoints = Object.fromEntries(Object.entries(scene.joints).map(([ r, v ]) => [ 240 + +r, v ]));
    const oursVS = {
        "vertex:cb0": uniformBuffer(registers(1, { 0: transform })),
        cb1: uniformBuffer(registers(46, { ...rows(scene.inverseView, 0), ...rows(scene.viewProjection, 4), ...rows(scene.viewProjection, 28) })),
        cb3: uniformBuffer(registers(475, { ...scene.joints, ...rows(scene.world, 231), ...lastJoints, ...rows(scene.world, 471) }))
    };
    const geometry = { vertexBuffer: grid.buffer, vertexCount: grid.count };
    // Depth's vertex stage writes the texture coordinates and the frame alone.
    const DEPTH_VARYINGS = "@location(0) uv: vec4<f32>, @location(1) n: vec3<f32>, @location(2) t: vec3<f32>, @location(3) b: vec3<f32>";

    let worst = 0;
    let coverageMismatch = 0;
    let zw = 0;
    let compared = 0;
    for (const names of [ [ "uv", "n" ], [ "t", "b" ], [ "e", "p" ] ])
    {
        const a = await draw(await pipeline(shipped.get("Main").vertex, dumpPS(SHIPPED_VARYINGS, names), { buffers: GRID_LAYOUT, targets: 2 }), shippedVS, geometry);
        const sides = [ await draw(await pipeline(ours.get("Main").vertex, dumpPS(OURS_VARYINGS, names), { buffers: GRID_LAYOUT, targets: 2 }), oursVS, geometry) ];
        if (names[0] !== "e") sides.push(await draw(await pipeline(ours.get("Depth").vertex, dumpPS(DEPTH_VARYINGS, names), { buffers: GRID_LAYOUT, targets: 2 }), oursVS, geometry));
        for (let s = 0; s < sides.length; s++)
        {
            const b = sides[s];
            for (let target = 0; target < 2; target++)
            {
                const width = names[target] === "uv" || names[target] === "e" ? 4 : 3;
                for (let p = 0; p < W * H; p++)
                {
                    const coveredA = a[target][p * 4] !== SENTINEL, coveredB = b[target][p * 4] !== SENTINEL;
                    if (coveredA !== coveredB) { coverageMismatch++; continue; }
                    if (!coveredA) continue;
                    compared++;
                    for (let c = 0; c < width; c++)
                    {
                        const x = a[target][p * 4 + c], y = b[target][p * 4 + c];
                        worst = Math.max(worst, Math.abs(x - y) / Math.max(1, Math.abs(x)));
                    }
                    if (names[target] === "uv")
                    {
                        assert.deepEqual([ a[target][p * 4 + 2], a[target][p * 4 + 3], b[target][p * 4 + 2], b[target][p * 4 + 3] ], [ 0, 0, 0, 0 ]);
                        zw++;
                    }
                }
            }
        }
    }
    measured.push([ "varyings", 0, { worst, coverageMismatch, zw, compared } ]);
    assert.ok(zw > 1000, `${zw} pixels' TEXCOORD0.zw compared`);
    assert.ok(worst < 2e-6, `varyings differ by ${worst}`);
    assert.equal(coverageMismatch, 0);
});

test("report the measured differences", { skip }, () =>
{
    for (let i = 0; i < measured.length; i++)
    {
        const [ name, seed, r ] = measured[i];
        console.log(`# ${name} ${seed}: ${JSON.stringify(r)}`);
    }
});
