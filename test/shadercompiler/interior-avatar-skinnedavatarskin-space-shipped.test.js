// The V5 space entry of the older avatar skin (custom/interior/skinnedavatarskin.fx, AvatarOldSkinSurface.fxh)
// against the shipped res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarskin.sm_depth, translated to
// WGSL by the format reader, on Dawn through support/skinSpaceDawn.js.
//
// The shipped Main pixel stage lights with its own sun, the scene ambient and the interior's point-light loop, and
// writes the colour as it is: no fog, saturate or gamma, so it is compared untapped. Ours takes the response from
// AvatarOldSkinSurface.fxh and the light sources from V5, so the two are compared term by term: our tap (a test
// technique) adds the ambient as GetAvatarSpaceAmbient gives it, the sun and one light through GetAvatarOldSkinLight,
// with their directions and colours given as constants.
//
// - The shipped side's terms are isolated: one interior light whose attenuation and spot terms are exactly 1 (radius
//   1e6, falloff 64, the harness's cone) and whose first-light cube shadow is exactly 1 (ShadowCubeMap0 a cube of
//   ones); no light at all (count 0) where the sun or the ambient is compared; the sun's or the ambient's colour 0
//   where it is not.
// - sRGB decode: ours decodes DiffuseMap, SpecularMap, MaterialDiffuseColor and MaterialSpecularColor (Tr2sRGB), which
//   the shipped container does not flag; the shipped side is fed their decoded values, as the gamma and detailed tests
//   do: the maps through sRGB views of the same bytes, the colours raised to 2.2. The lookup maps are decoded on
//   neither side.
// - The lookup maps: FresnelLookupMap is read at ( |N.V|, 0.015625 ) and SssColorLookupMap at ( |N.V|, 0 ), both in
//   row 0 of the 32-row maps here. The harness binds a nearest sampler to both sides' lookup sampler (its layouts are
//   non-filtering), so the linear filter along |N.V| is not compared, only the coordinates and the rows.
// - The cases: one local light (in front and behind); the sun alone; the ambient alone, added raw on both sides with a
//   non-white albedo; the scatter mattering (SssStrength 0 against 0.8, with a normal map that turns the normal from
//   the geometry's); the cutout (MaterialCutoutColor.a 0 and 1.6 over a varied DiffuseMap.a).
// - Negative controls change one input of ours (SssStrength, the Fresnel lookup row, the curve, the factors, the decode)
//   and must differ.
// - No clip: the shipped Main and our Main and Depth cover every pixel. Neither container has a Shadow technique.
// - The vertex stages: our Main and Depth (SkinUV0VS, SkinUV0DepthVS) give the shipped Main's varyings on a skinned
//   grid, with 0 in TEXCOORD0.zw.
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
import { clientResources } from "../support/clientResources.js";
import {
    W, H, SENTINEL, LIGHTS, direction, hash, texture, makeRecords, setup, litCase,
    draw, pipeline, uniformBuffer, registers, shippedResources, oursResources,
    characterObjectData, makeGrid, GRID_LAYOUT, sceneRegisters, dumpPS, SHIPPED_VARYINGS, OURS_VARYINGS
} from "./support/skinSpaceDawn.js";

after(releaseDevice);

const SHIPPED = "res:/graphics/effect.dx11/managed/interior/avatar/skinnedavatarskin.sm_depth";
const EFFECT_FILE = "/custom/interior/skinnedavatarskin.fx";
const EFFECT = "/custom/interior/interior-avatar-skinnedavatarskin-space-tap.fx";

// Our effect, plus a technique whose pixel stage writes the ambient, a sun and a light given as constants.
const SOURCE = `
#include "skinnedavatarskin.fx"

float4 TapLightDirection;
float4 TapLightColor;
float4 TapSunDirection;
float4 TapSunColor;

float4 AvatarOldSkinTapPS( SkinVSOutput input ) : SV_Target0
{
    AvatarOldSkinSurface surface = GetAvatarOldSkinSurface( input.texCoord, input.normal, input.tangent, input.binormal, input.eyeOffset, CharacterSpaceSceneData.x );
    float3 color = GetAvatarSpaceAmbient( surface.normal );
    color += GetAvatarOldSkinLight( surface, TapSunDirection.xyz, TapSunColor.rgb );
    color += GetAvatarOldSkinLight( surface, TapLightDirection.xyz, TapLightColor.rgb );
    return float4( color, 1.0 );
}

technique Tap
{
    pass P0
    {
        VertexShader = compile vs_5_0 SkinUV0VS();
        PixelShader = compile ps_5_0 AvatarOldSkinTapPS();
    }
}
`;

// The four inputs our container decodes as sRGB: the shipped side is fed these decoded.
const SRGB_CONSTANTS = [ "MaterialDiffuseColor", "MaterialSpecularColor" ];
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

// Our container's Main pixel stage, read from the compiled container as the runtime reads it: its sRGB flags and the
// names of its constants; and its techniques.
const ourSrgb = { constants: [], maps: [] };
const ourMain = { constants: [] };
let ourTechniques = [];
let shippedTechniques = [];

// The lookup maps' size: 16 texels along |N.V|, one row per library ID.
const LOOKUP_W = 16;
const LOOKUP_H = 32;

/**
 * A lookup map of random texels in [0.05, 1), each row's texels hashed from its row index plus rowShift.
 *
 * @param {number} seed The hash seed.
 * @param {number} [rowShift] Moves every row's texels up by this many rows.
 * @returns {GPUTextureView} The view.
 */
function lookupMap(seed, rowShift = 0)
{
    const data = new Float32Array(LOOKUP_W * LOOKUP_H * 4);
    for (let i = 0; i < LOOKUP_W * LOOKUP_H; i++)
    {
        const u = i % LOOKUP_W, row = Math.floor(i / LOOKUP_W) + rowShift;
        data.set([ 0.05 + 0.95 * hash(u, row, seed), 0.05 + 0.95 * hash(u, row, seed + 1), 0.05 + 0.95 * hash(u, row, seed + 2), 1 ], i * 4);
    }
    return texture("rgba32float", LOOKUP_W, LOOKUP_H, data, 16);
}

/**
 * One 8-bit map in two forms: ours, 8-bit and sRGB where our container flags it (name); and the shipped side's, the
 * same bytes through an sRGB view, decoded as ours is (nameDecoded). Alpha is never decoded.
 *
 * @param {Object<string, GPUTextureView>} maps The maps to add to.
 * @param {string} name The map.
 * @param {Uint8Array} bytes The bytes, rgba, W by H.
 */
function storedMap(maps, name, bytes)
{
    const format = ourSrgb.maps.includes(name) ? "rgba8unorm-srgb" : "rgba8unorm";
    maps[name] = texture(format, W, H, bytes, 4);
    maps[`${name}Decoded`] = texture("rgba8unorm-srgb", W, H, bytes, 4);
}

/**
 * The per-pixel maps this effect reads: NormalMap random as floats, every 37th pixel (0.99, 0.99), whose decoded xy
 * has length above 1, so its z is the max's 0; both lookup maps random; DiffuseMap, its alpha across [0, 1), and
 * SpecularMap as random bytes in the two forms of storedMap.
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
    const maps = { NormalMap: texture("rgba32float", W, H, normal, 16), FresnelLookupMap: lookupMap(seed + 30), SssColorLookupMap: lookupMap(seed + 40) };
    const bytes = fill =>
    {
        const data = new Uint8Array(W * H * 4);
        for (let p = 0; p < W * H; p++)
        {
            const v = fill(p % W, Math.floor(p / W));
            for (let k = 0; k < 4; k++) data[p * 4 + k] = Math.round(255 * v[k]);
        }
        return data;
    };
    storedMap(maps, "DiffuseMap", bytes((x, y) => [ 0.05 + 0.9 * r(x, y, 25), 0.05 + 0.9 * r(x, y, 26), 0.05 + 0.9 * r(x, y, 27), r(x, y, 28) ]));
    storedMap(maps, "SpecularMap", bytes((x, y) => [ r(x, y, 21), r(x, y, 22), r(x, y, 23), r(x, y, 24) ]));
    return { maps, nanNormal: [] };
}

// The material as stored, the same on both sides but for the decode. MaterialDiffuseColor is not white; the cutout
// paints part of most pixels.
const MATERIAL = {
    MaterialDiffuseColor: [ 0.9, 0.8, 0.7, 1 ],
    MaterialSpecularCurve: [ 6, 40, 0.6, 0 ],
    MaterialCutoutColor: [ 0.6, 0.3, 0.2, 0.8 ],
    MaterialSpecularFactors: [ 0.7, 0.9, 0, 0 ],
    MaterialSpecularColor: [ 0.8, 0.7, 0.6, 1 ],
    SssStrength: [ 0.8 ]
};

// The shipped Main pixel stage's textures, t0 to t4: NormalMap, SpecularMap and DiffuseMap decoded, and the two lookup
// maps. Its first light's shadow cube, t10, is bound per draw.
const SHIPPED_TEXTURES = [ "NormalMap", "SpecularMapDecoded", "DiffuseMapDecoded", "FresnelLookupMap", "SssColorLookupMap" ];

// The harness's light colour (skinSpaceDawn.js LIGHT_COLOR), which its shipped light carries; a sun colour; an
// ambient.
const LIGHT_COLOR = [ 1.3, 0.9, 0.6 ];
const SUN_COLOR = [ 1.1, 0.95, 0.8 ];
const AMBIENT = [ 0.5, 0.4, 0.3 ];

// The shipped Main writes its colour as it is, so it is compared untapped.
const { skip, shipped, ours, pipelines } = await setup({ shipped: SHIPPED, path: EFFECT, lit: "Main", source: SOURCE, tapShipped: pixel => pixel, material: MATERIAL, shippedTextures: SHIPPED_TEXTURES, makeMaps });
const measured = [];

// The first light's shadow cube, all ones.
let onesCube;
if (!skip)
{
    const factory = session =>
    {
        const compiler = new CjsFxEffectCompilerWebGPU(session);
        return { Create: () => compiler.Create(), CompileEffect: (text, defines, result) => compiler.CompileEffect(text, defines, result) };
    };
    const defines = [ new Macro("PLATFORM", GetPlatformIdString(Platform.PLATFORM_WEBGPU)), new Macro("SHADERMODEL", "5") ];
    const { bytes } = CompileEffectFile(EFFECT_FILE, { read: readLibraryFile, compilers: new Map([ [ Platform.PLATFORM_WEBGPU, factory ] ]), defines });
    const { techniques } = readEffectAnalysis(bytes, { source: EFFECT_FILE }).effectDescription;
    ourTechniques = techniques.map(t => t.name);
    const main = techniques.find(t => t.name === "Main").passes[0].stageInputs.find(s => s.stageType === 1);
    ourSrgb.constants = main.constants.filter(c => c.isSRGB).map(c => c.name);
    ourSrgb.maps = [ ...main.resources.values() ].filter(r => r.isSRGB).map(r => r.name);
    ourMain.constants = main.constants.map(c => c.name);
    const resources = await clientResources();
    shippedTechniques = readEffectAnalysis(await resources.Read(SHIPPED), { source: SHIPPED }).effectDescription.techniques.map(t => t.name);
    onesCube = texture("rgba32float", 1, 1, new Float32Array(24).fill(1), 16, { layers: 6, dimension: "cube" });
}

/**
 * What a case lights with: the case's light as a local light, a sun, an ambient; each off when absent.
 *
 * @typedef {object} Lighting
 * @property {boolean} [light] Whether the case's light is on.
 * @property {number[]} [sun] The sun's direction, with SUN_COLOR.
 * @property {number[]} [ambient] The ambient colour.
 */

/**
 * The shipped side's resources: the harness's, with the light count 1 or 0, the sun and the ambient in the per-frame
 * constants, and the shadow cube of ones.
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
    bound.cb2 = uniformBuffer(registers(10, { 4: [ ...ambient, 0 ], 6: [ ...sunDirection, 0 ], 7: [ ...sunColor, 0 ], 9: [ 0, 0, 0, c.cull ] }));
    if (!lighting.light)
    {
        const lights = new Float32Array(79 * 4);
        lights.set([ ...c.light.position, 1e6, ...LIGHT_COLOR, 64, 0, 0, 3, 2 ], 4);
        bound.cb4 = uniformBuffer(lights);
    }
    bound.t10 = onesCube;
    return bound;
}

/**
 * Our side's resources for the tap: the light's direction and colour, the sun and the ambient as the shipped side has
 * them, and c.oursMaps over the case's maps.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase & { oursMaps?: Object<string, GPUTextureView> }} c The case.
 * @param {Lighting} lighting The lighting.
 * @returns {object} The resources by name.
 */
function oursBound(c, lighting)
{
    const tap = {
        TapLightDirection: [ ...direction(c.light), 0 ],
        TapLightColor: lighting.light ? [ ...LIGHT_COLOR, 0 ] : [ 0, 0, 0, 0 ],
        TapSunDirection: lighting.sun ? [ ...lighting.sun, 0 ] : [ 0, 0, 0, 0 ],
        TapSunColor: lighting.sun ? [ ...SUN_COLOR, 0 ] : [ 0, 0, 0, 0 ]
    };
    const bound = oursResources(ours.get("Tap"), { ...c, ours: { ...c.ours, ...tap } });
    bound["pixel:cb4"] = characterObjectData({ ambient: lighting.ambient ? [ ...lighting.ambient, 0 ] : [ 0, 0, 0, 0 ] });
    if (c.oursMaps) Object.assign(bound, c.oursMaps);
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
 * Draws one case through the shipped Main and our tap.
 *
 * @param {import("./support/skinSpaceDawn.js").SkinCase} c The case.
 * @param {Lighting} lighting The lighting.
 * @returns {Promise<{ all: import("./support/skinSpaceDawn.js").SkinComparison, a: Float32Array, b: Float32Array }>}
 *   The comparison and both colours.
 */
async function drawCase(c, lighting)
{
    const [ a ] = await draw(pipelines.shippedTap, shippedBound(c, lighting), { records: c.records });
    const [ b ] = await draw(pipelines.oursTap, oursBound(c, lighting), { records: c.records });
    return { all: compare(a, b), a, b };
}

/**
 * A case fed with the sRGB decode: the shipped side the two colour constants decoded; ours the stored constants,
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

/**
 * Asserts two colours differ clearly.
 *
 * @param {string} name The case.
 * @param {import("./support/skinSpaceDawn.js").SkinComparison} r The comparison.
 */
function assertDiffer(name, r)
{
    assert.ok(r.maxRel > 1e-2 && r.overSpecular > 100, `${name}: ${r.maxRel} relative, ${r.overSpecular} channels over`);
}

// ---------------------------------------------------------------- tests
test("our container flags sRGB the four inputs the decode covers, takes every shipped Main material constant, and has no Shadow technique, as the shipped has none", { skip }, () =>
{
    assert.deepEqual([ ...ourSrgb.constants ].sort(), [ ...SRGB_CONSTANTS ].sort());
    assert.deepEqual(ourSrgb.maps.filter(name => name !== "EveSpaceSceneEnvMap").sort(), [ ...SRGB_MAPS ].sort());
    const shippedConstants = shipped.get("Main").constants.map(c => c.name);
    assert.deepEqual([ ...shippedConstants ].sort(), Object.keys(MATERIAL).sort());
    for (let i = 0; i < shippedConstants.length; i++) assert.ok(ourMain.constants.includes(shippedConstants[i]), `ours lacks ${shippedConstants[i]}`);
    assert.deepEqual(shippedTechniques, [ "Main", "Picking" ]);
    assert.deepEqual(ourTechniques, [ "Main", "Depth", "Picking" ]);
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

test("the sun alone: ours matches the shipped sun to 2e-5 relative, in front and behind", { skip }, async () =>
{
    for (const [ seed, make, light, cull ] of [ [ 303, litCase, LIGHTS[0], 1 ], [ 404, behindCase, LIGHTS[1], -1 ] ])
    {
        const c = fed(make(seed, { light, cull }));
        const { all } = await drawCase(c, { sun: direction(light) });
        measured.push([ make === litCase ? "sun, in front" : "sun, behind", seed, all ]);
        assertMatch("sun", all);
    }
});

test("the ambient alone is added raw on both sides: every pixel is the ambient itself, whatever the albedo", { skip }, async () =>
{
    const c = fed(litCase(505));
    const { all, a, b } = await drawCase(c, { ambient: AMBIENT });
    let notRaw = 0;
    for (let p = 0; p < W * H; p++)
    {
        for (let k = 0; k < 3; k++)
        {
            if (a[p * 4 + k] !== Math.fround(AMBIENT[k])) notRaw++;
            if (b[p * 4 + k] !== Math.fround(AMBIENT[k])) notRaw++;
        }
    }
    measured.push([ "ambient", 505, { ...all, notRaw } ]);
    assertMatch("ambient", all);
    assert.equal(notRaw, 0, `${notRaw} channels are not the raw ambient`);
});

test("the scatter matters: SssStrength 0 and 0.8 differ on both sides, and ours matches the shipped stage at each", { skip }, async () =>
{
    const c = litCase(606, { light: LIGHTS[1], cull: -1 });
    const lighting = { light: true, sun: direction(LIGHTS[0]) };
    const none = await drawCase(fed({ ...c, material: { SssStrength: [ 0 ] } }), lighting);
    const some = await drawCase(fed(c), lighting);
    const shippedMoved = compare(none.a, some.a), oursMoved = compare(none.b, some.b);
    measured.push([ "SssStrength 0", 606, none.all ], [ "SssStrength 0.8", 606, some.all ], [ "scatter 0 against 0.8, shipped", 606, shippedMoved ], [ "scatter 0 against 0.8, ours", 606, oursMoved ]);
    assertMatch("SssStrength 0", none.all);
    assertMatch("SssStrength 0.8", some.all);
    assertDiffer("shipped", shippedMoved);
    assertDiffer("ours", oursMoved);
});

test("the cutout: MaterialCutoutColor.a 0 and 1.6 over a varied DiffuseMap.a differ on both sides, and ours matches the shipped stage at each", { skip }, async () =>
{
    const c = litCase(707);
    const lighting = { light: true, sun: direction(LIGHTS[1]) };
    const off = await drawCase(fed({ ...c, material: { MaterialCutoutColor: [ 0.6, 0.3, 0.2, 0 ] } }), lighting);
    const on = await drawCase(fed({ ...c, material: { MaterialCutoutColor: [ 0.6, 0.3, 0.2, 1.6 ] } }), lighting);
    const shippedMoved = compare(off.a, on.a), oursMoved = compare(off.b, on.b);
    measured.push([ "cutout off", 707, off.all ], [ "cutout 1.6", 707, on.all ], [ "cutout off against on, shipped", 707, shippedMoved ], [ "cutout off against on, ours", 707, oursMoved ]);
    assertMatch("cutout off", off.all);
    assertMatch("cutout 1.6", on.all);
    assertDiffer("shipped", shippedMoved);
    assertDiffer("ours", oursMoved);
});

test("negative controls: our SssStrength, Fresnel lookup row, curve, factors or decode changed differ from the shipped stage", { skip }, async () =>
{
    const c = litCase(808, { light: LIGHTS[1], cull: -1 });
    const lighting = { light: true, sun: direction(LIGHTS[0]) };
    assertMatch("control", (await drawCase(fed(c), lighting)).all);
    const controls = [
        [ "SssStrength", fed(c, { SssStrength: [ 0.4 ] }) ],
        [ "Fresnel row", { ...fed(c), oursMaps: { FresnelLookupMap: lookupMap(808 + 30, 1) } } ],
        [ "curve swapped", fed(c, { MaterialSpecularCurve: [ 40, 6, 0.6, 0 ] }) ],
        [ "factors", fed(c, { MaterialSpecularFactors: [ 0.3, 1.4, 0, 0 ] }) ],
        [ "undecoded", { ...fed(c), ours: { ...MATERIAL, ...c.material } } ]
    ];
    for (let i = 0; i < controls.length; i++)
    {
        const [ name, changed ] = controls[i];
        const r = (await drawCase(changed, lighting)).all;
        measured.push([ name, 808, r ]);
        assertDiffer(name, r);
    }
});

test("no clip: the shipped Main and our Main and Depth cover every pixel", { skip }, async () =>
{
    const c = fed(litCase(909, { material: { MaterialCutoutColor: [ 0.6, 0.3, 0.2, 1.6 ] } }));
    const covered = target =>
    {
        let count = 0;
        for (let p = 0; p < W * H; p++) if (target[p * 4] !== SENTINEL) count++;
        return count;
    };
    const [ shippedMain ] = await draw(pipelines.shippedMain, shippedBound(c, { light: true }), { records: c.records });
    const [ oursMain ] = await draw(pipelines.oursMain, oursResources(ours.get("Main"), c), { records: c.records });
    const [ oursDepth ] = await draw(pipelines.oursDepth, oursResources(ours.get("Depth"), c), { records: c.records });
    const counts = { shippedMain: covered(shippedMain), oursMain: covered(oursMain), oursDepth: covered(oursDepth) };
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
    const lastJoints = Object.fromEntries(Object.entries(scene.joints).map(([ r, v ]) => [ 216 + +r, v ]));
    const oursVS = {
        "vertex:cb0": uniformBuffer(registers(1, { 0: transform })),
        cb1: uniformBuffer(registers(46, { ...rows(scene.inverseView, 0), ...rows(scene.viewProjection, 4), ...rows(scene.viewProjection, 28) })),
        cb3: uniformBuffer(registers(427, { ...scene.joints, ...rows(scene.world, 207), ...lastJoints, ...rows(scene.world, 423) }))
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
