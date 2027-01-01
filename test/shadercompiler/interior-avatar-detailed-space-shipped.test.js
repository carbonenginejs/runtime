// The V5 space detailed gamma BRDF (custom/interior/skinnedavatarbrdf_detailed.fx) against the shipped
// res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdf_detailed.sm_depth, translated to WGSL by the
// format reader, on Dawn through support/skinSpaceDawn.js, as the gamma entry's test does
// (interior-avatar-brdf-space-shipped.test.js).
//
// - sRGB decode: as in the gamma test, the shipped side is fed the decoded values of the inputs our container flags
//   sRGB: DiffuseMap, SpecularMap and ClothingReflectionCube through sRGB views, and MaterialSpecularColor and
//   MaterialCubeReflectionColor raised to 2.2. NormalDetailMap is flagged on neither side, so both read it as stored.
// - The BRDF: one light on both sides, as in the gamma test, with a random NormalDetailMap and NormalDetailStrength
//   and NormalDetailTiling away from their defaults. The tiling wraps the detail map about three times across the
//   pixels, so both sides sample it with a wrapping sampler, as the shipped GlowMapSampler and ours wrap.
// - Untinted: neither Main pixel stage takes MaterialDiffuseColor, a non-white one is fed to both sides in every case,
//   and changing it changes neither side's colour.
// - The detail map matters: a strength of 0 and of 1 differ, on both sides, and ours matches the shipped at each.
// - The cube reflection on, off and negative.
// - Negative controls change one input of ours, the detail strength and tiling included, and must differ.
// - No clip: with DecalClip 1 and a cut mask of zeros, the shipped Main and Shadow, and our Main, Depth and Shadow,
//   cover every pixel. Neither container's Main or Shadow takes DecalClip.
// - The vertex stages: the shipped Main takes no second texture-coordinate set, and our Main and Depth take theirs
//   (SkinUV0VS, SkinUV0DepthVS); on a skinned grid both give the shipped Main's varyings, with 0 in
//   TEXCOORD0.zw. The shipped Shadow takes the skins' stage with the second set, as ours does (SkinVertex.fxh), and
//   Picking (SkinPicking.fxh) is the shipped space V5 Picking's; their own tests cover them.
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
    W, H, SENTINEL, DIFFUSE_TOLERANCE, LIGHTS, direction, hash, texture, skinMaps, makeRecords, setup, litCase,
    draw, pipeline, uniformBuffer, registers, localConstants, shippedResources, oursResources,
    makeGrid, GRID_LAYOUT, sceneRegisters, dumpPS, SHIPPED_VARYINGS, OURS_VARYINGS
} from "./support/skinSpaceDawn.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarbrdf_detailed.sm_depth";
const EFFECT_FILE = "/custom/interior/skinnedavatarbrdf_detailed.fx";
const EFFECT = "/custom/interior/interior-avatar-detailed-space-tap.fx";

// Our effect, plus a technique whose pixel stage writes the colour Main has before fog and output.
const SOURCE = `
#include "skinnedavatarbrdf_detailed.fx"

float4 AvatarBrdfTapPS( SkinVSOutput input ) : SV_Target0
{
    AvatarBrdfSurface surface = GetAvatarBrdfSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    return float4( GetAvatarBrdfSpaceColor( surface, input.worldPosition, input.position.xy ), 1.0 );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinUV0VS();
        PixelShader = compile ps_5_0 AvatarBrdfTapPS();
    }
}
`;

/**
 * The shipped Main pixel stage, writing the sum its saturate takes: the lights, the reflection and the glow.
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

// The five inputs decoded as sRGB: the shipped side is fed these decoded.
const SRGB_CONSTANTS = [ "MaterialSpecularColor", "MaterialCubeReflectionColor" ];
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

// Our container's Main pixel stage, read from the compiled container as the runtime reads it: its sRGB flags, and the
// names of its constants and textures.
const ourSrgb = { constants: [], maps: [] };
const ourMain = { constants: [], maps: [] };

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
 * One 8-bit map in two forms: ours, 8-bit and sRGB where our container flags it (name); and the shipped side's, the
 * same bytes through an sRGB view, decoded as ours is (nameDecoded). Alpha is never decoded.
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
}

/**
 * A W by H map of random float texels, alpha 1.
 *
 * @param {number} seed The hash seed.
 * @returns {GPUTextureView} The view.
 */
function randomMap(seed)
{
    const data = new Float32Array(W * H * 4);
    for (let p = 0; p < W * H; p++)
    {
        const x = p % W, y = Math.floor(p / W);
        data.set([ hash(x, y, seed), hash(x, y, seed + 1), hash(x, y, seed + 2), 1 ], p * 4);
    }
    return texture("rgba32float", W, H, data, 16);
}

/**
 * The per-pixel maps: NormalMap and CutMaskMap of the skins' set, both lookup maps random, NormalDetailMap random, and
 * DiffuseMap, SpecularMap and ClothingReflectionCube (every texel of every mip) as random bytes in the two forms of
 * storedMap.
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
    maps.NormalDetailMap = randomMap(seed + 35);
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

// The material as stored, the same on both sides but for the decode. MaterialDiffuseColor is not white, so a tint would
// show; the detail strength and tiling are away from their defaults (1 and 8); the reflection is off, as by default.
const MATERIAL = {
    MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 1 ],
    MaterialSpecularCurve: [ 6, 40, 0.6, 0.5 ],
    MaterialCutoutColor: [ 0.6, 0.3, 0.2, 1.6 ],
    MaterialSpecularFactors: [ 0.7, 0.9, 0.3, 0 ],
    SkinGlowSpecularAlpha: [ 0.4 ],
    SkinGlowColor: [ 0.7, 0.4, 0.2, 1 ],
    MaterialSpecularColor: [ 0.8, 0.7, 0.6, 1 ],
    MaterialLibraryID: [ 5, 0, 0, 0 ],
    NormalDetailStrength: [ 0.6 ],
    NormalDetailTiling: [ 2.75 ]
};

// The reflection on: intensity, Fresnel power and gamma; the specular-map mask at 0.6, and a mip of
// trunc( 0.5 + 3 * ( 1 - gloss ) ), 0 to 3 across the pixels; a tint.
const REFLECTION = {
    MaterialCubeReflection: [ 0.8, 2.5, 1.7, 0 ],
    MaterialCubeReflectionControl: [ 0.6, 0.5, 3, 0 ],
    MaterialCubeReflectionColor: [ 0.9, 0.7, 0.5, 1 ]
};

// The shipped Main pixel stage's textures, t0 to t7: NormalMap, NormalDetailMap, the three material maps and the cube,
// decoded, the two lookup maps and CutMaskMap. The interior shadow cubes (t10, t11) are left to the harness's zero cube.
const SHIPPED_TEXTURES = [ "NormalMap", "NormalDetailMap", "SpecularMapDecoded", "DiffuseMapDecoded", "ClothingReflectionCubeDecoded", "FresnelLookupMap", "ColorNdotLLookupMap", "CutMaskMap" ];

const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: EFFECT, lit: "Main", source: SOURCE, tapShipped: tapSaturate, material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
const measured = [];

// The shipped Main pixel stage's constant names, and a nearest sampler that wraps, for the tiled detail map.
let shippedMainConstants = [];
let wrap;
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
    ourMain.maps = [ ...main.resources.values() ].map(r => r.name);
    shippedMainConstants = shipped.get("Main").constants.map(c => c.name);
    wrap = (await getDevice()).createSampler({ magFilter: "nearest", minFilter: "nearest", mipmapFilter: "nearest", addressModeU: "repeat", addressModeV: "repeat" });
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
 * Draws one case through the tapped shipped stage and our tap, as the harness's drawLit does, with the detail map's
 * sampler wrapping on both sides: the shipped stage's s0 and our GlowMapSampler, which also serve NormalMap,
 * SpecularMap and CutMaskMap at coordinates inside [0, 1].
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @returns {Promise<{ all: import("./support/skinSpaceDawn.js").SkinComparison, a: Float32Array, b: Float32Array }>}
 *   The comparison and both colours.
 */
async function drawLit(c)
{
    const [ a ] = await draw(pipelines.shippedTap, { ...shippedResources(shipped.get("Main"), c), "pixel:s0": wrap }, { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, { ...oursResources(ours.get("Tap"), c), "pixel:GlowMapSampler": wrap }, { records: c.records });
    return { all: compare(a, b), a, b };
}

/**
 * A case fed with the sRGB decode: the shipped side the five inputs decoded by name; ours the stored constants,
 * decoded where our container flags them, and its overrides likewise.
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

// ---------------------------------------------------------------- tests
test("our container flags sRGB the five inputs the decode covers, and neither Main pixel stage takes MaterialDiffuseColor or DecalClip", { skip }, () =>
{
    assert.deepEqual([ ...ourSrgb.constants ].sort(), [ ...SRGB_CONSTANTS ].sort());
    assert.deepEqual(ourSrgb.maps.filter(name => name !== "EveSpaceSceneEnvMap").sort(), [ ...SRGB_MAPS ].sort());
    for (const [ side, names ] of [ [ "ours", ourMain.constants ], [ "shipped", shippedMainConstants ] ])
    {
        for (const name of [ "MaterialDiffuseColor", "DecalClip" ]) assert.ok(!names.includes(name), `${side} takes ${name}`);
        for (const name of [ "NormalDetailStrength", "NormalDetailTiling" ]) assert.ok(names.includes(name), `${side} lacks ${name}`);
    }
    assert.ok(ourMain.maps.includes("NormalDetailMap"));
});

test("with no specular colour, our diffuse matches the shipped stage's fed decoded values to 1e-6, lit from in front and from behind", { skip }, async () =>
{
    for (const [ seed, make, light, cull ] of [ [ 101, litCase, LIGHTS[0], 1 ], [ 202, behindCase, LIGHTS[1], -1 ] ])
    {
        const c = fed(make(seed, { light, cull, specular: false }));
        const { all } = await drawLit(c);
        measured.push([ make === litCase ? "diffuse, in front" : "diffuse, behind", seed, all ]);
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

test("our diffuse and specular match the shipped stage's fed decoded values to 2e-5 relative, in front and behind, with glow and a UV transform", { skip }, async () =>
{
    for (const [ seed, make, options ] of LIT_CASES)
    {
        const c = fed(make(seed, options));
        const { all } = await drawLit(c);
        measured.push([ make === litCase ? "lit, in front" : "lit, behind", seed, all ]);
        assert.equal(all.cases, W * H);
        assert.equal(all.nonFinite, 0);
        assert.ok(all.maxRel <= 2e-5 && all.maxAbs <= 1e-5, `largest differences ${all.maxRel} relative, ${all.maxAbs} absolute`);
    }
});

test("untinted: changing MaterialDiffuseColor changes neither side's colour", { skip }, async () =>
{
    const c = litCase(303);
    const tinted = await drawLit(fed(c));
    const other = await drawLit(fed({ ...c, material: { MaterialDiffuseColor: [ 0.2, 0.5, 0.9, 0.4 ] } }));
    const shippedSame = compare(tinted.a, other.a), oursSame = compare(tinted.b, other.b);
    measured.push([ "MaterialDiffuseColor changed, shipped", 303, shippedSame ], [ "MaterialDiffuseColor changed, ours", 303, oursSame ]);
    for (const [ name, r ] of [ [ "shipped", shippedSame ], [ "ours", oursSame ] ])
    {
        assert.equal(r.cases, W * H, name);
        assert.equal(r.maxAbs, 0, `${name} differs by ${r.maxAbs}`);
    }
});

test("the detail map matters: strength 0 and strength 1 differ on both sides, and ours matches the shipped stage's at each", { skip }, async () =>
{
    const c = litCase(303);
    const none = await drawLit(fed({ ...c, material: { NormalDetailStrength: [ 0 ] } }));
    const full = await drawLit(fed({ ...c, material: { NormalDetailStrength: [ 1 ] } }));
    const shippedMoved = compare(none.a, full.a), oursMoved = compare(none.b, full.b);
    measured.push([ "strength 0", 303, none.all ], [ "strength 1", 303, full.all ], [ "strength 0 against 1, shipped", 303, shippedMoved ], [ "strength 0 against 1, ours", 303, oursMoved ]);
    for (const [ name, r ] of [ [ "strength 0", none.all ], [ "strength 1", full.all ] ])
    {
        assert.equal(r.cases, W * H, name);
        assert.equal(r.nonFinite, 0, name);
        assert.ok(r.maxRel <= 2e-5 && r.maxAbs <= 1e-5, `${name}: largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
    }
    for (const [ name, r ] of [ [ "shipped", shippedMoved ], [ "ours", oursMoved ] ])
    {
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}`);
    }
});

test("the cube reflection matches the shipped stage's to 2e-5 relative when on, and is not added when its intensity is 0 or below", { skip }, async () =>
{
    for (const [ seed, make, light, cull ] of [ [ 505, litCase, LIGHTS[0], 1 ], [ 515, behindCase, LIGHTS[1], -1 ] ])
    {
        const c = make(seed, { light, cull, material: REFLECTION });
        const on = (await drawLit(fed(c))).all;
        // Ours without the reflection, against the shipped stage with it: the reflection reaches the colour.
        const without = (await drawLit(fed(c, { MaterialCubeReflection: [ 0, 2.5, 1.7, 0 ] }))).all;
        // Ours with its mip bias one higher: the mip reaches the colour.
        const mip = (await drawLit(fed(c, { MaterialCubeReflectionControl: [ 0.6, 1.5, 3, 0 ] }))).all;
        // Both sides with a negative intensity: no reflection on either.
        const negative = (await drawLit(fed({ ...c, material: { ...REFLECTION, MaterialCubeReflection: [ -0.5, 2.5, 1.7, 0 ] } }))).all;
        measured.push([ "reflection on", seed, on ], [ "reflection removed from ours", seed, without ], [ "reflection mip bias raised in ours", seed, mip ], [ "reflection intensity -0.5", seed, negative ]);
        for (const [ name, r ] of [ [ "on", on ], [ "negative", negative ] ])
        {
            assert.equal(r.cases, W * H, name);
            assert.equal(r.nonFinite, 0, name);
            assert.ok(r.maxRel <= 2e-5 && r.maxAbs <= 1e-5, `${name}: largest differences ${r.maxRel} relative, ${r.maxAbs} absolute`);
        }
        assert.ok(without.maxRel > 1e-2 && without.overSpecular > 100, `without: ${without.maxRel}`);
        assert.ok(mip.maxRel > 1e-2 && mip.overSpecular > 100, `mip: ${mip.maxRel}`);
    }
});

test("negative controls: our detail strength or tiling changed, our library row moved, our lobe powers swapped, our view mirrored, our sun turned, or our colour constants left undecoded, differ from the shipped stage", { skip }, async () =>
{
    const c = litCase(303);
    assert.equal((await drawLit(fed(c))).all.overSpecular, 0);
    const strength = (await drawLit(fed(c, { NormalDetailStrength: [ 0.9 ] }))).all;
    const tiling = (await drawLit(fed(c, { NormalDetailTiling: [ 3.25 ] }))).all;
    const row = (await drawLit(fed(c, { MaterialLibraryID: [ 17, 0, 0, 0 ] }))).all;
    const swapped = (await drawLit(fed(c, { MaterialSpecularCurve: [ 40, 6, 0.6, 0.5 ] }))).all;
    const mirrored = (await drawLit({ ...fed(c), oursCull: -1 })).all;
    const turned = (await drawLit({ ...fed(c), sunDirection: direction(LIGHTS[1]) })).all;
    const undecoded = (await drawLit({ ...fed(c), ours: MATERIAL })).all;
    const controls = [ [ "detail strength", strength ], [ "detail tiling", tiling ], [ "row", row ], [ "powers swapped", swapped ], [ "mirrored", mirrored ], [ "turned", turned ], [ "undecoded", undecoded ] ];
    for (const [ name, r ] of controls)
    {
        measured.push([ name, 303, r ]);
        assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel}`);
    }
});

test("no clip: with DecalClip 1 and a cut mask of zeros, the shipped Main and Shadow and our Main, Depth and Shadow cover every pixel", { skip }, async () =>
{
    const { maps } = makeMaps(606);
    maps.CutMaskMap = texture("rgba32float", W, H, new Float32Array(W * H * 4), 16);
    const records = makeRecords(606, direction(LIGHTS[0]));
    const covered = target =>
    {
        let count = 0;
        for (let p = 0; p < W * H; p++) if (target[p * 4] !== SENTINEL) count++;
        return count;
    };
    for (const CutMaskInfluence of [ 0, 0.35, 1, 1.4 ])
    {
        const material = { DecalClip: [ 1 ], CutMaskInfluence: [ CutMaskInfluence ] };
        const c = fed({ light: LIGHTS[0], cull: 1, maps, material });
        const [ shippedMain ] = await draw(pipelines.shippedMain, shippedResources(shipped.get("Main"), c), { records });
        const [ oursMain ] = await draw(pipelines.oursMain, oursResources(ours.get("Main"), c), { records });
        const [ oursDepth ] = await draw(pipelines.oursDepth, oursResources(ours.get("Depth"), c), { records });
        const shadowBound = { "pixel:cb0": uniformBuffer(localConstants(shipped.get("Shadow"), shipped.get("Shadow").pixel, material)), cb2: uniformBuffer(registers(15, { 14: [ 0, 0, 1, 10 ] })), t0: maps.CutMaskMap };
        const [ shippedShadow ] = await draw(pipelines.shippedShadow, shadowBound, { records });
        // Our Shadow pixel stage takes no constants and no textures.
        const [ oursShadow ] = await draw(pipelines.oursShadow, {}, { records });
        const counts = { shippedMain: covered(shippedMain), shippedShadow: covered(shippedShadow), oursMain: covered(oursMain), oursDepth: covered(oursDepth), oursShadow: covered(oursShadow) };
        measured.push([ `coverage, CutMaskInfluence ${CutMaskInfluence}`, 606, counts ]);
        for (const [ name, count ] of Object.entries(counts)) assert.equal(count, W * H, `${name}, CutMaskInfluence ${CutMaskInfluence}`);
    }
});

// ---------------------------------------------------------------- vertex stages on a skinned grid
test("our Main and Depth vertex stages give the shipped Main's varyings on a skinned grid, with 0 in TEXCOORD0.zw", { skip }, async () =>
{
    const grid = makeGrid();
    const scene = sceneRegisters();
    const transform = [ 0.1, -0.2, 1.3, 0.9 ];
    const rows = (matrix, first) => Object.fromEntries(matrix.map((r, i) => [ first + i, r ]));

    const shippedBound = {
        "vertex:cb0": uniformBuffer(registers(1, { 0: transform })),
        cb1: uniformBuffer(registers(10, { ...rows(scene.inverseView, 0), ...rows(scene.viewProjection, 6) })),
        cb3: uniformBuffer(registers(212, { ...scene.joints, ...rows(scene.world, 207) }))
    };
    const lastJoints = Object.fromEntries(Object.entries(scene.joints).map(([ r, v ]) => [ 240 + +r, v ]));
    const oursBound = {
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
        const a = await draw(await pipeline(shipped.get("Main").vertex, dumpPS(SHIPPED_VARYINGS, names), { buffers: GRID_LAYOUT, targets: 2 }), shippedBound, geometry);
        const sides = [ await draw(await pipeline(ours.get("Main").vertex, dumpPS(OURS_VARYINGS, names), { buffers: GRID_LAYOUT, targets: 2 }), oursBound, geometry) ];
        if (names[0] !== "e") sides.push(await draw(await pipeline(ours.get("Depth").vertex, dumpPS(DEPTH_VARYINGS, names), { buffers: GRID_LAYOUT, targets: 2 }), oursBound, geometry));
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
    for (const [ name, seed, r ] of measured) console.log(`# ${name} ${seed}: ${JSON.stringify(r)}`);
});
