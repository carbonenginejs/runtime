// The V5 space gamma BRDF (custom/interior/skinnedavatarbrdf.fx) against the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdf.sm_depth (its sm_hi tier's bytecode), translated
// to WGSL by the format reader, on Dawn through support/skinSpaceDawn.js.
//
// - sRGB decode: the shipped stage lights the values it is given, as stored (gamma); ours decodes six inputs as sRGB first,
//   its maps through sRGB views and its constants as Carbon's Tr2Vector4Parameter uploads an sRGB constant
//   (TriGammaToLinear, the colour raised to 2.2). So the shipped side is fed the decoded values: the same 8-bit maps
//   through sRGB views, and the decoded constants of the six; ours is fed the stored values, its
//   maps 8-bit, sRGB where our container flags them, and its constants decoded where our container flags them.
// - The BRDF: one light of the same direction and colour on both sides. The shipped side has one interior light
//   whose attenuation, cone and cube-shadow terms are exactly 1 and no ambient; ours has the sun (sun scale 1, no
//   shadow), no tile lights and no ambient, environment or SH. Both read every varying from one storage record per
//   pixel, and every map at that pixel's texel. The colour compared is the one before the output: the shipped stage
//   is tapped at the sum its saturate takes; ours through GetAvatarBrdfSpaceColor in a test technique. Normals lean
//   toward the light in some cases and away from it in others, so the diffuse ramp is read on both sides of N.L = 0.
// - The decode matters: the shipped stage fed the stored values differs from ours.
// - The cube reflection, on (with a mip chain and a mip that varies across the pixels), off, and off for a negative
//   intensity.
// - Negative controls change one input of ours and must differ.
// - The clip: Main and Depth discard the pixels the shipped Main discards, and Shadow those the shipped Shadow does.
// - Ours against our linear BRDF (custom/interior/skinnedavatarbrdflinear.fx) fed the same stored inputs: the sRGB decode
//   makes the two compute the same colour.
// - The vertex stages are the skins' (SkinVertex.fxh), whose shipped bytecode is this effect's too, and the skin
//   double's test covers them. Picking (SkinPicking.fxh) is the shipped space V5 Picking's; its own test covers it.
// - The transparent entry (custom/interior/skinnedavatarbrdf_transparent.fx): its container flags the same inputs sRGB;
//   its colour, here without tile lights or SSAO, matches the shipped stage's as ours does; its Main discards the
//   pixels the shipped Main discards and writes the shipped Main's alpha, the cut-mask alpha, where ours writes 1; its
//   Shadow discards as the shipped Shadow.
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
    W, H, SENTINEL, DIFFUSE_TOLERANCE, LIGHTS, direction, hash, texture, skinMaps, makeRecords, setup, drawLit, litCase,
    draw, pipeline, uniformBuffer, registers, localConstants, shippedResources, oursResources, compileOurs, recordOursVS
} from "./support/skinSpaceDawn.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdf.sm_depth";
const EFFECT_FILE = "/custom/interior/skinnedavatarbrdf.fx";
const EFFECT = "/custom/interior/interior-avatar-brdf-space-tap.fx";
const LINEAR = "/custom/interior/interior-avatar-linear-space-tap.fx";
const TRANSPARENT_FILE = "/custom/interior/skinnedavatarbrdf_transparent.fx";
const TRANSPARENT = "/custom/interior/interior-avatar-brdf-transparent-space-tap.fx";

// Our effect, plus a technique whose pixel stage writes the colour Main has before fog and output.
const SOURCE = `
#include "skinnedavatarbrdf.fx"

float4 AvatarBrdfTapPS( SkinVSOutput input ) : SV_Target0
{
    AvatarBrdfSurface surface = GetAvatarBrdfSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( GetAvatarBrdfSpaceColor( surface, input.worldPosition, input.position.xy ), 1.0 );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinVS();
        PixelShader = compile ps_5_0 AvatarBrdfTapPS();
    }
}
`;

// Our linear BRDF, with the same tap.
const LINEAR_SOURCE = `
#include "skinnedavatarbrdflinear.fx"

float4 AvatarLinearTapPS( SkinVSOutput input ) : SV_Target0
{
    AvatarLinearSurface surface = GetAvatarLinearSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( GetAvatarLinearSpaceColor( surface, input.worldPosition, input.position.xy ), 1.0 );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinVS();
        PixelShader = compile ps_5_0 AvatarLinearTapPS();
    }
}
`;

/**
 * The shipped Main pixel stage, writing the sum its saturate takes: the ambient, the lights, the reflection and the
 * glow.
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

// Our transparent entry, with the same tap.
const TRANSPARENT_SOURCE = `
#include "skinnedavatarbrdf_transparent.fx"

float4 AvatarBrdfTransparentTapPS( SkinVSOutput input ) : SV_Target0
{
    AvatarBrdfSurface surface = GetAvatarBrdfSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( GetAvatarBrdfTransparentSpaceColor( surface, input.worldPosition, input.position.xy ), 1.0 );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinVS();
        PixelShader = compile ps_5_0 AvatarBrdfTransparentTapPS();
    }
}
`;

// The six inputs decoded as sRGB: the shipped side is fed these decoded.
const SRGB_CONSTANTS = [ "MaterialDiffuseColor", "MaterialSpecularColor", "MaterialCubeReflectionColor" ];
const SRGB_MAPS = [ "DiffuseMap", "SpecularMap", "ClothingReflectionCube" ];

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
// constants and textures; and the transparent entry's.
const ourSrgb = { constants: [], maps: [] };
const transparentSrgb = { constants: [], maps: [] };

// The lookup maps' size: 16 texels along N.L or N.V, one row per library ID.
const LOOKUP_W = 16;
const LOOKUP_H = 32;
// ClothingReflectionCube's face size; it has the full mip chain, 8 to 1.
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
 * One 8-bit map in three forms: ours, 8-bit and sRGB where our container flags it (name); the shipped side's, the same
 * bytes through an sRGB view, decoded as ours is (nameDecoded); and the stored values as floats (nameStored). Alpha is
 * never decoded.
 *
 * @param {Object<string, GPUTextureView>} maps The maps to add to.
 * @param {string} name The map.
 * @param {number} w The width.
 * @param {number} h The height.
 * @param {Uint8Array[]} levels Each mip level's bytes, rgba.
 * @param {{ layers?: number, dimension?: string }} [options] As texture's.
 */
function storedMap(maps, name, w, h, levels, options)
{
    const format = ourSrgb.maps.includes(name) ? "rgba8unorm-srgb" : "rgba8unorm";
    maps[name] = texture(format, w, h, levels, 4, options);
    maps[`${name}Decoded`] = texture("rgba8unorm-srgb", w, h, levels, 4, options);
    maps[`${name}Stored`] = texture("rgba32float", w, h, levels.map(level => Float32Array.from(level, b => b / 255)), 16, options);
}

/**
 * The per-pixel maps: NormalMap and CutMaskMap of the skins' set, both lookup maps random, and DiffuseMap,
 * SpecularMap and ClothingReflectionCube (every texel of every mip) as random bytes in the three forms of storedMap.
 *
 * @param {number} seed The hash seed.
 * @param {{ specular?: boolean }} options Whether SpecularMap has colour (else only its alpha).
 * @returns {import("./support/skinSpaceDawn.js").SkinMaps} The texture views by name.
 */
function makeMaps(seed, { specular = true } = {})
{
    const made = skinMaps(seed, { specular, normalAlpha: () => 1 });
    const { maps } = made;
    maps.FresnelLookupMap = lookupMap(seed + 30);
    maps.ColorNdotLLookupMap = lookupMap(seed + 31);
    const byte = v => Math.round(255 * v);
    const bytes = (count, fill) =>
    {
        const data = new Uint8Array(count * 4);
        for (let p = 0; p < count; p++) data.set(fill(p % W, Math.floor(p / W), p).map(byte), p * 4);
        return data;
    };
    const r = (x, y, k) => hash(x, y, seed + k);
    storedMap(maps, "DiffuseMap", W, H, [ bytes(W * H, (x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), r(x, y, 28) ]) ]);
    storedMap(maps, "SpecularMap", W, H, [ bytes(W * H, (x, y) => [ ...(specular ? [ r(x, y, 21), r(x, y, 22), r(x, y, 23) ] : [ 0, 0, 0 ]), 0.85 * r(x, y, 24) ]) ]);
    const levels = [];
    for (let size = CUBE_SIZE, level = 0; size >= 1; size >>= 1, level++)
    {
        levels.push(bytes(size * size * 6, (x, y, i) => [ 0.05 + 0.95 * hash(i, level, seed + 32), 0.05 + 0.95 * hash(i, level, seed + 33), 0.05 + 0.95 * hash(i, level, seed + 34), 1 ]));
    }
    storedMap(maps, "ClothingReflectionCube", CUBE_SIZE, CUBE_SIZE, levels, { layers: 6, dimension: "cube" });
    return made;
}

// The material as stored, the same on both sides but for the decode. The reflection is off, as by default.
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

// The reflection on: intensity, Fresnel power and gamma; the specular-map mask at 0.6, and a mip of
// trunc( 0.5 + 3 * ( 1 - gloss ) ), 0 to 3 across the pixels; a tint.
const REFLECTION = {
    MaterialCubeReflection: [ 0.8, 2.5, 1.7, 0 ],
    MaterialCubeReflectionControl: [ 0.6, 0.5, 3, 0 ],
    MaterialCubeReflectionColor: [ 0.9, 0.7, 0.5, 1 ]
};

// The shipped Main pixel stage's textures, t0 to t6: the three material maps and the cube, decoded, then the two
// lookup maps and CutMaskMap. The interior shadow cubes (t10, t11) are left to the harness's zero cube.
const SHIPPED_TEXTURES = [ "NormalMap", "SpecularMapDecoded", "DiffuseMapDecoded", "ClothingReflectionCubeDecoded", "FresnelLookupMap", "ColorNdotLLookupMap", "CutMaskMap" ];

const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: EFFECT, lit: "Main", source: SOURCE, tapShipped: tapSaturate, material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
const measured = [];

let linearTap;
// The transparent entry's Tap, Main and Shadow, each with its record pipeline.
const transparent = {};
if (!skip)
{
    const factory = session =>
    {
        const compiler = new CjsFxEffectCompilerWebGPU(session);
        return { Create: () => compiler.Create(), CompileEffect: (text, defines, result) => compiler.CompileEffect(text, defines, result) };
    };
    const defines = [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGPU)), new Macro("SHADERMODEL", "5") ];
    for (const [ file, flags ] of [ [ EFFECT_FILE, ourSrgb ], [ TRANSPARENT_FILE, transparentSrgb ] ])
    {
        const { bytes } = CompileEffectFile(file, { read: readLibraryFile, compilers: new Map([ [ Platform.PLATFORM_WEBGPU, factory ] ]), defines });
        const main = readEffectAnalysis(bytes, { source: file }).effectDescription.techniques.find(t => t.name === "Main").passes[0].stageInputs.find(s => s.stageType === 1);
        flags.constants = main.constants.filter(c => c.isSRGB).map(c => c.name);
        flags.maps = [ ...main.resources.values() ].filter(r => r.isSRGB).map(r => r.name);
    }

    const linear = compileOurs(LINEAR, LINEAR_SOURCE).get("Tap");
    linearTap = { technique: linear, pipeline: await pipeline(recordOursVS(linear.pixel), linear.pixel, { records: true }) };

    const techniques = compileOurs(TRANSPARENT, TRANSPARENT_SOURCE);
    for (const name of [ "Tap", "Main", "Shadow" ])
    {
        const technique = techniques.get(name);
        transparent[name] = { technique, pipeline: await pipeline(recordOursVS(technique.pixel), technique.pixel, { records: true }) };
    }
}

/**
 * A case fed with the sRGB decode: the shipped side the six inputs decoded by name; ours the stored constants, decoded where our
 * container flags them, and its overrides likewise.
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
 * Our colour against our linear BRDF's, both fed the case as ours is.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case, fed.
 * @param {Float32Array} b Our colour.
 * @returns {{ cases: number, nonFinite: number, identical: number, maxAbs: number, maxRel: number }} The comparison.
 */
async function againstLinear(c, b)
{
    const [ a ] = await draw(linearTap.pipeline, oursResources(linearTap.technique, c), { records: c.records });
    const r = { cases: 0, nonFinite: 0, identical: 0, maxAbs: 0, maxRel: 0 };
    for (let i = 0; i < W * H * 4; i++)
    {
        if (i % 4 === 3) continue;
        r.cases++;
        if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) { r.nonFinite++; continue; }
        if (a[i] === b[i]) r.identical++;
        const d = Math.abs(a[i] - b[i]), m = Math.max(Math.abs(a[i]), Math.abs(b[i]));
        r.maxAbs = Math.max(r.maxAbs, d);
        if (m > 1e-4) r.maxRel = Math.max(r.maxRel, d / m);
    }
    return r;
}

// ---------------------------------------------------------------- tests
test("our container flags sRGB the six inputs the decode covers, and no other material input", { skip }, () =>
{
    assert.deepEqual([ ...ourSrgb.constants ].sort(), [ ...SRGB_CONSTANTS ].sort());
    assert.deepEqual(ourSrgb.maps.filter(name => name !== "EveSpaceSceneEnvMap").sort(), [ ...SRGB_MAPS ].sort());
    assert.deepEqual([ ...transparentSrgb.constants ].sort(), [ ...SRGB_CONSTANTS ].sort(), "the transparent entry's constants");
    assert.deepEqual(transparentSrgb.maps.filter(name => name !== "EveSpaceSceneEnvMap").sort(), [ ...SRGB_MAPS ].sort(), "the transparent entry's maps");
});

test("with no specular colour, our diffuse matches the shipped stage's fed decoded values to 1e-6, lit from in front and from behind", { skip }, async () =>
{
    for (const [ seed, make, light, cull ] of [ [ 101, litCase, LIGHTS[0], 1 ], [ 202, behindCase, LIGHTS[1], -1 ] ])
    {
        const c = fed(make(seed, { light, cull, specular: false }));
        const { all } = await drawLit(c);
        measured.push([ make === litCase ? "diffuse, in front" : "diffuse, behind", seed, { ...all, facingAway: facingAway(c) } ]);
        assert.equal(all.cases, W * H);
        assert.equal(all.covOnlyOne, 0);
        assert.equal(all.nonFinite, 0);
        assert.ok(all.maxAbs <= DIFFUSE_TOLERANCE, `diffuse differs by ${all.maxAbs}`);
    }
});

const LIT_CASES = [
    [ 303, litCase, { light: LIGHTS[0], cull: 1 } ],
    [ 404, behindCase, { light: LIGHTS[1], cull: -1, material: { SkinGlowThreshold: [ 0.6 ], TransformUV0: [ 0.1, -0.2, 1.3, 0.9 ] } } ]
];

test("our diffuse and specular match the shipped stage's fed decoded values to 2e-5 relative, in front and behind, with glow and a UV transform; our linear BRDF gives ours", { skip }, async () =>
{
    for (const [ seed, make, options ] of LIT_CASES)
    {
        const c = fed(make(seed, options));
        const { all, b } = await drawLit(c);
        const away = facingAway(c);
        const linear = await againstLinear(c, b);
        measured.push([ make === litCase ? "lit, in front" : "lit, behind", seed, { ...all, facingAway: away } ], [ make === litCase ? "linear BRDF, in front" : "linear BRDF, behind", seed, linear ]);
        assert.equal(all.cases, W * H);
        assert.equal(all.nonFinite, 0);
        assert.ok(all.maxRel <= 2e-5 && all.maxAbs <= 1e-5, `largest differences ${all.maxRel} relative, ${all.maxAbs} absolute`);
        // The behind case lights most pixels from behind their interpolated normal; the front case few.
        assert.ok(make === litCase ? away < W * H / 4 : away > W * H / 2, `${away} pixels face away`);
        assert.equal(linear.nonFinite, 0);
        assert.ok(linear.maxRel <= 1e-6 && linear.maxAbs <= 1e-6, `against the linear BRDF: ${linear.maxRel} relative, ${linear.maxAbs} absolute`);
    }
});

test("the decode matters: the shipped stage fed the stored maps or the stored constants differs from ours", { skip }, async () =>
{
    const c = fed(litCase(303, { material: REFLECTION }));
    const storedMaps = { ...c.maps, SpecularMapDecoded: c.maps.SpecularMapStored, DiffuseMapDecoded: c.maps.DiffuseMapStored, ClothingReflectionCubeDecoded: c.maps.ClothingReflectionCubeStored };
    const maps = (await drawLit({ ...c, maps: storedMaps })).all;
    const constants = (await drawLit({ ...c, material: { ...MATERIAL, ...REFLECTION } })).all;
    measured.push([ "shipped fed the stored maps", 303, maps ], [ "shipped fed the stored constants", 303, constants ]);
    for (const [ name, r ] of [ [ "maps", maps ], [ "constants", constants ] ])
    {
        assert.equal(r.nonFinite, 0, name);
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}`);
    }
});

test("the cube reflection matches the shipped stage's to 2e-5 relative when on, and is not added when its intensity is 0 or below; our linear BRDF gives ours", { skip }, async () =>
{
    for (const [ seed, make, light, cull ] of [ [ 505, litCase, LIGHTS[0], 1 ], [ 515, behindCase, LIGHTS[1], -1 ] ])
    {
        const c = make(seed, { light, cull, material: REFLECTION });
        const fedOn = fed(c);
        const drawn = await drawLit(fedOn);
        const on = drawn.all;
        const linear = await againstLinear(fedOn, drawn.b);
        // Ours without the reflection, against the shipped stage with it: the reflection reaches the colour.
        const without = (await drawLit(fed(c, { MaterialCubeReflection: [ 0, 2.5, 1.7, 0 ] }))).all;
        // Ours with its mip bias one higher: the mip reaches the colour.
        const mip = (await drawLit(fed(c, { MaterialCubeReflectionControl: [ 0.6, 1.5, 3, 0 ] }))).all;
        // Both sides with a negative intensity: no reflection on either.
        const negative = (await drawLit(fed({ ...c, material: { ...REFLECTION, MaterialCubeReflection: [ -0.5, 2.5, 1.7, 0 ] } }))).all;
        measured.push([ "reflection on", seed, on ], [ "linear BRDF, reflection on", seed, linear ], [ "reflection removed from ours", seed, without ], [ "reflection mip bias raised in ours", seed, mip ], [ "reflection intensity -0.5", seed, negative ]);
        for (const [ name, r ] of [ [ "on", on ], [ "negative", negative ] ])
        {
            assert.equal(r.cases, W * H, name);
            assert.equal(r.nonFinite, 0, name);
            assert.ok(r.maxRel <= 2e-5 && r.maxAbs <= 1e-5, `${name}: largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
        }
        assert.ok(without.maxRel > 1e-2 && without.overSpecular > 100, `without: ${without.maxRel}`);
        assert.ok(mip.maxRel > 1e-2 && mip.overSpecular > 100, `mip: ${mip.maxRel}`);
        assert.equal(linear.nonFinite, 0);
        assert.ok(linear.maxRel <= 1e-6 && linear.maxAbs <= 1e-6, `against the linear BRDF: ${linear.maxRel} relative, ${linear.maxAbs} absolute`);
    }
});

test("negative controls: our library row moved, our lobe powers swapped, our view mirrored, our sun turned, or our colour constants left undecoded, differ from the shipped stage", { skip }, async () =>
{
    const c = litCase(303);
    assert.equal((await drawLit(fed(c))).all.overSpecular, 0);
    const row = (await drawLit(fed(c, { MaterialLibraryID: [ 17, 0, 0, 0 ] }))).all;
    const swapped = (await drawLit(fed(c, { MaterialSpecularCurve: [ 40, 6, 0.6, 0.5 ] }))).all;
    const mirrored = (await drawLit({ ...fed(c), oursCull: -1 })).all;
    const turned = (await drawLit({ ...fed(c), sunDirection: direction(LIGHTS[1]) })).all;
    const undecoded = (await drawLit({ ...fed(c), ours: MATERIAL })).all;
    const controls = [ [ "row", row ], [ "powers swapped", swapped ], [ "mirrored", mirrored ], [ "turned", turned ], [ "undecoded", undecoded ] ];
    for (const [ name, r ] of controls)
    {
        measured.push([ name, 303, r ]);
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}`);
    }
});

test("Main and Depth discard the pixels the shipped Main discards, and Shadow those the shipped Shadow discards", { skip }, async () =>
{
    const { maps } = makeMaps(606);
    const records = makeRecords(606, direction(LIGHTS[0]));
    const covered = target => Array.from({ length: W * H }, (_, p) => target[p * 4] !== SENTINEL);
    const count = mask => mask.filter(Boolean).length;
    // Over all the settings, how many pixels the clipped draws kept and discarded, so the comparisons are not empty.
    const totals = { mainKept: 0, mainDiscarded: 0, shadowKept: 0, shadowDiscarded: 0 };
    for (const DecalClip of [ 0, 1 ])
    {
        for (const CutMaskInfluence of [ 0, 0.35, 1, 1.4 ])
        {
            const material = { DecalClip: [ DecalClip ], CutMaskInfluence: [ CutMaskInfluence ] };
            const c = fed({ light: LIGHTS[0], cull: 1, maps, material });
            const label = `DecalClip ${DecalClip}, CutMaskInfluence ${CutMaskInfluence}`;

            const [ shippedMain ] = await draw(pipelines.shippedMain, shippedResources(shipped.get("Main"), c), { records });
            const [ oursMain ] = await draw(pipelines.oursMain, oursResources(ours.get("Main"), c), { records });
            const [ oursDepth ] = await draw(pipelines.oursDepth, oursResources(ours.get("Depth"), c), { records });
            assert.deepEqual(covered(oursMain), covered(shippedMain), `Main, ${label}`);
            assert.deepEqual(covered(oursDepth), covered(shippedMain), `Depth, ${label}`);
            const kept = count(covered(shippedMain));
            if (DecalClip)
            {
                totals.mainKept += kept;
                totals.mainDiscarded += W * H - kept;
            }
            else
            {
                assert.equal(kept, W * H, `Main keeps ${kept}, ${label}`);
            }

            const shadowBound = { "pixel:cb0": uniformBuffer(localConstants(shipped.get("Shadow"), shipped.get("Shadow").pixel, material)), cb2: uniformBuffer(registers(15, { 14: [ 0, 0, 1, 10 ] })), t0: maps.CutMaskMap };
            const [ shippedShadow ] = await draw(pipelines.shippedShadow, shadowBound, { records });
            const [ oursShadow ] = await draw(pipelines.oursShadow, oursResources(ours.get("Shadow"), c), { records });
            assert.deepEqual(covered(oursShadow), covered(shippedShadow), `Shadow, ${label}`);
            const cast = count(covered(shippedShadow));
            if (DecalClip)
            {
                totals.shadowKept += cast;
                totals.shadowDiscarded += W * H - cast;
            }
            else
            {
                assert.equal(cast, W * H, `Shadow keeps ${cast}, ${label}`);
            }
        }
    }
    measured.push([ "coverage", 606, totals ]);
    for (const [ name, value ] of Object.entries(totals)) assert.ok(value > 1000, `${name} ${value}`);
});

/**
 * Two colour targets compared over their colour channels.
 *
 * @param {Float32Array} a One colour.
 * @param {Float32Array} b The other.
 * @returns {{ cases: number, nonFinite: number, maxAbs: number, maxRel: number }} The comparison.
 */
function differences(a, b)
{
    const r = { cases: 0, nonFinite: 0, maxAbs: 0, maxRel: 0 };
    for (let i = 0; i < W * H * 4; i++)
    {
        if (i % 4 === 3) continue;
        r.cases++;
        if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) { r.nonFinite++; continue; }
        const d = Math.abs(a[i] - b[i]), m = Math.max(Math.abs(a[i]), Math.abs(b[i]));
        r.maxAbs = Math.max(r.maxAbs, d);
        if (m > 1e-4) r.maxRel = Math.max(r.maxRel, d / m);
    }
    return r;
}

test("the transparent entry's colour matches the shipped stage's fed decoded values to 2e-5 relative, in front and behind, with glow, a UV transform and the cube reflection", { skip }, async () =>
{
    for (const [ seed, make, options ] of [ ...LIT_CASES, [ 505, litCase, { light: LIGHTS[0], cull: 1, material: REFLECTION } ] ])
    {
        const c = fed(make(seed, options));
        const { a } = await drawLit(c);
        const [ t ] = await draw(transparent.Tap.pipeline, oursResources(transparent.Tap.technique, c), { records: c.records });
        const r = differences(a, t);
        measured.push([ "transparent entry", seed, r ]);
        assert.equal(r.nonFinite, 0);
        assert.ok(r.maxRel <= 2e-5 && r.maxAbs <= 1e-5, `largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
    }
});

test("the transparent entry's Main discards the pixels the shipped Main discards and writes its alpha where ours writes 1, and its Shadow discards as the shipped Shadow", { skip }, async () =>
{
    const { maps } = makeMaps(606);
    const records = makeRecords(606, direction(LIGHTS[0]));
    const covered = target => Array.from({ length: W * H }, (_, p) => target[p * 4] !== SENTINEL);
    const count = mask => mask.filter(Boolean).length;
    // Over all the settings, how many pixels the clipped draws kept, discarded and blended, so the comparisons are not
    // empty.
    const totals = { mainKept: 0, mainDiscarded: 0, mainPartial: 0, shadowKept: 0, shadowDiscarded: 0 };
    // The largest difference between the transparent entry's Main alpha and the shipped Main's where both drew; and
    // the smallest alpha ours writes.
    let alphaError = 0, oursAlpha = 1;
    for (const DecalClip of [ 0, 1 ])
    {
        for (const CutMaskInfluence of [ 0, 0.35, 1, 1.4 ])
        {
            const material = { DecalClip: [ DecalClip ], CutMaskInfluence: [ CutMaskInfluence ] };
            const c = fed({ light: LIGHTS[0], cull: 1, maps, material });
            const label = `DecalClip ${DecalClip}, CutMaskInfluence ${CutMaskInfluence}`;

            const [ shippedMain ] = await draw(pipelines.shippedMain, shippedResources(shipped.get("Main"), c), { records });
            const [ oursMain ] = await draw(pipelines.oursMain, oursResources(ours.get("Main"), c), { records });
            const [ transparentMain ] = await draw(transparent.Main.pipeline, oursResources(transparent.Main.technique, c), { records });
            assert.deepEqual(covered(transparentMain), covered(shippedMain), `Main, ${label}`);
            for (let p = 0; p < W * H; p++)
            {
                if (shippedMain[p * 4] === SENTINEL) continue;
                alphaError = Math.max(alphaError, Math.abs(transparentMain[p * 4 + 3] - shippedMain[p * 4 + 3]));
                oursAlpha = Math.min(oursAlpha, oursMain[p * 4 + 3]);
                if (shippedMain[p * 4 + 3] < 0.99) totals.mainPartial++;
            }
            const kept = count(covered(shippedMain));
            totals.mainKept += kept;
            totals.mainDiscarded += W * H - kept;

            const shadowBound = { "pixel:cb0": uniformBuffer(localConstants(shipped.get("Shadow"), shipped.get("Shadow").pixel, material)), cb2: uniformBuffer(registers(15, { 14: [ 0, 0, 1, 10 ] })), t0: maps.CutMaskMap };
            const [ shippedShadow ] = await draw(pipelines.shippedShadow, shadowBound, { records });
            const [ transparentShadow ] = await draw(transparent.Shadow.pipeline, oursResources(transparent.Shadow.technique, c), { records });
            assert.deepEqual(covered(transparentShadow), covered(shippedShadow), `Shadow, ${label}`);
            const cast = count(covered(shippedShadow));
            totals.shadowKept += cast;
            totals.shadowDiscarded += W * H - cast;
        }
    }
    measured.push([ "transparent coverage", 606, totals ], [ "transparent Main alpha", 606, alphaError ], [ "our smallest Main alpha", 606, oursAlpha ]);
    for (const [ name, value ] of Object.entries(totals)) assert.ok(value > 1000, `${name} ${value}`);
    assert.ok(alphaError <= 1e-6, `Main alpha differs by ${alphaError}`);
    assert.equal(oursAlpha, 1);
});

test("report the measured differences", { skip }, () =>
{
    for (const [ name, seed, r ] of measured) console.log(`# ${name} ${seed}: ${JSON.stringify(r)}`);
});
